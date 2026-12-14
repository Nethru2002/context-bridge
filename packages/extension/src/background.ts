interface TransferSessionPayload {
  prompt: string;
  targetUrl: string;
}

chrome.runtime.onMessage.addListener(
  (
    message: { type: string; payload: TransferSessionPayload },
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: { success: boolean; error?: string }) => void
  ) => {
    if (message.type === "TRANSFER_CONTEXT_TO_NEW_TAB") {
      const payload: TransferSessionPayload = message.payload;

      chrome.tabs.create({ url: payload.targetUrl }, (tab: chrome.tabs.Tab) => {
        if (!tab.id) {
          sendResponse({ success: false, error: "TAB_CREATION_FAILED" });
          return;
        }

        const tabId = tab.id;
        const listener = (updatedTabId: number, changeInfo: chrome.tabs.TabChangeInfo) => {
          if (updatedTabId === tabId && changeInfo.status === "complete") {
            chrome.tabs.onUpdated.removeListener(listener);

            setTimeout(() => {
              chrome.tabs.sendMessage(
                tabId,
                {
                  type: "INJECT_HANDOVER_PROMPT",
                  payload: { prompt: payload.prompt }
                },
                (res: { success?: boolean } | undefined) => {
                  sendResponse({ success: Boolean(res?.success) });
                }
              );
            }, 1500);
          }
        };

        chrome.tabs.onUpdated.addListener(listener);
      });

      return true;
    }
  }
);