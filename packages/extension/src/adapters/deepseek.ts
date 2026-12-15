import { PlatformAdapter, ChatMessage, Role } from "./base.js";
import { DomToMarkdownSerializer } from "../../../core/src/serializer.js";

export class DeepSeekAdapter implements PlatformAdapter {
  public isCompatible(url: string): boolean {
    return url.includes("chat.deepseek.com");
  }

  private isUserRoleIdentifier(value: unknown): boolean {
    const str = String(value || "").toUpperCase();
    return (
      str.includes("USER") || 
      str.includes("HUMAN") || 
      str.includes("REQUEST") || 
      str.includes("QUESTION")
    );
  }

  private async fetchConversationFromApi(sessionId: string): Promise<ChatMessage[] | null> {
    try {
      let token = "";
      const rawUserToken = localStorage.getItem("userToken");
      if (rawUserToken) {
        try {
          const parsed = JSON.parse(rawUserToken);
          token = parsed.value || rawUserToken;
        } catch {
          token = rawUserToken;
        }
      }

      const headers: Record<string, string> = {
        "Accept": "application/json"
      };

      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const apiUrl = `/api/v0/chat/history_messages?chat_session_id=${encodeURIComponent(sessionId)}`;
      const response = await fetch(apiUrl, {
        method: "GET",
        credentials: "include",
        headers
      });

      if (!response.ok) return null;

      const data = await response.json();
      const rawMessages = 
        data?.data?.biz_data?.chat_messages || 
        data?.biz_data?.chat_messages || 
        data?.chat_messages;

      if (!Array.isArray(rawMessages) || rawMessages.length === 0) return null;

      const results: ChatMessage[] = [];

      for (const item of rawMessages) {
        const fileTokens: string[] = [];
        if (Array.isArray(item.files)) {
          for (const f of item.files) {
            const name = f.file_name || f.name || "document";
            fileTokens.push(`[UPLOADED DOCUMENT: "${name}"]`);
          }
        }

        if (Array.isArray(item.fragments) && item.fragments.length > 0) {
          let addedFileToken = false;
          for (const frag of item.fragments) {
            const fragType = String(frag.type || "").toUpperCase();
            if (
              fragType.includes("REQUEST") || 
              fragType.includes("RESPONSE") || 
              fragType.includes("QUESTION") || 
              fragType.includes("ANSWER")
            ) {
              const role: Role = this.isUserRoleIdentifier(frag.type) ? "user" : "assistant";
              let text = (frag.content || "").trim();
              if (role === "user" && !addedFileToken && fileTokens.length > 0) {
                text = `${fileTokens.join("\n")}\n\n${text}`.trim();
                addedFileToken = true;
              }
              if (text.length > 0) {
                results.push({
                  id: item.message_id ? `${item.message_id}-${frag.type}` : crypto.randomUUID(),
                  role,
                  content: text,
                  timestamp: item.inserted_at ? new Date(item.inserted_at * 1000).getTime() : Date.now()
                });
              }
            }
          }
        } else {
          const isUser = this.isUserRoleIdentifier(item.role || item.sender || item.message_type || item.type);
          const role: Role = isUser ? "user" : "assistant";
          const rawText = (item.content || item.text || "").trim();
          const combined = isUser && fileTokens.length > 0
            ? `${fileTokens.join("\n")}\n\n${rawText}`.trim()
            : rawText;

          if (combined.length > 0) {
            results.push({
              id: item.message_id || crypto.randomUUID(),
              role,
              content: combined,
              timestamp: item.inserted_at ? new Date(item.inserted_at * 1000).getTime() : Date.now()
            });
          }
        }
      }

      return results.length > 0 ? results : null;
    } catch {
      return null;
    }
  }

  private findScrollContainer(): HTMLElement {
    const candidates = Array.from(
      document.querySelectorAll("div[class*='chat-scroll-container'], div[class*='chat-messages'], div[class*='scroll'], main")
    );

    for (const el of candidates) {
      const html = el as HTMLElement;
      if (html.scrollHeight > html.clientHeight + 80) {
        return html;
      }
    }

    return (document.scrollingElement || document.documentElement) as HTMLElement;
  }

