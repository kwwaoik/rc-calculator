import { Lock, Plus, Scale, Trash2, Unlock, Zap } from 'lucide-react';
import { useState } from 'react';
import {
  applyLiveAutoBalance,
  autoBalanceAllArms,
  autoBalanceArmLanes,
  getScenarioFlowSyncSummary,
} from '../../engine/laneBalancer';
import { getHkRoadArrowCode } from '../../engine/quickJunctionBuilder';
import { isStraightOnlyLane } from '../../engine/rcCalculator';
import {
  getLaneStageConflict,
  getLaneStageDisplayLabel,
  getLaneStageIds,
} from '../../engine/stageTiming';
import type {
  ApproachArm,
  LaneGroup,
  Language,
  NearsideType,
  ScenarioData,
  ScenarioResult,
  TurningType,
} from '../../types/rc';
import { HkRoadArrowIcon } from '../common/HkRoadArrowIcon';
import { NumericInput } from '../common/NumericInput';
import { Tooltip } from '../common/Tooltip';

interface Step3Props {
  scenario: ScenarioData;
  result: ScenarioResult;
  lang: Language;
  selectedArmId?: string;
  onSelectArm: (armId: string) => void;
  onUpdateScenario: (updater: (prev: ScenarioData) => ScenarioData) => void;
}

