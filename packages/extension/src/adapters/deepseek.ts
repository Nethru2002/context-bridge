import { PlatformAdapter, ChatMessage, Role } from "./base.js";

export class DeepSeekAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("chat.deepseek.com");
  }

  public async extractMessages(): Promise<ChatMessage[]> {
    const nodes = document.querySelectorAll(".chat-message, [class*='message-item']");
    const messages: ChatMessage[] = [];

    nodes.forEach((el) => {
      const isUser = el.className.includes("user") || el.querySelector("[class*='avatar-user']");
      const role: Role = isUser ? "user" : "assistant";
      const textContainer = el.querySelector("[class*='text-content'], .markdown") || el;
      const content = textContainer.textContent || "";

      if (content.trim()) {
        messages.push({
          id: crypto.randomUUID(),
          role,
          content: content.trim(),
          timestamp: Date.now()
        });
      }
    });

    return messages;
  }

  public async injectPrompt(prompt: string): Promise<boolean> {
    const textarea = document.querySelector("textarea") as HTMLTextAreaElement;
    if (!textarea) return false;

    textarea.value = prompt;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
    textarea.focus();
    return true;
  }
}