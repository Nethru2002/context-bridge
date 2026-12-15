import { HandoverContext, ChatMessage } from "./types.js";
import { ConversationParser } from "./parser.js";

export class HandoverPromptGenerator {
  public static generate(context: HandoverContext): string {
    const buffer: string[] = [];

    buffer.push("### SESSION HANDOVER PROTOCOL (MIGRATED CONTEXT)");
    buffer.push("You are continuing an active session from a depleted environment. Analyze the operational state below and resume execution immediately without welcoming remarks.\n");

    buffer.push("#### 1. PRIMARY OBJECTIVE");
    buffer.push(context.primaryObjective.trim());
    buffer.push("");

    if (context.constraintsAndDecisions.length > 0) {
      buffer.push("#### 2. KEY CONTEXT, DELIVERABLES & CONSTRAINTS");
      for (const item of context.constraintsAndDecisions) {
        buffer.push(`- ${item}`);
      }
      buffer.push("");
    }

    if (context.activeArtifacts.length > 0) {
      buffer.push("#### 3. ACTIVE CODE ARTIFACTS");
      for (const artifact of context.activeArtifacts) {
        buffer.push(`\`\`\`${artifact.language}\n${artifact.code}\n\`\`\``);
      }
      buffer.push("");
    }

    if (context.recentExchanges.length > 0) {
      buffer.push("#### 4. IMMEDIATE PREVIOUS EXCHANGES");
      for (const msg of context.recentExchanges) {
        const actor = msg.role.toUpperCase();
        const cleanContent = ConversationParser.sanitizeContent(msg.content);
        buffer.push(`**[${actor}]**: ${cleanContent.trim()}`);
      }
      buffer.push("");
    }

    buffer.push("#### 5. TARGET INSTRUCTION");
    buffer.push(context.pendingNextStep.trim());
    buffer.push("\nAcknowledge your understanding of this state and proceed directly with executing the instruction.");

    return buffer.join("\n");
  }

  public static generateFullTranscript(messages: ChatMessage[]): string {
    const buffer: string[] = [];

    buffer.push("### FULL SESSION TRANSCRIPT (MIGRATED CONTEXT)");
    buffer.push("The following is the complete, unabridged conversational history from a previous session. Ingest this historical context and maintain continuity for upcoming instructions.\n");

    for (const msg of messages) {
      const actor = msg.role.toUpperCase();
      const cleanContent = ConversationParser.sanitizeContent(msg.content);
      buffer.push(`---`);
      buffer.push(`**[${actor}]**:`);
      buffer.push(cleanContent.trim());
      buffer.push("");
    }

    buffer.push("---");
    buffer.push("#### TARGET INSTRUCTION");
    const lastMsg = messages[messages.length - 1];
    if (lastMsg && lastMsg.role === "assistant") {
      buffer.push("All previous deliverables have been provided in full above. Acknowledge receipt of this transcript and stand by for the user's next prompt.");
    } else if (lastMsg && lastMsg.role === "user") {
      const cleanLast = ConversationParser.sanitizeContent(lastMsg.content);
      buffer.push(`Execute the final pending user request above: "${cleanLast.trim()}"`);
    } else {
      buffer.push("Acknowledge receipt of this transcript and await the next instruction.");
    }

    return buffer.join("\n");
  }
}