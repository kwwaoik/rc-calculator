import type {
  ArmFlowBalance,
  CriticalPathEdgeSummary,
  EngineeringAlert,
  LaneGroup,
  LaneResult,
  PedestrianResult,
  ProjectMeta,
  ScenarioData,
  ScenarioResult,
  StageResult,
} from '../types/rc';
import {
  getLaneStageConflict,
  getLaneStageIds,
  getLaneTimingSpec,
  getStageDisplayIntergreen,
  groupConsecutiveStageRuns,
  isIndicativeOnlyLane,
  resolveAllMovementsPhasing,
  resolveControllingPedStageDuration,
  resolvePedCrossingPhasing,
  resolveStageTimingParts,
  type StageRun,
} from './stageTiming';

export function isStraightOnlyLane(lane: Pick<LaneGroup, 'allowedTurns'>): boolean {
  return !lane.allowedTurns.includes('L') && !lane.allowedTurns.includes('R');
}

export function getNearsideDeduction(nearside: LaneGroup['nearside']): number {
  if (nearside === 'N') return 140;
  if (nearside === 'NN') return 280;
  return 0;
}

export function computeLaneSaturationFlow(
  lane: LaneGroup,
  cycleTimeSec: number,
  options: ScenarioData['advancedOptions'],
): {
  straightAheadSatFlow: number;
  gradientDeduction: number;
  nearsideDeduction: number;
  opposingDeduction: number;
  flareCapPcu: number | null;
  totalFlow: number;
  turningProportion: number;
  satFlow: number;
  revisedSatFlow: number;
  y: number;
} {
  const n = Math.max(0, lane.numLanes);
  const w = Math.max(0, lane.laneWidthM);
  const nearsideDeduction = getNearsideDeduction(lane.nearside);
  const gradientDeduction =
    options.enableGradient && lane.uphillGradientPct > 0
      ? 42 * n * lane.uphillGradientPct
      : 0;

  const straightAheadSatFlow =
    n > 0 && w > 0
      ? Math.max(0, n * (2080 + 100 * (w - 3.25)) - nearsideDeduction - gradientDeduction)
      : 0;

  const flareCapPcu =
    lane.flareLengthM > 0 && cycleTimeSec > 0
      ? (lane.flareLengthM / 6) * (3600 / cycleTimeSec)
      : null;

  const totalFlow = Math.max(0, lane.flowLeft) + Math.max(0, lane.flowStraight) + Math.max(0, lane.flowRight);

  let turningProportion = 0;
  if (totalFlow > 0) {
    turningProportion = (Math.max(0, lane.flowLeft) + Math.max(0, lane.flowRight)) / totalFlow;
  } else if (lane.allowedTurns.length > 0 && !lane.allowedTurns.includes('S')) {
    turningProportion = 1;
  }

  const opposingDeduction = lane.opposing ? 230 * n : 0;
  const turningFactor =
    turningProportion > 0
      ? 1 + (1.5 * turningProportion) / Math.max(lane.turningRadiusM, 0.01)
      : 1;

  const satFlow =
    straightAheadSatFlow > 0
      ? Math.max(0, (straightAheadSatFlow - opposingDeduction) / turningFactor)
      : 0;

  const revisedSatFlow = satFlow > 0 ? Math.max(0, satFlow + (lane.shareEffectPcu || 0)) : 0;
  const y = totalFlow > 0 && revisedSatFlow > 0 ? totalFlow / revisedSatFlow : 0;

  return {
    straightAheadSatFlow,
    gradientDeduction,
    nearsideDeduction,
    opposingDeduction,
    flareCapPcu,
    totalFlow,
    turningProportion,
    satFlow,
    revisedSatFlow,
    y,
  };
}

