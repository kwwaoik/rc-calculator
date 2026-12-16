import { Lock, RotateCcw, Scale, Unlock, Wand2, Zap } from 'lucide-react';
import {
  applyLiveAutoBalance,
  autoAllocateGreenTimes,
  autoBalanceAllArms,
} from '../../engine/laneBalancer';
import { isStraightOnlyLane } from '../../engine/rcCalculator';
import {
  getLaneStageDisplayLabel,
  patchStageTimingParts,
  resolveMovementPhasing,
  resolvePedCrossingPhasing,
  resolveStageTimingParts,
  sortStageIds,
  updateMovementPhasingInScenario,
} from '../../engine/stageTiming';
import { DICT } from '../../i18n/translations';
import type {
  LaneGroup,
  Language,
  MovementSignalType,
  NearsideType,
  ProjectMeta,
  ScenarioData,
  ScenarioResult,
} from '../../types/rc';
import { AlertsPanel } from '../common/AlertsPanel';
import { KpiStrip } from '../common/KpiStrip';
import { NumericInput } from '../common/NumericInput';

interface ExpertTableViewProps {
  meta: ProjectMeta;
  scenario: ScenarioData;
  result: ScenarioResult;
  lang: Language;
  onUpdateScenario: (updater: (prev: ScenarioData) => ScenarioData) => void;
}

