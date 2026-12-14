import { PlatformAdapter, ChatMessage, Role } from "./base.js";

export class ChatGPTAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("chatgpt.com") || url.includes("chat.openai.com");
  }

  private findScrollContainer(): Element | null {
    const candidates = Array.from(document.querySelectorAll("div.overflow-y-auto, main div[class*='overflow-y-auto'], main"));
    for (const el of candidates) {
      if (el.scrollHeight > el.clientHeight + 80) {
        return el;
      }
    }
    return document.scrollingElement || document.documentElement;
  }

  private async hydrateFullHistory(): Promise<void> {
    const scrollContainer = this.findScrollContainer();
    if (scrollContainer) {
      scrollContainer.scrollTop = 0;
      await new Promise((resolve) => setTimeout(resolve, 500));
      scrollContainer.scrollTop = scrollContainer.scrollHeight;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }

  private stripNoise(container: HTMLElement): void {
    container.querySelectorAll("button, svg, [aria-hidden='true'], [data-testid*='citation'], .sr-only").forEach((node) => {
      if (node.tagName === "BUTTON" && (node.textContent || "").trim().length > 30) {
        return;
      }
      node.remove();
    });
  }

  private cleanMessageText(text: string): string {
    return text
      .replace(/\bChatGPT said:\s*/gi, "")
      .replace(/\bYou said:\s*/gi, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  public async extractMessages(): Promise<ChatMessage[]> {
    await this.hydrateFullHistory();

    const messages: ChatMessage[] = [];

    const roleNodes = Array.from(document.querySelectorAll("[data-message-author-role], [data-message-role], [data-turn]"));
    if (roleNodes.length > 0) {
      for (const el of roleNodes) {
        const roleAttr = (
          el.getAttribute("data-message-author-role") || 
          el.getAttribute("data-message-role") || 
          el.getAttribute("data-turn") || 
          ""
        ).toLowerCase();

        const isUser = roleAttr.includes("user");
        const role: Role = isUser ? "user" : "assistant";

        const clone = el.cloneNode(true) as HTMLElement;
        this.stripNoise(clone);

        const target = isUser 
          ? (clone.querySelector("[class*='whitespace-pre-wrap']") || clone)
          : (clone.querySelector(".markdown, [class*='markdown']") || clone);

        const content = this.cleanMessageText(target.textContent || "");
        if (content.length > 0) {
          messages.push({
            id: crypto.randomUUID(),
            role,
            content,
            timestamp: Date.now()
          });
        }
      }
      if (messages.length > 0) return messages;
    }

    const articles = Array.from(document.querySelectorAll("article, [data-testid*='conversation-turn'], [class*='conversation-turn']"));
    if (articles.length > 0) {
      for (const article of articles) {
        const hasMarkdown = Boolean(article.querySelector(".markdown, [class*='markdown']"));
        const roleAttr = article.getAttribute("data-message-author-role") || article.querySelector("[data-message-author-role]")?.getAttribute("data-message-author-role");
        const isUser = roleAttr ? roleAttr === "user" : !hasMarkdown;
        const role: Role = isUser ? "user" : "assistant";

        const clone = article.cloneNode(true) as HTMLElement;
        this.stripNoise(clone);

        const target = isUser 
          ? (clone.querySelector("[class*='whitespace-pre-wrap'], [data-user-message-bubble]") || clone)
          : (clone.querySelector(".markdown, [class*='markdown']") || clone);

        const content = this.cleanMessageText(target.textContent || "");
        if (content.length > 0) {
          messages.push({
            id: crypto.randomUUID(),
            role,
            content,
            timestamp: Date.now()
          });
        }
      }
      if (messages.length > 0) return messages;
    }

    const main = document.querySelector("main");
    if (main) {
      const blocks = Array.from(main.querySelectorAll(".markdown, div[class*='whitespace-pre-wrap']"));
      for (const block of blocks) {
        const isUser = block.classList.contains("whitespace-pre-wrap") || block.className.includes("whitespace-pre-wrap");
        const role: Role = isUser ? "user" : "assistant";

        const clone = block.cloneNode(true) as HTMLElement;
        this.stripNoise(clone);

        const content = this.cleanMessageText(clone.textContent || "");
        if (content.length > 0) {
          messages.push({
            id: crypto.randomUUID(),
            role,
            content,
            timestamp: Date.now()
          });
        }
      }
    }

    return messages;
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