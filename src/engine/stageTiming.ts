import type {
  ApproachArm,
  LaneGroup,
  MovementDemand,
  MovementSignalType,
  PedestrianCrossing,
  ScenarioData,
  SignalStage,
  TurningType,
} from '../types/rc';

export const HK_RED_AMBER_SEC = 2;
export const HK_AMBER_SEC = 3;
export const HK_BASE_INTERGREEN_SEC = HK_RED_AMBER_SEC + HK_AMBER_SEC; // 5s

export interface StageTimingParts {
  startDelaySec: number;
  redAmberSec: number;
  amberSec: number;
  endDelaySec: number;
  intergreenSec: number;
}

export interface ResolvedMovementPhasing {
  armId: string;
  armShortCode: string;
  armName: string;
  movementId: string;
  sgCode?: string;
  mvIdx: number;
  turn: TurningType;
  flowPcu: number;
  label?: string;
  stageIds: string[];
  signalType: MovementSignalType;
  filterStageIds: string[];
  fullGreenStageIds: string[];
  lsSec: number;
  ecoSec: number;
  redAmberSec: number;
  baseIntergreenSec: number;
  intergreenSec: number;
  hasExplicitTiming: boolean;
}

export interface StageRun {
  startIdx: number;
  endIdx: number;
  stageIndices: number[];
  stageIds: string[];
  wrapsAround: boolean;
  isAllCycle: boolean;
}

export interface LaneTimingSpec {
  stageIds: string[];
  lsSec: number;
  ecoSec: number;
  intergreenSec: number;
  hasExplicitMovementTiming: boolean;
}

export function sortStageIds(
  ids: string[],
  stages: SignalStage[],
  includePedStages = false,
): string[] {
  const validSet = new Set(
    stages.filter((s) => includePedStages || s.type === 'vehicle').map((s) => s.id),
  );
  const wanted = new Set(ids.filter((id) => validSet.has(id)));
  const ordered: string[] = [];
  for (const s of stages) {
    if (wanted.has(s.id)) ordered.push(s.id);
  }
  return ordered;
}

export function groupConsecutiveStageRuns(
  stageIds: string[],
  stages: SignalStage[],
  includePedStages = false,
): StageRun[] {
  const N = stages.length;
  if (N === 0) return [];

  const wanted = new Set(stageIds);
  const active = stages.map(
    (st) => (includePedStages || st.type === 'vehicle') && wanted.has(st.id),
  );

  if (!active.some(Boolean)) return [];

  if (N === 1) {
    return [
      {
        startIdx: 0,
        endIdx: 0,
        stageIndices: [0],
        stageIds: [stages[0].id],
        wrapsAround: false,
        isAllCycle: false,
      },
    ];
  }

  if (active.every(Boolean)) {
    return [
      {
        startIdx: 0,
        endIdx: N - 1,
        stageIndices: stages.map((_, i) => i),
        stageIds: stages.map((s) => s.id),
        wrapsAround: false,
        isAllCycle: true,
      },
    ];
  }

  const gap = active.indexOf(false);
  const slices: number[][] = [];
  let cur: number[] = [];

  for (let step = 0; step < N; step++) {
    const idx = (gap + 1 + step) % N;
    if (active[idx]) {
      cur.push(idx);
    } else if (cur.length > 0) {
      slices.push(cur);
      cur = [];
    }
  }
  if (cur.length > 0) {
    slices.push(cur);
  }

  const runs: StageRun[] = slices.map((slice) => ({
    startIdx: slice[0],
    endIdx: slice[slice.length - 1],
    stageIndices: slice,
    stageIds: slice.map((idx) => stages[idx].id),
    wrapsAround: slice[0] > slice[slice.length - 1],
    isAllCycle: false,
  }));

  runs.sort((a, b) => Math.min(...a.stageIndices) - Math.min(...b.stageIndices));
  return runs;
}

