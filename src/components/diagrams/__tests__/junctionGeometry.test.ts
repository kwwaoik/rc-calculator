import { describe, expect, it } from 'vitest';
import { createCswrSampleProject, createTemplateProject } from '../../../data/presets';
import type { ScenarioData } from '../../../types/rc';
import {
  buildJunctionGeometry,
  CANVAS_H,
  CANVAS_W,
  createInitialCustomLayout,
  CX,
  CY,
  rectsOverlap,
  resolveTurnExitDirection,
  type JunctionGeometry,
  type RectBox,
} from '../junctionGeometry';

function assertNoLabelOverlaps(geom: JunctionGeometry) {
  const allBoxes: Array<{ label: string; rect: RectBox }> = [];

  for (const arm of geom.armLayouts) {
    allBoxes.push({ label: `header:${arm.arm.shortCode}`, rect: arm.headerBox });
    for (const mv of arm.movements) {
      allBoxes.push({ label: `pill:${mv.movementId}`, rect: mv.pillBox });
    }
  }

  // Every box stays cleanly inside the SVG viewBox
  for (const b of allBoxes) {
    expect(b.rect.x, `${b.label} left out of bounds`).toBeGreaterThanOrEqual(0);
    expect(b.rect.y, `${b.label} top out of bounds`).toBeGreaterThanOrEqual(0);
    expect(b.rect.x + b.rect.w, `${b.label} right out of bounds`).toBeLessThanOrEqual(CANVAS_W);
    expect(b.rect.y + b.rect.h, `${b.label} bottom out of bounds`).toBeLessThanOrEqual(CANVAS_H);
  }

  // Zero pairwise intersections (with 2px clearance margin)
  for (let i = 0; i < allBoxes.length; i++) {
    for (let j = i + 1; j < allBoxes.length; j++) {
      const overlap = rectsOverlap(allBoxes[i].rect, allBoxes[j].rect, 2);
      expect(overlap, `Overlap between ${allBoxes[i].label} and ${allBoxes[j].label}`).toBe(false);
    }
  }
}