  private extractVisibleSlice(): ChatMessage[] {
    const candidateSelectors = [
      "div[class*='message-item']",
      "div[class*='chat-message']",
      "div[class*='user-message']",
      "div[class*='assistant-message']",
      "div[class*='ds-message']"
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

    const slice: ChatMessage[] = [];

    for (const el of processedNodes) {
      const hasMarkdown = Boolean(
        el.querySelector(".ds-markdown, .markdown-body, div[class*='markdown'], div[class*='ds-think']")
      );

      const isUser = 
        Boolean(el.closest("[class*='user']")) ||
        el.className.includes("user") ||
        Boolean(el.querySelector("[class*='avatar-user']")) ||
        !hasMarkdown;

      const role: Role = isUser ? "user" : "assistant";

      const clone = el.cloneNode(true) as HTMLElement;
      DomToMarkdownSerializer.preserveDocumentElements(clone, role);
      clone.querySelectorAll(
        "button, svg, [aria-hidden='true'], [class*='feedback'], [class*='action'], [class*='ds-think'], [class*='code-info'], [class*='md-code-block-banner'], details"
      ).forEach((n) => {
        if (n.tagName === "BUTTON" && n.querySelector("img")) {
          const img = n.querySelector("img");
          if (img) n.replaceWith(img);
          return;
        }
        n.remove();
      });

      const content = DomToMarkdownSerializer.serialize(clone);

      if (content.length > 0) {
        slice.push({
          id: crypto.randomUUID(),
          role,
          content,
          timestamp: Date.now()
        });
      }
    }

    return slice;
  }

  private mergeSlices(accumulated: ChatMessage[], incoming: ChatMessage[]): void {
    if (accumulated.length === 0) {
      accumulated.push(...incoming);
      return;
    }

    let matchIndex = -1;

    for (let i = 0; i < accumulated.length; i++) {
      let isMatch = true;
      for (let j = 0; j < incoming.length && (i + j) < accumulated.length; j++) {
        if (
          accumulated[i + j].role !== incoming[j].role ||
          accumulated[i + j].content !== incoming[j].content
        ) {
          isMatch = false;
          break;
        }
      }

      if (isMatch && (accumulated.length - i) <= incoming.length) {
        matchIndex = i;
        break;
      }
    }

    if (matchIndex !== -1) {
      const overlapCount = accumulated.length - matchIndex;
      accumulated.push(...incoming.slice(overlapCount));
    } else {
      accumulated.push(...incoming);
    }
  }

  public async extractMessages(): Promise<ChatMessage[]> {
    const sessionMatch = window.location.pathname.match(/(?:s\/|\/chat\/)([a-zA-Z0-9_\-]+)/);
    if (sessionMatch && sessionMatch[1]) {
      const apiMessages = await this.fetchConversationFromApi(sessionMatch[1]);
      if (apiMessages && apiMessages.length > 0) {
        return apiMessages;
      }
    }

    const container = this.findScrollContainer();
    const originalScrollTop = container.scrollTop;

    container.scrollTop = 0;
    await new Promise((resolve) => setTimeout(resolve, 400));

    let prevHeight = 0;
    let attempts = 0;
    while (container.scrollTop === 0 && attempts < 5) {
      if (container.scrollHeight === prevHeight) break;
      prevHeight = container.scrollHeight;
      container.scrollTop = 0;
      await new Promise((resolve) => setTimeout(resolve, 250));
      attempts++;
    }

    const accumulatedMessages: ChatMessage[] = [];
    let lastPosition = -1;

    while (true) {
      const currentSlice = this.extractVisibleSlice();
      this.mergeSlices(accumulatedMessages, currentSlice);

      const isBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 10;
      const isStuck = container.scrollTop === lastPosition;

      if (isBottom || isStuck) {
        break;
      }

      lastPosition = container.scrollTop;
      container.scrollTop += Math.max(container.clientHeight * 0.75, 300);
      await new Promise((resolve) => setTimeout(resolve, 150));
    }

    const finalSlice = this.extractVisibleSlice();
    this.mergeSlices(accumulatedMessages, finalSlice);

    container.scrollTop = originalScrollTop;

    return accumulatedMessages;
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