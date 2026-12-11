import { useEffect, useRef } from 'react';

// Delete confirmation for the admin Help & Safety pages. Uses the admin's own .adm-dialog look.
// Escape and the buttons are handled here; the parent decides what "confirm" does.
export default function DeleteReportsDialog({
  title,
  message,
  confirmLabel,
  busy,
  error,
  onConfirm,
  onCancel,
}) {
  const ref = useRef(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open && typeof d.showModal === 'function') d.showModal();
    return () => {
      if (d && d.open) d.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="adm-dialog"
      aria-labelledby="adm-del-title"
      aria-describedby="adm-del-msg"
      onCancel={(e) => {
        e.preventDefault(); // Escape: we close it ourselves, and never while deleting
        if (!busy) onCancel();
      }}
    >
      <h2 id="adm-del-title">{title}</h2>
      <p id="adm-del-msg">{message}</p>

      {error && (
        <div className="adm-error" role="alert">
          {error}
        </div>
      )}

      <div className="adm-actions">
        <button type="button" className="adm-btn" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="adm-btn adm-btn-danger" onClick={onConfirm} disabled={busy}>
          {busy ? 'Deleting…' : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
