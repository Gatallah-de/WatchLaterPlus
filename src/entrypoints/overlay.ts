/**
 * The in-page overlay, built as `/overlay.js`. It is not a content script: the background
 * worker injects it only into the tab the person just used the context menu or the
 * shortcut in (see background/capture.ts), so the extension needs no access to any site.
 */

import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { OVERLAY_GLOBAL, type OverlayCall } from "../messaging/protocol";
import { openDialog } from "../overlay/dialog";
import { selectedText } from "../overlay/selection";
import { showToast } from "../overlay/toast";

function show(call: OverlayCall): void {
  switch (call.kind) {
    case "toast":
      showToast(call);
      break;
    case "saveDialog":
      void openDialog({ mode: "pick", title: selectedText() });
      break;
    case "newListDialog":
      void openDialog({ mode: "new", title: call.title });
      break;
  }
}

export default defineUnlistedScript(() => {
  // Injected again for every save; the extension's isolated world keeps the first copy.
  const scope = globalThis as Record<string, unknown>;
  if (typeof scope[OVERLAY_GLOBAL] !== "function") scope[OVERLAY_GLOBAL] = show;
});
