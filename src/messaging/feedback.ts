/** Wording of the confirmations shown after saving, shared by the background and the overlay. */

import type { Item, Result } from "../core/schema";
import type { OverlayCall } from "./protocol";

export function savedToast(
  result: Result<{ item: Item; added: boolean }>,
  listName: string,
): OverlayCall & { kind: "toast" } {
  if (!result.ok) return { kind: "toast", message: result.error, error: true };
  const { item, added } = result;
  return added
    ? { kind: "toast", message: `Saved “${item.title}” to ${listName}.`, undoItemId: item.id }
    : { kind: "toast", message: `“${item.title}” is already in ${listName}.` };
}
