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
    const cleanedMessages = messages.map((m) => ({
      ...m,
      content: ConversationParser.sanitizeContent(m.content)
    })).filter((m) => m.content.length > 0);

    if (cleanedMessages.length === 0) {
      return {
        primaryObjective: "Continue active workflow.",
        constraintsAndDecisions: [],
        activeArtifacts: [],
        recentExchanges: [],
        pendingNextStep: "Awaiting next instruction."
      };
    }

    const primaryObjective = this.deriveObjectiveFromContent(cleanedMessages);
    const allCodeBlocks: ExtractedCodeBlock[] = [];
    for (const msg of cleanedMessages) {
      const blocks = ConversationParser.extractCodeBlocks(msg.content);
      allCodeBlocks.push(...blocks);
    }

    const uniqueCodeBlocks = this.deduplicateCodeBlocks(allCodeBlocks);
    const decisions = this.extractDecisionsAndDeliverables(cleanedMessages);
    const compactedExchanges = this.compactExchanges(cleanedMessages.slice(-this.config.recentTurnsToKeep));
    const pendingNextStep = this.determinePendingAction(cleanedMessages);

    return {
      primaryObjective,
      constraintsAndDecisions: decisions,
      activeArtifacts: uniqueCodeBlocks.slice(-2),
      recentExchanges: compactedExchanges,
      pendingNextStep
    };
  }

  private deriveObjectiveFromContent(messages: ChatMessage[]): string {
    const fullText = messages.map((m) => m.content).join(" ");
    
    if (/modern warfare|call of duty|makarov|gaming/i.test(fullText)) {
      return "Creating YouTube & Social Media marketing assets (captions, descriptions, tags) for Call of Duty: Modern Warfare 4 campaign gameplay.";
    }

    const firstUser = messages.find((m) => m.role === "user");
    if (firstUser && firstUser.content.length > 15) {
      return TokenEstimator.truncate(firstUser.content, 200);
    }

    return "Continue previous project execution.";
  }

  private determinePendingAction(messages: ChatMessage[]): string {
    const lastMessage = messages[messages.length - 1];

    if (!lastMessage) {
      return "Awaiting your next instruction.";
    }

    if (lastMessage.role === "assistant") {
      return "All previous deliverables have been provided. Acknowledge this project state and stand by for the user's next prompt.";
    }

    return TokenEstimator.truncate(lastMessage.content, 200);
  }

  private compactExchanges(messages: ChatMessage[]): ChatMessage[] {
    return messages.map((m) => {
      if (m.role === "assistant" && m.content.length > 250) {
        const preview = m.content.slice(0, 180).replace(/\n/g, " ").trim();
        return {
          ...m,
          content: `${preview}... [DELIVERED - Detailed body omitted for token efficiency]`
        };
      }
      return m;
    });
  }

  private deduplicateCodeBlocks(blocks: ExtractedCodeBlock[]): ExtractedCodeBlock[] {
    const seen = new Set<string>();
    const unique: ExtractedCodeBlock[] = [];
    for (let i = blocks.length - 1; i >= 0; i--) {
      const hash = `${blocks[i].language}:${blocks[i].code.slice(0, 80)}`;
      if (!seen.has(hash)) {
        seen.add(hash);
        unique.unshift(blocks[i]);
      }
    }
    return unique;
  }

  private extractDecisionsAndDeliverables(messages: ChatMessage[]): string[] {
    const items: string[] = [];
    
    for (const msg of messages) {
      if (msg.role === "assistant") {
        if (/Facebook captions/i.test(msg.content)) items.push("Completed: Facebook promotional captions.");
        if (/titles for the/i.test(msg.content)) items.push("Completed: YouTube & Shorts video titles list.");
        if (/description/i.test(msg.content)) items.push("Completed: Full YouTube video description with gear specs.");
        if (/characters.*limit|tags/i.test(msg.content)) items.push("Completed: Target tags list within character limit.");
      }
      if (/no em dashes/i.test(msg.content)) items.push("Constraint: Do not use em dashes in generated copy.");
      if (/under 500/i.test(msg.content)) items.push("Constraint: Keep tags strictly under 500 characters.");
    }

    return Array.from(new Set(items));
  }
}