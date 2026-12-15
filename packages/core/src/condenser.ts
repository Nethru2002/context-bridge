import { ChatMessage, HandoverContext, ExtractedCodeBlock } from "./types.js";
import { ConversationParser } from "./parser.js";
import { TokenEstimator } from "./tokenizer.js";

export interface CondenserConfig {
  maxContextTokens: number;
  recentTurnsToKeep: number;
}

export class ContextCondenser {
  private config: CondenserConfig;

  constructor(config: CondenserConfig = { maxContextTokens: 2500, recentTurnsToKeep: 4 }) {
    this.config = config;
  }

  public condense(messages: ChatMessage[]): HandoverContext {
    const cleanedMessages = messages
      .map((m) => ({
        ...m,
        content: ConversationParser.sanitizeContent(m.content)
      }))
      .filter((m) => m.content.length > 0);

    if (cleanedMessages.length === 0) {
      return {
        primaryObjective: "Continue active workflow.",
        constraintsAndDecisions: [],
        activeArtifacts: [],
        recentExchanges: [],
        pendingNextStep: "Awaiting next instruction."
      };
    }

    const primaryObjective = this.deriveObjective(cleanedMessages);
    const allCodeBlocks: ExtractedCodeBlock[] = [];
    for (const msg of cleanedMessages) {
      const blocks = ConversationParser.extractCodeBlocks(msg.content);
      allCodeBlocks.push(...blocks);
    }

    const uniqueCodeBlocks = this.deduplicateCodeBlocks(allCodeBlocks);
    const keyFactsAndConstraints = this.extractDynamicFactsAndConstraints(cleanedMessages);
    const recentSlice = cleanedMessages.slice(-this.config.recentTurnsToKeep);
    const compactedExchanges = this.compactExchanges(recentSlice, cleanedMessages.length);
    const pendingNextStep = this.determinePendingAction(cleanedMessages);

    return {
      primaryObjective,
      constraintsAndDecisions: keyFactsAndConstraints,
      activeArtifacts: uniqueCodeBlocks.slice(-2),
      recentExchanges: compactedExchanges,
      pendingNextStep
    };
  }

  private deriveObjective(messages: ChatMessage[]): string {
    const firstUser = messages.find((m) => m.role === "user");
    const firstAssistant = messages.find((m) => m.role === "assistant");

    if (firstUser) {
      const strippedText = firstUser.content
        .replace(/\[(?:ATTACHED IMAGE|UPLOADED DOCUMENT|UPLOADED ATTACHMENT|IMAGE)[^\]]*\]/gi, "")
        .trim();

      if (strippedText.length < 40 && firstAssistant) {
        const assistantLead = firstAssistant.content.split("\n").find((l) => l.trim().length > 0)?.trim() || "";
        return TokenEstimator.truncate(`${firstUser.content.trim()} — Context: ${assistantLead}`, 220);
      }

      return TokenEstimator.truncate(firstUser.content, 220);
    }

    if (firstAssistant) {
      return TokenEstimator.truncate(firstAssistant.content.split("\n")[0] || "Continue session.", 200);
    }

    return "Continue previous session.";
  }

  private determinePendingAction(messages: ChatMessage[]): string {
    const lastMessage = messages[messages.length - 1];

    if (!lastMessage) {
      return "Awaiting your next instruction.";
    }

    if (lastMessage.role === "assistant") {
      return "All previous responses have been delivered. Acknowledge this context state and stand by for the user's next prompt.";
    }

    return TokenEstimator.truncate(lastMessage.content, 250);
  }

  private compactExchanges(messages: ChatMessage[], totalHistoryLength: number): ChatMessage[] {
    const charLimitPerTurn = totalHistoryLength <= 4 ? 1400 : 300;

    return messages.map((m) => {
      if (m.role === "assistant" && m.content.length > charLimitPerTurn) {
        let preview = m.content.slice(0, charLimitPerTurn);
        const lastNewline = preview.lastIndexOf("\n");
        const lastSpace = preview.lastIndexOf(" ");

        if (lastNewline > charLimitPerTurn * 0.75) {
          preview = preview.slice(0, lastNewline);
        } else if (lastSpace > charLimitPerTurn * 0.75) {
          preview = preview.slice(0, lastSpace);
        }

        return {
          ...m,
          content: `${preview.trim()}\n... [TRUNCATED - Switch to Full Transcript mode for complete body]`
        };
      }
      return m;
    });
  }

  private deduplicateCodeBlocks(blocks: ExtractedCodeBlock[]): ExtractedCodeBlock[] {
    const seen = new Set<string>();
    const unique: ExtractedCodeBlock[] = [];
    for (let i = blocks.length - 1; i >= 0; i--) {
      if (blocks[i].code.includes("not supported on your current device")) continue;
      const hash = `${blocks[i].language}:${blocks[i].code.slice(0, 80)}`;
      if (!seen.has(hash)) {
        seen.add(hash);
        unique.unshift(blocks[i]);
      }
    }
    return unique;
  }

  private extractDynamicFactsAndConstraints(messages: ChatMessage[]): string[] {
    const extracted: string[] = [];
    const constraintRegex = /\b(do not|don't|never|avoid|without|must be|strictly|under \d+|only use|decided to|agreed on|selected|recommendation:)\b/i;

    for (const msg of messages) {
      const lines = msg.content.split("\n");
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith("<")) continue;

        if (line.startsWith("### ") && line.length < 80) {
          extracted.push(`Topic Covered: ${line.replace(/^#+\s*/, "").trim()}`);
          continue;
        }

        if (constraintRegex.test(line)) {
          const clean = line
            .replace(/^(\d+\.|\-|\*)\s+/, "")
            .replace(/\*\*/g, "")
            .trim();
          if (clean.length > 12 && clean.length < 180) {
            extracted.push(clean);
          }
        }
      }
    }

    return Array.from(new Set(extracted)).slice(0, 8);
  }
}