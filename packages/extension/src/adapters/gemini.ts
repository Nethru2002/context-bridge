import { PlatformAdapter, ChatMessage, Role } from "./base.js";
import { DomToMarkdownSerializer } from "../../../core/src/serializer.js";

export class GeminiAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("gemini.google.com");
  }

  private async hydrateFullHistory(): Promise<void> {
    const scrollContainer = 
      document.querySelector(".conversation-container, infinite-scroller, [class*='chat-history'], main") || 
      document.documentElement;

    if (scrollContainer) {
      scrollContainer.scrollTop = 0;
      await new Promise((resolve) => setTimeout(resolve, 600));
      scrollContainer.scrollTop = scrollContainer.scrollHeight;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  private deduplicateTruncatedPreview(text: string): string {
    const ellipsisIdx = text.indexOf("…");
    if (ellipsisIdx > 20 && ellipsisIdx < 200) {
      const prefix = text.slice(0, ellipsisIdx).trim();
      const rest = text.slice(ellipsisIdx + 1).trim();
      if (rest.startsWith(prefix.slice(0, 20))) {
        return rest;
      }
    }
    return text;
  }

  public async extractMessages(): Promise<ChatMessage[]> {
    await this.hydrateFullHistory();

    const candidateSelectors = [
      "user-query",
      "model-response",
      ".user-query-container",
      ".model-response-text",
      "message-content",
      "div[align='right']"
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

    const messages: ChatMessage[] = [];

    for (const el of processedNodes) {
      const tagName = el.tagName.toLowerCase();
      const isUser = 
        tagName === "user-query" || 
        el.classList.contains("user-query-container") || 
        Boolean(el.closest(".user-query-container")) || 
        el.getAttribute("align") === "right";

      const role: Role = isUser ? "user" : "assistant";

      const clone = el.cloneNode(true) as HTMLElement;
      DomToMarkdownSerializer.preserveDocumentElements(clone, role);
      clone.querySelectorAll(
        "button, svg, [aria-hidden='true'], mat-icon, .source-chips, sources-list, .user-query-header, .model-response-header, .code-block-decoration, .header-block"
      ).forEach((n) => n.remove());

      let content = DomToMarkdownSerializer.serialize(clone)
        .replace(/^You said\s*/gi, "")
        .replace(/^Gemini said\s*/gi, "")
        .replace(/\bYou said\b\s*/gi, "")
        .replace(/\bGemini said\b\s*/gi, "")
        .trim();

      if (role === "user") {
        content = this.deduplicateTruncatedPreview(content);
      }

      if (content.length > 0) {
        messages.push({
          id: crypto.randomUUID(),
          role,
          content,
          timestamp: Date.now()
        });
      }
    }

    return messages;
  }

  public async injectPrompt(prompt: string): Promise<boolean> {
    const inputField = document.querySelector(".ql-editor, rich-textarea div[contenteditable='true'], textarea") as HTMLElement;
    if (!inputField) return false;

    inputField.focus();
    if (inputField.tagName === "TEXTAREA") {
      (inputField as HTMLTextAreaElement).value = prompt;
    } else {
      document.execCommand("selectAll", false, undefined);
      document.execCommand("insertText", false, prompt);
    }

    inputField.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
}