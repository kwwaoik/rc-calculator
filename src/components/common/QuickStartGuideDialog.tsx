import { CheckCircle2, Compass, HelpCircle, Scale, Sliders, Wand2, X, Zap } from 'lucide-react';
import { useEffect, useId } from 'react';
import type { Language } from '../../types/rc';

export const GUIDE_SEEN_STORAGE_KEY = 'hk-rc-calculator:guideSeen:v1';

export function hasSeenQuickStartGuide(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(GUIDE_SEEN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markQuickStartGuideSeen(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(GUIDE_SEEN_STORAGE_KEY, '1');
    }
  } catch {
    // Ignore storage restriction errors cleanly
  }
}

export interface QuickStartGuideDialogProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onOpenQuickBuild: () => void;
}

export function QuickStartGuideDialog({
  open,
  lang,
  onClose,
  onOpenQuickBuild,
}: QuickStartGuideDialogProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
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

  const steps =
    lang === 'zh'
      ? [
          {
            num: '1',
            title: '1. 路口與流量',
            excelHint: '對應 Excel：JCN 抬頭、Approach 總車流 (L / S / R)',
            detail:
              '填妥各方向來車的轉向總流量 (pcu/h)。改動數字後，系統會自動按比例分配落車道組並更新右側即時 R.C.。',
          },
          {
            num: '2',
            title: '2. 燈期與週期',
            excelHint: '對應 Excel：Stage A / B / C、Intergreen 及週期 C',
            detail:
              '設定週期時間 C、燈期順序、各流向行燈期與 LS / ECO；亦可切換詳細行人模式 (2B-3) 逐組設定行人燈時間。',
          },
          {
            num: '3',
            title: '3. 車道與 y 平衡',
            excelHint: '對應 Excel：車道闊度 / 半徑 / 儲車長 / Goal Seek y 值',
            detail:
              '系統預設已開啟「⚡ 即時自動平衡 y 值（整數流量）」，就像自動 Goal Seek 一樣幫你平衡共用車道！雙白線分道才需手動填車流（修改後系統會自動為該線鎖定 🔒，其餘車道繼續自動平衡）。',
            highlight: true,
          },
          {
            num: '4',
            title: '4. 結果與匯出',
            excelHint: '對應 Excel：R.C.(C) / DS-2 時序圖 / 輸出 Excel 計算表',
            detail:
              '檢視關鍵路徑、DS-2 Cycle Time Diagram、MOC 放行圖及飽和度 X / 延誤排隊明細；最後一鍵匯出含活公式的 Excel (.xlsx) 或列印 A4 PDF。',
          },
        ]
      : [
          {
            num: '1',
            title: '1. Junction & Flows',
            excelHint: 'Excel equiv.: Junction header & total Approach Flows (L / S / R)',
            detail:
              'Enter total turning flows (pcu/h) per approach arm. Changes automatically sync into lane groups and update Live R.C. on the right.',
          },
          {
            num: '2',
            title: '2. Stages & Cycle',
            excelHint: 'Excel equiv.: Stages, Intergreens (LS/R-A/Amber/ECO) & Cycle C',
            detail:
              'Configure Cycle Time C, signal stages, movement phasing, and optional detailed Pedestrian Signal Groups (2B-3).',
          },
          {
            num: '3',
            title: '3. Lanes & y-Balance',
            excelHint: 'Excel equiv.: Lane Width, Radius, Flare & Goal Seek y-balance',
            detail:
              'Live Auto-Balance y (integer flows) is ON by default — just like automatic Goal Seek! Only edit lane flows directly for segregated lanes (editing auto-locks 🔒 that lane while others keep balancing).',
            highlight: true,
          },
          {
            num: '4',
            title: '4. Results & Export',
            excelHint: 'Excel equiv.: R.C.(C) / DS-2 Diagram / Formula Excel Export',
            detail:
              'Review Critical Path, DS-2 Cycle Time & MOC diagrams, saturation X, delay and queues, then export live-formula Excel (.xlsx) or A4 PDF.',
          },
        ];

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
        style={{ maxWidth: 660 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <HelpCircle
              size={19}
              style={{ color: 'var(--accent-primary)', flexShrink: 0 }}
              aria-hidden="true"
            />
            <h3
              id={titleId}
              style={{
                margin: 0,
                fontSize: 15.5,
                fontWeight: 700,
                color: 'var(--ink-primary)',
              }}
            >
              {lang === 'zh'
                ? '快速上手指南 — Excel 用戶 4 步流程對照'
                : 'Quick Start Guide — 4-Step Workflow for Excel Users'}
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

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 9,
              padding: '9px 12px',
              borderRadius: 'var(--radius-sm)',
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              color: '#1e3a8a',
              fontSize: 12.8,
              lineHeight: 1.5,
            }}
          >
            <Compass size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              {lang === 'zh' ? (
                <>
                  <strong>開新路口：</strong>
                  點擊「<strong>快速起路口</strong>」透過 3 步視覺香港路面箭咀精靈建立乾淨新路口（預設 3m / r=10m / 0 車流），或於右側下拉選單載入 <strong>J3380 / J1361 / J3101</strong> 示範參考。
                </>
              ) : (
                <>
                  <strong>Starting a new junction:</strong> Click{' '}
                  <strong>&quot;Quick Build&quot;</strong> for the 3-step visual builder (HK road arrows, 3m / r=10m / zero dummy flows), or load{' '}
                  <strong>J3380 / J1361 / J3101</strong> worked samples from the dropdown.
                </>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {steps.map((s) => (
              <div
                key={s.num}
                style={{
                  display: 'flex',
                  gap: 11,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: s.highlight ? '1px solid #86efac' : '1px solid var(--border-subtle)',
                  background: s.highlight ? '#f0fdf4' : 'var(--bg-subtle)',
                }}
              >
                <div
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    background: s.highlight ? '#15803d' : 'var(--accent-primary)',
                    color: '#ffffff',
                    fontSize: 12.5,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    marginTop: 1,
                  }}
                >
                  {s.num}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <strong style={{ fontSize: 13.5, color: 'var(--ink-primary)' }}>
                      {s.title}
                      {s.highlight && (
                        <span
                          className="badge badge-green"
                          style={{ marginLeft: 8, fontSize: 11, verticalAlign: 'middle' }}
                        >
                          <Zap size={10} />
                          {lang === 'zh' ? '免記得手動平衡' : 'Auto Goal Seek ON'}
                        </span>
                      )}
                    </strong>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 600 }}>
                      {s.excelHint}
                    </span>
                  </div>
                  <p
                    style={{
                      margin: '4px 0 0',
                      fontSize: 12.5,
                      lineHeight: 1.5,
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    {s.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 8,
              fontSize: 12,
              color: 'var(--ink-secondary)',
            }}
          >
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-subtle)',
                background: '#ffffff',
                display: 'flex',
                gap: 7,
                alignItems: 'flex-start',
              }}
            >
              <Sliders size={14} style={{ flexShrink: 0, marginTop: 2, color: 'var(--accent-primary)' }} />
              <span>
                {lang === 'zh' ? (
                  <>
                    <strong>熟手總覽表：</strong>習慣一張表過睇哂全部欄位？可隨時切換頂部「<strong>熟手總覽表</strong>」分頁。
                  </>
                ) : (
                  <>
                    <strong>Single-page grid?</strong> Switch to the <strong>Expert Table</strong> tab anytime for an all-in-one spreadsheet view.
                  </>
                )}
              </span>
            </div>
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-subtle)',
                background: '#ffffff',
                display: 'flex',
                gap: 7,
                alignItems: 'flex-start',
              }}
            >
              <Scale size={14} style={{ flexShrink: 0, marginTop: 2, color: 'var(--sig-green)' }} />
              <span>
                {lang === 'zh' ? (
                  <>
                    <strong>本機私隱儲存：</strong>輸入資料只保存於你電腦瀏覽器，不會上傳伺服器；建議定時按「<strong>JSON</strong>」備份。
                  </>
                ) : (
                  <>
                    <strong>Local privacy:</strong> Your projects stay in your browser localStorage (never uploaded). Back up anytime with <strong>JSON</strong>.
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <CheckCircle2 size={13} style={{ color: 'var(--sig-green)' }} />
            {lang === 'zh'
              ? '日後可隨時於右上角「使用指南」重開此頁'
              : 'Reopen anytime from "Guide" in the top bar'}
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
              {lang === 'zh' ? '略過 / 關閉' : 'Dismiss'}
            </button>
            <button type="button" className="btn btn-primary" onClick={onOpenQuickBuild}>
              <Wand2 size={14} />
              {lang === 'zh' ? '快速起路口' : 'Quick Build'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