export function calculateScenario(
  scenario: ScenarioData,
  meta?: Partial<ProjectMeta>,
): ScenarioResult {
  const rawC = scenario.cycleTimeSec || 0;
  const C = Math.max(0, rawC);
  const options = scenario.advancedOptions;
  const pcuFactorUsed = options.enableCustomPcuFactor
    ? Math.max(0.5, options.pcuFactor || 1.2)
    : 1.2;

  // Step 1: Base saturation flows and y factors per lane group
  const preLanes = scenario.laneGroups.map((lane) => {
    const base = computeLaneSaturationFlow(lane, C, options);
    return { lane, ...base };
  });

  // Step 2: Resolve lane timing specs (multi-stage + movement LS/ECO) and Critical Path Method (CPM)
  const laneTimingMap = new Map<
    string,
    {
      stageIds: string[];
      lsSec: number;
      ecoSec: number;
      laneI: number;
      runs: StageRun[];
    }
  >();
  for (const pl of preLanes) {
    const spec = getLaneTimingSpec(pl.lane, scenario);
    laneTimingMap.set(pl.lane.id, {
      stageIds: spec.stageIds,
      lsSec: spec.lsSec,
      ecoSec: spec.ecoSec,
      laneI: spec.intergreenSec,
      runs: groupConsecutiveStageRuns(spec.stageIds, scenario.stages),
    });
  }

  const indicativeOnlyLaneIds = new Set(
    preLanes.filter((pl) => isIndicativeOnlyLane(pl.lane, scenario)).map((pl) => pl.lane.id),
  );
  const resolvedAllMvs = resolveAllMovementsPhasing(scenario);

  const stageBaseIntergreenMap = new Map<string, number>();
  const pedDurationMap = new Map<string, number>();
  const pedControllingMap = new Map<string, string | undefined>();
  const pedControllingIdsMap = new Map<string, string[]>();
  for (const stage of scenario.stages) {
    if (stage.type === 'pedestrian') {
      const parts = resolveStageTimingParts(stage);
      const ctrl = resolveControllingPedStageDuration(stage, scenario);
      stageBaseIntergreenMap.set(stage.id, parts.intergreenSec);
      pedDurationMap.set(stage.id, ctrl.durationSec);
      pedControllingMap.set(stage.id, ctrl.controllingSgLabel);
      pedControllingIdsMap.set(stage.id, ctrl.controllingCrossingIds);
    } else {
      const disp = getStageDisplayIntergreen(stage, scenario);
      stageBaseIntergreenMap.set(stage.id, disp.intergreenSec);
    }
  }

  interface CpmEdge {
    stageIndices: number[];
    y: number;
    edgeI: number;
    lost: number;
    totalInt: number;
    isPed: boolean;
    isAllCycle?: boolean;
    stageId?: string;
    laneIds: string[];
    laneLabel: string;
    pedCrossingIds?: string[];
    isFloorLocked?: boolean;
    governedBy?: string;
  }

  const numStages = scenario.stages.length;
  const evalC = C > 0 ? C : 120;
  const singleEdgeByStage = new Map<number, CpmEdge>();
  const allEdges: CpmEdge[] = [];

  for (let u = 0; u < numStages; u++) {
    const stage = scenario.stages[u];
    if (stage.type === 'pedestrian') {
      const pedDur = pedDurationMap.get(stage.id) ?? 0;
      const pedCtrlSg = pedControllingMap.get(stage.id);
      const pedCtrlIds = pedControllingIdsMap.get(stage.id) ?? [];
      const edge: CpmEdge = {
        stageIndices: [u],
        y: 0,
        edgeI: pedDur,
        lost: pedDur,
        totalInt: pedDur,
        isPed: true,
        stageId: stage.id,
        laneIds: [],
        laneLabel: pedCtrlSg ? `Ped ${pedCtrlSg}` : stage.label,
        pedCrossingIds: pedCtrlIds.length > 0 ? pedCtrlIds : undefined,
      };
      singleEdgeByStage.set(u, edge);
      allEdges.push(edge);
      continue;
    }

    // Single-stage lanes running in stage u (plus proportional fallback for truly separated split lanes)
    // Indicative-only arrow pocket lanes (opposing early cut-off) are excluded from CPM Critical y edges.
    let bestY = 0;
    let bestI = stageBaseIntergreenMap.get(stage.id) ?? 5;
    let bestScore = -1;
    for (const pl of preLanes) {
      if (indicativeOnlyLaneIds.has(pl.lane.id)) continue;
      const lt = laneTimingMap.get(pl.lane.id)!;
      const isSingleHere =
        lt.runs.length === 1 &&
        !lt.runs[0].isAllCycle &&
        lt.runs[0].stageIndices.length === 1 &&
        lt.runs[0].stageIndices[0] === u;
      const isSplitHere =
        lt.runs.length > 1 && lt.runs.some((r) => r.stageIndices.includes(u));
      if (!isSingleHere && !isSplitHere) continue;
      const effY = isSplitHere ? pl.y / lt.runs.length : pl.y;
      if (effY <= 0) continue;
      const score = (effY * evalC) / 0.9 + Math.max(0, lt.laneI - 1);
      if (score > bestScore) {
        bestScore = score;
        bestY = effY;
        bestI = lt.laneI;
      }
    }

    const matchedLaneIds: string[] = [];
    const matchedLaneLabels: string[] = [];
    if (bestScore >= 0) {
      for (const pl of preLanes) {
        if (indicativeOnlyLaneIds.has(pl.lane.id)) continue;
        const lt = laneTimingMap.get(pl.lane.id)!;
        const isSingleHere =
          lt.runs.length === 1 &&
          !lt.runs[0].isAllCycle &&
          lt.runs[0].stageIndices.length === 1 &&
          lt.runs[0].stageIndices[0] === u;
        const isSplitHere =
          lt.runs.length > 1 && lt.runs.some((r) => r.stageIndices.includes(u));
        if (!isSingleHere && !isSplitHere) continue;
        const effY = isSplitHere ? pl.y / lt.runs.length : pl.y;
        if (Math.abs(effY - bestY) < 1e-7 && lt.laneI === bestI) {
          matchedLaneIds.push(pl.lane.id);
          matchedLaneLabels.push(pl.lane.label);
        }
      }
    }

    const edgeI = bestScore >= 0 ? bestI : (stageBaseIntergreenMap.get(stage.id) ?? 5);
    const lost = Math.max(0, edgeI - 1);
    const edge: CpmEdge = {
      stageIndices: [u],
      y: bestY,
      edgeI,
      lost,
      totalInt: edgeI,
      isPed: false,
      stageId: stage.id,
      laneIds: matchedLaneIds,
      laneLabel: matchedLaneLabels.join('/'),
    };
    singleEdgeByStage.set(u, edge);
    allEdges.push(edge);
  }

  // Multi-stage continuous edges (both linear [u..v] and cyclic wrap-around [e.g. C -> A])
  const multiArcMap = new Map<
    string,
    {
      stageIndices: number[];
      bestY: number;
      bestI: number;
      bestScore: number;
      laneIds: string[];
      laneLabels: string[];
    }
  >();
  let allCycleBestY = -1;
  const allCycleLaneIds: string[] = [];
  const allCycleLaneLabels: string[] = [];

  for (const pl of preLanes) {
    if (indicativeOnlyLaneIds.has(pl.lane.id)) continue;
    const lt = laneTimingMap.get(pl.lane.id)!;
    if (lt.runs.length !== 1) continue;
    const run = lt.runs[0];
    if (run.isAllCycle) {
      if (pl.y > allCycleBestY + 1e-7) {
        allCycleBestY = pl.y;
        allCycleLaneIds.length = 0;
        allCycleLaneLabels.length = 0;
        allCycleLaneIds.push(pl.lane.id);
        allCycleLaneLabels.push(pl.lane.label);
      } else if (Math.abs(pl.y - allCycleBestY) < 1e-7) {
        allCycleLaneIds.push(pl.lane.id);
        allCycleLaneLabels.push(pl.lane.label);
      }
      continue;
    }
    if (run.stageIndices.length < 2) continue;

    const arcKey = run.stageIndices.join(',');
    const score = (pl.y * evalC) / 0.9 + Math.max(0, lt.laneI - 1);
    const existing = multiArcMap.get(arcKey);
    if (!existing) {
      multiArcMap.set(arcKey, {
        stageIndices: run.stageIndices,
        bestY: pl.y,
        bestI: lt.laneI,
        bestScore: score,
        laneIds: [pl.lane.id],
        laneLabels: [pl.lane.label],
      });
    } else if (score > existing.bestScore + 1e-9) {
      existing.bestY = pl.y;
      existing.bestI = lt.laneI;
      existing.bestScore = score;
      existing.laneIds = [pl.lane.id];
      existing.laneLabels = [pl.lane.label];
    } else if (Math.abs(pl.y - existing.bestY) < 1e-7 && lt.laneI === existing.bestI) {
      existing.laneIds.push(pl.lane.id);
      existing.laneLabels.push(pl.lane.label);
    }
  }

  for (const arc of multiArcMap.values()) {
    const lost = Math.max(0, arc.bestI - 1);
    allEdges.push({
      stageIndices: arc.stageIndices,
      y: arc.bestY,
      edgeI: arc.bestI,
      lost,
      totalInt: arc.bestI,
      isPed: false,
      laneIds: arc.laneIds,
      laneLabel: arc.laneLabels.join('/'),
    });
  }

  if (allCycleBestY >= 0 && numStages > 0) {
    allEdges.push({
      stageIndices: Array.from({ length: numStages }, (_, i) => i),
      y: allCycleBestY,
      edgeI: 0,
      lost: 0,
      totalInt: 0,
      isPed: false,
      isAllCycle: true,
      laneIds: allCycleLaneIds,
      laneLabel: allCycleLaneLabels.join('/'),
    });
  }

  // P1.3: Floor constraints (TPDM Vol. 4 Cl. 2.3.2.7 G_min=5s + Cl. 2.4.7.2/2.4.9/3.2.5.4 parallel ped min window)
  const enforceMinStageGreens = options.enforceMinStageGreens !== false;
  const minVehActualGreenSec = Math.max(0, options.minVehicleActualGreenSec ?? 5);
  if (enforceMinStageGreens && C > 0 && numStages > 0) {
    const floorEdgeByKey = new Map<string, CpmEdge>();
    const upsertFloorEdge = (key: string, cand: CpmEdge) => {
      const prev = floorEdgeByKey.get(key);
      if (!prev || cand.lost > prev.lost) {
        floorEdgeByKey.set(key, cand);
      }
    };

    for (let u = 0; u < numStages; u++) {
      const st = scenario.stages[u];
      const sEdge = singleEdgeByStage.get(u);
      const hasIndicativeOnStage = resolvedAllMvs.some(
        (m) => m.signalType === 'indicative-eco' && m.stageIds.includes(st.id),
      );
      if (
        !st ||
        st.type !== 'vehicle' ||
        !sEdge ||
        (sEdge.y <= 0 && !hasIndicativeOnStage) ||
        minVehActualGreenSec <= 0
      ) {
        continue;
      }
      const floorW = minVehActualGreenSec + sEdge.edgeI;
      const label =
        sEdge.y > 0
          ? `G_min (${minVehActualGreenSec}s)`
          : `Early Cut-Off G_min (${minVehActualGreenSec}s)`;
      upsertFloorEdge(`${u}`, {
        stageIndices: [u],
        y: 0,
        edgeI: floorW,
        lost: floorW,
        totalInt: floorW,
        isPed: false,
        stageId: st.id,
        laneIds: [],
        laneLabel: label,
        isFloorLocked: true,
        governedBy: label,
      });
    }

    if (options.enableDetailedPedPhases) {
      for (const ped of scenario.pedestrianCrossings) {
        const resolved = resolvePedCrossingPhasing(ped, scenario.stages);
        if (resolved.isAllStage || resolved.runs.length !== 1) continue;
        const run = resolved.runs[0];
        if (!run.stageIndices.every((idx) => scenario.stages[idx]?.type === 'vehicle')) {
          continue;
        }
        const floorW = resolved.minRequiredWindowSec;
        if (floorW <= 0) continue;
        const label = `Ped SG ${resolved.sgCode} (min ${floorW}s)`;
        upsertFloorEdge(run.stageIndices.join(','), {
          stageIndices: run.stageIndices,
          y: 0,
          edgeI: floorW,
          lost: floorW,
          totalInt: floorW,
          isPed: true,
          stageId: run.stageIndices.length === 1 ? scenario.stages[run.stageIndices[0]]?.id : undefined,
          laneIds: [],
          laneLabel: label,
          pedCrossingIds: [ped.id],
          isFloorLocked: true,
          governedBy: label,
        });
      }
    }

    for (const fe of floorEdgeByKey.values()) {
      allEdges.push(fe);
    }
  }

  interface CpmPath {
    edges: CpmEdge[];
    sumY: number;
    lostTime: number;
    totalInt: number;
  }

  let criticalPath: CpmPath = { edges: [], sumY: 0, lostTime: 0, totalInt: 0 };
  if (numStages > 0) {
    const pathSeverity = (
      p: CpmPath,
    ): { overloaded: boolean; ratio: number; sumY: number; lost: number } => {
      const denom = 1 - p.lostTime / Math.max(1, evalC);
      if (denom <= 0) {
        // When L >= C, rank deterministically with finite overload score so real-flow + larger L win cleanly
        return {
          overloaded: true,
          ratio: 1e6 + p.sumY * evalC + p.lostTime,
          sumY: p.sumY,
          lost: p.lostTime,
        };
      }
      if (p.sumY <= 0) return { overloaded: false, ratio: 0, sumY: 0, lost: p.lostTime };
      return { overloaded: false, ratio: p.sumY / denom, sumY: p.sumY, lost: p.lostTime };
    };

    const isWorsePath = (cand: CpmPath, best: CpmPath): boolean => {
      const a = pathSeverity(cand);
      const b = pathSeverity(best);
      if (a.overloaded !== b.overloaded) return a.overloaded;
      if (a.ratio !== b.ratio) return a.ratio > b.ratio;
      if (a.sumY !== b.sumY) return a.sumY > b.sumY;
      return a.lost > b.lost;
    };

    let hasAnyCandidate = false;
    for (let cut = 0; cut < numStages; cut++) {
      const seq = Array.from({ length: numStages }, (_, pos) => (cut + pos) % numStages);
      const outEdges = new Map<number, Array<{ endPos: number; edge: CpmEdge }>>();

      for (const e of allEdges) {
        const len = e.stageIndices.length;
        if (len === 0 || len > numStages) continue;
        for (let pos = 0; pos + len <= numStages; pos++) {
          let matches = true;
          for (let d = 0; d < len; d++) {
            if (e.stageIndices[d] !== seq[pos + d]) {
              matches = false;
              break;
            }
          }
          if (matches) {
            const list = outEdges.get(pos) ?? [];
            list.push({ endPos: pos + len, edge: e });
            outEdges.set(pos, list);
          }
        }
      }

      const pathsByNode: CpmPath[][] = Array.from({ length: numStages + 1 }, () => []);
      pathsByNode[0] = [{ edges: [], sumY: 0, lostTime: 0, totalInt: 0 }];
      for (let pos = 0; pos < numStages; pos++) {
        const edgesFromPos = outEdges.get(pos) ?? [];
        for (const cur of pathsByNode[pos]) {
          for (const item of edgesFromPos) {
            const e = item.edge;
            pathsByNode[item.endPos].push({
              edges: [...cur.edges, e],
              sumY: cur.sumY + e.y,
              lostTime: cur.lostTime + e.lost,
              totalInt: cur.totalInt + e.totalInt,
            });
          }
        }
      }

      for (const cand of pathsByNode[numStages]) {
        if (!hasAnyCandidate || isWorsePath(cand, criticalPath)) {
          criticalPath = cand;
          hasAnyCandidate = true;
        }
      }
    }
  }

  const stageControllingIntergreenMap = new Map<string, number>();
  const stageCriticalYMap = new Map<string, number>();
  const stageCriticalLabelMap = new Map<string, string>();
  const stageFloorLockMap = new Map<string, { floorWindowSec: number; governedBy: string }>();

  for (let u = 0; u < numStages; u++) {
    const stage = scenario.stages[u];
    const singleEdge = singleEdgeByStage.get(u);
    stageCriticalYMap.set(stage.id, stage.type === 'vehicle' ? (singleEdge?.y ?? 0) : 0);
    stageControllingIntergreenMap.set(
      stage.id,
      singleEdge?.edgeI ?? stageBaseIntergreenMap.get(stage.id) ?? 5,
    );
    if (singleEdge?.laneLabel) {
      stageCriticalLabelMap.set(stage.id, singleEdge.laneLabel);
    }
  }

  const vehicleStages = scenario.stages.filter((s) => s.type === 'vehicle');
  const activeVehicleStages = vehicleStages.filter(
    (s) =>
      (stageCriticalYMap.get(s.id) ?? 0) > 0 ||
      preLanes.some((pl) => (laneTimingMap.get(pl.lane.id)?.stageIds ?? []).includes(s.id) && pl.y > 0),
  );
  const numVehicleStages =
    activeVehicleStages.length > 0 ? activeVehicleStages.length : vehicleStages.length;

  const totalIntergreenAndPedSec = criticalPath.totalInt;
  const lostTimeSec = criticalPath.lostTime;
  const sumY = criticalPath.sumY;

  const totalFlowPcu = preLanes.reduce((acc, l) => acc + l.totalFlow, 0);
  const totalDemandPcu = scenario.arms.reduce(
    (acc, arm) => acc + arm.movements.reduce((mAcc, m) => mAcc + Math.max(0, m.flowPcu || 0), 0),
    0,
  );

  // Step 3: Cycle & Reserve Capacity metrics (TPDM Cl. 2.4.6 & 2.4.9)
  const coSec = sumY < 1 ? (1.5 * lostTimeSec + 5) / (1 - sumY) : Number.POSITIVE_INFINITY;
  const cmSec = sumY < 1 ? lostTimeSec / (1 - sumY) : Number.POSITIVE_INFINITY;
  const cpSec = sumY < 0.9 ? (0.9 * lostTimeSec) / (0.9 - sumY) : Number.POSITIVE_INFINITY;

  const cMaxSec = options.enableCustomCmax ? Math.max(30, options.cMaxSec || 120) : 120;
  const yUlt =
    cMaxSec === 120 ? 0.9 - 0.0075 * lostTimeSec : 0.9 * (1 - lostTimeSec / cMaxSec);
  const rcUltPct = sumY > 0 ? ((yUlt - sumY) / sumY) * 100 : 0;

  const yMax = C > 0 ? 1 - lostTimeSec / C : 0;
  const rcCyclePct = sumY > 0 && C > 0 ? ((0.9 * yMax - sumY) / sumY) * 100 : 0;
  const xOptimum = (2 * sumY) / (1 + sumY);

  // Step 4: Auto-allocated green per stage (CPM-aware with floor locks & largest-remainder cycle closure)
  const availableEffectiveGreen = C > 0 ? Math.max(0, C - lostTimeSec) : 0;
  const rawReqStageGreen = new Map<string, number>();
  const autoStageGreenMap = new Map<string, number>();

  const allocateLargestRemainder = (
    items: Array<{ idx: number; raw: number; minVal: number }>,
    targetSum: number,
  ): number[] => {
    const alloc = items.map((it) => (it.raw > 0 ? Math.max(it.minVal, Math.round(it.raw)) : 0));
    if (items.length === 0) return alloc;
    let diff = Math.round(targetSum) - alloc.reduce((a, b) => a + b, 0);
    let guard = 0;
    while (diff !== 0 && guard < 200) {
      guard++;
      if (diff > 0) {
        let bestPos = 0;
        let bestRes = -Infinity;
        for (let i = 0; i < items.length; i++) {
          const res = items[i].raw - alloc[i];
          if (res > bestRes) {
            bestRes = res;
            bestPos = i;
          }
        }
        alloc[bestPos] += 1;
        diff--;
      } else {
        let bestPos = -1;
        let worstRes = Infinity;
        for (let i = 0; i < items.length; i++) {
          if (alloc[i] <= items[i].minVal) continue;
          const res = items[i].raw - alloc[i];
          if (res < worstRes) {
            worstRes = res;
            bestPos = i;
          }
        }
        if (bestPos < 0) break;
        alloc[bestPos] -= 1;
        diff++;
      }
    }
    return alloc;
  };

  // Apply floor-locked CPM edges first
  for (const e of criticalPath.edges) {
    if (!e.isFloorLocked) continue;
    if (e.stageIndices.length === 1) {
      const st = scenario.stages[e.stageIndices[0]];
      if (st && st.type === 'vehicle') {
        const ctrlI = singleEdgeByStage.get(e.stageIndices[0])?.edgeI ?? stageBaseIntergreenMap.get(st.id) ?? 5;
        const floorAct = Math.max(0, e.lost - ctrlI);
        const floorEff = floorAct > 0 ? floorAct + 1 : 0;
        stageFloorLockMap.set(st.id, {
          floorWindowSec: Math.max(e.lost, floorAct + ctrlI),
          governedBy: e.governedBy ?? e.laneLabel,
        });
        stageControllingIntergreenMap.set(st.id, ctrlI);
        rawReqStageGreen.set(st.id, floorEff);
        autoStageGreenMap.set(st.id, floorEff);
      }
    } else {
      let pedInside = 0;
      let ctrlLostInside = 0;
      const subVehIndices: number[] = [];
      for (const k of e.stageIndices) {
        const subSt = scenario.stages[k];
        if (!subSt) continue;
        if (subSt.type === 'pedestrian') {
          pedInside += pedDurationMap.get(subSt.id) ?? 0;
        } else {
          subVehIndices.push(k);
          const sI = singleEdgeByStage.get(k)?.edgeI ?? stageBaseIntergreenMap.get(subSt.id) ?? 5;
          ctrlLostInside += Math.max(0, sI - 1);
        }
      }
      if (subVehIndices.length > 0) {
        const subEffPool = Math.max(subVehIndices.length, e.lost - pedInside - ctrlLostInside);
        const subWeights = subVehIndices.map((k) => Math.max(0, singleEdgeByStage.get(k)?.y ?? 0));
        const subWeightSum = subWeights.reduce((a, b) => a + b, 0);
        const subItems = subVehIndices.map((k, sIdx) => ({
          idx: k,
          raw:
            subWeightSum > 0
              ? (subWeights[sIdx] / subWeightSum) * subEffPool
              : subEffPool / subVehIndices.length,
          minVal: 1,
        }));
        const subAllocs = allocateLargestRemainder(subItems, subEffPool);
        subVehIndices.forEach((k, sIdx) => {
          const subSt = scenario.stages[k];
          const sI = singleEdgeByStage.get(k)?.edgeI ?? stageBaseIntergreenMap.get(subSt.id) ?? 5;
          const actG = Math.max(0, subAllocs[sIdx] - 1);
          stageFloorLockMap.set(subSt.id, {
            floorWindowSec: actG + sI,
            governedBy: e.governedBy ?? e.laneLabel,
          });
          stageControllingIntergreenMap.set(subSt.id, sI);
          rawReqStageGreen.set(subSt.id, subItems[sIdx].raw);
          autoStageGreenMap.set(subSt.id, subAllocs[sIdx]);
        });
      }
    }
  }

  const critVehEdges = criticalPath.edges.filter((e) => !e.isPed && !e.isFloorLocked && e.y > 0);
  if (critVehEdges.length > 0 && sumY > 0) {
    const edgeItems = critVehEdges.map((e, idx) => ({
      idx,
      raw: (e.y / sumY) * availableEffectiveGreen,
      minVal: 1,
    }));
    const edgeAllocs = allocateLargestRemainder(edgeItems, availableEffectiveGreen);

    critVehEdges.forEach((e, idx) => {
      const edgeEff = edgeAllocs[idx];
      const edgeRaw = edgeItems[idx].raw;
      const edgeWindow = edgeEff > 0 ? edgeEff + e.lost : e.edgeI;

      if (e.stageIndices.length === 1) {
        const st = scenario.stages[e.stageIndices[0]];
        if (st && st.type === 'vehicle') {
          stageControllingIntergreenMap.set(st.id, e.edgeI);
          stageCriticalYMap.set(st.id, e.y);
          if (e.laneLabel) stageCriticalLabelMap.set(st.id, e.laneLabel);
          rawReqStageGreen.set(st.id, edgeRaw);
          autoStageGreenMap.set(st.id, edgeEff);
        }
      } else {
        // Split multi-stage edge window (linear, wrap-around, or all-cycle) across its sub-stages
        let pedInside = 0;
        let baseLostInside = 0;
        const subVehIndices: number[] = [];
        for (const k of e.stageIndices) {
          const subSt = scenario.stages[k];
          if (!subSt) continue;
          if (subSt.type === 'pedestrian') {
            pedInside += pedDurationMap.get(subSt.id) ?? 0;
          } else {
            subVehIndices.push(k);
            const bI = singleEdgeByStage.get(k)?.edgeI ?? stageBaseIntergreenMap.get(subSt.id) ?? 5;
            baseLostInside += Math.max(0, bI - 1);
          }
        }
        if (subVehIndices.length > 0) {
          const subEffPool = e.isAllCycle
            ? Math.max(subVehIndices.length, C - baseLostInside)
            : Math.max(subVehIndices.length, edgeWindow - pedInside - baseLostInside);
          const allHavePositiveSingleY = subVehIndices.every(
            (k) => (singleEdgeByStage.get(k)?.y ?? 0) > 0,
          );
          let subItems: Array<{ idx: number; raw: number; minVal: number }>;
          if (allHavePositiveSingleY) {
            const subWeights = subVehIndices.map((k) => singleEdgeByStage.get(k)!.y);
            const subWeightSum = subWeights.reduce((a, b) => a + b, 0);
            subItems = subVehIndices.map((k, sIdx) => ({
              idx: k,
              raw: (subWeights[sIdx] / subWeightSum) * subEffPool,
              minVal: 1,
            }));
          } else {
            const posIndices = subVehIndices.filter(
              (k) => (singleEdgeByStage.get(k)?.y ?? 0) > 0,
            );
            const zeroIndices = subVehIndices.filter(
              (k) => (singleEdgeByStage.get(k)?.y ?? 0) <= 0,
            );
            if (posIndices.length > 0 && zeroIndices.length > 0) {
              const rawFloorEff = enforceMinStageGreens
                ? Math.max(1, minVehActualGreenSec + 1)
                : 1;
              const zeroTarget = Math.max(
                1,
                Math.min(rawFloorEff, Math.floor(subEffPool / subVehIndices.length)),
              );
              const remPool = Math.max(
                posIndices.length,
                subEffPool - zeroIndices.length * zeroTarget,
              );
              const posWeights = posIndices.map((k) => singleEdgeByStage.get(k)!.y);
              const posWeightSum = posWeights.reduce((a, b) => a + b, 0);
              subItems = subVehIndices.map((k) => {
                const kY = singleEdgeByStage.get(k)?.y ?? 0;
                if (kY <= 0) {
                  return { idx: k, raw: zeroTarget, minVal: zeroTarget };
                }
                return {
                  idx: k,
                  raw:
                    posWeightSum > 0
                      ? (kY / posWeightSum) * remPool
                      : remPool / posIndices.length,
                  minVal: 1,
                };
              });
            } else {
              const reqs = subVehIndices.map(
                (k) => ((singleEdgeByStage.get(k)?.y ?? 0) * evalC) / 0.9,
              );
              const reqSum = reqs.reduce((a, b) => a + b, 0);
              let subRaws: number[];
              if (reqSum < subEffPool) {
                const extraEach = (subEffPool - reqSum) / subVehIndices.length;
                subRaws = reqs.map((rq) => Math.max(1, rq + extraEach));
              } else {
                subRaws = reqs.map((rq) =>
                  reqSum > 0
                    ? (Math.max(rq, 1e-4) / reqSum) * subEffPool
                    : subEffPool / subVehIndices.length,
                );
              }
              subItems = subVehIndices.map((k, sIdx) => ({
                idx: k,
                raw: subRaws[sIdx],
                minVal: 1,
              }));
            }
          }
          const subAllocs = allocateLargestRemainder(subItems, subEffPool);
          subVehIndices.forEach((k, sIdx) => {
            const subSt = scenario.stages[k];
            rawReqStageGreen.set(subSt.id, subItems[sIdx].raw);
            autoStageGreenMap.set(subSt.id, subAllocs[sIdx]);
          });
        }
      }
    });
  }

  // Zero out unused vehicle stages cleanly
  for (const stage of vehicleStages) {
    if (!rawReqStageGreen.has(stage.id)) rawReqStageGreen.set(stage.id, 0);
    if (!autoStageGreenMap.has(stage.id)) autoStageGreenMap.set(stage.id, 0);
  }

  // Resolve final stage effective greens & stage windows [W_0 .. W_{n-1}]
  const stageEffectiveGreenMap = new Map<string, number>();
  const stageWindowByIndex: number[] = new Array(numStages).fill(0);
  const stageResults: StageResult[] = scenario.stages.map((stage, sIdx) => {
    const baseI = stageBaseIntergreenMap.get(stage.id) ?? Math.max(0, stage.intergreenSec || 0);
    const ctrlI = stageControllingIntergreenMap.get(stage.id) ?? baseI;
    if (stage.type !== 'vehicle') {
      const pedDur = pedDurationMap.get(stage.id) ?? baseI;
      stageEffectiveGreenMap.set(stage.id, 0);
      stageWindowByIndex[sIdx] = pedDur;
      return {
        stageId: stage.id,
        label: stage.label,
        type: stage.type,
        intergreenTotalSec: pedDur,
        controllingIntergreenSec: baseI,
        controlledByPedSg: pedControllingMap.get(stage.id),
        criticalY: 0,
        requiredGreenSec: 0,
        autoEffectiveGreenSec: 0,
        effectiveGreenSec: 0,
        actualGreenSec: 0,
        isManualGreen: false,
        stageWindowSec: pedDur,
      };
    }

    const floorLock = stageFloorLockMap.get(stage.id);
    const critY = floorLock ? 0 : (stageCriticalYMap.get(stage.id) ?? 0);
    const reqGreen = rawReqStageGreen.get(stage.id) ?? 0;
    const autoGreen = autoStageGreenMap.get(stage.id) ?? 0;
    const isManual = stage.manualGreenSec !== undefined;
    const isFloorLocked = Boolean(floorLock) && !isManual;
    const effectiveGreen = isManual ? Math.max(0, stage.manualGreenSec ?? 0) : autoGreen;
    stageEffectiveGreenMap.set(stage.id, effectiveGreen);

    // Envelope check applies only when a single-stage lane is explicitly tuned via manualGreenSec or greenOffsetSec
    const lanesInStage = preLanes.filter((l) => {
      const lt = laneTimingMap.get(l.lane.id);
      return lt && lt.stageIds.length === 1 && lt.stageIds[0] === stage.id;
    });
    let envelopeEffectiveGreen = effectiveGreen;
    if (!isManual && !isFloorLocked && lanesInStage.length > 0 && lanesInStage.every((l) => l.lane.manualGreenSec !== undefined)) {
      envelopeEffectiveGreen = Math.max(...lanesInStage.map((l) => l.lane.manualGreenSec ?? 0));
    } else if (!isFloorLocked && lanesInStage.length > 0) {
      const hasCustomOffsetOrManual = lanesInStage.some(
        (l) => l.lane.manualGreenSec !== undefined || (l.lane.greenOffsetSec || 0) !== 0,
      );
      if (hasCustomOffsetOrManual) {
        const laneGreens = lanesInStage.map((l) =>
          l.lane.manualGreenSec !== undefined
            ? l.lane.manualGreenSec
            : Math.max(0, effectiveGreen + (l.lane.greenOffsetSec || 0)),
        );
        envelopeEffectiveGreen = Math.max(effectiveGreen, ...laneGreens);
      }
    }

    const actualGreen =
      isFloorLocked && floorLock
        ? Math.max(0, floorLock.floorWindowSec - ctrlI)
        : envelopeEffectiveGreen > 0
          ? Math.max(0, envelopeEffectiveGreen - 1)
          : 0;
    const windowSec =
      isFloorLocked && floorLock
        ? Math.max(floorLock.floorWindowSec, actualGreen + ctrlI)
        : actualGreen + ctrlI;
    stageWindowByIndex[sIdx] = windowSec;

    return {
      stageId: stage.id,
      label: stage.label,
      type: stage.type,
      intergreenTotalSec: ctrlI,
      controllingIntergreenSec: ctrlI,
      criticalY: critY,
      requiredGreenSec: reqGreen,
      autoEffectiveGreenSec: autoGreen,
      effectiveGreenSec: isFloorLocked ? (actualGreen > 0 ? actualGreen + 1 : 0) : envelopeEffectiveGreen,
      actualGreenSec: actualGreen,
      isManualGreen: isManual,
      stageWindowSec: windowSec,
      criticalLaneLabel: isFloorLocked ? floorLock?.governedBy : stageCriticalLabelMap.get(stage.id),
      governedBy: isFloorLocked ? floorLock?.governedBy : undefined,
      isFloorLocked,
    };
  });

  const allocatedCycleSumSec = stageWindowByIndex.reduce((acc, w) => acc + w, 0);
  const cycleBalanced =
    C <= 0
      ? scenario.stages.length === 0 && scenario.laneGroups.length === 0
      : Math.abs(allocatedCycleSumSec - C) < 0.01;

  const criticalLaneIdSet = new Set<string>();
  for (const e of criticalPath.edges) {
    if (e.isPed || e.isFloorLocked || e.y <= 0) continue;
    for (const lid of e.laneIds) criticalLaneIdSet.add(lid);
  }

  // Step 5: Per-lane results (Degree of Saturation, Webster Delay/Queue, Corrected Akcelik Delay/Queue)
  const akcelikT = options.akcelikFlowPeriodHr > 0 ? options.akcelikFlowPeriodHr : 0.5;
  const laneResults: LaneResult[] = preLanes.map((item) => {
    const { lane, straightAheadSatFlow, gradientDeduction, nearsideDeduction, opposingDeduction, flareCapPcu, totalFlow, turningProportion, satFlow, revisedSatFlow, y } = item;

    const lt = laneTimingMap.get(lane.id);
    const laneStageIds = lt?.stageIds ?? [lane.stageId];
    const laneI = lt?.laneI ?? 5;
    const runs = lt?.runs ?? [];

    const isCriticalInStage = y > 0 && criticalLaneIdSet.has(lane.id);
    const requiredGreenSec = sumY > 0 && y > 0 ? (y / sumY) * availableEffectiveGreen : 0;

    let effectiveGreenSec = 0;
    let actualGreenSec = 0;
    if (lane.manualGreenSec !== undefined) {
      effectiveGreenSec = Math.max(0, lane.manualGreenSec);
      actualGreenSec = effectiveGreenSec > 0 ? Math.max(0, effectiveGreenSec - 1) : 0;
    } else if (runs.length > 0) {
      let sumAct = 0;
      let sumEff = 0;
      for (const r of runs) {
        if (r.isAllCycle) {
          sumAct += C;
          sumEff += C;
          continue;
        }
        let winSum = 0;
        for (const k of r.stageIndices) {
          winSum += stageWindowByIndex[k] ?? 0;
        }
        const rAct = Math.max(0, winSum - laneI);
        const rEff = rAct > 0 ? rAct + 1 : 0;
        sumAct += rAct;
        sumEff += rEff;
      }
      effectiveGreenSec = Math.max(0, sumEff + (lane.greenOffsetSec || 0));
      actualGreenSec = sumEff > 0 ? Math.max(0, sumAct + (lane.greenOffsetSec || 0)) : 0;
    } else {
      const stageBaseGreen = stageEffectiveGreenMap.get(lane.stageId) ?? 0;
      effectiveGreenSec = Math.max(0, stageBaseGreen + (lane.greenOffsetSec || 0));
      actualGreenSec = effectiveGreenSec > 0 ? Math.max(0, effectiveGreenSec - 1) : 0;
    }

    const degreeOfSaturation =
      C > 0 && y > 0 && effectiveGreenSec > 0 ? (y * C) / effectiveGreenSec : 0;

    const lambda = C > 0 ? effectiveGreenSec / C : 0;
    const rEff = Math.max(0, C - effectiveGreenSec);
    const qVehPerSec = totalFlow / pcuFactorUsed / 3600;
    const sVehPerHr = revisedSatFlow / pcuFactorUsed;
    const sVehPerSec = sVehPerHr / 3600;
    const n = Math.max(1, lane.numLanes);

    // Webster delay & queue (TPDM Cl. 2.5.2)
    let websterDelaySec = 0;
    let websterAvgQueueVeh = 0;
    let websterQueueLenM = 0;
    if (C > 0 && totalFlow > 0 && effectiveGreenSec > 0 && degreeOfSaturation > 0 && degreeOfSaturation < 0.999) {
      const denomA = Math.max(1e-6, 2 * (1 - lambda * degreeOfSaturation));
      const A = Math.pow(1 - lambda, 2) / denomA;
      const B = Math.pow(degreeOfSaturation, 2) / (2 * (1 - degreeOfSaturation));
      const Ccorr =
        0.65 *
        Math.cbrt(C / (qVehPerSec * qVehPerSec)) *
        Math.pow(degreeOfSaturation, 2 + 5 * lambda);
      websterDelaySec = Math.max(0, C * A + B / qVehPerSec - Ccorr);
      websterAvgQueueVeh = Math.max(
        qVehPerSec * (rEff / 2 + websterDelaySec),
        qVehPerSec * rEff,
      );
      websterQueueLenM = (Math.ceil(Number(websterAvgQueueVeh.toFixed(9))) * 6) / n;
    }

    // Corrected Akcelik time-dependent delay & queue (TPDM Cl. 2.5.3)
    let akcelikOverflowVeh = 0;
    let akcelikDelaySec = 0;
    let akcelikAvgQueueVeh = 0;
    let akcelikQueueLenM = 0;
    if (C > 0 && totalFlow > 0 && effectiveGreenSec > 0 && sVehPerHr > 0) {
      const qCapVehHr = lambda * sVehPerHr;
      const Qt = qCapVehHr * akcelikT;
      const xPrime = 0.67 + (sVehPerSec * effectiveGreenSec) / 600;
      const Z = degreeOfSaturation - 1;
      if (degreeOfSaturation > xPrime && Qt > 0) {
        const inner = Math.max(0, Z * Z + (12 * (degreeOfSaturation - xPrime)) / Qt);
        akcelikOverflowVeh = Math.max(0, (Qt / 4) * (Z + Math.sqrt(inner)));
      }
      const uniformTerm = (C * Math.pow(1 - lambda, 2)) / Math.max(1e-4, 2 * (1 - Math.min(0.999, y)));
      const overflowTerm = qVehPerSec > 0 ? (akcelikOverflowVeh * degreeOfSaturation) / qVehPerSec : 0;
      akcelikDelaySec = Math.max(0, uniformTerm + overflowTerm);
      akcelikAvgQueueVeh = qVehPerSec * rEff + akcelikOverflowVeh;
      akcelikQueueLenM = (Math.ceil(Number(akcelikAvgQueueVeh.toFixed(9))) * 6) / n;
    }

    const delayModelUsed: LaneResult['delayModelUsed'] =
      degreeOfSaturation >= 0.9 ? 'akcelik' : 'webster';

    const activeDelaySec = delayModelUsed === 'akcelik' ? akcelikDelaySec : websterDelaySec;
    const activeAvgQueueVeh =
      delayModelUsed === 'akcelik' ? akcelikAvgQueueVeh : websterAvgQueueVeh;
    const activeQueueLenM = delayModelUsed === 'akcelik' ? akcelikQueueLenM : websterQueueLenM;

    const flareExceeded = flareCapPcu !== null && totalFlow > flareCapPcu + 1e-6;

    return {
      laneId: lane.id,
      armId: lane.armId,
      stageId: laneStageIds[0] ?? lane.stageId,
      stageIds: laneStageIds,
      intergreenSec: laneI,
      label: lane.label,
      straightAheadSatFlow,
      gradientDeduction,
      nearsideDeduction,
      opposingDeduction,
      flareCapPcu,
      flareExceeded,
      totalFlow,
      turningProportion,
      satFlow,
      revisedSatFlow,
      y,
      isCriticalInStage,
      requiredGreenSec,
      effectiveGreenSec,
      actualGreenSec,
      degreeOfSaturation,
      delayModelUsed,
      websterDelaySec,
      websterAvgQueueVeh,
      websterQueueLenM,
      akcelikDelaySec,
      akcelikOverflowVeh,
      akcelikAvgQueueVeh,
      akcelikQueueLenM,
      activeDelaySec,
      activeAvgQueueVeh,
      activeQueueLenM,
    };
  });

  const stageWindowMap = new Map<string, number>();
  scenario.stages.forEach((st, idx) => {
    if (st.type === 'pedestrian') {
      stageWindowMap.set(st.id, pedDurationMap.get(st.id) ?? 0);
    } else {
      const sr = stageResults[idx];
      const baseI = sr?.controllingIntergreenSec ?? stageBaseIntergreenMap.get(st.id) ?? 5;
      stageWindowMap.set(st.id, Math.max(0, sr?.actualGreenSec ?? 0) + baseI);
    }
  });

  // Step 6: Pedestrian Crossing Checks (TPDM Cl. 3.2.5)
  const useDetailedPed = Boolean(scenario.advancedOptions?.enableDetailedPedPhases);
  const pedestrianResults: PedestrianResult[] = scenario.pedestrianCrossings.map((ped) => {
    const speed = ped.walkingSpeedMs || 1.2;
    const reqFgSec = Math.ceil(Math.max(0, ped.crossingWidthM) / speed);
    const sgDist = ped.hasRefuge
      ? Math.max(0, ped.crossingWidthM) + Math.max(0, ped.refugeWidthM)
      : Math.max(0, ped.crossingWidthM) / 2;
    const reqSgSec = Math.max(5, Math.ceil(sgDist / speed));
    const reqTotalSec = reqSgSec + reqFgSec;

    if (useDetailedPed) {
      const resolved = resolvePedCrossingPhasing(ped, scenario.stages);
      const availableWindowSec = resolved.isAllStage
        ? C
        : resolved.stageIds.reduce((sum, stId) => sum + (stageWindowMap.get(stId) ?? 0), 0);
      const actualSgSec =
        availableWindowSec - resolved.startDelaySec - resolved.fgSec - resolved.endDelaySec;
      const providedFgSec = resolved.fgSec;
      const providedTotalSec = Math.max(0, actualSgSec + providedFgSec);
      const windowAdequate =
        resolved.stageIds.length > 0 && availableWindowSec >= resolved.minRequiredWindowSec;
      const timingAdequate =
        windowAdequate && actualSgSec >= reqSgSec && providedFgSec >= reqFgSec;

      const crossingCapacityPph =
        C > 0 ? 1900 * (providedTotalSec / C) * Math.max(0.5, ped.lateralWidthM || 2.5) : 0;
      const capacityAdequate =
        ped.pedFlowPph === undefined || ped.pedFlowPph <= 0 || crossingCapacityPph >= ped.pedFlowPph;
      const isCriticalStage = resolved.stageIds.some(
        (id) => scenario.stages.find((s) => s.id === id)?.type === 'pedestrian',
      );

      return {
        crossingId: ped.id,
        sgCode: resolved.sgCode,
        name: ped.name,
        stageLabel: resolved.stageLabel,
        reqFgSec,
        reqSgSec,
        reqTotalSec,
        providedSgSec: resolved.minSgSec,
        providedFgSec,
        actualSgSec,
        availableWindowSec,
        minRequiredWindowSec: resolved.minRequiredWindowSec,
        windowAdequate,
        providedTotalSec,
        timingAdequate,
        crossingCapacityPph,
        capacityAdequate,
        isCriticalStage,
      };
    }

    const stageObj = scenario.stages.find((s) => s.id === ped.stageId);
    const isCriticalStage = stageObj?.type === 'pedestrian';
    const providedSg = isCriticalStage ? stageObj?.pedSgSec ?? ped.providedSgSec : ped.providedSgSec;
    const providedFg = isCriticalStage ? stageObj?.pedFgSec ?? ped.providedFgSec : ped.providedFgSec;
    const providedTotalSec = providedSg + providedFg;
    const timingAdequate = providedSg >= reqSgSec && providedFg >= reqFgSec;

    const crossingCapacityPph =
      C > 0 ? 1900 * (providedTotalSec / C) * Math.max(0.5, ped.lateralWidthM || 2.5) : 0;
    const capacityAdequate =
      ped.pedFlowPph === undefined || ped.pedFlowPph <= 0 || crossingCapacityPph >= ped.pedFlowPph;

    return {
      crossingId: ped.id,
      sgCode: ped.sgCode,
      name: ped.name,
      stageLabel: ped.stageId,
      reqFgSec,
      reqSgSec,
      reqTotalSec,
      providedSgSec: providedSg,
      providedFgSec: providedFg,
      actualSgSec: providedSg,
      providedTotalSec,
      timingAdequate,
      crossingCapacityPph,
      capacityAdequate,
      isCriticalStage,
    };
  });

  // Step 7: Arm Flow & y-Balance checks
  const armBalances: ArmFlowBalance[] = scenario.arms.map((arm) => {
    let demandLeft = 0;
    let demandStraight = 0;
    let demandRight = 0;
    for (const m of arm.movements) {
      if (m.turn === 'L') demandLeft += Math.max(0, m.flowPcu || 0);
      if (m.turn === 'S') demandStraight += Math.max(0, m.flowPcu || 0);
      if (m.turn === 'R') demandRight += Math.max(0, m.flowPcu || 0);
    }
    const armLanes = scenario.laneGroups.filter((l) => l.armId === arm.id);
    const assignedLeft = armLanes.reduce((a, l) => a + Math.max(0, l.flowLeft || 0), 0);
    const assignedStraight = armLanes.reduce((a, l) => a + Math.max(0, l.flowStraight || 0), 0);
    const assignedRight = armLanes.reduce((a, l) => a + Math.max(0, l.flowRight || 0), 0);

    // Check y balance on unlocked, non-flare lanes sharing the same stage set and at least one shared turn
    const comparableLanes = laneResults
      .map((lr) => ({
        lr,
        lg: armLanes.find((a) => a.id === lr.laneId),
      }))
      .filter(
        (item): item is { lr: LaneResult; lg: LaneGroup } =>
          Boolean(
            item.lg &&
              !item.lg.flowLocked &&
              item.lg.flareLengthM <= 0 &&
              item.lr.totalFlow > 0,
          ),
      );
    let maxY = 0;
    let minY = Infinity;
    let ySpread = 0;
    for (let i = 0; i < comparableLanes.length; i++) {
      const a = comparableLanes[i];
      maxY = Math.max(maxY, a.lr.y);
      minY = Math.min(minY, a.lr.y);
      const aStageKey = getLaneStageIds(a.lg, scenario).join('+');
      for (let j = i + 1; j < comparableLanes.length; j++) {
        const b = comparableLanes[j];
        const bStageKey = getLaneStageIds(b.lg, scenario).join('+');
        const sharesTurn = a.lg.allowedTurns.some((t) => b.lg.allowedTurns.includes(t));
        if (aStageKey === bStageKey && sharesTurn) {
          ySpread = Math.max(ySpread, Math.abs(a.lr.y - b.lr.y));
        }
      }
    }
    const balanced = ySpread <= 0.015;

    return {
      armId: arm.id,
      armName: arm.name,
      demandLeft,
      demandStraight,
      demandRight,
      assignedLeft,
      assignedStraight,
      assignedRight,
      maxY,
      minY: Number.isFinite(minY) ? minY : 0,
      ySpread,
      balanced,
    };
  });

  const maxDegreeOfSaturation = laneResults.reduce(
    (m, l) => Math.max(m, l.degreeOfSaturation),
    0,
  );

  const criticalPathSummary: CriticalPathEdgeSummary[] = criticalPath.edges.map((e) => ({
    stageIds: e.stageIndices.map((idx) => scenario.stages[idx]?.id ?? '').filter(Boolean),
    laneIds: [...e.laneIds],
    laneLabel: e.laneLabel,
    pedCrossingIds: e.pedCrossingIds ? [...e.pedCrossingIds] : undefined,
    y: e.y,
    intergreenSec: e.edgeI,
    lostTimeSec: e.lost,
    isPed: e.isPed,
    isFloorLocked: e.isFloorLocked,
    governedBy: e.governedBy,
  }));

  const alerts = generateAlerts({
    scenario,
    meta,
    sumY,
    lostTimeSec,
    totalDemandPcu,
    cmSec,
    rcUltPct,
    rcCyclePct,
    allocatedCycleSumSec,
    cycleBalanced,
    laneResults,
    pedestrianResults,
    armBalances,
    criticalPath: criticalPathSummary,
  });

  return {
    numVehicleStages,
    cycleTimeSec: C,
    sumY,
    totalIntergreenAndPedSec,
    lostTimeSec,
    totalFlowPcu,
    totalDemandPcu,
    coSec,
    cmSec,
    cpSec,
    cMaxSec,
    yUlt,
    rcUltPct,
    yMax,
    rcCyclePct,
    xOptimum,
    pcuFactorUsed,
    allocatedCycleSumSec,
    cycleBalanced,
    maxDegreeOfSaturation,
    laneResults,
    stageResults,
    pedestrianResults,
    armBalances,
    alerts,
    criticalPath: criticalPathSummary,
  };
}

