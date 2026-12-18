import type { ScenarioData, ScenarioResult } from '../../types/rc';
import { buildCycleTimingModel } from '../diagrams/cycleTimingGeometry';
import { CANVAS_H, CANVAS_W } from '../diagrams/junctionGeometry';

export type PrintPaperSize = 'A4' | 'A3';
export type PrintLayoutDensity = 'standard' | 'compact';

export interface PrintSettings {
  paperSize: PrintPaperSize;
  density: PrintLayoutDensity;
}

export interface DiagramSizeMm {
  widthMm: number;
  heightMm: number;
}

export type PrintSheetKind =
  | 'tables-only'
  | 'tables-and-diagrams'
  | 'diagrams-2col'
  | 'flow-only'
  | 'ds2-only'
  | 'moc-and-ped';

export interface PrintSheetSpec {
  kind: PrintSheetKind;
  titleEn: string;
  titleZh: string;
  includeLaneTable?: boolean;
  includePedTable?: boolean;
  includeShareNotes?: boolean;
  junctionSize?: DiagramSizeMm;
  ds2Size?: DiagramSizeMm;
  mocSize?: DiagramSizeMm;
  diagramsLayout?:
    | 'flow-left-ds2-moc-right'
    | 'flow-moc-left-ds2-right'
    | 'single-centered';
}

export interface PrintPlanResult {
  paperSize: PrintPaperSize;
  density: PrintLayoutDensity;
  pageWidthMm: number;
  pageHeightMm: number;
  marginMm: number;
  printableWidthMm: number;
  printableHeightMm: number;
  safeHeightMm: number;
  compactTables: boolean;
  recommendA3: boolean;
  sheets: PrintSheetSpec[];
}

export const PRINT_SETTINGS_STORAGE_KEY = 'hk-rc-calculator:printSettings:v1';

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  paperSize: 'A4',
  density: 'standard',
};

const DYNAMIC_STYLE_ID = 'rc-dynamic-print-page';

export function loadPrintSettings(): PrintSettings {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_PRINT_SETTINGS;
    }
    const raw = window.localStorage.getItem(PRINT_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_PRINT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PrintSettings>;
    const paperSize: PrintPaperSize = parsed.paperSize === 'A3' ? 'A3' : 'A4';
    const density: PrintLayoutDensity =
      parsed.density === 'compact' ? 'compact' : 'standard';
    return { paperSize, density };
  } catch {
    return DEFAULT_PRINT_SETTINGS;
  }
}

export function savePrintSettings(settings: PrintSettings): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PRINT_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function buildDynamicPrintPageCss(paperSize: PrintPaperSize): string {
  const margin = paperSize === 'A3' ? 10 : 8;
  return `@page {\n  size: ${paperSize} landscape;\n  margin: ${margin}mm;\n}`;
}

