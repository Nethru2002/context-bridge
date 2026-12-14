import { PlatformAdapter, ChatMessage, Role } from "./base.js";

export class GeminiAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("gemini.google.com");
  }

  public async extractMessages(): Promise<ChatMessage[]> {
    const query = document.querySelectorAll(".conversation-container, message-content");
    const messages: ChatMessage[] = [];

    query.forEach((el) => {
      const isUser = el.closest(".user-query-container") || el.getAttribute("align") === "right";
      const role: Role = isUser ? "user" : "assistant";
      const content = el.textContent || "";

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
    const inputField = document.querySelector(".ql-editor, textarea, [contenteditable='true']") as HTMLElement;
    if (!inputField) return false;

    inputField.focus();
    if (inputField.tagName === "TEXTAREA") {
      (inputField as HTMLTextAreaElement).value = prompt;
    } else {
      document.execCommand("insertText", false, prompt);
    }
    inputField.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
}