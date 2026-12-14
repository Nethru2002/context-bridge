import { PlatformAdapter, ChatMessage, Role } from "./base.js";

export class GrokAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("grok.com") || url.includes("x.com/i/grok");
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
      clone.querySelectorAll("button, svg, [aria-hidden='true']").forEach((n) => n.remove());

      const content = clone.innerText || clone.textContent || "";
      const cleaned = content.trim();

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