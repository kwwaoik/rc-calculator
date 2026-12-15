import {
  Check,
  ImagePlus,
  Magnet,
  Move,
  RotateCcw,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { getLaneStageIds } from '../../engine/stageTiming';
import type {
  DiagramPoint,
  DiagramUnderlayConfig,
  Language,
  ScenarioData,
  ScenarioDiagramLayout,
  ScenarioResult,
  TurningType,
} from '../../types/rc';
import {
  buildCustomJunctionGeometry,
  CANVAS_H,
  CANVAS_W,
  createInitialCustomLayout,
  getCustomMovementKey,
  type MovementGeometry,
} from './junctionGeometry';

export interface JunctionLayoutEditorModalProps {
  open: boolean;
  scenario: ScenarioData;
  result: ScenarioResult;
  lang: Language;
  title?: string;
  scenarioCount: number;
  onSave: (layout: ScenarioDiagramLayout, syncAllScenarios: boolean) => void;
  onClose: () => void;
}

type DragTarget =
  | {
      kind: 'stopLine';
      armId: string;
      startPtr: DiagramPoint;
      origStopLine: DiagramPoint;
      origCtrlPts: Record<string, DiagramPoint>;
    }
  | {
      kind: 'rotate';
      armId: string;
      center: DiagramPoint;
    }
  | {
      kind: 'ctrlPt';
      mvKey: string;
      startPtr: DiagramPoint;
      origPt: DiagramPoint;
    }
  | {
      kind: 'exitTip';
      mvKey: string;
      startPtr: DiagramPoint;
      origPt: DiagramPoint;
    }
  | {
      kind: 'headerPos';
      armId: string;
      startPtr: DiagramPoint;
      origPt: DiagramPoint;
    }
  | {
      kind: 'pillPos';
      mvKey: string;
      startPtr: DiagramPoint;
      origPt: DiagramPoint;
    }
  | {
      kind: 'underlay';
      startPtr: DiagramPoint;
      origX: number;
      origY: number;
    };

function cloneLayout(layout: ScenarioDiagramLayout): ScenarioDiagramLayout {
  return JSON.parse(JSON.stringify(layout)) as ScenarioDiagramLayout;
}

function mergeSeededLayout(scenario: ScenarioData): ScenarioDiagramLayout {
  const seeded = createInitialCustomLayout(scenario);
  if (scenario.diagramLayout?.mode !== 'custom') {
    return seeded;
  }
  const existing = cloneLayout(scenario.diagramLayout);
  for (const [armId, armCfg] of Object.entries(seeded.arms)) {
    if (!existing.arms[armId]) {
      existing.arms[armId] = armCfg;
    }
  }
  for (const [mvKey, mvCfg] of Object.entries(seeded.movements)) {
    if (!existing.movements[mvKey]) {
      existing.movements[mvKey] = mvCfg;
    }
  }
  existing.mode = 'custom';
  return existing;
}

function snapCoord(v: number, enableSnap: boolean, step = 4): number {
  const raw = enableSnap ? Math.round(v / step) * step : v;
  return Number(raw.toFixed(1));
}

function snapDeg(deg: number, enableSnap: boolean, step = 5): number {
  let d = enableSnap ? Math.round(deg / step) * step : deg;
  d = ((d + 180) % 360 + 360) % 360 - 180;
  if (d <= -180) d += 360;
  return Number(d.toFixed(1));
}

function getMovementSaturationColor(
  mv: MovementGeometry,
  scenario: ScenarioData,
  result: ScenarioResult,
  stageFilter: string | null,
): { color: string; opacity: number } {
  const matching = scenario.laneGroups.filter(
    (lg) => lg.armId === mv.armId && lg.allowedTurns.includes(mv.turn),
  );
  if (matching.length === 0) {
    return { color: '#64748b', opacity: stageFilter ? 0.18 : 0.78 };
  }
  const active =
    stageFilter === null ||
    matching.some((lg) => getLaneStageIds(lg, scenario).includes(stageFilter));
  const maxX = matching.reduce((m, lg) => {
    const lr = result.laneResults.find((r) => r.laneId === lg.id);
    return Math.max(m, lr?.degreeOfSaturation ?? 0);
  }, 0);
  let color = '#15803d';
  if (maxX >= 1.0) color = '#c52828';
  else if (maxX > 0.9) color = '#c26d0b';
  return { color, opacity: active ? 1 : 0.16 };
}

async function compressImageFileToUnderlay(file: File): Promise<DiagramUnderlayConfig> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read image file'));
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to decode image'));
    image.src = dataUrl;
  });

  const maxDim = 1400;
  const longest = Math.max(img.width, img.height, 1);
  const scaleOut = longest > maxDim ? maxDim / longest : 1;
  const outW = Math.max(1, Math.round(img.width * scaleOut));
  const outH = Math.max(1, Math.round(img.height * scaleOut));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, 0, 0, outW, outH);

  const compressedUrl = canvas.toDataURL('image/jpeg', 0.82);

  // Fit centered inside SVG viewBox (leaving room for edge callouts)
  const fitRatio = Math.min((CANVAS_W * 0.82) / outW, (CANVAS_H * 0.88) / outH);
  const w = Number((outW * fitRatio).toFixed(1));
  const h = Number((outH * fitRatio).toFixed(1));
  const x = Number(((CANVAS_W - w) / 2).toFixed(1));
  const y = Number(((CANVAS_H - h) / 2).toFixed(1));

  return {
    dataUrl: compressedUrl,
    opacity: 0.38,
    x,
    y,
    width: w,
    height: h,
    showInExport: false,
  };
}

