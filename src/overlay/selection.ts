/** The text selected in the page, including inside a focused text field. */
export function selectedText(): string {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    // Some input types (email, number) have no selection API and report null.
    const { selectionStart: start, selectionEnd: end, value } = active;
    if (start !== null && end !== null && end > start) return value.slice(start, end);
  }
  return window.getSelection()?.toString() ?? "";
}
