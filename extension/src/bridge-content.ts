import { isLadderOrigin } from "./ladderOrigins";
import { relayPageMessage } from "./syncRelay";

function sendRuntime(message: { type: string }): Promise<unknown> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(response);
    });
  });
}

window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  if (!isLadderOrigin(event.origin) || event.origin !== window.location.origin) return;
  void relayPageMessage(event.data, sendRuntime, { version: chrome.runtime.getManifest().version })
    .then((reply) => {
      if (!reply) return;
      window.postMessage(reply, event.origin);
    })
    .catch(() => undefined);
});
