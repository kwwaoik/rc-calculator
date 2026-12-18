import type {
  ApproachArm,
  ArmFlowBalance,
  LaneGroup,
  ScenarioData,
  ScenarioResult,
  TurningType,
} from '../types/rc';
import { computeLaneSaturationFlow } from './rcCalculator';
import { getLaneStageIds } from './stageTiming';

function getFlow(lane: LaneGroup, turn: TurningType): number {
  if (turn === 'L') return lane.flowLeft;
  if (turn === 'S') return lane.flowStraight;
  return lane.flowRight;
}

function setFlow(lane: LaneGroup, turn: TurningType, value: number): void {
  const clean = Math.max(0, value);
  if (turn === 'L') lane.flowLeft = clean;
  else if (turn === 'S') lane.flowStraight = clean;
  else lane.flowRight = clean;
}

function getOtherFlowSum(lane: LaneGroup, excludeTurn: TurningType): number {
  return (
    (excludeTurn === 'L' ? 0 : lane.flowLeft) +
    (excludeTurn === 'S' ? 0 : lane.flowStraight) +
    (excludeTurn === 'R' ? 0 : lane.flowRight)
  );
}

function getLaneY(
  lane: LaneGroup,
  cycleTimeSec: number,
  options: ScenarioData['advancedOptions'],
): number {
  return computeLaneSaturationFlow(lane, cycleTimeSec, options).y;
}

function getFlareCap(lane: LaneGroup, cycleTimeSec: number): number {
  if (lane.flareLengthM <= 0 || cycleTimeSec <= 0) return Infinity;
  return (lane.flareLengthM / 6) * (3600 / cycleTimeSec);
}

