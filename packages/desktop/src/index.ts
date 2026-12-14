import { SystemClipboard } from "./clipboard.js";
import { BridgeDaemonServer } from "./server.js";
import { ConversationParser } from "@context-bridge/core/parser.js";
import { ContextCondenser } from "@context-bridge/core/condenser.js";
import { HandoverPromptGenerator } from "@context-bridge/core/generator.js";

const server = new BridgeDaemonServer();
const condenser = new ContextCondenser();

let lastObservedClipboard = "";

async function pollClipboard(): Promise<void> {
  const current = await SystemClipboard.read();
  
  if (current && current !== lastObservedClipboard) {
    lastObservedClipboard = current;

    if (current.includes("Human:") || current.includes("Assistant:") || current.includes("```")) {
      const messages = ConversationParser.parseRawText(current);
      if (messages.length >= 2) {
        const condensedContext = condenser.condense(messages);
        const handoverPrompt = HandoverPromptGenerator.generate(condensedContext);

        await SystemClipboard.write(handoverPrompt);
        lastObservedClipboard = handoverPrompt;

        server.broadcast("CLIPBOARD_RECONFIGURED", {
          originalLength: current.length,
          condensedLength: handoverPrompt.length
        });
      }
    }
  }
}

const intervalId = setInterval(pollClipboard, 800);

process.on("SIGINT", async () => {
  clearInterval(intervalId);
  await server.close();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  clearInterval(intervalId);
  await server.close();
  process.exit(0);
});