import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Plus, Sliders, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { applyLiveAutoBalance } from '../../engine/laneBalancer';
import {
  HK_BASE_INTERGREEN_SEC,
  patchStageTimingParts,
  resolveMovementPhasing,
  resolvePedCrossingPhasing,
  resolveStageTimingParts,
  sortStageIds,
  updateMovementPhasingInScenario,
} from '../../engine/stageTiming';
import { DICT } from '../../i18n/translations';
import type {
  Language,
  MovementSignalType,
  PedestrianCrossing,
  ScenarioData,
  ScenarioResult,
  SignalStage,
} from '../../types/rc';
import { Tooltip } from '../common/Tooltip';
import { NumericInput } from '../common/NumericInput';

interface Step2Props {
  scenario: ScenarioData;
  result: ScenarioResult;
  lang: Language;
  onUpdateScenario: (updater: (prev: ScenarioData) => ScenarioData) => void;
}

const INTERGREEN_TABLE_I = [
  { dist: '≤ 9m', sec: 5 },
  { dist: '10–18m', sec: 6 },
  { dist: '19–27m', sec: 7 },
  { dist: '28–36m', sec: 8 },
  { dist: '37–46m', sec: 9 },
  { dist: '47–54m', sec: 10 },
];

const INTERGREEN_TABLE_II = [
  { dist: '≤ 9m', sec: 5 },
  { dist: '10–13m', sec: 6 },
  { dist: '14–20m', sec: 7 },
  { dist: '21–27m', sec: 8 },
  { dist: '28–34m', sec: 9 },
  { dist: '35–40m', sec: 10 },
];

