import { describe, expect, it } from 'vitest';
import { createCswrSampleProject } from '../../data/presets';
import { calculateScenario } from '../rcCalculator';

describe('CSWR / Tai Nan West Street (J3380) Excel Verification', () => {
  const project = createCswrSampleProject();
  const amScenario = project.scenarios[0];
  const pmScenario = project.scenarios[1];

  it('matches 2025 Existing AM summary & all 7 lane groups 100%', () => {
    const res = calculateScenario(amScenario, project.meta);

    expect(res.stageResults.length).toBe(3); // Excel AA9 = 3 stages (A, B, C)
    expect(res.numVehicleStages).toBe(2); // Excel AD61 = 2 vehicle stages (A, C)
    expect(res.cycleTimeSec).toBe(124);
    expect(res.totalFlowPcu).toBeCloseTo(3484, 6);
    expect(res.totalIntergreenAndPedSec).toBe(36);
    expect(res.lostTimeSec).toBe(34);
    expect(res.sumY).toBeCloseTo(0.3668749818217073, 6);
    expect(res.coSec).toBeCloseTo(88.45014553544303, 4);
    expect(res.cmSec).toBeCloseTo(53.70187407509041, 4);
    expect(res.yUlt).toBeCloseTo(0.645, 6);
    expect(res.rcUltPct).toBeCloseTo(75.80920802974104, 4);
    expect(res.cpSec).toBeCloseTo(57.397418910411105, 4);
    expect(res.yMax).toBeCloseTo(0.7258064516129032, 6);
    expect(res.rcCyclePct).toBeCloseTo(78.05133596410386, 4);
    expect(res.allocatedCycleSumSec).toBe(124);
    expect(res.cycleBalanced).toBe(true);

    // Stage actual greens: A=53, C=35 (Excel T28=53, T29=35)
    expect(res.stageResults[0].actualGreenSec).toBe(53);
    expect(res.stageResults[1].actualGreenSec).toBe(0);
    expect(res.stageResults[2].actualGreenSec).toBe(35);

    const expectedStraightSat = [1865, 2055, 4110, 6125, 1915, 2105, 1915];
    const expectedRevSat = [
      1695.454545, 1964.533091, 4110, 6125, 1665.217391, 2105, 1780.599017,
    ];
    const expectedY = [
      0.08561792, 0.19768412, 0.19768412, 0.22008163, 0.1327154, 0.14679335, 0.14601828,
    ];
    const expectedGInput = [54, 54, 54, 54, 36, 36, 36];
    const expectedX = [
      0.19660411, 0.45394131, 0.45394131, 0.50537264, 0.45713084, 0.50562154, 0.50295184,
    ];
    const expectedQueuesM = [18, 42, 42, 44, 30, 42, 36];

    res.laneResults.forEach((lr, idx) => {
      expect(lr.straightAheadSatFlow).toBeCloseTo(expectedStraightSat[idx], 4);
      expect(lr.revisedSatFlow).toBeCloseTo(expectedRevSat[idx], 4);
      expect(lr.y).toBeCloseTo(expectedY[idx], 6);
      expect(lr.effectiveGreenSec).toBe(expectedGInput[idx]);
      expect(lr.degreeOfSaturation).toBeCloseTo(expectedX[idx], 6);
      expect(lr.delayModelUsed).toBe('webster');
      expect(lr.activeQueueLenM).toBeCloseTo(expectedQueuesM[idx], 4);
    });
  });

  it('matches 2025 Existing PM summary, early cut-off -2s, & all 7 lane groups 100%', () => {
    const res = calculateScenario(pmScenario, project.meta);

    expect(res.stageResults.length).toBe(3);
    expect(res.numVehicleStages).toBe(2);
    expect(res.cycleTimeSec).toBe(124);
    expect(res.totalFlowPcu).toBeCloseTo(4350, 6);
    expect(res.totalIntergreenAndPedSec).toBe(36);
    expect(res.lostTimeSec).toBe(34);
    expect(res.sumY).toBeCloseTo(0.44067272339745295, 6);
    expect(res.coSec).toBeCloseTo(100.12027366187812, 4);
    expect(res.cmSec).toBeCloseTo(60.787309008997426, 4);
    expect(res.yUlt).toBeCloseTo(0.645, 6);
    expect(res.rcUltPct).toBeCloseTo(46.36712593129109, 4);
    expect(res.cpSec).toBeCloseTo(66.61916580773405, 4);
    expect(res.yMax).toBeCloseTo(0.7258064516129032, 6);
    expect(res.rcCyclePct).toBeCloseTo(48.233773448794445, 4);
    expect(res.allocatedCycleSumSec).toBe(124);
    expect(res.cycleBalanced).toBe(true);

    // Stage actual greens: A=56 (Z48-1), C=32 (Z51-1)
    expect(res.stageResults[0].actualGreenSec).toBe(56);
    expect(res.stageResults[2].actualGreenSec).toBe(32);

    const expectedGInput = [55, 55, 55, 57, 33, 33, 33];
    const expectedX = [
      0.19302949, 0.59772617, 0.59901792, 0.61089868, 0.59797452, 0.59889153, 0.60067252,
    ];
    const expectedQueuesM = [18, 54, 54, 54, 36, 42, 42];

    res.laneResults.forEach((lr, idx) => {
      expect(lr.effectiveGreenSec).toBe(expectedGInput[idx]);
      expect(lr.degreeOfSaturation).toBeCloseTo(expectedX[idx], 6);
      expect(lr.delayModelUsed).toBe('webster');
      expect(lr.activeQueueLenM).toBeCloseTo(expectedQueuesM[idx], 4);
    });
  });

  it('handles a completely blank scenario without NaN values or Excel export crash', async () => {
    const { createBlankScenario } = await import('../../data/presets');
    const { buildExcelWorkbookBuffer } = await import('../../export/excelExporter');
    const ExcelJS = (await import('exceljs')).default;

    const blank = createBlankScenario('Blank Scenario');
    expect(blank.cycleTimeSec).toBe(0);
    expect(blank.arms).toEqual([]);
    expect(blank.stages).toEqual([]);
    expect(blank.laneGroups).toEqual([]);

    const res = calculateScenario(blank, project.meta);
    expect(Number.isNaN(res.sumY)).toBe(false);
    expect(Number.isNaN(res.yMax)).toBe(false);
    expect(Number.isNaN(res.rcCyclePct)).toBe(false);
    expect(Number.isNaN(res.rcUltPct)).toBe(false);
    expect(res.sumY).toBe(0);
    expect(res.yMax).toBe(0);
    expect(res.rcCyclePct).toBe(0);
    expect(res.cycleBalanced).toBe(true);

    const blankProj = {
      ...project,
      scenarios: [blank],
      activeScenarioId: blank.id,
    };
    const buf = await buildExcelWorkbookBuffer(blankProj);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Blank Scenario']);
    expect(wb.getWorksheet('Blank Scenario')!.getCell('R6').value).toBe(0);
  });
});
