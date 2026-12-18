import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Plus,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import {
  buildDraftStages,
  buildProjectFromQuickDraft,
  clamp,
  COMPASS_ARM_META,
  createQuickDraftFromPreset,
  deriveArmTurns,
  detectOpposingRightTurns,
  formatArmMovementId,
  LANE_TURN_OPTIONS,
  nextQuickLaneId,
  seedDetailedPedCrossings,
  syncQuickDraftState,
  turnOptionKey,
  updateDraftStageConfig,
  validateQuickDraft,
  QUICK_SKELETON_PRESETS,
  type QuickArmDraft,
  type QuickJunctionDraft,
  type QuickLaneDraft,
  type QuickMovementDraft,
  type QuickPedCrossingDraft,
  type QuickSkeletonPresetId,
} from '../../engine/quickJunctionBuilder';
import { calculateScenario } from '../../engine/rcCalculator';
import type {
  CompassDir,
  Language,
  MovementSignalType,
  NearsideType,
  RcProject,
  TurningType,
} from '../../types/rc';
import { HkRoadArrowIcon } from '../common/HkRoadArrowIcon';
import { NumericInput } from '../common/NumericInput';
import { CycleTimingBar } from '../diagrams/CycleTimingBar';
import { StagePhasingSvg } from '../diagrams/StagePhasingSvg';

export interface QuickJunctionBuilderModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onCreateProject: (project: RcProject) => void;
}

const NEARSIDE_CYCLE: NearsideType[] = ['N', 'NN', 'none'];
const DIAGONAL_DIRS: CompassDir[] = ['NW', 'NE', 'SW', 'SE'];

function nextNearside(cur: NearsideType): NearsideType {
  const idx = NEARSIDE_CYCLE.indexOf(cur);
  return NEARSIDE_CYCLE[(idx + 1) % NEARSIDE_CYCLE.length];
}

function nearsideLabel(ns: NearsideType, lang: Language): string {
  if (ns === 'N') return 'N';
  if (ns === 'NN') return 'NN';
  return lang === 'zh' ? '無' : '—';
}

function turnBadgeText(turn: TurningType, lang: Language): string {
  if (turn === 'L') return lang === 'zh' ? '左轉 (L)' : 'Left (L)';
  if (turn === 'R') return lang === 'zh' ? '右轉 (R)' : 'Right (R)';
  return lang === 'zh' ? '直去 (S)' : 'Straight (S)';
}