export function ExpertTableView({
  meta,
  scenario,
  result,
  lang,
  onUpdateScenario,
}: ExpertTableViewProps) {
  const t = DICT[lang];
  const vehicleStages = scenario.stages.filter((s) => s.type === 'vehicle');
  const useDetailedPed = Boolean(scenario.advancedOptions?.enableDetailedPedPhases);
  const autoBalanceOn = scenario.advancedOptions?.autoBalanceFlows ?? true;
  const autoBalanceInt = scenario.advancedOptions?.autoBalanceInteger ?? true;

  const updateLane = (id: string, patch: Partial<LaneGroup>) => {
    onUpdateScenario((prev) => ({
      ...prev,
      laneGroups: prev.laneGroups.map((lg) => (lg.id === id ? { ...lg, ...patch } : lg)),
    }));
  };

  const updateLaneGeometry = (lane: LaneGroup, patch: Partial<LaneGroup>) => {
    onUpdateScenario((prev) =>
      applyLiveAutoBalance(
        {
          ...prev,
          laneGroups: prev.laneGroups.map((lg) => (lg.id === lane.id ? { ...lg, ...patch } : lg)),
        },
        [lane.armId],
      ),
    );
  };

  const updateLaneFlow = (
    lane: LaneGroup,
    patch: Partial<Pick<LaneGroup, 'flowLeft' | 'flowStraight' | 'flowRight'>>,
  ) => {
    onUpdateScenario((prev) => {
      const liveOn = prev.advancedOptions?.autoBalanceFlows ?? true;
      const next: ScenarioData = {
        ...prev,
        laneGroups: prev.laneGroups.map((lg) =>
          lg.id === lane.id
            ? { ...lg, ...patch, ...(liveOn ? { flowLocked: true } : {}) }
            : lg,
        ),
      };
      return liveOn ? applyLiveAutoBalance(next, [lane.armId]) : next;
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top KPIs & Quick Controls */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'zh'
                ? '熟手總覽表模式 — 單頁快速編輯'
                : 'Expert Quick Table Mode — Single-Page Editor'}
            </h2>
            <p className="card-subtitle">
              {meta.jcnNo} · {meta.jcnName} · {scenario.name}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600 }}>
              <span>C (s):</span>
              <input
                type="number"
                min={0}
                max={240}
                placeholder="90"
                className="input input-sm input-num"
                style={{ width: 68 }}
                value={scenario.cycleTimeSec > 0 ? scenario.cycleTimeSec : ''}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value, 10);
                  onUpdateScenario((prev) =>
                    applyLiveAutoBalance({
                      ...prev,
                      cycleTimeSec: Number.isNaN(parsed) ? 0 : Math.max(0, Math.min(240, parsed)),
                    }),
                  );
                }}
              />
            </label>
            <button
              type="button"
              className="btn btn-sm"
              aria-pressed={autoBalanceOn}
              style={{
                background: autoBalanceOn ? 'var(--sig-green-bg)' : 'var(--sig-amber-bg)',
                borderColor: autoBalanceOn ? 'var(--sig-green-border)' : 'var(--sig-amber-border)',
                color: autoBalanceOn ? 'var(--sig-green)' : 'var(--sig-amber)',
                fontWeight: 700,
              }}
              onClick={() =>
                onUpdateScenario((prev) => {
                  const nextOn = !(prev.advancedOptions?.autoBalanceFlows ?? true);
                  const roundInt = prev.advancedOptions?.autoBalanceInteger ?? true;
                  const next: ScenarioData = {
                    ...prev,
                    advancedOptions: { ...prev.advancedOptions, autoBalanceFlows: nextOn },
                  };
                  return nextOn ? autoBalanceAllArms(next, roundInt) : next;
                })
              }
            >
              <Zap size={13} />
              {autoBalanceOn
                ? lang === 'zh'
                  ? '自動平衡: 開'
                  : 'Auto y: ON'
                : lang === 'zh'
                  ? '手動車流'
                  : 'Auto y: OFF'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              aria-pressed={autoBalanceInt}
              onClick={() =>
                onUpdateScenario((prev) => {
                  const nextInt = !(prev.advancedOptions?.autoBalanceInteger ?? true);
                  const liveOn = prev.advancedOptions?.autoBalanceFlows ?? true;
                  const next: ScenarioData = {
                    ...prev,
                    advancedOptions: { ...prev.advancedOptions, autoBalanceInteger: nextInt },
                  };
                  return liveOn ? autoBalanceAllArms(next, nextInt) : next;
                })
              }
            >
              {autoBalanceInt
                ? lang === 'zh'
                  ? '✓ 整數'
                  : '✓ Int'
                : lang === 'zh'
                  ? '小數'
                  : 'Dec'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onUpdateScenario((prev) => autoBalanceAllArms(prev, autoBalanceInt))}
            >
              <Scale size={14} />
              {t.autoBalanceY}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onUpdateScenario((prev) => autoAllocateGreenTimes(prev))}
            >
              <Wand2 size={14} />
              {t.autoAllocateGreen}
            </button>
          </div>
        </div>
        <div className="card-body">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: 14,
            }}
          >
            <KpiStrip result={result} lang={lang} isNewJunction={meta.isNewJunction} />
            <AlertsPanel alerts={result.alerts} lang={lang} />
          </div>
        </div>
      </section>

      {/* Approach Demands + Stage Intergreens side-by-side */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
          gap: 16,
        }}
      >
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              {lang === 'zh' ? '流向需求與 LS / ECO (pcu/h)' : 'Movement Demands & LS / ECO'}
            </h3>
            <span className="badge badge-navy tabular-nums">
              Σ = {Math.round(result.totalDemandPcu).toLocaleString()} pcu
            </span>
          </div>
          <div className="card-body">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{lang === 'zh' ? '路臂' : 'Arm'}</th>
                    <th>ID</th>
                    <th>Stages</th>
                    <th>{lang === 'zh' ? '燈號' : 'Head'}</th>
                    <th className="num">Flow</th>
                    <th className="num">LS</th>
                    <th className="num">ECO</th>
                    <th className="num">I</th>
                  </tr>
                </thead>
                <tbody>
                  {scenario.arms.flatMap((arm) =>
                    arm.movements.map((mv, mvIdx) => {
                      const resolvedMv = resolveMovementPhasing(arm, mv, mvIdx, scenario);
                      return (
                        <tr key={`${arm.id}-${mvIdx}`}>
                          <td>{arm.shortCode}</td>
                          <td>
                            <strong>{mv.id}</strong> ({mv.turn})
                          </td>
                          <td>
                            <div className="turn-chip-group">
                              {vehicleStages.map((s) => {
                                const active = resolvedMv.stageIds.includes(s.id);
                                return (
                                  <button
                                    key={s.id}
                                    type="button"
                                    aria-pressed={active}
                                    className={`turn-chip ${active ? 'active' : ''}`}
                                    onClick={() => {
                                      const nextSet = active
                                        ? resolvedMv.stageIds.filter((id) => id !== s.id)
                                        : [...resolvedMv.stageIds, s.id];
                                      if (nextSet.length === 0) return;
                                      onUpdateScenario((prev) =>
                                        applyLiveAutoBalance(
                                          updateMovementPhasingInScenario(prev, arm.id, mvIdx, {
                                            stageIds: nextSet,
                                          }),
                                          [arm.id],
                                        ),
                                      );
                                    }}
                                  >
                                    {s.id}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td>
                            <select
                              className="select input-sm"
                              style={{ width: 82, padding: '2px 18px 2px 5px', fontSize: 11.5 }}
                              aria-label={`Expert ${mv.id} signal type`}
                              value={resolvedMv.signalType}
                              onChange={(e) => {
                                const nextType = e.target.value as MovementSignalType;
                                onUpdateScenario((prev) =>
                                  applyLiveAutoBalance(
                                    updateMovementPhasingInScenario(prev, arm.id, mvIdx, {
                                      signalType: nextType,
                                    }),
                                    [arm.id],
                                  ),
                                );
                              }}
                            >
                              <option value="standard">Std</option>
                              <option value="filter-early">Filter</option>
                              <option value="indicative-eco">Indic</option>
                            </select>
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              min={0}
                              className="input input-sm input-num"
                              style={{ width: 76, display: 'inline-block' }}
                              aria-label={`Movement ${mv.id} flow`}
                              value={mv.flowPcu}
                              onChange={(e) => {
                                const val = Math.max(0, parseFloat(e.target.value) || 0);
                                onUpdateScenario((prev) =>
                                  applyLiveAutoBalance(
                                    {
                                      ...prev,
                                      arms: prev.arms.map((a) =>
                                        a.id === arm.id
                                          ? {
                                              ...a,
                                              movements: a.movements.map((m, idx) =>
                                                idx === mvIdx ? { ...m, flowPcu: val } : m,
                                              ),
                                            }
                                          : a,
                                      ),
                                    },
                                    [arm.id],
                                  ),
                                );
                              }}
                            />
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              min={0}
                              step={1}
                              className="input input-sm input-num"
                              style={{ width: 52, display: 'inline-block' }}
                              aria-label={`Expert ${mv.id} LS`}
                              value={resolvedMv.lsSec}
                              onChange={(e) => {
                                const val = Math.max(0, Math.round(parseFloat(e.target.value) || 0));
                                onUpdateScenario((prev) =>
                                  updateMovementPhasingInScenario(prev, arm.id, mvIdx, { lsSec: val }),
                                );
                              }}
                            />
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              min={0}
                              step={1}
                              className="input input-sm input-num"
                              style={{ width: 52, display: 'inline-block' }}
                              aria-label={`Expert ${mv.id} ECO`}
                              value={resolvedMv.ecoSec}
                              onChange={(e) => {
                                const val = Math.max(0, Math.round(parseFloat(e.target.value) || 0));
                                onUpdateScenario((prev) =>
                                  updateMovementPhasingInScenario(prev, arm.id, mvIdx, { ecoSec: val }),
                                );
                              }}
                            />
                          </td>
                          <td className="num tabular-nums" style={{ fontWeight: 700 }}>
                            {resolvedMv.intergreenSec}s
                          </td>
                        </tr>
                      );
                    }),
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              {lang === 'zh' ? '燈期與綠燈間隔' : 'Stages & Intergreens'}
            </h3>
            <span className="badge badge-muted tabular-nums">
              L = {result.lostTimeSec}s · Sum = {result.allocatedCycleSumSec}s
            </span>
          </div>
          <div className="card-body">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Stage</th>
                    <th>Type</th>
                    <th className="num">{lang === 'zh' ? 'Int / Delay' : 'Int / D'}</th>
                    <th className="num">Ped SG</th>
                    <th className="num">Ped FG</th>
                    <th className="num">Eff. g</th>
                    <th className="num">G</th>
                  </tr>
                </thead>
                <tbody>
                  {scenario.stages.map((st, idx) => {
                    const sr = result.stageResults[idx];
                    const isPed = st.type === 'pedestrian';
                    const pedParts = resolveStageTimingParts(st);
                    return (
                      <tr key={st.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            <strong>{st.label}</strong>
                            {sr.isFloorLocked && (
                              <span
                                className="badge badge-info"
                                style={{ fontSize: 10, padding: '1px 5px' }}
                                title={
                                  sr.governedBy ??
                                  (lang === 'zh'
                                    ? '受最小綠燈 / 行人時段保底限制'
                                    : 'Floor-locked by min green / pedestrian timing')
                                }
                              >
                                {lang === 'zh' ? '保底' : 'Floor'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>{isPed ? 'Ped' : 'Veh'}</td>
                        {isPed && useDetailedPed && sr.controlledByPedSg ? (
                          <td colSpan={3}>
                            <span
                              className="badge badge-muted"
                              style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}
                            >
                              {lang === 'zh' ? '行人燈組主控' : 'Ped SGs'}: {sr.controlledByPedSg} ({sr.intergreenTotalSec}s)
                            </span>
                          </td>
                        ) : (
                          <>
                            <td className="num tabular-nums">
                              {isPed ? (
                                <NumericInput
                                  min={0}
                                  fallback={0}
                                  className="input input-sm input-num"
                                  style={{ width: 56, display: 'inline-block' }}
                                  aria-label={`${st.label} Ped Delay`}
                                  value={pedParts.startDelaySec}
                                  onValueChange={(v) =>
                                    onUpdateScenario((prev) => ({
                                      ...prev,
                                      stages: prev.stages.map((s) =>
                                        s.id === st.id
                                          ? patchStageTimingParts(s, { startDelaySec: v })
                                          : s,
                                      ),
                                    }))
                                  }
                                />
                              ) : (
                                <span
                                  style={{ fontWeight: 600 }}
                                  title={
                                    lang === 'zh'
                                      ? '由左側流向 LS / ECO 自動計算'
                                      : 'Derived from Movement LS / ECO'
                                  }
                                >
                                  {sr.controllingIntergreenSec ?? st.intergreenSec}s
                                </span>
                              )}
                            </td>
                            <td className="num">
                              {isPed ? (
                                <NumericInput
                                  min={0}
                                  fallback={0}
                                  className="input input-sm input-num"
                                  style={{ width: 56, display: 'inline-block' }}
                                  aria-label={`${st.label} Ped SG`}
                                  value={st.pedSgSec}
                                  onValueChange={(v) =>
                                    onUpdateScenario((prev) => ({
                                      ...prev,
                                      stages: prev.stages.map((s) =>
                                        s.id === st.id ? { ...s, pedSgSec: v } : s,
                                      ),
                                    }))
                                  }
                                />
                              ) : (
                                '--'
                              )}
                            </td>
                            <td className="num">
                              {isPed ? (
                                <NumericInput
                                  min={0}
                                  fallback={0}
                                  className="input input-sm input-num"
                                  style={{ width: 56, display: 'inline-block' }}
                                  aria-label={`${st.label} Ped FG`}
                                  value={st.pedFgSec}
                                  onValueChange={(v) =>
                                    onUpdateScenario((prev) => ({
                                      ...prev,
                                      stages: prev.stages.map((s) =>
                                        s.id === st.id ? { ...s, pedFgSec: v } : s,
                                      ),
                                    }))
                                  }
                                />
                              ) : (
                                '--'
                              )}
                            </td>
                          </>
                        )}
                        <td className="num">
                          {isPed ? (
                            '--'
                          ) : (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <NumericInput
                                integer
                                min={1}
                                fallback={sr.autoEffectiveGreenSec}
                                aria-label={`${st.label} Eff. g`}
                                className="input input-sm input-num"
                                style={{
                                  width: 58,
                                  display: 'inline-block',
                                  borderColor:
                                    st.manualGreenSec !== undefined ? 'var(--brand)' : undefined,
                                }}
                                value={st.manualGreenSec ?? sr.autoEffectiveGreenSec}
                                onValueChange={(v) =>
                                  onUpdateScenario((prev) => ({
                                    ...prev,
                                    stages: prev.stages.map((s) =>
                                      s.id === st.id ? { ...s, manualGreenSec: v } : s,
                                    ),
                                  }))
                                }
                              />
                              {st.manualGreenSec !== undefined && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-ghost"
                                  style={{ padding: '2px 4px' }}
                                  title={
                                    lang === 'zh'
                                      ? '重設為自動分配有效綠燈'
                                      : 'Reset to auto effective green'
                                  }
                                  aria-label={`Reset ${st.label} manual green`}
                                  onClick={() =>
                                    onUpdateScenario((prev) => ({
                                      ...prev,
                                      stages: prev.stages.map((s) =>
                                        s.id === st.id ? { ...s, manualGreenSec: undefined } : s,
                                      ),
                                    }))
                                  }
                                >
                                  <RotateCcw size={12} />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {isPed ? '0' : sr.actualGreenSec}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* Compact 2B-3 Pedestrian Signal Groups Editor when Detailed Mode is ON */}
      {useDetailedPed && scenario.pedestrianCrossings.length > 0 && (
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              {lang === 'zh'
                ? '行人燈組時距明細 (Pedestrian Signal Groups)'
                : 'Detailed Pedestrian Signal Groups'}
            </h3>
            <span className="badge badge-muted">
              {scenario.pedestrianCrossings.length} SGs
            </span>
          </div>
          <div className="card-body">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 54 }}>SG</th>
                    <th>{lang === 'zh' ? '過路處' : 'Crossing'}</th>
                    <th>Stages</th>
                    <th className="num">Delay</th>
                    <th className="num">Min SG</th>
                    <th className="num">FG</th>
                    <th className="num">End D (AR)</th>
                    <th className="num">{lang === 'zh' ? '實際 SG' : 'Actual SG'}</th>
                  </tr>
                </thead>
                <tbody>
                  {scenario.pedestrianCrossings.map((ped, idx) => {
                    const resolved = resolvePedCrossingPhasing(ped, scenario.stages);
                    const pr = result.pedestrianResults[idx];
                    const windowOk = pr?.windowAdequate ?? true;
                    return (
                      <tr key={ped.id}>
                        <td>
                          <strong>{resolved.sgCode}</strong>
                        </td>
                        <td>{ped.name}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                            {scenario.stages.map((s) => {
                              const active = resolved.stageIds.includes(s.id);
                              return (
                                <button
                                  key={s.id}
                                  type="button"
                                  aria-pressed={active}
                                  className={`turn-chip ${active ? 'active' : ''}`}
                                  onClick={() => {
                                    const exists = resolved.stageIds.includes(s.id);
                                    if (exists && resolved.stageIds.length <= 1) return;
                                    const rawNext = exists
                                      ? resolved.stageIds.filter((id) => id !== s.id)
                                      : [...resolved.stageIds, s.id];
                                    const nextSorted = sortStageIds(rawNext, scenario.stages, true);
                                    if (nextSorted.length === 0) return;
                                    onUpdateScenario((prev) => ({
                                      ...prev,
                                      pedestrianCrossings: prev.pedestrianCrossings.map((p) =>
                                        p.id === ped.id
                                          ? { ...p, stageId: nextSorted[0], stageIds: nextSorted }
                                          : p,
                                      ),
                                    }));
                                  }}
                                >
                                  {s.id}
                                </button>
                              );
                            })}
                            <span className="badge badge-muted" style={{ fontSize: 10.5 }}>
                              {resolved.stageLabel}
                            </span>
                          </div>
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            className="input input-sm input-num"
                            style={{ width: 54, display: 'inline-block' }}
                            value={resolved.startDelaySec}
                            onChange={(e) => {
                              const v = Math.max(0, Math.round(parseFloat(e.target.value) || 0));
                              onUpdateScenario((prev) => ({
                                ...prev,
                                pedestrianCrossings: prev.pedestrianCrossings.map((p) =>
                                  p.id === ped.id ? { ...p, startDelaySec: v } : p,
                                ),
                              }));
                            }}
                          />
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            min={1}
                            step={1}
                            className="input input-sm input-num"
                            style={{ width: 54, display: 'inline-block' }}
                            value={resolved.minSgSec}
                            onChange={(e) => {
                              const v = Math.max(0, Math.round(parseFloat(e.target.value) || 0));
                              onUpdateScenario((prev) => ({
                                ...prev,
                                pedestrianCrossings: prev.pedestrianCrossings.map((p) =>
                                  p.id === ped.id ? { ...p, providedSgSec: v } : p,
                                ),
                              }));
                            }}
                          />
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            className="input input-sm input-num"
                            style={{ width: 54, display: 'inline-block' }}
                            value={resolved.fgSec}
                            onChange={(e) => {
                              const v = Math.max(0, Math.round(parseFloat(e.target.value) || 0));
                              onUpdateScenario((prev) => ({
                                ...prev,
                                pedestrianCrossings: prev.pedestrianCrossings.map((p) =>
                                  p.id === ped.id ? { ...p, providedFgSec: v } : p,
                                ),
                              }));
                            }}
                          />
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            className="input input-sm input-num"
                            style={{ width: 54, display: 'inline-block' }}
                            value={resolved.endDelaySec}
                            onChange={(e) => {
                              const v = Math.max(0, Math.round(parseFloat(e.target.value) || 0));
                              onUpdateScenario((prev) => ({
                                ...prev,
                                pedestrianCrossings: prev.pedestrianCrossings.map((p) =>
                                  p.id === ped.id ? { ...p, endDelaySec: v } : p,
                                ),
                              }));
                            }}
                          />
                        </td>
                        <td className="num tabular-nums">
                          <strong style={{ color: windowOk ? '#15803d' : '#dc2626' }}>
                            {pr?.actualSgSec ?? resolved.minSgSec}s
                          </strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Main TD Calculation Sheet Spreadsheet Table */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">
            {lang === 'zh'
              ? '車道組計算總表（完整可編輯）'
              : 'Lane Group Calculation Spreadsheet'}
          </h3>
        </div>
        <div className="card-body">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mvmt</th>
                  <th>Stage</th>
                  <th className="num">Width</th>
                  <th className="num">Lanes</th>
                  <th className="num">Rad</th>
                  <th>O</th>
                  <th>N</th>
                  {scenario.advancedOptions.enableGradient && (
                    <th className="num">{lang === 'zh' ? '上坡%' : 'Slope%'}</th>
                  )}
                  <th className="num">Left</th>
                  <th className="num">Str</th>
                  <th className="num">Right</th>
                  <th className="num">Flare</th>
                  <th className="num">Share</th>
                  <th className="num">Rev Sat</th>
                  <th className="num">y</th>
                  <th className="num">I (s)</th>
                  <th className="num">g</th>
                  <th className="num">X</th>
                  <th className="num">Delay</th>
                  <th className="num">Queue</th>
                </tr>
              </thead>
              <tbody>
                {scenario.laneGroups.map((lg, idx) => {
                  const lr = result.laneResults[idx];
                  const straightOnly = isStraightOnlyLane(lg);
                  const isFlowLocked = Boolean(lg.flowLocked);
                  const lockedFlowStyle = isFlowLocked
                    ? { borderColor: '#93c5fd', background: '#f8fbff' }
                    : undefined;
                  return (
                    <tr key={lg.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <input
                            className="input input-sm"
                            style={{ width: 62, fontWeight: 700 }}
                            value={lg.label}
                            onChange={(e) => updateLane(lg.id, { label: e.target.value })}
                          />
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            aria-pressed={isFlowLocked}
                            aria-label={`Lock flow for ${lg.label}`}
                            style={{
                              padding: '2px 5px',
                              color: isFlowLocked ? '#1d4ed8' : 'var(--ink-muted)',
                              background: isFlowLocked ? '#eff6ff' : undefined,
                              borderColor: isFlowLocked ? '#93c5fd' : undefined,
                            }}
                            title={
                              isFlowLocked
                                ? lang === 'zh'
                                  ? '已鎖定車流（自動平衡時跳過，仍可手動修改）'
                                  : 'Flow locked during Auto-Balance (manual edit allowed)'
                                : lang === 'zh'
                                  ? '鎖定車流（自動平衡時保持固定）'
                                  : 'Lock flow during Auto-Balance'
                            }
                            onClick={() =>
                              isFlowLocked
                                ? updateLaneGeometry(lg, { flowLocked: false })
                                : updateLane(lg.id, { flowLocked: true })
                            }
                          >
                            {isFlowLocked ? <Lock size={12} /> : <Unlock size={12} />}
                          </button>
                        </div>
                      </td>
                      <td>
                        <span
                          className="badge badge-info"
                          title={
                            lang === 'zh'
                              ? '由上方流向燈期設定自動同步（唯讀）'
                              : 'Derived automatically from Movement Stages above (read-only)'
                          }
                        >
                          {getLaneStageDisplayLabel(lg, scenario)}
                        </span>
                      </td>
                      <td>
                        <NumericInput
                          min={1.5}
                          max={6.0}
                          formatDecimals={2}
                          fallback={3.0}
                          aria-label={`${lg.label} Width`}
                          className="input input-sm input-num"
                          style={{ width: 62 }}
                          value={lg.laneWidthM}
                          onValueChange={(v) => updateLaneGeometry(lg, { laneWidthM: v })}
                        />
                      </td>
                      <td>
                        <NumericInput
                          integer
                          min={1}
                          max={6}
                          fallback={1}
                          aria-label={`${lg.label} Lanes`}
                          className="input input-sm input-num"
                          style={{ width: 48 }}
                          value={lg.numLanes}
                          onValueChange={(v) => updateLaneGeometry(lg, { numLanes: v })}
                        />
                      </td>
                      <td className="num">
                        {straightOnly ? (
                          <span
                            style={{ color: 'var(--ink-muted)' }}
                            title={
                              lang === 'zh'
                                ? '直行專用車道不適用轉彎半徑'
                                : 'N/A for straight-only lane'
                            }
                          >
                            --
                          </span>
                        ) : (
                          <NumericInput
                            min={3}
                            max={100}
                            fallback={15}
                            aria-label={`${lg.label} Radius`}
                            className="input input-sm input-num"
                            style={{ width: 54 }}
                            value={lg.turningRadiusM}
                            onValueChange={(v) => updateLaneGeometry(lg, { turningRadiusM: v })}
                          />
                        )}
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={lg.opposing}
                          onChange={(e) => updateLaneGeometry(lg, { opposing: e.target.checked })}
                        />
                      </td>
                      <td>
                        <select
                          className="select input-sm"
                          style={{ width: 62 }}
                          value={lg.nearside}
                          onChange={(e) =>
                            updateLaneGeometry(lg, { nearside: e.target.value as NearsideType })
                          }
                        >
                          <option value="none">-</option>
                          <option value="N">N</option>
                          <option value="NN">NN</option>
                        </select>
                      </td>
                      {scenario.advancedOptions.enableGradient && (
                        <td>
                          <NumericInput
                            min={0}
                            max={20}
                            fallback={0}
                            aria-label={`${lg.label} Slope %`}
                            className="input input-sm input-num"
                            style={{ width: 54 }}
                            value={lg.uphillGradientPct}
                            onValueChange={(v) => updateLaneGeometry(lg, { uphillGradientPct: v })}
                          />
                        </td>
                      )}
                      <td className="num">
                        {lg.allowedTurns.includes('L') ? (
                          <NumericInput
                            min={0}
                            fallback={0}
                            formatDecimals={1}
                            aria-label={`${lg.label} Left flow`}
                            className="input input-sm input-num"
                            style={{ width: 68, ...lockedFlowStyle }}
                            value={lg.flowLeft}
                            onValueChange={(v) => updateLaneFlow(lg, { flowLeft: v })}
                          />
                        ) : (
                          <span style={{ color: 'var(--ink-muted)' }}>--</span>
                        )}
                      </td>
                      <td className="num">
                        {lg.allowedTurns.includes('S') ? (
                          <NumericInput
                            min={0}
                            fallback={0}
                            formatDecimals={1}
                            aria-label={`${lg.label} Straight flow`}
                            className="input input-sm input-num"
                            style={{ width: 72, ...lockedFlowStyle }}
                            value={lg.flowStraight}
                            onValueChange={(v) => updateLaneFlow(lg, { flowStraight: v })}
                          />
                        ) : (
                          <span style={{ color: 'var(--ink-muted)' }}>--</span>
                        )}
                      </td>
                      <td className="num">
                        {lg.allowedTurns.includes('R') ? (
                          <NumericInput
                            min={0}
                            fallback={0}
                            formatDecimals={1}
                            aria-label={`${lg.label} Right flow`}
                            className="input input-sm input-num"
                            style={{ width: 68, ...lockedFlowStyle }}
                            value={lg.flowRight}
                            onValueChange={(v) => updateLaneFlow(lg, { flowRight: v })}
                          />
                        ) : (
                          <span style={{ color: 'var(--ink-muted)' }}>--</span>
                        )}
                      </td>
                      <td>
                        <NumericInput
                          min={0}
                          max={100}
                          fallback={0}
                          aria-label={`${lg.label} Flare`}
                          className="input input-sm input-num"
                          style={{ width: 54 }}
                          value={lg.flareLengthM}
                          onValueChange={(v) => updateLaneGeometry(lg, { flareLengthM: v })}
                        />
                      </td>
                      <td>
                        <NumericInput
                          allowNegative
                          fallback={0}
                          aria-label={`${lg.label} Share Effect`}
                          className="input input-sm input-num"
                          style={{
                            width: 68,
                            padding: '4px 6px',
                            borderColor:
                              (lg.shareEffectPcu || 0) !== 0 && !(lg.shareEffectNote ?? '').trim()
                                ? 'var(--sig-amber)'
                                : undefined,
                          }}
                          value={lg.shareEffectPcu}
                          onValueChange={(v) =>
                            updateLaneGeometry(lg, {
                              shareEffectPcu: v,
                            })
                          }
                        />
                      </td>
                      <td className="num">{Math.round(lr.revisedSatFlow)}</td>
                      <td className="num">
                        {lr.y.toFixed(3)}
                        {lr.isCriticalInStage ? '*' : ''}
                      </td>
                      <td className="num tabular-nums">{lr.intergreenSec ?? 5}s</td>
                      <td className="num" style={{ fontWeight: 700 }}>{lr.effectiveGreenSec}</td>
                      <td className="num">
                        <span
                          className={`badge ${
                            lr.degreeOfSaturation >= 1
                              ? 'badge-red'
                              : lr.degreeOfSaturation > 0.9
                                ? 'badge-amber'
                                : 'badge-green'
                          }`}
                        >
                          {lr.degreeOfSaturation.toFixed(3)}
                        </span>
                      </td>
                      <td className="num">{lr.activeDelaySec.toFixed(1)}s</td>
                      <td className="num" style={{ fontWeight: 700 }}>{lr.activeQueueLenM.toFixed(0)}m</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {(() => {
            const shareLanes = scenario.laneGroups.filter((lg) => (lg.shareEffectPcu || 0) !== 0);
            if (shareLanes.length === 0) return null;
            return (
              <div
                style={{
                  marginTop: 12,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink-primary)' }}>
                  {lang === 'zh'
                    ? 'Share Effect 調整說明（非零車道必填）'
                    : 'Share Effect Justifications (Required for Non-Zero Adjustments)'}
                </div>
                {shareLanes.map((lg) => {
                  const missing = !(lg.shareEffectNote ?? '').trim();
                  const signVal = `${lg.shareEffectPcu > 0 ? '+' : ''}${lg.shareEffectPcu}`;
                  return (
                    <div
                      key={lg.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span className="badge badge-navy" style={{ minWidth: 52, justifyContent: 'center' }}>
                        {lg.label}
                      </span>
                      <span
                        className={`badge ${missing ? 'badge-amber' : 'badge-ped'} tabular-nums`}
                        style={{ minWidth: 82, justifyContent: 'center' }}
                      >
                        {signVal} pcu/h
                      </span>
                      <input
                        type="text"
                        className="input input-sm"
                        aria-label={`Expert ${lg.label} Share Effect Note`}
                        required
                        style={{
                          flex: 1,
                          minWidth: 240,
                          borderColor: missing ? 'var(--sig-amber)' : undefined,
                          background: '#ffffff',
                        }}
                        value={lg.shareEffectNote ?? ''}
                        placeholder={
                          lang === 'zh'
                            ? '請填寫調整原因說明（如：路旁巴士站阻礙、行人干擾、實地飽和流修正等）'
                            : 'Enter adjustment justification (e.g., bus stop friction, ped conflict, site survey)'
                        }
                        onChange={(e) => updateLane(lg.id, { shareEffectNote: e.target.value })}
                      />
                      {missing && (
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--sig-red)' }}>
                          {lang === 'zh' ? '* 必填' : '* Required'}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      </section>
    </div>
  );
}
