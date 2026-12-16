import { AlertTriangle, X } from 'lucide-react';
import { useEffect, useId } from 'react';

export interface ConfirmDialogProps {
  open: boolean;
  mode?: 'confirm' | 'alert';
  tone?: 'danger' | 'warning' | 'info';
  title: string;
  message: string;
  bullets?: string[];
  footerNote?: string;
  confirmLabel: string;
  secondaryLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onSecondary?: () => void;
  onCancel: () => void;
}

const TONE_COLOR: Record<NonNullable<ConfirmDialogProps['tone']>, string> = {
  danger: 'var(--sig-red)',
  warning: 'var(--sig-amber)',
  info: 'var(--accent-primary)',
};

export function ConfirmDialog({
  open,
  mode = 'confirm',
  tone = 'warning',
  title,
  message,
  bullets,
  footerNote,
  confirmLabel,
  secondaryLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onSecondary,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop confirm-modal-backdrop no-print"
      onClick={onCancel}
    >
      <div
        className="modal-panel confirm-modal-panel"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle
              size={18}
              style={{ color: TONE_COLOR[tone], flexShrink: 0 }}
              aria-hidden="true"
            />
            <h3
              id={titleId}
              style={{
                margin: 0,
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--ink-primary)',
              }}
            >
              {title}
            </h3>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={onCancel}
            aria-label={cancelLabel}
          >
            <X size={15} />
          </button>
        </div>

        <div className="modal-body" id={descId}>
          <p
            style={{
              margin: 0,
              fontSize: 13.5,
              lineHeight: 1.55,
              color: 'var(--ink-primary)',
            }}
          >
            {message}
          </p>

          {bullets && bullets.length > 0 && (
            <ul className="confirm-dialog-list">
              {bullets.map((item, idx) => (
                <li key={`${idx}-${item}`}>{item}</li>
              ))}
            </ul>
          )}

          {footerNote && (
            <p
              style={{
                margin: '12px 0 0',
                fontSize: 13,
                lineHeight: 1.5,
                color: 'var(--ink-secondary)',
              }}
            >
              {footerNote}
            </p>
          )}
        </div>

        <div className="modal-footer">
          {mode !== 'alert' && (
            <button type="button" className="btn" onClick={onCancel}>
              {cancelLabel}
            </button>
          )}
          {secondaryLabel && onSecondary && (
            <button type="button" className="btn" onClick={onSecondary}>
              {secondaryLabel}
            </button>
          )}
          <button
            type="button"
            className={tone === 'danger' ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
