import { PlatformAdapter, ChatMessage, Role } from "./base.js";

export class ChatGPTAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("chatgpt.com") || url.includes("chat.openai.com");
  }

  public async extractMessages(): Promise<ChatMessage[]> {
    const messageElements = document.querySelectorAll("[data-message-author-role]");
    const messages: ChatMessage[] = [];

    messageElements.forEach((el) => {
      const roleAttr = el.getAttribute("data-message-author-role");
      const role: Role = roleAttr === "assistant" ? "assistant" : "user";
      const textContainer = el.querySelector(".markdown, .whitespace-pre-wrap") || el;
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
    const inputElement = document.querySelector("#prompt-textarea") as HTMLTextAreaElement | HTMLElement;
    if (!inputElement) return false;

    if (inputElement.tagName === "TEXTAREA") {
      (inputElement as HTMLTextAreaElement).value = prompt;
    } else {
      inputElement.innerText = prompt;
    }

    inputElement.dispatchEvent(new Event("input", { bubbles: true }));
    inputElement.dispatchEvent(new Event("change", { bubbles: true }));
    inputElement.focus();
    return true;
  }
}