describe('SIDRA/LinSig Junction Flow Diagram Geometry', () => {
  it('renders CSWR / Tai Nan West Street (3-arm + North exit) with exact HK LHD exits and zero overlaps', () => {
    const project = createCswrSampleProject();
    const amScenario = project.scenarios[0];
    const geom = buildJunctionGeometry(amScenario);

    expect(geom.mode).toBe('auto');
    expect(geom.roadDirs).toEqual(['E', 'S', 'W', 'N']);
    expect(geom.armLayouts).toHaveLength(3);
    assertNoLabelOverlaps(geom);

    // Check HK LHD exits:
    // 1a (from W -> L -> N): keeping left on exit arm N means Western half (x < CX)
    const armW = geom.armLayouts.find((a) => a.arm.shortCode === '1')!;
    const mv1a = armW.movements.find((m) => m.movementId === '1a')!;
    expect(mv1a.exitTip.x).toBeLessThan(CX);
    expect(mv1a.exitTip.y).toBeLessThan(CY);

    const armS = geom.armLayouts.find((a) => a.arm.shortCode === '3')!;
    const mv3a = armS.movements.find((m) => m.movementId === '3a')!;
    const mv3c = armS.movements.find((m) => m.movementId === '3c')!;
    expect(mv3a.exitTip.x).toBeLessThan(CX);
    expect(mv3a.exitTip.y).toBeGreaterThan(CY);

    // 3c (from S -> R -> E): moving East (+1, 0), keeping LEFT means NORTH (y < CY)!
    expect(mv3c.exitTip.x).toBeGreaterThan(CX);
    expect(mv3c.exitTip.y).toBeLessThan(CY);
  });

  it('renders 4-Arm Crossroad (12 movements + 4 headers) cleanly inside canvas with zero overlaps', () => {
    const crossroad = createTemplateProject('crossroad');
    const geom = buildJunctionGeometry(crossroad.scenarios[0]);

    expect(geom.roadDirs).toEqual(['E', 'S', 'W', 'N']);
    expect(geom.armLayouts).toHaveLength(4);
    expect(geom.armLayouts.flatMap((a) => a.movements)).toHaveLength(12);
    assertNoLabelOverlaps(geom);
  });

  it('renders 3-Arm T-Junction with flat continuous kerb along straight edge and zero overlaps', () => {
    const tj = createTemplateProject('t-junction');
    const geom = buildJunctionGeometry(tj.scenarios[0]);

    expect(geom.roadDirs).toEqual(['E', 'W', 'N']);
    const hasStraightEdge = geom.kerbStrokePaths.some((p) => !p.includes('Q') && !p.includes('A'));
    expect(hasStraightEdge).toBe(true);
    assertNoLabelOverlaps(geom);
  });

  it('renders J3101 with pre-built staggered dual-node custom layout matching DS-1 and zero label overlaps', () => {
    const j3101 = createTemplateProject('j3101');
    const amScenario = j3101.scenarios[0];
    expect(amScenario.diagramLayout?.mode).toBe('custom');

    const geom = buildJunctionGeometry(amScenario);
    expect(geom.mode).toBe('custom');
    expect(geom.roadFillPath).toBe('');
    expect(geom.customStopBars).toHaveLength(8);
    expect(geom.armLayouts).toHaveLength(8);
    expect(geom.armLayouts.flatMap((a) => a.movements)).toHaveLength(16);
    assertNoLabelOverlaps(geom);

    // Verify dual-node staggered separation:
    const barById = new Map(geom.customStopBars.map((sb) => [sb.armId, sb]));
    const sg1 = barById.get('sg1')!;
    const sg2 = barById.get('sg2')!;
    const sg3 = barById.get('sg3')!;
    const sg5 = barById.get('sg5')!;
    const sg6 = barById.get('sg6')!;
    const sg7 = barById.get('sg7')!;
    const sg8 = barById.get('sg8')!;

    // SG1 & SG2 feed upstream from SW/W into SG3
    expect(sg1.center.x).toBeLessThan(sg3.center.x);
    expect(sg1.center.y).toBeGreaterThan(sg3.center.y);
    expect(sg2.center.x).toBeLessThan(sg3.center.x);
    expect(sg2.center.y).toBeGreaterThan(sg3.center.y);

    // North -> South progression along staggered Nam Cheong St spine: SG7 -> SG6 -> SG8 -> SG5
    expect(sg7.center.y).toBeLessThan(sg6.center.y);
    expect(sg6.center.y).toBeLessThan(sg8.center.y);
    expect(sg8.center.y).toBeLessThan(sg5.center.y);
  });

  it('renders J3101 cleanly without overlaps when explicitly switched back to Auto mode', () => {
    const j3101 = createTemplateProject('j3101');
    const autoScenario = {
      ...j3101.scenarios[0],
      diagramLayout: { mode: 'auto' as const, arms: {}, movements: {} },
    };
    const geom = buildJunctionGeometry(autoScenario);

    expect(geom.mode).toBe('auto');
    expect(geom.armLayouts).toHaveLength(8);
    expect(geom.armLayouts.flatMap((a) => a.movements)).toHaveLength(16);
    assertNoLabelOverlaps(geom);
  });

  it('converts CSWR Auto layout into Custom layout cleanly and falls back gracefully on newly added movement', () => {
    const project = createCswrSampleProject();
    const amScenario = project.scenarios[0];
    const customLayout = createInitialCustomLayout(amScenario);
    const customScenario = {
      ...amScenario,
      diagramLayout: customLayout,
    };
    const customGeom = buildJunctionGeometry(customScenario);

    expect(customGeom.mode).toBe('custom');
    expect(customGeom.customStopBars).toHaveLength(3);
    expect(customGeom.armLayouts.flatMap((a) => a.movements)).toHaveLength(6);
    assertNoLabelOverlaps(customGeom);

    // Add a new movement while already in custom mode -> should fall back gracefully
    const extendedScenario = {
      ...customScenario,
      arms: customScenario.arms.map((a, idx) =>
        idx === 0
          ? {
              ...a,
              movements: [
                ...a.movements,
                { id: '1c', turn: 'R' as const, flowPcu: 45, label: '1c' },
              ],
            }
          : a,
      ),
    };
    const extendedGeom = buildJunctionGeometry(extendedScenario);
    expect(extendedGeom.mode).toBe('custom');
    expect(extendedGeom.armLayouts.flatMap((a) => a.movements)).toHaveLength(7);
  });

  it('resolves skewed 4-arm (N/S/NW/SE) and 3-in 5-out (NW/SE/W) turns onto actual legs without phantom arms or label overlaps', () => {
    const baseMeta = createTemplateProject('custom').scenarios[0];
    const skewed4Dirs = new Set(['N', 'S', 'NW', 'SE'] as const);
    expect(resolveTurnExitDirection('N', 'L', skewed4Dirs)).toBe('SE');
    expect(resolveTurnExitDirection('N', 'R', skewed4Dirs)).toBe('NW');
    expect(resolveTurnExitDirection('NW', 'L', skewed4Dirs)).toBe('N');
    expect(resolveTurnExitDirection('NW', 'R', skewed4Dirs)).toBe('S');

    const skewedScenario: ScenarioData = {
      ...baseMeta,
      arms: [
        {
          id: 'a-n',
          name: 'Approach N',
          shortCode: '1',
          direction: 'N',
          movements: [
            { id: '1a', turn: 'L', flowPcu: 150 },
            { id: '1b', turn: 'S', flowPcu: 400 },
            { id: '1c', turn: 'R', flowPcu: 120 },
          ],
        },
        {
          id: 'a-s',
          name: 'Approach S',
          shortCode: '2',
          direction: 'S',
          movements: [
            { id: '2a', turn: 'L', flowPcu: 140 },
            { id: '2b', turn: 'S', flowPcu: 420 },
            { id: '2c', turn: 'R', flowPcu: 110 },
          ],
        },
        {
          id: 'a-nw',
          name: 'Diagonal NW',
          shortCode: '3',
          direction: 'NW',
          movements: [
            { id: '3a', turn: 'L', flowPcu: 100 },
            { id: '3b', turn: 'S', flowPcu: 350 },
            { id: '3c', turn: 'R', flowPcu: 90 },
          ],
        },
        {
          id: 'a-se',
          name: 'Diagonal SE',
          shortCode: '4',
          direction: 'SE',
          movements: [
            { id: '4a', turn: 'L', flowPcu: 110 },
            { id: '4b', turn: 'S', flowPcu: 360 },
            { id: '4c', turn: 'R', flowPcu: 95 },
          ],
        },
      ],
    };

    const skewedGeom = buildJunctionGeometry(skewedScenario);
    expect(skewedGeom.roadDirs).toEqual(['SE', 'S', 'NW', 'N']);
    assertNoLabelOverlaps(skewedGeom);

    // 3-in 5-out (NW, SE, W) with L/S/R -> exact {E, SE, W, NW, NE} with zero phantom N/S/SW
    const threeInFiveOut: ScenarioData = {
      ...baseMeta,
      arms: [
        {
          id: 'a-nw',
          name: 'Boundary St (NW)',
          shortCode: '1',
          direction: 'NW',
          movements: [
            { id: '1a', turn: 'L', flowPcu: 150 },
            { id: '1b', turn: 'S', flowPcu: 500 },
            { id: '1c', turn: 'R', flowPcu: 120 },
          ],
        },
        {
          id: 'a-w',
          name: 'Tai Nan St (W)',
          shortCode: '2',
          direction: 'W',
          movements: [
            { id: '2a', turn: 'L', flowPcu: 120 },
            { id: '2b', turn: 'S', flowPcu: 350 },
            { id: '2c', turn: 'R', flowPcu: 80 },
          ],
        },
        {
          id: 'a-se',
          name: 'Lai Chi Kok Rd (SE)',
          shortCode: '3',
          direction: 'SE',
          movements: [
            { id: '3a', turn: 'L', flowPcu: 140 },
            { id: '3b', turn: 'S', flowPcu: 480 },
            { id: '3c', turn: 'R', flowPcu: 100 },
          ],
        },
      ],
    };
    const geom5Out = buildJunctionGeometry(threeInFiveOut);
    expect(geom5Out.roadDirs).toEqual(['E', 'SE', 'W', 'NW', 'NE']);
    assertNoLabelOverlaps(geom5Out);
  });
});
