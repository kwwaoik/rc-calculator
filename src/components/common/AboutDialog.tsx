import { Activity, Check, Copy, Info, Mail, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { DICT } from '../../i18n/translations';
import type { Language } from '../../types/rc';

export const APP_VERSION = '0.3.1';
export const APP_RELEASE_DATE = '2026-12-18';
export const APP_AUTHOR = 'Gemini';
export const APP_CONTACT_EMAIL = 'tekthp2@gmail.com';

export interface AboutDialogProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
}

export function AboutDialog({ open, lang, onClose }: AboutDialogProps) {
  const titleId = useId();
  const [copied, setCopied] = useState(false);
  const t = DICT[lang];

  useEffect(() => {
    if (!open) {
      setCopied(false);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyEmail = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(APP_CONTACT_EMAIL);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Clipboard API unavailable in non-secure context; link still remains clickable
    }
  };

  return (
    <div
      className="modal-backdrop confirm-modal-backdrop no-print"
      onClick={onClose}
    >
      <div
        className="modal-panel confirm-modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{ maxWidth: 480 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Info
              size={18}
              style={{ color: 'var(--accent-primary)', flexShrink: 0 }}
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
              {lang === 'zh' ? '關於本系統 / About' : 'About'}
            </h3>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={onClose}
            aria-label={lang === 'zh' ? '關閉' : 'Close'}
          >
            <X size={15} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="brand-mark" style={{ flexShrink: 0 }}>
              <Activity size={20} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink-primary)' }}>
                {t.appTitle}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
                {t.appSubtitle}
              </div>
            </div>
          </div>

          <div
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-sm)',
              padding: '12px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              fontSize: 13.5,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              <span style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>
                {lang === 'zh' ? '建立者' : 'Created by'}
              </span>
              <strong style={{ color: 'var(--ink-primary)' }}>
                {lang === 'zh' ? `Created by ${APP_AUTHOR}` : APP_AUTHOR}
              </strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              <span style={{ color: 'var(--ink-muted)', fontWeight: 600 }}>
                {lang === 'zh' ? '版本與日期' : 'Version'}
              </span>
              <span className="badge badge-navy tabular-nums">
                v{APP_VERSION} ({APP_RELEASE_DATE})
              </span>
            </div>

            <div
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <span style={{ color: 'var(--ink-secondary)', fontSize: 12.5 }}>
                {lang === 'zh'
                  ? '如發現任何計算或系統錯誤，歡迎電郵至：'
                  : 'If you discover any bugs or calculation errors, please email:'}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <a
                  href={`mailto:${APP_CONTACT_EMAIL}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontWeight: 600,
                    color: 'var(--accent-primary)',
                    textDecoration: 'none',
                  }}
                >
                  <Mail size={14} />
                  <span>{APP_CONTACT_EMAIL}</span>
                </a>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '2px 8px', fontSize: 11.5 }}
                  onClick={handleCopyEmail}
                  aria-label={lang === 'zh' ? '複製電郵地址' : 'Copy email address'}
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  <span>
                    {copied
                      ? lang === 'zh'
                        ? '已複製'
                        : 'Copied'
                      : lang === 'zh'
                        ? '複製'
                        : 'Copy'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <p
            style={{
              margin: 0,
              fontSize: 12,
              lineHeight: 1.5,
              color: 'var(--ink-muted)',
            }}
          >
            {lang === 'zh'
              ? '免責聲明：本系統僅供交通工程估算、方案比較及教學參考之用，並非任何政府部門之官方工具。'
              : 'Disclaimer: For traffic engineering estimation, option comparison, and educational reference only. Not an official government tool.'}
          </p>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {lang === 'zh' ? '關閉' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
