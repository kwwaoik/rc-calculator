import { describe, expect, it } from 'vitest';
import type { ScenarioData } from '../../types/rc';
import { calculateScenario } from '../rcCalculator';

describe('TPDM Vol. 4 (August 2026) Appendix I & Optional Features Verification', () => {
  it('matches TPDM Appendix I Specimen 1 (Nathan Road / Kansu Street)', () => {
    // TPDM pp. 119-125:
    // Y = 0.258 + 0.086 + 0.176 = 0.520; L = 12s; C = 90s
    // Craft custom scenario matching those saturation flows and flows directly
    const scenario: ScenarioData = {
      id: 'tpdm-nathan',
      name: 'Nathan Rd / Kansu St',
      template: 'crossroad',
      cycleTimeSec: 90,
      arms: [
        {
          id: 'arm1',
          name: 'Nathan Rd S/B',
          shortCode: '1',
          direction: 'N',
          movements: [{ id: '1', turn: 'S', flowPcu: 1579 }],
        },
        {
          id: 'arm2',
          name: 'Gascoigne Rd W/B',
          shortCode: '2',
          direction: 'E',
          movements: [{ id: '2', turn: 'S', flowPcu: 1024 }],
        },
      ],
      stages: [
        { id: 'A', label: 'Stage 1', type: 'vehicle', intergreenSec: 7, pedSgSec: 0, pedFgSec: 0 },
        { id: 'B', label: 'Stage 2', type: 'vehicle', intergreenSec: 7, pedSgSec: 0, pedFgSec: 0 },
      ],
      laneGroups: [
        // Stage 1: S_rev = 6124 -> w=10/3=3.3333? Actually direct: 3*(2080+100*(w-3.25))-140 = 6124 -> 3*(w-3.25) = (6124+140-6240)/100 = 0.24 -> w = 3.33
        // Let's set exact saturation flow via shareEffect so y = 0.258 + 0.086 (or 0.344 in stage 1) and 0.176 in stage 2
        {
          id: 'lg1',
          armId: 'arm1',
          label: 'Nathan S/B',
          stageId: 'A',
          laneWidthM: 3.333333,
          numLanes: 3,
          turningRadiusM: 15,
          opposing: false,
          nearside: 'N',
          uphillGradientPct: 0,
          flareLengthM: 0,
          shareEffectPcu: 6124 - (3 * (2080 + 100 * (3.333333 - 3.25)) - 140),
          allowedTurns: ['S'],
          flowLeft: 0,
          flowStraight: 0.344 * 6124,
          flowRight: 0,
          greenOffsetSec: 0,
        },
        {
          id: 'lg2',
          armId: 'arm2',
          label: 'Gascoigne W/B',
          stageId: 'B',
          laneWidthM: 3.433333,
          numLanes: 3,
          turningRadiusM: 15,
          opposing: false,
          nearside: 'N',
          uphillGradientPct: 0,
          flareLengthM: 0,
          shareEffectPcu: 5831 - (3 * (2080 + 100 * (3.433333 - 3.25)) - 140),
          allowedTurns: ['S'],
          flowLeft: 0,
          flowStraight: 0.176 * 5831,
          flowRight: 0,
          greenOffsetSec: 0,
        },
      ],
      pedestrianCrossings: [],
      advancedOptions: {
        enableGradient: false,
        enablePedestrianCheck: false,
        enableCustomCmax: false,
        cMaxSec: 120,
        enableCustomPcuFactor: false,
        pcuFactor: 1.2,
        akcelikFlowPeriodHr: 0.5,
      },
    };

    const res = calculateScenario(scenario);
    expect(res.lostTimeSec).toBe(12);
    expect(res.sumY).toBeCloseTo(0.52, 4);
    expect(res.coSec).toBeCloseTo(47.9167, 2); // TPDM p. 121: 48 sec
    expect(res.cmSec).toBeCloseTo(25.0, 2); // TPDM p. 122: 25 sec
    expect(res.cpSec).toBeCloseTo(28.421, 2); // TPDM p. 122: 28 sec
    expect(res.yUlt).toBeCloseTo(0.81, 4); // TPDM p. 122: 0.81
    expect(res.rcUltPct).toBeCloseTo(55.769, 1); // TPDM p. 123: 55.8%
    expect(res.yMax).toBeCloseTo(0.866667, 4); // TPDM p. 123: 0.867
    expect(res.rcCyclePct).toBeCloseTo(50.0, 1); // TPDM p. 123: 50.1% (using rounded 0.867)
  });

  it('matches TPDM Appendix I Example 2(1) Webster & 2(2) Akcelik (pp. 128-129)', () => {
    const baseScenario: ScenarioData = {
      id: 'tpdm-ex2',
      name: 'TPDM Example 2',
      template: 'custom',
      cycleTimeSec: 60,
      arms: [
        {
          id: 'arm1',
          name: 'Test Arm',
          shortCode: '1',
          direction: 'W',
          movements: [{ id: '1', turn: 'S', flowPcu: 1020 }],
        },
      ],
      stages: [
        {
          id: 'A',
          label: 'Stage A',
          type: 'vehicle',
          intergreenSec: 31, // so L = 30, C-L = 30
          pedSgSec: 0,
          pedFgSec: 0,
          manualGreenSec: 30,
        },
      ],
      laneGroups: [
        {
          id: 'lg1',
          armId: 'arm1',
          label: 'Test',
          stageId: 'A',
          laneWidthM: 3.25,
          numLanes: 1,
          turningRadiusM: 15,
          opposing: false,
          nearside: 'none',
          uphillGradientPct: 0,
          flareLengthM: 0,
          shareEffectPcu: 2400 - 2080, // S = 2400 veh/hr (with PCU=1.0)
          allowedTurns: ['S'],
          flowLeft: 0,
          flowStraight: 1020,
          flowRight: 0,
          greenOffsetSec: 0,
        },
      ],
      pedestrianCrossings: [],
      advancedOptions: {
        enableGradient: false,
        enablePedestrianCheck: false,
        enableCustomCmax: false,
        cMaxSec: 120,
        enableCustomPcuFactor: true,
        pcuFactor: 1.0,
        akcelikFlowPeriodHr: 0.5,
      },
    };

    // Case 1: q = 1020 veh/hr -> X = 0.85, Webster d ~ 18.9s, N ~ 10 veh
    const res1 = calculateScenario(baseScenario);
    const l1 = res1.laneResults[0];
    expect(l1.degreeOfSaturation).toBeCloseTo(0.85, 6);
    expect(l1.delayModelUsed).toBe('webster');
    expect(l1.websterDelaySec).toBeCloseTo(18.9, 0);
    expect(Math.round(l1.websterAvgQueueVeh)).toBe(10);

    // Case 2: q = 1260 veh/hr -> X = 1.05, Akcelik t=0.5h -> exact unrounded X'=0.70333 (PDF rounds to 0.7) -> No=22.0688, d=81.97s, N=32.57 veh
    const ex2Case2: ScenarioData = {
      ...baseScenario,
      laneGroups: [{ ...baseScenario.laneGroups[0], flowStraight: 1260 }],
    };
    const res2 = calculateScenario(ex2Case2);
    const l2 = res2.laneResults[0];
    expect(l2.degreeOfSaturation).toBeCloseTo(1.05, 6);
    expect(l2.delayModelUsed).toBe('akcelik');
    expect(l2.akcelikOverflowVeh).toBeCloseTo(22.0688, 2);
    expect(l2.akcelikDelaySec).toBeCloseTo(81.97, 1);
    expect(l2.akcelikAvgQueueVeh).toBeCloseTo(32.57, 1);
  });

  it('applies optional uphill gradient (-42 pcu/h per 1% per lane) and pedestrian crossing checks', () => {
    const scenario: ScenarioData = {
      id: 'tpdm-opt',
      name: 'Optional Checks',
      template: 't-junction',
      cycleTimeSec: 90,
      arms: [
        {
          id: 'arm1',
          name: 'Slope Arm',
          shortCode: '1',
          direction: 'W',
          movements: [{ id: '1', turn: 'S', flowPcu: 600 }],
        },
      ],
      stages: [
        { id: 'A', label: 'Stage A', type: 'vehicle', intergreenSec: 6, pedSgSec: 0, pedFgSec: 0 },
        { id: 'B', label: 'Ped', type: 'pedestrian', intergreenSec: 6, pedSgSec: 5, pedFgSec: 9 },
      ],
      laneGroups: [
        {
          id: 'lg1',
          armId: 'arm1',
          label: '1',
          stageId: 'A',
          laneWidthM: 3.25,
          numLanes: 2,
          turningRadiusM: 15,
          opposing: false,
          nearside: 'N',
          uphillGradientPct: 3, // 2 lanes * 3% * 42 = 252 deduction when enabled
          flareLengthM: 0,
          shareEffectPcu: 0,
          allowedTurns: ['S'],
          flowLeft: 0,
          flowStraight: 600,
          flowRight: 0,
          greenOffsetSec: 0,
        },
      ],
      pedestrianCrossings: [
        {
          id: 'ped1',
          name: 'Across Main Rd',
          stageId: 'B',
          crossingWidthM: 10,
          hasRefuge: true,
          refugeWidthM: 2,
          walkingSpeedMs: 1.2,
          lateralWidthM: 3.0,
          pedFlowPph: 800,
          providedSgSec: 5,
          providedFgSec: 9,
        },
      ],
      advancedOptions: {
        enableGradient: true,
        enablePedestrianCheck: true,
        enableCustomCmax: true,
        cMaxSec: 90,
        enableCustomPcuFactor: false,
        pcuFactor: 1.2,
        akcelikFlowPeriodHr: 0.5,
      },
    };

    const res = calculateScenario(scenario);
    // Base 2*2080 - 140 = 4020; uphill 3% * 2 lanes * 42 = 252 -> 3768
    expect(res.laneResults[0].gradientDeduction).toBe(252);
    expect(res.laneResults[0].straightAheadSatFlow).toBe(3768);
    expect(res.cMaxSec).toBe(90);
    // Ped check (TPDM p. 124 Nathan Rd style: refuge + carriageway = 12/1.2 = 10s SG, FG = 10/1.2 = 9s)
    expect(res.pedestrianResults[0].reqFgSec).toBe(9);
    expect(res.pedestrianResults[0].reqSgSec).toBe(10);
    expect(res.pedestrianResults[0].timingAdequate).toBe(false);
    expect(res.pedestrianResults[0].crossingCapacityPph).toBeCloseTo(1900 * (14 / 90) * 3.0, 2);
  });

  it('flags missing explanation note for non-zero Share Effect and exports Excel note + table when provided', async () => {
    const { createCswrSampleProject } = await import('../../data/presets');
    const { buildExcelWorkbookBuffer } = await import('../../export/excelExporter');
    const ExcelJS = (await import('exceljs')).default;

    const proj = createCswrSampleProject();
    const amBase = proj.scenarios[0];

    // 0. Default sample (all shareEffectPcu = 0) -> no warning and no SHARE EFFECT NOTES table
    const defaultRes = calculateScenario(amBase, proj.meta);
    expect(defaultRes.alerts.some((a) => a.code === 'SHARE_EFFECT_NOTE_MISSING')).toBe(false);

    const defaultBuf = await buildExcelWorkbookBuffer({ ...proj, scenarios: [amBase] });
    const defaultWb = new ExcelJS.Workbook();
    await defaultWb.xlsx.load(defaultBuf);
    let defaultShareRow = -1;
    defaultWb.getWorksheet('Example AM')!.eachRow((row, rowNum) => {
      if (String(row.getCell(1).value ?? '').includes('SHARE EFFECT NOTES')) {
        defaultShareRow = rowNum;
      }
    });
    expect(defaultShareRow).toBe(-1);

    // 1. Non-zero shareEffectPcu (-150) without note -> triggers warning
    const missingScenario: ScenarioData = {
      ...amBase,
      laneGroups: amBase.laneGroups.map((lg, idx) =>
        idx === 0 ? { ...lg, shareEffectPcu: -150, shareEffectNote: '   ' } : lg,
      ),
    };
    const missingRes = calculateScenario(missingScenario, proj.meta);
    const missingAlert = missingRes.alerts.find((a) => a.code === 'SHARE_EFFECT_NOTE_MISSING');
    expect(missingAlert).toBeDefined();
    expect(missingAlert?.severity).toBe('warning');
    expect(missingAlert?.messageZh).toContain('1a1b');

    // 2. Providing note clears warning and writes Excel cell note + SHARE EFFECT NOTES table
    const explainedScenario: ScenarioData = {
      ...amBase,
      laneGroups: amBase.laneGroups.map((lg, idx) =>
        idx === 0
          ? { ...lg, shareEffectPcu: -150, shareEffectNote: 'Curbside bus stop friction' }
          : lg,
      ),
    };
    const explainedRes = calculateScenario(explainedScenario, proj.meta);
    expect(explainedRes.alerts.some((a) => a.code === 'SHARE_EFFECT_NOTE_MISSING')).toBe(false);

    const explainedBuf = await buildExcelWorkbookBuffer({ ...proj, scenarios: [explainedScenario] });
    const explainedWb = new ExcelJS.Workbook();
    await explainedWb.xlsx.load(explainedBuf);
    const ws = explainedWb.getWorksheet('Example AM')!;

    let shareSectionRow = -1;
    let lane1a1bRow = -1;
    ws.eachRow((row, rowNum) => {
      const val = String(row.getCell(1).value ?? '');
      if (val === '1a1b' && Number(row.getCell(17).value) === -150) lane1a1bRow = rowNum;
      if (val.includes('SHARE EFFECT NOTES')) shareSectionRow = rowNum;
    });

    expect(lane1a1bRow).toBeGreaterThan(0);
    expect(ws.getCell(lane1a1bRow, 17).note).toBe('Curbside bus stop friction');
    expect(shareSectionRow).toBeGreaterThan(0);
    const dataRow = shareSectionRow + 2;
    expect(ws.getCell(dataRow, 1).value).toBe('1a1b');
    expect(ws.getCell(dataRow, 2).value).toBe(-150);
    expect(ws.getCell(dataRow, 4).value).toBe('Curbside bus stop friction');

    // 3. Resetting shareEffectPcu back to 0 produces no alert even if note is cleared
    const resetScenario: ScenarioData = {
      ...amBase,
      laneGroups: amBase.laneGroups.map((lg, idx) =>
        idx === 0 ? { ...lg, shareEffectPcu: 0, shareEffectNote: '' } : lg,
      ),
    };
    const resetRes = calculateScenario(resetScenario, proj.meta);
    expect(resetRes.alerts.some((a) => a.code === 'SHARE_EFFECT_NOTE_MISSING')).toBe(false);
  });

  it('handles straight-only turningRadiusM = 0 cleanly in engine and Excel export (dash numFmt & guarded formula)', async () => {
    const { createCswrSampleProject } = await import('../../data/presets');
    const { buildExcelWorkbookBuffer } = await import('../../export/excelExporter');
    const ExcelJS = (await import('exceljs')).default;

    const proj = createCswrSampleProject();
    const am = proj.scenarios[0];
    const straightLane = am.laneGroups.find((lg) => lg.id === 'lg-2')!;
    expect(straightLane.turningRadiusM).toBe(0);

    const res = calculateScenario(am, proj.meta);
    const straightRes = res.laneResults.find((lr) => lr.laneId === 'lg-2')!;
    expect(straightRes.turningProportion).toBe(0);
    expect(straightRes.satFlow).toBeCloseTo(6125, 1);
    expect(straightRes.y).toBeCloseTo(1348 / 6125, 4);

    const buf = await buildExcelWorkbookBuffer({ ...proj, scenarios: [am] });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.getWorksheet('Example AM')!;

    let straightRowNum = -1;
    ws.eachRow((row, rowNum) => {
      if (row.getCell(1).value === '2' && row.getCell(2).value === 'A') {
        straightRowNum = rowNum;
      }
    });
    expect(straightRowNum).toBeGreaterThan(0);
    expect(ws.getCell(straightRowNum, 5).value).toBe(0);
    expect(ws.getCell(straightRowNum, 5).numFmt).toBe('0.0;-0.0;"-"');
    const satFormula = (ws.getCell(straightRowNum, 15).value as { formula?: string })?.formula;
    expect(satFormula).toContain(`IF(N${straightRowNum}<=0,1,`);
  });
});