export function resolveStageTimingParts(stage: SignalStage): StageTimingParts {
  if (stage.type === 'pedestrian') {
    const hasExplicit =
      stage.startDelaySec !== undefined || stage.endDelaySec !== undefined;
    if (hasExplicit) {
      const startDelaySec = Math.max(0, stage.startDelaySec ?? 0);
      const endDelaySec = Math.max(0, stage.endDelaySec ?? 0);
      return {
        startDelaySec,
        redAmberSec: 0,
        amberSec: 0,
        endDelaySec,
        intergreenSec: startDelaySec + endDelaySec,
      };
    }
    const startDelaySec = Math.max(0, stage.intergreenSec || 0);
    return {
      startDelaySec,
      redAmberSec: 0,
      amberSec: 0,
      endDelaySec: 0,
      intergreenSec: startDelaySec,
    };
  }

  const hasExplicit =
    stage.startDelaySec !== undefined || stage.endDelaySec !== undefined;

  if (hasExplicit) {
    const startDelaySec = Math.max(0, stage.startDelaySec ?? 0);
    const endDelaySec = Math.max(0, stage.endDelaySec ?? 0);
    return {
      startDelaySec,
      redAmberSec: HK_RED_AMBER_SEC,
      amberSec: HK_AMBER_SEC,
      endDelaySec,
      intergreenSec: HK_BASE_INTERGREEN_SEC + startDelaySec + endDelaySec,
    };
  }

  const total = Math.max(0, stage.intergreenSec || 0);
  const amberSec = Math.min(HK_AMBER_SEC, total);
  const redAmberSec = Math.min(HK_RED_AMBER_SEC, Math.max(0, total - amberSec));
  const endDelaySec = Math.max(0, total - amberSec - redAmberSec);
  return {
    startDelaySec: 0,
    redAmberSec,
    amberSec,
    endDelaySec,
    intergreenSec: total,
  };
}

export function patchStageTimingParts(
  stage: SignalStage,
  patch: Partial<Pick<SignalStage, 'startDelaySec' | 'endDelaySec'>>,
): SignalStage {
  const cur = resolveStageTimingParts(stage);
  const startDelaySec = Math.max(0, patch.startDelaySec ?? cur.startDelaySec);
  const endDelaySec = Math.max(0, patch.endDelaySec ?? cur.endDelaySec);
  const baseSec = stage.type === 'pedestrian' ? 0 : HK_BASE_INTERGREEN_SEC;

  return {
    ...stage,
    startDelaySec,
    redAmberSec: stage.type === 'pedestrian' ? 0 : HK_RED_AMBER_SEC,
    amberSec: stage.type === 'pedestrian' ? 0 : HK_AMBER_SEC,
    endDelaySec,
    intergreenSec: baseSec + startDelaySec + endDelaySec,
  };
}

export function syncStageFromTotalIntergreen(
  stage: SignalStage,
  totalIntergreen: number,
): SignalStage {
  const safeTotal = Math.max(0, totalIntergreen);
  if (stage.type === 'pedestrian') {
    const cur = resolveStageTimingParts(stage);
    if (safeTotal >= cur.endDelaySec) {
      return {
        ...stage,
        startDelaySec: safeTotal - cur.endDelaySec,
        redAmberSec: 0,
        amberSec: 0,
        endDelaySec: cur.endDelaySec,
        intergreenSec: safeTotal,
      };
    }
    return {
      ...stage,
      startDelaySec: safeTotal,
      redAmberSec: 0,
      amberSec: 0,
      endDelaySec: 0,
      intergreenSec: safeTotal,
    };
  }

  const cur = resolveStageTimingParts(stage);
  const baseSum = cur.startDelaySec + HK_BASE_INTERGREEN_SEC;
  if (safeTotal >= baseSum) {
    return {
      ...stage,
      startDelaySec: cur.startDelaySec,
      redAmberSec: HK_RED_AMBER_SEC,
      amberSec: HK_AMBER_SEC,
      endDelaySec: safeTotal - baseSum,
      intergreenSec: safeTotal,
    };
  }
  const startDelaySec = Math.max(0, safeTotal - HK_BASE_INTERGREEN_SEC);
  return {
    ...stage,
    startDelaySec,
    redAmberSec: HK_RED_AMBER_SEC,
    amberSec: HK_AMBER_SEC,
    endDelaySec: 0,
    intergreenSec: safeTotal,
  };
}

