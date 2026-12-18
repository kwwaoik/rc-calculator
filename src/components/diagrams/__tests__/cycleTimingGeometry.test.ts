import { describe, expect, it } from 'vitest';
import { createCswrSampleProject, createTemplateProject } from '../../../data/presets';
import { applyLiveAutoBalance } from '../../../engine/laneBalancer';
import { calculateScenario } from '../../../engine/rcCalculator';
import {
  getLaneStageConflict,
  getLaneStageDisplayLabel,
  getLaneStageIds,
  groupConsecutiveStageRuns,
  patchStageTimingParts,
  resolveStageTimingParts,
  syncArmLanesWithMovements,
  syncStageFromTotalIntergreen,
  updateMovementPhasingInScenario,
} from '../../../engine/stageTiming';
import ExcelJS from 'exceljs';
import { buildExcelWorkbookBuffer } from '../../../export/excelExporter';
import type { ScenarioData } from '../../../types/rc';
import {
  buildCycleTimingModel,
  buildDs2ChevronGeometry,
  DS2_BAR_H,
  DS2_PLOT_W,
  DS2_PLOT_X,
} from '../cycleTimingGeometry';

function hydrateTemplateFlows(sc: ScenarioData, defaultFlow = 400): ScenarioData {
  return applyLiveAutoBalance({
    ...sc,
    arms: sc.arms.map((arm) => ({
      ...arm,
      movements: arm.movements.map((mv) => ({
        ...mv,
        flowPcu: mv.flowPcu > 0 ? mv.flowPcu : defaultFlow,
      })),
    })),
  });
}

