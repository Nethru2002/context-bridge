import { PlatformAdapter, ChatMessage, Role } from "./base.js";
import { DomToMarkdownSerializer } from "../../../core/src/serializer.js";

export class GrokAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("grok.com") || url.includes("x.com/i/grok");
  }

  private cleanMessageText(text: string): string {
    return text
      .trim()
      .replace(/^[\s\u200B\uFEFF\u00A0]*(You|Grok)(?=[A-Z\s])/i, "")
      .replace(/^[\s\u200B\uFEFF\u00A0]*(You|Grok)\b/i, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  private async hydrateFullHistory(): Promise<void> {
    const scrollContainer = 
      document.querySelector("main, div[class*='scroll'], [data-viewport]") || 
      document.documentElement;

    if (scrollContainer) {
      scrollContainer.scrollTop = 0;
      await new Promise((resolve) => setTimeout(resolve, 600));
      scrollContainer.scrollTop = scrollContainer.scrollHeight;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  public async extractMessages(): Promise<ChatMessage[]> {
    await this.hydrateFullHistory();

    const candidateSelectors = [
      "div[data-testid*='message']",
      "div[class*='message-bubble']",
      "div[class*='response-container']",
      "div[class*='query-container']"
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
      const isUser = 
        el.getAttribute("data-testid")?.includes("user") ||
        el.className.includes("user") ||
        Boolean(el.closest("[data-testid*='user']"));

      const role: Role = isUser ? "user" : "assistant";

      const clone = el.cloneNode(true) as HTMLElement;
      DomToMarkdownSerializer.preserveDocumentElements(clone, role);

      clone.querySelectorAll("*").forEach((child) => {
        const text = (child.textContent || "").trim();
        if (text === "You" || text === "Grok") {
          child.remove();
        }
      });

      clone.querySelectorAll(
        "button, svg, [aria-hidden='true'], [class*='avatar'], [class*='author'], [class*='header'], [class*='code-header']"
      ).forEach((n) => {
        if (n.tagName === "BUTTON" && n.querySelector("img")) {
          const img = n.querySelector("img");
          if (img) n.replaceWith(img);
          return;
        }
        n.remove();
      });

      const raw = DomToMarkdownSerializer.serialize(clone);
      const cleaned = this.cleanMessageText(raw);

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

  public async injectPrompt(prompt: string): Promise<boolean> {
    const inputElement = document.querySelector("textarea, [contenteditable='true']") as HTMLTextAreaElement | HTMLElement;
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