export function resolveMovementPhasing(
  arm: ApproachArm,
  mv: MovementDemand,
  mvIdx: number,
  scenario: ScenarioData,
): ResolvedMovementPhasing {
  const vehicleStages = scenario.stages.filter((s) => s.type === 'vehicle');
  let stageIds: string[] = [];

  if (mv.stageIds && mv.stageIds.length > 0) {
    stageIds = sortStageIds(mv.stageIds, scenario.stages);
  }
  if (stageIds.length === 0) {
    const matchingLanes = scenario.laneGroups.filter(
      (lg) => lg.armId === arm.id && lg.allowedTurns.includes(mv.turn),
    );
    const laneStageSet: string[] = [];
    for (const lg of matchingLanes) {
      if (lg.stageIds && lg.stageIds.length > 0) {
        laneStageSet.push(...lg.stageIds);
      } else if (lg.stageId) {
        laneStageSet.push(lg.stageId);
      }
    }
    stageIds = sortStageIds(laneStageSet, scenario.stages);
  }
  if (stageIds.length === 0 && vehicleStages.length > 0) {
    stageIds = [vehicleStages[0].id];
  }

  const signalType: MovementSignalType = mv.signalType ?? 'standard';
  let filterStageIds: string[] = [];
  let fullGreenStageIds: string[] = [];

  if (signalType === 'filter-early') {
    const runs = groupConsecutiveStageRuns(stageIds, scenario.stages);
    const allowedSet = new Set(stageIds);
    const requested = (mv.filterStageIds ?? []).filter((id) => allowedSet.has(id));
    if (requested.length > 0) {
      filterStageIds = sortStageIds(requested, scenario.stages);
    } else if (runs.length === 1 && runs[0].stageIds.length >= 2) {
      filterStageIds = [runs[0].stageIds[0]];
    } else if (stageIds.length >= 2) {
      filterStageIds = [stageIds[0]];
    } else {
      filterStageIds = [...stageIds];
    }
    const filterSet = new Set(filterStageIds);
    fullGreenStageIds = stageIds.filter((id) => !filterSet.has(id));
  } else if (signalType === 'indicative-eco') {
    filterStageIds = [...stageIds];
    fullGreenStageIds = [];
  } else {
    filterStageIds = [];
    fullGreenStageIds = [...stageIds];
  }

  const isArrow = signalType !== 'standard';
  const deductRa = Boolean(scenario.advancedOptions?.filterArrowDeductRedAmber);
  const baseIntergreenSec =
    isArrow && deductRa ? HK_AMBER_SEC : HK_BASE_INTERGREEN_SEC;
  const redAmberSec = isArrow && deductRa ? 0 : HK_RED_AMBER_SEC;
  const hasExplicitTiming =
    mv.lsSec !== undefined || mv.ecoSec !== undefined || isArrow;
  let lsSec = 0;
  let ecoSec = 0;
  let intergreenSec = baseIntergreenSec;

  if (hasExplicitTiming) {
    lsSec = Math.max(0, mv.lsSec ?? 0);
    ecoSec = Math.max(0, mv.ecoSec ?? 0);
    intergreenSec = baseIntergreenSec + lsSec + ecoSec;
  } else {
    const primaryStage = scenario.stages.find((s) => s.id === stageIds[0]);
    if (primaryStage) {
      const parts = resolveStageTimingParts(primaryStage);
      lsSec = parts.startDelaySec;
      ecoSec = parts.endDelaySec;
      intergreenSec = parts.intergreenSec;
    }
  }

  return {
    armId: arm.id,
    armShortCode: arm.shortCode,
    armName: arm.name,
    movementId: mv.id,
    sgCode: mv.sgCode?.trim() || undefined,
    mvIdx,
    turn: mv.turn,
    flowPcu: mv.flowPcu,
    label: mv.label,
    stageIds,
    signalType,
    filterStageIds,
    fullGreenStageIds,
    lsSec,
    ecoSec,
    redAmberSec,
    baseIntergreenSec,
    intergreenSec,
    hasExplicitTiming,
  };
}

