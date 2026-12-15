import { PlatformAdapter, ChatMessage, Role } from "./base.js";
import { DomToMarkdownSerializer } from "../../../core/src/serializer.js";

export class ClaudeAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("claude.ai");
  }

  private async fetchConversationFromApi(conversationId: string): Promise<ChatMessage[] | null> {
    try {
      const orgResponse = await fetch("/api/organizations", { credentials: "include" });
      if (!orgResponse.ok) return null;

      const orgs = await orgResponse.json();
      if (!Array.isArray(orgs) || orgs.length === 0) return null;

      const activeOrg = orgs.find((org: { capabilities?: string[] }) => 
        org.capabilities && org.capabilities.includes("chat")
      ) || orgs[0];

      if (!activeOrg?.uuid) return null;

      const conversationUrl = `/api/organizations/${activeOrg.uuid}/chat_conversations/${conversationId}?tree=True&rendering_mode=messages`;
      const chatResponse = await fetch(conversationUrl, { credentials: "include" });
      if (!chatResponse.ok) return null;

      const data = await chatResponse.json();
      const rawMessages = data.chat_messages;
      if (!Array.isArray(rawMessages) || rawMessages.length === 0) return null;

      const results: ChatMessage[] = [];

      for (const item of rawMessages) {
        const role: Role = (item.sender === "human" || item.sender === "user") ? "user" : "assistant";
        let textContent = "";

        if (typeof item.text === "string" && item.text.trim().length > 0) {
          textContent = item.text;
        } else if (Array.isArray(item.content)) {
          textContent = item.content
            .map((block: any) => {
              if (block.type === "text" && typeof block.text === "string") return block.text;
              if (block.type === "image") return `\n[UPLOADED IMAGE (${block.source?.media_type || "image"})]\n`;
              if (block.type === "document") return `\n[ATTACHED DOCUMENT: "${block.title || "document"}"]\n`;
              return "";
            })
            .filter((t: string) => t.length > 0)
            .join("\n\n");
        }

        const cleaned = textContent
          .replace(/[\uE000-\uF8FF]/g, "")
          .trim();

        if (cleaned.length > 0) {
          results.push({
            id: item.uuid || crypto.randomUUID(),
            role,
            content: cleaned,
            timestamp: item.created_at ? new Date(item.created_at).getTime() : Date.now()
          });
        }
      }

      return results.length > 0 ? results : null;
    } catch {
      return null;
    }
  }

  private findScrollContainer(): HTMLElement {
    const candidates = Array.from(
      document.querySelectorAll("div.overflow-y-auto, [data-testid='chat-scroll-container'], main, div[class*='overflow-y-auto']")
    );

    for (const el of candidates) {
      const html = el as HTMLElement;
      if (html.scrollHeight > html.clientHeight + 80) {
        return html;
      }
    }

    return (document.scrollingElement || document.documentElement) as HTMLElement;
  }

  private extractVisibleSlice(): ChatMessage[] {
    const candidateSelectors = [
      "[data-testid='user-message']",
      "[data-testid='assistant-message']",
      "div.font-user-message",
      "div.font-claude-message",
      "[data-is-streaming]",
      "div[class*='UserMessage']",
      "div[class*='AssistantMessage']"
    ];

    const rawElements = Array.from(document.querySelectorAll(candidateSelectors.join(",")));
    const processedNodes: HTMLElement[] = [];

    for (const el of rawElements) {
      const htmlEl = el as HTMLElement;
      const isNested = processedNodes.some((parent) => parent.contains(htmlEl));
      if (!isNested) {
        processedNodes.push(htmlEl);
      }
    }

    const slice: ChatMessage[] = [];

    for (const el of processedNodes) {
      const isUser = 
        el.getAttribute("data-testid") === "user-message" || 
        el.classList.contains("font-user-message") ||
        el.className.includes("UserMessage") ||
        Boolean(el.closest("[data-testid='user-message']"));

      const role: Role = isUser ? "user" : "assistant";
      
      const clone = el.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("button, svg, [aria-hidden='true'], .text-text-500, [class*='FeedbackButtons']").forEach((n) => n.remove());

      const content = DomToMarkdownSerializer.serialize(clone)
        .replace(/Claude responded:\s*/gi, "")
        .replace(/\d+\s*(hours?|minutes?|days?)\s*ago.*$/gm, "")
        .trim();

      if (content.length > 0) {
        slice.push({
          id: crypto.randomUUID(),
          role,
          content,
          timestamp: Date.now()
        });
      }
    }

    return slice;
  }

  private mergeSlices(accumulated: ChatMessage[], incoming: ChatMessage[]): void {
    if (accumulated.length === 0) {
      accumulated.push(...incoming);
      return;
    }

    let matchIndex = -1;

    for (let i = 0; i < accumulated.length; i++) {
      let isMatch = true;
      for (let j = 0; j < incoming.length && (i + j) < accumulated.length; j++) {
        if (
          accumulated[i + j].role !== incoming[j].role ||
          accumulated[i + j].content !== incoming[j].content
        ) {
          isMatch = false;
          break;
        }
      }

      if (isMatch && (accumulated.length - i) <= incoming.length) {
        matchIndex = i;
        break;
      }
    }

    if (matchIndex !== -1) {
      const overlapCount = accumulated.length - matchIndex;
      accumulated.push(...incoming.slice(overlapCount));
    } else {
      accumulated.push(...incoming);
    }
  }

  public async extractMessages(): Promise<ChatMessage[]> {
    const chatMatch = window.location.pathname.match(/\/chat\/([a-f0-9\-]+)/i);
    if (chatMatch && chatMatch[1]) {
      const apiMessages = await this.fetchConversationFromApi(chatMatch[1]);
      if (apiMessages && apiMessages.length > 0) {
        return apiMessages;
      }
    }

    const container = this.findScrollContainer();
    const originalScrollTop = container.scrollTop;

    container.scrollTop = 0;
    await new Promise((resolve) => setTimeout(resolve, 400));

    let prevHeight = 0;
    let attempts = 0;
    while (container.scrollTop === 0 && attempts < 5) {
      if (container.scrollHeight === prevHeight) break;
      prevHeight = container.scrollHeight;
      container.scrollTop = 0;
      await new Promise((resolve) => setTimeout(resolve, 250));
      attempts++;
    }

    const accumulatedMessages: ChatMessage[] = [];
    let lastPosition = -1;

    while (true) {
      const currentSlice = this.extractVisibleSlice();
      this.mergeSlices(accumulatedMessages, currentSlice);

      const isBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 10;
      const isStuck = container.scrollTop === lastPosition;

      if (isBottom || isStuck) {
        break;
      }

      lastPosition = container.scrollTop;
      container.scrollTop += Math.max(container.clientHeight * 0.75, 300);
      await new Promise((resolve) => setTimeout(resolve, 150));
    }

    const finalSlice = this.extractVisibleSlice();
    this.mergeSlices(accumulatedMessages, finalSlice);

    container.scrollTop = originalScrollTop;

    return accumulatedMessages;
  }

  public async injectPrompt(prompt: string): Promise<boolean> {
    const editor = document.querySelector("[contenteditable='true']") as HTMLElement;
    if (!editor) return false;

    editor.focus();
    document.execCommand("selectAll", false, undefined);
    document.execCommand("insertText", false, prompt);
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
}