export function applyDynamicPrintPageRule(paperSize: PrintPaperSize): void {
  if (typeof document === 'undefined' || !document.head) return;
  let el = document.getElementById(DYNAMIC_STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = DYNAMIC_STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = buildDynamicPrintPageCss(paperSize);
}

export function getMocViewBoxDimensions(scenario: ScenarioData): {
  width: number;
  height: number;
} {
  const useDetailedPed = Boolean(scenario.advancedOptions?.enableDetailedPedPhases);
  const MARGIN_X = 12;
  const MARGIN_Y = 6;
  const HEADER_H = 18;
  const CELL_H = useDetailedPed ? 150 : 138;
  const stageCount = Math.max(1, scenario.stages.length);
  const TABLE_W = stageCount <= 4 ? 714 : stageCount * 178;
  return {
    width: TABLE_W + MARGIN_X * 2,
    height: MARGIN_Y * 2 + HEADER_H + CELL_H,
  };
}

export function fitViewBoxMm(
  vbW: number,
  vbH: number,
  maxW: number,
  maxH: number,
): DiagramSizeMm {
  const safeW = Math.max(1, vbW);
  const safeH = Math.max(1, vbH);
  const scale = Math.min(maxW / safeW, maxH / safeH);
  return {
    widthMm: Math.floor(safeW * scale * 10) / 10,
    heightMm: Math.floor(safeH * scale * 10) / 10,
  };
}

export function planPrintLayout(
  settings: PrintSettings,
  scenario: ScenarioData,
  result: ScenarioResult,
): PrintPlanResult {
  const { paperSize, density } = settings;
  const pageWidthMm = paperSize === 'A3' ? 420 : 297;
  const pageHeightMm = paperSize === 'A3' ? 297 : 210;
  const marginMm = paperSize === 'A3' ? 10 : 8;
  const printableWidthMm = pageWidthMm - marginMm * 2; // A4: 281, A3: 400
  const printableHeightMm = pageHeightMm - marginMm * 2; // A4: 194, A3: 277
  const safeHeightMm = paperSize === 'A3' ? 270 : 188;

  const junctionVb = { w: CANVAS_W, h: CANVAS_H };
  const ds2Model = buildCycleTimingModel(scenario, result);
  const ds2Vb = { w: ds2Model.svgWidth, h: ds2Model.svgHeight };
  const ds2RowCount = ds2Model.rows.length;
  const mocVb = getMocViewBoxDimensions(scenario);

  const hasPedTable = Boolean(
    scenario.advancedOptions.enablePedestrianCheck && scenario.pedestrianCrossings.length > 0,
  );
  const pedCount = hasPedTable ? scenario.pedestrianCrossings.length : 0;
  const shareNotesCount = scenario.laneGroups.filter(
    (lg) => (lg.shareEffectPcu || 0) !== 0,
  ).length;

  const compactTables =
    (paperSize === 'A4' &&
      (density === 'compact' || scenario.laneGroups.length > 10)) ||
    (paperSize === 'A3' && density === 'compact');

  const topGridH = Math.max(
    29,
    7 + (scenario.stages.length + 1) * (compactTables ? 4.4 : 4.9),
  );
  const critH = result.criticalPath && result.criticalPath.length > 0 ? 7.5 : 0;
  const laneTableH = 6.5 + scenario.laneGroups.length * (compactTables ? 4.5 : 5.1);
  const pedTableH = hasPedTable ? 6.5 + pedCount * (compactTables ? 4.4 : 4.9) + 3 : 0;
  const shareNotesH = shareNotesCount > 0 ? 6 + shareNotesCount * 4.2 + 2 : 0;

  const tablesCoreH = 13 + topGridH + critH + laneTableH + shareNotesH + 7;
  const tablesWithPedH = tablesCoreH + pedTableH;

  const recommendA3 =
    scenario.laneGroups.length > 12 || ds2RowCount > 10 || scenario.arms.length > 5;

  const sheets: PrintSheetSpec[] = [];

  if (paperSize === 'A3') {
    const remH = safeHeightMm - tablesWithPedH - 4;
    if (
      remH >= 120 &&
      (ds2RowCount <= 6 || (density === 'compact' && ds2RowCount <= 10))
    ) {
      const junctionSize = fitViewBoxMm(junctionVb.w, junctionVb.h, 190, remH - 10);
      const mocSize = fitViewBoxMm(
        mocVb.width,
        mocVb.height,
        198,
        Math.min(46, remH * 0.34),
      );
      const ds2Size = fitViewBoxMm(
        ds2Vb.w,
        ds2Vb.h,
        198,
        Math.max(40, remH - mocSize.heightMm - 7),
      );
      if (ds2Size.widthMm >= 110 && junctionSize.widthMm >= 120) {
        sheets.push({
          kind: 'tables-and-diagrams',
          titleEn: 'Complete Calculation Sheet & Engineering Diagrams',
          titleZh: '完整計算總表與工程圖表',
          includeLaneTable: true,
          includePedTable: hasPedTable,
          includeShareNotes: shareNotesCount > 0,
          junctionSize,
          ds2Size,
          mocSize,
          diagramsLayout: 'flow-left-ds2-moc-right',
        });
        return {
          paperSize,
          density,
          pageWidthMm,
          pageHeightMm,
          marginMm,
          printableWidthMm,
          printableHeightMm,
          safeHeightMm,
          compactTables,
          recommendA3,
          sheets,
        };
      }
    }

    const pedOnSheet1 = hasPedTable && tablesWithPedH <= safeHeightMm - 4;
    sheets.push({
      kind: 'tables-only',
      titleEn: pedOnSheet1
        ? 'Calculation Summary, Lane Groups & Pedestrian Checks'
        : 'Calculation Summary & Lane Group Analysis',
      titleZh: pedOnSheet1
        ? '計算總表、行車線分析與行人檢核明細'
        : '計算總表與行車線組分析',
      includeLaneTable: true,
      includePedTable: pedOnSheet1,
      includeShareNotes: shareNotesCount > 0,
    });

    const diagH = safeHeightMm - 10 - 7 - 4; // 249mm
    if (ds2RowCount > 8) {
      const mocSize = fitViewBoxMm(mocVb.width, mocVb.height, 192, 58);
      const junctionSize = fitViewBoxMm(
        junctionVb.w,
        junctionVb.h,
        192,
        diagH - mocSize.heightMm - 16,
      );
      const ds2Size = fitViewBoxMm(ds2Vb.w, ds2Vb.h, 196, diagH - 6);
      sheets.push({
        kind: 'diagrams-2col',
        titleEn: 'Flow Diagram, Method of Control & DS-2 Cycle Diagram',
        titleZh: '路口流向圖、MOC 控制圖與 DS-2 時序圖',
        junctionSize,
        ds2Size,
        mocSize,
        diagramsLayout: 'flow-moc-left-ds2-right',
      });
    } else {
      const junctionSize = fitViewBoxMm(junctionVb.w, junctionVb.h, 192, diagH - 12);
      const mocSize = fitViewBoxMm(mocVb.width, mocVb.height, 196, 62);
      const ds2Size = fitViewBoxMm(
        ds2Vb.w,
        ds2Vb.h,
        196,
        diagH - mocSize.heightMm - 10,
      );
      sheets.push({
        kind: 'diagrams-2col',
        titleEn: 'Flow Diagram, DS-2 Cycle Diagram & Method of Control',
        titleZh: '路口流向圖、DS-2 時序圖與 MOC 控制圖',
        junctionSize,
        ds2Size,
        mocSize,
        diagramsLayout: 'flow-left-ds2-moc-right',
      });
    }

    if (hasPedTable && !pedOnSheet1) {
      sheets.push({
        kind: 'moc-and-ped',
        titleEn: 'Pedestrian Crossing Checks',
        titleZh: '行人過路處檢核明細',
        includePedTable: true,
      });
    }
  } else {
    // A4 Landscape
    const pedOnSheet1 = hasPedTable && tablesWithPedH <= safeHeightMm - 4;
    const diagH = safeHeightMm - 10 - 7 - 4; // 167mm
    const isComplexForA4 = ds2RowCount > 9 || scenario.arms.length > 5;

    sheets.push({
      kind: 'tables-only',
      titleEn: pedOnSheet1
        ? 'Calculation Summary, Lane Groups & Pedestrian Checks'
        : 'Calculation Summary & Lane Group Analysis',
      titleZh: pedOnSheet1
        ? '計算總表、行車線分析與行人檢核明細'
        : '計算總表與行車線組分析',
      includeLaneTable: true,
      includePedTable: pedOnSheet1,
      includeShareNotes: shareNotesCount > 0,
    });

    if (!isComplexForA4) {
      if (ds2RowCount <= 6) {
        const junctionSize = fitViewBoxMm(junctionVb.w, junctionVb.h, 134, diagH - 12);
        const mocSize = fitViewBoxMm(mocVb.width, mocVb.height, 137, 42);
        const ds2Size = fitViewBoxMm(
          ds2Vb.w,
          ds2Vb.h,
          137,
          diagH - mocSize.heightMm - 10,
        );
        sheets.push({
          kind: 'diagrams-2col',
          titleEn: 'Flow Diagram, DS-2 Cycle Diagram & Method of Control',
          titleZh: '路口流向圖、DS-2 時序圖與 MOC 控制圖',
          junctionSize,
          ds2Size,
          mocSize,
          diagramsLayout: 'flow-left-ds2-moc-right',
        });
      } else {
        const mocSize = fitViewBoxMm(mocVb.width, mocVb.height, 134, 42);
        const junctionSize = fitViewBoxMm(
          junctionVb.w,
          junctionVb.h,
          134,
          diagH - mocSize.heightMm - 14,
        );
        const ds2Size = fitViewBoxMm(ds2Vb.w, ds2Vb.h, 137, diagH - 6);
        sheets.push({
          kind: 'diagrams-2col',
          titleEn: 'Flow Diagram, Method of Control & DS-2 Cycle Diagram',
          titleZh: '路口流向圖、MOC 控制圖與 DS-2 時序圖',
          junctionSize,
          ds2Size,
          mocSize,
          diagramsLayout: 'flow-moc-left-ds2-right',
        });
      }

      if (hasPedTable && !pedOnSheet1) {
        sheets.push({
          kind: 'moc-and-ped',
          titleEn: 'Pedestrian Crossing Checks',
          titleZh: '行人過路處檢核明細',
          includePedTable: true,
        });
      }
    } else if (density === 'compact') {
      const mocSize = fitViewBoxMm(mocVb.width, mocVb.height, 134, 42);
      const junctionSize = fitViewBoxMm(
        junctionVb.w,
        junctionVb.h,
        134,
        diagH - mocSize.heightMm - 14,
      );
      const ds2Size = fitViewBoxMm(ds2Vb.w, ds2Vb.h, 137, diagH - 6);
      sheets.push({
        kind: 'diagrams-2col',
        titleEn: 'Flow Diagram, Method of Control & DS-2 Cycle Diagram',
        titleZh: '路口流向圖、MOC 控制圖與 DS-2 時序圖',
        junctionSize,
        ds2Size,
        mocSize,
        diagramsLayout: 'flow-moc-left-ds2-right',
      });

      if (hasPedTable && !pedOnSheet1) {
        sheets.push({
          kind: 'moc-and-ped',
          titleEn: 'Pedestrian Crossing Checks',
          titleZh: '行人過路處檢核明細',
          includePedTable: true,
        });
      }
    } else {
      const junctionSize = fitViewBoxMm(junctionVb.w, junctionVb.h, 275, diagH - 11);
      sheets.push({
        kind: 'flow-only',
        titleEn: 'Junction Flow Diagram',
        titleZh: '路口車流流向示意圖',
        junctionSize,
        diagramsLayout: 'single-centered',
      });

      const ds2Size = fitViewBoxMm(ds2Vb.w, ds2Vb.h, 275, diagH - 5);
      sheets.push({
        kind: 'ds2-only',
        titleEn: 'DS-2 Cycle Time Diagram',
        titleZh: 'DS-2 燈期時序圖',
        ds2Size,
        diagramsLayout: 'single-centered',
      });

      const pedOnSheet4 = hasPedTable && !pedOnSheet1;
      const mocSize = fitViewBoxMm(
        mocVb.width,
        mocVb.height,
        275,
        pedOnSheet4 ? 68 : 152,
      );
      sheets.push({
        kind: 'moc-and-ped',
        titleEn: pedOnSheet4
          ? 'Method of Control & Pedestrian Crossing Checks'
          : 'Method of Control (MOC)',
        titleZh: pedOnSheet4
          ? '燈期控制方式 (MOC) 與行人過路處檢核'
          : '燈期控制方式 (MOC)',
        mocSize,
        includePedTable: pedOnSheet4,
        diagramsLayout: 'single-centered',
      });
    }
  }

  return {
    paperSize,
    density,
    pageWidthMm,
    pageHeightMm,
    marginMm,
    printableWidthMm,
    printableHeightMm,
    safeHeightMm,
    compactTables,
    recommendA3,
    sheets,
  };
}