export function resolveAllMovementsPhasing(scenario: ScenarioData): ResolvedMovementPhasing[] {
  const list: ResolvedMovementPhasing[] = [];
  for (const arm of scenario.arms) {
    arm.movements.forEach((mv, mvIdx) => {
      list.push(resolveMovementPhasing(arm, mv, mvIdx, scenario));
    });
  }
  return list;
}

export function getLaneStageIds(lane: LaneGroup, scenario: ScenarioData): string[] {
  const arm = scenario.arms.find((a) => a.id === lane.armId);
  if (arm) {
    const mvStages: string[] = [];
    for (const mv of arm.movements) {
      if (lane.allowedTurns.includes(mv.turn) && mv.stageIds && mv.stageIds.length > 0) {
        mvStages.push(...mv.stageIds);
      }
    }
    const sortedFromMvs = sortStageIds(mvStages, scenario.stages);
    if (sortedFromMvs.length > 0) return sortedFromMvs;
  }

  if (lane.stageIds && lane.stageIds.length > 0) {
    const sorted = sortStageIds(lane.stageIds, scenario.stages);
    if (sorted.length > 0) return sorted;
  }

  const validSingle = sortStageIds([lane.stageId], scenario.stages);
  if (validSingle.length > 0) return validSingle;

  const firstVeh = scenario.stages.find((s) => s.type === 'vehicle');
  return firstVeh ? [firstVeh.id] : lane.stageId ? [lane.stageId] : [];
}

export function getLaneStageDisplayLabel(lane: LaneGroup, scenario: ScenarioData): string {
  const stageIds = getLaneStageIds(lane, scenario);
  const runs = groupConsecutiveStageRuns(stageIds, scenario.stages);
  if (runs.length === 1 && runs[0].isAllCycle) return 'ALL';
  if (runs.length === 1 && runs[0].wrapsAround) return runs[0].stageIds.join('→');
  return stageIds.join('+');
}

export function isIndicativeOnlyLane(lane: LaneGroup, scenario: ScenarioData): boolean {
  const arm = scenario.arms.find((a) => a.id === lane.armId);
  if (!arm) return false;
  const matched = arm.movements.flatMap((mv, idx) =>
    lane.allowedTurns.includes(mv.turn)
      ? [resolveMovementPhasing(arm, mv, idx, scenario)]
      : [],
  );
  return matched.length > 0 && matched.every((m) => m.signalType === 'indicative-eco');
}

export function getLaneStageConflict(
  lane: LaneGroup,
  scenario: ScenarioData,
): { hasConflict: boolean; details: string[] } {
  const arm = scenario.arms.find((a) => a.id === lane.armId);
  if (!arm) return { hasConflict: false, details: [] };

  const matched = arm.movements.flatMap((mv, origIdx) =>
    lane.allowedTurns.includes(mv.turn)
      ? [resolveMovementPhasing(arm, mv, origIdx, scenario)]
      : [],
  );
  if (matched.length < 2) return { hasConflict: false, details: [] };

  // An indicative green arrow whose stage(s) are a subset of the lane's standard Full Green
  // is a normal HK opposing early cut-off arrangement on a shared lane, not a stage conflict.
  const stdStageSet = new Set(
    matched.filter((m) => m.signalType === 'standard').flatMap((m) => m.stageIds),
  );
  const comparable =
    stdStageSet.size > 0
      ? matched.filter(
          (m) =>
            !(
              m.signalType === 'indicative-eco' &&
              m.stageIds.every((sid) => stdStageSet.has(sid))
            ),
        )
      : matched;

  if (comparable.length < 2) return { hasConflict: false, details: [] };

  const distinct = new Set(comparable.map((m) => m.stageIds.join('+')));
  if (distinct.size <= 1) return { hasConflict: false, details: [] };

  return {
    hasConflict: true,
    details: comparable.map((m) => `${m.movementId}:${m.stageIds.join('+')}`),
  };
}

