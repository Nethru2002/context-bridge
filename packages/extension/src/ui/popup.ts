import { ContextCondenser } from "../../../core/src/condenser.js";
import { HandoverPromptGenerator } from "../../../core/src/generator.js";
import { ConversationParser } from "../../../core/src/parser.js";
import type { ChatMessage, HandoverMode } from "../../../core/src/types.js";

const condenser = new ContextCondenser();
let currentMode: HandoverMode = "smart";
let cachedMessages: ChatMessage[] = [];

const navDom = document.getElementById("nav-dom") as HTMLButtonElement;
const navClip = document.getElementById("nav-clip") as HTMLButtonElement;
const modeSmart = document.getElementById("mode-smart") as HTMLButtonElement;
const modeFull = document.getElementById("mode-full") as HTMLButtonElement;
const panelDom = document.getElementById("panel-dom") as HTMLDivElement;
const panelClip = document.getElementById("panel-clip") as HTMLDivElement;
const btnScrape = document.getElementById("btn-scrape") as HTMLButtonElement;
const btnParseClipboard = document.getElementById("btn-parse-clipboard") as HTMLButtonElement;
const rawClipboardInput = document.getElementById("raw-clipboard-input") as HTMLTextAreaElement;
const synthesizedOutput = document.getElementById("synthesized-output") as HTMLTextAreaElement;
const outputContainer = document.getElementById("output-container") as HTMLDivElement;
const btnCopyOutput = document.getElementById("btn-copy-output") as HTMLButtonElement;
const engineStatus = document.getElementById("engine-status") as HTMLSpanElement;

modeSmart.addEventListener("click", () => {
  if (currentMode === "smart") return;
  currentMode = "smart";
  modeSmart.classList.add("active");
  modeFull.classList.remove("active");
  if (cachedMessages.length > 0) renderCurrentState();
});

modeFull.addEventListener("click", () => {
  if (currentMode === "full") return;
  currentMode = "full";
  modeFull.classList.add("active");
  modeSmart.classList.remove("active");
  if (cachedMessages.length > 0) renderCurrentState();
});

navDom.addEventListener("click", () => {
  navDom.classList.add("active");
  navClip.classList.remove("active");
  panelDom.classList.add("active");
  panelClip.classList.remove("active");
});

navClip.addEventListener("click", () => {
  navClip.classList.add("active");
  navDom.classList.remove("active");
  panelClip.classList.add("active");
  panelDom.classList.remove("active");
});

function renderCurrentState() {
  engineStatus.textContent = "PROCESSING...";
  let prompt = "";

  if (currentMode === "smart") {
    const context = condenser.condense(cachedMessages);
    prompt = HandoverPromptGenerator.generate(context);
  } else {
    prompt = HandoverPromptGenerator.generateFullTranscript(cachedMessages);
  }

  synthesizedOutput.value = prompt;
  outputContainer.style.display = "block";
  engineStatus.textContent = currentMode === "smart" ? "SMART READY" : "TRANSCRIPT READY";
}

function processScrapeResponse(response: { success: boolean; messages?: ChatMessage[]; error?: string } | undefined) {
  if (!response?.success || !response.messages || response.messages.length === 0) {
    engineStatus.textContent = response?.error || "ERR: NO MESSAGES FOUND";
    return;
  }
  cachedMessages = response.messages;
  renderCurrentState();
}

btnScrape.addEventListener("click", async () => {
  engineStatus.textContent = "EXTRACTING...";
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  if (!tab?.id) {
    engineStatus.textContent = "ERR: NO ACTIVE TAB";
    return;
  }

  chrome.tabs.sendMessage(tab.id, { type: "SCRAPE_ACTIVE_CHAT" }, async (response) => {
    if (chrome.runtime.lastError) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id! },
          files: ["dist/content.js"]
        });

        setTimeout(() => {
          chrome.tabs.sendMessage(tab.id!, { type: "SCRAPE_ACTIVE_CHAT" }, (retryResponse) => {
            if (chrome.runtime.lastError) {
              engineStatus.textContent = "ERR: REFRESH TAB";
              return;
            }
            processScrapeResponse(retryResponse);
          });
        }, 300);
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : "ERR: UNSUPPORTED PAGE";
        engineStatus.textContent = errorMsg;
      }
      return;
    }

    processScrapeResponse(response);
  });
});

btnParseClipboard.addEventListener("click", () => {
  const text = rawClipboardInput.value;
  if (!text.trim()) {
    navigator.clipboard.readText().then((clipText) => {
      cachedMessages = ConversationParser.parseRawText(clipText);
      renderCurrentState();
    });
    return;
  }
  cachedMessages = ConversationParser.parseRawText(text);
  renderCurrentState();
});

btnCopyOutput.addEventListener("click", async () => {
  await navigator.clipboard.writeText(synthesizedOutput.value);
  btnCopyOutput.textContent = "COPIED TO CLIPBOARD";
  setTimeout(() => {
    btnCopyOutput.textContent = "Copy Handover Card";
  }, 2000);
});

document.querySelectorAll(".target-btn").forEach((btn) => {
  btn.addEventListener("click", (e) => {
    const targetUrl = (e.target as HTMLElement).getAttribute("data-url");
    if (!targetUrl || !synthesizedOutput.value) return;

    chrome.runtime.sendMessage({
      type: "TRANSFER_CONTEXT_TO_NEW_TAB",
      payload: {
        targetUrl,
        prompt: synthesizedOutput.value
      }
    });
  });
});