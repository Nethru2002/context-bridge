import { PlatformAdapter, ChatMessage, Role } from "./base.js";

export class ChatGPTAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("chatgpt.com") || url.includes("chat.openai.com");
  }

  private async hydrateFullHistory(): Promise<void> {
    const scrollContainer = 
      document.querySelector("div[class*='react-scroll-to-bottom'], main div.overflow-y-auto, [data-scroll-container]") || 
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
      "[data-message-author-role]",
      "article[data-testid*='conversation-turn']",
      "div[class*='agent-turn']",
      "div[data-message-id]"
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
      const roleAttr = el.getAttribute("data-message-author-role");
      const isUser = roleAttr === "user" || Boolean(el.querySelector("[data-message-author-role='user']"));
      const role: Role = isUser ? "user" : "assistant";

      const clone = el.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("button, svg, [aria-hidden='true'], [data-testid*='citation'], .sr-only").forEach((n) => n.remove());

      const textContainer = clone.querySelector(".markdown, .whitespace-pre-wrap") || clone;
      const content = textContainer.textContent || "";
      const cleaned = content
        .replace(/\bChatGPT said:\s*/gi, "")
        .replace(/\bYou said:\s*/gi, "")
        .trim();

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
    const inputElement = document.querySelector("#prompt-textarea, [contenteditable='true']") as HTMLTextAreaElement | HTMLElement;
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