export function syncArmLanesWithMovements(scenario: ScenarioData, armId: string): ScenarioData {
  const arm = scenario.arms.find((a) => a.id === armId);
  if (!arm) return scenario;

  const validTurns = new Set(arm.movements.map((m) => m.turn));
  if (validTurns.size === 0) return scenario;

  return {
    ...scenario,
    laneGroups: scenario.laneGroups.map((lg) => {
      if (lg.armId !== armId) return lg;
      const filteredTurns = lg.allowedTurns.filter((t) => validTurns.has(t));
      const nextTurns: TurningType[] =
        filteredTurns.length > 0 ? filteredTurns : [arm.movements[0].turn];
      const nextHasTurning = nextTurns.includes('L') || nextTurns.includes('R');
      const nextStageIds = getLaneStageIds({ ...lg, allowedTurns: nextTurns }, scenario);
      return {
        ...lg,
        allowedTurns: nextTurns,
        turningRadiusM: nextHasTurning ? (lg.turningRadiusM >= 3 ? lg.turningRadiusM : 15) : 0,
        flowLeft: nextTurns.includes('L') ? lg.flowLeft : 0,
        flowStraight: nextTurns.includes('S') ? lg.flowStraight : 0,
        flowRight: nextTurns.includes('R') ? lg.flowRight : 0,
        stageId: nextStageIds[0] ?? lg.stageId,
        stageIds: nextStageIds.length > 0 ? nextStageIds : lg.stageIds,
      };
    }),
  };
}

export function getLaneTimingSpec(lane: LaneGroup, scenario: ScenarioData): LaneTimingSpec {
  const stageIds = getLaneStageIds(lane, scenario);
  const arm = scenario.arms.find((a) => a.id === lane.armId);

  if (arm) {
    const matched = arm.movements.flatMap((mv, idx) =>
      lane.allowedTurns.includes(mv.turn)
        ? [{ mv, res: resolveMovementPhasing(arm, mv, idx, scenario) }]
        : [],
    );
    const stdStageSet = new Set(
      matched
        .filter(({ res }) => res.signalType === 'standard')
        .flatMap(({ res }) => res.stageIds),
    );
    const filteredPool =
      stdStageSet.size > 0
        ? matched.filter(
            ({ res }) =>
              !(
                res.signalType === 'indicative-eco' &&
                res.stageIds.every((sid) => stdStageSet.has(sid))
              ),
          )
        : matched;
    const timingPool = filteredPool.length > 0 ? filteredPool : matched;

    const hasExplicit = timingPool.some(
      ({ mv }) =>
        mv.lsSec !== undefined ||
        mv.ecoSec !== undefined ||
        (mv.signalType !== undefined && mv.signalType !== 'standard'),
    );
    if (timingPool.length > 0 && hasExplicit) {
      const lsSec = Math.max(...timingPool.map(({ res }) => res.lsSec));
      const ecoSec = Math.max(...timingPool.map(({ res }) => res.ecoSec));
      const deductRa = Boolean(scenario.advancedOptions?.filterArrowDeductRedAmber);
      const allArrow = timingPool.every(({ res }) => res.signalType !== 'standard');
      const baseI = deductRa && allArrow ? HK_AMBER_SEC : HK_BASE_INTERGREEN_SEC;
      return {
        stageIds,
        lsSec,
        ecoSec,
        intergreenSec: baseI + lsSec + ecoSec,
        hasExplicitMovementTiming: true,
      };
    }
  }

  const primaryStage = scenario.stages.find((s) => s.id === stageIds[0]);
  if (primaryStage) {
    const parts = resolveStageTimingParts(primaryStage);
    return {
      stageIds,
      lsSec: parts.startDelaySec,
      ecoSec: parts.endDelaySec,
      intergreenSec: parts.intergreenSec,
      hasExplicitMovementTiming: false,
    };
  }

  return {
    stageIds,
    lsSec: 0,
    ecoSec: 0,
    intergreenSec: HK_BASE_INTERGREEN_SEC,
    hasExplicitMovementTiming: false,
  };
}

