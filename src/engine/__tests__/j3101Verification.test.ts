import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { createTemplateProject } from '../../data/presets';
import { buildExcelWorkbookBuffer } from '../../export/excelExporter';
import type { ScenarioData } from '../../types/rc';
import { calculateScenario } from '../rcCalculator';

describe('J3101 Complex Junction (4-Stage, 16-SG, 18-Lane) P1 Verification', () => {
  it('closes J3101 2021 AM & PM stages 100% consistently under heterogeneous Stage C intergreens (P1.1)', () => {
    const proj = createTemplateProject('j3101');
    const amScenario = proj.scenarios[0];
    const pmScenario = proj.scenarios[1];

    const amRes = calculateScenario(amScenario, proj.meta);
    expect(amRes.stageResults).toHaveLength(4);
    expect(amRes.numVehicleStages).toBe(4);
    expect(amRes.criticalPath).toHaveLength(4);
    expect(amRes.sumY).toBeCloseTo(0.563393, 4);
    expect(amRes.lostTimeSec).toBe(38);
    expect(amRes.totalIntergreenAndPedSec).toBe(42);
    expect(amRes.rcCyclePct).toBeCloseTo(9.16, 1);
    expect(amRes.rcUltPct).toBeCloseTo(9.16, 1);
    expect(amRes.allocatedCycleSumSec).toBe(120);
    expect(amRes.cycleBalanced).toBe(true);

    // Stage C is controlled by SG 1 (I=9s), while SG 3 (I=5s) receives g = 31 - 4 = 27s
    const stC = amRes.stageResults[2];
    expect(stC.stageId).toBe('C');
    expect(stC.controllingIntergreenSec).toBe(9);
    expect(stC.intergreenTotalSec).toBe(9);
    expect(stC.actualGreenSec).toBe(22);
    expect(stC.effectiveGreenSec).toBe(23);
    expect(stC.stageWindowSec).toBe(31);
    expect(stC.criticalLaneLabel).toBe('SG1 (3L)');

    const sumActG = amRes.stageResults.reduce((s, r) => s + r.actualGreenSec, 0);
    const sumInt = amRes.stageResults.reduce((s, r) => s + r.intergreenTotalSec, 0);
    expect(sumActG).toBe(78);
    expect(sumInt).toBe(42);
    expect(sumActG + sumInt).toBe(120);

    const sg1 = amRes.laneResults.find((l) => l.label === 'SG1 (3L)')!;
    const sg3a3b = amRes.laneResults.find((l) => l.label === '3a3b')!;
    expect(sg1.effectiveGreenSec).toBe(23);
    expect(sg1.isCriticalInStage).toBe(true);
    expect(sg3a3b.effectiveGreenSec).toBe(27);
    expect(sg3a3b.isCriticalInStage).toBe(false);

    // 2021 PM checks
    const pmRes = calculateScenario(pmScenario, proj.meta);
    expect(pmRes.sumY).toBeCloseTo(0.545882, 4);
    expect(pmRes.lostTimeSec).toBe(38);
    expect(pmRes.rcCyclePct).toBeCloseTo(12.66, 1);
    const pmSumActG = pmRes.stageResults.reduce((s, r) => s + r.actualGreenSec, 0);
    const pmSumInt = pmRes.stageResults.reduce((s, r) => s + r.intergreenTotalSec, 0);
    expect(pmSumActG + pmSumInt).toBe(120);
  });

  it('enforces TPDM parallel pedestrian min window (SG 16 = 28s) and G_min = 5s when traffic is light (P1.3)', () => {
    const proj = createTemplateProject('j3101');
    const lightStageD: ScenarioData = {
      ...proj.scenarios[0],
      arms: proj.scenarios[0].arms.map((arm) =>
        arm.id === 'sg7'
          ? {
              ...arm,
              movements: arm.movements.map((m) => ({ ...m, flowPcu: 20 })),
            }
          : arm,
      ),
      laneGroups: proj.scenarios[0].laneGroups.map((lg) =>
        lg.armId === 'sg7'
          ? {
              ...lg,
              flowLeft: lg.allowedTurns.includes('L') ? 20 : 0,
              flowStraight: lg.allowedTurns.includes('S') ? 20 : 0,
            }
          : lg,
      ),
    };

    const floorRes = calculateScenario(lightStageD, proj.meta);
    const stageD = floorRes.stageResults[3];
    expect(stageD.isFloorLocked).toBe(true);
    expect(stageD.governedBy).toContain('Ped SG 16');
    expect(stageD.stageWindowSec).toBe(28);
    expect(stageD.actualGreenSec).toBe(9); // 28 - 19
    expect(floorRes.allocatedCycleSumSec).toBe(120);
    expect(floorRes.cycleBalanced).toBe(true);
    expect(floorRes.lostTimeSec).toBe(48); // 8 + 4 + 8 + 28
    expect(floorRes.alerts.some((a) => a.code === 'STAGE_FLOOR_GOVERNED')).toBe(true);

    // Dedicated G_min = 5s test on simple 2-stage junction
    const twoStageBase: ScenarioData = {
      id: 'gmin-test',
      name: 'G_min Test',
      template: 't-junction',
      cycleTimeSec: 100,
      arms: [
        { id: 'a1', name: 'Main', shortCode: '1', direction: 'W', movements: [{ id: '1', turn: 'S', flowPcu: 800 }] },
        { id: 'a2', name: 'Minor', shortCode: '2', direction: 'S', movements: [{ id: '2', turn: 'S', flowPcu: 20 }] },
      ],
      stages: [
        { id: 'A', label: 'Stage A', type: 'vehicle', intergreenSec: 5, pedSgSec: 0, pedFgSec: 0 },
        { id: 'B', label: 'Stage B', type: 'vehicle', intergreenSec: 5, pedSgSec: 0, pedFgSec: 0 },
      ],
      laneGroups: [
        {
          id: 'lg1', armId: 'a1', label: '1', stageId: 'A', stageIds: ['A'],
          laneWidthM: 3.25, numLanes: 1, turningRadiusM: 15, opposing: false, nearside: 'N',
          uphillGradientPct: 0, flareLengthM: 0, shareEffectPcu: 0, allowedTurns: ['S'],
          flowLeft: 0, flowStraight: 800, flowRight: 0, greenOffsetSec: 0,
        },
        {
          id: 'lg2', armId: 'a2', label: '2', stageId: 'B', stageIds: ['B'],
          laneWidthM: 3.25, numLanes: 1, turningRadiusM: 15, opposing: false, nearside: 'N',
          uphillGradientPct: 0, flareLengthM: 0, shareEffectPcu: 0, allowedTurns: ['S'],
          flowLeft: 0, flowStraight: 20, flowRight: 0, greenOffsetSec: 0,
        },
      ],
      pedestrianCrossings: [],
      advancedOptions: {
        enableGradient: false,
        enablePedestrianCheck: false,
        enforceMinStageGreens: true,
        minVehicleActualGreenSec: 5,
        enableCustomCmax: false,
        cMaxSec: 120,
        enableCustomPcuFactor: false,
        pcuFactor: 1.2,
        akcelikFlowPeriodHr: 0.5,
      },
    };

    const withFloor = calculateScenario(twoStageBase);
    expect(withFloor.stageResults[1].isFloorLocked).toBe(true);
    expect(withFloor.stageResults[1].actualGreenSec).toBe(5);
    expect(withFloor.stageResults[1].stageWindowSec).toBe(10);
    expect(withFloor.allocatedCycleSumSec).toBe(100);

    const withoutFloor = calculateScenario({
      ...twoStageBase,
      advancedOptions: { ...twoStageBase.advancedOptions, enforceMinStageGreens: false },
    });
    expect(withoutFloor.stageResults[1].isFloorLocked).toBe(false);
    expect(withoutFloor.stageResults[1].actualGreenSec).toBeLessThan(5);
  });

  it('exports J3101 Excel with exact CPM live formulas yielding 0.5634 / 38s / 9.2% on recalc (P1.2)', async () => {
    const proj = createTemplateProject('j3101');
    const amScenario = proj.scenarios[0];
    const amRes = calculateScenario(amScenario, proj.meta);

    const buf = await buildExcelWorkbookBuffer(proj);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.getWorksheet('2021 AM')!;

    // Locate Stage C row and lane start/end rows dynamically
    let stageHeaderRow = -1;
    let stageTotalRow = -1;
    let laneHeaderRow = -1;
    ws.eachRow((row, rNum) => {
      if (row.getCell(1).value === 'Stage' && row.getCell(2).value === 'Description') {
        stageHeaderRow = rNum;
      }
      if (row.getCell(1).value === 'SUM' && row.getCell(2).value === 'Cycle Totals') {
        stageTotalRow = rNum;
      }
      if (row.getCell(1).value === 'Movement' && row.getCell(2).value === 'Stage') {
        laneHeaderRow = rNum;
      }
    });

    expect(stageHeaderRow).toBeGreaterThan(0);
    expect(stageTotalRow).toBe(stageHeaderRow + 5);
    const stageCRow = stageHeaderRow + 3; // A, B, C, D
    expect(ws.getCell(stageCRow, 1).value).toBe('C');
    expect(ws.getCell(stageCRow, 3).value).toBe(9); // Controlling Int of Stage C = 9s (SG 1)
    const stageCIFormula = ws.getCell(stageCRow, 9).value as ExcelJS.CellFormulaValue;
    expect(stageCIFormula.formula).toBe(`IF(H${stageCRow}>0,MAX(0,H${stageCRow}-1),0)`);
    expect(stageCIFormula.result).toBe(22);

    // Verify ONLY the 4 CPM critical edge representative rows carry Col T (Greater y)
    const laneStart = laneHeaderRow + 1;
    const laneEnd = laneStart + amScenario.laneGroups.length - 1;
    let colTCount = 0;
    let recalcSumY = 0;
    for (let r = laneStart; r <= laneEnd; r++) {
      const sVal = ws.getCell(r, 19).value as ExcelJS.CellFormulaValue;
      const tVal = ws.getCell(r, 20).value;
      if (tVal && typeof tVal === 'object' && 'formula' in tVal) {
        colTCount++;
        recalcSumY += Number(tVal.result ?? sVal.result ?? 0);
        // Verify SG1 is selected for Stage C and none of SG2, SG3, SG6, SG8 are counted in Col T
        const laneName = String(ws.getCell(r, 1).value ?? '');
        expect(['SG1 (3L)', '4a4b', '5a5b', '7b (1L)']).toContain(laneName);
      }
    }
    expect(colTCount).toBe(4);
    expect(recalcSumY).toBeCloseTo(amRes.sumY, 5);

    // Evaluate KPI live formula chain R7 -> R8 -> R12 -> R13 -> R15 -> R20
    const r6 = Number(ws.getCell('R6').value);
    const r7 = recalcSumY;
    const fStageTotal = 9 + 5 + 9 + 19; // Sum(Int/Ped) across A..D
    const r16 = colTCount; // COUNTIF(T, ">0")
    const r8 = fStageTotal - r16; // R8 = F_total - R16 = 38
    const r12 = 0.9 - 0.0075 * r8;
    const r13 = ((r12 - r7) / r7) * 100;
    const r15 = 1 - r8 / r6;
    const r20 = ((0.9 * r15 - r7) / r7) * 100;

    expect(r8).toBe(amRes.lostTimeSec);
    expect(r13).toBeCloseTo(amRes.rcUltPct, 4);
    expect(r20).toBeCloseTo(amRes.rcCyclePct, 4);
    expect((ws.getCell('R7').value as ExcelJS.CellFormulaValue).result).toBeCloseTo(r7, 5);
    expect((ws.getCell('R8').value as ExcelJS.CellFormulaValue).result).toBe(r8);
    expect((ws.getCell('R20').value as ExcelJS.CellFormulaValue).result).toBeCloseTo(r20, 4);
  });
});