export function autoBalanceArmLanes(
  arm: ApproachArm,
  allLaneGroups: LaneGroup[],
  cycleTimeSec: number,
  options: ScenarioData['advancedOptions'],
  roundToInteger = false,
  scenario?: ScenarioData,
): LaneGroup[] {
  const C = Math.max(1, cycleTimeSec || 1);
  const cloned = allLaneGroups.map((lg) => ({ ...lg }));
  const armLanes = cloned.filter((lg) => lg.armId === arm.id);
  if (armLanes.length === 0) return cloned;

  const demands: Record<TurningType, number> = { L: 0, S: 0, R: 0 };
  for (const m of arm.movements) {
    demands[m.turn] += Math.max(0, m.flowPcu || 0);
  }

  const lockedLanes = armLanes.filter((l) => Boolean(l.flowLocked));
  const unlockedLanes = armLanes.filter((l) => !l.flowLocked);
  if (unlockedLanes.length === 0) return cloned;

  const lockedTotals: Record<TurningType, number> = { L: 0, S: 0, R: 0 };
  for (const lane of lockedLanes) {
    lockedTotals.L += Math.max(0, lane.flowLeft || 0);
    lockedTotals.S += Math.max(0, lane.flowStraight || 0);
    lockedTotals.R += Math.max(0, lane.flowRight || 0);
  }

  const remainingDemands: Record<TurningType, number> = {
    L: Math.max(0, demands.L - lockedTotals.L),
    S: Math.max(0, demands.S - lockedTotals.S),
    R: Math.max(0, demands.R - lockedTotals.R),
  };

  // Reset flows ONLY on unlocked lanes before redistributing
  for (const lane of unlockedLanes) {
    lane.flowLeft = 0;
    lane.flowStraight = 0;
    lane.flowRight = 0;
  }

  // Step 1: Initial valid allocation respecting allowedTurns and flare caps
  // Allocate turning movements (L, R) first so flare turning bays fill up before straight through
  const turnOrder: TurningType[] = ['L', 'R', 'S'];
  for (const turn of turnOrder) {
    let remaining = remainingDemands[turn];
    if (remaining <= 0) continue;

    const eligible = unlockedLanes.filter((l) => l.allowedTurns.includes(turn));
    if (eligible.length === 0) continue;

    const flareEligible = eligible.filter((l) => l.flareLengthM > 0);
    const nonFlareEligible = eligible.filter((l) => l.flareLengthM <= 0);

    // Fill flare lanes first if turning or if no non-flare lane exists
    for (const fl of flareEligible) {
      if (remaining <= 0) break;
      const cap = getFlareCap(fl, C);
      const used = fl.flowLeft + fl.flowStraight + fl.flowRight;
      const avail = Math.max(0, cap - used);
      if (avail <= 0) continue;

      // If this flare lane is dedicated to turning or no non-flare lane accepts this turn,
      // or if this turn is L/R on a flare bay, allocate up to avail
      const isTurnOnFlare = turn !== 'S' || nonFlareEligible.length === 0 || fl.allowedTurns.length === 1;
      if (isTurnOnFlare) {
        const take = Math.min(remaining, avail);
        setFlow(fl, turn, getFlow(fl, turn) + take);
        remaining -= take;
      }
    }

    if (remaining > 0) {
      const targets = nonFlareEligible.length > 0 ? nonFlareEligible : eligible;
      const totalWeight = targets.reduce((acc, l) => acc + Math.max(1, l.numLanes), 0);
      for (const l of targets) {
        const share = (remaining * Math.max(1, l.numLanes)) / totalWeight;
        setFlow(l, turn, getFlow(l, turn) + share);
      }
    }
  }

  // Step 2: Coordinate-descent pairwise bisection across (turn, laneA, laneB)
  // Balances y across shared/parallel unlocked lanes on the same arm & stage while respecting flare caps
  for (let iter = 0; iter < 60; iter++) {
    let maxChange = 0;
    for (const turn of ['L', 'S', 'R'] as TurningType[]) {
      const eligible = unlockedLanes.filter((l) => l.allowedTurns.includes(turn));
      if (eligible.length < 2) continue;

      for (let i = 0; i < eligible.length; i++) {
        for (let j = i + 1; j < eligible.length; j++) {
          const laneA = eligible[i];
          const laneB = eligible[j];
          // Only balance lanes operating on the exact same active stage set
          const stageKeyA = scenario
            ? getLaneStageIds(laneA, scenario).join('+')
            : (laneA.stageIds && laneA.stageIds.length > 0 ? laneA.stageIds : [laneA.stageId]).join('+');
          const stageKeyB = scenario
            ? getLaneStageIds(laneB, scenario).join('+')
            : (laneB.stageIds && laneB.stageIds.length > 0 ? laneB.stageIds : [laneB.stageId]).join('+');
          if (stageKeyA !== stageKeyB) continue;

          const fA = getFlow(laneA, turn);
          const fB = getFlow(laneB, turn);
          const totalT = fA + fB;
          if (totalT <= 1e-9) continue;

          const capA = getFlareCap(laneA, C);
          const capB = getFlareCap(laneB, C);
          const otherA = getOtherFlowSum(laneA, turn);
          const otherB = getOtherFlowSum(laneB, turn);

          const maxA = Number.isFinite(capA) ? Math.max(0, capA - otherA) : totalT;
          const maxB = Number.isFinite(capB) ? Math.max(0, capB - otherB) : totalT;

          const lo = Math.max(0, totalT - maxB);
          const hi = Math.min(totalT, maxA);
          if (lo >= hi - 1e-9) continue;

          const evalDiff = (x: number): number => {
            setFlow(laneA, turn, x);
            setFlow(laneB, turn, totalT - x);
            return getLaneY(laneA, C, options) - getLaneY(laneB, C, options);
          };

          const diffLo = evalDiff(lo);
          let bestX: number;
          if (diffLo >= 0) {
            bestX = lo;
          } else {
            const diffHi = evalDiff(hi);
            if (diffHi <= 0) {
              bestX = hi;
            } else {
              let left = lo;
              let right = hi;
              for (let step = 0; step < 48; step++) {
                const mid = 0.5 * (left + right);
                if (evalDiff(mid) < 0) left = mid;
                else right = mid;
              }
              bestX = 0.5 * (left + right);
            }
          }

          setFlow(laneA, turn, bestX);
          setFlow(laneB, turn, totalT - bestX);
          maxChange = Math.max(maxChange, Math.abs(bestX - fA));
        }
      }
    }
    if (maxChange < 1e-7) break;
  }

  if (roundToInteger) {
    for (const turn of ['L', 'S', 'R'] as TurningType[]) {
      const targetSum = Math.max(0, Math.round(remainingDemands[turn]));
      const eligible = unlockedLanes.filter((l) => l.allowedTurns.includes(turn));
      if (eligible.length === 0) continue;

      const rawVals = eligible.map((l) => getFlow(l, turn));
      const floored = rawVals.map((v) => Math.floor(v));
      let diff = targetSum - floored.reduce((a, b) => a + b, 0);

      const indices = eligible
        .map((_, idx) => ({ idx, frac: rawVals[idx] - floored[idx] }))
        .sort((a, b) => b.frac - a.frac);

      let k = 0;
      while (diff > 0 && k < indices.length) {
        const lane = eligible[indices[k].idx];
        const cap = getFlareCap(lane, C);
        const curTotal = lane.flowLeft + lane.flowStraight + lane.flowRight;
        // Skip exceeding flare cap if rounding up pushes flare over its cap
        if (!Number.isFinite(cap) || curTotal - rawVals[indices[k].idx] + floored[indices[k].idx] + 1 <= cap + 1e-6) {
          floored[indices[k].idx] += 1;
          diff--;
        }
        k++;
      }
      // If any diff remains because of flare cap check, allocate to largest non-flare lane
      if (diff > 0) {
        const fallbackIdx = eligible.findIndex((l) => l.flareLengthM <= 0);
        const idx = fallbackIdx >= 0 ? fallbackIdx : 0;
        floored[idx] += diff;
      }

      eligible.forEach((l, idx) => setFlow(l, turn, floored[idx]));
    }
  }

  return cloned;
}