export function getStageDisplayIntergreen(
  stage: SignalStage,
  scenario: ScenarioData,
): { lsSec: number; ecoSec: number; intergreenSec: number } {
  if (stage.type === 'pedestrian') {
    const parts = resolveStageTimingParts(stage);
    return {
      lsSec: parts.startDelaySec,
      ecoSec: parts.endDelaySec,
      intergreenSec: parts.intergreenSec,
    };
  }

  const resolvedMvs = resolveAllMovementsPhasing(scenario).filter(
    (m) => m.hasExplicitTiming && m.stageIds.length === 1 && m.stageIds[0] === stage.id,
  );
  const stdMvs = resolvedMvs.filter((m) => m.signalType === 'standard');
  const pool = stdMvs.length > 0 ? stdMvs : resolvedMvs;
  if (pool.length > 0) {
    const minI = Math.min(...pool.map((m) => m.intergreenSec));
    const rep = pool.find((m) => m.intergreenSec === minI) ?? pool[0];
    return {
      lsSec: rep.lsSec,
      ecoSec: rep.ecoSec,
      intergreenSec: rep.intergreenSec,
    };
  }

  const parts = resolveStageTimingParts(stage);
  return {
    lsSec: parts.startDelaySec,
    ecoSec: parts.endDelaySec,
    intergreenSec: parts.intergreenSec,
  };
}