export function JunctionLayoutEditorModal({
  open,
  scenario,
  result,
  lang,
  title,
  scenarioCount,
  onSave,
  onClose,
}: JunctionLayoutEditorModalProps) {
  const editorGridId = `editor-grid-${useId().replace(/:/g, '')}`;
  const [draft, setDraft] = useState<ScenarioDiagramLayout>(() =>
    mergeSeededLayout(scenario),
  );
  const [history, setHistory] = useState<ScenarioDiagramLayout[]>([]);
  const [selectedArmId, setSelectedArmId] = useState<string | null>(null);
  const [stageFilter, setStageFilter] = useState<string | null>(null);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [unlockUnderlay, setUnlockUnderlay] = useState<boolean>(false);
  const [syncAll, setSyncAll] = useState<boolean>(scenarioCount > 1);
  const [activeDragKind, setActiveDragKind] = useState<DragTarget['kind'] | null>(null);
  const [underlayBaseSize, setUnderlayBaseSize] = useState<{ w: number; h: number } | null>(
    null,
  );
  const [underlayScalePct, setUnderlayScalePct] = useState<number>(100);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const editorSvgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragTarget | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset draft whenever modal opens
  useEffect(() => {
    if (!open) return;
    const initial = mergeSeededLayout(scenario);
    setDraft(initial);
    setHistory([]);
    setSelectedArmId(null);
    setStageFilter(null);
    setUnlockUnderlay(false);
    setSyncAll(scenarioCount > 1);
    setUploadError(null);
    if (initial.underlay) {
      setUnderlayBaseSize({ w: initial.underlay.width, h: initial.underlay.height });
      setUnderlayScalePct(100);
    } else {
      setUnderlayBaseSize(null);
      setUnderlayScalePct(100);
    }
  }, [open, scenario, scenarioCount]);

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

  const geometry = useMemo(
    () => buildCustomJunctionGeometry(scenario, draft),
    [scenario, draft],
  );

  const movementColors = useMemo(() => {
    const map = new Map<string, { color: string; opacity: number }>();
    for (const al of geometry.armLayouts) {
      for (const mv of al.movements) {
        map.set(
          getCustomMovementKey(mv.armId, mv.movementId),
          getMovementSaturationColor(mv, scenario, result, stageFilter),
        );
      }
    }
    return map;
  }, [geometry, scenario, result, stageFilter]);

  const pushHistory = useCallback((snapshot: ScenarioDiagramLayout) => {
    setHistory((prev) => [...prev.slice(-29), cloneLayout(snapshot)]);
  }, []);

  const handleUndo = () => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setDraft(last);
      return prev.slice(0, -1);
    });
  };

  const handleResetToAutoPositions = () => {
    pushHistory(draft);
    const seeded = createInitialCustomLayout({
      ...scenario,
      diagramLayout: draft.underlay
        ? { mode: 'auto', arms: {}, movements: {}, underlay: draft.underlay }
        : undefined,
    });
    setDraft(seeded);
    setSelectedArmId(null);
  };

  const handleSwitchBackToAutoMode = () => {
    onSave(
      {
        ...draft,
        mode: 'auto',
      },
      syncAll,
    );
    onClose();
  };

  const clientToSvgPoint = (e: ReactPointerEvent<SVGElement>): DiagramPoint => {
    const svg = editorSvgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const local = pt.matrixTransform(ctm.inverse());
    return { x: local.x, y: local.y };
  };

  const beginDrag = (e: ReactPointerEvent<SVGElement>, target: DragTarget) => {
    e.stopPropagation();
    e.preventDefault();
    pushHistory(draft);
    dragRef.current = target;
    setActiveDragKind(target.kind);
    editorSvgRef.current?.setPointerCapture(e.pointerId);
  };

  const handleSvgPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const active = dragRef.current;
    if (!active) return;
    const ptr = clientToSvgPoint(e);
    const useSnap = snapEnabled && !e.shiftKey;

    if (active.kind === 'stopLine') {
      const dx = ptr.x - active.startPtr.x;
      const dy = ptr.y - active.startPtr.y;
      const nx = Math.max(
        24,
        Math.min(CANVAS_W - 24, snapCoord(active.origStopLine.x + dx, useSnap)),
      );
      const ny = Math.max(
        24,
        Math.min(CANVAS_H - 24, snapCoord(active.origStopLine.y + dy, useSnap)),
      );
      const actualDx = nx - active.origStopLine.x;
      const actualDy = ny - active.origStopLine.y;

      setDraft((prev) => {
        const armCfg = prev.arms[active.armId];
        if (!armCfg) return prev;
        const nextMvs = { ...prev.movements };
        for (const [mvKey, origCtrl] of Object.entries(active.origCtrlPts)) {
          const mvCfg = nextMvs[mvKey];
          if (!mvCfg) continue;
          nextMvs[mvKey] = {
            ...mvCfg,
            ctrlPt: {
              x: Number((origCtrl.x + actualDx * 0.5).toFixed(1)),
              y: Number((origCtrl.y + actualDy * 0.5).toFixed(1)),
            },
          };
        }
        return {
          ...prev,
          arms: {
            ...prev.arms,
            [active.armId]: {
              ...armCfg,
              stopLine: { x: nx, y: ny },
            },
          },
          movements: nextMvs,
        };
      });
    } else if (active.kind === 'rotate') {
      const dx = active.center.x - ptr.x;
      const dy = active.center.y - ptr.y;
      if (Math.hypot(dx, dy) < 6) return;
      const rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const deg = snapDeg(rawDeg, useSnap);
      setDraft((prev) => {
        const armCfg = prev.arms[active.armId];
        if (!armCfg) return prev;
        return {
          ...prev,
          arms: {
            ...prev.arms,
            [active.armId]: {
              ...armCfg,
              travelAngleDeg: deg,
            },
          },
        };
      });
    } else if (active.kind === 'ctrlPt' || active.kind === 'exitTip') {
      const dx = ptr.x - active.startPtr.x;
      const dy = ptr.y - active.startPtr.y;
      const nx = Math.max(12, Math.min(CANVAS_W - 12, snapCoord(active.origPt.x + dx, useSnap)));
      const ny = Math.max(12, Math.min(CANVAS_H - 12, snapCoord(active.origPt.y + dy, useSnap)));
      setDraft((prev) => {
        const mvCfg = prev.movements[active.mvKey];
        if (!mvCfg) return prev;
        return {
          ...prev,
          movements: {
            ...prev.movements,
            [active.mvKey]: {
              ...mvCfg,
              [active.kind === 'ctrlPt' ? 'ctrlPt' : 'exitTip']: { x: nx, y: ny },
            },
          },
        };
      });
    } else if (active.kind === 'headerPos') {
      const dx = ptr.x - active.startPtr.x;
      const dy = ptr.y - active.startPtr.y;
      const nx = Math.max(4, Math.min(CANVAS_W - 152, snapCoord(active.origPt.x + dx, useSnap)));
      const ny = Math.max(4, Math.min(CANVAS_H - 46, snapCoord(active.origPt.y + dy, useSnap)));
      setDraft((prev) => {
        const armCfg = prev.arms[active.armId];
        if (!armCfg) return prev;
        return {
          ...prev,
          arms: {
            ...prev.arms,
            [active.armId]: {
              ...armCfg,
              headerPos: { x: nx, y: ny },
            },
          },
        };
      });
    } else if (active.kind === 'pillPos') {
      const dx = ptr.x - active.startPtr.x;
      const dy = ptr.y - active.startPtr.y;
      const nx = Math.max(4, Math.min(CANVAS_W - 110, snapCoord(active.origPt.x + dx, useSnap)));
      const ny = Math.max(4, Math.min(CANVAS_H - 24, snapCoord(active.origPt.y + dy, useSnap)));
      setDraft((prev) => {
        const mvCfg = prev.movements[active.mvKey];
        if (!mvCfg) return prev;
        return {
          ...prev,
          movements: {
            ...prev.movements,
            [active.mvKey]: {
              ...mvCfg,
              pillPos: { x: nx, y: ny },
            },
          },
        };
      });
    } else if (active.kind === 'underlay') {
      const dx = ptr.x - active.startPtr.x;
      const dy = ptr.y - active.startPtr.y;
      setDraft((prev) => {
        if (!prev.underlay) return prev;
        return {
          ...prev,
          underlay: {
            ...prev.underlay,
            x: Number((active.origX + dx).toFixed(1)),
            y: Number((active.origY + dy).toFixed(1)),
          },
        };
      });
    }
  };

  const handleSvgPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setActiveDragKind(null);
    if (editorSvgRef.current?.hasPointerCapture(e.pointerId)) {
      editorSvgRef.current.releasePointerCapture(e.pointerId);
    }
  };

  const handleUnderlayUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const cfg = await compressImageFileToUnderlay(file);
      pushHistory(draft);
      setUnderlayBaseSize({ w: cfg.width, h: cfg.height });
      setUnderlayScalePct(100);
      setDraft((prev) => ({
        ...prev,
        underlay: cfg,
      }));
    } catch {
      setUploadError(
        lang === 'zh'
          ? '無法讀取圖片，請確認檔案為有效的 PNG / JPG / WebP 圖檔。'
          : 'Failed to load underlay image. Please select a valid PNG/JPG image.',
      );
    }
  };

  const handleUnderlayScaleChange = (pct: number) => {
    setUnderlayScalePct(pct);
    setDraft((prev) => {
      if (!prev.underlay) return prev;
      const base = underlayBaseSize ?? { w: prev.underlay.width, h: prev.underlay.height };
      const factor = pct / 100;
      const nextW = Number((base.w * factor).toFixed(1));
      const nextH = Number((base.h * factor).toFixed(1));
      const cx = prev.underlay.x + prev.underlay.width / 2;
      const cy = prev.underlay.y + prev.underlay.height / 2;
      return {
        ...prev,
        underlay: {
          ...prev.underlay,
          x: Number((cx - nextW / 2).toFixed(1)),
          y: Number((cy - nextH / 2).toFixed(1)),
          width: nextW,
          height: nextH,
        },
      };
    });
  };

  const turnBadgeText = (turn: TurningType) => (turn === 'L' ? 'L' : turn === 'R' ? 'R' : 'S');

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="modal-backdrop confirm-modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'zh' ? '編輯路口流向圖版面' : 'Edit Junction Flow Diagram Layout'}
      onClick={onClose}
    >
      <div className="modal-panel layout-editor-panel" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: 'var(--ink-primary)' }}>
              {lang === 'zh' ? '編輯路口流向圖版面' : 'Edit Junction Flow Layout'}
            </h3>
            {title && (
              <span className="badge badge-muted">{title}</span>
            )}
          </div>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={onClose}
            aria-label={lang === 'zh' ? '關閉版面編輯器' : 'Close layout editor'}
          >
            <X size={16} />
            {lang === 'zh' ? '關閉' : 'Close'}
          </button>
        </div>

        {/* Interactive Toolbar */}
        <div className="layout-editor-toolbar">
          {/* Arm Quick Selector + Stage Filter */}
          <div className="layout-editor-toolbar-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-secondary)' }}>
                {lang === 'zh' ? '聚焦路臂：' : 'Focus Arm:'}
              </span>
              <button
                type="button"
                className={`turn-chip ${selectedArmId === null ? 'active' : ''}`}
                onClick={() => setSelectedArmId(null)}
              >
                {lang === 'zh' ? '全部' : 'All'}
              </button>
              {scenario.arms.map((arm) => (
                <button
                  key={arm.id}
                  type="button"
                  className={`turn-chip ${selectedArmId === arm.id ? 'active' : ''}`}
                  onClick={() => setSelectedArmId((prev) => (prev === arm.id ? null : arm.id))}
                  title={arm.name}
                >
                  {arm.shortCode}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`turn-chip ${snapEnabled ? 'active' : ''}`}
                onClick={() => setSnapEnabled((s) => !s)}
                title={
                  lang === 'zh'
                    ? '吸附 4px 格線與 5° 角度（拖拉時按住 Shift 可暫時停用）'
                    : 'Snap to 4px grid & 5° increments (hold Shift to temporarily bypass)'
                }
              >
                <Magnet size={12} style={{ marginRight: 3 }} />
                {lang === 'zh' ? '吸附格線' : 'Snap'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleUndo}
                disabled={history.length === 0}
              >
                <Undo2 size={13} />
                {lang === 'zh' ? `復原 (${history.length})` : `Undo (${history.length})`}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleResetToAutoPositions}
                title={
                  lang === 'zh'
                    ? '依據目前路臂羅盤方向重新排列起點位置'
                    : 'Reset custom positions from compass directions'
                }
              >
                <RotateCcw size={13} />
                {lang === 'zh' ? '重設為自動排位' : 'Reset Positions'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleSwitchBackToAutoMode}
                title={
                  lang === 'zh'
                    ? '停用自訂擺位並切回系統自動示意圖'
                    : 'Revert diagram back to Automatic Mode'
                }
              >
                <Sparkles size={13} />
                {lang === 'zh' ? '切回自動示意圖' : 'Use Auto Mode'}
              </button>
            </div>
          </div>

          {/* DS-1 Reference Underlay Controls + Stage Preview */}
          <div className="layout-editor-toolbar-row" style={{ marginTop: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/*"
                onChange={handleUnderlayUpload}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={13} />
                {draft.underlay
                  ? lang === 'zh'
                    ? '更換 DS-1 底圖'
                    : 'Replace Underlay'
                  : lang === 'zh'
                    ? '上傳參考底圖 (PNG/JPG)'
                    : 'Upload Underlay (DS-1)'}
              </button>

              {draft.underlay && (
                <>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
                    <span>{lang === 'zh' ? '透明度' : 'Opacity'}</span>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      value={Math.round(draft.underlay.opacity * 100)}
                      onChange={(e) => {
                        const val = Number(e.target.value) / 100;
                        setDraft((prev) =>
                          prev.underlay
                            ? { ...prev, underlay: { ...prev.underlay, opacity: val } }
                            : prev,
                        );
                      }}
                      style={{ width: 72 }}
                    />
                  </label>

                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
                    <span>{lang === 'zh' ? '縮放' : 'Scale'}</span>
                    <input
                      type="range"
                      min={40}
                      max={180}
                      value={underlayScalePct}
                      onChange={(e) => handleUnderlayScaleChange(Number(e.target.value))}
                      style={{ width: 72 }}
                    />
                  </label>

                  <button
                    type="button"
                    className={`turn-chip ${unlockUnderlay ? 'active' : ''}`}
                    onClick={() => setUnlockUnderlay((v) => !v)}
                  >
                    <Move size={11} style={{ marginRight: 3 }} />
                    {lang === 'zh' ? '拖拉對位底圖' : 'Move Underlay'}
                  </button>

                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11.5,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={draft.underlay.showInExport}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setDraft((prev) =>
                          prev.underlay
                            ? { ...prev, underlay: { ...prev.underlay, showInExport: checked } }
                            : prev,
                        );
                      }}
                    />
                    <span>{lang === 'zh' ? '匯出時保留底圖' : 'Keep in Export'}</span>
                  </label>

                  <button
                    type="button"
                    className="btn btn-sm btn-danger-ghost"
                    onClick={() => {
                      pushHistory(draft);
                      setUnlockUnderlay(false);
                      setDraft((prev) => ({ ...prev, underlay: undefined }));
                    }}
                    title={lang === 'zh' ? '移除參考底圖' : 'Remove underlay'}
                  >
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>

            {scenario.stages.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                  {lang === 'zh' ? '預覽燈期：' : 'Stage:'}
                </span>
                <button
                  type="button"
                  className={`turn-chip ${stageFilter === null ? 'active' : ''}`}
                  onClick={() => setStageFilter(null)}
                >
                  {lang === 'zh' ? '全部' : 'All'}
                </button>
                {scenario.stages.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`turn-chip ${stageFilter === st.id ? 'active' : ''}`}
                    onClick={() => setStageFilter(st.id)}
                  >
                    {st.id}
                  </button>
                ))}
              </div>
            )}
          </div>

          {uploadError && (
            <div style={{ marginTop: 6, fontSize: 11.5, color: 'var(--sig-red)' }}>
              {uploadError}
            </div>
          )}
        </div>

        {/* Main Drag Canvas */}
        <div className="modal-body layout-editor-body">
          <div className="layout-editor-canvas-wrap">
            <svg
              ref={editorSvgRef}
              viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
              width="100%"
              style={{
                display: 'block',
                maxHeight: '62vh',
                height: 'auto',
                userSelect: 'none',
                touchAction: 'none',
                cursor: activeDragKind ? 'grabbing' : 'default',
                fontFamily: 'Inter, "Noto Sans TC", system-ui, -apple-system, sans-serif',
              }}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerCancel={handleSvgPointerUp}
              onClick={() => setSelectedArmId(null)}
            >
              <defs>
                <pattern id={editorGridId} width="24" height="24" patternUnits="userSpaceOnUse">
                  <path
                    d="M 24 0 L 0 0 0 24"
                    fill="none"
                    stroke="#e8edf5"
                    strokeWidth="0.7"
                  />
                </pattern>
              </defs>

              <rect x="0" y="0" width={CANVAS_W} height={CANVAS_H} fill="#fcfdff" />
              <rect x="0" y="0" width={CANVAS_W} height={CANVAS_H} fill={`url(#${editorGridId})`} />

              {/* Optional DS-1 Reference Underlay */}
              {draft.underlay && (
                <g>
                  <image
                    href={draft.underlay.dataUrl}
                    x={draft.underlay.x}
                    y={draft.underlay.y}
                    width={draft.underlay.width}
                    height={draft.underlay.height}
                    opacity={draft.underlay.opacity}
                    preserveAspectRatio="none"
                    style={{
                      cursor: unlockUnderlay ? 'move' : 'default',
                      pointerEvents: unlockUnderlay ? 'auto' : 'none',
                    }}
                    onPointerDown={(e) => {
                      if (!unlockUnderlay || !draft.underlay) return;
                      beginDrag(e, {
                        kind: 'underlay',
                        startPtr: clientToSvgPoint(e),
                        origX: draft.underlay.x,
                        origY: draft.underlay.y,
                      });
                    }}
                  />
                  {unlockUnderlay && (
                    <rect
                      x={draft.underlay.x}
                      y={draft.underlay.y}
                      width={draft.underlay.width}
                      height={draft.underlay.height}
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth="1.5"
                      strokeDasharray="6 4"
                      pointerEvents="none"
                    />
                  )}
                </g>
              )}

              {/* North Compass */}
              <g transform="translate(34, 34)" pointerEvents="none">
                <circle cx="0" cy="0" r="18" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
                <polygon points="0,-12 4.5,3 0,0 -4.5,3" fill="#1b4d7e" />
                <polygon points="0,12 4.5,3 0,0 -4.5,3" fill="#cbd5e1" />
                <text
                  x="0"
                  y="-13"
                  dy="26.5"
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="800"
                  fill="#334155"
                >
                  N
                </text>
              </g>

              {/* Stop Lines */}
              <g>
                {geometry.customStopBars.map((sb) => {
                  const isFocused = selectedArmId === sb.armId;
                  return (
                    <g key={`sb-${sb.armId}`}>
                      <line
                        x1={sb.x1}
                        y1={sb.y1}
                        x2={sb.x2}
                        y2={sb.y2}
                        stroke={isFocused ? '#1d4ed8' : '#334155'}
                        strokeWidth={isFocused ? 3.8 : 3.0}
                        strokeLinecap="round"
                      />
                    </g>
                  );
                })}
              </g>

              {/* Arrow Halos */}
              <g pointerEvents="none">
                {geometry.armLayouts.flatMap((al) =>
                  al.movements.map((mv) => {
                    const key = getCustomMovementKey(mv.armId, mv.movementId);
                    const st = movementColors.get(key) ?? { color: '#15803d', opacity: 1 };
                    return (
                      <path
                        key={`ed-halo-${key}`}
                        d={mv.arrowPath}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={mv.strokeWidth + 2.4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={st.opacity > 0.5 ? 0.85 : 0.25}
                      />
                    );
                  }),
                )}
              </g>

              {/* Arrows */}
              <g>
                {geometry.armLayouts.flatMap((al) =>
                  al.movements.map((mv) => {
                    const key = getCustomMovementKey(mv.armId, mv.movementId);
                    const st = movementColors.get(key) ?? { color: '#15803d', opacity: 1 };
                    const isArmFocused = selectedArmId === null || selectedArmId === mv.armId;
                    return (
                      <g
                        key={`ed-arrow-${key}`}
                        opacity={isArmFocused ? st.opacity : Math.min(st.opacity, 0.4)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedArmId(mv.armId);
                        }}
                        style={{ cursor: 'pointer' }}
                      >
                        <path
                          d={mv.arrowPath}
                          fill="none"
                          stroke={st.color}
                          strokeWidth={mv.strokeWidth}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <polygon points={mv.arrowHeadPoints} fill={st.color} />
                      </g>
                    );
                  }),
                )}
              </g>

              {/* Draggable Callout Pills & Arm Header Cards */}
              <g>
                {geometry.armLayouts.map((al) => {
                  const isFocused = selectedArmId === al.armId;
                  const { headerBox, nameLines, totalFlow, arm } = al;
                  return (
                    <g key={`ed-callout-${al.armId}`}>
                      {al.movements.map((mv) => {
                        const mvKey = getCustomMovementKey(mv.armId, mv.movementId);
                        const st = movementColors.get(mvKey) ?? { color: '#15803d', opacity: 1 };
                        const { x, y, w, h } = mv.pillBox;
                        const flowStr = Math.round(mv.flowPcu).toLocaleString();
                        return (
                          <g
                            key={`ed-pill-${mvKey}`}
                            opacity={selectedArmId === null || isFocused ? st.opacity : 0.45}
                            style={{ cursor: 'grab' }}
                            onPointerDown={(e) => {
                              setSelectedArmId(mv.armId);
                              const origPill = draft.movements[mvKey]?.pillPos ?? { x, y };
                              beginDrag(e, {
                                kind: 'pillPos',
                                mvKey,
                                startPtr: clientToSvgPoint(e),
                                origPt: { ...origPill },
                              });
                            }}
                          >
                            <path
                              d={mv.leaderPath}
                              fill="none"
                              stroke={st.color}
                              strokeWidth={1.15}
                              strokeDasharray="2.5 2"
                              opacity={0.78}
                              pointerEvents="none"
                            />
                            <rect
                              x={x}
                              y={y}
                              width={w}
                              height={h}
                              rx={6}
                              fill="#ffffff"
                              stroke={isFocused ? '#2563eb' : st.color}
                              strokeWidth={isFocused ? 1.7 : 1.3}
                            />
                            <circle cx={x + 10} cy={y + h / 2} r={3.4} fill={st.color} />
                            <text
                              x={x + 17}
                              y={y + h / 2 + 3.8}
                              fontSize={w < 76 ? 10 : 11}
                              fontWeight="700"
                              fill="#1e293b"
                              pointerEvents="none"
                            >
                              {mv.movementId}
                              <tspan fill="#94a3b8" fontWeight="500">
                                {' · '}
                              </tspan>
                              <tspan fill={st.color} fontFamily="JetBrains Mono, Consolas, monospace">
                                {flowStr}
                              </tspan>
                            </text>
                          </g>
                        );
                      })}

                      <g
                        style={{ cursor: 'grab' }}
                        opacity={selectedArmId === null || isFocused ? 1 : 0.55}
                        onPointerDown={(e) => {
                          setSelectedArmId(arm.id);
                          const origHeader = draft.arms[arm.id]?.headerPos ?? {
                            x: headerBox.x,
                            y: headerBox.y,
                          };
                          beginDrag(e, {
                            kind: 'headerPos',
                            armId: arm.id,
                            startPtr: clientToSvgPoint(e),
                            origPt: { ...origHeader },
                          });
                        }}
                      >
                        <rect
                          x={headerBox.x}
                          y={headerBox.y}
                          width={headerBox.w}
                          height={headerBox.h}
                          rx={8}
                          fill={isFocused ? '#eff6ff' : '#ffffff'}
                          stroke={isFocused ? '#1d4ed8' : '#94a3b8'}
                          strokeWidth={isFocused ? 2 : 1.3}
                        />
                        <rect
                          x={headerBox.x + 7}
                          y={headerBox.y + 7}
                          width={20}
                          height={18}
                          rx={4.5}
                          fill={isFocused ? '#1d4ed8' : '#334155'}
                        />
                        <text
                          x={headerBox.x + 17}
                          y={headerBox.y + 19.5}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="800"
                          fill="#ffffff"
                          pointerEvents="none"
                        >
                          {arm.shortCode}
                        </text>
                        {nameLines.map((line, lineIdx) => (
                          <text
                            key={`ed-name-${lineIdx}`}
                            x={headerBox.x + 33}
                            y={headerBox.y + 15.5 + lineIdx * 11.5}
                            fontSize={headerBox.w < 160 ? 9.8 : 11}
                            fontWeight="700"
                            fill="#0f172a"
                            pointerEvents="none"
                          >
                            {line}
                          </text>
                        ))}
                        <text
                          x={headerBox.x + headerBox.w - 8}
                          y={headerBox.y + headerBox.h - 6.5}
                          textAnchor="end"
                          fontSize="9.5"
                          fontWeight="700"
                          fill="#475569"
                          fontFamily="JetBrains Mono, Consolas, monospace"
                          pointerEvents="none"
                        >
                          Σ {Math.round(totalFlow).toLocaleString()}
                        </text>
                      </g>
                    </g>
                  );
                })}
              </g>

              {/* Interactive Geometry Handles Layer (Stop Lines, Rotation Knobs, Curve Bends, Exit Tips) */}
              {!unlockUnderlay && (
                <g>
                  {/* Control lines & curve bend handles for focused arm (or subtle when All) */}
                  {geometry.armLayouts.map((al) => {
                    const isFocused = selectedArmId === al.armId;
                    const showDetailedHandles = selectedArmId === null || isFocused;
                    if (!showDetailedHandles) return null;

                    return al.movements.map((mv) => {
                      const mvKey = getCustomMovementKey(mv.armId, mv.movementId);
                      const ctrl = mv.ctrlPt ?? {
                        x: (mv.stopPt.x + mv.exitTip.x) / 2,
                        y: (mv.stopPt.y + mv.exitTip.y) / 2,
                      };
                      const handleOpacity = isFocused ? 1 : 0.72;
                      return (
                        <g key={`handles-mv-${mvKey}`} opacity={handleOpacity}>
                          {isFocused && (
                            <path
                              d={`M ${mv.stopPt.x} ${mv.stopPt.y} L ${ctrl.x} ${ctrl.y} L ${mv.exitTip.x} ${mv.exitTip.y}`}
                              fill="none"
                              stroke="#d97706"
                              strokeWidth="1.2"
                              strokeDasharray="3 3"
                              pointerEvents="none"
                            />
                          )}

                          {/* Curve bend handle (orange diamond) */}
                          <polygon
                            points={`${ctrl.x},${ctrl.y - 6} ${ctrl.x + 6},${ctrl.y} ${ctrl.x},${ctrl.y + 6} ${ctrl.x - 6},${ctrl.y}`}
                            fill="#f59e0b"
                            stroke="#ffffff"
                            strokeWidth="1.4"
                            style={{ cursor: 'grab' }}
                            onPointerDown={(e) => {
                              setSelectedArmId(mv.armId);
                              beginDrag(e, {
                                kind: 'ctrlPt',
                                mvKey,
                                startPtr: clientToSvgPoint(e),
                                origPt: { ...ctrl },
                              });
                            }}
                          >
                            <title>
                              {lang === 'zh'
                                ? `${mv.movementId} (${turnBadgeText(mv.turn)}) 拖拉調整彎位`
                                : `${mv.movementId} (${turnBadgeText(mv.turn)}) Drag curve bend`}
                            </title>
                          </polygon>

                          {/* Exit tip handle (green/emerald ring) */}
                          <circle
                            cx={mv.exitTip.x}
                            cy={mv.exitTip.y}
                            r={isFocused ? 6 : 4.8}
                            fill="#10b981"
                            stroke="#ffffff"
                            strokeWidth="1.6"
                            style={{ cursor: 'grab' }}
                            onPointerDown={(e) => {
                              setSelectedArmId(mv.armId);
                              beginDrag(e, {
                                kind: 'exitTip',
                                mvKey,
                                startPtr: clientToSvgPoint(e),
                                origPt: { ...mv.exitTip },
                              });
                            }}
                          >
                            <title>
                              {lang === 'zh'
                                ? `${mv.movementId} 拖拉調整箭咀終點`
                                : `${mv.movementId} Drag arrow exit`}
                            </title>
                          </circle>
                        </g>
                      );
                    });
                  })}

                  {/* Arm Stop-Line Center Handles + Rotation Handles */}
                  {geometry.customStopBars.map((sb) => {
                    const isFocused = selectedArmId === sb.armId;
                    const rotDist = 18;
                    const rotKnob = {
                      x: sb.tailCenter.x - sb.travelVec.x * rotDist,
                      y: sb.tailCenter.y - sb.travelVec.y * rotDist,
                    };
                    const activeOpacity = selectedArmId === null || isFocused ? 1 : 0.55;
                    return (
                      <g key={`handles-arm-${sb.armId}`} opacity={activeOpacity}>
                        {/* Stem to rotation handle */}
                        <line
                          x1={sb.tailCenter.x}
                          y1={sb.tailCenter.y}
                          x2={rotKnob.x}
                          y2={rotKnob.y}
                          stroke={isFocused ? '#2563eb' : '#64748b'}
                          strokeWidth="1.4"
                          strokeDasharray="3 2"
                          pointerEvents="none"
                        />

                        {/* Rotation knob */}
                        <circle
                          cx={rotKnob.x}
                          cy={rotKnob.y}
                          r={isFocused ? 7.5 : 6.2}
                          fill={isFocused ? '#7c3aed' : '#475569'}
                          stroke="#ffffff"
                          strokeWidth="1.6"
                          style={{ cursor: 'crosshair' }}
                          onPointerDown={(e) => {
                            setSelectedArmId(sb.armId);
                            beginDrag(e, {
                              kind: 'rotate',
                              armId: sb.armId,
                              center: { ...sb.center },
                            });
                          }}
                        >
                          <title>
                            {lang === 'zh'
                              ? `路臂 ${sb.shortCode}：拖拉旋轉方向 (${sb.angleDeg}°)`
                              : `Arm ${sb.shortCode}: Drag to rotate angle (${sb.angleDeg}°)`}
                          </title>
                        </circle>

                        {/* Stop-line position handle (blue square with shortCode) */}
                        <g
                          style={{ cursor: 'move' }}
                          onPointerDown={(e) => {
                            setSelectedArmId(sb.armId);
                            const origCtrlPts: Record<string, DiagramPoint> = {};
                            const armObj = scenario.arms.find((a) => a.id === sb.armId);
                            for (const mv of armObj?.movements ?? []) {
                              const k = getCustomMovementKey(sb.armId, mv.id);
                              if (draft.movements[k]) {
                                origCtrlPts[k] = { ...draft.movements[k].ctrlPt };
                              }
                            }
                            beginDrag(e, {
                              kind: 'stopLine',
                              armId: sb.armId,
                              startPtr: clientToSvgPoint(e),
                              origStopLine: { ...sb.center },
                              origCtrlPts,
                            });
                          }}
                        >
                          <rect
                            x={sb.center.x - 8}
                            y={sb.center.y - 8}
                            width={16}
                            height={16}
                            rx={4}
                            fill={isFocused ? '#1d4ed8' : '#2563eb'}
                            stroke="#ffffff"
                            strokeWidth="1.8"
                          />
                          <text
                            x={sb.center.x}
                            y={sb.center.y + 3.5}
                            textAnchor="middle"
                            fontSize="9.5"
                            fontWeight="800"
                            fill="#ffffff"
                            pointerEvents="none"
                          >
                            {sb.shortCode}
                          </text>
                          <title>
                            {lang === 'zh'
                              ? `路臂 ${sb.shortCode}：拖拉移動停止線位置`
                              : `Arm ${sb.shortCode}: Drag stop line position`}
                          </title>
                        </g>
                      </g>
                    );
                  })}
                </g>
              )}
            </svg>
          </div>

          {/* Handle Legend / Guide */}
          <div className="layout-editor-hint">
            <span className="layout-editor-legend-chip">
              <span className="legend-shape" style={{ background: '#2563eb', borderRadius: 3 }} />
              {lang === 'zh' ? '藍色方塊：移動整組路臂停止線' : 'Blue Square: Move Stop Line'}
            </span>
            <span className="layout-editor-legend-chip">
              <span className="legend-shape" style={{ background: '#7c3aed', borderRadius: '50%' }} />
              {lang === 'zh' ? '紫色圓點：360° 旋轉來車方向' : 'Purple Dot: Rotate Direction'}
            </span>
            <span className="layout-editor-legend-chip">
              <span
                className="legend-shape"
                style={{ background: '#f59e0b', transform: 'rotate(45deg)' }}
              />
              {lang === 'zh' ? '橙色菱形：調整轉彎弧度' : 'Orange Diamond: Adjust Bend'}
            </span>
            <span className="layout-editor-legend-chip">
              <span className="legend-shape" style={{ background: '#10b981', borderRadius: '50%' }} />
              {lang === 'zh' ? '綠色圓點：調整箭咀終點' : 'Green Dot: Adjust Exit Tip'}
            </span>
            <span style={{ color: 'var(--ink-muted)' }}>
              {lang === 'zh'
                ? '直接拖拉路名盒／流量標籤即可避讓重疊；拖拉時按住 Shift 可解除格線吸附。'
                : 'Drag headers/pills directly to avoid overlaps; hold Shift to bypass snap.'}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div>
            {scenarioCount > 1 && (
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: 'var(--ink-primary)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={syncAll}
                  onChange={(e) => setSyncAll(e.target.checked)}
                />
                <span>
                  {lang === 'zh'
                    ? '同步套用至本專案其他情境（如 AM / PM）'
                    : 'Sync layout to all other scenarios in this project'}
                </span>
              </label>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              {lang === 'zh' ? '取消' : 'Cancel'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onSave({ ...draft, mode: 'custom' }, syncAll);
                onClose();
              }}
            >
              <Check size={14} />
              {lang === 'zh' ? '儲存版面' : 'Save Layout'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
