import { FileText, Layers, Maximize2, Minimize2, Printer, X } from 'lucide-react';
import { useEffect, useId, useMemo } from 'react';
import type { Language, ScenarioData, ScenarioResult } from '../../types/rc';
import {
  planPrintLayout,
  type PrintLayoutDensity,
  type PrintPaperSize,
  type PrintSettings,
} from './printLayoutPlanner';

export interface PrintOptionsDialogProps {
  open: boolean;
  lang: Language;
  scenario: ScenarioData;
  result: ScenarioResult;
  settings: PrintSettings;
  onChangeSettings: (next: PrintSettings) => void;
  onConfirmPrint: () => void;
  onClose: () => void;
}

export function PrintOptionsDialog({
  open,
  lang,
  scenario,
  result,
  settings,
  onChangeSettings,
  onConfirmPrint,
  onClose,
}: PrintOptionsDialogProps) {
  const titleId = useId();
  const plan = useMemo(
    () => planPrintLayout(settings, scenario, result),
    [settings, scenario, result],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const setPaperSize = (paperSize: PrintPaperSize) =>
    onChangeSettings({ ...settings, paperSize });

  const setDensity = (density: PrintLayoutDensity) =>
    onChangeSettings({ ...settings, density });

  return (
    <div
      className="modal-backdrop confirm-modal-backdrop no-print"
      onClick={onClose}
    >
      <div
        className="modal-panel confirm-modal-panel"
        style={{ maxWidth: 560 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 7,
                background: 'var(--brand-tint)',
                color: 'var(--brand-primary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Printer size={16} />
            </div>
            <div>
              <h3 id={titleId} style={{ margin: 0, fontSize: 15 }}>
                {lang === 'zh' ? '列印 / 匯出 PDF 設定' : 'Print / PDF Export Options'}
              </h3>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                {scenario.name} · {scenario.laneGroups.length}{' '}
                {lang === 'zh' ? '組車道' : 'lane groups'}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label={lang === 'zh' ? '關閉' : 'Close'}
          >
            <X size={14} />
          </button>
        </div>

        <div className="modal-body" style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Paper Size */}
          <div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--ink-secondary)',
                marginBottom: 6,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <FileText size={13} />
              {lang === 'zh' ? '紙張大小（橫向 Landscape）' : 'Paper Size (Landscape)'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                onClick={() => setPaperSize('A4')}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border:
                    settings.paperSize === 'A4'
                      ? '2px solid var(--brand-primary)'
                      : '1px solid var(--border-subtle)',
                  background:
                    settings.paperSize === 'A4' ? 'var(--brand-tint)' : 'var(--bg-surface)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--ink-primary)' }}>
                  A4 Landscape
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                  297 × 210 mm · {lang === 'zh' ? '一般文件報告' : 'Standard sheets'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPaperSize('A3')}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border:
                    settings.paperSize === 'A3'
                      ? '2px solid var(--brand-primary)'
                      : '1px solid var(--border-subtle)',
                  background:
                    settings.paperSize === 'A3' ? 'var(--brand-tint)' : 'var(--bg-surface)',
                  cursor: 'pointer',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--ink-primary)' }}>
                    A3 Landscape
                  </span>
                  {plan.recommendA3 && (
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        padding: '1px 6px',
                        borderRadius: 999,
                        background: '#fef3c7',
                        color: '#92400e',
                        border: '1px solid #fcd34d',
                      }}
                    >
                      {lang === 'zh' ? '建議 A3' : 'Recommended'}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                  420 × 297 mm · {lang === 'zh' ? '工程大圖免擠壓' : 'Spacious engineering drawing'}
                </div>
              </button>
            </div>
          </div>

          {/* Layout Density */}
          <div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--ink-secondary)',
                marginBottom: 6,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Layers size={13} />
              {lang === 'zh' ? '排版密度（縮排設定）' : 'Layout Mode'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                onClick={() => setDensity('standard')}
                style={{
                  textAlign: 'left',
                  padding: '9px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border:
                    settings.density === 'standard'
                      ? '2px solid var(--brand-primary)'
                      : '1px solid var(--border-subtle)',
                  background:
                    settings.density === 'standard' ? 'var(--brand-tint)' : 'var(--bg-surface)',
                  cursor: 'pointer',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    fontWeight: 700,
                    fontSize: 12.5,
                    color: 'var(--ink-primary)',
                  }}
                >
                  <Maximize2 size={12.5} />
                  {lang === 'zh' ? '標準清晰 (Standard)' : 'Standard (Readable)'}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                  {lang === 'zh'
                    ? '大圖獨立分頁，字體及圖表比例最清楚'
                    : 'Dedicated full-size sheets for complex diagrams'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDensity('compact')}
                style={{
                  textAlign: 'left',
                  padding: '9px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border:
                    settings.density === 'compact'
                      ? '2px solid var(--brand-primary)'
                      : '1px solid var(--border-subtle)',
                  background:
                    settings.density === 'compact' ? 'var(--brand-tint)' : 'var(--bg-surface)',
                  cursor: 'pointer',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    fontWeight: 700,
                    fontSize: 12.5,
                    color: 'var(--ink-primary)',
                  }}
                >
                  <Minimize2 size={12.5} />
                  {lang === 'zh' ? '縮排省頁 (Compact)' : 'Compact (Fewer Pages)'}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                  {lang === 'zh'
                    ? '收緊表距並將多張圖表並排濃縮成更少頁數'
                    : 'Packs tables & multi-diagram sheets tighter'}
                </div>
              </button>
            </div>
          </div>

          {/* Live Page Breakdown Preview */}
          <div
            style={{
              borderRadius: 'var(--radius-sm)',
              border: '1px solid #bfdbfe',
              background: '#f8fafc',
              padding: '10px 12px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 6,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: '#1e3a8a' }}>
                {lang === 'zh' ? '預計輸出頁數與每頁內容' : 'Estimated Output Breakdown'}
              </span>
              <span
                className="badge badge-navy tabular-nums"
                style={{ fontSize: 11.5, padding: '2px 8px' }}
              >
                {plan.sheets.length}{' '}
                {lang === 'zh' ? '頁' : plan.sheets.length === 1 ? 'page' : 'pages'} ·{' '}
                {plan.paperSize}
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {plan.sheets.map((sheet, idx) => (
                <div
                  key={`${sheet.kind}-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: 8,
                    fontSize: 12,
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <span
                    className="tabular-nums"
                    style={{
                      fontWeight: 700,
                      color: 'var(--brand-primary)',
                      minWidth: 50,
                    }}
                  >
                    {lang === 'zh' ? `第 ${idx + 1} 頁` : `Page ${idx + 1}`}
                  </span>
                  <span>{lang === 'zh' ? sheet.titleZh : sheet.titleEn}</span>
                </div>
              ))}
            </div>
          </div>

          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', lineHeight: 1.45 }}>
            {lang === 'zh'
              ? '提示：在瀏覽器列印視窗目的地選「另存為 PDF」(Save as PDF)，紙張大小與橫向方向會自動依上述設定套用。'
              : 'Tip: Select "Save as PDF" as the destination in your browser print dialog — paper size and landscape orientation apply automatically.'}
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
            {lang === 'zh' ? '取消' : 'Cancel'}
          </button>
          <button type="button" className="btn btn-primary" onClick={onConfirmPrint}>
            <Printer size={14} />
            {lang === 'zh' ? `列印 / 儲存 ${plan.paperSize} PDF` : `Print / Save ${plan.paperSize} PDF`}
          </button>
        </div>
      </div>
    </div>
  );
}