export function updateMovementPhasingInScenario(
  scenario: ScenarioData,
  armId: string,
  mvIdx: number,
  patch: Partial<
    Pick<
      MovementDemand,
      'stageIds' | 'lsSec' | 'ecoSec' | 'sgCode' | 'signalType' | 'filterStageIds'
    >
  >,
): ScenarioData {
  const targetArm = scenario.arms.find((a) => a.id === armId);
  const targetMv = targetArm?.movements[mvIdx];
  if (!targetArm || !targetMv) return scenario;

  const prevResolved = resolveMovementPhasing(targetArm, targetMv, mvIdx, scenario);
  const nextStageIds =
    patch.stageIds !== undefined
      ? sortStageIds(patch.stageIds, scenario.stages)
      : prevResolved.stageIds;
  const safeStageIds =
    nextStageIds.length > 0 ? nextStageIds : prevResolved.stageIds;
  const nextLs = Math.max(0, patch.lsSec ?? prevResolved.lsSec);
  const nextEco = Math.max(0, patch.ecoSec ?? prevResolved.ecoSec);
  const nextSignalType: MovementSignalType =
    patch.signalType ?? targetMv.signalType ?? 'standard';
  const nextSgCode = patch.sgCode !== undefined ? patch.sgCode : targetMv.sgCode;

  let nextFilterStageIds: string[] | undefined = undefined;
  if (nextSignalType === 'filter-early' && safeStageIds.length > 0) {
    const allowedSet = new Set(safeStageIds);
    const candidate =
      patch.filterStageIds !== undefined
        ? patch.filterStageIds
        : (targetMv.filterStageIds ?? []);
    const cleaned = sortStageIds(
      candidate.filter((id) => allowedSet.has(id)),
      scenario.stages,
    );
    if (cleaned.length > 0) {
      nextFilterStageIds = cleaned;
    } else {
      const runs = groupConsecutiveStageRuns(safeStageIds, scenario.stages);
      nextFilterStageIds =
        runs.length === 1 && runs[0].stageIds.length >= 2
          ? [runs[0].stageIds[0]]
          : [safeStageIds[0]];
    }
  }

  const nextArms = scenario.arms.map((arm) => {
    if (arm.id !== armId) return arm;
    return {
      ...arm,
      movements: arm.movements.map((mv, idx) =>
        idx === mvIdx
          ? {
              ...mv,
              sgCode: nextSgCode,
              stageIds: safeStageIds,
              signalType: nextSignalType,
              filterStageIds: nextFilterStageIds,
              lsSec: nextLs,
              ecoSec: nextEco,
            }
          : mv,
      ),
    };
  });

  // Sync matching lane groups when stages changed
  let nextLanes = scenario.laneGroups;
  if (patch.stageIds !== undefined && safeStageIds.length > 0) {
    nextLanes = scenario.laneGroups.map((lg) => {
      if (lg.armId !== armId || !lg.allowedTurns.includes(targetMv.turn)) return lg;
      // Compute combined ordered stages of all movements allowed on this lane
      const updatedArm = nextArms.find((a) => a.id === armId)!;
      const mvStages = updatedArm.movements.flatMap((m, origIdx) =>
        lg.allowedTurns.includes(m.turn)
          ? resolveMovementPhasing(updatedArm, m, origIdx, { ...scenario, arms: nextArms }).stageIds
          : [],
      );
      const sorted = sortStageIds(mvStages, scenario.stages);
      const finalStages = sorted.length > 0 ? sorted : safeStageIds;
      return {
        ...lg,
        stageId: finalStages[0],
        stageIds: finalStages,
      };
    });
  }

  const nextScenario: ScenarioData = {
    ...scenario,
    arms: nextArms,
    laneGroups: nextLanes,
  };

  // Keep vehicle stages' baseline intergreenSec aligned with single-stage movements
  const syncedStages = nextScenario.stages.map((st) => {
    if (st.type !== 'vehicle') return st;
    const disp = getStageDisplayIntergreen(st, nextScenario);
    return {
      ...st,
      startDelaySec: disp.lsSec,
      redAmberSec: HK_RED_AMBER_SEC,
      amberSec: HK_AMBER_SEC,
      endDelaySec: disp.ecoSec,
      intergreenSec: disp.intergreenSec,
    };
  });

  return {
    ...nextScenario,
    stages: syncedStages,
  };
}

export interface ResolvedPedCrossingPhasing {
  crossingId: string;
  sgCode: string;
  name: string;
  stageIds: string[];
  stageLabel: string;
  runs: StageRun[];
  hasCyclicWrap: boolean;
  isAllStage: boolean;
  startDelaySec: number;
  minSgSec: number;
  fgSec: number;
  endDelaySec: number;
  minRequiredWindowSec: number;
}