export function Step2StagesTiming({ scenario, result, lang, onUpdateScenario }: Step2Props) {
  const [showRefTables, setShowRefTables] = useState(false);
  const [collapsedArmIds, setCollapsedArmIds] = useState<Record<string, boolean>>({});
  const t = DICT[lang];
  const opts = scenario.advancedOptions;

  const updateStage = (stageId: string, patch: Partial<SignalStage>) => {
    onUpdateScenario((prev) => ({
      ...prev,
      stages: prev.stages.map((s) => (s.id === stageId ? { ...s, ...patch } : s)),
    }));
  };

  const addStage = (type: 'vehicle' | 'pedestrian') => {
    const usedIds = new Set(scenario.stages.map((s) => s.id));
    let code = 65; // 'A'
    while (usedIds.has(String.fromCharCode(code))) code++;
    const nextId = String.fromCharCode(code);
    const newStage: SignalStage =
      type === 'vehicle'
        ? {
            id: nextId,
            label: `Stage ${nextId}`,
            type: 'vehicle',
            intergreenSec: 6,
            startDelaySec: 0,
            redAmberSec: 2,
            amberSec: 3,
            endDelaySec: 1,
            pedSgSec: 0,
            pedFgSec: 0,
          }
        : {
            id: nextId,
            label: `Stage ${nextId} (Ped)`,
            type: 'pedestrian',
            intergreenSec: 6,
            startDelaySec: 6,
            redAmberSec: 0,
            amberSec: 0,
            endDelaySec: 0,
            pedSgSec: 5,
            pedFgSec: 10,
          };
    onUpdateScenario((prev) => ({
      ...prev,
      stages: [...prev.stages, newStage],
    }));
  };

  const removeStage = (stageId: string) => {
    onUpdateScenario((prev) => {
      const remaining = prev.stages.filter((s) => s.id !== stageId);
      const fallbackVeh = remaining.find((s) => s.type === 'vehicle')?.id ?? remaining[0]?.id ?? '';
      const fallbackAny = remaining.find((s) => s.type === 'pedestrian')?.id ?? fallbackVeh;
      return {
        ...prev,
        stages: remaining,
        arms: prev.arms.map((arm) => ({
          ...arm,
          movements: arm.movements.map((mv) => {
            if (!mv.stageIds) return mv;
            const filtered = mv.stageIds.filter((id) => id !== stageId);
            return {
              ...mv,
              stageIds: filtered.length > 0 ? filtered : fallbackVeh ? [fallbackVeh] : [],
            };
          }),
        })),
        laneGroups: prev.laneGroups.map((lg) => {
          const baseIds = lg.stageIds && lg.stageIds.length > 0 ? lg.stageIds : [lg.stageId];
          const filtered = baseIds.filter((id) => id !== stageId);
          const nextIds = filtered.length > 0 ? filtered : fallbackVeh ? [fallbackVeh] : [];
          return {
            ...lg,
            stageId: nextIds[0] ?? fallbackVeh,
            stageIds: lg.stageIds ? nextIds : undefined,
          };
        }),
        pedestrianCrossings: prev.pedestrianCrossings.map((ped) => {
          const baseIds =
            ped.stageIds && ped.stageIds.length > 0
              ? ped.stageIds
              : ped.stageId
                ? [ped.stageId]
                : [];
          const filtered = baseIds.filter((id) => id !== stageId);
          const nextIds = filtered.length > 0 ? filtered : fallbackAny ? [fallbackAny] : [];
          return {
            ...ped,
            stageId: ped.stageId === stageId ? (nextIds[0] ?? fallbackAny) : ped.stageId,
            stageIds: ped.stageIds ? nextIds : undefined,
          };
        }),
      };
    });
  };

  const moveStage = (index: number, delta: -1 | 1) => {
    onUpdateScenario((prev) => {
      const target = index + delta;
      if (index < 0 || index >= prev.stages.length || target < 0 || target >= prev.stages.length) {
        return prev;
      }
      const nextStages = [...prev.stages];
      const [moved] = nextStages.splice(index, 1);
      nextStages.splice(target, 0, moved);

      return {
        ...prev,
        stages: nextStages,
        arms: prev.arms.map((arm) => ({
          ...arm,
          movements: arm.movements.map((mv) =>
            mv.stageIds
              ? { ...mv, stageIds: sortStageIds(mv.stageIds, nextStages) }
              : mv,
          ),
        })),
        laneGroups: prev.laneGroups.map((lg) => {
          if (!lg.stageIds || lg.stageIds.length === 0) return lg;
          const sorted = sortStageIds(lg.stageIds, nextStages);
          return {
            ...lg,
            stageId: sorted[0] ?? lg.stageId,
            stageIds: sorted,
          };
        }),
        pedestrianCrossings: prev.pedestrianCrossings.map((ped) => {
          if (!ped.stageIds || ped.stageIds.length === 0) return ped;
          const sorted = sortStageIds(ped.stageIds, nextStages, true);
          return {
            ...ped,
            stageId: sorted[0] ?? ped.stageId,
            stageIds: sorted,
          };
        }),
      };
    });
  };

  const addCrossing = () => {
    const pedStageId =
      scenario.stages.find((s) => s.type === 'pedestrian')?.id ??
      scenario.stages[0]?.id ??
      'B';
    const numericCodes = scenario.pedestrianCrossings
      .map((p) => parseInt((p.sgCode ?? '').trim(), 10))
      .filter((n) => !Number.isNaN(n));
    const sgCode =
      numericCodes.length > 0
        ? String(Math.max(...numericCodes) + 1)
        : `P${scenario.pedestrianCrossings.length + 1}`;
    const newCrossing: PedestrianCrossing = {
      id: `ped-${Date.now().toString(36)}`,
      sgCode,
      name: `${lang === 'zh' ? '行人過路處' : 'Crossing'} ${sgCode}`,
      stageId: pedStageId,
      stageIds: [pedStageId],
      startDelaySec: 2,
      endDelaySec: 0,
      crossingWidthM: 10,
      hasRefuge: false,
      refugeWidthM: 0,
      walkingSpeedMs: 1.2,
      lateralWidthM: 3.5,
      providedSgSec: 5,
      providedFgSec: 12,
    };
    onUpdateScenario((prev) => ({
      ...prev,
      pedestrianCrossings: [...prev.pedestrianCrossings, newCrossing],
    }));
  };

  const updateCrossing = (id: string, patch: Partial<PedestrianCrossing>) => {
    onUpdateScenario((prev) => ({
      ...prev,
      pedestrianCrossings: prev.pedestrianCrossings.map((p) =>
        p.id === id ? { ...p, ...patch } : p,
      ),
    }));
  };

  const removeCrossing = (id: string) => {
    onUpdateScenario((prev) => ({
      ...prev,
      pedestrianCrossings: prev.pedestrianCrossings.filter((p) => p.id !== id),
    }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Cycle Time Card */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'zh' ? '2A. 週期時間 Cycle Time (C)' : '2A. Cycle Time (C)'}
              <Tooltip tipKey="cycleTime" lang={lang} />
            </h2>
            <p className="card-subtitle">
              {lang === 'zh'
                ? '可拖動滑桿或直接輸入，亦可點擊下方理論建議值一鍵套用'
                : 'Adjust with slider or number input, or click Cm / Cp / Co reference pills below'}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="number"
              min={0}
              max={240}
              placeholder="90"
              className="input input-num"
              style={{ width: 88, fontWeight: 700 }}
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
            <span style={{ fontWeight: 600, color: 'var(--ink-secondary)' }}>sec</span>
          </div>
        </div>
        <div className="card-body">
          <input
            type="range"
            min={45}
            max={160}
            step={1}
            value={Math.min(160, Math.max(45, scenario.cycleTimeSec))}
            onChange={(e) => {
              const nextC = parseInt(e.target.value, 10);
              onUpdateScenario((prev) =>
                applyLiveAutoBalance({
                  ...prev,
                  cycleTimeSec: nextC,
                }),
              );
            }}
            style={{ width: '100%', accentColor: 'var(--accent-primary)' }}
          />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10, alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              {lang === 'zh' ? '理論週期參考（點擊套用）：' : 'Calculated reference cycles (click to apply):'}
            </span>
            {[
              { label: 'Cm (Min)', val: result.cmSec },
              { label: 'Cp (90% Prac)', val: result.cpSec },
              { label: 'Co (Optimum)', val: result.coSec },
            ].map((pill) => {
              const valid = Number.isFinite(pill.val);
              const rounded = valid ? Math.min(180, Math.max(40, Math.round(pill.val))) : null;
              return (
                <button
                  key={pill.label}
                  type="button"
                  disabled={!valid}
                  className="btn btn-sm"
                  onClick={() =>
                    rounded !== null &&
                    onUpdateScenario((prev) => applyLiveAutoBalance({ ...prev, cycleTimeSec: rounded }))
                  }
                >
                  {pill.label}:{' '}
                  <strong className="tabular-nums">
                    {valid ? `${pill.val.toFixed(1)}s` : '--'}
                  </strong>
                </button>
              );
            })}
            <span className="badge badge-muted tabular-nums" style={{ marginLeft: 'auto' }}>
              {lang === 'zh' ? '總損失時間' : 'Total Loss Time'} L = {result.lostTimeSec}s
            </span>
          </div>
        </div>
      </section>

      {/* Stages & Intergreen Card */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'zh'
                ? '2B-1. 燈期順序 (Stages) 與行人時段設定'
                : '2B-1. Signal Stages & Pedestrian Timings'}
              <Tooltip tipKey="intergreen" lang={lang} />
            </h2>
            <p className="card-subtitle">
              {lang === 'zh'
                ? '香港行車訊號固定為 R/A 2s + Amber 3s = 5s（由系統自動計入）；車流各流向的 LS 與 ECO 請於下方「2B-2」設定，此表設定燈期順序與行人時段。'
                : 'Fixed HK R/A (2s) + Amber (3s) = 5s is included automatically; configure vehicular LS/ECO in 2B-2 below and pedestrian timings here.'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => addStage('vehicle')}>
              <Plus size={13} />
              {lang === 'zh' ? '車流燈期' : 'Vehicle Stage'}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => addStage('pedestrian')}>
              <Plus size={13} />
              {lang === 'zh' ? '全行人燈期' : 'Ped Stage'}
            </button>
          </div>
        </div>

        <div className="card-body">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 50 }}>ID</th>
                  <th style={{ minWidth: 92 }}>{lang === 'zh' ? '名稱' : 'Label'}</th>
                  <th style={{ width: 126 }}>{lang === 'zh' ? '類型' : 'Type'}</th>
                  <th className="num" style={{ width: 78 }}>
                    Delay (s)
                  </th>
                  <th className="num" style={{ width: 68 }}>Ped SG</th>
                  <th className="num" style={{ width: 68 }}>Ped FG</th>
                  <th className="num" style={{ width: 72 }}>
                    AR (s)
                  </th>
                  <th className="num" style={{ width: 80 }}>
                    {lang === 'zh' ? '總 I / Ped' : 'I / Ped'}
                  </th>
                  <th style={{ width: 92 }} />
                </tr>
              </thead>
              <tbody>
                {scenario.stages.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      style={{
                        textAlign: 'center',
                        color: 'var(--ink-muted)',
                        padding: '18px 12px',
                      }}
                    >
                      {lang === 'zh'
                        ? '尚未新增燈期 — 請點擊上方「+ 車流燈期」或「+ 全行人燈期」'
                        : 'No signal stages yet — click "+ Vehicle Stage" or "+ Ped Stage" above'}
                    </td>
                  </tr>
                )}
                {scenario.stages.map((st, idx) => {
                  const sr = result.stageResults[idx];
                  const isPed = st.type === 'pedestrian';
                  const parts = resolveStageTimingParts(st);
                  return (
                    <tr key={st.id}>
                      <td>
                        <input
                          className="input input-sm"
                          style={{ textAlign: 'center', fontWeight: 700, padding: '4px 6px' }}
                          value={st.id}
                          onChange={(e) => {
                            const newId = e.target.value.trim() || st.id;
                            const oldId = st.id;
                            onUpdateScenario((prev) => ({
                              ...prev,
                              stages: prev.stages.map((s) =>
                                s.id === oldId ? { ...s, id: newId } : s,
                              ),
                              arms: prev.arms.map((arm) => ({
                                ...arm,
                                movements: arm.movements.map((mv) =>
                                  mv.stageIds || mv.filterStageIds
                                    ? {
                                        ...mv,
                                        stageIds: mv.stageIds
                                          ? mv.stageIds.map((sid) =>
                                              sid === oldId ? newId : sid,
                                            )
                                          : mv.stageIds,
                                        filterStageIds: mv.filterStageIds
                                          ? mv.filterStageIds.map((sid) =>
                                              sid === oldId ? newId : sid,
                                            )
                                          : mv.filterStageIds,
                                      }
                                    : mv,
                                ),
                              })),
                              laneGroups: prev.laneGroups.map((lg) => ({
                                ...lg,
                                stageId: lg.stageId === oldId ? newId : lg.stageId,
                                stageIds: lg.stageIds
                                  ? lg.stageIds.map((sid) => (sid === oldId ? newId : sid))
                                  : lg.stageIds,
                              })),
                              pedestrianCrossings: prev.pedestrianCrossings.map((ped) => ({
                                ...ped,
                                stageId: ped.stageId === oldId ? newId : ped.stageId,
                                stageIds: ped.stageIds
                                  ? ped.stageIds.map((sid) => (sid === oldId ? newId : sid))
                                  : ped.stageIds,
                              })),
                            }));
                          }}
                        />
                      </td>
                      <td>
                        <input
                          className="input input-sm"
                          value={st.label}
                          onChange={(e) => updateStage(st.id, { label: e.target.value })}
                        />
                      </td>
                      <td>
                        <select
                          className="select input-sm"
                          value={st.type}
                          onChange={(e) => {
                            const nextType = e.target.value as 'vehicle' | 'pedestrian';
                            onUpdateScenario((prev) => ({
                              ...prev,
                              stages: prev.stages.map((s) => {
                                if (s.id !== st.id) return s;
                                if (nextType === 'pedestrian') {
                                  const d = resolveStageTimingParts(s).intergreenSec;
                                  return {
                                    ...s,
                                    type: 'pedestrian',
                                    startDelaySec: d,
                                    redAmberSec: 0,
                                    amberSec: 0,
                                    endDelaySec: 0,
                                    intergreenSec: d,
                                  };
                                }
                                return {
                                  ...s,
                                  type: 'vehicle',
                                  startDelaySec: 0,
                                  redAmberSec: 2,
                                  amberSec: 3,
                                  endDelaySec: 0,
                                  intergreenSec: 5,
                                  pedSgSec: 0,
                                  pedFgSec: 0,
                                };
                              }),
                            }));
                          }}
                        >
                          <option value="vehicle">
                            {lang === 'zh' ? '車流 Veh' : 'Vehicle'}
                          </option>
                          <option value="pedestrian">
                            {lang === 'zh' ? '行人 Ped' : 'Crit. Ped'}
                          </option>
                        </select>
                      </td>
                      {Boolean(scenario.advancedOptions?.enableDetailedPedPhases) &&
                      isPed &&
                      sr?.controlledByPedSg ? (
                        <td colSpan={4}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              padding: '4px 10px',
                              borderRadius: 'var(--radius-sm)',
                              background: 'var(--bg-subtle)',
                              border: '1px dashed var(--border-strong)',
                              fontSize: 12,
                              color: 'var(--ink-secondary)',
                            }}
                          >
                            <span>
                              {lang === 'zh' ? '由 2B-3 控制：' : 'Controlled by 2B-3: '}
                              <strong style={{ color: 'var(--accent)' }}>
                                {sr.controlledByPedSg}
                              </strong>
                            </span>
                            <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                              {lang === 'zh' ? '依單燈期最大需時' : 'Max single-stage req'}
                            </span>
                          </div>
                        </td>
                      ) : (
                        <>
                          <td>
                            {isPed ? (
                              <input
                                type="number"
                                min={0}
                                className="input input-sm input-num"
                                style={{ padding: '4px 6px' }}
                                aria-label={`${st.label} Ped Delay`}
                                value={parts.startDelaySec}
                                onChange={(e) => {
                                  const val = Math.max(0, parseFloat(e.target.value) || 0);
                                  onUpdateScenario((prev) => ({
                                    ...prev,
                                    stages: prev.stages.map((s) =>
                                      s.id === st.id
                                        ? patchStageTimingParts(s, { startDelaySec: val })
                                        : s,
                                    ),
                                  }));
                                }}
                              />
                            ) : (
                              <span
                                style={{
                                  color: 'var(--ink-muted)',
                                  display: 'block',
                                  textAlign: 'right',
                                }}
                              >
                                --
                              </span>
                            )}
                          </td>
                          <td>
                            {isPed ? (
                              <input
                                type="number"
                                min={0}
                                className="input input-sm input-num"
                                style={{ padding: '4px 6px' }}
                                aria-label={`${st.label} Ped SG`}
                                value={st.pedSgSec}
                                onChange={(e) =>
                                  updateStage(st.id, {
                                    pedSgSec: Math.max(0, parseFloat(e.target.value) || 0),
                                  })
                                }
                              />
                            ) : (
                              <span
                                style={{
                                  color: 'var(--ink-muted)',
                                  display: 'block',
                                  textAlign: 'right',
                                }}
                              >
                                --
                              </span>
                            )}
                          </td>
                          <td>
                            {isPed ? (
                              <input
                                type="number"
                                min={0}
                                className="input input-sm input-num"
                                style={{ padding: '4px 6px' }}
                                aria-label={`${st.label} Ped FG`}
                                value={st.pedFgSec}
                                onChange={(e) =>
                                  updateStage(st.id, {
                                    pedFgSec: Math.max(0, parseFloat(e.target.value) || 0),
                                  })
                                }
                              />
                            ) : (
                              <span
                                style={{
                                  color: 'var(--ink-muted)',
                                  display: 'block',
                                  textAlign: 'right',
                                }}
                              >
                                --
                              </span>
                            )}
                          </td>
                          <td>
                            {isPed ? (
                              <input
                                type="number"
                                min={0}
                                className="input input-sm input-num"
                                style={{ padding: '4px 6px' }}
                                aria-label={`${st.label} Ped AR`}
                                value={parts.endDelaySec}
                                onChange={(e) => {
                                  const val = Math.max(0, parseFloat(e.target.value) || 0);
                                  onUpdateScenario((prev) => ({
                                    ...prev,
                                    stages: prev.stages.map((s) =>
                                      s.id === st.id
                                        ? patchStageTimingParts(s, { endDelaySec: val })
                                        : s,
                                    ),
                                  }));
                                }}
                              />
                            ) : (
                              <span
                                style={{
                                  color: 'var(--ink-muted)',
                                  display: 'block',
                                  textAlign: 'right',
                                }}
                              >
                                --
                              </span>
                            )}
                          </td>
                        </>
                      )}
                      <td className="num" style={{ fontWeight: 700 }}>
                        {sr?.intergreenTotalSec ?? 0}s
                      </td>
                      <td className="center">
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            style={{ padding: '3px 4px' }}
                            disabled={idx === 0}
                            onClick={() => moveStage(idx, -1)}
                            title={lang === 'zh' ? '上移燈期' : 'Move stage up'}
                            aria-label={`Move stage ${st.id} up`}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            style={{ padding: '3px 4px' }}
                            disabled={idx === scenario.stages.length - 1}
                            onClick={() => moveStage(idx, 1)}
                            title={lang === 'zh' ? '下移燈期' : 'Move stage down'}
                            aria-label={`Move stage ${st.id} down`}
                          >
                            <ArrowDown size={13} />
                          </button>
                          {scenario.stages.length > 1 && (
                            <button
                              type="button"
                              className="btn btn-sm btn-danger-ghost"
                              style={{ padding: '3px 4px' }}
                              onClick={() => removeStage(st.id)}
                              aria-label="Remove stage"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={7}>
                    {lang === 'zh'
                      ? `非綠燈總時數 Σ(Int/Ped) = ${result.totalIntergreenAndPedSec}s，減去有效車流燈期數 N = ${result.numVehicleStages}`
                      : `Sum(Int/Ped) = ${result.totalIntergreenAndPedSec}s minus N_vehicle = ${result.numVehicleStages}`}
                  </td>
                  <td className="num">L = {result.lostTimeSec}s</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          {/* TPDM Table I & II Intergreen Reference Toggle */}
          <div style={{ marginTop: 10 }}>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setShowRefTables((v) => !v)}
            >
              {showRefTables ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              {lang === 'zh'
                ? '參考 TPDM Diagram 2.3.2.4 Intergreen 建議值對照表 (Table I & II)'
                : 'View TPDM Diagram 2.3.2.4 Intergreen Lookup Tables (Table I & II)'}
            </button>
            {showRefTables && (
              <div
                style={{
                  marginTop: 8,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: 10,
                  padding: 10,
                  background: 'var(--bg-subtle)',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: 12,
                }}
              >
                <div>
                  <strong>Table I: Ahead Traffic (x = AF - BF)</strong>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 5 }}>
                    {INTERGREEN_TABLE_I.map((row) => (
                      <span key={row.dist} className="badge badge-muted">
                        {row.dist}: <strong>{row.sec}s</strong>
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <strong>Table II: Turning Traffic</strong>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 5 }}>
                    {INTERGREEN_TABLE_II.map((row) => (
                      <span key={row.dist} className="badge badge-muted">
                        {row.dist}: <strong>{row.sec}s</strong>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2B-2 Movement Active Stages & LS / ECO */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'zh'
                ? '2B-2. 各流向 (Movement) 運行燈期與 LS / ECO 設定'
                : '2B-2. Movement Active Stages, LS (s) & ECO (s)'}
            </h2>
            <p className="card-subtitle">
              {lang === 'zh'
                ? `香港訊號固定包含 R/A 2s + Amber 3s = ${HK_BASE_INTERGREEN_SEC}s。為每條流向點選運行燈期（可複選跨燈期連續放行），並填寫個別 LS（遲開）與 ECO（早截）；同臂數值不同時 Cycle Diagram 會自動分拆獨立條棒。`
                : `HK fixed R/A 2s + Amber 3s = ${HK_BASE_INTERGREEN_SEC}s is added automatically (I = 5 + LS + ECO). Select 1 or more active stages per movement; differing movements on an arm auto-split on DS2.`}
            </p>
          </div>
          {scenario.arms.length >= 5 && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                const allClosed = scenario.arms.every((a) => collapsedArmIds[a.id]);
                const next: Record<string, boolean> = {};
                scenario.arms.forEach((a) => {
                  next[a.id] = !allClosed;
                });
                setCollapsedArmIds(next);
              }}
            >
              {scenario.arms.every((a) => collapsedArmIds[a.id]) ? (
                <>
                  <ChevronDown size={14} />
                  {lang === 'zh' ? '全部展開' : 'Expand All'}
                </>
              ) : (
                <>
                  <ChevronUp size={14} />
                  {lang === 'zh' ? '全部收合' : 'Collapse All'}
                </>
              )}
            </button>
          )}
        </div>
        <div className="card-body">
          {scenario.arms.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--ink-muted)', padding: '8px 0' }}>
              {lang === 'zh'
                ? '尚未建立路口路臂及流向，請先於「1B. 路臂與轉向流量」新增來車流向。'
                : 'No arms or movements defined yet. Add approach arms in Step 1B first.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {scenario.arms.map((arm) => {
                const vehicleStages = scenario.stages.filter((s) => s.type === 'vehicle');
                const resolvedList = arm.movements.map((mv, idx) =>
                  resolveMovementPhasing(arm, mv, idx, scenario),
                );
                const firstResolved = resolvedList[0] ?? null;
                const isUniform =
                  resolvedList.length > 0 &&
                  resolvedList.every(
                    (r) =>
                      r.stageIds.join('+') === firstResolved.stageIds.join('+') &&
                      r.signalType === firstResolved.signalType &&
                      r.filterStageIds.join('+') === firstResolved.filterStageIds.join('+') &&
                      r.lsSec === firstResolved.lsSec &&
                      r.ecoSec === firstResolved.ecoSec,
                  );
                const canCollapse = scenario.arms.length >= 5;
                const isCollapsed = canCollapse && Boolean(collapsedArmIds[arm.id]);
                const uniformDelayTag = firstResolved
                  ? [
                      firstResolved.lsSec > 0 ? `LS ${firstResolved.lsSec}` : '',
                      firstResolved.ecoSec > 0 ? `ECO ${firstResolved.ecoSec}` : '',
                    ]
                      .filter(Boolean)
                      .join('/')
                  : '';

                return (
                  <div
                    key={arm.id}
                    style={{
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-sm)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '8px 12px',
                        background: 'var(--bg-subtle)',
                        borderBottom: isCollapsed ? 'none' : '1px solid var(--border-subtle)',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {canCollapse && (
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            style={{ padding: '2px 4px' }}
                            aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${arm.name}`}
                            onClick={() =>
                              setCollapsedArmIds((prev) => ({
                                ...prev,
                                [arm.id]: !prev[arm.id],
                              }))
                            }
                          >
                            {isCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                          </button>
                        )}
                        <span className="badge badge-info">{arm.shortCode}</span>
                        <strong style={{ fontSize: 13 }}>{arm.name}</strong>
                        <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                          ({arm.movements.length}{' '}
                          {lang === 'zh' ? '個流向' : 'movements'})
                        </span>
                        {firstResolved && (
                          <span
                            className={`badge tabular-nums ${isUniform ? 'badge-muted' : 'badge-amber'}`}
                            style={{ fontSize: 11 }}
                          >
                            {isUniform
                              ? `Stage ${firstResolved.stageIds.join('+')} · I=${firstResolved.intergreenSec}s${
                                  uniformDelayTag ? ` (${uniformDelayTag})` : ''
                                }`
                              : lang === 'zh'
                                ? '分拆 (Split)'
                                : 'Split Phasing'}
                          </span>
                        )}
                      </div>
                      {arm.movements.length > 1 && firstResolved && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            onUpdateScenario((prev) => {
                              let next = prev;
                              arm.movements.forEach((_, idx) => {
                                if (idx === 0) return;
                                next = updateMovementPhasingInScenario(next, arm.id, idx, {
                                  stageIds: firstResolved.stageIds,
                                  signalType: firstResolved.signalType,
                                  filterStageIds: firstResolved.filterStageIds,
                                  lsSec: firstResolved.lsSec,
                                  ecoSec: firstResolved.ecoSec,
                                });
                              });
                              return applyLiveAutoBalance(next, [arm.id]);
                            });
                          }}
                        >
                          {lang === 'zh'
                            ? `同步「${firstResolved.movementId}」至整臂`
                            : `Sync "${firstResolved.movementId}" to arm`}
                        </button>
                      )}
                    </div>

                    {!isCollapsed &&
                      (arm.movements.length === 0 ? (
                        <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--ink-muted)' }}>
                          {lang === 'zh' ? '此路臂未有流向' : 'No movements in this arm'}
                        </div>
                      ) : (
                      <div style={{ overflowX: 'auto' }}>
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th style={{ width: 82 }}>{lang === 'zh' ? '流向 / 轉向' : 'Movement'}</th>
                              <th style={{ width: 58 }}>SG#</th>
                              <th className="num" style={{ width: 64 }}>{lang === 'zh' ? '流量 (pcu/h)' : 'Flow'}</th>
                              <th>{lang === 'zh' ? '運行燈期 Active Stages（可多選）' : 'Active Stages (multi-select)'}</th>
                              <th style={{ minWidth: 184 }}>{lang === 'zh' ? '燈號類型' : 'Signal Head'}</th>
                              <th className="num" style={{ width: 62 }}>LS (s)</th>
                              <th className="num" style={{ width: 62 }}>ECO (s)</th>
                              <th className="num" style={{ width: 108 }}>
                                {lang === 'zh' ? '總綠燈間隔 I' : 'Total I (RC)'}
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {arm.movements.map((mv, mvIdx) => {
                              const resolved = resolveMovementPhasing(arm, mv, mvIdx, scenario);
                              const turnLabel =
                                lang === 'zh'
                                  ? mv.turn === 'L'
                                    ? '左'
                                    : mv.turn === 'S'
                                      ? '直'
                                      : '右'
                                  : mv.turn;
                              const runsCount = resolved.stageIds.length;
                              return (
                                <tr key={`${mv.id}-${mvIdx}`}>
                                  <td>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                      <strong className="mono">{mv.id}</strong>
                                      <span className="badge badge-muted">{turnLabel}</span>
                                    </div>
                                  </td>
                                  <td>
                                    <input
                                      type="text"
                                      className="input input-sm"
                                      style={{
                                        width: 48,
                                        padding: '3px 5px',
                                        textAlign: 'center',
                                        fontWeight: 600,
                                      }}
                                      aria-label={`Movement ${mv.id} SG code`}
                                      value={mv.sgCode ?? arm.shortCode}
                                      onChange={(e) =>
                                        onUpdateScenario((prev) =>
                                          updateMovementPhasingInScenario(prev, arm.id, mvIdx, {
                                            sgCode: e.target.value,
                                          }),
                                        )
                                      }
                                    />
                                  </td>
                                  <td className="num tabular-nums">{mv.flowPcu}</td>
                                  <td>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                                      {vehicleStages.length === 0 ? (
                                        <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                                          {lang === 'zh' ? '請先於 2B-1 新增行車燈期' : 'Add a vehicle stage above'}
                                        </span>
                                      ) : (
                                        vehicleStages.map((st) => {
                                          const active = resolved.stageIds.includes(st.id);
                                          return (
                                            <button
                                              key={st.id}
                                              type="button"
                                              aria-pressed={active}
                                              aria-label={`Movement ${mv.id} Stage ${st.id}`}
                                              className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
                                              style={{
                                                minWidth: 36,
                                                padding: '2px 8px',
                                                fontSize: 12,
                                                fontWeight: active ? 700 : 500,
                                              }}
                                              onClick={() => {
                                                const nextSet = active
                                                  ? resolved.stageIds.filter((id) => id !== st.id)
                                                  : [...resolved.stageIds, st.id];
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
                                              {st.id}
                                            </button>
                                          );
                                        })
                                      )}
                                      {runsCount > 1 && (
                                        <span
                                          className="badge badge-info"
                                          style={{ fontSize: 11 }}
                                        >
                                          {resolved.stageIds.join('+')}
                                        </span>
                                      )}
                                    </div>
                                    {resolved.signalType === 'filter-early' && (
                                      <div
                                        style={{
                                          marginTop: 5,
                                          display: 'flex',
                                          flexWrap: 'wrap',
                                          alignItems: 'center',
                                          gap: 5,
                                          fontSize: 11,
                                          color: 'var(--ink-secondary)',
                                        }}
                                      >
                                        {resolved.stageIds.length >= 2 ? (
                                          <>
                                            <span style={{ fontWeight: 600 }}>
                                              {lang === 'zh' ? '箭咀早開期:' : 'Filter stage(s):'}
                                            </span>
                                            {resolved.stageIds.map((fid) => {
                                              const isFilter = resolved.filterStageIds.includes(fid);
                                              return (
                                                <button
                                                  key={`flt-${fid}`}
                                                  type="button"
                                                  aria-pressed={isFilter}
                                                  aria-label={`Movement ${mv.id} Filter Stage ${fid}`}
                                                  className={`turn-chip ${isFilter ? 'active' : ''}`}
                                                  style={{ padding: '1px 7px', fontSize: 11 }}
                                                  onClick={() => {
                                                    const nextFilter = isFilter
                                                      ? resolved.filterStageIds.filter((x) => x !== fid)
                                                      : [...resolved.filterStageIds, fid];
                                                    if (nextFilter.length === 0) return;
                                                    onUpdateScenario((prev) =>
                                                      updateMovementPhasingInScenario(
                                                        prev,
                                                        arm.id,
                                                        mvIdx,
                                                        { filterStageIds: nextFilter },
                                                      ),
                                                    );
                                                  }}
                                                >
                                                  {fid}
                                                </button>
                                              );
                                            })}
                                          </>
                                        ) : (
                                          <span style={{ color: 'var(--ink-muted)' }}>
                                            {lang === 'zh'
                                              ? '提示：請同時勾選早開期與主綠燈期（如 B+C）以準確計算 R.C.'
                                              : 'Tip: select both filter & Full Green stages (e.g. B+C) for accurate R.C.'}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    {resolved.signalType === 'indicative-eco' && (
                                      <div
                                        style={{
                                          marginTop: 5,
                                          fontSize: 11,
                                          color: 'var(--ink-muted)',
                                        }}
                                      >
                                        {lang === 'zh'
                                          ? '保底箭咀（對頭早截清場，不計入關鍵 y）'
                                          : 'Non-critical (opposing ECO / pocket clearance)'}
                                      </div>
                                    )}
                                  </td>
                                  <td>
                                    <select
                                      className="select input-sm"
                                      style={{ minWidth: 176, padding: '4px 22px 4px 6px', fontSize: 11.5 }}
                                      aria-label={`Movement ${mv.id} signal type`}
                                      value={resolved.signalType}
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
                                      <option value="standard">
                                        {lang === 'zh' ? '標準三色燈' : 'Standard (Full)'}
                                      </option>
                                      <option value="filter-early">
                                        {lang === 'zh'
                                          ? '濾行箭咀（銜接全綠）'
                                          : 'Filter (→ Full Green)'}
                                      </option>
                                      <option value="indicative-eco">
                                        {lang === 'zh'
                                          ? '指示箭咀（隨主燈轉黃）'
                                          : 'Indicative (→ Amber)'}
                                      </option>
                                    </select>
                                  </td>
                                  <td>
                                    <NumericInput
                                      integer
                                      min={0}
                                      max={30}
                                      fallback={0}
                                      className="input input-sm input-num"
                                      style={{ padding: '4px 6px' }}
                                      aria-label={`Movement ${mv.id} LS`}
                                      value={resolved.lsSec}
                                      onValueChange={(val) =>
                                        onUpdateScenario((prev) =>
                                          updateMovementPhasingInScenario(prev, arm.id, mvIdx, {
                                            lsSec: val,
                                          }),
                                        )
                                      }
                                    />
                                  </td>
                                  <td>
                                    <NumericInput
                                      integer
                                      min={0}
                                      max={30}
                                      fallback={0}
                                      className="input input-sm input-num"
                                      style={{ padding: '4px 6px' }}
                                      aria-label={`Movement ${mv.id} ECO`}
                                      value={resolved.ecoSec}
                                      onValueChange={(val) =>
                                        onUpdateScenario((prev) =>
                                          updateMovementPhasingInScenario(prev, arm.id, mvIdx, {
                                            ecoSec: val,
                                          }),
                                        )
                                      }
                                    />
                                  </td>
                                  <td className="num tabular-nums">
                                    <strong>{resolved.intergreenSec}s</strong>{' '}
                                    <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                                      ({resolved.baseIntergreenSec}+{resolved.lsSec}+{resolved.ecoSec})
                                    </span>
                                    {resolved.baseIntergreenSec === 3 && (
                                      <span
                                        className="badge badge-info"
                                        style={{ marginLeft: 4, fontSize: 9.5, padding: '0 4px' }}
                                      >
                                        {lang === 'zh' ? '扣R/A' : 'No R/A'}
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 2B-3 Detailed Pedestrian Signal Groups (TPDM DS-2 Style) */}
      <section className="card" data-testid="card-ped-sg-2b3">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'zh'
                ? '2B-3. 各行人過路燈組 (Pedestrian Signal Groups) 詳細設定'
                : '2B-3. Detailed Pedestrian Signal Groups'}
            </h2>
            <p className="card-subtitle">
              {lang === 'zh'
                ? '按 DS2 時序圖格式，為每條行人過路處設定獨立燈組 (SG)、跨燈期運行（如 A+B / B+C）及個別 Delay / Min SG / FG / AR。啟用後，全行人燈期（如 Stage B）時長將自動由單燈期行人燈組的最大需時決定。'
                : 'Configure individual pedestrian Signal Groups (SG), multi-stage runs (e.g. A+B, B+C), and individual Delay / Min SG / FG / AR timings. When enabled, dedicated ped stage duration is governed by the longest single-stage SG.'}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {Boolean(scenario.advancedOptions?.enableDetailedPedPhases) && (
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={addCrossing}
              >
                <Plus size={14} />{' '}
                {lang === 'zh' ? '新增行人燈組' : 'Add Ped SG'}
              </button>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={Boolean(scenario.advancedOptions?.enableDetailedPedPhases)}
                  aria-label={
                    lang === 'zh'
                      ? '啟用各行人燈組詳細設定 (2B-3)'
                      : 'Enable detailed pedestrian signal groups (2B-3)'
                  }
                  onChange={(e) => {
                    const checked = e.target.checked;
                    onUpdateScenario((prev) => ({
                      ...prev,
                      advancedOptions: {
                        ...prev.advancedOptions,
                        enableDetailedPedPhases: checked,
                      },
                    }));
                  }}
                />
                <span className="switch-slider" />
              </label>
              <span style={{ fontWeight: 600, fontSize: 12.5, whiteSpace: 'nowrap' }}>
                {scenario.advancedOptions?.enableDetailedPedPhases
                  ? lang === 'zh'
                    ? '已啟用詳細設定'
                    : 'Detailed ON'
                  : lang === 'zh'
                    ? '簡化模式'
                    : 'Simple Mode'}
              </span>
            </div>
          </div>
        </div>
        {!scenario.advancedOptions?.enableDetailedPedPhases ? (
          <div className="card-body" style={{ paddingTop: 10, paddingBottom: 12 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                fontSize: 12.5,
                color: 'var(--ink-secondary)',
              }}
            >
              <span>
                {scenario.pedestrianCrossings.length > 0
                  ? lang === 'zh'
                    ? `目前使用簡化模式（由 2B-1 總合全行人燈期控制；目前已有 ${scenario.pedestrianCrossings.length} 組行人燈組，開啟右側開關即可分別設定並於時序圖 (DS2) 顯示各組獨立行人條棒）。`
                    : `Currently in Simple Mode (using 2B-1 ped stage totals). ${scenario.pedestrianCrossings.length} pedestrian signal group(s) configured — switch ON to assign multi-stage runs and show individual SG bars on the DS2 diagram.`
                  : lang === 'zh'
                    ? '目前使用簡化模式（由 2B-1 總合全行人燈期控制）。如需為各行人過路處分別設定獨立燈組與跨燈期時段，請開啟右側開關。'
                    : 'Currently in Simple Mode (using 2B-1 ped stage totals). Switch ON to configure individual pedestrian signal groups and multi-stage runs on the DS2 diagram.'}
              </span>
            </div>
          </div>
        ) : (
          <div className="card-body">
            {scenario.pedestrianCrossings.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--ink-muted)', padding: '8px 0' }}>
                {lang === 'zh'
                  ? '尚未建立行人燈組，請點擊右上角「+ 新增行人燈組」。'
                  : 'No pedestrian signal groups defined yet — click "+ Add Ped SG" above.'}
              </div>
            ) : (
              <div className="data-table-wrap">
                <table className="data-table" style={{ minWidth: 760 }}>
                  <thead>
                    <tr>
                      <th style={{ width: 48 }}>SG</th>
                      <th style={{ minWidth: 162 }}>{lang === 'zh' ? '過路處名稱' : 'Crossing Name'}</th>
                      <th style={{ minWidth: 138 }}>
                        {lang === 'zh' ? '運行燈期 (可複選)' : 'Active Stages'}
                      </th>
                      <th className="num" style={{ width: 62 }}>Delay</th>
                      <th className="num" style={{ width: 64 }}>Min SG</th>
                      <th className="num" style={{ width: 62 }}>FG</th>
                      <th className="num" style={{ width: 60 }}>AR</th>
                      <th style={{ width: 118 }}>
                        {lang === 'zh' ? '實際 SG / 需時' : 'Actual SG / Req'}
                      </th>
                      <th style={{ width: 32 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {scenario.pedestrianCrossings.map((ped, idx) => {
                      const resolved = resolvePedCrossingPhasing(ped, scenario.stages);
                      const pr = result.pedestrianResults[idx];
                      const windowOk = pr?.windowAdequate ?? true;
                      const actualSg = pr?.actualSgSec ?? resolved.minSgSec;
                      const availWin = pr?.availableWindowSec ?? resolved.minRequiredWindowSec;
                      const primarySt =
                        resolved.stageIds.length === 1
                          ? result.stageResults.find((s) => s.stageId === resolved.stageIds[0])
                          : undefined;
                      const isControllingStage =
                        primarySt?.type === 'pedestrian' &&
                        primarySt.controlledByPedSg?.includes(`SG ${resolved.sgCode}`);

                      return (
                        <tr key={ped.id}>
                          <td>
                            <input
                              className="input input-sm"
                              style={{ textAlign: 'center', fontWeight: 700, padding: '4px 5px' }}
                              aria-label={`Ped SG code ${ped.id}`}
                              value={ped.sgCode ?? resolved.sgCode}
                              onChange={(e) =>
                                updateCrossing(ped.id, { sgCode: e.target.value })
                              }
                            />
                          </td>
                          <td>
                            <input
                              className="input input-sm"
                              style={{ minWidth: 160 }}
                              aria-label={`Ped SG name ${ped.id}`}
                              value={ped.name}
                              onChange={(e) =>
                                updateCrossing(ped.id, { name: e.target.value })
                              }
                            />
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                              {scenario.stages.map((st) => {
                                const active = resolved.stageIds.includes(st.id);
                                return (
                                  <button
                                    key={st.id}
                                    type="button"
                                    className="badge"
                                    aria-pressed={active}
                                    style={{
                                      cursor: 'pointer',
                                      padding: '2px 7px',
                                      fontSize: 11.5,
                                      fontWeight: active ? 700 : 500,
                                      border: active
                                        ? `1px solid ${st.type === 'pedestrian' ? '#15803d' : '#1d4ed8'}`
                                        : '1px solid var(--border-subtle)',
                                      background: active
                                        ? st.type === 'pedestrian'
                                          ? '#16a34a'
                                          : '#2563eb'
                                        : 'var(--bg-surface)',
                                      color: active ? '#ffffff' : 'var(--ink-secondary)',
                                    }}
                                    onClick={() => {
                                      const exists = resolved.stageIds.includes(st.id);
                                      if (exists && resolved.stageIds.length <= 1) return;
                                      const rawNext = exists
                                        ? resolved.stageIds.filter((id) => id !== st.id)
                                        : [...resolved.stageIds, st.id];
                                      const nextSorted = sortStageIds(rawNext, scenario.stages, true);
                                      if (nextSorted.length === 0) return;
                                      updateCrossing(ped.id, {
                                        stageId: nextSorted[0],
                                        stageIds: nextSorted,
                                      });
                                    }}
                                  >
                                    {st.id}
                                  </button>
                                );
                              })}
                              <span
                                className="badge badge-muted"
                                style={{ fontSize: 10.5, padding: '1px 5px', marginLeft: 2 }}
                              >
                                {resolved.stageLabel}
                              </span>
                            </div>
                          </td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              className="input input-sm input-num"
                              style={{ padding: '4px 5px' }}
                              aria-label={`SG ${resolved.sgCode} Delay`}
                              value={resolved.startDelaySec}
                              onChange={(e) =>
                                updateCrossing(ped.id, {
                                  startDelaySec: Math.max(0, Math.round(parseFloat(e.target.value) || 0)),
                                })
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min={1}
                              step={1}
                              className="input input-sm input-num"
                              style={{ padding: '4px 5px' }}
                              aria-label={`SG ${resolved.sgCode} Min SG`}
                              value={resolved.minSgSec}
                              onChange={(e) =>
                                updateCrossing(ped.id, {
                                  providedSgSec: Math.max(0, Math.round(parseFloat(e.target.value) || 0)),
                                })
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              className="input input-sm input-num"
                              style={{ padding: '4px 5px' }}
                              aria-label={`SG ${resolved.sgCode} FG`}
                              value={resolved.fgSec}
                              onChange={(e) =>
                                updateCrossing(ped.id, {
                                  providedFgSec: Math.max(0, Math.round(parseFloat(e.target.value) || 0)),
                                })
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              className="input input-sm input-num"
                              style={{ padding: '4px 5px' }}
                              aria-label={`SG ${resolved.sgCode} AR`}
                              value={resolved.endDelaySec}
                              onChange={(e) =>
                                updateCrossing(ped.id, {
                                  endDelaySec: Math.max(0, Math.round(parseFloat(e.target.value) || 0)),
                                })
                              }
                            />
                          </td>
                          <td className="tabular-nums">
                            <div style={{ fontSize: 12, lineHeight: 1.35 }}>
                              <strong
                                style={{
                                  color: windowOk ? '#15803d' : '#dc2626',
                                }}
                              >
                                {actualSg}s
                              </strong>{' '}
                              <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                                ({lang === 'zh' ? '需' : 'req'} {resolved.minRequiredWindowSec}s /{' '}
                                {lang === 'zh' ? '供' : 'win'} {availWin}s)
                              </span>
                            </div>
                            {isControllingStage && (
                              <span
                                className="badge badge-navy"
                                style={{ fontSize: 10, padding: '0px 5px', marginTop: 2 }}
                              >
                                {lang === 'zh'
                                  ? `主控 Stage ${resolved.stageIds[0]}`
                                  : `Controls ${resolved.stageIds[0]}`}
                              </span>
                            )}
                          </td>
                          <td className="center">
                            <button
                              type="button"
                              className="btn btn-sm btn-danger-ghost"
                              aria-label={`Remove ped SG ${resolved.sgCode}`}
                              onClick={() => removeCrossing(ped.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Optional TPDM Vol. 4 Advanced Toggles */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              <Sliders size={16} />
              {t.tpdmAdvancedTitle}
            </h2>
          </div>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* 1. Uphill Gradient */}
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                {lang === 'zh' ? '啟用上坡坡度修正 (Cl. 2.4.2.2)' : 'Enable Uphill Gradient Adjustment (Cl. 2.4.2.2)'}
                <Tooltip tipKey="gradient" lang={lang} />
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {lang === 'zh'
                  ? '每 1% 上坡每線扣減 42 pcu/h 飽和流量（開啟後可於 Step 3 填寫每條線坡度 %）'
                  : 'Deducts 42 pcu/h per lane per 1% uphill slope (downhill = 0)'}
              </div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={opts.enableGradient}
                onChange={(e) =>
                  onUpdateScenario((prev) =>
                    applyLiveAutoBalance({
                      ...prev,
                      advancedOptions: { ...prev.advancedOptions, enableGradient: e.target.checked },
                    }),
                  )
                }
              />
              <span className="switch-slider" />
            </label>
          </div>

          {/* 2. Pedestrian Crossing Check */}
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                {lang === 'zh' ? '啟用行人過路時間及容量檢核 (Cl. 3.2.5)' : 'Enable Pedestrian SG/FG & Capacity Check (Cl. 3.2.5)'}
                <Tooltip tipKey="critPed" lang={lang} />
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {lang === 'zh'
                  ? '按步行速度 1.2 m/s 或 0.9 m/s（長者/高人流）自動驗算最小 SG / FG 秒數與行人容量'
                  : 'Checks min SG / FG at 1.2 or 0.9 m/s walking speed and crossing capacity PC = 1900 × GTP × W'}
              </div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={opts.enablePedestrianCheck}
                onChange={(e) =>
                  onUpdateScenario((prev) => ({
                    ...prev,
                    advancedOptions: {
                      ...prev.advancedOptions,
                      enablePedestrianCheck: e.target.checked,
                    },
                  }))
                }
              />
              <span className="switch-slider" />
            </label>
          </div>

          {/* Pedestrian Crossings sub-table when enabled */}
          {opts.enablePedestrianCheck && (
            <div style={{ padding: 12, background: '#f8fbfd', border: '1px solid var(--sig-ped-border)', borderRadius: 'var(--radius-sm)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ color: 'var(--sig-ped)', fontSize: 13 }}>
                  {lang === 'zh' ? '行人過路處檢核明細' : 'Pedestrian Crossings'}
                </strong>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {!opts.enableDetailedPedPhases && (
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() =>
                        onUpdateScenario((prev) => ({
                          ...prev,
                          advancedOptions: {
                            ...prev.advancedOptions,
                            enableDetailedPedPhases: true,
                          },
                        }))
                      }
                    >
                      {lang === 'zh'
                        ? '開啟 2B-3 詳細分燈期設定'
                        : 'Enable 2B-3 Detailed SGs'}
                    </button>
                  )}
                  <button type="button" className="btn btn-sm" onClick={addCrossing}>
                    <Plus size={13} />
                    {lang === 'zh' ? '新增過路處' : 'Add Crossing'}
                  </button>
                </div>
              </div>
              <div className="table-wrap">
                <table className="data-table" style={{ fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th style={{ minWidth: 150, padding: '6px 6px' }}>{lang === 'zh' ? '過路處 / 燈期' : 'Crossing / Stage'}</th>
                      <th className="num" style={{ width: 58, padding: '6px 5px' }}>{lang === 'zh' ? '馬路闊(m)' : 'Width'}</th>
                      <th style={{ width: 76, padding: '6px 5px' }}>{lang === 'zh' ? '安全島(m)' : 'Refuge'}</th>
                      <th style={{ width: 62, padding: '6px 5px' }}>{lang === 'zh' ? '步速' : 'Speed'}</th>
                      <th className="num" style={{ width: 86, padding: '6px 5px' }}>{lang === 'zh' ? '要求 / 提供' : 'Req / Prov'}</th>
                      <th className="num" style={{ width: 54, padding: '6px 5px' }}>{lang === 'zh' ? '橫向闊' : 'Lat W'}</th>
                      <th className="num" style={{ width: 60, padding: '6px 5px' }}>{lang === 'zh' ? '人流 ped/h' : 'Flow'}</th>
                      <th className="num" style={{ width: 56, padding: '6px 5px' }}>{lang === 'zh' ? '容量 ped/h' : 'Cap'}</th>
                      <th style={{ width: 28, padding: '6px 4px' }} />
                    </tr>
                  </thead>
                  <tbody>
                    {scenario.pedestrianCrossings.map((ped, idx) => {
                      const pr = result.pedestrianResults[idx];
                      const sgCode = pr?.sgCode ?? ped.sgCode;
                      return (
                        <tr key={ped.id}>
                          <td style={{ padding: '6px 6px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <input
                                className="input input-sm"
                                style={{ width: '100%', minWidth: 146, padding: '3px 6px' }}
                                value={ped.name}
                                onChange={(e) => updateCrossing(ped.id, { name: e.target.value })}
                              />
                              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                                {opts.enableDetailedPedPhases && sgCode && (
                                  <span
                                    className="badge badge-navy"
                                    style={{ fontSize: 10.5, padding: '0 5px', flexShrink: 0 }}
                                  >
                                    SG {sgCode}
                                  </span>
                                )}
                                <span style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                                  Stage:
                                </span>
                                {opts.enableDetailedPedPhases ? (
                                  <span
                                    className="badge badge-muted"
                                    style={{ fontSize: 10.5, padding: '0 6px', whiteSpace: 'nowrap' }}
                                    title={
                                      lang === 'zh'
                                        ? '由上方 2B-3 詳細行人燈組設定控制'
                                        : 'Controlled by 2B-3 Detailed SGs'
                                    }
                                  >
                                    {pr?.stageLabel ?? ped.stageId}
                                  </span>
                                ) : (
                                  <select
                                    className="select input-sm"
                                    style={{ padding: '1px 22px 1px 6px', fontSize: 11.5, width: 'auto', minWidth: 54 }}
                                    value={ped.stageId}
                                    onChange={(e) => updateCrossing(ped.id, { stageId: e.target.value })}
                                  >
                                    {scenario.stages.map((s) => (
                                      <option key={s.id} value={s.id}>
                                        {s.id}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '6px 5px' }}>
                            <NumericInput
                              min={1}
                              fallback={8}
                              className="input input-sm input-num"
                              style={{ width: 56, padding: '3px 4px' }}
                              aria-label={`${ped.name} crossing width`}
                              value={ped.crossingWidthM}
                              onValueChange={(v) =>
                                updateCrossing(ped.id, {
                                  crossingWidthM: v,
                                })
                              }
                            />
                          </td>
                          <td style={{ padding: '6px 5px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <input
                                type="checkbox"
                                aria-label={`${ped.name} has refuge`}
                                checked={ped.hasRefuge}
                                onChange={(e) =>
                                  updateCrossing(ped.id, { hasRefuge: e.target.checked })
                                }
                              />
                              <NumericInput
                                min={0}
                                fallback={0}
                                disabled={!ped.hasRefuge}
                                aria-label={`${ped.name} refuge width`}
                                className="input input-sm input-num"
                                style={{ width: 48, padding: '3px 4px' }}
                                value={ped.refugeWidthM}
                                onValueChange={(v) =>
                                  updateCrossing(ped.id, {
                                    refugeWidthM: v,
                                  })
                                }
                              />
                            </div>
                          </td>
                          <td style={{ padding: '6px 5px' }}>
                            <select
                              className="select input-sm"
                              style={{ width: 58, padding: '3px 18px 3px 5px' }}
                              value={ped.walkingSpeedMs}
                              onChange={(e) =>
                                updateCrossing(ped.id, {
                                  walkingSpeedMs: parseFloat(e.target.value) as 1.2 | 0.9,
                                })
                              }
                            >
                              <option value={1.2}>1.2</option>
                              <option value={0.9}>0.9</option>
                            </select>
                          </td>
                          <td className="num tabular-nums" style={{ whiteSpace: 'nowrap', padding: '6px 5px' }}>
                            <div>
                              <span className={`badge ${pr?.timingAdequate ? 'badge-green' : 'badge-red'}`}>
                                {pr?.reqSgSec}/{pr?.reqFgSec}s
                              </span>
                            </div>
                            <div style={{ fontSize: 11, marginTop: 2, color: 'var(--ink-secondary)' }}>
                              {pr?.actualSgSec !== undefined && pr?.providedFgSec !== undefined ? (
                                <>
                                  <strong>{pr.providedTotalSec}s</strong>{' '}
                                  <span style={{ color: 'var(--ink-muted)' }}>
                                    ({pr.actualSgSec}+{pr.providedFgSec})
                                  </span>
                                </>
                              ) : (
                                <strong>{pr?.providedTotalSec}s</strong>
                              )}
                            </div>
                          </td>
                          <td style={{ padding: '6px 5px' }}>
                            <NumericInput
                              min={0.5}
                              max={15}
                              fallback={2.5}
                              className="input input-sm input-num"
                              style={{ width: 52, padding: '3px 4px' }}
                              aria-label={`${ped.name} lateral width`}
                              value={ped.lateralWidthM}
                              onValueChange={(v) =>
                                updateCrossing(ped.id, {
                                  lateralWidthM: v,
                                })
                              }
                            />
                          </td>
                          <td style={{ padding: '6px 5px' }}>
                            <input
                              type="number"
                              min={0}
                              step={50}
                              placeholder={lang === 'zh' ? '選填' : 'Opt'}
                              className="input input-sm input-num"
                              style={{ width: 56, padding: '3px 4px' }}
                              aria-label={`${ped.name} ped flow`}
                              value={ped.pedFlowPph ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                const parsed = parseFloat(raw);
                                updateCrossing(ped.id, {
                                  pedFlowPph: raw !== '' && parsed > 0 ? parsed : undefined,
                                });
                              }}
                            />
                          </td>
                          <td className="num tabular-nums" style={{ padding: '6px 5px' }}>
                            <span
                              style={{
                                fontWeight: pr?.capacityAdequate === false ? 700 : 600,
                                color: pr?.capacityAdequate === false ? '#dc2626' : 'inherit',
                              }}
                            >
                              {Math.round(pr?.crossingCapacityPph ?? 0)}
                            </span>
                          </td>
                          <td className="center" style={{ padding: '6px 4px' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger-ghost"
                              aria-label={`Remove ${ped.name}`}
                              onClick={() => removeCrossing(ped.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 2B-Opt: Min Green (G_min) & Parallel Pedestrian Floor Protection */}
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600 }}>
                {lang === 'zh'
                  ? '最短綠燈 (G_min) 與平行行人最低時窗保護 (TPDM Cl. 2.3.2.7 / 2.4.7.2)'
                  : 'Minimum Stage Green (G_min) & Parallel Pedestrian Floor (TPDM Cl. 2.3.2.7 / 2.4.7.2)'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {lang === 'zh'
                  ? '依香港 TPDM 標準預設最短行車實際綠燈 G_min = 5s（早截／遲開可低至 3s），並防止平行行人燈組低於最低過路時間'
                  : 'Enforces HK TPDM standard G_min = 5s (3s for LS/ECO) and locks vehicle stages below parallel pedestrian min window'}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {opts.enforceMinStageGreens !== false && (
                <>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>G_min (s)</span>
                  <NumericInput
                    integer
                    min={0}
                    max={30}
                    fallback={5}
                    aria-label="Minimum vehicle actual green G_min (sec)"
                    className="input input-sm input-num"
                    style={{ width: 62 }}
                    value={opts.minVehicleActualGreenSec ?? 5}
                    onValueChange={(v) =>
                      onUpdateScenario((prev) => ({
                        ...prev,
                        advancedOptions: {
                          ...prev.advancedOptions,
                          minVehicleActualGreenSec: v,
                        },
                      }))
                    }
                  />
                </>
              )}
              <label className="switch">
                <input
                  type="checkbox"
                  aria-label="Toggle minimum green and parallel pedestrian floor"
                  checked={opts.enforceMinStageGreens !== false}
                  onChange={(e) =>
                    onUpdateScenario((prev) => ({
                      ...prev,
                      advancedOptions: {
                        ...prev.advancedOptions,
                        enforceMinStageGreens: e.target.checked,
                      },
                    }))
                  }
                />
                <span className="switch-slider" />
              </label>
            </div>
          </div>

          {/* 2B-Opt2: Filter & Indicative Arrow Red/Amber Deduction in R.C. Calculation */}
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600 }}>
                {lang === 'zh'
                  ? '孭仔燈／濾行及指示箭咀於 R.C. 計算扣減 2s 紅黃燈 (Red/Amber)'
                  : 'Deduct 2s Red/Amber for Filter / Indicative Arrows (R.C. calc)'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {lang === 'zh'
                  ? '預設關閉（保守）：保留 5s 基準間隔（I = 5 + LS + ECO）以計及無紅黃燈下司機反應時間；開啟後純箭咀車道按 I = 3 + LS + ECO 計算。'
                  : 'Default OFF (Conservative): keeps 5s base intergreen (I = 5 + LS + ECO) to allow for driver reaction without Red/Amber. Turn ON to deduct 2s R/A (I = 3 + LS + ECO) for arrow-only lanes.'}
              </div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                aria-label="Deduct 2s Red/Amber for filter and indicative arrows"
                checked={Boolean(opts.filterArrowDeductRedAmber)}
                onChange={(e) =>
                  onUpdateScenario((prev) =>
                    applyLiveAutoBalance({
                      ...prev,
                      advancedOptions: {
                        ...prev.advancedOptions,
                        filterArrowDeductRedAmber: e.target.checked,
                      },
                    }),
                  )
                }
              />
              <span className="switch-slider" />
            </label>
          </div>

          {/* 3. Custom C_max */}
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600 }}>
                {lang === 'zh' ? '自訂最大基準週期 C_max（預設 120s）' : 'Custom C_max for Yult / R.C.ult (Default 120s)'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {lang === 'zh'
                  ? 'TPDM Cl. 2.4.6.4 建議新設計路口限制最高運作週期為 90s'
                  : 'TPDM Cl. 2.4.6.4 recommends limiting new junctions to 90s max'}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {opts.enableCustomCmax && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      onUpdateScenario((prev) => ({
                        ...prev,
                        advancedOptions: { ...prev.advancedOptions, cMaxSec: 90 },
                      }))
                    }
                  >
                    90s
                  </button>
                  <NumericInput
                    integer
                    min={60}
                    max={180}
                    fallback={120}
                    aria-label="Custom C_max (sec)"
                    className="input input-sm input-num"
                    style={{ width: 68 }}
                    value={opts.cMaxSec}
                    onValueChange={(v) =>
                      onUpdateScenario((prev) => ({
                        ...prev,
                        advancedOptions: {
                          ...prev.advancedOptions,
                          cMaxSec: v,
                        },
                      }))
                    }
                  />
                </>
              )}
              <label className="switch">
                <input
                  type="checkbox"
                  checked={opts.enableCustomCmax}
                  onChange={(e) =>
                    onUpdateScenario((prev) => ({
                      ...prev,
                      advancedOptions: {
                        ...prev.advancedOptions,
                        enableCustomCmax: e.target.checked,
                      },
                    }))
                  }
                />
                <span className="switch-slider" />
              </label>
            </div>
          </div>

          {/* 4. Custom PCU Factor */}
          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 600 }}>
                {lang === 'zh' ? '自訂 PCU 換算係數（預設 1.2）' : 'Custom PCU Factor (Default 1.2)'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {lang === 'zh'
                  ? '用於將 pcu/h 流量換算為 veh/s 計算排隊車輛數與延誤（預設 1.2）'
                  : 'Used to convert pcu/h to veh/s for Webster & Akcelik delay/queue (default 1.2)'}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {opts.enableCustomPcuFactor && (
                <NumericInput
                  min={1.0}
                  max={2.5}
                  fallback={1.2}
                  formatDecimals={2}
                  aria-label="Custom PCU factor"
                  className="input input-sm input-num"
                  style={{ width: 72 }}
                  value={opts.pcuFactor}
                  onValueChange={(v) =>
                    onUpdateScenario((prev) =>
                      applyLiveAutoBalance({
                        ...prev,
                        advancedOptions: {
                          ...prev.advancedOptions,
                          pcuFactor: v,
                        },
                      }),
                    )
                  }
                />
              )}
              <label className="switch">
                <input
                  type="checkbox"
                  checked={opts.enableCustomPcuFactor}
                  onChange={(e) =>
                    onUpdateScenario((prev) =>
                      applyLiveAutoBalance({
                        ...prev,
                        advancedOptions: {
                          ...prev.advancedOptions,
                          enableCustomPcuFactor: e.target.checked,
                        },
                      }),
                    )
                  }
                />
                <span className="switch-slider" />
              </label>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