export function autoBalanceAllArms(
  scenario: ScenarioData,
  roundToInteger = false,
): ScenarioData {
  let updatedLanes = scenario.laneGroups.map((lg) => ({ ...lg }));
  for (const arm of scenario.arms) {
    updatedLanes = autoBalanceArmLanes(
      arm,
      updatedLanes,
      scenario.cycleTimeSec,
      scenario.advancedOptions,
      roundToInteger,
      scenario,
    );
  }
  return {
    ...scenario,
    laneGroups: updatedLanes,
  };
}

export function applyLiveAutoBalance(
  scenario: ScenarioData,
  targetArmIds?: string[],
): ScenarioData {
  if ((scenario.advancedOptions?.autoBalanceFlows ?? true) === false) {
    return scenario;
  }
  const roundInt = scenario.advancedOptions?.autoBalanceInteger ?? true;
  if (!targetArmIds || targetArmIds.length === 0) {
    return autoBalanceAllArms(scenario, roundInt);
  }
  const targetSet = new Set(targetArmIds);
  let updatedLanes = scenario.laneGroups.map((lg) => ({ ...lg }));
  for (const arm of scenario.arms) {
    if (!targetSet.has(arm.id)) continue;
    updatedLanes = autoBalanceArmLanes(
      arm,
      updatedLanes,
      scenario.cycleTimeSec,
      scenario.advancedOptions,
      roundInt,
      scenario,
    );
  }
  return {
    ...scenario,
    laneGroups: updatedLanes,
  };
}

export interface FlowSyncSummary {
  mismatchArms: ArmFlowBalance[];
  imbalancedArms: ArmFlowBalance[];
  missingCoverageArms: ArmFlowBalance[];
  missingCoverageArmIds: string[];
  canFixWithAutoBalance: boolean;
  hasFlowMismatch: boolean;
  hasYImbalance: boolean;
  cycleMismatch: boolean;
  hasAnyFlowIssue: boolean;
}

export function getScenarioFlowSyncSummary(
  scenario: ScenarioData,
  result: ScenarioResult,
): FlowSyncSummary {
  const mismatchArms: ArmFlowBalance[] = [];
  const imbalancedArms: ArmFlowBalance[] = [];
  const missingCoverageArms: ArmFlowBalance[] = [];

  for (const ab of result.armBalances) {
    const armLanes = scenario.laneGroups.filter((lg) => lg.armId === ab.armId);
    const hasMismatch =
      Math.abs(ab.assignedLeft - ab.demandLeft) > 0.5 ||
      Math.abs(ab.assignedStraight - ab.demandStraight) > 0.5 ||
      Math.abs(ab.assignedRight - ab.demandRight) > 0.5;

    if (hasMismatch) {
      mismatchArms.push(ab);

      let missingCov = armLanes.length === 0;
      if (!missingCov) {
        for (const turn of ['L', 'S', 'R'] as TurningType[]) {
          const demand =
            turn === 'L' ? ab.demandLeft : turn === 'S' ? ab.demandStraight : ab.demandRight;
          const lockedTotal = armLanes
            .filter((l) => Boolean(l.flowLocked))
            .reduce(
              (sum, l) =>
                sum +
                Math.max(
                  0,
                  turn === 'L' ? l.flowLeft : turn === 'S' ? l.flowStraight : l.flowRight,
                ),
              0,
            );
          const hasUnlockedForTurn = armLanes.some(
            (l) => !l.flowLocked && l.allowedTurns.includes(turn),
          );
          if (
            (demand > 0.5 && !hasUnlockedForTurn && Math.abs(demand - lockedTotal) > 0.5) ||
            lockedTotal > demand + 0.5
          ) {
            missingCov = true;
            break;
          }
        }
      }
      if (missingCov) {
        missingCoverageArms.push(ab);
      }
    } else if (!ab.balanced) {
      imbalancedArms.push(ab);
    }
  }

  const missingCoverageArmIds = missingCoverageArms.map((a) => a.armId);
  const canFixWithAutoBalance =
    mismatchArms.some((a) => !missingCoverageArmIds.includes(a.armId)) ||
    imbalancedArms.length > 0;

  return {
    mismatchArms,
    imbalancedArms,
    missingCoverageArms,
    missingCoverageArmIds,
    canFixWithAutoBalance,
    hasFlowMismatch: mismatchArms.length > 0,
    hasYImbalance: imbalancedArms.length > 0,
    cycleMismatch: scenario.cycleTimeSec > 0 && result.totalDemandPcu > 0 && !result.cycleBalanced,
    hasAnyFlowIssue: mismatchArms.length > 0 || imbalancedArms.length > 0,
  };
}

export function autoAllocateGreenTimes(scenario: ScenarioData): ScenarioData {
  return {
    ...scenario,
    stages: scenario.stages.map((s) => {
      const next = { ...s };
      delete next.manualGreenSec;
      return next;
    }),
    laneGroups: scenario.laneGroups.map((lg) => {
      const next = { ...lg };
      delete next.manualGreenSec;
      return next;
    }),
  };
}