export function resolvePedCrossingPhasing(
  ped: PedestrianCrossing,
  stages: SignalStage[],
): ResolvedPedCrossingPhasing {
  const rawIds =
    ped.stageIds && ped.stageIds.length > 0
      ? ped.stageIds
      : ped.stageId
        ? [ped.stageId]
        : [];
  const stageIds = sortStageIds(rawIds, stages, true);
  const runs = groupConsecutiveStageRuns(stageIds, stages, true);
  const hasCyclicWrap = runs.some((r) => r.wrapsAround);
  const isAllStage = runs.some((r) => r.isAllCycle);

  let stageLabel = '-';
  if (isAllStage) {
    stageLabel = 'ALL';
  } else if (runs.length > 0) {
    stageLabel = runs
      .map((r) =>
        r.stageIds.length <= 1
          ? (r.stageIds[0] ?? '')
          : r.wrapsAround
            ? r.stageIds.join('→')
            : r.stageIds.join('+'),
      )
      .join(' / ');
  } else if (ped.stageId) {
    stageLabel = ped.stageId;
  }

  const primaryStage = stages.find((s) => s.id === (stageIds[0] ?? ped.stageId));
  const fallbackParts =
    primaryStage && primaryStage.type === 'pedestrian'
      ? resolveStageTimingParts(primaryStage)
      : { startDelaySec: 0, endDelaySec: 0 };

  const startDelaySec = Math.max(0, ped.startDelaySec ?? fallbackParts.startDelaySec);
  const endDelaySec = Math.max(0, ped.endDelaySec ?? fallbackParts.endDelaySec);
  const minSgSec = Math.max(0, ped.providedSgSec ?? 5);
  const fgSec = Math.max(0, ped.providedFgSec ?? 12);
  const minRequiredWindowSec = startDelaySec + minSgSec + fgSec + endDelaySec;
  const sgCode = (ped.sgCode && ped.sgCode.trim()) || ped.id.replace(/^ped-sg?/i, '') || 'P';

  return {
    crossingId: ped.id,
    sgCode,
    name: ped.name,
    stageIds,
    stageLabel,
    runs,
    hasCyclicWrap,
    isAllStage,
    startDelaySec,
    minSgSec,
    fgSec,
    endDelaySec,
    minRequiredWindowSec,
  };
}

export function resolveControllingPedStageDuration(
  stage: SignalStage,
  scenario: ScenarioData,
): {
  durationSec: number;
  controllingSgLabel?: string;
  controllingCrossingIds: string[];
  isControlledByDetailedSgs: boolean;
  startDelaySec: number;
  minSgSec: number;
  fgSec: number;
  endDelaySec: number;
  intergreenSec: number;
} {
  const parts = resolveStageTimingParts(stage);
  const minSgFallback = Math.max(0, stage.pedSgSec ?? 0);
  const fgFallback = Math.max(0, stage.pedFgSec ?? 0);
  const fallbackDuration =
    parts.startDelaySec + minSgFallback + fgFallback + parts.endDelaySec;

  if (!scenario.advancedOptions?.enableDetailedPedPhases) {
    return {
      durationSec: fallbackDuration,
      controllingCrossingIds: [],
      isControlledByDetailedSgs: false,
      startDelaySec: parts.startDelaySec,
      minSgSec: minSgFallback,
      fgSec: fgFallback,
      endDelaySec: parts.endDelaySec,
      intergreenSec: parts.intergreenSec,
    };
  }

  const singleStageCrossings = scenario.pedestrianCrossings
    .map((ped) => resolvePedCrossingPhasing(ped, scenario.stages))
    .filter((res) => res.stageIds.length === 1 && res.stageIds[0] === stage.id);

  if (singleStageCrossings.length === 0) {
    return {
      durationSec: fallbackDuration,
      controllingCrossingIds: [],
      isControlledByDetailedSgs: false,
      startDelaySec: parts.startDelaySec,
      minSgSec: minSgFallback,
      fgSec: fgFallback,
      endDelaySec: parts.endDelaySec,
      intergreenSec: parts.intergreenSec,
    };
  }

  const maxWindow = Math.max(...singleStageCrossings.map((c) => c.minRequiredWindowSec));
  const winners = singleStageCrossings.filter((c) => c.minRequiredWindowSec === maxWindow);
  const controllingSgLabel = winners.map((w) => `SG ${w.sgCode}`).join(', ');
  const controllingCrossingIds = winners.map((w) => w.crossingId);
  const rep = winners[0];

  return {
    durationSec: maxWindow,
    controllingSgLabel,
    controllingCrossingIds,
    isControlledByDetailedSgs: true,
    startDelaySec: rep.startDelaySec,
    minSgSec: rep.minSgSec,
    fgSec: rep.fgSec,
    endDelaySec: rep.endDelaySec,
    intergreenSec: rep.startDelaySec + rep.endDelaySec,
  };
}

