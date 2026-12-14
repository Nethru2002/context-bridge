import { PlatformAdapter, ChatMessage, Role } from "./base.js";

export class DeepSeekAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("chat.deepseek.com");
  }

  private async hydrateFullHistory(): Promise<void> {
    const scrollContainer = 
      document.querySelector("div[class*='chat-scroll-container'], div[class*='chat-messages'], main") || 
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
      "div[class*='message-item']",
      "div[class*='chat-message']",
      "div[class*='user-message']",
      "div[class*='assistant-message']"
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
        el.className.includes("user") || 
        Boolean(el.querySelector("[class*='avatar-user']")) ||
        Boolean(el.closest("[class*='user-message']"));

      const role: Role = isUser ? "user" : "assistant";

      const clone = el.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("button, svg, [aria-hidden='true'], [class*='feedback'], [class*='action-buttons']").forEach((n) => n.remove());

      const textContainer = clone.querySelector("[class*='text-content'], .markdown-body, .markdown") || clone;
      const content = textContainer.textContent || "";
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
    const textarea = document.querySelector("textarea#chat-input, textarea") as HTMLTextAreaElement;
    if (!textarea) return false;

    textarea.focus();
    textarea.value = prompt;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
}