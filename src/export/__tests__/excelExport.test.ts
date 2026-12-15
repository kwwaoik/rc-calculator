import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { createCswrSampleProject } from '../../data/presets';
import { buildExcelWorkbookBuffer } from '../../export/excelExporter';

describe('TD-Standard Excel (.xlsx) Export with Live Formulas', () => {
  it('generates readable workbook with both AM/PM sheets, live formulas, and cached results', async () => {
    const project = createCswrSampleProject();
    const buf = await buildExcelWorkbookBuffer(project);
    expect(buf.byteLength).toBeGreaterThan(5000);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);

    expect(wb.worksheets.map((w) => w.name)).toEqual(['Example AM', 'Example PM']);

    const amSheet = wb.getWorksheet('Example AM')!;
    expect(amSheet.getCell('R6').value).toBe(124); // C
    const yCell = amSheet.getCell('R7').value as ExcelJS.CellFormulaValue;
    expect(yCell.formula).toMatch(/^SUM\(/);
    expect(yCell.result).toBeCloseTo(0.366875, 4);

    const lCell = amSheet.getCell('R8').value as ExcelJS.CellFormulaValue;
    expect(lCell.formula).toMatch(/-R16$/);
    expect(lCell.result).toBe(34);

    const rcUltCell = amSheet.getCell('R13').value as ExcelJS.CellFormulaValue;
    expect(rcUltCell.formula).toContain('(R12-R7)/R7*100');
    expect(rcUltCell.result).toBeCloseTo(75.8092, 2);

    const rcCycleCell = amSheet.getCell('R20').value as ExcelJS.CellFormulaValue;
    expect(rcCycleCell.formula).toContain('(0.9*R15-R7)/R7*100');
    expect(rcCycleCell.result).toBeCloseTo(78.0513, 2);

    // Verify PM sheet preserves -2s Early Cut-Off formula on lane 1a1b..1b
    const pmSheet = wb.getWorksheet('Example PM')!;
    const pmRc = pmSheet.getCell('R20').value as ExcelJS.CellFormulaValue;
    expect(pmRc.result).toBeCloseTo(48.2338, 2);
  });
});
