import { PlatformAdapter, ChatMessage, Role } from "./base.js";
import { DomToMarkdownSerializer } from "../../../core/src/serializer.js";

export class ChatGPTAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("chatgpt.com") || url.includes("chat.openai.com");
  }

  private cleanMessageText(text: string): string {
    return text
      .replace(/\{@body[^\}]*\}/g, "")
      .replace(/<AsyncImage[^>]*query="([^"]*)"[^>]*\/>/gi, "\n[IMAGE: $1]\n")
      .replace(/<AsyncImageGroup[^>]*query=\{?(\[[^\]]*\])\}?[^>]*\/>/gi, "\n[IMAGE GROUP: $1]\n")
      .replace(/<Link[^>]*url="([^"]*)"[^>]*title="([^"]*)"[^>]*\/>/gi, "[$2]($1)")
      .replace(/<Link[^>]*title="([^"]*)"[^>]*\/>/gi, "[$1]")
      .replace(/<Cite[^>]*\/>/gi, "")
      .replace(/<divider[^>]*\/>/gi, "\n---\n")
      .replace(/<\/?(?:box|row|text|title|badge|radio-group|radio|button)[^>]*>/gi, "")
      .replace(/\bChatGPT said:\s*/gi, "")
      .replace(/\bYou said:\s*/gi, "")
      .replace(/^[ \t]+/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  private async fetchConversationFromApi(conversationId: string): Promise<ChatMessage[] | null> {
    try {
      const sessionResponse = await fetch("/api/auth/session", { credentials: "include" });
      if (!sessionResponse.ok) return null;

      const sessionData = await sessionResponse.json();
      const accessToken = sessionData?.accessToken;
      if (!accessToken) return null;

      const conversationUrl = `/backend-api/conversation/${conversationId}`;
      const conversationResponse = await fetch(conversationUrl, {
        credentials: "include",
        headers: {
          "Authorization": `Bearer ${accessToken}`,
          "Accept": "application/json"
        }
      });

      if (!conversationResponse.ok) return null;

      const data = await conversationResponse.json();
      const mapping = data?.mapping;
      let currentNodeId = data?.current_node;

      if (!mapping || !currentNodeId) return null;

      const rawChain: any[] = [];
      while (currentNodeId && mapping[currentNodeId]) {
        const node = mapping[currentNodeId];
        if (node.message) {
          rawChain.unshift(node.message);
        }
        currentNodeId = node.parent;
      }

      const results: ChatMessage[] = [];

      for (const msg of rawChain) {
        const authorRole = (msg.author?.role || "").toLowerCase();
        if (authorRole !== "user" && authorRole !== "assistant") {
          continue;
        }

        const role: Role = authorRole === "user" ? "user" : "assistant";
        const attachments = Array.isArray(msg.metadata?.attachments) ? msg.metadata.attachments : [];
        const attachmentHeaders: string[] = [];

        for (const att of attachments) {
          const name = att.name || "document";
          const mime = att.mimeType || att.mime_type || "file";
          attachmentHeaders.push(`[UPLOADED DOCUMENT: "${name}" (${mime})]`);
        }

        const parts = msg.content?.parts;
        let textContent = "";

        if (Array.isArray(parts)) {
          textContent = parts
            .map((part: any) => {
              if (typeof part === "string") return part;
              if (part?.content_type === "image_asset_pointer") {
                return `[ATTACHED IMAGE: ${part.asset_pointer || "image"}]`;
              }
              return "";
            })
            .filter((t: string) => t.length > 0)
            .join("\n\n");
        } else if (typeof msg.content?.text === "string") {
          textContent = msg.content.text;
        }

        const combined = [...attachmentHeaders, textContent]
          .filter((s) => s.trim().length > 0)
          .join("\n\n");

        const cleaned = this.cleanMessageText(combined);
        if (cleaned.length > 0) {
          results.push({
            id: msg.id || crypto.randomUUID(),
            role,
            content: cleaned,
            timestamp: msg.create_time ? Math.floor(msg.create_time * 1000) : Date.now()
          });
        }
      }

      return results.length > 0 ? results : null;
    } catch {
      return null;
    }
  }

  private extractFromDom(): ChatMessage[] {
    const messages: ChatMessage[] = [];

    const directRoleNodes = Array.from(
      document.querySelectorAll("[data-message-author-role]")
    ) as HTMLElement[];

    if (directRoleNodes.length > 0) {
      for (const node of directRoleNodes) {
        const roleAttr = (node.getAttribute("data-message-author-role") || "").toLowerCase();
        const role: Role = roleAttr === "user" ? "user" : "assistant";

        const clone = node.cloneNode(true) as HTMLElement;
        DomToMarkdownSerializer.preserveDocumentElements(clone, role);
        clone.querySelectorAll("button, svg, [data-testid*='citation'], .sr-only").forEach((el) => el.remove());

        const target = role === "user"
          ? (clone.querySelector(".whitespace-pre-wrap, [class*='whitespace-pre-wrap']") || clone)
          : (clone.querySelector(".markdown, [class*='markdown'], div.prose") || clone);

        const text = DomToMarkdownSerializer.serialize(target as HTMLElement);
        const cleaned = this.cleanMessageText(text);

        if (cleaned.length > 0) {
          messages.push({
            id: crypto.randomUUID(),
            role,
            content: cleaned,
            timestamp: Date.now()
          });
        }
      }

      if (messages.length > 0) return messages;
    }

    const articles = Array.from(document.querySelectorAll("main article, article")) as HTMLElement[];
    for (const article of articles) {
      const isAssistant = Boolean(article.querySelector(".markdown, [class*='markdown'], div.prose"));
      const role: Role = isAssistant ? "assistant" : "user";

      const clone = article.cloneNode(true) as HTMLElement;
      DomToMarkdownSerializer.preserveDocumentElements(clone, role);
      clone.querySelectorAll("button, svg, [data-testid*='citation'], .sr-only").forEach((el) => el.remove());

      const target = isAssistant
        ? (clone.querySelector(".markdown, [class*='markdown'], div.prose") || clone)
        : (clone.querySelector(".whitespace-pre-wrap, [data-user-message-bubble]") || clone);

      const text = DomToMarkdownSerializer.serialize(target as HTMLElement);
      const cleaned = this.cleanMessageText(text);

      if (cleaned.length > 0) {
        messages.push({
          id: crypto.randomUUID(),
          role,
          content: cleaned,
          timestamp: Date.now()
        });
      }
    }

    return messages;
  }

  public async extractMessages(): Promise<ChatMessage[]> {
    const match = window.location.pathname.match(/(?:\/c\/|\/g\/.*\/c\/)([a-f0-9\-]+)/i);
    if (match && match[1]) {
      const apiMessages = await this.fetchConversationFromApi(match[1]);
      if (apiMessages && apiMessages.length > 0) {
        return apiMessages;
      }
    }

    return this.extractFromDom();
  }

  public async injectPrompt(prompt: string): Promise<boolean> {
    const inputElement = document.querySelector("#prompt-textarea, [contenteditable='true'], textarea") as HTMLTextAreaElement | HTMLElement;
    if (!inputElement) return false;

    inputElement.focus();
    if (inputElement.tagName === "TEXTAREA") {
      (inputElement as HTMLTextAreaElement).value = prompt;
    } else {
      document.execCommand("selectAll", false, undefined);
      document.execCommand("insertText", false, prompt);
    }

    inputElement.dispatchEvent(new Event("input", { bubbles: true }));
    inputElement.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
}