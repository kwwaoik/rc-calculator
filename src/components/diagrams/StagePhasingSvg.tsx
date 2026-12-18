import { useId } from 'react';
import {
  getLaneStageIds,
  resolveAllMovementsPhasing,
  resolvePedCrossingPhasing,
} from '../../engine/stageTiming';
import type { CompassDir, Language, ScenarioData, ScenarioResult, TurningType } from '../../types/rc';
import { getMocViewBoxDimensions } from '../print/printLayoutPlanner';
import {
  buildJunctionGeometry,
  getTurnDeltaSteps,
  resolveTurnExitDirection,
  type Vec2,
} from './junctionGeometry';

interface StagePhasingSvgProps {
  scenario: ScenarioData;
  result: ScenarioResult;
  lang: Language;
  printSizeMm?: { widthMm: number; heightMm: number };
}

const DIR_ANGLES_DEG: Record<CompassDir, number> = {
  E: 0,
  SE: 45,
  S: 90,
  SW: 135,
  W: 180,
  NW: 225,
  N: 270,
  NE: 315,
};

function vec(deg: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: Math.cos(rad), y: Math.sin(rad) };
}

export function StagePhasingSvg({ scenario, result: _result, lang, printSizeMm }: StagePhasingSvgProps) {
  const arrowMarkerId = `moc-arrow-${useId().replace(/:/g, '')}`;
  const stages = scenario.stages;
  if (stages.length === 0) {
    return (
      <div
        className="svg-box"
        style={{
          padding: '22px 14px',
          textAlign: 'center',
          fontSize: 12.5,
          color: 'var(--ink-muted)',
        }}
      >
        {lang === 'zh'
          ? '尚未建立任何燈期（請於「步驟 2」新增車流或行人燈期）'
          : 'No signal stages defined yet (add Vehicle or Pedestrian stages in Step 2)'}
      </div>
    );
  }

  const useDetailedPed = Boolean(scenario.advancedOptions?.enableDetailedPedPhases);
  const resolvedMvs = resolveAllMovementsPhasing(scenario);

  // Align outer frame width cleanly with DS2 Cycle Time Diagram (DS2_SVG_W = 738, DS2_MARGIN_X = 12)
  const MARGIN_X = 12;
  const MARGIN_Y = 6;
  const HEADER_H = 18;
  const CELL_H = useDetailedPed ? 150 : 138;
  const TABLE_W = stages.length <= 4 ? 714 : stages.length * 178;
  const { width: TOTAL_W, height: TOTAL_H } = getMocViewBoxDimensions(scenario);
  const cellW = TABLE_W / stages.length;
  const cellTop = MARGIN_Y + HEADER_H;

  // Dynamic road leg geometry derived from scenario arms + resolved turn exits
  const activeIncomingDirs = new Set<CompassDir>(scenario.arms.map((a) => a.direction));
  const legAngleSet = new Set<number>();
  for (const arm of scenario.arms) {
    legAngleSet.add(DIR_ANGLES_DEG[arm.direction]);
    if (arm.movements.length > 0) {
      for (const mv of arm.movements) {
        const exitDir = resolveTurnExitDirection(arm.direction, mv.turn, activeIncomingDirs);
        legAngleSet.add(DIR_ANGLES_DEG[exitDir]);
      }
    } else {
      for (const lg of scenario.laneGroups) {
        if (lg.armId !== arm.id) continue;
        for (const t of lg.allowedTurns) {
          const exitDir = resolveTurnExitDirection(arm.direction, t, activeIncomingDirs);
          legAngleSet.add(DIR_ANGLES_DEG[exitDir]);
        }
      }
    }
  }
  const legAngles =
    legAngleSet.size > 0 ? Array.from(legAngleSet).sort((a, b) => a - b) : [0, 90, 180, 270];
  const hasAcuteGap =
    legAngles.length > 1 &&
    legAngles.some(
      (deg, i) => ((legAngles[(i + 1) % legAngles.length] - deg + 360) % 360) <= 45,
    );

  // Cluster per-arm movements the same way as DS2 to determine when an arm splits into movement IDs
  const splitArmSet = new Set<string>();
  for (const arm of scenario.arms) {
    const armMvs = resolvedMvs.filter((m) => m.armId === arm.id);
    const clusterKeys = new Set(
      armMvs.map(
        (m) =>
          `${m.sgCode ?? ''}::${m.signalType}::${m.stageIds.join('+')}::${m.filterStageIds.join('+')}::${m.lsSec}::${m.ecoSec}`,
      ),
    );
    if (clusterKeys.size > 1) {
      splitArmSet.add(arm.id);
    }
  }

  const formatMocArmLabel = (
    armId: string,
    armShortCode: string,
    activeMvs: typeof resolvedMvs,
    stageId: string,
  ): string => {
    const hasStd = activeMvs.some((m) => m.signalType === 'standard');
    const filtered = hasStd
      ? activeMvs.filter(
          (m) => !(m.signalType === 'filter-early' && !m.filterStageIds.includes(stageId)),
        )
      : activeMvs;
    const pool = filtered.length > 0 ? filtered : activeMvs;
    const isSplit = splitArmSet.has(armId);
    const tokens: string[] = [];
    for (const m of pool) {
      const tok = m.sgCode
        ? m.sgCode
        : isSplit
          ? m.movementId
          : armShortCode || m.movementId;
      if (!tokens.includes(tok)) tokens.push(tok);
    }
    return tokens.join(',');
  };

  // When scenario uses a Custom Junction Layout, project custom arm/arrow core geometry into MOC cells
  const isCustomLayout = scenario.diagramLayout?.mode === 'custom';
  const customGeom = isCustomLayout ? buildJunctionGeometry(scenario) : null;
  let customCoreBounds: { midX: number; midY: number; bboxW: number; bboxH: number } | null = null;
  if (customGeom && customGeom.mode === 'custom') {
    const pts: Vec2[] = [];
    for (const sb of customGeom.customStopBars) {
      pts.push({ x: sb.x1, y: sb.y1 }, { x: sb.x2, y: sb.y2 }, sb.tailCenter);
    }
    for (const al of customGeom.armLayouts) {
      for (const mv of al.movements) {
        pts.push(mv.startPt, mv.stopPt, mv.exitTip);
        if (mv.ctrlPt) pts.push(mv.ctrlPt);
      }
    }
    if (pts.length > 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      customCoreBounds = {
        midX: (minX + maxX) / 2,
        midY: (minY + maxY) / 2,
        bboxW: Math.max(60, maxX - minX + 34),
        bboxH: Math.max(60, maxY - minY + 34),
      };
    }
  }

  const ARM_R = 46;
  const HALF_W = hasAcuteGap ? 10.5 : 13;
  const LANE_OFF = hasAcuteGap ? 4.8 : 6.2;
  const START_R = 42;
  const BRANCH_R = hasAcuteGap ? 22 : 16;
  const EXIT_R = 40;

  return (
    <div
      className="svg-box"
      style={printSizeMm ? { background: '#ffffff' } : { overflowX: 'auto', background: '#ffffff' }}
    >
      <svg
        viewBox={`0 0 ${TOTAL_W} ${TOTAL_H}`}
        width={printSizeMm ? `${printSizeMm.widthMm.toFixed(1)}mm` : '100%'}
        height={printSizeMm ? `${printSizeMm.heightMm.toFixed(1)}mm` : undefined}
        style={
          printSizeMm
            ? {
                display: 'block',
                width: `${printSizeMm.widthMm.toFixed(1)}mm`,
                height: `${printSizeMm.heightMm.toFixed(1)}mm`,
                margin: '0 auto',
              }
            : { minWidth: Math.min(TOTAL_W, 340), display: 'block' }
        }
        role="img"
        aria-label="Method of Control (MOC) Diagram"
      >
        <defs>
          <marker
            id={arrowMarkerId}
            viewBox="0 0 10 10"
            refX="7.5"
            refY="5"
            markerWidth="4.6"
            markerHeight="4.6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.2 L 8.5 5 L 0 8.8 z" fill="#111827" />
          </marker>
        </defs>

        {/* Monochrome Table Outer Frame */}
        <rect
          x={MARGIN_X}
          y={MARGIN_Y}
          width={TABLE_W}
          height={HEADER_H + CELL_H}
          fill="#ffffff"
          stroke="#111827"
          strokeWidth="1.2"
        />

        {/* Slim Title Strip */}
        <line
          x1={MARGIN_X}
          y1={cellTop}
          x2={MARGIN_X + TABLE_W}
          y2={cellTop}
          stroke="#111827"
          strokeWidth="0.9"
        />
        <text
          x={MARGIN_X + TABLE_W / 2}
          y={MARGIN_Y + HEADER_H / 2 + 0.5}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="8.8"
          fontWeight="700"
          letterSpacing="0.06em"
          fill="#111827"
        >
          METHOD OF CONTROL (MOC)
        </text>

        {/* Contiguous Stage Cells */}
        {stages.map((st, idx) => {
          const x0 = MARGIN_X + idx * cellW;
          const cx = x0 + cellW / 2;
          const cy = cellTop + (useDetailedPed ? 68 : 69);
          const isPed = st.type === 'pedestrian';

          // Active pedestrian signal groups for this stage (shown only when 2B-3 detailed mode is ON)
          const activePedSgs = useDetailedPed
            ? scenario.pedestrianCrossings
                .map((ped) => resolvePedCrossingPhasing(ped, stages))
                .filter((resolved) => resolved.isAllStage || resolved.stageIds.includes(st.id))
            : [];

          // Build per-arm active turn groups for vehicle stages, then merge by compass direction
          interface ArmTurnsGroup {
            armId: string;
            direction: CompassDir;
            turns: TurningType[];
            labelText: string;
          }
          const rawArmGroups: ArmTurnsGroup[] = [];
          if (!isPed) {
            for (const arm of scenario.arms) {
              const mvs = resolvedMvs.filter(
                (m) => m.armId === arm.id && m.stageIds.includes(st.id),
              );
              if (mvs.length > 0) {
                const turns: TurningType[] = [];
                for (const m of mvs) {
                  if (!turns.includes(m.turn)) turns.push(m.turn);
                }
                const labelText = formatMocArmLabel(arm.id, arm.shortCode, mvs, st.id);
                rawArmGroups.push({ armId: arm.id, direction: arm.direction, turns, labelText });
              } else {
                const lanes = scenario.laneGroups.filter(
                  (lg) => lg.armId === arm.id && getLaneStageIds(lg, scenario).includes(st.id),
                );
                if (lanes.length > 0) {
                  const turns: TurningType[] = [];
                  for (const lg of lanes) {
                    for (const t of lg.allowedTurns) {
                      if (!turns.includes(t)) turns.push(t);
                    }
                  }
                  if (turns.length > 0) {
                    rawArmGroups.push({
                      armId: arm.id,
                      direction: arm.direction,
                      turns,
                      labelText: arm.shortCode || lanes[0].label,
                    });
                  }
                }
              }
            }
          }

          interface MergedDirectionGroup {
            direction: CompassDir;
            turns: TurningType[];
            labels: string[];
          }
          const mergedDirMap = new Map<CompassDir, MergedDirectionGroup>();
          for (const ag of rawArmGroups) {
            const existing = mergedDirMap.get(ag.direction);
            if (!existing) {
              mergedDirMap.set(ag.direction, {
                direction: ag.direction,
                turns: [...ag.turns],
                labels: [ag.labelText],
              });
            } else {
              for (const t of ag.turns) {
                if (!existing.turns.includes(t)) existing.turns.push(t);
              }
              if (!existing.labels.includes(ag.labelText)) {
                existing.labels.push(ag.labelText);
              }
            }
          }
          const mergedDirGroups = Array.from(mergedDirMap.values());

          return (
            <g key={st.id}>
              {/* Vertical cell divider */}
              {idx > 0 && (
                <line
                  x1={x0}
                  y1={cellTop}
                  x2={x0}
                  y2={cellTop + CELL_H}
                  stroke="#111827"
                  strokeWidth="1"
                />
              )}

              {/* Top-left Stage Letter */}
              <text
                x={x0 + 9}
                y={cellTop + 16}
                fontSize="12.5"
                fontWeight="700"
                fill="#111827"
              >
                {st.id}
              </text>

              {customGeom && customGeom.mode === 'custom' && customCoreBounds ? (
                (() => {
                  const innerPadX = 12;
                  const innerTop = cellTop + 20;
                  const innerBot = cellTop + CELL_H - (useDetailedPed ? 22 : 10);
                  const availW = Math.max(40, cellW - innerPadX * 2);
                  const availH = Math.max(40, innerBot - innerTop);
                  const scale = Math.min(
                    availW / customCoreBounds.bboxW,
                    availH / customCoreBounds.bboxH,
                  );
                  const cMidX = x0 + cellW / 2;
                  const cMidY = (innerTop + innerBot) / 2;
                  const mapPt = (p: Vec2): Vec2 => ({
                    x: Number((cMidX + (p.x - customCoreBounds.midX) * scale).toFixed(1)),
                    y: Number((cMidY + (p.y - customCoreBounds.midY) * scale).toFixed(1)),
                  });

                  // Gather active movements in this stage per arm
                  const activeArmBlocks = !isPed
                    ? customGeom.armLayouts
                        .map((armLayout) => {
                          let activeMvs = armLayout.movements.filter((mv) => {
                            const resMv = resolvedMvs.find(
                              (rm) => rm.armId === armLayout.armId && rm.movementId === mv.movementId,
                            );
                            return resMv ? resMv.stageIds.includes(st.id) : false;
                          });
                          if (activeMvs.length === 0) {
                            const activeTurns = new Set<TurningType>();
                            for (const lg of scenario.laneGroups) {
                              if (
                                lg.armId === armLayout.armId &&
                                getLaneStageIds(lg, scenario).includes(st.id)
                              ) {
                                lg.allowedTurns.forEach((t) => activeTurns.add(t));
                              }
                            }
                            if (activeTurns.size > 0) {
                              activeMvs = armLayout.movements.filter((mv) =>
                                activeTurns.has(mv.turn),
                              );
                            }
                          }
                          return { armLayout, activeMvs };
                        })
                        .filter((b) => b.activeMvs.length > 0)
                    : [];

                  return (
                    <g>
                      {/* Ghost skeleton of all custom stop-bars & arrows so dual-node layout is always legible */}
                      {customGeom.customStopBars.map((sb) => {
                        const p1 = mapPt({ x: sb.x1, y: sb.y1 });
                        const p2 = mapPt({ x: sb.x2, y: sb.y2 });
                        return (
                          <line
                            key={`ghost-sb-${st.id}-${sb.armId}`}
                            x1={p1.x}
                            y1={p1.y}
                            x2={p2.x}
                            y2={p2.y}
                            stroke="#cbd5e1"
                            strokeWidth="1.2"
                            strokeLinecap="round"
                          />
                        );
                      })}
                      {customGeom.armLayouts.flatMap((al) =>
                        al.movements.map((mv) => {
                          const pStart = mapPt(mv.startPt);
                          const pStop = mapPt(mv.stopPt);
                          const pCtrl = mapPt(
                            mv.ctrlPt ?? {
                              x: (mv.stopPt.x + mv.exitTip.x) / 2,
                              y: (mv.stopPt.y + mv.exitTip.y) / 2,
                            },
                          );
                          const pTip = mapPt(mv.exitTip);
                          return (
                            <path
                              key={`ghost-mv-${st.id}-${mv.armId}-${mv.movementId}`}
                              d={`M ${pStart.x} ${pStart.y} L ${pStop.x} ${pStop.y} Q ${pCtrl.x} ${pCtrl.y} ${pTip.x} ${pTip.y}`}
                              fill="none"
                              stroke="#e2e8f0"
                              strokeWidth="0.9"
                              strokeLinecap="round"
                            />
                          );
                        }),
                      )}

                      {isPed ? (
                        <text
                          x={cMidX}
                          y={cMidY}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize="9.5"
                          fontWeight="800"
                          letterSpacing="0.08em"
                          fill="#111827"
                          paintOrder="stroke"
                          stroke="#ffffff"
                          strokeWidth="3.2"
                        >
                          PED
                        </text>
                      ) : (
                        activeArmBlocks.map(({ armLayout, activeMvs }) => {
                          const sb = customGeom.customStopBars.find(
                            (b) => b.armId === armLayout.armId,
                          );
                          const armResMvs = resolvedMvs.filter(
                            (rm) => rm.armId === armLayout.armId && rm.stageIds.includes(st.id),
                          );
                          const labelText =
                            armResMvs.length > 0
                              ? formatMocArmLabel(
                                  armLayout.armId,
                                  armLayout.arm.shortCode,
                                  armResMvs,
                                  st.id,
                                )
                              : splitArmSet.has(armLayout.armId)
                                ? activeMvs.map((m) => m.movementId).join(',')
                                : armLayout.arm.shortCode || activeMvs[0].movementId;
                          const labelAnchor = sb
                            ? mapPt({
                                x: sb.tailCenter.x - sb.travelVec.x * 13,
                                y: sb.tailCenter.y - sb.travelVec.y * 13,
                              })
                            : mapPt(activeMvs[0].startPt);
                          const clampedLx = Math.max(
                            x0 + 12,
                            Math.min(x0 + cellW - 12, labelAnchor.x),
                          );
                          const clampedLy = Math.max(
                            innerTop + 7,
                            Math.min(innerBot - 7, labelAnchor.y),
                          );

                          return (
                            <g key={`custom-moc-${st.id}-${armLayout.armId}`}>
                              {sb && (() => {
                                const p1 = mapPt({ x: sb.x1, y: sb.y1 });
                                const p2 = mapPt({ x: sb.x2, y: sb.y2 });
                                return (
                                  <line
                                    x1={p1.x}
                                    y1={p1.y}
                                    x2={p2.x}
                                    y2={p2.y}
                                    stroke="#111827"
                                    strokeWidth="1.6"
                                    strokeLinecap="round"
                                  />
                                );
                              })()}
                              {activeMvs.map((mv) => {
                                const pStart = mapPt(mv.startPt);
                                const pStop = mapPt(mv.stopPt);
                                const pCtrl = mapPt(
                                  mv.ctrlPt ?? {
                                    x: (mv.stopPt.x + mv.exitTip.x) / 2,
                                    y: (mv.stopPt.y + mv.exitTip.y) / 2,
                                  },
                                );
                                const pTip = mapPt(mv.exitTip);
                                return (
                                  <path
                                    key={`act-mv-${st.id}-${mv.armId}-${mv.movementId}`}
                                    d={`M ${pStart.x} ${pStart.y} L ${pStop.x} ${pStop.y} Q ${pCtrl.x} ${pCtrl.y} ${pTip.x} ${pTip.y}`}
                                    fill="none"
                                    stroke="#111827"
                                    strokeWidth="1.65"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    markerEnd={`url(#${arrowMarkerId})`}
                                  />
                                );
                              })}
                              <text
                                x={clampedLx}
                                y={clampedLy}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fontSize={labelText.length > 3 ? '7.8' : '9'}
                                fontWeight="700"
                                fill="#111827"
                                paintOrder="stroke"
                                stroke="#ffffff"
                                strokeWidth="2.8"
                              >
                                {labelText}
                              </text>
                            </g>
                          );
                        })
                      )}
                    </g>
                  );
                })()
              ) : (
                <>
                  {/* Layer 1: Architectural Road Kerb Backing */}
                  <circle cx={cx} cy={cy} r={HALF_W + 1} fill="#94a3b8" />
                  {legAngles.map((deg) => (
                    <rect
                      key={`kerb-${st.id}-${deg}`}
                      x={0}
                      y={-(HALF_W + 1)}
                      width={ARM_R}
                      height={(HALF_W + 1) * 2}
                      transform={`translate(${cx},${cy}) rotate(${deg})`}
                      fill="#94a3b8"
                    />
                  ))}

                  {/* Layer 2: Inner White Carriageway Cutout (open arm ends) */}
                  <circle cx={cx} cy={cy} r={HALF_W} fill="#ffffff" />
                  {legAngles.map((deg) => (
                    <rect
                      key={`road-${st.id}-${deg}`}
                      x={0}
                      y={-HALF_W}
                      width={ARM_R + 2}
                      height={HALF_W * 2}
                      transform={`translate(${cx},${cy}) rotate(${deg})`}
                      fill="#ffffff"
                    />
                  ))}

                  {/* Stage Phasing Content */}
                  {isPed ? (
                    <g>
                      {legAngles.map((deg) => (
                        <g
                          key={`xwalk-${st.id}-${deg}`}
                          transform={`translate(${cx},${cy}) rotate(${deg})`}
                        >
                          <line
                            x1={18}
                            y1={-11}
                            x2={18}
                            y2={11}
                            stroke="#111827"
                            strokeWidth="1.4"
                            strokeDasharray="3 2.5"
                          />
                          <line
                            x1={25}
                            y1={-11}
                            x2={25}
                            y2={11}
                            stroke="#111827"
                            strokeWidth="1.4"
                            strokeDasharray="3 2.5"
                          />
                        </g>
                      ))}
                      <text
                        x={cx}
                        y={cy}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize="8.5"
                        fontWeight="700"
                        letterSpacing="0.06em"
                        fill="#111827"
                      >
                        PED
                      </text>
                    </g>
                  ) : (
                    mergedDirGroups.map(({ direction, turns, labels }) => {
                      const entryDeg = DIR_ANGLES_DEG[direction];
                      const outV = vec(entryDeg);
                      const inV = { x: -outV.x, y: -outV.y };
                      const leftV = { x: inV.y, y: -inV.x };
                      const rightV = { x: -leftV.x, y: -leftV.y };

                      const sx = cx + outV.x * START_R + leftV.x * LANE_OFF;
                      const sy = cy + outV.y * START_R + leftV.y * LANE_OFF;
                      const bx = cx + outV.x * BRANCH_R + leftV.x * LANE_OFF;
                      const by = cy + outV.y * BRANCH_R + leftV.y * LANE_OFF;

                      const labelText = labels.join(', ');
                      const leftNeighborCrowded = legAngleSet.has((entryDeg + 45) % 360);
                      const rightNeighborCrowded = legAngleSet.has((entryDeg + 315) % 360);
                      const baseSideOffset = labelText.length > 3 ? 24 : 22;
                      let lx: number;
                      let ly: number;
                      if (leftNeighborCrowded && !rightNeighborCrowded) {
                        lx = cx + outV.x * 34 + rightV.x * (labelText.length > 3 ? 17 : 15);
                        ly = cy + outV.y * 34 + rightV.y * (labelText.length > 3 ? 17 : 15);
                      } else if (leftNeighborCrowded && rightNeighborCrowded) {
                        lx = cx + outV.x * 39 + leftV.x * 12;
                        ly = cy + outV.y * 39 + leftV.y * 12;
                      } else {
                        lx = cx + outV.x * 33 + leftV.x * baseSideOffset;
                        ly = cy + outV.y * 33 + leftV.y * baseSideOffset;
                      }

                      return (
                        <g key={`dir-${st.id}-${direction}`}>
                          <line
                            x1={sx}
                            y1={sy}
                            x2={bx}
                            y2={by}
                            stroke="#111827"
                            strokeWidth="1.9"
                            strokeLinecap="round"
                          />
                          {turns.map((turn) => {
                            let d: string;
                            const exitDir = resolveTurnExitDirection(
                              direction,
                              turn,
                              activeIncomingDirs,
                            );
                            const deltaSteps = getTurnDeltaSteps(direction, exitDir);
                            if (turn === 'S') {
                              const ex = cx + inV.x * EXIT_R + leftV.x * LANE_OFF;
                              const ey = cy + inV.y * EXIT_R + leftV.y * LANE_OFF;
                              d = `M ${bx} ${by} L ${ex} ${ey}`;
                            } else if (Math.abs(deltaSteps) === 2) {
                              if (turn === 'L') {
                                const qx = cx + outV.x * LANE_OFF + leftV.x * LANE_OFF;
                                const qy = cy + outV.y * LANE_OFF + leftV.y * LANE_OFF;
                                const ex = cx + leftV.x * EXIT_R + outV.x * LANE_OFF;
                                const ey = cy + leftV.y * EXIT_R + outV.y * LANE_OFF;
                                d = `M ${bx} ${by} Q ${qx} ${qy} ${ex} ${ey}`;
                              } else {
                                const qx = cx + leftV.x * 2 + inV.x * LANE_OFF;
                                const qy = cy + leftV.y * 2 + inV.y * LANE_OFF;
                                const ex = cx + rightV.x * EXIT_R + inV.x * LANE_OFF;
                                const ey = cy + rightV.y * EXIT_R + inV.y * LANE_OFF;
                                d = `M ${bx} ${by} Q ${qx} ${qy} ${ex} ${ey}`;
                              }
                            } else {
                              // Skewed ±45 deg or ±135 deg: smooth C1 cubic Bezier aligning entry to exit LHT lane
                              const exitDeg = DIR_ANGLES_DEG[exitDir];
                              const exitOutV = vec(exitDeg);
                              const exitLeftV = { x: exitOutV.y, y: -exitOutV.x };
                              const exitBranchX = cx + exitOutV.x * BRANCH_R + exitLeftV.x * LANE_OFF;
                              const exitBranchY = cy + exitOutV.y * BRANCH_R + exitLeftV.y * LANE_OFF;
                              const ex = cx + exitOutV.x * EXIT_R + exitLeftV.x * LANE_OFF;
                              const ey = cy + exitOutV.y * EXIT_R + exitLeftV.y * LANE_OFF;
                              const dist = Math.hypot(exitBranchX - bx, exitBranchY - by);
                              const k =
                                Math.abs(deltaSteps) === 3
                                  ? Math.max(15, dist * 0.54)
                                  : Math.max(10, dist * 0.46);
                              const c1x = bx + inV.x * k;
                              const c1y = by + inV.y * k;
                              const c2x = exitBranchX - exitOutV.x * k;
                              const c2y = exitBranchY - exitOutV.y * k;
                              d = `M ${bx.toFixed(1)} ${by.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${exitBranchX.toFixed(1)} ${exitBranchY.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`;
                            }
                            return (
                              <path
                                key={`${direction}-${turn}`}
                                d={d}
                                fill="none"
                                stroke="#111827"
                                strokeWidth="1.9"
                                strokeLinecap="round"
                                markerEnd={`url(#${arrowMarkerId})`}
                              />
                            );
                          })}
                          <text
                            x={lx}
                            y={ly}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={labelText.length > 3 ? '8.3' : '9.5'}
                            fontWeight="700"
                            fill="#111827"
                            paintOrder="stroke"
                            stroke="#ffffff"
                            strokeWidth="2.8"
                          >
                            {labelText}
                          </text>
                        </g>
                      );
                    })
                  )}
                </>
              )}

              {/* Subtle 2B-3 Pedestrian Signal Groups line at bottom when detailed ped mode is ON */}
              {activePedSgs.length > 0 && (
                <text
                  x={cx}
                  y={cellTop + CELL_H - 9}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="600"
                  fill="#334155"
                >
                  Ped SG: {activePedSgs.map((p) => p.sgCode).join(', ')}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
