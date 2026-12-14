import { WebSocketServer, WebSocket } from "ws";
import { ConversationParser } from "@context-bridge/core/parser.js";
import { ContextCondenser } from "@context-bridge/core/condenser.js";
import { HandoverPromptGenerator } from "@context-bridge/core/generator.js";

export class BridgeDaemonServer {
  private wss: WebSocketServer;
  private condenser: ContextCondenser;

  constructor(port = 49152) {
    this.wss = new WebSocketServer({ port });
    this.condenser = new ContextCondenser();
    this.initialize();
  }

  private initialize(): void {
    this.wss.on("connection", (ws: WebSocket) => {
      ws.on("message", (raw: string) => {
        try {
          const envelope = JSON.parse(raw.toString());
          if (envelope.action === "PROCESS_RAW_TEXT") {
            const messages = ConversationParser.parseRawText(envelope.payload);
            const context = this.condenser.condense(messages);
            const compiledPrompt = HandoverPromptGenerator.generate(context);
            
            ws.send(JSON.stringify({
              status: "SUCCESS",
              result: compiledPrompt
            }));
          }
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : "UNKNOWN_ERROR";
          ws.send(JSON.stringify({ status: "ERROR", message }));
        }
      });
    });
  }

  public broadcast(event: string, data: unknown): void {
    const payload = JSON.stringify({ event, data });
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  public close(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.wss.close((err) => (err ? reject(err) : resolve()));
    });
  }
}