import { describe, expect, it } from 'vitest';
import { createTemplateProject } from '../../data/presets';
import { applyLiveAutoBalance, getScenarioFlowSyncSummary } from '../laneBalancer';
import {
  buildDraftStages,
  buildProjectFromQuickDraft,
  createQuickDraftFromPreset,
  detectOpposingRightTurns,
  QUICK_SKELETON_PRESETS,
  seedDetailedPedCrossings,
  syncQuickDraftState,
  updateDraftStageConfig,
  validateQuickDraft,
} from '../quickJunctionBuilder';
import { calculateScenario } from '../rcCalculator';

const STRUCTURAL_ERROR_CODES = new Set([
  'UNMATCHED_LANE',
  'SHARED_LANE_STAGE_CONFLICT',
  'ARM_FLOW_MISMATCH',
]);

describe('quickJunctionBuilder engine', () => {
  it('builds valid zero-flow projects with zero structural errors for all 5 HK skeleton presets', () => {
    for (const preset of QUICK_SKELETON_PRESETS) {
      const draft = createQuickDraftFromPreset(preset.id, 'en');
      expect(validateQuickDraft(draft, 'en')).toEqual([]);

      const proj = buildProjectFromQuickDraft(draft, { idSuffix: `test-${preset.id}` });
      expect(proj.scenarios).toHaveLength(1);
      const sc = proj.scenarios[0];

      // All flows must start cleanly at 0 and manualGreenSec must NOT be set on created project
      expect(sc.arms.length).toBeGreaterThan(0);
      for (const arm of sc.arms) {
        for (const mv of arm.movements) {
          expect(mv.flowPcu).toBe(0);
        }
      }
      for (const st of sc.stages) {
        expect(st.manualGreenSec).toBeUndefined();
      }
      for (const lg of sc.laneGroups) {
        expect(lg.flowLeft).toBe(0);
        expect(lg.flowStraight).toBe(0);
        expect(lg.flowRight).toBe(0);
        if (!lg.allowedTurns.includes('L') && !lg.allowedTurns.includes('R')) {
          expect(lg.turningRadiusM).toBe(0);
        } else {
          expect(lg.turningRadiusM).toBeGreaterThanOrEqual(3);
        }
      }

      const res = calculateScenario(sc, proj.meta);
      expect(Number.isFinite(res.sumY)).toBe(true);
      expect(Number.isFinite(res.lostTimeSec)).toBe(true);
      const structuralErrors = res.alerts.filter((a) => STRUCTURAL_ERROR_CODES.has(a.code));
      expect(structuralErrors).toEqual([]);
    }
  });

  it('produces physically valid movements for South-stem T-junction presets (W/E/S)', () => {
    for (const id of ['t-2veh', 't-2veh-ped'] as const) {
      const draft = createQuickDraftFromPreset(id, 'zh');
      const proj = buildProjectFromQuickDraft(draft);
      const sc = proj.scenarios[0];
      const byDir = new Map(sc.arms.map((a) => [a.direction, a]));

      expect(Array.from(byDir.keys())).toEqual(['W', 'E', 'S']);
      expect(byDir.get('W')!.movements.map((m) => m.turn)).toEqual(['S', 'R']);
      expect(byDir.get('E')!.movements.map((m) => m.turn)).toEqual(['L', 'S']);
      expect(byDir.get('S')!.movements.map((m) => m.turn)).toEqual(['L', 'R']);

      if (id === 't-2veh-ped') {
        expect(sc.stages.map((s) => `${s.id}:${s.type}`)).toEqual([
          'A:vehicle',
          'B:vehicle',
          'C:pedestrian',
        ]);
      }
    }
  });

  it('reconstructs J1361 features: Filter Arrow (SG 4 B->C), Indicative Arrow (SG 5), Opposing auto-detection, and 4 detailed Ped SGs', () => {
    let draft = createQuickDraftFromPreset('custom', 'en');
    draft.jcnNo = '1361';
    draft.jcnName = "Austin Rd / Cox's Rd";
    draft.cycleTimeSec = 130;

    // Enable W, E, N (disable S)
    draft.arms = draft.arms.map((a) => {
      if (a.direction === 'W') {
        return {
          ...a,
          enabled: true,
          name: 'Austin Rd (EB)',
          defaultWidthM: 2.75,
          lanes: [
            { id: 'w1', allowedTurns: ['L', 'S'], numLanes: 1, laneWidthM: 2.75, nearside: 'N' },
            { id: 'w2', allowedTurns: ['S'], numLanes: 1, laneWidthM: 2.75, nearside: 'none' },
          ],
        };
      }
      if (a.direction === 'E') {
        return {
          ...a,
          enabled: true,
          name: 'Austin Rd (WB)',
          defaultWidthM: 3.0,
          lanes: [
            { id: 'e1', allowedTurns: ['L', 'S'], numLanes: 1, laneWidthM: 3.0, nearside: 'N' },
            { id: 'e2', allowedTurns: ['S', 'R'], numLanes: 1, laneWidthM: 3.0, nearside: 'none' },
          ],
        };
      }
      if (a.direction === 'N') {
        return {
          ...a,
          enabled: true,
          name: "Cox's Rd (SB)",
          defaultWidthM: 3.0,
          lanes: [
            { id: 'n1', allowedTurns: ['L'], numLanes: 1, laneWidthM: 3.0, nearside: 'N' },
            { id: 'n2', allowedTurns: ['S', 'R'], numLanes: 1, laneWidthM: 3.0, nearside: 'none' },
          ],
        };
      }
      return { ...a, enabled: false };
    });

    // 3 vehicle stages + Ped stage at Stage D
    draft = updateDraftStageConfig(draft, {
      vehicleStageCount: 3,
      hasPedStage: true,
      pedStagePos: 3,
    });

    // Configure movements like J1361
    draft.movements = draft.movements.map((m) => {
      if (m.armId === 'arm-w') {
        return { ...m, sgCode: '1', stageIds: ['A'], ecoSec: 6 };
      }
      if (m.armId === 'arm-e' && (m.turn === 'L' || m.turn === 'S')) {
        return { ...m, sgCode: '2', stageIds: ['A', 'B'], ecoSec: 1 };
      }
      if (m.armId === 'arm-e' && m.turn === 'R') {
        return { ...m, sgCode: '5', stageIds: ['B'], signalType: 'indicative-eco', lsSec: 1, ecoSec: 1 };
      }
      if (m.armId === 'arm-n' && m.turn === 'L') {
        return {
          ...m,
          sgCode: '4',
          stageIds: ['B', 'C'],
          signalType: 'filter-early',
          filterStageIds: ['B'],
        };
      }
      if (m.armId === 'arm-n') {
        return { ...m, sgCode: '3', stageIds: ['C'] };
      }
      return m;
    });

    draft.useDetailedPed = true;
    draft.pedCrossings = seedDetailedPedCrossings(draft, 'en').concat({
      id: 'qped-4',
      sgCode: '9',
      name: 'Pine Tree Rd',
      stageIds: ['D'],
      startDelaySec: 9,
      providedSgSec: 9,
      providedFgSec: 7,
      endDelaySec: 1,
      crossingWidthM: 6,
    });
    draft = syncQuickDraftState(draft);

    expect(validateQuickDraft(draft, 'en')).toEqual([]);

    // Opposing auto-detection must detect arm-e Right opposing arm-w Straight in Stage A (via shared S+R lane)
    const opp = detectOpposingRightTurns(draft);
    expect(opp['arm-e']).toBe(true);
    expect(opp['arm-n']).toBe(false);

    const proj = buildProjectFromQuickDraft(draft);
    let sc = proj.scenarios[0];

    expect(sc.advancedOptions.enableDetailedPedPhases).toBe(true);
    expect(sc.advancedOptions.enablePedestrianCheck).toBe(true);
    expect(sc.pedestrianCrossings).toHaveLength(4);

    const armELane2 = sc.laneGroups.find((l) => l.armId === 'arm-e' && l.allowedTurns.includes('R'));
    expect(armELane2?.opposing).toBe(true);
    expect(armELane2?.stageIds).toEqual(['A', 'B']);

    const armNLane1 = sc.laneGroups.find((l) => l.armId === 'arm-n' && l.allowedTurns.includes('L'));
    expect(armNLane1?.stageIds).toEqual(['B', 'C']);

    // Now simulate entering traffic flows in Step 1B and verify finite RC + zero structural alerts
    const flowLookup: Record<string, Record<string, number>> = {
      'arm-w': { L: 85, S: 734 },
      'arm-e': { L: 104, S: 786, R: 184 },
      'arm-n': { L: 166, S: 37, R: 46 },
    };
    sc = applyLiveAutoBalance({
      ...sc,
      arms: sc.arms.map((arm) => ({
        ...arm,
        movements: arm.movements.map((mv) => ({
          ...mv,
          flowPcu: flowLookup[arm.id]?.[mv.turn] ?? 0,
        })),
      })),
    });

    const res = calculateScenario(sc, proj.meta);
    expect(Number.isFinite(res.rcCyclePct)).toBe(true);
    expect(res.rcCyclePct).toBeGreaterThan(20);
    expect(res.alerts.filter((a) => STRUCTURAL_ERROR_CODES.has(a.code))).toEqual([]);
  });

  it('supports placing Ped Stage in the middle (Stage B, like J3380) and remaps movement stages cleanly', () => {
    let draft = createQuickDraftFromPreset('t-2veh-ped', 'en');
    // Before nudging: A=Veh, B=Veh, C=Ped; Arm S runs on Stage B
    expect(buildDraftStages(draft).map((s) => `${s.id}:${s.type}`)).toEqual([
      'A:vehicle',
      'B:vehicle',
      'C:pedestrian',
    ]);
    expect(draft.movements.find((m) => m.armId === 'arm-s' && m.turn === 'L')?.stageIds).toEqual(['B']);

    // Set multi-lane on W straight-only (numLanes: 2)
    draft = {
      ...draft,
      arms: draft.arms.map((a) =>
        a.direction === 'W'
          ? {
              ...a,
              lanes: [
                { id: 'w1', allowedTurns: ['S'], numLanes: 2, laneWidthM: 3.0, nearside: 'none' },
                { id: 'w2', allowedTurns: ['R'], numLanes: 1, laneWidthM: 3.0, nearside: 'none' },
              ],
            }
          : a,
      ),
    };

    // Nudge Ped stage left to position 1 -> A:Veh, B:Ped, C:Veh
    draft = updateDraftStageConfig(draft, { pedStagePos: 1 });
    expect(buildDraftStages(draft).map((s) => `${s.id}:${s.type}`)).toEqual([
      'A:vehicle',
      'B:pedestrian',
      'C:vehicle',
    ]);
    // Arm S was on 2nd vehicle stage (previously B) -> must auto-remap to Stage C!
    expect(draft.movements.find((m) => m.armId === 'arm-s' && m.turn === 'L')?.stageIds).toEqual(['C']);
    expect(draft.movements.find((m) => m.armId === 'arm-w' && m.turn === 'S')?.stageIds).toEqual(['A']);

    const proj = buildProjectFromQuickDraft(draft);
    const sc = proj.scenarios[0];
    const straightDouble = sc.laneGroups.find((l) => l.armId === 'arm-w' && l.numLanes === 2);
    expect(straightDouble).toBeDefined();
    expect(straightDouble?.turningRadiusM).toBe(0);
    expect(straightDouble?.nearside).toBe('none');
  });

  it('preserves Step 3 movement settings during Step 2 <-> Step 3 round-trip lane edits', () => {
    let draft = createQuickDraftFromPreset('t-2veh', 'en');
    // User configures W straight movement in Step 3
    draft = {
      ...draft,
      movements: draft.movements.map((m) =>
        m.armId === 'arm-w' && m.turn === 'S'
          ? { ...m, sgCode: 'SG-99', stageIds: ['A', 'B'], lsSec: 3, ecoSec: 4 }
          : m,
      ),
    };

    // User goes back to Step 2 and adds an 'L' lane to arm W
    draft = syncQuickDraftState({
      ...draft,
      arms: draft.arms.map((a) =>
        a.direction === 'W'
          ? {
              ...a,
              lanes: [
                { id: 'w-new-left', allowedTurns: ['L'], numLanes: 1, laneWidthM: 3.0, nearside: 'N' },
                ...a.lanes,
              ],
            }
          : a,
      ),
    });

    const wStraight = draft.movements.find((m) => m.armId === 'arm-w' && m.turn === 'S');
    const wLeft = draft.movements.find((m) => m.armId === 'arm-w' && m.turn === 'L');
    expect(wStraight?.sgCode).toBe('SG-99');
    expect(wStraight?.stageIds).toEqual(['A', 'B']);
    expect(wStraight?.lsSec).toBe(3);
    expect(wStraight?.ecoSec).toBe(4);
    expect(wLeft).toBeDefined();
  });

  it('isolates previewEqualGreens so DS2 preview closes exact C without polluting created project', () => {
    const draft = createQuickDraftFromPreset('x-3veh-ped', 'en');
    const previewProj = buildProjectFromQuickDraft(draft, { previewEqualGreens: true });
    const actualProj = buildProjectFromQuickDraft(draft, { previewEqualGreens: false });

    const previewRes = calculateScenario(previewProj.scenarios[0], previewProj.meta);
    expect(previewProj.scenarios[0].stages.every((s) => s.type === 'pedestrian' || (s.manualGreenSec ?? 0) > 5)).toBe(true);
    expect(previewRes.cycleBalanced).toBe(true);
    expect(previewRes.allocatedCycleSumSec).toBe(previewProj.scenarios[0].cycleTimeSec);

    expect(actualProj.scenarios[0].stages.every((s) => s.manualGreenSec === undefined)).toBe(true);
    expect(actualProj.scenarios[0].arms.every((a) => a.movements.every((m) => m.flowPcu === 0))).toBe(true);
  });

  it('enforces 0-flow, 3m width, r=10/0, 0 delays and zero false CYCLE_SUM_MISMATCH on starter templates & quick builder', () => {
    for (const templateId of ['t-junction', 'crossroad', 'custom'] as const) {
      const proj = createTemplateProject(templateId);
      const sc = proj.scenarios[0];

      for (const arm of sc.arms) {
        for (const mv of arm.movements) {
          expect(mv.flowPcu).toBe(0);
          expect(mv.lsSec ?? 0).toBe(0);
          expect(mv.ecoSec ?? 0).toBe(0);
        }
      }

      for (const lg of sc.laneGroups) {
        expect(lg.laneWidthM).toBe(3.0);
        expect(lg.flowLeft).toBe(0);
        expect(lg.flowStraight).toBe(0);
        expect(lg.flowRight).toBe(0);
        const hasTurn = lg.allowedTurns.includes('L') || lg.allowedTurns.includes('R');
        expect(lg.turningRadiusM).toBe(hasTurn ? 10 : 0);
      }

      for (const st of sc.stages) {
        expect(st.startDelaySec ?? 0).toBe(0);
        expect(st.endDelaySec ?? 0).toBe(0);
      }

      for (const ped of sc.pedestrianCrossings ?? []) {
        expect(ped.startDelaySec).toBe(0);
        expect(ped.endDelaySec).toBe(0);
      }

      const res = calculateScenario(sc, proj.meta);
      expect(res.totalDemandPcu).toBe(0);
      expect(res.alerts.some((a) => a.code === 'CYCLE_SUM_MISMATCH')).toBe(false);
      expect(getScenarioFlowSyncSummary(sc, res).cycleMismatch).toBe(false);
    }

    const qDraft = createQuickDraftFromPreset('x-3veh-ped', 'en');
    expect(qDraft.simplePed.startDelaySec).toBe(0);
    expect(qDraft.simplePed.endDelaySec).toBe(0);
    const seededPeds = seedDetailedPedCrossings(qDraft, 'en');
    expect(seededPeds.every((p) => p.startDelaySec === 0 && p.endDelaySec === 0)).toBe(true);
  });

  it('allocates distinct SG# codes without duplicates when toggling off W/E and enabling N/NW/SE', () => {
    let draft = createQuickDraftFromPreset('t-2veh', 'en');
    // Initially W=1, E=2, S=3
    draft = syncQuickDraftState({
      ...draft,
      arms: draft.arms.map((a) => {
        if (a.direction === 'W' || a.direction === 'E') return { ...a, enabled: false };
        if (a.direction === 'N' || a.direction === 'NW' || a.direction === 'SE') {
          return {
            ...a,
            enabled: true,
            lanes:
              a.lanes.length > 0
                ? a.lanes
                : [{ id: `l-${a.direction}`, allowedTurns: ['L', 'S', 'R'], numLanes: 1, laneWidthM: 3.0, nearside: 'N' }],
          };
        }
        return a;
      }),
    });

    const enabledIds = new Set(draft.arms.filter((a) => a.enabled).map((a) => a.id));
    expect(enabledIds.size).toBe(4);
    const sgByArm = new Map<string, string>();
    for (const mv of draft.movements) {
      if (enabledIds.has(mv.armId)) {
        sgByArm.set(mv.armId, mv.sgCode);
      }
    }
    expect(sgByArm.size).toBe(4);
    // S kept '3'; N, NW, SE got unique '1', '2', '4' (zero duplicate '3')
    expect(sgByArm.get('arm-s')).toBe('3');
    expect(new Set(sgByArm.values()).size).toBe(4);
  });
});
