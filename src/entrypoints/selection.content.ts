/**
 * Asks for a new list's name inside the page, so "New list…" in the context menu works
 * without leaving it. Replaced by an in-page dialog in M2.
 */

import { browser } from "wxt/browser";
import { defineContentScript } from "wxt/utils/define-content-script";
import type { TabRequest, TabResponses } from "../messaging/protocol";

export default defineContentScript({
  matches: ["http://*/*", "https://*/*"],
  main() {
    browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
      if (sender.id !== browser.runtime.id) return false;
      // Only the background worker sends to tabs, and only TabRequests.
      const request = message as TabRequest;
      switch (request.type) {
        case "askListName": {
          const response: TabResponses["askListName"] = {
            name: window.prompt("Name of the new list:"),
          };
          sendResponse(response);
          break;
        }
        case "showError":
          window.alert(request.message);
          sendResponse({} satisfies TabResponses["showError"]);
          break;
      }
      return false;
    });
  },
});