function generateAlerts(params: {
  scenario: ScenarioData;
  meta?: Partial<ProjectMeta>;
  sumY: number;
  lostTimeSec: number;
  totalDemandPcu: number;
  cmSec: number;
  rcUltPct: number;
  rcCyclePct: number;
  allocatedCycleSumSec: number;
  cycleBalanced: boolean;
  laneResults: LaneResult[];
  pedestrianResults: PedestrianResult[];
  armBalances: ArmFlowBalance[];
  criticalPath: CriticalPathEdgeSummary[];
}): EngineeringAlert[] {
  const {
    scenario,
    meta,
    sumY,
    lostTimeSec,
    totalDemandPcu,
    cmSec,
    rcUltPct,
    rcCyclePct,
    allocatedCycleSumSec,
    cycleBalanced,
    laneResults,
    pedestrianResults,
    armBalances,
    criticalPath,
  } = params;

  const alerts: EngineeringAlert[] = [];
  const C = scenario.cycleTimeSec || 0;

  if (scenario.arms.length === 0 && scenario.stages.length === 0 && scenario.laneGroups.length === 0) {
    alerts.push({
      id: 'blank-scenario-guide',
      severity: 'info',
      code: 'BLANK_SCENARIO',
      messageZh: '空白情境尚未輸入資料，請先於「1. 路口與流量」新增來車方向與車流，再設定燈期與車道。',
      messageEn: 'Blank scenario: start by adding approach arms and turning demands in Step 1.',
    });
    return alerts;
  }

  if (C <= 0) {
    alerts.push({
      id: 'c-missing',
      severity: 'warning',
      code: 'CYCLE_MISSING',
      clauseRef: 'TPDM Cl. 2.4.6',
      messageZh: '尚未設定週期時間 C（秒），請於「2. 燈期與週期」輸入週期秒數。',
      messageEn: 'Cycle time C is not set yet; enter Cycle Time C (sec) in Step 2.',
    });
  }

  if (sumY >= 1) {
    alerts.push({
      id: 'sum-y-ge-1',
      severity: 'error',
      code: 'SUM_Y_OVER_1',
      clauseRef: 'TPDM Cl. 2.4.6.2',
      messageZh: `總臨界流率比 Y = ${sumY.toFixed(3)} ≥ 1.0，交通需求已超越路口理論極限，請增加行車線或調整燈期。`,
      messageEn: `Sum(y) = ${sumY.toFixed(3)} ≥ 1.0: traffic demand exceeds theoretical junction capacity.`,
    });
  } else if (sumY > 0) {
    if ((C > 0 && rcCyclePct < 0) || rcUltPct < 0) {
      alerts.push({
        id: 'rc-negative',
        severity: 'error',
        code: 'RC_NEGATIVE',
        clauseRef: 'TPDM Cl. 2.4.9',
        messageZh: `儲備容量低於 0%（R.C.(C) = ${rcCyclePct.toFixed(1)}%，R.C.ult = ${rcUltPct.toFixed(1)}%），現有設計飽和超負荷。`,
        messageEn: `Negative Reserve Capacity (R.C.(C) = ${rcCyclePct.toFixed(1)}%, R.C.ult = ${rcUltPct.toFixed(1)}%). Junction is over practical capacity.`,
      });
    } else if (meta?.isNewJunction && rcUltPct < 25) {
      alerts.push({
        id: 'rc-below-25',
        severity: 'warning',
        code: 'RC_BELOW_25',
        clauseRef: 'TPDM Cl. 2.6.1.7',
        messageZh: `新建路口 R.C.ult = ${rcUltPct.toFixed(1)}% < 25%（TPDM 建議新建路口最少預留 25% 儲備容量）。`,
        messageEn: `R.C.ult = ${rcUltPct.toFixed(1)}% is below the 25% minimum recommended for new junctions (TPDM Cl. 2.6.1.7).`,
      });
    }
  }

  if (C > 0 && Number.isFinite(cmSec) && C < cmSec) {
    alerts.push({
      id: 'c-below-cm',
      severity: 'error',
      code: 'CYCLE_BELOW_CM',
      clauseRef: 'TPDM Cl. 2.4.6.2',
      messageZh: `現行週期 C = ${C}s 短於最低所需週期 Cm = ${cmSec.toFixed(1)}s，車流無法於一週期內疏導。`,
      messageEn: `Cycle time C = ${C}s is shorter than minimum cycle Cm = ${cmSec.toFixed(1)}s.`,
    });
  }

  if (C > 120) {
    alerts.push({
      id: 'c-over-120',
      severity: 'warning',
      code: 'CYCLE_OVER_120',
      clauseRef: 'TPDM Cl. 2.3.4.4 / 2.4.9.2',
      messageZh: `週期時間 C = ${C}s 超過 TPDM 建議上限 120s（新設路口宜 ≤ 90s）。`,
      messageEn: `Cycle time C = ${C}s exceeds TPDM recommended maximum of 120s (90s for new junctions).`,
    });
  } else if (meta?.isNewJunction && C > 90) {
    alerts.push({
      id: 'c-over-90-new',
      severity: 'info',
      code: 'CYCLE_OVER_90_NEW',
      clauseRef: 'TPDM Cl. 2.4.6.4',
      messageZh: `新設路口週期 C = ${C}s 超過 90s（TPDM Cl. 2.4.6.4 建議新路口限制於 90s 以內）。`,
      messageEn: `Cycle time C = ${C}s exceeds 90s guideline for new junctions (TPDM Cl. 2.4.6.4).`,
    });
  }

  if (C > 0 && totalDemandPcu > 0 && !cycleBalanced) {
    alerts.push({
      id: 'cycle-sum-mismatch',
      severity: 'warning',
      code: 'CYCLE_SUM_MISMATCH',
      clauseRef: 'TPDM Cl. 2.4.7',
      messageZh: `各燈期實際綠燈＋全紅／行人總和 = ${allocatedCycleSumSec.toFixed(0)}s，與設定週期 C = ${C}s 不符，建議點擊「自動分配綠燈時間」。`,
      messageEn: `Sum of stage actual greens + intergreens (${allocatedCycleSumSec.toFixed(0)}s) does not equal Cycle Time C (${C}s).`,
    });
  }

  for (const lr of laneResults) {
    if (lr.degreeOfSaturation >= 1.0) {
      alerts.push({
        id: `sat-over-${lr.laneId}`,
        severity: 'error',
        code: 'LANE_OVERSATURATED',
        clauseRef: 'TPDM Cl. 2.5.3',
        messageZh: `車道「${lr.label}」飽和度 X = ${lr.degreeOfSaturation.toFixed(3)} ≥ 1.0（已超載，自動切換至 Akcelik 延誤及排隊模型）。`,
        messageEn: `Lane "${lr.label}" is oversaturated (X = ${lr.degreeOfSaturation.toFixed(3)} ≥ 1.0); using Akcelik time-dependent delay/queue.`,
      });
    } else if (lr.degreeOfSaturation > 0.9) {
      alerts.push({
        id: `sat-high-${lr.laneId}`,
        severity: 'warning',
        code: 'LANE_HIGH_SATURATION',
        clauseRef: 'TPDM Cl. 2.5.2.4 / 2.5.3',
        messageZh: `車道「${lr.label}」飽和度 X = ${lr.degreeOfSaturation.toFixed(3)} > 0.90（高飽和狀態，已自動啟用 Akcelik 模型）。`,
        messageEn: `Lane "${lr.label}" has X = ${lr.degreeOfSaturation.toFixed(3)} > 0.90 (near saturation; Akcelik model active).`,
      });
    }

    if (lr.flareExceeded && lr.flareCapPcu !== null) {
      alerts.push({
        id: `flare-cap-${lr.laneId}`,
        severity: 'warning',
        code: 'FLARE_EXCEEDED',
        clauseRef: 'TPDM Cl. 2.4.2.1(iii)',
        messageZh: `儲車線「${lr.label}」分配流量 ${lr.totalFlow.toFixed(1)} pcu/h 超過儲車空間上限 ${lr.flareCapPcu.toFixed(1)} pcu/h。`,
        messageEn: `Flare lane "${lr.label}" flow (${lr.totalFlow.toFixed(1)} pcu/h) exceeds flare storage cap (${lr.flareCapPcu.toFixed(1)} pcu/h).`,
      });
    }

    const lg = scenario.laneGroups.find((g) => g.id === lr.laneId);
    if (lg && lg.flareLengthM > 0 && lr.activeQueueLenM > lg.flareLengthM) {
      alerts.push({
        id: `flare-queue-${lr.laneId}`,
        severity: 'warning',
        code: 'QUEUE_EXCEEDS_FLARE',
        clauseRef: 'TPDM Cl. 2.5.2.5',
        messageZh: `儲車線「${lr.label}」估算排隊長度 ${lr.activeQueueLenM.toFixed(0)}m 大於儲車長度 ${lg.flareLengthM}m，可能倒塞相鄰車道。`,
        messageEn: `Estimated queue (${lr.activeQueueLenM.toFixed(0)}m) on "${lr.label}" exceeds flare length (${lg.flareLengthM}m).`,
      });
    }

    if (lg) {
      const conflict = getLaneStageConflict(lg, scenario);
      if (conflict.hasConflict) {
        alerts.push({
          id: `shared-stage-conflict-${lg.id}`,
          severity: 'warning',
          code: 'SHARED_LANE_STAGE_CONFLICT',
          clauseRef: 'TPDM Cl. 2.3.2',
          messageZh: `共用車道「${lg.label}」包含不同燈期的流向（${conflict.details.join(' / ')}），建議於步驟 2（各流向燈期設定）統一燈期或拆分為獨立車道。`,
          messageEn: `Shared lane "${lg.label}" mixes movements with different active stages (${conflict.details.join(' / ')}); unify stages in Step 2 (Movement Active Stages) or split into dedicated lanes.`,
        });
      }
      if ((lg.shareEffectPcu || 0) !== 0 && !(lg.shareEffectNote ?? '').trim()) {
        const signVal = `${lg.shareEffectPcu > 0 ? '+' : ''}${lg.shareEffectPcu}`;
        alerts.push({
          id: `share-note-missing-${lg.id}`,
          severity: 'warning',
          code: 'SHARE_EFFECT_NOTE_MISSING',
          clauseRef: 'Share Effect Justification',
          messageZh: `車道「${lg.label}」已輸入 Share Effect (${signVal} pcu/h)，請填寫調整原因說明以記錄考慮因素。`,
          messageEn: `Lane "${lg.label}" has a Share Effect adjustment (${signVal} pcu/h) without an explanation note; please record the engineering basis.`,
        });
      }
    }
  }

  for (const ab of armBalances) {
    const diffL = Math.abs(ab.assignedLeft - ab.demandLeft);
    const diffS = Math.abs(ab.assignedStraight - ab.demandStraight);
    const diffR = Math.abs(ab.assignedRight - ab.demandRight);
    if (diffL > 0.5 || diffS > 0.5 || diffR > 0.5) {
      alerts.push({
        id: `arm-mismatch-${ab.armId}`,
        severity: 'error',
        code: 'ARM_FLOW_MISMATCH',
        messageZh: `路臂「${ab.armName}」各車道分配總流量（左 ${ab.assignedLeft.toFixed(0)} / 直 ${ab.assignedStraight.toFixed(0)} / 右 ${ab.assignedRight.toFixed(0)}）與輸入需求（${ab.demandLeft.toFixed(0)} / ${ab.demandStraight.toFixed(0)} / ${ab.demandRight.toFixed(0)}）不一致。`,
        messageEn: `Arm "${ab.armName}" assigned lane flows (${ab.assignedLeft.toFixed(0)}/${ab.assignedStraight.toFixed(0)}/${ab.assignedRight.toFixed(0)}) do not match movement demand (${ab.demandLeft.toFixed(0)}/${ab.demandStraight.toFixed(0)}/${ab.demandRight.toFixed(0)}).`,
      });
    } else if (!ab.balanced) {
      alerts.push({
        id: `arm-imbalance-${ab.armId}`,
        severity: 'info',
        code: 'ARM_Y_IMBALANCE',
        clauseRef: 'TPDM Cl. 2.3.3.1(iii)(d)',
        messageZh: `路臂「${ab.armName}」並列共用車道 y 值差距為 ${ab.ySpread.toFixed(3)}，建議使用「一鍵自動平衡 y 值」。`,
        messageEn: `Arm "${ab.armName}" has parallel lane y spread of ${ab.ySpread.toFixed(3)}; consider running Auto-Balance y.`,
      });
    }
  }

  for (const arm of scenario.arms) {
    const armLanes = scenario.laneGroups.filter((l) => l.armId === arm.id);
    if (armLanes.length === 1 && armLanes[0].numLanes === 1 && armLanes[0].nearside === 'none') {
      alerts.push({
        id: `single-nearside-${arm.id}`,
        severity: 'info',
        code: 'SINGLE_LANE_NEARSIDE',
        clauseRef: 'TPDM Cl. 2.4.2.1(ii)',
        messageZh: `「${arm.name}」為單線入口但未勾選 Nearside (N)，按 TPDM Cl. 2.4.2.1(ii) 單線入口飽和流基準應扣減 140 pcu/h (N)。`,
        messageEn: `"${arm.name}" is a single-lane entry without Nearside (N) selected; TPDM Cl. 2.4.2.1(ii) specifies -140 pcu/h (N).`,
      });
    }
  }

  if (scenario.advancedOptions.enableDetailedPedPhases) {
    for (const pr of pedestrianResults) {
      if (pr.windowAdequate === false) {
        const sgPrefix = pr.sgCode ? `SG ${pr.sgCode} ` : '';
        alerts.push({
          id: `ped-win-${pr.crossingId}`,
          severity: 'error',
          code: 'PED_WINDOW_SHORT',
          clauseRef: 'Pedestrian Signal Timing',
          messageZh: `行人燈組「${sgPrefix}${pr.name}」所屬燈期總可用時段 (${pr.availableWindowSec ?? 0}s) 短於該燈組最低設定時間 (${pr.minRequiredWindowSec ?? 0}s = D+MinSG+FG+AR)。`,
          messageEn: `Pedestrian signal group "${sgPrefix}${pr.name}" available stage window (${pr.availableWindowSec ?? 0}s) is shorter than its minimum required duration (${pr.minRequiredWindowSec ?? 0}s).`,
        });
      }
    }
  }

  if (scenario.advancedOptions.enablePedestrianCheck) {
    for (const pr of pedestrianResults) {
      const sgPrefix = pr.sgCode ? `SG ${pr.sgCode} ` : '';
      if (!pr.timingAdequate) {
        alerts.push({
          id: `ped-time-${pr.crossingId}`,
          severity: 'error',
          code: 'PED_TIMING_SHORT',
          clauseRef: 'TPDM Cl. 3.2.5.2–3.2.5.4',
          messageZh: `行人過路處「${sgPrefix}${pr.name}」提供綠燈+閃綠 (${pr.providedTotalSec}s) 不足 TPDM 最低要求 (${pr.reqSgSec}+${pr.reqFgSec}=${pr.reqTotalSec}s)。`,
          messageEn: `Pedestrian crossing "${sgPrefix}${pr.name}" provided SG+FG (${pr.providedTotalSec}s) is below TPDM minimum (${pr.reqSgSec}+${pr.reqFgSec}=${pr.reqTotalSec}s).`,
        });
      }
      if (!pr.capacityAdequate) {
        alerts.push({
          id: `ped-cap-${pr.crossingId}`,
          severity: 'warning',
          code: 'PED_CAPACITY_LOW',
          clauseRef: 'TPDM Cl. 3.2.5.6',
          messageZh: `行人過路處「${sgPrefix}${pr.name}」估算容量 (${pr.crossingCapacityPph.toFixed(0)} 人/小時) 低於預測人流。`,
          messageEn: `Pedestrian crossing "${sgPrefix}${pr.name}" capacity (${pr.crossingCapacityPph.toFixed(0)} ped/hr) is below demand.`,
        });
      }
    }
  }

  const floorLockedEdges = criticalPath.filter((e) => e.isFloorLocked);
  if (floorLockedEdges.length > 0 && C > 0) {
    const floorNames = floorLockedEdges
      .map((e) => `Stage ${e.stageIds.join('+')} (${e.governedBy ?? e.laneLabel})`)
      .join('、');
    const floorNamesEn = floorLockedEdges
      .map((e) => `Stage ${e.stageIds.join('+')} (${e.governedBy ?? e.laneLabel})`)
      .join(', ');
    if (lostTimeSec >= C) {
      alerts.push({
        id: 'min-stage-floor-exceeds-c',
        severity: 'error',
        code: 'MIN_STAGE_FLOOR_EXCEEDS_CYCLE',
        clauseRef: 'TPDM Cl. 2.3.2.7 / 2.4.7.2',
        messageZh: `最低綠燈／平行行人保障時窗（${floorNames}）合計達 ${lostTimeSec}s，已等於或超過週期時間 C = ${C}s，請調高週期時間 C。`,
        messageEn: `Minimum green / parallel pedestrian floor requirements (${floorNamesEn}) sum to ${lostTimeSec}s ≥ C (${C}s). Increase Cycle Time C.`,
      });
    } else {
      alerts.push({
        id: 'stage-floor-governed',
        severity: 'info',
        code: 'STAGE_FLOOR_GOVERNED',
        clauseRef: 'TPDM Cl. 2.4.7.2 / 2.4.9 / 2.3.2.7',
        messageZh: `${floorNames} 由最低綠燈（G_min）或平行行人過路時間主控，已鎖定其最小時窗並依 TPDM Cl. 2.4.9 重算 R.C. 與其餘燈期分配。`,
        messageEn: `${floorNamesEn} locked by minimum green or parallel pedestrian timing; remaining greens and R.C. adjusted per TPDM Cl. 2.4.7.2 / 2.4.9.`,
      });
    }
  }

  return alerts;
}