function MiniIntersectionCross({ arms }: { arms: QuickArmDraft[] }) {
  const byDir = new Map(arms.map((a) => [a.direction, a.enabled]));
  const has = (d: CompassDir) => Boolean(byDir.get(d));

  return (
    <svg viewBox="0 0 100 100" width={68} height={68} aria-hidden="true">
      <rect x="3" y="3" width="94" height="94" rx="14" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.5" />
      {/* Base faint cross */}
      <line x1="16" y1="50" x2="84" y2="50" stroke="#e2e8f0" strokeWidth="10" strokeLinecap="round" />
      <line x1="50" y1="16" x2="50" y2="84" stroke="#e2e8f0" strokeWidth="10" strokeLinecap="round" />
      <circle cx="50" cy="50" r="10" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
      {/* Active incoming arm arrows pointing inward */}
      {has('N') && (
        <path d="M50 10 L50 36 M44 30 L50 36 L56 30" stroke="#2563eb" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {has('S') && (
        <path d="M50 90 L50 64 M44 70 L50 64 L56 70" stroke="#2563eb" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {has('W') && (
        <path d="M10 50 L36 50 M30 44 L36 50 L30 56" stroke="#2563eb" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {has('E') && (
        <path d="M90 50 L64 50 M70 44 L64 50 L70 56" stroke="#2563eb" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {has('NW') && (
        <path d="M20 20 L38 38 M38 31 L38 38 L31 38" stroke="#0d9488" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {has('NE') && (
        <path d="M80 20 L62 38 M69 38 L62 38 L62 31" stroke="#0d9488" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {has('SW') && (
        <path d="M20 80 L38 62 M31 62 L38 62 L38 69" stroke="#0d9488" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {has('SE') && (
        <path d="M80 80 L62 62 M62 69 L62 62 L69 62" stroke="#0d9488" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

interface QuickBuilderContentProps {
  lang: Language;
  onClose: () => void;
  onCreateProject: (project: RcProject) => void;
}

function QuickBuilderContent({ lang, onClose, onCreateProject }: QuickBuilderContentProps) {
  const titleId = useId();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [draft, setDraft] = useState<QuickJunctionDraft>(() =>
    createQuickDraftFromPreset('t-2veh-ped', lang),
  );
  const [showDiagonals, setShowDiagonals] = useState(false);
  const [totalWidthInputs, setTotalWidthInputs] = useState<Record<string, string>>({});
  const [previewTab, setPreviewTab] = useState<'moc' | 'ds2'>('moc');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const stages = useMemo(() => buildDraftStages(draft), [draft]);
  const vehicleStages = useMemo(
    () => stages.filter((s) => s.type === 'vehicle'),
    [stages],
  );
  const enabledArms = useMemo(
    () => draft.arms.filter((a) => a.enabled),
    [draft.arms],
  );
  const autoOpposing = useMemo(() => detectOpposingRightTurns(draft), [draft]);
  const validationErrors = useMemo(() => validateQuickDraft(draft, lang), [draft, lang]);

  const previewData = useMemo(() => {
    const proj = buildProjectFromQuickDraft(draft, {
      previewEqualGreens: true,
      idSuffix: 'preview',
    });
    const scenario = proj.scenarios[0];
    const result = calculateScenario(scenario, proj.meta);
    return { scenario, result };
  }, [draft]);

  const selectPreset = (presetId: QuickSkeletonPresetId) => {
    const fresh = createQuickDraftFromPreset(presetId, lang);
    setDraft((prev) => ({
      ...fresh,
      jcnNo: prev.jcnNo,
      jcnName: prev.jcnName,
      scenarioName: prev.scenarioName,
      cycleTimeSec: prev.cycleTimeSec,
      isNewJunction: prev.isNewJunction,
    }));
    setTotalWidthInputs({});
  };

  const toggleArmDirection = (dir: CompassDir) => {
    setDraft((prev) => {
      const target = prev.arms.find((a) => a.direction === dir);
      if (!target) return prev;
      const currentlyEnabled = prev.arms.filter((a) => a.enabled).length;
      if (target.enabled && currentlyEnabled <= 1) return prev;
      return syncQuickDraftState({
        ...prev,
        arms: prev.arms.map((a) =>
          a.direction === dir ? { ...a, enabled: !a.enabled } : a,
        ),
      });
    });
  };

  const updateArm = (armId: string, updater: (arm: QuickArmDraft) => QuickArmDraft) => {
    setDraft((prev) =>
      syncQuickDraftState({
        ...prev,
        arms: prev.arms.map((a) => (a.id === armId ? updater(a) : a)),
      }),
    );
  };

  const updateLane = (
    armId: string,
    laneId: string,
    updater: (lane: QuickLaneDraft) => QuickLaneDraft,
  ) => {
    updateArm(armId, (arm) => ({
      ...arm,
      lanes: arm.lanes.map((l) => (l.id === laneId ? updater(l) : l)),
    }));
  };

  const addLaneToArm = (armId: string) => {
    updateArm(armId, (arm) => ({
      ...arm,
      lanes: [
        ...arm.lanes,
        {
          id: nextQuickLaneId(arm.direction.toLowerCase()),
          allowedTurns: ['S'],
          numLanes: 1,
          laneWidthM: arm.defaultWidthM || 3.0,
          nearside: arm.lanes.length === 0 ? 'N' : 'none',
        },
      ],
    }));
  };

  const removeLaneFromArm = (armId: string, laneId: string) => {
    updateArm(armId, (arm) => {
      if (arm.lanes.length <= 1) return arm;
      return {
        ...arm,
        lanes: arm.lanes.filter((l) => l.id !== laneId),
      };
    });
  };

  const updateMovement = (
    armId: string,
    turn: TurningType,
    updater: (mv: QuickMovementDraft) => QuickMovementDraft,
  ) => {
    setDraft((prev) =>
      syncQuickDraftState({
        ...prev,
        movements: prev.movements.map((m) =>
          m.armId === armId && m.turn === turn ? updater(m) : m,
        ),
      }),
    );
  };

  const applyStageToAllArmMovements = (armId: string, stageId: string) => {
    setDraft((prev) =>
      syncQuickDraftState({
        ...prev,
        movements: prev.movements.map((m) =>
          m.armId === armId
            ? {
                ...m,
                stageIds: [stageId],
                filterStageIds: m.signalType === 'filter-early' ? [stageId] : [],
              }
            : m,
        ),
      }),
    );
  };

  const applySgToAllArmMovements = (armId: string, sgCode: string) => {
    setDraft((prev) => ({
      ...prev,
      movements: prev.movements.map((m) => (m.armId === armId ? { ...m, sgCode } : m)),
    }));
  };

  const updatePedCrossing = (
    pedId: string,
    updater: (ped: QuickPedCrossingDraft) => QuickPedCrossingDraft,
  ) => {
    setDraft((prev) => ({
      ...prev,
      pedCrossings: prev.pedCrossings.map((p) => (p.id === pedId ? updater(p) : p)),
    }));
  };

  const toggleDetailedPed = (enabled: boolean) => {
    setDraft((prev) => {
      if (enabled && prev.pedCrossings.length === 0) {
        return {
          ...prev,
          useDetailedPed: true,
          pedCrossings: seedDetailedPedCrossings(prev, lang),
        };
      }
      return { ...prev, useDetailedPed: enabled };
    });
  };

  const handleCreate = () => {
    if (validationErrors.length > 0) return;
    const project = buildProjectFromQuickDraft(draft, { previewEqualGreens: false });
    onCreateProject(project);
  };

  const renderArmToggleBtn = (dir: CompassDir) => {
    const arm = draft.arms.find((a) => a.direction === dir);
    const meta = COMPASS_ARM_META[dir];
    const active = Boolean(arm?.enabled);
    return (
      <button
        key={dir}
        type="button"
        aria-pressed={active}
        className={`qjb-compass-btn ${active ? 'active' : ''}`}
        onClick={() => toggleArmDirection(dir)}
      >
        <span className="qjb-compass-code">{dir}</span>
        <span>{lang === 'zh' ? meta.labelZh : meta.labelEn}</span>
      </button>
    );
  };

  const simplePedTotal =
    draft.simplePed.startDelaySec +
    draft.simplePed.providedSgSec +
    draft.simplePed.providedFgSec +
    draft.simplePed.endDelaySec;

  const mvByKey = new Map<string, QuickMovementDraft>();
  for (const mv of draft.movements) {
    mvByKey.set(`${mv.armId}::${mv.turn}`, mv);
  }

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div
        className="modal-panel qjb-modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'var(--accent-soft)',
                color: 'var(--accent-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Wand2 size={17} />
            </div>
            <div>
              <h3
                id={titleId}
                style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--ink-primary)' }}
              >
                {lang === 'zh'
                  ? '3 步視覺化快速起路口精靈'
                  : 'Quick Junction Builder (3 Steps)'}
              </h3>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-muted)' }}>
                {lang === 'zh'
                  ? '望住 DS1 / DS2 圖紙點選車線與燈期，自動建立乾淨、零假車流的路口專案'
                  : 'Click lanes & stages directly from DS1/DS2 drawings — zero dummy flows, auto-synced'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={onClose}
            aria-label={lang === 'zh' ? '關閉視窗' : 'Close'}
          >
            <X size={16} />
          </button>
        </div>

        {/* 3-Step Clickable Stepper */}
        <div className="qjb-stepper">
          {(
            [
              {
                num: 1 as const,
                zh: '1. 路口骨架與方位',
                en: '1. Skeleton & Arms',
              },
              {
                num: 2 as const,
                zh: '2. 望 DS1 砌行車線',
                en: '2. Lanes (DS1)',
              },
              {
                num: 3 as const,
                zh: '3. 望 DS2 派 Stage & 預覽',
                en: '3. Stages & Preview (DS2)',
              },
            ] as const
          ).map((item) => {
            const active = step === item.num;
            const done = step > item.num;
            return (
              <button
                key={item.num}
                type="button"
                className={`qjb-step-btn ${active ? 'active' : ''} ${done ? 'done' : ''}`}
                onClick={() => setStep(item.num)}
              >
                <span className="qjb-step-dot">
                  {done ? <Check size={12} /> : item.num}
                </span>
                <span>{lang === 'zh' ? item.zh : item.en}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="modal-body qjb-modal-body">
          {/* STEP 1: Skeleton, Metadata, Compass Arms, Stages */}
          {step === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* HK Skeleton Presets */}
              <div className="qjb-section">
                <div className="qjb-section-head">
                  <strong>
                    {lang === 'zh' ? '一鍵香港常用路口骨架' : 'Quick HK Skeleton Presets'}
                  </strong>
                  <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    {lang === 'zh'
                      ? '先揀最接近嘅形狀，再用下方微調（車流全部清零）'
                      : 'Pick the closest shape, then refine arms or stages below (all flows start at 0)'}
                  </span>
                </div>
                <div className="qjb-preset-grid">
                  {QUICK_SKELETON_PRESETS.map((p) => {
                    const active = draft.presetId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={active}
                        className={`qjb-preset-card ${active ? 'active' : ''}`}
                        onClick={() => selectPreset(p.id)}
                      >
                        <div style={{ fontWeight: 700, fontSize: 12.5 }}>
                          {lang === 'zh' ? p.titleZh : p.titleEn}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                          {lang === 'zh' ? p.descZh : p.descEn}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Basic Junction Info */}
              <div className="qjb-section">
                <div className="qjb-section-head">
                  <strong>{lang === 'zh' ? '路口基本資料與週期' : 'Junction Info & Cycle Time'}</strong>
                </div>
                <div className="qjb-meta-grid">
                  <div className="field" style={{ flex: '0 1 108px', minWidth: 96 }}>
                    <label className="field-label">
                      {lang === 'zh' ? '路口編號 JCN No.' : 'Junction No.'}
                    </label>
                    <input
                      type="text"
                      className="input input-sm"
                      placeholder={lang === 'zh' ? '例如：3380' : 'e.g. 3380'}
                      value={draft.jcnNo}
                      onChange={(e) => setDraft((p) => ({ ...p, jcnNo: e.target.value }))}
                    />
                  </div>
                  <div className="field" style={{ flex: '1 1 220px', minWidth: 190 }}>
                    <label className="field-label">
                      {lang === 'zh' ? '路口名稱 Junction Name' : 'Junction Name'}
                    </label>
                    <input
                      type="text"
                      className="input input-sm"
                      placeholder={
                        lang === 'zh'
                          ? '例如：彌敦道 / 佐敦道（留空將自動用路名組合）'
                          : 'e.g. Nathan Rd / Jordan Rd (auto-filled if blank)'
                      }
                      value={draft.jcnName}
                      onChange={(e) => setDraft((p) => ({ ...p, jcnName: e.target.value }))}
                    />
                  </div>
                  <div className="field" style={{ flex: '0 1 150px', minWidth: 130 }}>
                    <label className="field-label">
                      {lang === 'zh' ? '情境名稱 Scenario' : 'Scenario Name'}
                    </label>
                    <input
                      type="text"
                      className="input input-sm"
                      value={draft.scenarioName}
                      onChange={(e) => setDraft((p) => ({ ...p, scenarioName: e.target.value }))}
                    />
                  </div>
                  <div className="field" style={{ flex: '0 0 auto' }}>
                    <label className="field-label">
                      {lang === 'zh' ? '週期 Cycle Time (s)' : 'Cycle Time (s)'}
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      <NumericInput
                        integer
                        min={30}
                        max={240}
                        className="input input-sm input-num"
                        style={{ width: 64 }}
                        value={draft.cycleTimeSec}
                        onValueChange={(v) => setDraft((p) => ({ ...p, cycleTimeSec: v }))}
                      />
                      {[90, 105, 120].map((c) => (
                        <button
                          key={c}
                          type="button"
                          className={`turn-chip ${draft.cycleTimeSec === c ? 'active' : ''}`}
                          onClick={() => setDraft((p) => ({ ...p, cycleTimeSec: c }))}
                        >
                          {c}s
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field" style={{ flex: '0 0 auto' }}>
                    <label className="field-label">
                      {lang === 'zh' ? '路口類別 (C_max 參考)' : 'Junction Type (C_max)'}
                    </label>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className={`turn-chip ${!draft.isNewJunction ? 'active' : ''}`}
                        onClick={() => setDraft((p) => ({ ...p, isNewJunction: false }))}
                      >
                        {lang === 'zh' ? '現有路口 (120s)' : 'Existing (120s)'}
                      </button>
                      <button
                        type="button"
                        className={`turn-chip ${draft.isNewJunction ? 'active' : ''}`}
                        onClick={() => setDraft((p) => ({ ...p, isNewJunction: true }))}
                      >
                        {lang === 'zh' ? '新建路口 (90s)' : 'New (90s)'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Two-column: Visual Compass Arms + Stages */}
              <div className="qjb-two-col">
                {/* Visual Compass Arms */}
                <div className="qjb-section">
                  <div className="qjb-section-head">
                    <strong>
                      {lang === 'zh'
                        ? `來車路臂方位（已啟用 ${enabledArms.length} 條）`
                        : `Incoming Approach Arms (${enabledArms.length} active)`}
                    </strong>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                      {lang === 'zh'
                        ? '點選邊面有車駛入就著燈'
                        : 'Click the sides where traffic enters the junction'}
                    </span>
                  </div>

                  <div className="qjb-compass-grid">
                    <div className="qjb-compass-top">{renderArmToggleBtn('N')}</div>
                    <div className="qjb-compass-left">{renderArmToggleBtn('W')}</div>
                    <div className="qjb-compass-center">
                      <MiniIntersectionCross arms={draft.arms} />
                    </div>
                    <div className="qjb-compass-right">{renderArmToggleBtn('E')}</div>
                    <div className="qjb-compass-bottom">{renderArmToggleBtn('S')}</div>
                  </div>

                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => setShowDiagonals((v) => !v)}
                    >
                      {showDiagonals ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      {lang === 'zh'
                        ? '斜交／超過 4 臂 (NW / NE / SW / SE)'
                        : 'Diagonal / Skewed Arms (NW / NE / SW / SE)'}
                    </button>
                    {(showDiagonals ||
                      DIAGONAL_DIRS.some((d) =>
                        draft.arms.some((a) => a.direction === d && a.enabled),
                      )) && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                        {DIAGONAL_DIRS.map((dir) => renderArmToggleBtn(dir))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Signal Stages & Ped Position */}
                <div className="qjb-section">
                  <div className="qjb-section-head">
                    <strong>{lang === 'zh' ? '燈期結構與行人期位置' : 'Signal Stages & Ped Position'}</strong>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div>
                      <div className="field-label" style={{ marginBottom: 6 }}>
                        {lang === 'zh' ? '行車燈期數目 (Vehicle Stages)' : 'Vehicle Stages Count'}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {[1, 2, 3, 4, 5, 6].map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            className={`btn btn-sm ${draft.vehicleStageCount === cnt ? 'btn-primary' : ''}`}
                            style={{ minWidth: 38 }}
                            onClick={() =>
                              setDraft((prev) =>
                                updateDraftStageConfig(prev, { vehicleStageCount: cnt }),
                              )
                            }
                          >
                            {cnt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="field-label" style={{ marginBottom: 6 }}>
                        {lang === 'zh'
                          ? '全紅行人過路燈期 (Dedicated All-Red Ped Stage)'
                          : 'Dedicated All-Red Pedestrian Stage'}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${!draft.hasPedStage ? 'btn-primary' : ''}`}
                          onClick={() =>
                            setDraft((prev) =>
                              updateDraftStageConfig(prev, { hasPedStage: false }),
                            )
                          }
                        >
                          {lang === 'zh' ? '無獨立行人期' : 'None'}
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${draft.hasPedStage ? 'btn-primary' : ''}`}
                          onClick={() =>
                            setDraft((prev) =>
                              updateDraftStageConfig(prev, { hasPedStage: true }),
                            )
                          }
                        >
                          {lang === 'zh' ? '有獨立全紅行人期' : 'Yes (All-Red Ped Stage)'}
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="field-label" style={{ marginBottom: 6 }}>
                        {lang === 'zh'
                          ? '燈期順序（如有行人期可用 ◀ ▶ 移位，如放 Stage B）'
                          : 'Stage Order (use ◀ ▶ to place Ped Stage anywhere, e.g. Stage B)'}
                      </div>
                      <div className="qjb-stage-order-bar">
                        {stages.map((st) => {
                          const isPed = st.type === 'pedestrian';
                          return (
                            <div
                              key={st.id}
                              className={`qjb-stage-order-pill ${isPed ? 'ped' : 'veh'}`}
                            >
                              {isPed && (
                                <button
                                  type="button"
                                  className="qjb-nudge-btn"
                                  disabled={draft.pedStagePos <= 0}
                                  title={lang === 'zh' ? '行人期前移一位' : 'Move Ped Stage earlier'}
                                  aria-label={
                                    lang === 'zh' ? '行人期前移一位' : 'Move Ped Stage earlier'
                                  }
                                  onClick={() =>
                                    setDraft((prev) =>
                                      updateDraftStageConfig(prev, {
                                        pedStagePos: prev.pedStagePos - 1,
                                      }),
                                    )
                                  }
                                >
                                  <ChevronLeft size={12} />
                                </button>
                              )}
                              <span>
                                {st.id} · {isPed ? (lang === 'zh' ? '行人' : 'Ped') : (lang === 'zh' ? '行車' : 'Veh')}
                              </span>
                              {isPed && (
                                <button
                                  type="button"
                                  className="qjb-nudge-btn"
                                  disabled={draft.pedStagePos >= draft.vehicleStageCount}
                                  title={lang === 'zh' ? '行人期後移一位' : 'Move Ped Stage later'}
                                  aria-label={
                                    lang === 'zh' ? '行人期後移一位' : 'Move Ped Stage later'
                                  }
                                  onClick={() =>
                                    setDraft((prev) =>
                                      updateDraftStageConfig(prev, {
                                        pedStagePos: prev.pedStagePos + 1,
                                      }),
                                    )
                                  }
                                >
                                  <ChevronRight size={12} />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: DS1 Lanes & Arrows */}
          {step === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="qjb-tip-bar">
                {lang === 'zh'
                  ? '望住 DS1 平面圖，由左邊（靠路邊 N）至右邊（靠中線）逐條線點選箭咀。系統會自動反推 Step 1B 轉向、自動將直去線半徑設為 0m，並保留你在第 3 步已填的燈期資料。'
                  : 'Read DS1 left-to-right (kerbside N → offside) for each arm and click the lane arrows. Turning movements, r=0m for straight-only lanes, and Step 3 phasing are synced automatically.'}
              </div>

              {enabledArms.map((arm, armIdx) => {
                const meta = COMPASS_ARM_META[arm.direction];
                const armTurns = deriveArmTurns(arm);
                const shortCode = String(armIdx + 1);
                const totalPhysicalLanes = arm.lanes.reduce(
                  (acc, l) => acc + clamp(Math.round(l.numLanes || 1), 1, 6),
                  0,
                );
                const widthInputStr = totalWidthInputs[arm.id] ?? '';
                const parsedTotalW = parseFloat(widthInputStr);
                const perLaneFromTotal =
                  totalPhysicalLanes > 0 && Number.isFinite(parsedTotalW)
                    ? parsedTotalW / totalPhysicalLanes
                    : NaN;

                return (
                  <div key={arm.id} className="qjb-arm-card">
                    <div className="qjb-arm-card-head">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="badge badge-info">
                          {lang === 'zh' ? `路臂 ${shortCode}` : `Arm ${shortCode}`} ·{' '}
                          {lang === 'zh' ? meta.shortLabelZh : meta.shortLabelEn}
                        </span>
                        <input
                          type="text"
                          className="input input-sm"
                          style={{ width: 200, fontWeight: 600 }}
                          aria-label={`Arm ${shortCode} road name`}
                          value={arm.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateArm(arm.id, (a) => ({
                              ...a,
                              name: val,
                              customNameEdited: true,
                            }));
                          }}
                        />
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 12 }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ color: 'var(--ink-muted)' }}>
                            {lang === 'zh' ? '總闊均分' : 'Total W'}
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            className="input input-sm input-num"
                            style={{ width: 54 }}
                            placeholder={lang === 'zh' ? '例如 9' : 'e.g. 9'}
                            aria-label={`Arm ${shortCode} total width`}
                            value={widthInputStr}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (!/^\d*\.?\d*$/.test(raw)) return;
                              setTotalWidthInputs((p) => ({ ...p, [arm.id]: raw }));
                              const parsed = parseFloat(raw);
                              if (Number.isFinite(parsed) && totalPhysicalLanes > 0) {
                                const each = parsed / totalPhysicalLanes;
                                if (each >= 2.0 && each <= 5.5) {
                                  const rounded = Math.round(each * 100) / 100;
                                  updateArm(arm.id, (a) => ({
                                    ...a,
                                    defaultWidthM: rounded,
                                    lanes: a.lanes.map((l) => ({ ...l, laneWidthM: rounded })),
                                  }));
                                }
                              }
                            }}
                          />
                          {Number.isFinite(perLaneFromTotal) && (
                            <span className="tabular-nums" style={{ color: 'var(--ink-muted)', fontSize: 11 }}>
                              ÷{totalPhysicalLanes}={perLaneFromTotal.toFixed(2)}m
                            </span>
                          )}
                        </label>

                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ color: 'var(--ink-muted)' }}>
                            {lang === 'zh' ? '轉彎半徑 r' : 'Radius r'}
                          </span>
                          <NumericInput
                            min={3}
                            max={60}
                            fallback={10}
                            formatDecimals={1}
                            className="input input-sm input-num"
                            style={{ width: 56 }}
                            aria-label={`Arm ${shortCode} default radius`}
                            value={arm.defaultRadiusM}
                            onValueChange={(v) =>
                              updateArm(arm.id, (a) => ({ ...a, defaultRadiusM: v }))
                            }
                          />
                          <span style={{ color: 'var(--ink-muted)' }}>m</span>
                        </label>
                      </div>
                    </div>

                    <div className="qjb-lane-list">
                      {arm.lanes.map((lane, lIdx) => {
                        const activeKey = turnOptionKey(lane.allowedTurns);
                        return (
                          <div key={lane.id} className="qjb-lane-row">
                            <span className="qjb-lane-idx">
                              L{lIdx + 1}
                              {lIdx === 0 && (
                                <span style={{ fontSize: 10, color: 'var(--ink-muted)', display: 'block' }}>
                                  {lang === 'zh' ? '靠邊' : 'Kerb'}
                                </span>
                              )}
                            </span>

                            {/* 7 HK TC 509 Road Arrow Presets */}
                            <div className="qjb-turn-btn-group">
                              {LANE_TURN_OPTIONS.map((opt) => {
                                const isSel = activeKey === opt.key;
                                const optTitle = lang === 'zh' ? opt.titleZh : opt.titleEn;
                                return (
                                  <button
                                    key={opt.key}
                                    type="button"
                                    aria-pressed={isSel}
                                    aria-label={optTitle}
                                    title={optTitle}
                                    className={`qjb-turn-btn ${isSel ? 'active' : ''}`}
                                    onClick={() =>
                                      updateLane(arm.id, lane.id, (l) => ({
                                        ...l,
                                        allowedTurns: opt.turns,
                                      }))
                                    }
                                  >
                                    <HkRoadArrowIcon turns={opt.turns} height={24} />
                                    <span className="qjb-turn-btn-caption">{opt.label}</span>
                                  </button>
                                );
                              })}
                            </div>

                            {/* Lane Count Multiplier */}
                            <div className="qjb-mult-group" title={lang === 'zh' ? '相同線數' : 'Identical lanes count'}>
                              {[1, 2, 3, 4].map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  aria-pressed={lane.numLanes === n}
                                  className={`turn-chip ${lane.numLanes === n ? 'active' : ''}`}
                                  style={{ padding: '2px 6px', fontSize: 11 }}
                                  onClick={() =>
                                    updateLane(arm.id, lane.id, (l) => ({ ...l, numLanes: n }))
                                  }
                                >
                                  ×{n}
                                </button>
                              ))}
                            </div>

                            {/* Width */}
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11.5 }}>
                              <span style={{ color: 'var(--ink-muted)' }}>w</span>
                              <NumericInput
                                min={2.0}
                                max={5.5}
                                fallback={3.0}
                                formatDecimals={2}
                                className="input input-sm input-num"
                                style={{ width: 54 }}
                                aria-label={`Arm ${shortCode} Lane ${lIdx + 1} width`}
                                value={lane.laneWidthM}
                                onValueChange={(v) =>
                                  updateLane(arm.id, lane.id, (l) => ({ ...l, laneWidthM: v }))
                                }
                              />
                            </label>

                            {/* Nearside Toggle */}
                            <button
                              type="button"
                              className={`qjb-ns-btn ${lane.nearside !== 'none' ? 'active' : ''}`}
                              title={
                                lang === 'zh'
                                  ? '點擊切換 Nearside 靠左扣減 (N → NN → 無)'
                                  : 'Click to cycle Nearside penalty (N → NN → none)'
                              }
                              onClick={() =>
                                updateLane(arm.id, lane.id, (l) => ({
                                  ...l,
                                  nearside: nextNearside(l.nearside),
                                }))
                              }
                            >
                              NS: {nearsideLabel(lane.nearside, lang)}
                            </button>

                            <button
                              type="button"
                              className="btn btn-sm btn-danger-ghost"
                              disabled={arm.lanes.length <= 1}
                              aria-label={lang === 'zh' ? '移除此車道' : 'Remove lane'}
                              onClick={() => removeLaneFromArm(arm.id, lane.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <div className="qjb-arm-card-foot">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => addLaneToArm(arm.id)}
                      >
                        <Plus size={13} />
                        {lang === 'zh' ? '加一條行車線' : 'Add Lane'}
                      </button>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--ink-secondary)',
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                        }}
                      >
                        <strong>
                          {lang === 'zh' ? '自動生成流向：' : 'Derived Movements: '}
                        </strong>
                        {armTurns.map((t, mvIdx) => (
                          <span
                            key={t}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <code>{formatArmMovementId(shortCode, mvIdx, armTurns.length)}</code>
                            <HkRoadArrowIcon turns={[t]} height={13} />
                            <span>{turnBadgeText(t, lang)}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* STEP 3: DS2 Stage Matrix + Pedestrian + Live Preview */}
          {step === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Stage Matrix per Arm */}
              <div className="qjb-section" style={{ padding: 12 }}>
                <div className="qjb-section-head">
                  <strong>
                    {lang === 'zh'
                      ? '望住 DS2 指派運行燈期、SG#、Filter / Indicative 孭仔燈與 LS / ECO'
                      : 'Assign Stages, SG#, Filter / Indicative Heads & LS / ECO from DS2'}
                  </strong>
                  <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    {lang === 'zh'
                      ? 'R/A 2s + Amber 3s = 5s 已自動計算（總 I = 5 + LS + ECO）'
                      : 'R/A 2s + Amber 3s = 5s included automatically (Total I = 5 + LS + ECO)'}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {enabledArms.map((arm, armIdx) => {
                    const shortCode = String(armIdx + 1);
                    const armTurns = deriveArmTurns(arm);
                    const hasAutoOpp = Boolean(autoOpposing[arm.id]);
                    return (
                      <div key={arm.id} className="qjb-arm-matrix-block">
                        <div className="qjb-arm-matrix-head">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="badge badge-info">{shortCode}</span>
                            <strong style={{ fontSize: 12.5 }}>{arm.name}</strong>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                              {lang === 'zh' ? '整臂一鍵設：' : 'All →'}
                            </span>
                            {vehicleStages.map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                className="turn-chip"
                                style={{ padding: '1px 7px', fontSize: 11 }}
                                onClick={() => applyStageToAllArmMovements(arm.id, st.id)}
                              >
                                {st.id}
                              </button>
                            ))}
                            <span style={{ fontSize: 11, color: 'var(--ink-muted)', marginLeft: 4 }}>
                              SG#:
                            </span>
                            <input
                              type="text"
                              className="input input-sm"
                              style={{ width: 42, padding: '2px 5px', fontSize: 11 }}
                              aria-label={`Set SG for all movements of ${arm.name}`}
                              placeholder={shortCode}
                              onBlur={(e) => {
                                const v = e.target.value.trim();
                                if (v) applySgToAllArmMovements(arm.id, v);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  const v = e.currentTarget.value.trim();
                                  if (v) applySgToAllArmMovements(arm.id, v);
                                }
                              }}
                            />
                          </div>
                        </div>

                        <div style={{ overflowX: 'auto' }}>
                          <table className="data-table qjb-matrix-table">
                            <thead>
                              <tr>
                                <th style={{ width: 110 }}>{lang === 'zh' ? '流向' : 'Movement'}</th>
                                <th style={{ width: 58 }}>SG#</th>
                                <th>{lang === 'zh' ? '運行燈期 Stages' : 'Active Stages'}</th>
                                <th style={{ minWidth: 168 }}>{lang === 'zh' ? '燈頭類型' : 'Signal Head'}</th>
                                <th className="num" style={{ width: 58 }}>LS</th>
                                <th className="num" style={{ width: 58 }}>ECO</th>
                                <th style={{ width: 120 }}>{lang === 'zh' ? '備註 / 對頭車' : 'Options'}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {armTurns.map((turn, mvIdx) => {
                                const mv = mvByKey.get(`${arm.id}::${turn}`);
                                if (!mv) return null;
                                const mvId = formatArmMovementId(shortCode, mvIdx, armTurns.length);
                                const isRight = turn === 'R';
                                const effectiveOpp =
                                  mv.opposingOverride !== undefined
                                    ? mv.opposingOverride
                                    : hasAutoOpp;

                                return (
                                  <tr key={`${arm.id}-${turn}`}>
                                    <td>
                                      <strong className="mono">{mvId}</strong>{' '}
                                      <span style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                                        {turn === 'L'
                                          ? lang === 'zh'
                                            ? '左'
                                            : 'Left'
                                          : turn === 'R'
                                            ? lang === 'zh'
                                              ? '右'
                                              : 'Right'
                                            : lang === 'zh'
                                              ? '直'
                                              : 'Straight'}
                                      </span>
                                    </td>
                                    <td>
                                      <input
                                        type="text"
                                        className="input input-sm"
                                        style={{ width: 46, padding: '3px 5px', textAlign: 'center', fontWeight: 600 }}
                                        aria-label={`Movement ${mvId} SG code`}
                                        value={mv.sgCode}
                                        onChange={(e) =>
                                          updateMovement(arm.id, turn, (m) => ({
                                            ...m,
                                            sgCode: e.target.value,
                                          }))
                                        }
                                      />
                                    </td>
                                    <td>
                                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                                        {vehicleStages.map((st) => {
                                          const active = mv.stageIds.includes(st.id);
                                          return (
                                            <button
                                              key={st.id}
                                              type="button"
                                              aria-pressed={active}
                                              aria-label={`Quick ${mvId} Stage ${st.id}`}
                                              className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
                                              style={{ minWidth: 28, padding: '2px 7px', fontSize: 11.5 }}
                                              onClick={() => {
                                                const next = active
                                                  ? mv.stageIds.filter((id) => id !== st.id)
                                                  : [...mv.stageIds, st.id];
                                                if (next.length === 0) return;
                                                updateMovement(arm.id, turn, (m) => ({
                                                  ...m,
                                                  stageIds: next,
                                                }));
                                              }}
                                            >
                                              {st.id}
                                            </button>
                                          );
                                        })}
                                        {mv.signalType === 'filter-early' && mv.stageIds.length >= 2 && (
                                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginLeft: 4 }}>
                                            <span style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                                              {lang === 'zh' ? '先開:' : 'Filter:'}
                                            </span>
                                            {mv.stageIds.map((fid) => {
                                              const isF = mv.filterStageIds.includes(fid);
                                              return (
                                                <button
                                                  key={fid}
                                                  type="button"
                                                  aria-pressed={isF}
                                                  className={`turn-chip ${isF ? 'active' : ''}`}
                                                  style={{ padding: '0 6px', fontSize: 10.5 }}
                                                  onClick={() => {
                                                    const nextF = isF
                                                      ? mv.filterStageIds.filter((x) => x !== fid)
                                                      : [...mv.filterStageIds, fid];
                                                    if (
                                                      nextF.length === 0 ||
                                                      nextF.length >= mv.stageIds.length
                                                    ) {
                                                      return;
                                                    }
                                                    updateMovement(arm.id, turn, (m) => ({
                                                      ...m,
                                                      filterStageIds: nextF,
                                                    }));
                                                  }}
                                                >
                                                  {fid}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                    <td>
                                      <select
                                        className="select input-sm"
                                        style={{ minWidth: 162, padding: '3px 20px 3px 6px', fontSize: 11.5 }}
                                        aria-label={`Quick ${mvId} signal head`}
                                        value={mv.signalType}
                                        onChange={(e) => {
                                          const nextType = e.target.value as MovementSignalType;
                                          updateMovement(arm.id, turn, (m) => ({
                                            ...m,
                                            signalType: nextType,
                                            filterStageIds:
                                              nextType === 'filter-early'
                                                ? [m.stageIds[0]]
                                                : [],
                                          }));
                                        }}
                                      >
                                        <option value="standard">
                                          {lang === 'zh' ? '標準三色燈' : 'Standard (Full)'}
                                        </option>
                                        <option value="filter-early">
                                          {lang === 'zh' ? '濾行箭咀（銜接全綠）' : 'Filter (→ Full Green)'}
                                        </option>
                                        <option value="indicative-eco">
                                          {lang === 'zh' ? '指示箭咀（隨主燈轉黃）' : 'Indicative (→ Amber)'}
                                        </option>
                                      </select>
                                    </td>
                                    <td>
                                      <NumericInput
                                        integer
                                        min={0}
                                        max={30}
                                        className="input input-sm input-num"
                                        style={{ width: 48, padding: '3px 5px' }}
                                        aria-label={`Quick ${mvId} LS`}
                                        value={mv.lsSec}
                                        onValueChange={(v) =>
                                          updateMovement(arm.id, turn, (m) => ({ ...m, lsSec: v }))
                                        }
                                      />
                                    </td>
                                    <td>
                                      <NumericInput
                                        integer
                                        min={0}
                                        max={30}
                                        className="input input-sm input-num"
                                        style={{ width: 48, padding: '3px 5px' }}
                                        aria-label={`Quick ${mvId} ECO`}
                                        value={mv.ecoSec}
                                        onValueChange={(v) =>
                                          updateMovement(arm.id, turn, (m) => ({ ...m, ecoSec: v }))
                                        }
                                      />
                                    </td>
                                    <td>
                                      {isRight ? (
                                        <button
                                          type="button"
                                          aria-pressed={effectiveOpp}
                                          className={`qjb-opp-chip ${effectiveOpp ? 'active' : ''}`}
                                          title={
                                            lang === 'zh'
                                              ? '與對頭直左同 Stage 時右轉須讓車（點擊切換覆寫）'
                                              : 'Right turn yields to opposing S/L in same stage (click to toggle)'
                                          }
                                          onClick={() =>
                                            updateMovement(arm.id, turn, (m) => ({
                                              ...m,
                                              opposingOverride: !effectiveOpp,
                                            }))
                                          }
                                        >
                                          {effectiveOpp
                                            ? mv.opposingOverride === undefined && hasAutoOpp
                                              ? lang === 'zh'
                                                ? '對頭車 (自動)'
                                                : 'Opposing (Auto)'
                                              : lang === 'zh'
                                                ? '對頭車 ✓'
                                                : 'Opposing ✓'
                                            : lang === 'zh'
                                              ? '無對頭阻礙'
                                              : 'Unopposed'}
                                        </button>
                                      ) : (
                                        <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>—</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Pedestrian Timing Section */}
              <div className="qjb-section" style={{ padding: 12 }}>
                <div className="qjb-section-head">
                  <strong>
                    {lang === 'zh'
                      ? '行人過路時段設定 (Pedestrian Timing)'
                      : 'Pedestrian Crossing Timing'}
                  </strong>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={draft.useDetailedPed}
                      onChange={(e) => toggleDetailedPed(e.target.checked)}
                    />
                    <span>
                      {lang === 'zh'
                        ? '開啟詳細逐組行人 SG（2B-3 平行／分期）'
                        : 'Detailed per-crossing Ped SGs (2B-3)'}
                    </span>
                  </label>
                </div>

                {!draft.useDetailedPed ? (
                  draft.hasPedStage ? (
                    <div className="qjb-simple-ped-row">
                      <label className="field" style={{ maxWidth: 110 }}>
                        <span className="field-label">Delay (s)</span>
                        <NumericInput
                          integer
                          min={0}
                          max={30}
                          className="input input-sm input-num"
                          value={draft.simplePed.startDelaySec}
                          onValueChange={(v) =>
                            setDraft((p) => ({
                              ...p,
                              simplePed: { ...p.simplePed, startDelaySec: v },
                            }))
                          }
                        />
                      </label>
                      <label className="field" style={{ maxWidth: 110 }}>
                        <span className="field-label">SG (s)</span>
                        <NumericInput
                          integer
                          min={0}
                          max={40}
                          className="input input-sm input-num"
                          value={draft.simplePed.providedSgSec}
                          onValueChange={(v) =>
                            setDraft((p) => ({
                              ...p,
                              simplePed: { ...p.simplePed, providedSgSec: v },
                            }))
                          }
                        />
                      </label>
                      <label className="field" style={{ maxWidth: 110 }}>
                        <span className="field-label">FG (s)</span>
                        <NumericInput
                          integer
                          min={0}
                          max={40}
                          className="input input-sm input-num"
                          value={draft.simplePed.providedFgSec}
                          onValueChange={(v) =>
                            setDraft((p) => ({
                              ...p,
                              simplePed: { ...p.simplePed, providedFgSec: v },
                            }))
                          }
                        />
                      </label>
                      <label className="field" style={{ maxWidth: 110 }}>
                        <span className="field-label">{lang === 'zh' ? '尾段 AR (s)' : 'End AR (s)'}</span>
                        <NumericInput
                          integer
                          min={0}
                          max={30}
                          className="input input-sm input-num"
                          value={draft.simplePed.endDelaySec}
                          onValueChange={(v) =>
                            setDraft((p) => ({
                              ...p,
                              simplePed: { ...p.simplePed, endDelaySec: v },
                            }))
                          }
                        />
                      </label>
                      <div className="badge badge-info tabular-nums" style={{ alignSelf: 'flex-end', marginBottom: 4 }}>
                        {lang === 'zh' ? '行人期總秒數' : 'Ped Block'} = {simplePedTotal}s
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                      {lang === 'zh'
                        ? '目前未設獨立全紅行人期；如有與車流並行嘅行人燈，可剔選右上「開啟詳細逐組行人 SG」。'
                        : 'No All-Red Ped stage enabled. Toggle "Detailed per-crossing Ped SGs" above if there are parallel ped crossings.'}
                    </div>
                  )
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th style={{ width: 62 }}>SG#</th>
                          <th>{lang === 'zh' ? '過路處名稱' : 'Crossing Name'}</th>
                          <th>{lang === 'zh' ? '運行燈期 Stages' : 'Stages'}</th>
                          <th className="num" style={{ width: 58 }}>Delay</th>
                          <th className="num" style={{ width: 58 }}>SG</th>
                          <th className="num" style={{ width: 58 }}>FG</th>
                          <th className="num" style={{ width: 58 }}>AR</th>
                          <th className="num" style={{ width: 66 }}>{lang === 'zh' ? '闊 m' : 'W (m)'}</th>
                          <th style={{ width: 38 }} />
                        </tr>
                      </thead>
                      <tbody>
                        {draft.pedCrossings.map((ped) => (
                          <tr key={ped.id}>
                            <td>
                              <input
                                type="text"
                                className="input input-sm"
                                style={{ width: 50, padding: '3px 5px', textAlign: 'center' }}
                                value={ped.sgCode}
                                onChange={(e) =>
                                  updatePedCrossing(ped.id, (p) => ({
                                    ...p,
                                    sgCode: e.target.value,
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <input
                                type="text"
                                className="input input-sm"
                                style={{ minWidth: 130, padding: '3px 6px' }}
                                value={ped.name}
                                onChange={(e) =>
                                  updatePedCrossing(ped.id, (p) => ({
                                    ...p,
                                    name: e.target.value,
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                                {stages.map((st) => {
                                  const active = ped.stageIds.includes(st.id);
                                  return (
                                    <button
                                      key={st.id}
                                      type="button"
                                      className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
                                      style={{ minWidth: 26, padding: '1px 6px', fontSize: 11 }}
                                      onClick={() => {
                                        const next = active
                                          ? ped.stageIds.filter((id) => id !== st.id)
                                          : [...ped.stageIds, st.id];
                                        if (next.length === 0) return;
                                        updatePedCrossing(ped.id, (p) => ({
                                          ...p,
                                          stageIds: next,
                                        }));
                                      }}
                                    >
                                      {st.id}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                            <td>
                              <NumericInput
                                integer
                                min={0}
                                max={30}
                                className="input input-sm input-num"
                                style={{ width: 48, padding: '3px 5px' }}
                                value={ped.startDelaySec}
                                onValueChange={(v) =>
                                  updatePedCrossing(ped.id, (p) => ({
                                    ...p,
                                    startDelaySec: v,
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <NumericInput
                                integer
                                min={0}
                                max={40}
                                className="input input-sm input-num"
                                style={{ width: 48, padding: '3px 5px' }}
                                value={ped.providedSgSec}
                                onValueChange={(v) =>
                                  updatePedCrossing(ped.id, (p) => ({
                                    ...p,
                                    providedSgSec: v,
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <NumericInput
                                integer
                                min={0}
                                max={40}
                                className="input input-sm input-num"
                                style={{ width: 48, padding: '3px 5px' }}
                                value={ped.providedFgSec}
                                onValueChange={(v) =>
                                  updatePedCrossing(ped.id, (p) => ({
                                    ...p,
                                    providedFgSec: v,
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <NumericInput
                                integer
                                min={0}
                                max={30}
                                className="input input-sm input-num"
                                style={{ width: 48, padding: '3px 5px' }}
                                value={ped.endDelaySec}
                                onValueChange={(v) =>
                                  updatePedCrossing(ped.id, (p) => ({
                                    ...p,
                                    endDelaySec: v,
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <NumericInput
                                min={2}
                                max={40}
                                formatDecimals={1}
                                className="input input-sm input-num"
                                style={{ width: 56, padding: '3px 5px' }}
                                value={ped.crossingWidthM}
                                onValueChange={(v) =>
                                  updatePedCrossing(ped.id, (p) => ({
                                    ...p,
                                    crossingWidthM: v,
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger-ghost"
                                disabled={draft.pedCrossings.length <= 1}
                                onClick={() =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    pedCrossings: prev.pedCrossings.filter((p) => p.id !== ped.id),
                                  }))
                                }
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          const defaultId =
                            stages.find((s) => s.type === 'pedestrian')?.id ?? stages[0]?.id ?? 'A';
                          const nextNum = draft.pedCrossings.length + 1;
                          setDraft((prev) => ({
                            ...prev,
                            pedCrossings: [
                              ...prev.pedCrossings,
                              {
                                id: nextQuickLaneId('qped'),
                                sgCode: `P${nextNum}`,
                                name: lang === 'zh' ? `過路處 ${nextNum}` : `Crossing ${nextNum}`,
                                stageIds: [defaultId],
                                startDelaySec: 2,
                                providedSgSec: 5,
                                providedFgSec: 10,
                                endDelaySec: 1,
                                crossingWidthM: 12,
                              },
                            ],
                          }));
                        }}
                      >
                        <Plus size={13} />
                        {lang === 'zh' ? '新增行人 SG' : 'Add Ped SG'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Live MOC + DS2 Diagram Preview */}
              <div className="qjb-section" style={{ padding: 12 }}>
                <div className="qjb-section-head">
                  <strong>
                    {lang === 'zh'
                      ? '即時圖表核對（直接對照另一個 Mon 嘅 DS2）'
                      : 'Live Diagram Check (Compare Against Your DS2 Drawing)'}
                  </strong>
                  <div className="view-switcher">
                    <button
                      type="button"
                      className={`view-tab ${previewTab === 'moc' ? 'active' : ''}`}
                      onClick={() => setPreviewTab('moc')}
                    >
                      {lang === 'zh' ? 'MOC 放行圖' : 'MOC Phasing'}
                    </button>
                    <button
                      type="button"
                      className={`view-tab ${previewTab === 'ds2' ? 'active' : ''}`}
                      onClick={() => setPreviewTab('ds2')}
                    >
                      {lang === 'zh' ? 'DS2 時序圖預覽' : 'DS2 Cycle Preview'}
                    </button>
                  </div>
                </div>

                <div className="qjb-preview-box">
                  {previewTab === 'moc' ? (
                    <StagePhasingSvg
                      scenario={previewData.scenario}
                      result={previewData.result}
                      lang={lang}
                    />
                  ) : (
                    <>
                      <CycleTimingBar
                        scenario={previewData.scenario}
                        result={previewData.result}
                        lang={lang}
                        compact
                      />
                      <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 6 }}>
                        {lang === 'zh'
                          ? '註：入車流前此預覽暫以均分綠燈顯示比例；正式建立嘅專案會自動按 TPDM 分配綠燈。'
                          : 'Note: DS2 preview temporarily uses equal green splits before flows are entered; the created project uses automatic TPDM green allocation.'}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0 }}>
            {validationErrors.length > 0 && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  color: 'var(--sig-red)',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                {validationErrors[0]}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              {lang === 'zh' ? '取消' : 'Cancel'}
            </button>
            {step > 1 && (
              <button
                type="button"
                className="btn"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              >
                <ArrowLeft size={14} />
                {lang === 'zh' ? '上一步' : 'Back'}
              </button>
            )}
            {step < 3 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              >
                {lang === 'zh' ? '下一步' : 'Next'}
                <ArrowRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={validationErrors.length > 0}
                onClick={handleCreate}
              >
                <Check size={14} />
                {lang === 'zh'
                  ? '建立路口並前往輸入車流'
                  : 'Create Junction & Enter Flows'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function QuickJunctionBuilderModal({
  open,
  lang,
  onClose,
  onCreateProject,
}: QuickJunctionBuilderModalProps) {
  if (!open) return null;
  return (
    <QuickBuilderContent
      lang={lang}
      onClose={onClose}
      onCreateProject={onCreateProject}
    />
  );
}
