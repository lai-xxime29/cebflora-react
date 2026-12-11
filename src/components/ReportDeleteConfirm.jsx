import { useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';

// Confirmation dialog shown inside the Help & Safety popup (user and admin sides).
// The parent handles Escape; this only handles focus and the buttons.
export default function ReportDeleteConfirm({
  title,
  message,
  confirmLabel,
  busy,
  error,
  onConfirm,
  onCancel,
}) {
  const cancelRef = useRef(null);

  // Start on "Cancel" so a stray Enter key never deletes anything
  useEffect(() => {
    if (cancelRef.current) cancelRef.current.focus();
  }, []);

  return (
    <div
      className="hs-confirm-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="hs-confirm-title"
      aria-describedby="hs-confirm-msg"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="hs-confirm">
        <div className="hs-confirm-icon" aria-hidden="true">
          <Trash2 size={22} />
        </div>
        <h3 id="hs-confirm-title">{title}</h3>
        <p id="hs-confirm-msg" className="hs-confirm-msg">
          {message}
        </p>

        {error && (
          <p className="hs-error hs-error-block" role="alert">
            {error}
          </p>
        )}

        <div className="hs-actions">
          <button
            ref={cancelRef}
            type="button"
            className="hs-btn hs-btn-ghost"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="hs-btn hs-btn-delete"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Deleting...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
