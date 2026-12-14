import { PlatformAdapter } from "./adapters/base.js";
import { ChatGPTAdapter } from "./adapters/chatgpt.js";
import { ClaudeAdapter } from "./adapters/claude.js";
import { GeminiAdapter } from "./adapters/gemini.js";
import { DeepSeekAdapter } from "./adapters/deepseek.js";
import { GrokAdapter } from "./adapters/grok.js";
import { MistralAdapter } from "./adapters/mistral.js";

const adapters: PlatformAdapter[] = [
  new ChatGPTAdapter(),
  new ClaudeAdapter(),
  new GeminiAdapter(),
  new DeepSeekAdapter(),
  new GrokAdapter(),
  new MistralAdapter()
];

function resolveAdapter(): PlatformAdapter | null {
  const currentUrl = window.location.href;
  return adapters.find((adapter) => adapter.isCompatible(currentUrl)) || null;
}

chrome.runtime.onMessage.addListener(
  (
    request: { type: string; payload?: { prompt: string } },
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: { success: boolean; messages?: any[]; error?: string }) => void
  ) => {
    const adapter = resolveAdapter();

    if (request.type === "SCRAPE_ACTIVE_CHAT") {
      if (!adapter) {
        sendResponse({ success: false, error: "UNSUPPORTED_DOM_PLATFORM" });
        return true;
      }

      adapter.extractMessages()
        .then((messages) => sendResponse({ success: true, messages }))
        .catch((err: Error) => sendResponse({ success: false, error: err.message }));
      return true;
    }

    if (request.type === "INJECT_HANDOVER_PROMPT" && request.payload) {
      if (!adapter) {
        sendResponse({ success: false, error: "UNSUPPORTED_DOM_PLATFORM" });
        return true;
      }

      adapter.injectPrompt(request.payload.prompt)
        .then((ok) => sendResponse({ success: ok }))
        .catch((err: Error) => sendResponse({ success: false, error: err.message }));
      return true;
    }
  }
);