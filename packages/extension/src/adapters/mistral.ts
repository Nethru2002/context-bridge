import { PlatformAdapter, ChatMessage, Role } from "./base.js";
import { DomToMarkdownSerializer } from "../../../core/src/serializer.js";

export class MistralAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("chat.mistral.ai");
  }

  private async hydrateFullHistory(): Promise<void> {
    const scrollContainer = 
      document.querySelector("main div.overflow-y-auto, [class*='chat-container']") || 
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
      "[data-testid='chat-message']",
      "div[class*='message-container']",
      "div[class*='chat-turn']"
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
        el.getAttribute("data-role") === "user" ||
        el.className.includes("user") ||
        Boolean(el.closest("[data-role='user']"));

      const role: Role = isUser ? "user" : "assistant";

      const clone = el.cloneNode(true) as HTMLElement;
      DomToMarkdownSerializer.preserveDocumentElements(clone, role);
      clone.querySelectorAll("button, svg, [aria-hidden='true'], [class*='code-header']").forEach((n) => {
        if (n.tagName === "BUTTON" && n.querySelector("img")) {
          const img = n.querySelector("img");
          if (img) n.replaceWith(img);
          return;
        }
        n.remove();
      });

      const content = DomToMarkdownSerializer.serialize(clone);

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
    const textarea = document.querySelector("textarea") as HTMLTextAreaElement;
    if (!textarea) return false;

    textarea.focus();
    textarea.value = prompt;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
}