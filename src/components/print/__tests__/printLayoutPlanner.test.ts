import { describe, expect, it } from 'vitest';
import { createCswrSampleProject, createTemplateProject } from '../../../data/presets';
import { calculateScenario } from '../../../engine/rcCalculator';
import { buildCycleTimingModel } from '../../diagrams/cycleTimingGeometry';
import { CANVAS_H, CANVAS_W } from '../../diagrams/junctionGeometry';
import {
  buildDynamicPrintPageCss,
  fitViewBoxMm,
  getMocViewBoxDimensions,
  planPrintLayout,
  type PrintLayoutDensity,
  type PrintPaperSize,
} from '../printLayoutPlanner';

describe('printLayoutPlanner — A4/A3 Sheet Pagination & Fit-to-Page SVG Scaling', () => {
  it('plans expected page counts and safe bounds across J3380, J1361, and J3101 for all A4/A3 x Standard/Compact modes', () => {
    const j3380 = createCswrSampleProject();
    const j1361 = createTemplateProject('j1361');
    const j3101 = createTemplateProject('j3101');

    const cases: Array<{
      label: string;
      project: typeof j3380;
      paperSize: PrintPaperSize;
      density: PrintLayoutDensity;
      expectedPages: number;
      expectedRecommendA3: boolean;
    }> = [
      { label: 'J3380 A3 Standard', project: j3380, paperSize: 'A3', density: 'standard', expectedPages: 1, expectedRecommendA3: false },
      { label: 'J3380 A3 Compact', project: j3380, paperSize: 'A3', density: 'compact', expectedPages: 1, expectedRecommendA3: false },
      { label: 'J3380 A4 Standard', project: j3380, paperSize: 'A4', density: 'standard', expectedPages: 2, expectedRecommendA3: false },
      { label: 'J3380 A4 Compact', project: j3380, paperSize: 'A4', density: 'compact', expectedPages: 2, expectedRecommendA3: false },
      { label: 'J1361 A4 Standard', project: j1361, paperSize: 'A4', density: 'standard', expectedPages: 2, expectedRecommendA3: false },
      { label: 'J1361 A3 Compact', project: j1361, paperSize: 'A3', density: 'compact', expectedPages: 1, expectedRecommendA3: false },
      { label: 'J1361 A3 Standard', project: j1361, paperSize: 'A3', density: 'standard', expectedPages: 2, expectedRecommendA3: false },
      { label: 'J3101 A4 Standard', project: j3101, paperSize: 'A4', density: 'standard', expectedPages: 4, expectedRecommendA3: true },
      { label: 'J3101 A4 Compact', project: j3101, paperSize: 'A4', density: 'compact', expectedPages: 3, expectedRecommendA3: true },
      { label: 'J3101 A3 Standard', project: j3101, paperSize: 'A3', density: 'standard', expectedPages: 2, expectedRecommendA3: true },
      { label: 'J3101 A3 Compact', project: j3101, paperSize: 'A3', density: 'compact', expectedPages: 2, expectedRecommendA3: true },
    ];

    for (const c of cases) {
      const sc = c.project.scenarios[0];
      const res = calculateScenario(sc, c.project.meta);
      const ds2Model = buildCycleTimingModel(sc, res);
      const mocVb = getMocViewBoxDimensions(sc);

      const plan = planPrintLayout(
        { paperSize: c.paperSize, density: c.density },
        sc,
        res,
      );

      expect(plan.recommendA3, `${c.label} recommendA3`).toBe(c.expectedRecommendA3);
      expect(plan.sheets.length, `${c.label} sheet count`).toBe(c.expectedPages);

      for (const sheet of plan.sheets) {
        if (sheet.junctionSize) {
          expect(sheet.junctionSize.widthMm).toBeLessThanOrEqual(plan.printableWidthMm);
          expect(sheet.junctionSize.heightMm).toBeLessThanOrEqual(plan.safeHeightMm);
          const ratio = sheet.junctionSize.widthMm / sheet.junctionSize.heightMm;
          expect(Math.abs(ratio - CANVAS_W / CANVAS_H)).toBeLessThan(0.02);
        }
        if (sheet.ds2Size) {
          expect(sheet.ds2Size.widthMm).toBeLessThanOrEqual(plan.printableWidthMm);
          expect(sheet.ds2Size.heightMm).toBeLessThanOrEqual(plan.safeHeightMm);
          const ratio = sheet.ds2Size.widthMm / sheet.ds2Size.heightMm;
          expect(Math.abs(ratio - ds2Model.svgWidth / ds2Model.svgHeight)).toBeLessThan(0.02);
        }
        if (sheet.mocSize) {
          expect(sheet.mocSize.widthMm).toBeLessThanOrEqual(plan.printableWidthMm);
          expect(sheet.mocSize.heightMm).toBeLessThanOrEqual(plan.safeHeightMm);
          const ratio = sheet.mocSize.widthMm / sheet.mocSize.heightMm;
          expect(Math.abs(ratio - mocVb.width / mocVb.height)).toBeLessThan(0.02);
        }
      }
    }
  });

  it('keeps complex diagrams on dedicated single sheets in A4 Standard so 16-SG DS2 is never sliced', () => {
    const j3101 = createTemplateProject('j3101');
    const sc = j3101.scenarios[0];
    const res = calculateScenario(sc, j3101.meta);
    const plan = planPrintLayout({ paperSize: 'A4', density: 'standard' }, sc, res);

    expect(plan.sheets.map((s) => s.kind)).toEqual([
      'tables-only',
      'flow-only',
      'ds2-only',
      'moc-and-ped',
    ]);
    expect(plan.sheets[2].ds2Size?.heightMm).toBeLessThanOrEqual(162);
    expect(plan.sheets[2].ds2Size?.heightMm).toBeGreaterThan(130);
    expect(plan.sheets[3].includePedTable).toBe(true);
  });

  it('generates valid A4 and A3 landscape @page CSS rules and aspect-preserving fit boxes', () => {
    expect(buildDynamicPrintPageCss('A4')).toContain('size: A4 landscape');
    expect(buildDynamicPrintPageCss('A4')).toContain('margin: 8mm');
    expect(buildDynamicPrintPageCss('A3')).toContain('size: A3 landscape');
    expect(buildDynamicPrintPageCss('A3')).toContain('margin: 10mm');

    const box = fitViewBoxMm(680, 560, 190, 140);
    expect(box.widthMm).toBeCloseTo(170, 0);
    expect(box.heightMm).toBeLessThanOrEqual(140);
  });
});
