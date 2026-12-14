import { PlatformAdapter, ChatMessage, Role } from "./base.js";

export class ClaudeAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("claude.ai");
  }

  private async hydrateFullHistory(): Promise<void> {
    const scrollContainer = 
      document.querySelector(".overflow-y-auto, [data-testid='chat-scroll-container']") || 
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

    const messages: ChatMessage[] = [];

    for (const el of processedNodes) {
      const isUser = 
        el.getAttribute("data-testid") === "user-message" || 
        el.classList.contains("font-user-message") ||
        el.className.includes("UserMessage") ||
        Boolean(el.closest("[data-testid='user-message']"));

      const role: Role = isUser ? "user" : "assistant";
      
      const clone = el.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("button, svg, [aria-hidden='true'], .text-text-500, [class*='FeedbackButtons']").forEach((n) => n.remove());

      const content = clone.innerText || clone.textContent || "";
      const cleaned = content
        .replace(/Claude responded:\s*/gi, "")
        .replace(/\d+\s*(hours?|minutes?|days?)\s*ago.*$/gm, "")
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
    const editor = document.querySelector("[contenteditable='true']") as HTMLElement;
    if (!editor) return false;

    editor.focus();
    document.execCommand("selectAll", false, undefined);
    document.execCommand("insertText", false, prompt);
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
}