describe('Stage Intergreen Breakdown & Authentic HK TD DS2 Diagram Geometry', () => {
  it('resolves and patches Start D, Red/Amber, Amber, End D accurately while preserving intergreenSec parity', () => {
    const project = createCswrSampleProject();
    const [stageA, stageB, stageC] = project.scenarios[0].stages;

    expect(resolveStageTimingParts(stageA)).toEqual({
      startDelaySec: 2,
      redAmberSec: 2,
      amberSec: 3,
      endDelaySec: 0,
      intergreenSec: 7,
    });
    expect(resolveStageTimingParts(stageB)).toEqual({
      startDelaySec: 7,
      redAmberSec: 0,
      amberSec: 0,
      endDelaySec: 0,
      intergreenSec: 7,
    });
    expect(resolveStageTimingParts(stageC)).toEqual({
      startDelaySec: 0,
      redAmberSec: 2,
      amberSec: 3,
      endDelaySec: 0,
      intergreenSec: 5,
    });

    const edited = patchStageTimingParts(stageC, { endDelaySec: 1 });
    expect(edited.intergreenSec).toBe(6);

    const legacy = { id: 'X', label: 'Legacy', type: 'vehicle' as const, intergreenSec: 7, pedSgSec: 0, pedFgSec: 0 };
    expect(resolveStageTimingParts(legacy)).toEqual({
      startDelaySec: 0,
      redAmberSec: 2,
      amberSec: 3,
      endDelaySec: 2,
      intergreenSec: 7,
    });

    const synced = syncStageFromTotalIntergreen(stageC, 6);
    expect(synced.endDelaySec).toBe(1);
    expect(synced.intergreenSec).toBe(6);
  });

  it('builds stage-contained DS2 track compartments and wide 45° chevrons for CSWR Example AM', () => {
    const project = createCswrSampleProject();
    const amScenario = project.scenarios[0];
    const amResult = calculateScenario(amScenario, project.meta);
    const model = buildCycleTimingModel(amScenario, amResult);

    expect(model.totalSec).toBe(124);
    expect(model.stageWindows).toHaveLength(3);
    expect(model.stageWindows[0]).toMatchObject({ stageId: 'A', startSec: 0, endSec: 60, durationSec: 60 });
    expect(model.stageWindows[1]).toMatchObject({ stageId: 'B', startSec: 60, endSec: 84, durationSec: 24 });
    expect(model.stageWindows[2]).toMatchObject({ stageId: 'C', startSec: 84, endSec: 124, durationSec: 40 });

    // Every stage compartment stays strictly within its stage window & plot bounds
    const row1 = model.rows[0];
    expect(row1.startDelayBox?.label).toBe('D2');
    expect(row1.raBox?.x1).toBeCloseTo(row1.startDelayBox!.x2, 3);
    expect(row1.greenBox?.x1).toBeCloseTo(row1.raBox!.x2, 3);
    expect(row1.amberBox?.x1).toBeCloseTo(row1.greenBox!.x2, 3);
    expect(row1.amberBox?.x2).toBeCloseTo(model.stageWindows[0].xEnd, 3);
    expect(row1.endDelayBox).toBeUndefined();

    // No wraparound sliver past PLOT_X + PLOT_W
    for (const sw of model.stageWindows) {
      expect(sw.xStart).toBeGreaterThanOrEqual(DS2_PLOT_X);
      expect(sw.xEnd).toBeLessThanOrEqual(DS2_PLOT_X + DS2_PLOT_W + 0.01);
    }

    // Pedestrian row has D7, SG 5, FG 12 wide chevron with clean FG + 12 bay positions
    const pedRow = model.rows[2];
    expect(pedRow.startDelayBox?.label).toBe('D7');
    expect(pedRow.fgBox).toBeDefined();
    const chev = buildDs2ChevronGeometry(pedRow.fgBox!.x1, pedRow.fgBox!.x2, 100, 100 + DS2_BAR_H, 12);
    expect(chev.path).toMatch(/^M /);
    expect(chev.path.includes('NaN')).toBe(false);
    expect(chev.secText).toBe('12');
    expect(chev.fgLabelX).toBeLessThan(chev.secLabelX);
  });

  it('unifies trailing Early Cut-Off (-2s) and 1s All-Red simply as D2 / outside —D1 tick', () => {
    const project = createCswrSampleProject();
    const pmScenario = project.scenarios[1];
    const pmResult = calculateScenario(pmScenario, project.meta);
    const model = buildCycleTimingModel(pmScenario, pmResult);

    const arm1Row = model.rows.find((r) => r.sgCode === '1')!;
    const arm2Row = model.rows.find((r) => r.sgCode === '2')!;
    expect(arm1Row.actualGreenSec).toBe(54);
    expect(arm2Row.actualGreenSec).toBe(56);
    expect(arm1Row.trailingDelaySec).toBe(2);
    expect(arm1Row.endDelayBox?.label).toBe('D2');
    expect(arm1Row.endDelayBox?.outsideTick).toBe(false);
    expect(arm2Row.endDelayBox).toBeUndefined();

    // Hydrate crossroad template with flows and endDelaySec: 1 (I=6) -> narrow exterior —D1 tick
    const crossroad = createTemplateProject('crossroad');
    const crSc = updateMovementPhasingInScenario(
      hydrateTemplateFlows(crossroad.scenarios[0]),
      'arm1',
      0,
      { ecoSec: 1 },
    );
    const crRes = calculateScenario(crSc, crossroad.meta);
    const crModel = buildCycleTimingModel(crSc, crRes);
    expect(crModel.rows[0].endDelayBox?.label).toBe('D1');
    expect(crModel.rows[0].endDelayBox?.outsideTick).toBe(true);
  });

  it('auto-splits arm rows when movements differ and renders continuous green across multi-stage A+B', async () => {
    const tProj = createTemplateProject('t-junction');
    let sc = hydrateTemplateFlows(tProj.scenarios[0]);

    // Make movement 1b run across Stages A + B continuously, while 1a remains in Stage A only with ECO = 3
    sc = updateMovementPhasingInScenario(sc, 'arm1', 0, { sgCode: '1a', lsSec: 0, ecoSec: 3 });
    sc = updateMovementPhasingInScenario(sc, 'arm1', 1, {
      sgCode: '1b',
      stageIds: ['A', 'B'],
      lsSec: 0,
      ecoSec: 1,
    });

    const res = calculateScenario(sc, tProj.meta);
    expect(res.cycleBalanced).toBe(true);

    // Multi-stage lane lg-t2 ('S' -> A+B) gets W_A + W_B - I continuously across both stages
    const stageA = res.stageResults[0];
    const stageB = res.stageResults[1];
    const winA = stageA.actualGreenSec + stageA.intergreenTotalSec;
    const winB = stageB.actualGreenSec + stageB.intergreenTotalSec;
    const lgT2Res = res.laneResults.find((l) => l.laneId === 'lg-t2')!;
    expect(lgT2Res.stageIds).toEqual(['A', 'B']);
    expect(lgT2Res.intergreenSec).toBe(6); // 5 + 0 + 1
    expect(lgT2Res.actualGreenSec).toBe(winA + winB - 6);
    expect(lgT2Res.effectiveGreenSec).toBe(winA + winB - 5);

    const model = buildCycleTimingModel(sc, res);
    // Arm 1 auto-splits into two rows: 1a (Stage A, ECO=3 -> D3) and 1b (Stages A+B continuous)
    const row1a = model.rows.find((r) => r.sgCode === '1a')!;
    const row1b = model.rows.find((r) => r.sgCode === '1b')!;
    expect(row1a).toBeDefined();
    expect(row1b).toBeDefined();
    expect(row1a.trailingDelaySec).toBe(3);
    expect(row1a.endDelayBox?.label).toBe('D3');

    expect(row1b.stageIds).toEqual(['A', 'B']);
    expect(row1b.vehicleRuns).toHaveLength(1);
    const run = row1b.vehicleRuns![0];
    expect(run.xStart).toBeCloseTo(model.stageWindows[0].xStart, 3);
    expect(run.xEnd).toBeCloseTo(model.stageWindows[1].xEnd, 3);
    expect(run.greenBox!.x2).toBeGreaterThan(model.stageWindows[0].xEnd);
    expect(row1b.actualGreenSec).toBe(winA + winB - 6);

    // Verify Excel workbook exports multi-stage SUM(J...) formula cleanly
    const ExcelJS = (await import('exceljs')).default;
    const buf = await buildExcelWorkbookBuffer({ ...tProj, scenarios: [sc], activeScenarioId: sc.id });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.worksheets[0];
    const formulas: string[] = [];
    ws.eachRow((row) => {
      row.eachCell((cell) => {
        const val = cell.value as { formula?: string } | null;
        if (val && typeof val === 'object' && val.formula) formulas.push(val.formula);
      });
    });
    expect(formulas.some((f) => f.includes('SUM(J'))).toBe(true);
  });

  it('wraps C -> A across cycle boundary without duplicating D, R/A, or Amber in CSWR Example AM', async () => {
    const project = createCswrSampleProject();
    let sc = project.scenarios[0];

    // Toggle Stage C onto Arm 1 (1a, 1b) and Arm 2 (2) -> Stage order is A -> B(Ped) -> C, so C -> A wraps cyclically
    sc = updateMovementPhasingInScenario(sc, 'arm1', 0, { stageIds: ['A', 'C'] });
    sc = updateMovementPhasingInScenario(sc, 'arm1', 1, { stageIds: ['A', 'C'] });
    sc = updateMovementPhasingInScenario(sc, 'arm2', 0, { stageIds: ['A', 'C'] });

    const runs = groupConsecutiveStageRuns(['A', 'C'], sc.stages);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      startIdx: 2,
      endIdx: 0,
      stageIndices: [2, 0],
      stageIds: ['C', 'A'],
      wrapsAround: true,
      isAllCycle: false,
    });

    const res = calculateScenario(sc, project.meta);
    expect(res.cycleBalanced).toBe(true);
    const stA = res.stageResults[0];
    const stC = res.stageResults[2];
    const winA = stA.actualGreenSec + stA.intergreenTotalSec;
    const winC = stC.actualGreenSec + stC.intergreenTotalSec;

    // Intergreen I=7 is deducted ONCE (winC + winA - 7), not twice
    const arm1Lane = res.laneResults[0];
    expect(arm1Lane.actualGreenSec).toBe(winC + winA - 7);
    expect(arm1Lane.effectiveGreenSec).toBe(winC + winA - 6);

    const model = buildCycleTimingModel(sc, res);
    const sg1 = model.rows.find((r) => r.sgCode === '1')!;
    expect(sg1.wrapsAround).toBe(true);
    expect(sg1.runStageLabel).toBe('C→A');
    expect(sg1.actualGreenSec).toBe(winC + winA - 7);
    expect(sg1.effectiveGreenSec).toBe(winC + winA - 6);
    expect(sg1.vehicleRuns).toHaveLength(2);

    // Exactly 1x Start D2, 1x R/A (both on right Stage C tail), 1x Amber (on left Stage A head)
    const tracks = sg1.vehicleRuns!;
    expect(tracks.filter((t) => Boolean(t.startDelayBox))).toHaveLength(1);
    expect(tracks.filter((t) => Boolean(t.raBox))).toHaveLength(1);
    expect(tracks.filter((t) => Boolean(t.amberBox))).toHaveLength(1);
    expect(tracks[0].continuesLeft).toBe(true);
    expect(tracks[0].greenBox!.x1).toBeCloseTo(DS2_PLOT_X, 3);
    expect(tracks[0].amberBox).toBeDefined();
    expect(tracks[0].startDelayBox).toBeUndefined();
    expect(tracks[0].raBox).toBeUndefined();

    expect(tracks[1].continuesRight).toBe(true);
    expect(tracks[1].startDelayBox?.label).toBe('D2');
    expect(tracks[1].raBox).toBeDefined();
    expect(tracks[1].amberBox).toBeUndefined();
    expect(tracks[1].greenBox!.x2).toBeCloseTo(DS2_PLOT_X + DS2_PLOT_W, 3);

    // Verify Excel export formula sums Stage C + Stage A cleanly without spanning Ped row B
    const ExcelJS = (await import('exceljs')).default;
    const buf = await buildExcelWorkbookBuffer({ ...project, scenarios: [sc], activeScenarioId: sc.id });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.worksheets[0];
    const formulas: string[] = [];
    ws.eachRow((row) => {
      row.eachCell((cell) => {
        const val = cell.value as { formula?: string } | null;
        if (val && typeof val === 'object' && val.formula) formulas.push(val.formula);
      });
    });
    expect(formulas.some((f) => /MAX\(0,J\d+\+J\d+-6\)/.test(f))).toBe(true);
  });

  it('renders permanent continuous green for isAllCycle and handles 4-stage separated double runs', () => {
    const cross = createTemplateProject('crossroad');
    let sc = hydrateTemplateFlows(cross.scenarios[0]);
    sc = updateMovementPhasingInScenario(sc, 'arm1', 0, { sgCode: '1a', stageIds: ['A', 'B'] });

    const allRuns = groupConsecutiveStageRuns(['A', 'B'], sc.stages);
    expect(allRuns).toHaveLength(1);
    expect(allRuns[0].isAllCycle).toBe(true);

    const res = calculateScenario(sc, cross.meta);
    const model = buildCycleTimingModel(sc, res);
    const sg1a = model.rows.find((r) => r.sgCode === '1a')!;
    expect(sg1a.isAllCycle).toBe(true);
    expect(sg1a.actualGreenSec).toBe(sc.cycleTimeSec);
    expect(sg1a.vehicleRuns).toHaveLength(1);
    expect(sg1a.vehicleRuns![0].startDelayBox).toBeUndefined();
    expect(sg1a.vehicleRuns![0].raBox).toBeUndefined();
    expect(sg1a.vehicleRuns![0].amberBox).toBeUndefined();
    expect(sg1a.vehicleRuns![0].endDelayBox).toBeUndefined();
    expect(sg1a.vehicleRuns![0].greenBox!.x1).toBeCloseTo(DS2_PLOT_X, 3);
    expect(sg1a.vehicleRuns![0].greenBox!.x2).toBeCloseTo(DS2_PLOT_X + DS2_PLOT_W, 3);

    // 4-stage [A, B, C, D] with non-adjacent ['A', 'C'] stays 2 separate non-wrapping runs
    const fourStages = [
      { id: 'A', label: 'A', type: 'vehicle' as const, intergreenSec: 5, pedSgSec: 0, pedFgSec: 0 },
      { id: 'B', label: 'B', type: 'vehicle' as const, intergreenSec: 5, pedSgSec: 0, pedFgSec: 0 },
      { id: 'C', label: 'C', type: 'vehicle' as const, intergreenSec: 5, pedSgSec: 0, pedFgSec: 0 },
      { id: 'D', label: 'D', type: 'vehicle' as const, intergreenSec: 5, pedSgSec: 0, pedFgSec: 0 },
    ];
    const separated = groupConsecutiveStageRuns(['A', 'C'], fourStages);
    expect(separated).toHaveLength(2);
    expect(separated[0].wrapsAround).toBe(false);
    expect(separated[0].stageIds).toEqual(['A']);
    expect(separated[1].wrapsAround).toBe(false);
    expect(separated[1].stageIds).toEqual(['C']);
  });

  it('derives lane stages strictly from Step 2B-2 movements, flags shared-lane stage conflicts, and syncs deleted turns', () => {
    const project = createCswrSampleProject();
    let sc: ScenarioData = {
      ...project.scenarios[0],
      arms: project.scenarios[0].arms.map((a) => ({
        ...a,
        movements: a.movements.map((m) => ({ ...m })),
      })),
      laneGroups: project.scenarios[0].laneGroups.map((lg) => ({
        ...lg,
        stageId: 'A',
        stageIds: ['A'], // stale lane-level value
      })),
    };

    // Change movement 1b (S) directly on movements to ['A', 'C'] without touching stale lg-1b-2.stageIds
    sc.arms[0].movements[1].stageIds = ['A', 'C'];
    const straightLane = sc.laneGroups.find((l) => l.id === 'lg-1b-2')!;
    expect(getLaneStageIds(straightLane, sc)).toEqual(['A', 'C']);
    expect(getLaneStageDisplayLabel(straightLane, sc)).toBe('C→A');

    // Shared lane lg-1b-1 allows ['L', 'S'] while 1a is Stage A and 1b is Stage A+C -> conflict detected!
    const sharedLane = sc.laneGroups.find((l) => l.id === 'lg-1b-1')!;
    const conflict = getLaneStageConflict(sharedLane, sc);
    expect(conflict.hasConflict).toBe(true);
    expect(conflict.details).toEqual(['1a:A', '1b:A+C']);

    const resWithConflict = calculateScenario(sc, project.meta);
    expect(resWithConflict.alerts.some((a) => a.code === 'SHARED_LANE_STAGE_CONFLICT')).toBe(true);

    // Unifying 1a onto ['A', 'C'] clears the shared-lane conflict
    sc = updateMovementPhasingInScenario(sc, 'arm1', 0, { stageIds: ['A', 'C'] });
    expect(getLaneStageConflict(sc.laneGroups.find((l) => l.id === 'lg-1b-1')!, sc).hasConflict).toBe(false);
    const resUnified = calculateScenario(sc, project.meta);
    expect(resUnified.alerts.some((a) => a.code === 'SHARED_LANE_STAGE_CONFLICT')).toBe(false);

    // Removing movement 1a ('L') cleans allowedTurns & zeros flowLeft on Arm 1 lanes
    const withoutLeft = syncArmLanesWithMovements(
      {
        ...sc,
        arms: sc.arms.map((a) =>
          a.id === 'arm1' ? { ...a, movements: a.movements.filter((m) => m.turn !== 'L') } : a,
        ),
      },
      'arm1',
    );
    const arm1Updated = withoutLeft.laneGroups.filter((l) => l.armId === 'arm1');
    for (const lg of arm1Updated) {
      expect(lg.allowedTurns).toEqual(['S']);
      expect(lg.flowLeft).toBe(0);
    }

    // 2-stage crossroad all-cycle label returns 'ALL'
    const cross = createTemplateProject('crossroad');
    const scAll = updateMovementPhasingInScenario(cross.scenarios[0], 'arm1', 0, {
      stageIds: ['A', 'B'],
    });
    const laneAll = scAll.laneGroups.find((l) => l.id === 'lg-x1')!;
    expect(getLaneStageDisplayLabel(laneAll, scAll)).toBe('ALL');
  });

  it('renders Detailed Mode (2B-3) 6 Pedestrian Signal Groups (SG 4-9) in 3380 1..9 order while preserving R.C.(C) parity', async () => {
    const proj = createCswrSampleProject();
    const amDet: ScenarioData = {
      ...proj.scenarios[0],
      advancedOptions: {
        ...proj.scenarios[0].advancedOptions,
        enableDetailedPedPhases: true,
        enablePedestrianCheck: true,
      },
    };
    const pmDet: ScenarioData = {
      ...proj.scenarios[1],
      advancedOptions: {
        ...proj.scenarios[1].advancedOptions,
        enableDetailedPedPhases: true,
        enablePedestrianCheck: true,
      },
    };

    const amRes = calculateScenario(amDet, proj.meta);
    const pmRes = calculateScenario(pmDet, proj.meta);

    expect(amRes.lostTimeSec).toBe(34);
    expect(amRes.rcCyclePct).toBeCloseTo(78.1, 1);
    expect(pmRes.rcCyclePct).toBeCloseTo(48.2, 1);
    expect(amRes.stageResults[1].intergreenTotalSec).toBe(24);
    expect(amRes.stageResults[1].controlledByPedSg).toBe('SG 6, SG 8');

    const bySg = new Map(amRes.pedestrianResults.map((p) => [p.sgCode, p]));
    expect(bySg.get('4')).toMatchObject({ actualSgSec: 50, availableWindowSec: 64, windowAdequate: true });
    expect(bySg.get('5')).toMatchObject({ actualSgSec: 6, availableWindowSec: 24, windowAdequate: true });
    expect(bySg.get('6')).toMatchObject({ actualSgSec: 5, availableWindowSec: 24, windowAdequate: true });
    expect(bySg.get('7')).toMatchObject({ actualSgSec: 70, availableWindowSec: 84, windowAdequate: true });
    expect(bySg.get('8')).toMatchObject({ actualSgSec: 6, availableWindowSec: 24, windowAdequate: true });
    expect(bySg.get('9')).toMatchObject({ actualSgSec: 50, availableWindowSec: 64, windowAdequate: true });

    const model = buildCycleTimingModel(amDet, amRes);
    expect(model.rows.map((r) => r.sgCode)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);

    const rowMap = new Map(model.rows.map((r) => [r.sgCode, r]));
    expect(rowMap.get('7')?.stageStartSec).toBe(0);
    expect(rowMap.get('7')?.stageEndSec).toBe(84);
    expect(rowMap.get('4')?.stageStartSec).toBe(60);
    expect(rowMap.get('4')?.stageEndSec).toBe(124);
    expect(rowMap.get('5')?.endDelayBox?.label).toBe('D1');
    expect(rowMap.get('5')?.endDelayBox?.outsideTick).toBe(true);
    expect(rowMap.get('7')?.endDelayBox?.label).toBe('D1');
    expect(rowMap.get('7')?.endDelayBox?.outsideTick).toBe(true);
    expect(rowMap.get('9')?.endDelayBox?.label).toBe('D1');
    expect(rowMap.get('9')?.endDelayBox?.outsideTick).toBe(true);

    const buf = await buildExcelWorkbookBuffer({ ...proj, scenarios: [amDet, pmDet] });
    expect(buf.byteLength).toBeGreaterThan(2000);
  });

  it('updates Stage B duration & L dynamically when controlling SG 6 Delay changes and flags short windows', () => {
    const proj = createCswrSampleProject();
    const edited: ScenarioData = {
      ...proj.scenarios[0],
      advancedOptions: {
        ...proj.scenarios[0].advancedOptions,
        enableDetailedPedPhases: true,
        enablePedestrianCheck: true,
      },
      pedestrianCrossings: proj.scenarios[0].pedestrianCrossings.map((p) =>
        p.id === 'ped-sg6'
          ? { ...p, startDelaySec: 9 } // 9 + 5 + 12 + 0 = 26s
          : p.id === 'ped-sg4'
            ? { ...p, providedSgSec: 60 } // 2 + 60 + 12 = 74s > 64s window (B+C)
            : p,
      ),
    };

    const res = calculateScenario(edited, proj.meta);
    expect(res.stageResults[1].intergreenTotalSec).toBe(26);
    expect(res.stageResults[1].controlledByPedSg).toBe('SG 6');
    expect(res.lostTimeSec).toBe(36);

    const sg4 = res.pedestrianResults.find((p) => p.sgCode === '4');
    const sg5 = res.pedestrianResults.find((p) => p.sgCode === '5');
    expect(sg5?.availableWindowSec).toBe(26);
    expect(sg5?.actualSgSec).toBe(8);
    expect(sg4?.windowAdequate).toBe(false);
    expect(res.alerts.some((a) => a.code === 'PED_WINDOW_SHORT' && a.messageZh.includes('SG 4'))).toBe(
      true,
    );

    const model = buildCycleTimingModel(edited, res);
    expect(model.stageWindows[1].durationSec).toBe(26);
  });

  it('splits cyclic wrap-around pedestrian crossing (C->A) into two DS2 tracks without double-counting actual SG', () => {
    const proj = createCswrSampleProject();
    const wrapSc: ScenarioData = {
      ...proj.scenarios[0],
      advancedOptions: {
        ...proj.scenarios[0].advancedOptions,
        enableDetailedPedPhases: true,
      },
      pedestrianCrossings: [
        ...proj.scenarios[0].pedestrianCrossings.map((p) =>
          p.id === 'ped-sg4'
            ? {
                ...p,
                stageId: 'C',
                stageIds: ['C', 'A'],
                startDelaySec: 2,
                providedSgSec: 5,
                providedFgSec: 12,
                endDelaySec: 1,
              }
            : p,
        ),
      ],
    };

    const res = calculateScenario(wrapSc, proj.meta);
    const sg4Res = res.pedestrianResults.find((p) => p.sgCode === '4')!;
    // Window C(40s) + A(60s) = 100s -> actualSG = 100 - 2 - 12 - 1 = 85s (no duplication)
    expect(sg4Res.availableWindowSec).toBe(100);
    expect(sg4Res.actualSgSec).toBe(85);

    const model = buildCycleTimingModel(wrapSc, res);
    const sg4Row = model.rows.find((r) => r.sgCode === '4')!;
    expect(sg4Row.wrapsAround).toBe(true);
    expect(sg4Row.runStageLabel).toBe('C→A');
    expect(sg4Row.sgSec).toBe(85);
    expect(sg4Row.pedRuns).toHaveLength(2);

    const leftTrack = sg4Row.pedRuns![0];
    const rightTrack = sg4Row.pedRuns![1];
    expect(leftTrack.continuesLeft).toBe(true);
    expect(leftTrack.startSec).toBe(0);
    expect(leftTrack.endSec).toBe(60);
    expect(leftTrack.startDelayBox).toBeUndefined();
    expect(leftTrack.sgBox).toBeDefined();
    expect(leftTrack.fgBox).toBeDefined();
    expect(leftTrack.endDelayBox?.label).toBe('D1');

    expect(rightTrack.continuesRight).toBe(true);
    expect(rightTrack.startSec).toBe(84);
    expect(rightTrack.endSec).toBe(124);
    expect(rightTrack.startDelayBox?.label).toBe('D2');
    expect(rightTrack.sgBox).toBeDefined();
    expect(rightTrack.fgBox).toBeUndefined();
    expect(rightTrack.endDelayBox).toBeUndefined();
  });

  it('keeps Simple Mode DS2 as single P bar even when Cl. 3.2.5 Pedestrian Check is enabled', () => {
    const proj = createCswrSampleProject();
    const simpleWithCheck: ScenarioData = {
      ...proj.scenarios[0],
      advancedOptions: {
        ...proj.scenarios[0].advancedOptions,
        enableDetailedPedPhases: false,
        enablePedestrianCheck: true,
      },
    };
    const res = calculateScenario(simpleWithCheck, proj.meta);
    const model = buildCycleTimingModel(simpleWithCheck, res);
    expect(model.rows.map((r) => r.sgCode)).toEqual(['1', '2', 'P', '3']);
  });

  it('syncs DS2 stageWindows sgSec and durationSec when controlling SG 6 Min SG changes in 2B-3', () => {
    const proj = createCswrSampleProject();
    const editedMinSg: ScenarioData = {
      ...proj.scenarios[0],
      advancedOptions: {
        ...proj.scenarios[0].advancedOptions,
        enableDetailedPedPhases: true,
      },
      pedestrianCrossings: proj.scenarios[0].pedestrianCrossings.map((p) =>
        p.id === 'ped-sg6' ? { ...p, providedSgSec: 7 } : p,
      ),
    };
    const res = calculateScenario(editedMinSg, proj.meta);
    const model = buildCycleTimingModel(editedMinSg, res);
    expect(model.stageWindows[1].sgSec).toBe(7);
    expect(model.stageWindows[1].fgSec).toBe(12);
    expect(model.stageWindows[1].durationSec).toBe(26);
  });

  it('exports PEDESTRIAN SIGNAL GROUPS (DETAILED TIMING) table in Excel when 2B-3 is active even without Cl. 3.2.5', async () => {
    const proj = createCswrSampleProject();
    const amOnly2B3: ScenarioData = {
      ...proj.scenarios[0],
      advancedOptions: {
        ...proj.scenarios[0].advancedOptions,
        enableDetailedPedPhases: true,
        enablePedestrianCheck: false,
      },
    };
    const buf = await buildExcelWorkbookBuffer({ ...proj, scenarios: [amOnly2B3] });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.getWorksheet('Example AM')!;

    let sgSectionRow = -1;
    let foundCl325 = false;
    ws.eachRow((row, rowNum) => {
      const val = String(row.getCell(1).value ?? '');
      if (val.includes('PEDESTRIAN SIGNAL GROUPS (DETAILED TIMING)')) sgSectionRow = rowNum;
      if (val.includes('PEDESTRIAN CROSSING CHECK')) foundCl325 = true;
    });

    expect(sgSectionRow).toBeGreaterThan(0);
    expect(foundCl325).toBe(false);

    // Header is sgSectionRow + 1; first SG (SG 4) is sgSectionRow + 2
    const sg4Row = sgSectionRow + 2;
    expect(ws.getCell(sg4Row, 1).value).toBe('4');
    expect(ws.getCell(sg4Row, 3).value).toBe('B+C');
    const sg4ActualCell = ws.getCell(sg4Row, 6).value as ExcelJS.CellFormulaValue;
    expect(sg4ActualCell.result).toBe(50);
  });

  it('builds J3101 16-SG DS2 model with consistent Stage C header, SG1 D1 outsideTick, and SG9 FG7 chevron secText', () => {
    const j3101 = createTemplateProject('j3101');
    const amScenario = j3101.scenarios[0];
    const res = calculateScenario(amScenario, j3101.meta);
    const model = buildCycleTimingModel(amScenario, res);

    expect(model.rows).toHaveLength(16);
    expect(model.rows.map((r) => r.sgCode)).toEqual([
      '1', '2', '3', '4', '5', '6', '7', '8',
      '9', '10', '11', '12', '13', '14', '15', '16',
    ]);
    // Stage C header strictly matches StageResult controlling intergreen (9s) and actual green (22s)
    expect(model.stageWindows[2].stageId).toBe('C');
    expect(model.stageWindows[2].actualGreenSec).toBe(22);
    expect(model.stageWindows[2].effectiveGreenSec).toBe(23);
    expect(model.stageWindows[2].intergreenSec).toBe(9);
    expect(model.stageWindows[2].durationSec).toBe(31);

    // SG 1 (LS=1s) carries startDelayBox with outsideTick=true and label 'D1'
    const sg1Row = model.rows.find((r) => r.sgCode === '1')!;
    expect(sg1Row.vehicleRuns?.[0]?.startDelayBox?.label).toBe('D1');
    expect(sg1Row.vehicleRuns?.[0]?.startDelayBox?.outsideTick).toBe(true);

    // SG 9 (FG=7s, C->D->A) carries chevron secText === '7'
    const sg9Row = model.rows.find((r) => r.sgCode === '9')!;
    const fgBox = sg9Row.pedRuns?.[0]?.fgBox;
    expect(fgBox).toBeDefined();
    const chev = buildDs2ChevronGeometry(fgBox!.x1, fgBox!.x2, 0, DS2_BAR_H, sg9Row.fgSec);
    expect(chev.secText).toBe('7');
  });

  it('allocates DS2 compartment widths in strict seconds proportion (D4 = 2x R/A, D2 = R/A, Amber = 1.5x R/A)', () => {
    // 1. J3101 AM (C = 120s): SG 4 has R/A=2s, Amber=3s, endDelay=D4 (4s)
    const j3101 = createTemplateProject('j3101');
    const j3101Am = j3101.scenarios[0];
    const j3101Res = calculateScenario(j3101Am, j3101.meta);
    const j3101Model = buildCycleTimingModel(j3101Am, j3101Res);

    const sg4Track = j3101Model.rows.find((r) => r.sgCode === '4')!.vehicleRuns![0];
    const raW4 = sg4Track.raBox!.x2 - sg4Track.raBox!.x1;
    const amW4 = sg4Track.amberBox!.x2 - sg4Track.amberBox!.x1;
    const d4W = sg4Track.endDelayBox!.x2 - sg4Track.endDelayBox!.x1;

    expect(d4W / raW4).toBeCloseTo(2.0, 2);
    expect(amW4 / raW4).toBeCloseTo(1.5, 2);
    expect(sg4Track.endDelayBox!.outsideTick).toBe(false);

    // 2. CSWR AM (C = 124s): SG 1 has startDelay=D2 (2s), R/A=2s, Amber=3s
    const cswr = createCswrSampleProject();
    const cswrAm = cswr.scenarios[0];
    const cswrRes = calculateScenario(cswrAm, cswr.meta);
    const cswrModel = buildCycleTimingModel(cswrAm, cswrRes);

    const sg1Track = cswrModel.rows.find((r) => r.sgCode === '1')!.vehicleRuns![0];
    const d2W = sg1Track.startDelayBox!.x2 - sg1Track.startDelayBox!.x1;
    const raW1 = sg1Track.raBox!.x2 - sg1Track.raBox!.x1;
    const amW1 = sg1Track.amberBox!.x2 - sg1Track.amberBox!.x1;

    expect(d2W / raW1).toBeCloseTo(1.0, 2);
    expect(amW1 / raW1).toBeCloseTo(1.5, 2);
    expect(sg1Track.startDelayBox!.outsideTick).toBe(false);
  });

  it('marks Critical Path rows, stage transitions, and summary footer in CSWR Simple Mode', () => {
    const project = createCswrSampleProject();
    const scenario: ScenarioData = {
      ...project.scenarios[0],
      advancedOptions: {
        ...project.scenarios[0].advancedOptions,
        enableDetailedPedPhases: false,
      },
    };
    const result = calculateScenario(scenario, project.meta);
    const model = buildCycleTimingModel(scenario, result);

    const critRows = model.rows.filter((r) => r.isCritical);
    expect(critRows.length).toBeGreaterThanOrEqual(2);
    const critSgCodes = critRows.map((r) => r.sgCode);
    expect(critSgCodes).toContain('P');
    expect(critSgCodes).toContain('2');
    expect(critSgCodes).toContain('3');
    expect(critSgCodes).not.toContain('1a,1b');

    expect(model.criticalTransitions.length).toBeGreaterThanOrEqual(2);
    expect(model.criticalSummaryLines.length).toBeGreaterThanOrEqual(1);
    const summaryText = model.criticalSummaryLines.join(' ');
    expect(summaryText).toContain('Critical Path:');
    expect(summaryText).toContain(`Y = ${result.sumY.toFixed(3)}`);
  });

  it('isolates exact controlling pedestrian SG row in CSWR Detailed 2B-3 Mode', () => {
    const project = createCswrSampleProject();
    const scenario: ScenarioData = {
      ...project.scenarios[0],
      advancedOptions: {
        ...project.scenarios[0].advancedOptions,
        enableDetailedPedPhases: true,
      },
    };
    const result = calculateScenario(scenario, project.meta);
    const model = buildCycleTimingModel(scenario, result);

    const pedEdge = (result.criticalPath ?? []).find((e) => e.isPed);
    expect(pedEdge).toBeDefined();
    expect((pedEdge!.pedCrossingIds ?? []).length).toBeGreaterThanOrEqual(1);

    const pedRows = model.rows.filter((r) => r.kind === 'pedestrian');
    const critPedRows = pedRows.filter((r) => r.isCritical);
    expect(critPedRows.length).toBe((pedEdge!.pedCrossingIds ?? []).length);
    critPedRows.forEach((r) => {
      expect(pedEdge!.pedCrossingIds).toContain(r.pedCrossingId);
      expect(r.criticalDetail).toBeTruthy();
    });
  });

  it('highlights J3101 AM Critical Path (SG 4 -> SG 5 -> SG 1 -> SG 7) and leaves non-critical SG 3 unhighlighted', () => {
    const j3101 = createTemplateProject('j3101');
    const j3101Am = j3101.scenarios[0];
    const j3101Res = calculateScenario(j3101Am, j3101.meta);
    const model = buildCycleTimingModel(j3101Am, j3101Res);

    ['4', '5', '1', '7'].forEach((sgCode) => {
      const row = model.rows.find((r) => r.sgCode === sgCode);
      expect(row, `Expected SG ${sgCode} row to exist`).toBeDefined();
      expect(row!.isCritical).toBe(true);
      expect((row!.criticalStageIds ?? []).length).toBeGreaterThanOrEqual(1);
    });

    const sg3Row = model.rows.find((r) => r.sgCode === '3');
    expect(sg3Row).toBeDefined();
    expect(sg3Row!.isCritical).toBeFalsy();

    expect(model.criticalTransitions.length).toBeGreaterThanOrEqual(3);
    const summaryText = model.criticalSummaryLines.join(' ');
    expect(summaryText).toContain('SG 4');
    expect(summaryText).toContain('SG 5');
    expect(summaryText).toContain('SG 1');
    expect(summaryText).toContain('SG 7');
  });

  it('marks criticalIsFloorLocked when a parallel pedestrian crossing or minimum green floor locks a critical path edge', () => {
    const j3101 = createTemplateProject('j3101');
    const base = j3101.scenarios[0];
    const sg16Crossing = base.pedestrianCrossings.find((p) => p.sgCode === '16');
    expect(sg16Crossing).toBeDefined();

    const modified: ScenarioData = {
      ...base,
      advancedOptions: {
        ...base.advancedOptions,
        enableDetailedPedPhases: true,
      },
      pedestrianCrossings: base.pedestrianCrossings.map((p) =>
        p.id === sg16Crossing!.id
          ? { ...p, providedSgSec: 18, providedFgSec: 14, endDelaySec: 2 }
          : p,
      ),
    };
    const res = calculateScenario(modified, j3101.meta);
    const model = buildCycleTimingModel(modified, res);

    const floorEdge = (res.criticalPath ?? []).find((e) => e.isFloorLocked);
    expect(floorEdge).toBeDefined();
    expect(model.hasCriticalFloorLock).toBe(true);

    const sg16Row = model.rows.find(
      (r) => r.pedCrossingId === sg16Crossing!.id || r.sgCode === '16',
    );
    expect(sg16Row).toBeDefined();
    expect(sg16Row!.isCritical).toBe(true);
    expect(sg16Row!.criticalIsFloorLocked).toBe(true);
  });

  it('builds real-traffic J1361 DS-2 rows 1..9 with L=43s, zero false alerts, and sub-pixel arrow alignments', () => {
    const j1361 = createTemplateProject('j1361');
    expect(j1361.meta.jcnName).toBe("Austin Road / Cox's Road / Pine Tree Hill Road");
    expect(j1361.scenarios).toHaveLength(1);

    const am = j1361.scenarios[0];
    expect(am.cycleTimeSec).toBe(130);
    const amRes = calculateScenario(am, j1361.meta);
    const model = buildCycleTimingModel(am, amRes);

    // 6 real-traffic lanes, shared 2b (S+R) uses standard I=6s without LS=1 contamination
    expect(amRes.laneResults).toHaveLength(6);
    expect(amRes.laneResults.find((l) => l.laneId === 'lg-1361-2b')!.intergreenSec).toBe(6);
    expect(amRes.lostTimeSec).toBe(43);
    expect(amRes.rcCyclePct).toBeCloseTo(77.5, 1);
    expect(amRes.alerts.some((a) => a.code === 'SHARED_LANE_STAGE_CONFLICT')).toBe(false);
    expect(amRes.alerts.some((a) => a.code === 'ARM_Y_IMBALANCE')).toBe(false);

    // Stage B early cut-off sub-stage receives G_min = 5s rather than stealing green from Stage A
    expect(amRes.stageResults.find((s) => s.stageId === 'A')!.actualGreenSec).toBe(58);
    expect(amRes.stageResults.find((s) => s.stageId === 'B')!.actualGreenSec).toBe(5);

    expect(model.rows.map((r) => r.sgCode)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);

    const sg2 = model.rows.find((r) => r.sgCode === '2')!;
    const sg3 = model.rows.find((r) => r.sgCode === '3')!;
    const sg4 = model.rows.find((r) => r.sgCode === '4')!;
    const sg5 = model.rows.find((r) => r.sgCode === '5')!;
    const sg6 = model.rows.find((r) => r.sgCode === '6')!;

    // SG 4 (filter-early B->C): no R/A, no Amber, no trailing D, aligns flush with end of SG 3 R/A
    expect(sg4.signalType).toBe('filter-early');
    expect(sg4.raBox).toBeUndefined();
    expect(sg4.amberBox).toBeUndefined();
    expect(sg4.endDelayBox).toBeUndefined();
    expect(sg4.greenBox).toBeDefined();
    expect(sg3.raBox).toBeDefined();
    expect(Math.abs(sg4.greenBox!.x2 - sg3.raBox!.x2)).toBeLessThan(0.05);

    // SG 5 (indicative-eco B): D1 start delay, no R/A, no Amber, aligns flush with start of SG 2 Amber, NEVER critical
    expect(sg5.signalType).toBe('indicative-eco');
    expect(sg5.startDelayBox?.label).toBe('D1');
    expect(sg5.raBox).toBeUndefined();
    expect(sg5.amberBox).toBeUndefined();
    expect(sg5.endDelayBox).toBeUndefined();
    expect(sg5.greenBox).toBeDefined();
    expect(sg2.amberBox).toBeDefined();
    expect(Math.abs(sg5.greenBox!.x2 - sg2.amberBox!.x1)).toBeLessThan(0.05);
    expect(sg5.isCritical).toBeFalsy();

    expect(sg2.isCritical).toBe(true);
    expect(sg3.isCritical).toBe(true);
    expect(sg6.isCritical).toBe(true);
  });

  it('never counts dedicated indicative-eco pocket lanes as Critical y and locks Stage B at Early Cut-Off G_min=5s when Stage A dominates', () => {
    const j1361 = createTemplateProject('j1361');
    const base = j1361.scenarios[0];

    // Convert 2b to S-only and add high-demand exclusive indicative-eco right-turn pocket lane lg-1361-5
    const withPocket: ScenarioData = {
      ...base,
      arms: base.arms.map((arm) =>
        arm.id === 'arm2'
          ? {
              ...arm,
              movements: arm.movements.map((mv) =>
                mv.id === '5' ? { ...mv, flowPcu: 650 } : mv,
              ),
            }
          : arm,
      ),
      laneGroups: [
        ...base.laneGroups.map((lg) =>
          lg.id === 'lg-1361-2b'
            ? { ...lg, allowedTurns: ['S'] as ('L' | 'S' | 'R')[], flowRight: 0, turningRadiusM: 0, opposing: false }
            : lg,
        ),
        {
          id: 'lg-1361-5',
          armId: 'arm2',
          label: '5',
          stageId: 'B',
          stageIds: ['B'],
          laneWidthM: 3,
          numLanes: 1,
          turningRadiusM: 22,
          opposing: false,
          nearside: 'none',
          uphillGradientPct: 0,
          flareLengthM: 0,
          shareEffectPcu: 0,
          allowedTurns: ['R'],
          flowLeft: 0,
          flowStraight: 0,
          flowRight: 650,
          greenOffsetSec: 0,
        },
      ],
    };

    const pocketRes = calculateScenario(withPocket, j1361.meta);
    const pocketLaneRes = pocketRes.laneResults.find((l) => l.laneId === 'lg-1361-5')!;
    expect(pocketLaneRes.y).toBeGreaterThan(0.32);
    expect(pocketLaneRes.isCriticalInStage).toBe(false);
    expect(pocketRes.stageResults.find((s) => s.stageId === 'B')!.criticalY).toBe(0);
    expect(pocketRes.criticalPath!.some((e) => e.laneIds.includes('lg-1361-5'))).toBe(false);

    // Now boost Austin Rd EB (Stage A) heavily so Stage A dominates A+B: Stage B must stay floor-locked at G=5s
    const heavyStageA: ScenarioData = {
      ...withPocket,
      arms: withPocket.arms.map((arm) =>
        arm.id === 'arm1'
          ? {
              ...arm,
              movements: arm.movements.map((mv) =>
                mv.id === '1b' ? { ...mv, flowPcu: 1300 } : mv,
              ),
            }
          : arm,
      ),
      laneGroups: withPocket.laneGroups.map((lg) =>
        lg.id === 'lg-1361-1b' ? { ...lg, flowStraight: 998 } : lg,
      ),
    };
    const heavyRes = calculateScenario(heavyStageA, j1361.meta);
    const stageBRes = heavyRes.stageResults.find((s) => s.stageId === 'B')!;
    expect(stageBRes.isFloorLocked).toBe(true);
    expect(stageBRes.governedBy).toContain('Early Cut-Off G_min (5s)');
    expect(stageBRes.actualGreenSec).toBe(5);
  });

  it('splits cyclic wrap-around Filter Arrow (last stage -> Stage A) across right continuation + left 2s R/A cap', () => {
    const tProj = createTemplateProject('t-junction');
    let base: ScenarioData = hydrateTemplateFlows({
      ...tProj.scenarios[0],
      stages: tProj.scenarios[0].stages.filter((s) => s.type === 'vehicle'),
    });
    base = updateMovementPhasingInScenario(base, base.arms[0].id, 0, {
      stageIds: ['B', 'A'],
      signalType: 'filter-early',
      filterStageIds: ['B'],
      lsSec: 0,
      ecoSec: 0,
    });
    const hostArmId = base.arms[0].id;
    const hostMvIdx = base.arms[0].movements.length > 1 ? 1 : 0;
    if (hostMvIdx === 1) {
      base = updateMovementPhasingInScenario(base, hostArmId, 1, {
        stageIds: ['A'],
        signalType: 'standard',
        lsSec: 0,
        ecoSec: 0,
      });
    }

    const res = calculateScenario(base, tProj.meta);
    const model = buildCycleTimingModel(base, res);

    const fltRow = model.rows.find((r) => r.signalType === 'filter-early');
    expect(fltRow).toBeDefined();
    expect(fltRow!.vehicleRuns).toHaveLength(2);

    const leftCap = fltRow!.vehicleRuns!.find((tr) => tr.continuesLeft)!;
    const rightTail = fltRow!.vehicleRuns!.find((tr) => tr.continuesRight)!;
    expect(leftCap).toBeDefined();
    expect(rightTail).toBeDefined();
    expect(leftCap.raBox).toBeUndefined();
    expect(leftCap.amberBox).toBeUndefined();
    expect(rightTail.amberBox).toBeUndefined();

    const stdStageARow = model.rows.find(
      (r) => r.signalType === 'standard' && r.stageIds.includes('A') && r.raBox,
    );
    expect(stdStageARow).toBeDefined();
    expect(Math.abs(leftCap.greenBox!.x2 - stdStageARow!.raBox!.x2)).toBeLessThan(0.05);
  });

  it('keeps conservative base I=5s by default for arrows and deducts 2s R/A when filterArrowDeductRedAmber is enabled', () => {
    const j1361 = createTemplateProject('j1361');
    // Construct a scenario where SG 4 (filter-early B+C) controls CPM Stage B+C so R.C. sensitivity is direct
    const cons: ScenarioData = {
      ...j1361.scenarios[0],
      arms: j1361.scenarios[0].arms.map((arm) =>
        arm.id === 'arm3'
          ? {
              ...arm,
              movements: arm.movements.map((mv) =>
                mv.id === '4' ? { ...mv, flowPcu: 620 } : mv,
              ),
            }
          : arm,
      ),
      laneGroups: j1361.scenarios[0].laneGroups.map((lg) =>
        lg.id === 'lg-1361-4' ? { ...lg, flowLeft: 620 } : lg,
      ),
    };

    const consRes = calculateScenario(cons, j1361.meta);
    expect(cons.advancedOptions.filterArrowDeductRedAmber).toBe(false);
    expect(consRes.laneResults.find((l) => l.laneId === 'lg-1361-4')!.intergreenSec).toBe(5);
    expect(consRes.laneResults.find((l) => l.laneId === 'lg-1361-2b')!.intergreenSec).toBe(6);

    const ded: ScenarioData = {
      ...cons,
      advancedOptions: { ...cons.advancedOptions, filterArrowDeductRedAmber: true },
    };
    const dedRes = calculateScenario(ded, j1361.meta);

    expect(dedRes.laneResults.find((l) => l.laneId === 'lg-1361-4')!.intergreenSec).toBe(3);
    // Shared 2b still keeps host standard intergreen 6s
    expect(dedRes.laneResults.find((l) => l.laneId === 'lg-1361-2b')!.intergreenSec).toBe(6);
    expect(dedRes.lostTimeSec).toBe(consRes.lostTimeSec - 2);
    expect(dedRes.rcCyclePct).toBeGreaterThan(consRes.rcCyclePct);
  });
});
