import { describe, expect, it } from 'vitest';
import { createCswrSampleProject } from '../../data/presets';
import {
  applyLiveAutoBalance,
  autoBalanceAllArms,
  getScenarioFlowSyncSummary,
} from '../laneBalancer';
import { calculateScenario } from '../rcCalculator';

describe('Auto-Balance y Solver (Goal Seek replacement)', () => {
  const project = createCswrSampleProject();

  it('reproduces CSWR AM Arm 1 Goal Seek split and keeps all turns balanced', () => {
    const am = project.scenarios[0];
    // Perturb flows intentionally before auto-balancing
    const perturbed = {
      ...am,
      laneGroups: am.laneGroups.map((lg) => ({
        ...lg,
        flowLeft: lg.allowedTurns.includes('L') ? 10 : 0,
        flowStraight: lg.allowedTurns.includes('S') ? 50 : 0,
      })),
    };

    const balanced = autoBalanceAllArms(perturbed, false);
    const res = calculateScenario(balanced);

    // Verify Arm 1 flare lane hits exact 30m cap (145.16129) and remaining two lanes equalize y
    expect(balanced.laneGroups[0].flowLeft).toBeCloseTo(145.16129032258064, 4);
    expect(balanced.laneGroups[0].flowStraight).toBeCloseTo(0, 4);
    expect(balanced.laneGroups[1].flowStraight).toBeCloseTo(209.51827956989246, 3);
    expect(balanced.laneGroups[2].flowStraight).toBeCloseTo(812.4817204301075, 3);
    expect(Math.abs(res.laneResults[1].y - res.laneResults[2].y)).toBeLessThan(1e-5);

    // Verify total demand conservation across every arm
    for (const ab of res.armBalances) {
      expect(ab.assignedLeft).toBeCloseTo(ab.demandLeft, 5);
      expect(ab.assignedStraight).toBeCloseTo(ab.demandStraight, 5);
      expect(ab.assignedRight).toBeCloseTo(ab.demandRight, 5);
    }
  });

  it('equalizes all 3 lanes on CSWR PM Arm 3 (Tai Nan West St) automatically', () => {
    const pm = project.scenarios[1];
    const balanced = autoBalanceAllArms(pm, false);
    const res = calculateScenario(balanced);

    const y3a = res.laneResults[4].y;
    const y3a3b = res.laneResults[5].y;
    const y3b3c = res.laneResults[6].y;

    expect(Math.abs(y3a - y3a3b)).toBeLessThan(1e-4);
    expect(Math.abs(y3a3b - y3b3c)).toBeLessThan(1e-4);

    // Integer rounding mode preserves exact total demand
    const balancedInt = autoBalanceAllArms(pm, true);
    const resInt = calculateScenario(balancedInt);
    for (const ab of resInt.armBalances) {
      expect(ab.assignedLeft).toBeCloseTo(ab.demandLeft, 5);
      expect(ab.assignedStraight).toBeCloseTo(ab.demandStraight, 5);
      expect(ab.assignedRight).toBeCloseTo(ab.demandRight, 5);
    }
  });

  it('keeps flowLocked lanes fixed while balancing remaining demand across unlocked lanes (and supports integer rounding)', () => {
    const am = project.scenarios[0];
    // Split Arm 2 (demand S=1348) into 1 locked straight lane (300 pcu/h) + 2 unlocked straight lanes
    const withLockedSegregated = {
      ...am,
      laneGroups: [
        ...am.laneGroups.filter((lg) => lg.armId !== 'arm2'),
        {
          id: 'lg-2-lock',
          armId: 'arm2',
          label: '2-Lock',
          stageId: 'A',
          laneWidthM: 3.0,
          numLanes: 1,
          turningRadiusM: 0,
          opposing: false,
          nearside: 'N' as const,
          uphillGradientPct: 0,
          flareLengthM: 0,
          shareEffectPcu: 0,
          allowedTurns: ['S'] as ('L' | 'S' | 'R')[],
          flowLeft: 0,
          flowStraight: 300,
          flowRight: 0,
          flowLocked: true,
          greenOffsetSec: 0,
        },
        {
          id: 'lg-2-u1',
          armId: 'arm2',
          label: '2-U1',
          stageId: 'A',
          laneWidthM: 3.2,
          numLanes: 1,
          turningRadiusM: 0,
          opposing: false,
          nearside: 'none' as const,
          uphillGradientPct: 0,
          flareLengthM: 0,
          shareEffectPcu: 0,
          allowedTurns: ['S'] as ('L' | 'S' | 'R')[],
          flowLeft: 0,
          flowStraight: 0,
          flowRight: 0,
          greenOffsetSec: 0,
        },
        {
          id: 'lg-2-u2',
          armId: 'arm2',
          label: '2-U2',
          stageId: 'A',
          laneWidthM: 3.5,
          numLanes: 1,
          turningRadiusM: 0,
          opposing: false,
          nearside: 'none' as const,
          uphillGradientPct: 0,
          flareLengthM: 0,
          shareEffectPcu: 0,
          allowedTurns: ['S'] as ('L' | 'S' | 'R')[],
          flowLeft: 0,
          flowStraight: 0,
          flowRight: 0,
          greenOffsetSec: 0,
        },
      ],
    };

    const balanced = autoBalanceAllArms(withLockedSegregated, false);
    const res = calculateScenario(balanced, project.meta);
    const locked = balanced.laneGroups.find((l) => l.id === 'lg-2-lock')!;
    const u1 = balanced.laneGroups.find((l) => l.id === 'lg-2-u1')!;
    const u2 = balanced.laneGroups.find((l) => l.id === 'lg-2-u2')!;
    const lrU1 = res.laneResults.find((r) => r.laneId === 'lg-2-u1')!;
    const lrU2 = res.laneResults.find((r) => r.laneId === 'lg-2-u2')!;

    expect(locked.flowStraight).toBe(300);
    expect(u1.flowStraight + u2.flowStraight).toBeCloseTo(1048, 5);
    expect(Math.abs(lrU1.y - lrU2.y)).toBeLessThan(1e-5);
    expect(res.armBalances[1].assignedStraight).toBeCloseTo(1348, 5);
    expect(res.armBalances[1].balanced).toBe(true);

    // Integer rounding leaves locked lane untouched and sums unlocked flows to remaining 1048
    const balancedInt = autoBalanceAllArms(withLockedSegregated, true);
    const lockedInt = balancedInt.laneGroups.find((l) => l.id === 'lg-2-lock')!;
    const u1Int = balancedInt.laneGroups.find((l) => l.id === 'lg-2-u1')!;
    const u2Int = balancedInt.laneGroups.find((l) => l.id === 'lg-2-u2')!;
    expect(lockedInt.flowStraight).toBe(300);
    expect(Number.isInteger(u1Int.flowStraight)).toBe(true);
    expect(Number.isInteger(u2Int.flowStraight)).toBe(true);
    expect(u1Int.flowStraight + u2Int.flowStraight).toBe(1048);

    // Over-demand locked flow zeros unlocked lanes and triggers ARM_FLOW_MISMATCH
    const overLocked = {
      ...withLockedSegregated,
      laneGroups: withLockedSegregated.laneGroups.map((l) =>
        l.id === 'lg-2-lock' ? { ...l, flowStraight: 1500 } : l,
      ),
    };
    const balancedOver = autoBalanceAllArms(overLocked, false);
    const resOver = calculateScenario(balancedOver, project.meta);
    expect(balancedOver.laneGroups.find((l) => l.id === 'lg-2-lock')!.flowStraight).toBe(1500);
    expect(balancedOver.laneGroups.find((l) => l.id === 'lg-2-u1')!.flowStraight).toBe(0);
    expect(balancedOver.laneGroups.find((l) => l.id === 'lg-2-u2')!.flowStraight).toBe(0);
    expect(resOver.alerts.some((a) => a.code === 'ARM_FLOW_MISMATCH')).toBe(true);
  });

  it('applyLiveAutoBalance rebalances only target arm with integer rounding by default and skips when disabled', () => {
    const am = project.scenarios[0];
    // Increase Arm 1 straight movement (1b) from 1022 to 1200 and touch Arm 3 intentionally to confirm Arm 3 is untouched
    const modified = {
      ...am,
      arms: am.arms.map((arm) =>
        arm.id === 'arm1'
          ? {
              ...arm,
              movements: arm.movements.map((m) => (m.id === '1b' ? { ...m, flowPcu: 1200 } : m)),
            }
          : arm,
      ),
      laneGroups: am.laneGroups.map((lg) =>
        lg.armId === 'arm3' ? { ...lg, flowLeft: lg.flowLeft + 5 } : lg,
      ),
    };

    const synced = applyLiveAutoBalance(modified, ['arm1']);
    const arm1Lanes = synced.laneGroups.filter((lg) => lg.armId === 'arm1');
    const sumArm1L = arm1Lanes.reduce((s, l) => s + l.flowLeft, 0);
    const sumArm1S = arm1Lanes.reduce((s, l) => s + l.flowStraight, 0);
    expect(sumArm1L).toBe(324);
    expect(sumArm1S).toBe(1200);
    arm1Lanes.forEach((l) => {
      expect(Number.isInteger(l.flowLeft)).toBe(true);
      expect(Number.isInteger(l.flowStraight)).toBe(true);
    });
    // Arm 3 should not be rebalanced when targetArmIds === ['arm1']
    expect(synced.laneGroups.find((l) => l.id === am.laneGroups[4].id)!.flowLeft).toBe(
      am.laneGroups[4].flowLeft + 5,
    );

    // When autoBalanceFlows is explicitly false, applyLiveAutoBalance is a pure no-op
    const manualMode = {
      ...modified,
      advancedOptions: {
        ...modified.advancedOptions,
        autoBalanceFlows: false,
      },
    };
    expect(applyLiveAutoBalance(manualMode, ['arm1'])).toBe(manualMode);
  });

  it('getScenarioFlowSyncSummary distinguishes healthy, fixable mismatch, missing coverage, and y imbalance', () => {
    const am = project.scenarios[0];
    const healthyRes = calculateScenario(am, project.meta);
    const healthySync = getScenarioFlowSyncSummary(am, healthyRes);
    expect(healthySync.hasAnyFlowIssue).toBe(false);
    expect(healthySync.hasFlowMismatch).toBe(false);
    expect(healthySync.hasYImbalance).toBe(false);

    // 1. Fixable mismatch (demand updated in Arm 1, lane flows not yet balanced)
    const mismatched = {
      ...am,
      arms: am.arms.map((arm) =>
        arm.id === 'arm1'
          ? {
              ...arm,
              movements: arm.movements.map((m) => (m.id === '1b' ? { ...m, flowPcu: 1300 } : m)),
            }
          : arm,
      ),
    };
    const mismatchSync = getScenarioFlowSyncSummary(
      mismatched,
      calculateScenario(mismatched, project.meta),
    );
    expect(mismatchSync.hasFlowMismatch).toBe(true);
    expect(mismatchSync.canFixWithAutoBalance).toBe(true);
    expect(mismatchSync.missingCoverageArms).toHaveLength(0);

    // 2. Missing turn coverage on Arm 2 (demand has Right turn, no lane allows R)
    const missingTurn = {
      ...am,
      arms: am.arms.map((arm) =>
        arm.id === 'arm2'
          ? {
              ...arm,
              movements: [...arm.movements, { id: '2b', turn: 'R' as const, flowPcu: 150 }],
            }
          : arm,
      ),
    };
    const missingSync = getScenarioFlowSyncSummary(
      missingTurn,
      calculateScenario(missingTurn, project.meta),
    );
    expect(missingSync.hasFlowMismatch).toBe(true);
    expect(missingSync.missingCoverageArmIds).toContain('arm2');
    expect(missingSync.canFixWithAutoBalance).toBe(false);

    // 3. Matched total demand on Arm 1, but skewed between parallel unlocked lanes (ySpread > 0.015)
    const arm1NonFlare = am.laneGroups.filter(
      (lg) => lg.armId === 'arm1' && lg.flareLengthM <= 0 && lg.allowedTurns.includes('S'),
    );
    expect(arm1NonFlare).toHaveLength(2);
    const skewedY = {
      ...am,
      laneGroups: am.laneGroups.map((lg) => {
        if (lg.id === arm1NonFlare[0].id) {
          return { ...lg, flowStraight: lg.flowStraight + 250 };
        }
        if (lg.id === arm1NonFlare[1].id) {
          return { ...lg, flowStraight: lg.flowStraight - 250 };
        }
        return lg;
      }),
    };
    const skewedSync = getScenarioFlowSyncSummary(
      skewedY,
      calculateScenario(skewedY, project.meta),
    );
    expect(skewedSync.hasFlowMismatch).toBe(false);
    expect(skewedSync.hasYImbalance).toBe(true);
    expect(skewedSync.canFixWithAutoBalance).toBe(true);
  });
});
