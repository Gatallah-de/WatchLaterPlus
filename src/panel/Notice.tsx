import { useEffect } from "preact/hooks";

export interface Notice {
  readonly message: string;
  readonly error?: boolean;
  /** Shows an Undo button. */
  readonly onUndo?: () => void;
}

/** A short message at the bottom of the panel, read out by screen readers. */
export function NoticeBar({ notice, onClose }: { notice: Notice | null; onClose: () => void }) {
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(onClose, notice.onUndo ? 8000 : 4000);
    return () => {
      clearTimeout(timer);
    };
    // onClose is a new function on every render; the timer restarts only for a new notice.
  }, [notice]);

  return (
    <div class="notice-region" role="status" aria-live="polite">
      {notice && (
        <div class={notice.error ? "notice notice--error" : "notice"}>
          <span class="notice__text">{notice.message}</span>
          {notice.onUndo && (
            <button
              type="button"
              class="notice__undo"
              onClick={() => {
                onClose();
                notice.onUndo?.();
              }}
            >
              Undo
            </button>
          )}
          <button type="button" class="notice__close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
      )}
    </div>
  );
}
