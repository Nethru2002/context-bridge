import { ChatMessage, ExtractedCodeBlock, Role } from "./types.js";

export class ConversationParser {
  private static readonly CODE_BLOCK_REGEX = /```(\w*)\n([\s\S]*?)```/g;
  private static readonly SPEAKER_LABEL_REGEX = /^(User|Human|Assistant|AI|System|Model):\s*/im;

  public static sanitizeContent(text: string): string {
    return text
      .trim()
      .replace(/^[\s\u200B\uFEFF\u00A0]*(You|Grok)(?=[A-Z\s])/gim, "")
      .replace(/^[\s\u200B\uFEFF\u00A0]*(You|Grok)\b/gim, "")
      .replace(/\b(Gemini said|You said|ChatGPT said|Claude responded:?)\b\s*/gi, "")
      .replace(/[\uE000-\uF8FF]/g, "")
      .replace(/\d+\s*(hours?|minutes?|days?|seconds?)\s*ago.*$/gim, "")
      .replace(/\b\d{1,2}:\d{2}\s*(AM|PM)\b/gi, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  public static extractCodeBlocks(markdown: string): ExtractedCodeBlock[] {
    const blocks: ExtractedCodeBlock[] = [];
    let match: RegExpExecArray | null;
    
    while ((match = this.CODE_BLOCK_REGEX.exec(markdown)) !== null) {
      blocks.push({
        language: match[1]?.trim() || "plaintext",
        code: match[2]?.trim() || ""
      });
    }

    return blocks;
  }

  public static parseRawText(rawText: string): ChatMessage[] {
    const cleanText = this.sanitizeContent(rawText);
    const lines = cleanText.split("\n");
    const messages: ChatMessage[] = [];
    let currentRole: Role = "user";
    let currentBuffer: string[] = [];

    const flushBuffer = () => {
      if (currentBuffer.length > 0) {
        messages.push({
          id: crypto.randomUUID(),
          role: currentRole,
          content: currentBuffer.join("\n").trim(),
          timestamp: Date.now()
        });
        currentBuffer = [];
      }
    };

    for (const line of lines) {
      const match = line.match(this.SPEAKER_LABEL_REGEX);
      if (match) {
        flushBuffer();
        const label = match[1].toLowerCase();
        currentRole = (label === "user" || label === "human") ? "user" : "assistant";
        const contentAfterLabel = line.replace(this.SPEAKER_LABEL_REGEX, "");
        if (contentAfterLabel.trim()) {
          currentBuffer.push(contentAfterLabel);
        }
      } else {
        currentBuffer.push(line);
      }
    }

    flushBuffer();

    if (messages.length === 0 && cleanText.trim()) {
      messages.push({
        id: crypto.randomUUID(),
        role: "user",
        content: cleanText.trim(),
        timestamp: Date.now()
      });
    }

    return messages;
  }
}