export function Step3LaneGroups({
  scenario,
  result,
  lang,
  selectedArmId,
  onSelectArm,
  onUpdateScenario,
}: Step3Props) {
  const vehicleStages = scenario.stages.filter((s) => s.type === 'vehicle');
  const [armWidthDrafts, setArmWidthDrafts] = useState<Record<string, string>>({});
  const autoBalanceOn = scenario.advancedOptions?.autoBalanceFlows ?? true;
  const autoBalanceInt = scenario.advancedOptions?.autoBalanceInteger ?? true;
  const flowSync = getScenarioFlowSyncSummary(scenario, result);

  const updateLane = (laneId: string, patch: Partial<LaneGroup>) => {
    onUpdateScenario((prev) => ({
      ...prev,
      laneGroups: prev.laneGroups.map((lg) => (lg.id === laneId ? { ...lg, ...patch } : lg)),
    }));
  };

  const updateLaneGeometry = (lane: LaneGroup, patch: Partial<LaneGroup>) => {
    onUpdateScenario((prev) => {
      const next: ScenarioData = {
        ...prev,
        laneGroups: prev.laneGroups.map((lg) => (lg.id === lane.id ? { ...lg, ...patch } : lg)),
      };
      return applyLiveAutoBalance(next, [lane.armId]);
    });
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

  const toggleAllowedTurn = (arm: ApproachArm, lane: LaneGroup, turn: TurningType) => {
    const validTurns = new Set(arm.movements.map((m) => m.turn));
    const exists = lane.allowedTurns.includes(turn);
    const rawNext = exists
      ? lane.allowedTurns.filter((x) => x !== turn)
      : [...lane.allowedTurns, turn];
    const next = validTurns.size > 0 ? rawNext.filter((t) => validTurns.has(t)) : rawNext;
    if (next.length === 0) return; // keep at least one turn
    const nextHasTurning = next.includes('L') || next.includes('R');
    onUpdateScenario((prev) => {
      const updated: ScenarioData = {
        ...prev,
        laneGroups: prev.laneGroups.map((lg) => {
          if (lg.id !== lane.id) return lg;
          const derivedStages = getLaneStageIds({ ...lg, allowedTurns: next }, prev);
          return {
            ...lg,
            allowedTurns: next,
            turningRadiusM: nextHasTurning ? (lg.turningRadiusM >= 3 ? lg.turningRadiusM : 15) : 0,
            flowLeft: next.includes('L') ? lg.flowLeft : 0,
            flowStraight: next.includes('S') ? lg.flowStraight : 0,
            flowRight: next.includes('R') ? lg.flowRight : 0,
            stageId: derivedStages[0] ?? lg.stageId,
            stageIds: derivedStages.length > 0 ? derivedStages : lg.stageIds,
          };
        }),
      };
      return applyLiveAutoBalance(updated, [arm.id]);
    });
  };

  const addLaneGroup = (armId: string) => {
    const arm = scenario.arms.find((a) => a.id === armId);
    const defaultTurn: TurningType = arm?.movements[0]?.turn ?? 'S';
    const baseTurns: TurningType[] = [defaultTurn];
    const mvStages = arm?.movements.find((m) => m.turn === defaultTurn)?.stageIds;
    const defaultStageIds =
      mvStages && mvStages.length > 0
        ? mvStages
        : [
            scenario.laneGroups.find((l) => l.armId === armId)?.stageId ??
              vehicleStages[0]?.id ??
              'A',
          ];
    const newLane: LaneGroup = {
      id: `lg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      armId,
      label: `${arm?.shortCode || 'L'}${scenario.laneGroups.filter((l) => l.armId === armId).length + 1}`,
      stageId: defaultStageIds[0] ?? 'A',
      stageIds: defaultStageIds,
      laneWidthM: 3.2,
      numLanes: 1,
      turningRadiusM: defaultTurn === 'S' ? 0 : 15,
      opposing: false,
      nearside: 'none',
      uphillGradientPct: 0,
      flareLengthM: 0,
      shareEffectPcu: 0,
      allowedTurns: baseTurns,
      flowLeft: 0,
      flowStraight: 0,
      flowRight: 0,
      greenOffsetSec: 0,
    };
    onUpdateScenario((prev) =>
      applyLiveAutoBalance(
        {
          ...prev,
          laneGroups: [...prev.laneGroups, newLane],
        },
        [armId],
      ),
    );
  };

  const removeLane = (laneId: string, armId: string) => {
    onUpdateScenario((prev) =>
      applyLiveAutoBalance(
        {
          ...prev,
          laneGroups: prev.laneGroups.filter((l) => l.id !== laneId),
        },
        [armId],
      ),
    );
  };

  const toggleLiveAutoBalance = () => {
    onUpdateScenario((prev) => {
      const nextOn = !(prev.advancedOptions?.autoBalanceFlows ?? true);
      const roundInt = prev.advancedOptions?.autoBalanceInteger ?? true;
      const updated: ScenarioData = {
        ...prev,
        advancedOptions: {
          ...prev.advancedOptions,
          autoBalanceFlows: nextOn,
        },
      };
      return nextOn ? autoBalanceAllArms(updated, roundInt) : updated;
    });
  };

  const toggleAutoBalanceInteger = () => {
    onUpdateScenario((prev) => {
      const nextInt = !(prev.advancedOptions?.autoBalanceInteger ?? true);
      const liveOn = prev.advancedOptions?.autoBalanceFlows ?? true;
      const updated: ScenarioData = {
        ...prev,
        advancedOptions: {
          ...prev.advancedOptions,
          autoBalanceInteger: nextInt,
        },
      };
      return liveOn ? autoBalanceAllArms(updated, nextInt) : updated;
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Action Toolbar */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'zh'
                ? '3. 行車線幾何設定與自動平衡 y 值'
                : '3. Lane Groups Geometry & Auto-Balance y'}
            </h2>
            <p className="card-subtitle">
              {autoBalanceOn
                ? lang === 'zh'
                  ? '已啟用即時自動平衡：修改步驟 1 車流或步驟 3 幾何會自動均分未鎖定車道；直接改單線車流將自動為該線鎖定 🔒'
                  : 'Live Auto-Balance is ON: geometry/demand edits auto-balance unlocked lanes; typing a lane flow auto-locks 🔒 that lane'
                : lang === 'zh'
                  ? '目前為手動分配模式：請調整車道流量或點擊右側「立即重新平衡」使分配總和與需求一致'
                  : 'Manual Flow Mode active: adjust lane flows directly or click Re-Balance Now when ready'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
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
              onClick={toggleLiveAutoBalance}
            >
              <Zap size={13} />
              {autoBalanceOn
                ? lang === 'zh'
                  ? '即時自動平衡 y 值：已開啟'
                  : 'Live Auto-Balance y: ON'
                : lang === 'zh'
                  ? '手動分配模式（已暫停自動）'
                  : 'Manual Flow Mode (Auto OFF)'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              aria-pressed={autoBalanceInt}
              style={{
                background: autoBalanceInt ? '#eff6ff' : undefined,
                borderColor: autoBalanceInt ? '#93c5fd' : undefined,
                color: autoBalanceInt ? '#1d4ed8' : undefined,
                fontWeight: autoBalanceInt ? 600 : 500,
              }}
              title={
                lang === 'zh'
                  ? '切換平衡結果使用整數車流 (pcu/h) 或精確小數'
                  : 'Switch between integer vehicle flows and exact decimals'
              }
              onClick={toggleAutoBalanceInteger}
            >
              {autoBalanceInt
                ? lang === 'zh'
                  ? '✓ 整數流量'
                  : '✓ Integer Flows'
                : lang === 'zh'
                  ? '精確小數'
                  : 'Exact Decimals'}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${!autoBalanceOn || flowSync.canFixWithAutoBalance ? 'btn-primary' : ''}`}
              onClick={() => onUpdateScenario((prev) => autoBalanceAllArms(prev, autoBalanceInt))}
            >
              <Scale size={14} />
              {lang === 'zh' ? '立即重新平衡' : 'Re-Balance Now'}
            </button>
          </div>
        </div>
      </section>

      {/* Approach Arms & Lane Group Cards */}
      {scenario.arms.length === 0 && (
        <section className="card">
          <div
            className="card-body"
            style={{
              textAlign: 'center',
              padding: '28px 16px',
              color: 'var(--ink-muted)',
              fontSize: 13.5,
            }}
          >
            {lang === 'zh'
              ? '尚未建立任何來車方向（路臂）。請先返回「步驟 1：路口與車流」點擊「+ 新增來車方向」。'
              : 'No approach arms defined yet. Go back to Step 1 and click "Add Approach Arm" first.'}
          </div>
        </section>
      )}
      {scenario.arms.map((arm, armIdx) => {
        const armBalance = result.armBalances[armIdx];
        const armLanes = scenario.laneGroups.filter((lg) => lg.armId === arm.id);
        const isSelected = selectedArmId === arm.id;

        const diffL = (armBalance?.assignedLeft ?? 0) - (armBalance?.demandLeft ?? 0);
        const diffS = (armBalance?.assignedStraight ?? 0) - (armBalance?.demandStraight ?? 0);
        const diffR = (armBalance?.assignedRight ?? 0) - (armBalance?.demandRight ?? 0);
        const flowMatched = Math.abs(diffL) < 0.5 && Math.abs(diffS) < 0.5 && Math.abs(diffR) < 0.5;

        const lockedCount = armLanes.filter((l) => Boolean(l.flowLocked)).length;
        const totalArmLanes = armLanes.reduce((acc, l) => acc + Math.max(0, l.numLanes || 0), 0);
        const currentTotalWidthM = armLanes.reduce(
          (acc, l) => acc + Math.max(0, l.laneWidthM || 0) * Math.max(0, l.numLanes || 0),
          0,
        );
        const defaultWidthStr = totalArmLanes > 0 ? String(Number(currentTotalWidthM.toFixed(2))) : '';
        const widthDraftStr = armWidthDrafts[arm.id] ?? defaultWidthStr;
        const parsedTotalWidth = parseFloat(widthDraftStr);
        const previewPerLane =
          totalArmLanes > 0 && Number.isFinite(parsedTotalWidth)
            ? parsedTotalWidth / totalArmLanes
            : NaN;
        const canApplyArmWidth =
          totalArmLanes > 0 &&
          Number.isFinite(previewPerLane) &&
          previewPerLane >= 1.8 &&
          previewPerLane <= 6.0;

        const applyArmTotalWidth = () => {
          if (!canApplyArmWidth) return;
          const perLane = Number(previewPerLane.toFixed(3));
          onUpdateScenario((prev) =>
            applyLiveAutoBalance(
              {
                ...prev,
                laneGroups: prev.laneGroups.map((l) =>
                  l.armId === arm.id ? { ...l, laneWidthM: perLane } : l,
                ),
              },
              [arm.id],
            ),
          );
          setArmWidthDrafts((prev) => {
            const next = { ...prev };
            delete next[arm.id];
            return next;
          });
        };

        return (
          <section
            key={arm.id}
            className="card"
            style={{
              borderColor: isSelected ? 'var(--accent-primary)' : undefined,
            }}
            onClick={() => onSelectArm(arm.id)}
          >
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  <span className="badge badge-navy">{arm.shortCode}</span>
                  <span>{arm.name}</span>
                  <span className={`badge ${flowMatched ? 'badge-green' : 'badge-red'} tabular-nums`}>
                    {flowMatched
                      ? lang === 'zh'
                        ? '✓ 流量與需求一致'
                        : '✓ Flows Match'
                      : lang === 'zh'
                        ? `⚠ 差額 L:${diffL.toFixed(0)} S:${diffS.toFixed(0)} R:${diffR.toFixed(0)}`
                        : `⚠ Delta L:${diffL.toFixed(0)} S:${diffS.toFixed(0)} R:${diffR.toFixed(0)}`}
                  </span>
                  {armLanes.length > 1 && armBalance && (
                    <span
                      className={`badge ${armBalance.balanced ? 'badge-muted' : 'badge-amber'} tabular-nums`}
                    >
                      Δy = {armBalance.ySpread.toFixed(3)}
                    </span>
                  )}
                  {lockedCount > 0 && (
                    <span className="badge badge-info tabular-nums">
                      <Lock size={11} style={{ marginRight: 3 }} />
                      {lang === 'zh' ? `已鎖定 ${lockedCount} 條` : `${lockedCount} Locked`}
                    </span>
                  )}
                </h3>
                <p className="card-subtitle tabular-nums">
                  {lang === 'zh' ? '需求 Demand：' : 'Demand: '}
                  L={armBalance?.demandLeft ?? 0} · S={armBalance?.demandStraight ?? 0} · R=
                  {armBalance?.demandRight ?? 0} pcu/h
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    onUpdateScenario((prev) => ({
                      ...prev,
                      laneGroups: autoBalanceArmLanes(
                        arm,
                        prev.laneGroups,
                        prev.cycleTimeSec,
                        prev.advancedOptions,
                        autoBalanceInt,
                        prev,
                      ),
                    }))
                  }
                >
                  <Scale size={13} />
                  {lang === 'zh' ? '平衡此路臂' : 'Balance Arm'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => addLaneGroup(arm.id)}
                >
                  <Plus size={13} />
                  {lang === 'zh' ? '新增車道組' : 'Add Lane Group'}
                </button>
              </div>
            </div>

            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {armLanes.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    padding: '6px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: 12,
                  }}
                >
                  <span style={{ fontWeight: 600, color: 'var(--ink-secondary)' }}>
                    {lang === 'zh' ? '路臂總闊度均分：' : 'Split Total Width:'}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`${arm.name} total approach width (m)`}
                    className="input input-sm input-num"
                    style={{ width: 70 }}
                    value={widthDraftStr}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!/^\d*\.?\d*$/.test(val)) return;
                      setArmWidthDrafts((prev) => ({ ...prev, [arm.id]: val }));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        applyArmTotalWidth();
                      }
                    }}
                  />
                  <span className="tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                    {lang === 'zh'
                      ? `m ÷ ${totalArmLanes} 線 = ${Number.isFinite(previewPerLane) ? previewPerLane.toFixed(2) : '--'} m/線`
                      : `m ÷ ${totalArmLanes} ln = ${Number.isFinite(previewPerLane) ? previewPerLane.toFixed(2) : '--'} m/ln`}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!canApplyArmWidth}
                    onClick={applyArmTotalWidth}
                  >
                    {lang === 'zh'
                      ? `均分至全臂 (${totalArmLanes}線)`
                      : `Apply to All (${totalArmLanes}L)`}
                  </button>
                  {Number.isFinite(previewPerLane) && !canApplyArmWidth && (
                    <span style={{ color: 'var(--sig-red)', fontSize: 11.5 }}>
                      {lang === 'zh'
                        ? '單線闊度須介於 1.8–6.0m'
                        : 'Per-lane width must be 1.8–6.0m'}
                    </span>
                  )}
                </div>
              )}

              {armLanes.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                  {lang === 'zh' ? '尚未加入行車線組，請按「新增車道組」。' : 'No lane groups yet.'}
                </div>
              ) : (
                armLanes.map((lg) => {
                  const lr = result.laneResults.find((r) => r.laneId === lg.id);
                  const armTurnMeta = (['L', 'S', 'R'] as TurningType[])
                    .map((turn) => {
                      const mvs = arm.movements.filter((m) => m.turn === turn);
                      if (mvs.length === 0) return null;
                      const turnText =
                        lang === 'zh'
                          ? turn === 'L'
                            ? '左'
                            : turn === 'S'
                              ? '直'
                              : '右'
                          : turn;
                      return {
                        turn,
                        chipLabel: `${mvs.map((m) => m.id).join('/')} ${turnText}`,
                      };
                    })
                    .filter((item): item is NonNullable<typeof item> => item !== null);
                  const armTurnSet = new Set(armTurnMeta.map((m) => m.turn));
                  const stageLabel = getLaneStageDisplayLabel(lg, scenario);
                  const conflict = getLaneStageConflict(lg, scenario);
                  const straightOnly = isStraightOnlyLane(lg);
                  const isFlowLocked = Boolean(lg.flowLocked);
                  const lockedFlowInputStyle = isFlowLocked
                    ? { borderColor: '#93c5fd', background: '#f8fbff' }
                    : undefined;
                  const hasShareEffect = (lg.shareEffectPcu || 0) !== 0;
                  const shareNoteTrimmed = (lg.shareEffectNote ?? '').trim();
                  const missingShareNote = hasShareEffect && !shareNoteTrimmed;
                  const shareDisplay = `${lg.shareEffectPcu > 0 ? '+' : ''}${lg.shareEffectPcu}`;
                  const showL =
                    arm.movements.length === 0
                      ? lg.allowedTurns.includes('L') || lg.flowLeft > 0
                      : (armTurnSet.has('L') && lg.allowedTurns.includes('L')) || lg.flowLeft > 0;
                  const showS =
                    arm.movements.length === 0
                      ? lg.allowedTurns.includes('S') || lg.flowStraight > 0
                      : (armTurnSet.has('S') && lg.allowedTurns.includes('S')) || lg.flowStraight > 0;
                  const showR =
                    arm.movements.length === 0
                      ? lg.allowedTurns.includes('R') || lg.flowRight > 0
                      : (armTurnSet.has('R') && lg.allowedTurns.includes('R')) || lg.flowRight > 0;

                  return (
                    <div
                      key={lg.id}
                      style={{
                        border: '1px solid var(--border-subtle)',
                        borderLeft: isFlowLocked ? '3px solid var(--accent-primary)' : undefined,
                        borderRadius: 'var(--radius-sm)',
                        padding: 12,
                        background: lr?.isCriticalInStage ? '#fbfdff' : '#ffffff',
                      }}
                    >
                      {/* Row 1: Identity, Read-Only Synced Stage, Arm-Scoped Lane Arrows, Live Results */}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          flexWrap: 'wrap',
                          marginBottom: 10,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <input
                            className="input input-sm"
                            style={{ width: 88, fontWeight: 700 }}
                            value={lg.label}
                            title="Movement / Lane Label"
                            onChange={(e) => updateLane(lg.id, { label: e.target.value })}
                          />
                          <span
                            className="badge badge-info"
                            title={
                              lang === 'zh'
                                ? '燈期由步驟 2B-2 流向設定自動同步（唯讀）'
                                : 'Stage synced automatically from Step 2B-2 movements (read-only)'
                            }
                          >
                            {lang === 'zh' ? `燈期 ${stageLabel}` : `Stage ${stageLabel}`}
                          </span>
                          <span
                            className="hk-lane-arrow-badge"
                            title={`HK Road Marking ${getHkRoadArrowCode(lg.allowedTurns)} (${lg.allowedTurns.join('+') || 'S'})`}
                          >
                            <HkRoadArrowIcon
                              turns={lg.allowedTurns}
                              height={20}
                              title={`HK Road Marking ${getHkRoadArrowCode(lg.allowedTurns)}`}
                            />
                          </span>
                          {arm.movements.length === 0 ? (
                            <div
                              className="turn-chip-group"
                              title={lang === 'zh' ? '車道箭咀（允許轉向）' : 'Allowed Turns'}
                            >
                              {(['L', 'S', 'R'] as TurningType[]).map((turn) => (
                                <button
                                  key={turn}
                                  type="button"
                                  aria-pressed={lg.allowedTurns.includes(turn)}
                                  className={`turn-chip ${lg.allowedTurns.includes(turn) ? 'active' : ''}`}
                                  onClick={() => toggleAllowedTurn(arm, lg, turn)}
                                >
                                  {turn}
                                </button>
                              ))}
                            </div>
                          ) : armTurnMeta.length === 1 ? (
                            <span
                              className="badge badge-muted"
                              title={
                                lang === 'zh'
                                  ? '此路臂僅有單一流向，已自動鎖定'
                                  : 'Single-turn approach arm (locked)'
                              }
                            >
                              {armTurnMeta[0].chipLabel}
                            </span>
                          ) : (
                            <div
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                              title={
                                lang === 'zh'
                                  ? '點選此行車線地面箭咀允許的轉向（僅顯示步驟 1B 已設定之流向）'
                                  : 'Select permitted lane arrow turns (scoped to Step 1B movements)'
                              }
                            >
                              <span
                                style={{
                                  fontSize: 11.5,
                                  color: 'var(--ink-muted)',
                                  fontWeight: 600,
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {lang === 'zh' ? '車道箭咀' : 'Arrows'}
                              </span>
                              <div className="turn-chip-group">
                                {armTurnMeta.map((meta) => (
                                  <button
                                    key={meta.turn}
                                    type="button"
                                    aria-pressed={lg.allowedTurns.includes(meta.turn)}
                                    className={`turn-chip ${lg.allowedTurns.includes(meta.turn) ? 'active' : ''}`}
                                    style={{
                                      width: 'auto',
                                      minWidth: 28,
                                      padding: '0 8px',
                                      whiteSpace: 'nowrap',
                                    }}
                                    onClick={() => toggleAllowedTurn(arm, lg, meta.turn)}
                                  >
                                    {meta.chipLabel}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          {conflict.hasConflict && (
                            <span
                              className="badge badge-amber"
                              title={
                                lang === 'zh'
                                  ? `共用車道混合了不同燈期流向：${conflict.details.join(' / ')}`
                                  : `Shared lane mixes movements with different stages: ${conflict.details.join(' / ')}`
                              }
                            >
                              ⚠ {lang === 'zh' ? `不同燈期 (${conflict.details.join(' / ')})` : `Stage Mix (${conflict.details.join(' / ')})`}
                            </span>
                          )}
                          <span className="badge badge-muted tabular-nums">
                            S_rev = {lr ? Math.round(lr.revisedSatFlow).toLocaleString() : 0}
                          </span>
                          <span
                            className={`badge ${lr?.isCriticalInStage ? 'badge-navy' : 'badge-muted'} tabular-nums`}
                          >
                            y = {lr ? lr.y.toFixed(3) : '0.000'}
                            {lr?.isCriticalInStage ? (lang === 'zh' ? ' (關鍵)' : ' (Crit)') : ''}
                          </span>
                          {lr?.flareCapPcu !== null && lr?.flareCapPcu !== undefined && (
                            <span
                              className={`badge ${lr.flareExceeded ? 'badge-red' : 'badge-amber'} tabular-nums`}
                            >
                              Flare ≤ {lr.flareCapPcu.toFixed(1)}
                            </span>
                          )}
                          {hasShareEffect && (
                            <span
                              className={`badge ${missingShareNote ? 'badge-amber' : 'badge-ped'} tabular-nums`}
                              title={shareNoteTrimmed || undefined}
                            >
                              {missingShareNote
                                ? `⚠ Share ${shareDisplay} (${lang === 'zh' ? '缺說明' : 'Note required'})`
                                : `Share ${shareDisplay}`}
                            </span>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            aria-pressed={isFlowLocked}
                            aria-label={`Lock flow for ${lg.label}`}
                            style={{
                              background: isFlowLocked ? '#eff6ff' : undefined,
                              borderColor: isFlowLocked ? 'var(--accent-primary)' : undefined,
                              color: isFlowLocked ? '#1d4ed8' : undefined,
                              fontWeight: isFlowLocked ? 600 : 500,
                            }}
                            title={
                              lang === 'zh'
                                ? '鎖定此車道車流：執行「自動平衡 y 值」時保留其固定車數（仍可手動修改，適用於雙白線分隔車道）'
                                : 'Lock lane flow during Auto-Balance y (manual edits remain allowed; ideal for segregated lanes)'
                            }
                            onClick={() =>
                              isFlowLocked
                                ? updateLaneGeometry(lg, { flowLocked: false })
                                : updateLane(lg.id, { flowLocked: true })
                            }
                          >
                            {isFlowLocked ? <Lock size={12} /> : <Unlock size={12} />}
                            {isFlowLocked
                              ? lang === 'zh'
                                ? '已鎖定車流'
                                : 'Flow Locked'
                              : lang === 'zh'
                                ? '鎖定車流'
                                : 'Lock Flow'}
                          </button>
                          {scenario.laneGroups.length > 1 && (
                            <button
                              type="button"
                              className="btn btn-sm btn-danger-ghost"
                              onClick={() => removeLane(lg.id, lg.armId)}
                              aria-label="Remove lane group"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Row 2: Geometry & Flow Fields */}
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))',
                          gap: 8,
                        }}
                      >
                        <label className="field">
                          <span className="field-label">
                            {lang === 'zh' ? '闊度 (m)' : 'Width (m)'}
                            <Tooltip tipKey="laneWidth" lang={lang} />
                          </span>
                          <NumericInput
                            min={1.8}
                            max={6}
                            fallback={3.2}
                            formatDecimals={3}
                            className="input input-sm input-num"
                            value={lg.laneWidthM}
                            onValueChange={(v) => updateLaneGeometry(lg, { laneWidthM: v })}
                          />
                        </label>

                        <label className="field">
                          <span className="field-label">{lang === 'zh' ? '線數' : 'Lanes'}</span>
                          <NumericInput
                            integer
                            min={1}
                            max={6}
                            fallback={1}
                            className="input input-sm input-num"
                            value={lg.numLanes}
                            onValueChange={(v) => updateLaneGeometry(lg, { numLanes: v })}
                          />
                        </label>

                        <label className="field">
                          <span className="field-label">
                            {lang === 'zh' ? '半徑 r (m)' : 'Radius (m)'}
                            <Tooltip tipKey="turningRadius" lang={lang} />
                          </span>
                          {straightOnly ? (
                            <input
                              type="text"
                              disabled
                              value="—"
                              aria-label={`${lg.label} Radius (N/A)`}
                              title={
                                lang === 'zh'
                                  ? '直行專用車道不適用轉彎半徑（轉彎比例 f = 0）'
                                  : 'Turning radius does not apply to straight-only lanes'
                              }
                              className="input input-sm input-num"
                              style={{
                                background: 'var(--bg-subtle)',
                                color: 'var(--ink-muted)',
                                cursor: 'not-allowed',
                              }}
                            />
                          ) : (
                            <NumericInput
                              min={3}
                              max={100}
                              fallback={15}
                              className="input input-sm input-num"
                              value={lg.turningRadiusM}
                              onValueChange={(v) => updateLaneGeometry(lg, { turningRadiusM: v })}
                            />
                          )}
                        </label>

                        <label className="field">
                          <span className="field-label">
                            Nearside (N)
                            <Tooltip tipKey="nearside" lang={lang} />
                          </span>
                          <select
                            className="select input-sm"
                            value={lg.nearside}
                            onChange={(e) =>
                              updateLaneGeometry(lg, { nearside: e.target.value as NearsideType })
                            }
                          >
                            <option value="none">{lang === 'zh' ? '無' : 'None'}</option>
                            <option value="N">N (-140)</option>
                            <option value="NN">NN (-280)</option>
                          </select>
                        </label>

                        <label className="field">
                          <span className="field-label">
                            Opposing (O)
                            <Tooltip tipKey="opposing" lang={lang} />
                          </span>
                          <select
                            className="select input-sm"
                            value={lg.opposing ? 'O' : ''}
                            onChange={(e) =>
                              updateLaneGeometry(lg, { opposing: e.target.value === 'O' })
                            }
                          >
                            <option value="">{lang === 'zh' ? '無' : 'No'}</option>
                            <option value="O">O (-230/lane)</option>
                          </select>
                        </label>

                        <label className="field">
                          <span className="field-label">
                            {lang === 'zh' ? '儲車長 (m)' : 'Flare (m)'}
                            <Tooltip tipKey="flareLength" lang={lang} />
                          </span>
                          <NumericInput
                            min={0}
                            fallback={0}
                            className="input input-sm input-num"
                            value={lg.flareLengthM}
                            onValueChange={(v) => updateLaneGeometry(lg, { flareLengthM: v })}
                          />
                        </label>

                        <label className="field">
                          <span className="field-label">
                            Share
                            <Tooltip tipKey="shareEffect" lang={lang} />
                          </span>
                          <NumericInput
                            allowNegative
                            fallback={0}
                            className="input input-sm input-num"
                            value={lg.shareEffectPcu}
                            onValueChange={(v) => updateLaneGeometry(lg, { shareEffectPcu: v })}
                          />
                        </label>

                        {scenario.advancedOptions.enableGradient && (
                          <label className="field">
                            <span className="field-label">
                              {lang === 'zh' ? '上坡 %' : 'Slope %'}
                            </span>
                            <NumericInput
                              min={0}
                              max={20}
                              fallback={0}
                              className="input input-sm input-num"
                              value={lg.uphillGradientPct}
                              onValueChange={(v) => updateLaneGeometry(lg, { uphillGradientPct: v })}
                            />
                          </label>
                        )}

                        {showL && (
                          <label
                            className="field"
                            title={
                              autoBalanceOn && !isFlowLocked
                                ? lang === 'zh'
                                  ? '目前由系統自動平衡分配；直接修改數字將自動為此車道鎖定 🔒'
                                  : 'Auto-balanced; typing a value here auto-locks 🔒 this lane'
                                : undefined
                            }
                          >
                            <span className="field-label">
                              {lang === 'zh' ? '左轉 L' : 'Flow L'}
                              {isFlowLocked ? (
                                <Lock size={11} style={{ marginLeft: 3, color: '#1d4ed8' }} />
                              ) : autoBalanceOn ? (
                                <span
                                  style={{
                                    fontSize: 9.5,
                                    color: 'var(--sig-green)',
                                    background: 'var(--sig-green-bg)',
                                    border: '1px solid var(--sig-green-border)',
                                    borderRadius: 4,
                                    padding: '0 4px',
                                    marginLeft: 2,
                                  }}
                                >
                                  {lang === 'zh' ? '自動' : 'Auto'}
                                </span>
                              ) : null}
                            </span>
                            <NumericInput
                              min={0}
                              fallback={0}
                              formatDecimals={2}
                              className="input input-sm input-num"
                              style={lockedFlowInputStyle}
                              value={lg.flowLeft}
                              onValueChange={(v) => updateLaneFlow(lg, { flowLeft: v })}
                            />
                          </label>
                        )}

                        {showS && (
                          <label
                            className="field"
                            title={
                              autoBalanceOn && !isFlowLocked
                                ? lang === 'zh'
                                  ? '目前由系統自動平衡分配；直接修改數字將自動為此車道鎖定 🔒'
                                  : 'Auto-balanced; typing a value here auto-locks 🔒 this lane'
                                : undefined
                            }
                          >
                            <span className="field-label">
                              {lang === 'zh' ? '直行 S' : 'Flow S'}
                              {isFlowLocked ? (
                                <Lock size={11} style={{ marginLeft: 3, color: '#1d4ed8' }} />
                              ) : autoBalanceOn ? (
                                <span
                                  style={{
                                    fontSize: 9.5,
                                    color: 'var(--sig-green)',
                                    background: 'var(--sig-green-bg)',
                                    border: '1px solid var(--sig-green-border)',
                                    borderRadius: 4,
                                    padding: '0 4px',
                                    marginLeft: 2,
                                  }}
                                >
                                  {lang === 'zh' ? '自動' : 'Auto'}
                                </span>
                              ) : null}
                            </span>
                            <NumericInput
                              min={0}
                              fallback={0}
                              formatDecimals={2}
                              className="input input-sm input-num"
                              style={lockedFlowInputStyle}
                              value={lg.flowStraight}
                              onValueChange={(v) => updateLaneFlow(lg, { flowStraight: v })}
                            />
                          </label>
                        )}

                        {showR && (
                          <label
                            className="field"
                            title={
                              autoBalanceOn && !isFlowLocked
                                ? lang === 'zh'
                                  ? '目前由系統自動平衡分配；直接修改數字將自動為此車道鎖定 🔒'
                                  : 'Auto-balanced; typing a value here auto-locks 🔒 this lane'
                                : undefined
                            }
                          >
                            <span className="field-label">
                              {lang === 'zh' ? '右轉 R' : 'Flow R'}
                              {isFlowLocked ? (
                                <Lock size={11} style={{ marginLeft: 3, color: '#1d4ed8' }} />
                              ) : autoBalanceOn ? (
                                <span
                                  style={{
                                    fontSize: 9.5,
                                    color: 'var(--sig-green)',
                                    background: 'var(--sig-green-bg)',
                                    border: '1px solid var(--sig-green-border)',
                                    borderRadius: 4,
                                    padding: '0 4px',
                                    marginLeft: 2,
                                  }}
                                >
                                  {lang === 'zh' ? '自動' : 'Auto'}
                                </span>
                              ) : null}
                            </span>
                            <NumericInput
                              min={0}
                              fallback={0}
                              formatDecimals={2}
                              className="input input-sm input-num"
                              style={lockedFlowInputStyle}
                              value={lg.flowRight}
                              onValueChange={(v) => updateLaneFlow(lg, { flowRight: v })}
                            />
                          </label>
                        )}
                      </div>

                      {hasShareEffect && (
                        <div
                          style={{
                            marginTop: 10,
                            padding: '8px 10px',
                            borderRadius: 'var(--radius-sm)',
                            background: missingShareNote ? 'var(--sig-amber-bg)' : 'var(--bg-subtle)',
                            border: missingShareNote
                              ? '1px solid var(--sig-amber-border)'
                              : '1px solid var(--border-subtle)',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              marginBottom: 4,
                              gap: 8,
                            }}
                          >
                            <span
                              className="field-label"
                              style={{
                                fontWeight: 700,
                                color: missingShareNote ? 'var(--sig-amber)' : 'var(--ink-secondary)',
                              }}
                            >
                              {lang === 'zh'
                                ? `Share Effect 說明 (${shareDisplay} pcu/h)`
                                : `Share Effect Note (${shareDisplay} pcu/h)`}
                            </span>
                            {missingShareNote && (
                              <span
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  color: 'var(--sig-red)',
                                }}
                              >
                                {lang === 'zh' ? '* 必填說明' : '* Required'}
                              </span>
                            )}
                          </div>
                          <input
                            type="text"
                            className="input input-sm"
                            aria-label={`${lg.label} Share Effect Note`}
                            required
                            style={{
                              borderColor: missingShareNote ? 'var(--sig-amber)' : undefined,
                              background: '#ffffff',
                            }}
                            value={lg.shareEffectNote ?? ''}
                            placeholder={
                              lang === 'zh'
                                ? '請記錄考慮因素（例如：路旁巴士站阻礙、左轉行人干擾、下游倒塞、實地量測飽和流修正等）'
                                : 'Document factors considered (e.g., curbside bus stop friction, left-turn ped conflict, site-measured saturation flow)'
                            }
                            onChange={(e) => updateLane(lg.id, { shareEffectNote: e.target.value })}
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
