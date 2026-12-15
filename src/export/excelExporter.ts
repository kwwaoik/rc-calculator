import ExcelJS from 'exceljs';
import { calculateScenario, isStraightOnlyLane } from '../engine/rcCalculator';
import {
  getLaneStageDisplayLabel,
  getLaneStageIds,
  groupConsecutiveStageRuns,
  resolveControllingPedStageDuration,
  resolvePedCrossingPhasing,
} from '../engine/stageTiming';
import type { CriticalPathEdgeSummary, RcProject, ScenarioData } from '../types/rc';

function sanitizeSheetName(raw: string, usedNames: Set<string>): string {
  const cleaned = raw.replace(/[\\/*?:[\]]/g, '_').trim() || 'Scenario';
  let candidate = cleaned.slice(0, 31);
  let suffix = 2;
  while (usedNames.has(candidate)) {
    const tag = ` (${suffix})`;
    candidate = cleaned.slice(0, 31 - tag.length) + tag;
    suffix++;
  }
  usedNames.add(candidate);
  return candidate;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1B4D7E' },
};

const SUBHEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE8EFF7' },
};

const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF1F5F9' },
};

const KPI_HIGHLIGHT_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFECFDF5' },
};

function styleHeaderCell(cell: ExcelJS.Cell, align: 'left' | 'center' | 'right' = 'center'): void {
  cell.fill = HEADER_FILL;
  cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  cell.alignment = { horizontal: align, vertical: 'middle', wrapText: true };
  cell.border = THIN_BORDER;
}

function populateScenarioSheet(
  ws: ExcelJS.Worksheet,
  project: RcProject,
  scenario: ScenarioData,
): void {
  const res = calculateScenario(scenario, project.meta);
  const meta = project.meta;

  ws.views = [{ showGridLines: true }];
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
    margins: {
      left: 0.35,
      right: 0.35,
      top: 0.4,
      bottom: 0.4,
      header: 0.2,
      footer: 0.2,
    },
  };

  // Column widths (A..Z main visible sheet, AA..AL calculation helper cols)
  const widths = [
    14, // A Movement
    9,  // B Stage
    9,  // C Lane Width
    8,  // D Lanes
    8,  // E Radius
    5,  // F O
    6,  // G N
    8,  // H Grad %
    13, // I Straight Sat Flow
    10, // J Left
    10, // K Straight
    10, // L Right
    11, // M Total Flow
    10, // N Prop Turning
    12, // O Sat Flow
    10, // P Flare Len
    10, // Q Share Effect
    12, // R Rev Sat Flow
    9,  // S y
    10, // T Greater y
    10, // U g (req)
    10, // V g (input)
    10, // W Deg Sat X
    10, // X Delay Model
    10, // Y Delay (s)
    12, // Z Queue (m/lane)
  ];
  widths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });
  for (let colIdx = 27; colIdx <= 38; colIdx++) {
    const col = ws.getColumn(colIdx);
    col.width = 11;
    col.hidden = true;
  }

  // Row 1-3: Title & Metadata Block
  ws.mergeCells('A1:E1');
  ws.getCell('A1').value = 'TPDM Vol. 4';
  ws.getCell('A1').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1B4D7E' } };

  ws.mergeCells('F1:R1');
  ws.getCell('F1').value = 'TRAFFIC SIGNAL CALCULATION SHEET (RESERVE CAPACITY)';
  ws.getCell('F1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF0F172A' } };
  ws.getCell('F1').alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getCell('S1').value = 'Prepared:';
  ws.getCell('T1').value = meta.preparedBy || '-';
  ws.getCell('U1').value = 'Date:';
  ws.getCell('V1').value = meta.dateStr || '-';
  ['S1', 'U1'].forEach((ref) => {
    ws.getCell(ref).font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF475569' } };
  });

  ws.getCell('A2').value = 'JCN No.:';
  ws.getCell('B2').value = meta.jcnNo || '-';
  ws.getCell('D2').value = 'JCN Name:';
  ws.mergeCells('E2:J2');
  ws.getCell('E2').value = meta.jcnName || '-';
  ws.getCell('K2').value = 'Scenario:';
  ws.mergeCells('L2:P2');
  ws.getCell('L2').value = scenario.name;

  ws.getCell('K3').value = 'TPDM Options:';
  ws.mergeCells('L3:R3');
  const activeOpts: string[] = [];
  if (scenario.advancedOptions.enableGradient) activeOpts.push('Gradient On');
  if (scenario.advancedOptions.enablePedestrianCheck) activeOpts.push('Ped Check On');
  if (scenario.advancedOptions.enableDetailedPedPhases) activeOpts.push('Detailed Ped SGs');
  if (scenario.advancedOptions.enforceMinStageGreens !== false) {
    activeOpts.push(`G_min=${scenario.advancedOptions.minVehicleActualGreenSec ?? 5}s`);
  } else {
    activeOpts.push('Min Green Off');
  }
  if (scenario.advancedOptions.enableCustomCmax) activeOpts.push(`Cmax=${res.cMaxSec}s`);
  if (scenario.advancedOptions.enableCustomPcuFactor) activeOpts.push(`PCU=${res.pcuFactorUsed}`);
  ws.getCell('L3').value = activeOpts.length > 0 ? activeOpts.join(' | ') : 'Standard TPDM Defaults';

  for (let r = 2; r <= 3; r++) {
    for (let c = 1; c <= 22; c++) {
      const cell = ws.getCell(r, c);
      cell.font = cell.font?.bold ? cell.font : { name: 'Calibri', size: 9 };
      if (['A2', 'D2', 'K2', 'K3'].includes(cell.address)) {
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF334155' } };
      }
    }
  }

  // Movement Demand Summary (Rows 5..5+N, Left side A..G)
  ws.mergeCells('A5:G5');
  ws.getCell('A5').value = 'APPROACH MOVEMENT DEMANDS (pcu/h)';
  styleHeaderCell(ws.getCell('A5'), 'left');
  for (let c = 2; c <= 7; c++) ws.getCell(5, c).fill = HEADER_FILL;

  const demandHeaders = ['Arm', 'Approach Name', 'Dir', 'Mvmt', 'Turn', 'Demand (pcu/h)', ''];
  demandHeaders.forEach((h, idx) => {
    const cell = ws.getCell(6, idx + 1);
    cell.value = h;
    cell.fill = SUBHEADER_FILL;
    cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF1E293B' } };
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: idx === 5 ? 'right' : 'center', vertical: 'middle' };
  });

  let dRow = 7;
  for (const arm of scenario.arms) {
    for (const mv of arm.movements) {
      ws.getCell(dRow, 1).value = arm.shortCode;
      ws.getCell(dRow, 2).value = arm.name;
      ws.getCell(dRow, 3).value = arm.direction;
      ws.getCell(dRow, 4).value = mv.id;
      ws.getCell(dRow, 5).value = mv.turn;
      ws.getCell(dRow, 6).value = mv.flowPcu;
      ws.getCell(dRow, 6).numFmt = '#,##0.0';
      for (let c = 1; c <= 6; c++) {
        ws.getCell(dRow, c).border = THIN_BORDER;
        ws.getCell(dRow, c).font = { name: 'Calibri', size: 9 };
      }
      dRow++;
    }
  }
  if (dRow === 7) {
    ws.getCell(7, 1).value = '-';
    ws.getCell(7, 2).value = 'No movements';
    ws.getCell(7, 6).value = 0;
    for (let c = 1; c <= 6; c++) {
      ws.getCell(7, c).border = THIN_BORDER;
      ws.getCell(7, c).font = { name: 'Calibri', size: 9, color: { argb: 'FF64748B' } };
    }
    dRow = 8;
  }
  const demandEndRow = Math.max(7, dRow - 1);
  ws.getCell(dRow, 1).value = 'Total Demand';
  ws.mergeCells(dRow, 1, dRow, 5);
  ws.getCell(dRow, 6).value = {
    formula: `SUM(F7:F${demandEndRow})`,
    result: res.totalDemandPcu,
  };
  ws.getCell(dRow, 6).numFmt = '#,##0.0';
  for (let c = 1; c <= 6; c++) {
    ws.getCell(dRow, c).fill = TOTAL_FILL;
    ws.getCell(dRow, c).font = { name: 'Calibri', size: 9, bold: true };
    ws.getCell(dRow, c).border = THIN_BORDER;
  }
  const demandTotalCellRef = `F${dRow}`;

  // Stage Table placement (starts after both KPI block row 21 and demand table)
  const stageTitleRow = Math.max(22, dRow + 2);
  const stageHeaderRow = stageTitleRow + 1;
  const stageFirstRow = stageHeaderRow + 1;
  const stageLastRow = stageFirstRow + Math.max(1, scenario.stages.length) - 1;
  const stageTotalRow = stageLastRow + 1;

  const hasNonTrivialCpm = Boolean(
    res.criticalPath && res.criticalPath.some((e) => e.stageIds.length > 1 || e.isFloorLocked),
  );
  const cpmNoteRow = stageTotalRow + 1;

  const laneTitleRow = stageTotalRow + (hasNonTrivialCpm ? 3 : 2);
  const laneHeaderRow = laneTitleRow + 1;
  const laneStartRow = laneHeaderRow + 1;
  const laneCount = Math.max(1, scenario.laneGroups.length);
  const laneEndRow = laneStartRow + laneCount - 1;
  const laneTotalRow = laneEndRow + 1;

  // Map stageId -> row numbers
  const stageRowMap = new Map<string, number>();
  scenario.stages.forEach((st, idx) => {
    stageRowMap.set(st.id, stageFirstRow + idx);
  });

  const laneRowMap = new Map<string, number>();
  scenario.laneGroups.forEach((lg, idx) => {
    laneRowMap.set(lg.id, laneStartRow + idx);
  });

  const stageLaneRowsMap = new Map<string, number[]>();
  const stageSingleLaneRowsMap = new Map<string, number[]>();
  scenario.laneGroups.forEach((lg, idx) => {
    const r = laneStartRow + idx;
    const lr = res.laneResults[idx];
    const sIds = lr?.stageIds && lr.stageIds.length > 0 ? lr.stageIds : getLaneStageIds(lg, scenario);
    for (const sid of sIds) {
      const arr = stageLaneRowsMap.get(sid) ?? [];
      arr.push(r);
      stageLaneRowsMap.set(sid, arr);
    }
    if (sIds.length === 1) {
      const sArr = stageSingleLaneRowsMap.get(sIds[0]) ?? [];
      sArr.push(r);
      stageSingleLaneRowsMap.set(sIds[0], sArr);
    }
  });

  const critEdgeByStageId = new Map<string, CriticalPathEdgeSummary>();
  const repRowToCritEdge = new Map<
    number,
    { rows: number[]; y: number; edge: CriticalPathEdgeSummary }
  >();
  for (const edge of res.criticalPath ?? []) {
    if (!edge.isPed && !edge.isFloorLocked && edge.stageIds.length === 1) {
      critEdgeByStageId.set(edge.stageIds[0], edge);
    }
    if (!edge.isPed && !edge.isFloorLocked && edge.y > 0 && edge.laneIds.length > 0) {
      const edgeRows = edge.laneIds
        .map((id) => laneRowMap.get(id))
        .filter((rn): rn is number => rn !== undefined);
      if (edgeRows.length > 0) {
        repRowToCritEdge.set(edgeRows[0], { rows: edgeRows, y: edge.y, edge });
      }
    }
  }

  const isSimpleSingleStageCpm = Boolean(
    res.criticalPath &&
      res.criticalPath.length > 0 &&
      res.criticalPath.length === scenario.stages.length &&
      res.criticalPath.every((e) => e.stageIds.length === 1 && !e.isFloorLocked) &&
      scenario.stages.filter((s) => s.type === 'vehicle').length === res.numVehicleStages,
  );

  const cpmLostTerms = (res.criticalPath ?? []).map((e) => {
    if (e.isPed && !e.isFloorLocked && e.stageIds.length === 1) {
      return `F${stageRowMap.get(e.stageIds[0]) ?? stageFirstRow}`;
    }
    if (e.isFloorLocked) {
      return e.stageIds.map((id) => `J${stageRowMap.get(id) ?? stageFirstRow}`).join('+');
    }
    if (!e.isPed && e.stageIds.length === 1) {
      return `MAX(0,C${stageRowMap.get(e.stageIds[0]) ?? stageFirstRow}-1)`;
    }
    return String(e.lostTimeSec);
  });
  const cpmLostFormula = cpmLostTerms.length > 0 ? cpmLostTerms.join('+') : `F${stageTotalRow}-R16`;

  // KPI Summary Block (Rows 5..20, Cols N..S)
  ws.mergeCells('N5:S5');
  ws.getCell('N5').value = 'JUNCTION CAPACITY & TIMING SUMMARY';
  styleHeaderCell(ws.getCell('N5'), 'left');
  for (let c = 15; c <= 19; c++) ws.getCell(5, c).fill = HEADER_FILL;

  const kpiRows: Array<{
    row: number;
    label: string;
    formulaDesc: string;
    sym: string;
    val: ExcelJS.CellValue;
    unit: string;
    numFmt?: string;
    highlight?: boolean;
  }> = [
    {
      row: 6,
      label: 'Cycle time',
      formulaDesc: '',
      sym: 'C =',
      val: scenario.cycleTimeSec,
      unit: 'sec',
      numFmt: '0',
    },
    {
      row: 7,
      label: 'Sum(y)',
      formulaDesc: '',
      sym: 'Y =',
      val: { formula: `SUM(T${laneStartRow}:T${laneEndRow})`, result: res.sumY },
      unit: '',
      numFmt: '0.000',
    },
    {
      row: 8,
      label: 'Loss time',
      formulaDesc: isSimpleSingleStageCpm ? '= Sum(Int/Ped) - N' : '= CPM Critical Loss',
      sym: 'L =',
      val: {
        formula:
          isSimpleSingleStageCpm || !res.criticalPath || res.criticalPath.length === 0
            ? `F${stageTotalRow}-R16`
            : cpmLostFormula,
        result: res.lostTimeSec,
      },
      unit: 'sec',
      numFmt: '0',
    },
    {
      row: 9,
      label: 'Total Flow',
      formulaDesc: '',
      sym: '=',
      val: { formula: `SUM(J${laneStartRow}:L${laneEndRow})`, result: res.totalFlowPcu },
      unit: 'pcu',
      numFmt: '#,##0',
    },
    {
      row: 10,
      label: 'Co',
      formulaDesc: '= (1.5*L+5)/(1-Y)',
      sym: '=',
      val: {
        formula: 'IF(R7>=1,"--",(1.5*R8+5)/(1-R7))',
        result: Number.isFinite(res.coSec) ? res.coSec : '--',
      },
      unit: 'sec',
      numFmt: '0.0',
    },
    {
      row: 11,
      label: 'Cm',
      formulaDesc: '= L/(1-Y)',
      sym: '=',
      val: {
        formula: 'IF(R7>=1,"--",R8/(1-R7))',
        result: Number.isFinite(res.cmSec) ? res.cmSec : '--',
      },
      unit: 'sec',
      numFmt: '0.0',
    },
    {
      row: 12,
      label: 'Yult',
      formulaDesc: '= 0.9*(1 - L/Cmax)',
      sym: '=',
      val: {
        formula: 'IF(R17=120,0.9-0.0075*R8,0.9*(1-R8/R17))',
        result: res.yUlt,
      },
      unit: '',
      numFmt: '0.000',
    },
    {
      row: 13,
      label: 'R.C.ult',
      formulaDesc: '= (Yult-Y)/Y*100%',
      sym: '=',
      val: {
        formula: 'IF(R7<=0,0,(R12-R7)/R7*100)',
        result: res.rcUltPct,
      },
      unit: '%',
      numFmt: '0.0',
      highlight: true,
    },
    {
      row: 14,
      label: 'Cp',
      formulaDesc: '= 0.9*L/(0.9-Y)',
      sym: '=',
      val: {
        formula: 'IF(R7>=0.9,"--",0.9*R8/(0.9-R7))',
        result: Number.isFinite(res.cpSec) ? res.cpSec : '--',
      },
      unit: 'sec',
      numFmt: '0.0',
    },
    {
      row: 15,
      label: 'Ymax',
      formulaDesc: '= 1 - L/C',
      sym: '=',
      val: { formula: 'IF(R6<=0,0,1-R8/R6)', result: res.yMax },
      unit: '',
      numFmt: '0.000',
    },
    {
      row: 16,
      label: 'No. of vehicle stages (N)',
      formulaDesc: '= COUNTIF(Greater_y, ">0")',
      sym: 'N =',
      val: {
        formula: `COUNTIF(T${laneStartRow}:T${laneEndRow},">0")`,
        result: res.numVehicleStages,
      },
      unit: '',
      numFmt: '0',
    },
    {
      row: 17,
      label: 'Max Cycle C_max',
      formulaDesc: 'TPDM limit',
      sym: '=',
      val: res.cMaxSec,
      unit: 'sec',
      numFmt: '0',
    },
    {
      row: 18,
      label: 'PCU Factor',
      formulaDesc: '',
      sym: '=',
      val: res.pcuFactorUsed,
      unit: 'pcu/veh',
      numFmt: '0.00',
    },
    {
      row: 19,
      label: 'Akcelik Flow Period t',
      formulaDesc: 'Cl. 2.5.3',
      sym: '=',
      val: scenario.advancedOptions.akcelikFlowPeriodHr || 0.5,
      unit: 'hr',
      numFmt: '0.00',
    },
    {
      row: 20,
      label: 'R.C.(C)',
      formulaDesc: '= (0.9*Ymax-Y)/Y*100%',
      sym: '=',
      val: {
        formula: 'IF(R7<=0,0,(0.9*R15-R7)/R7*100)',
        result: res.rcCyclePct,
      },
      unit: '%',
      numFmt: '0.0',
      highlight: true,
    },
    {
      row: 21,
      label: 'Gradient Active (0/1)',
      formulaDesc: '-42 pcu/h/1%',
      sym: '=',
      val: scenario.advancedOptions.enableGradient ? 1 : 0,
      unit: '',
      numFmt: '0',
    },
  ];

  for (const item of kpiRows) {
    ws.getCell(item.row, 14).value = item.label;
    ws.mergeCells(item.row, 15, item.row, 16);
    ws.getCell(item.row, 15).value = item.formulaDesc;
    ws.getCell(item.row, 17).value = item.sym;
    ws.getCell(item.row, 18).value = item.val;
    ws.getCell(item.row, 19).value = item.unit;

    if (item.numFmt) ws.getCell(item.row, 18).numFmt = item.numFmt;
    for (let c = 14; c <= 19; c++) {
      const cell = ws.getCell(item.row, c);
      cell.border = THIN_BORDER;
      cell.font = {
        name: 'Calibri',
        size: 9,
        bold: c === 14 || c === 18 || Boolean(item.highlight),
        color: { argb: item.highlight ? 'FF065F46' : 'FF0F172A' },
      };
      if (item.highlight) cell.fill = KPI_HIGHLIGHT_FILL;
      if (c === 17) cell.alignment = { horizontal: 'right', vertical: 'middle' };
      if (c === 18) cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }

  // Stage Table
  ws.mergeCells(stageTitleRow, 1, stageTitleRow, 11);
  ws.getCell(stageTitleRow, 1).value = 'STAGE SEQUENCE, INTERGREEN & GREEN SPLIT SUMMARY';
  styleHeaderCell(ws.getCell(stageTitleRow, 1), 'left');
  for (let c = 2; c <= 11; c++) ws.getCell(stageTitleRow, c).fill = HEADER_FILL;

  const stageCols = [
    'Stage',
    'Description',
    'Int / Clr (s)',
    'Ped SG (s)',
    'Ped FG (s)',
    'Total Int/Ped (s)',
    'Critical y',
    'Stage Eff. g (s)',
    'Actual Green G (s)',
    'Stage Total (s)',
    'Type',
  ];
  stageCols.forEach((h, idx) => {
    const cell = ws.getCell(stageHeaderRow, idx + 1);
    cell.value = h;
    cell.fill = SUBHEADER_FILL;
    cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF1E293B' } };
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });

  if (scenario.stages.length === 0) {
    ws.getCell(stageFirstRow, 1).value = '-';
    ws.getCell(stageFirstRow, 2).value = 'No stages defined';
    for (let c = 3; c <= 10; c++) ws.getCell(stageFirstRow, c).value = 0;
    ws.getCell(stageFirstRow, 11).value = '-';
    for (let c = 1; c <= 11; c++) {
      ws.getCell(stageFirstRow, c).border = THIN_BORDER;
      ws.getCell(stageFirstRow, c).font = { name: 'Calibri', size: 9, color: { argb: 'FF64748B' } };
    }
  } else {
    scenario.stages.forEach((st, idx) => {
      const r = stageFirstRow + idx;
      const sr = res.stageResults[idx];
      const critEdge = critEdgeByStageId.get(st.id);
      const critLaneRows = critEdge
        ? critEdge.laneIds.map((id) => laneRowMap.get(id)).filter((rn): rn is number => rn !== undefined)
        : [];
      const singleLaneRowsForStage = stageSingleLaneRowsMap.get(st.id) ?? [];
      const critFormula =
        st.type !== 'vehicle' || sr.isFloorLocked
          ? '0'
          : critLaneRows.length === 1
            ? `S${critLaneRows[0]}`
            : critLaneRows.length > 1
              ? `MAX(${critLaneRows.map((lr) => `S${lr}`).join(',')})`
              : singleLaneRowsForStage.length > 0
                ? `MAX(${singleLaneRowsForStage.map((lr) => `S${lr}`).join(',')})`
                : '0';
      const actualGFormula = st.type === 'vehicle' ? `IF(H${r}>0,MAX(0,H${r}-1),0)` : '0';

      const pedCtrl =
        st.type === 'pedestrian' ? resolveControllingPedStageDuration(st, scenario) : null;

      ws.getCell(r, 1).value = st.id;
      ws.getCell(r, 2).value = st.label;
      ws.getCell(r, 3).value =
        st.type === 'vehicle' ? (sr.controllingIntergreenSec ?? st.intergreenSec) : pedCtrl!.intergreenSec;
      ws.getCell(r, 4).value = st.type === 'pedestrian' ? pedCtrl!.minSgSec : 0;
      ws.getCell(r, 5).value = st.type === 'pedestrian' ? pedCtrl!.fgSec : 0;
      ws.getCell(r, 6).value = { formula: `C${r}+D${r}+E${r}`, result: sr.intergreenTotalSec };
      ws.getCell(r, 7).value = { formula: critFormula, result: sr.criticalY };
      ws.getCell(r, 8).value =
        st.type === 'vehicle' ? st.manualGreenSec ?? sr.effectiveGreenSec : 0;
      ws.getCell(r, 9).value = { formula: actualGFormula, result: sr.actualGreenSec };
      ws.getCell(r, 10).value = {
        formula: `F${r}+I${r}`,
        result: sr.intergreenTotalSec + sr.actualGreenSec,
      };
      ws.getCell(r, 11).value =
        st.type === 'vehicle'
          ? sr.isFloorLocked && sr.governedBy
            ? `Vehicle (${sr.governedBy})`
            : 'Vehicle'
          : 'Crit. Ped';

      ws.getCell(r, 7).numFmt = '0.000';
      for (let c = 1; c <= 11; c++) {
        ws.getCell(r, c).border = THIN_BORDER;
        ws.getCell(r, c).font = { name: 'Calibri', size: 9 };
        if (c >= 3 && c <= 10) ws.getCell(r, c).alignment = { horizontal: 'right', vertical: 'middle' };
      }
    });
  }

  // Stage Totals row
  const stageIntSum = res.stageResults.reduce((acc, s) => acc + s.intergreenTotalSec, 0);
  const stageCritYSum = res.stageResults.reduce((acc, s) => acc + s.criticalY, 0);
  const stageActGreenSum = res.stageResults.reduce((acc, s) => acc + s.actualGreenSec, 0);

  ws.getCell(stageTotalRow, 1).value = 'SUM';
  ws.getCell(stageTotalRow, 2).value = 'Cycle Totals';
  ws.getCell(stageTotalRow, 6).value = {
    formula: `SUM(F${stageFirstRow}:F${stageLastRow})`,
    result: stageIntSum,
  };
  ws.getCell(stageTotalRow, 7).value = {
    formula: `SUM(G${stageFirstRow}:G${stageLastRow})`,
    result: stageCritYSum,
  };
  ws.getCell(stageTotalRow, 7).numFmt = '0.000';
  ws.getCell(stageTotalRow, 9).value = {
    formula: `SUM(I${stageFirstRow}:I${stageLastRow})`,
    result: stageActGreenSum,
  };
  ws.getCell(stageTotalRow, 10).value = {
    formula: `F${stageTotalRow}+I${stageTotalRow}`,
    result: res.allocatedCycleSumSec,
  };
  ws.getCell(stageTotalRow, 11).value = {
    formula: `IF(R6<=0,"--",IF(ABS(J${stageTotalRow}-R6)<0.01,"OK (=C)","CHECK"))`,
    result: res.cycleTimeSec <= 0 ? '--' : res.cycleBalanced ? 'OK (=C)' : 'CHECK',
  };
  for (let c = 1; c <= 11; c++) {
    ws.getCell(stageTotalRow, c).fill = TOTAL_FILL;
    ws.getCell(stageTotalRow, c).font = { name: 'Calibri', size: 9, bold: true };
    ws.getCell(stageTotalRow, c).border = THIN_BORDER;
  }

  if (hasNonTrivialCpm && res.criticalPath) {
    ws.mergeCells(cpmNoteRow, 1, cpmNoteRow, 11);
    const cpmText = res.criticalPath
      .map(
        (e) =>
          `[${e.stageIds.join('+')}] ${e.laneLabel || (e.isPed ? 'Ped' : 'Stage')} (${
            e.isFloorLocked ? `Floor ${e.lostTimeSec}s` : `y=${e.y.toFixed(3)}, l=${e.lostTimeSec}s`
          })`,
      )
      .join('  ->  ');
    ws.getCell(cpmNoteRow, 1).value =
      `CPM CRITICAL PATH: ${cpmText}   =>   Sum(y) = ${res.sumY.toFixed(3)}, L = ${res.lostTimeSec}s`;
    ws.getCell(cpmNoteRow, 1).font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: 'FF1E293B' } };
  }

  // Main Lane Group Calculation Table
  ws.mergeCells(laneTitleRow, 1, laneTitleRow, 26);
  ws.getCell(laneTitleRow, 1).value =
    'LANE GROUP SATURATION FLOW, RESERVE CAPACITY & QUEUE LENGTH CALCULATION';
  styleHeaderCell(ws.getCell(laneTitleRow, 1), 'left');
  for (let c = 2; c <= 26; c++) ws.getCell(laneTitleRow, c).fill = HEADER_FILL;

  const laneHeaders = [
    'Movement',
    'Stage',
    'Lane Width (m)',
    'No. of Lanes',
    'Radius (m)',
    'O',
    'N',
    'Uphill %',
    'Straight-Ahead Sat Flow',
    'Left (pcu/h)',
    'Straight (pcu/h)',
    'Right (pcu/h)',
    'Total Flow (pcu/h)',
    'Prop. Turning',
    'Sat. Flow (pcu/h)',
    'Flare Len (m)',
    'Share Effect',
    'Revised Sat Flow',
    'y',
    'Greater y',
    'g (req) (s)',
    'g (input) (s)',
    'Deg. Sat. X',
    'Delay Model',
    'Avg Delay (s)',
    'Queue Len (m/lane)',
    // Hidden helper columns AA..AL (cols 27..38)
    'lambda (g/C)',
    'q (veh/s)',
    'Webster A',
    'Webster B',
    'Webster C_corr',
    'Webster d (s)',
    'Webster N (veh)',
    'Akcelik Qt',
    "Akcelik X'",
    'Akcelik No',
    'Akcelik d (s)',
    'Akcelik N (veh)',
  ];

  laneHeaders.forEach((h, idx) => {
    const cell = ws.getCell(laneHeaderRow, idx + 1);
    cell.value = h;
    styleHeaderCell(cell, 'center');
  });
  ws.getRow(laneHeaderRow).height = 28;

  const seenStageGreaterY = new Set<string>();
  const useCpmGreaterY = Boolean(res.criticalPath && res.criticalPath.length > 0);

  if (scenario.laneGroups.length === 0) {
    ws.getCell(laneStartRow, 1).value = '-';
    ws.getCell(laneStartRow, 2).value = '-';
    for (let c = 3; c <= 26; c++) ws.getCell(laneStartRow, c).value = c === 24 ? '--' : 0;
    for (let c = 1; c <= 26; c++) {
      ws.getCell(laneStartRow, c).border = THIN_BORDER;
      ws.getCell(laneStartRow, c).font = { name: 'Calibri', size: 9, color: { argb: 'FF64748B' } };
    }
  } else {
    scenario.laneGroups.forEach((lg, idx) => {
      const r = laneStartRow + idx;
      const lr = res.laneResults[idx];
      const laneStageIds =
        lr?.stageIds && lr.stageIds.length > 0 ? lr.stageIds : getLaneStageIds(lg, scenario);
      const primaryStageId = laneStageIds[0] ?? lg.stageId;
      const stageRow = stageRowMap.get(primaryStageId) ?? stageFirstRow;
      const stageLaneRows = stageLaneRowsMap.get(primaryStageId) ?? [r];

      let greaterYVal: ExcelJS.CellValue = '';
      if (useCpmGreaterY) {
        const critEntry = repRowToCritEdge.get(r);
        if (critEntry) {
          greaterYVal = {
            formula:
              critEntry.rows.length === 1
                ? `S${critEntry.rows[0]}`
                : `MAX(${critEntry.rows.map((er) => `S${er}`).join(',')})`,
            result: critEntry.y,
          };
        }
      } else {
        const isFirstForStage = !seenStageGreaterY.has(primaryStageId);
        if (isFirstForStage) seenStageGreaterY.add(primaryStageId);
        if (isFirstForStage) {
          greaterYVal = {
            formula: `MAX(${stageLaneRows.map((sr) => `S${sr}`).join(',')})`,
            result: res.stageResults.find((s) => s.stageId === primaryStageId)?.criticalY ?? 0,
          };
        }
      }

      let gInputVal: ExcelJS.CellValue;
      if (lg.manualGreenSec !== undefined) {
        gInputVal = lg.manualGreenSec;
      } else if (laneStageIds.length <= 1) {
        const stageRes = res.stageResults.find((s) => s.stageId === primaryStageId);
        const delta = Math.round(((lr?.effectiveGreenSec ?? 0) - (stageRes?.effectiveGreenSec ?? 0)) * 100) / 100;
        gInputVal = {
          formula:
            delta === 0
              ? `H${stageRow}`
              : delta > 0
                ? `H${stageRow}+${delta}`
                : `H${stageRow}${delta}`,
          result: lr.effectiveGreenSec,
        };
      } else {
        const runs = groupConsecutiveStageRuns(laneStageIds, scenario.stages);
        const laneI = lr?.intergreenSec ?? 5;
        const lostPerRun = Math.max(0, laneI - 1);
        const runTerms = runs.map((run) => {
          if (run.isAllCycle) {
            return `SUM(J${stageFirstRow}:J${stageLastRow})`;
          }
          const chunks: number[][] = [];
          for (const sIdx of run.stageIndices) {
            const last = chunks[chunks.length - 1];
            if (last && sIdx === last[last.length - 1] + 1) {
              last.push(sIdx);
            } else {
              chunks.push([sIdx]);
            }
          }
          const chunkExprs = chunks.map((ch) => {
            const sIdStart = scenario.stages[ch[0]]?.id ?? primaryStageId;
            const sIdEnd = scenario.stages[ch[ch.length - 1]]?.id ?? sIdStart;
            const rStart = stageRowMap.get(sIdStart) ?? stageFirstRow;
            const rEnd = stageRowMap.get(sIdEnd) ?? rStart;
            return rStart === rEnd ? `J${rStart}` : `SUM(J${rStart}:J${rEnd})`;
          });
          const winExpr = chunkExprs.join('+');
          return lostPerRun > 0 ? `MAX(0,${winExpr}-${lostPerRun})` : winExpr;
        });
        const baseFormula = runTerms.length > 0 ? runTerms.join('+') : `H${stageRow}`;
        const offset = lg.greenOffsetSec || 0;
        const fullFormula =
          offset === 0 ? baseFormula : offset > 0 ? `${baseFormula}+${offset}` : `${baseFormula}${offset}`;
        gInputVal = {
          formula: fullFormula,
          result: lr.effectiveGreenSec,
        };
      }

      ws.getCell(r, 1).value = lg.label;
      ws.getCell(r, 2).value = getLaneStageDisplayLabel(lg, scenario);
      ws.getCell(r, 3).value = lg.laneWidthM;
      ws.getCell(r, 4).value = lg.numLanes;
      ws.getCell(r, 5).value = isStraightOnlyLane(lg) ? 0 : lg.turningRadiusM;
      ws.getCell(r, 6).value = lg.opposing ? 'O' : '';
      ws.getCell(r, 7).value = lg.nearside === 'none' ? '' : lg.nearside;
      ws.getCell(r, 8).value = lg.uphillGradientPct || 0;
      ws.getCell(r, 9).value = {
        formula: `IF(OR(C${r}<=0,I${r}<=0),0,MAX(0,D${r}*(2080+100*(C${r}-3.25))-IF(G${r}="NN",280,IF(G${r}="N",140,0))-IF($R$21=1,42*D${r}*MAX(0,H${r}),0)))`,
        result: lr.straightAheadSatFlow,
      };
      ws.getCell(r, 10).value = lg.flowLeft;
      ws.getCell(r, 11).value = lg.flowStraight;
      ws.getCell(r, 12).value = lg.flowRight;
      ws.getCell(r, 13).value = {
        formula: `J${r}+K${r}+L${r}`,
        result: lr.totalFlow,
      };
      ws.getCell(r, 14).value = {
        formula: `IF(M${r}<=0,0,(J${r}+L${r})/M${r})`,
        result: lr.turningProportion,
      };
      ws.getCell(r, 15).value = {
        formula: `IF(OR(C${r}<=0,I${r}<=0),0,MAX(0,(I${r}-IF(F${r}="O",230*D${r},0))/IF(N${r}<=0,1,1+1.5*N${r}/MAX(E${r},0.01))))`,
        result: lr.satFlow,
      };
      ws.getCell(r, 16).value = lg.flareLengthM || 0;
      ws.getCell(r, 17).value = lg.shareEffectPcu || 0;
      if ((lg.shareEffectPcu || 0) !== 0 && (lg.shareEffectNote ?? '').trim()) {
        ws.getCell(r, 17).note = (lg.shareEffectNote ?? '').trim();
      }
      ws.getCell(r, 18).value = {
        formula: `MAX(0,O${r}+Q${r})`,
        result: lr.revisedSatFlow,
      };
      ws.getCell(r, 19).value = {
        formula: `IF(OR(M${r}<=0,R${r}<=0),0,M${r}/R${r})`,
        result: lr.y,
      };
      ws.getCell(r, 20).value = greaterYVal;
      ws.getCell(r, 21).value = {
        formula: `IF(OR(M${r}<=0,$R$7<=0),0,S${r}/$R$7*($R$6-$R$8))`,
        result: lr.requiredGreenSec,
      };
      ws.getCell(r, 22).value = gInputVal;
      ws.getCell(r, 23).value = {
        formula: `IF(OR(M${r}<=0,V${r}<=0),0,S${r}*$R$6/V${r})`,
        result: lr.degreeOfSaturation,
      };
      ws.getCell(r, 24).value = {
        formula: `IF(M${r}<=0,"--",IF(W${r}>=0.9,"Akcelik","Webster"))`,
        result: lr.totalFlow > 0 ? (lr.delayModelUsed === 'akcelik' ? 'Akcelik' : 'Webster') : '--',
      };
      ws.getCell(r, 25).value = {
        formula: `IF(OR(M${r}<=0,V${r}<=0),0,IF(W${r}>=0.9,AK${r},AF${r}))`,
        result: lr.activeDelaySec,
      };
      ws.getCell(r, 26).value = {
        formula: `IF(OR(M${r}<=0,V${r}<=0),0,ROUNDUP(IF(W${r}>=0.9,AL${r},AG${r}),0)*6/D${r})`,
        result: lr.activeQueueLenM,
      };

      // Helper columns AA..AL (cols 27..38)
      const lambda = res.cycleTimeSec > 0 ? lr.effectiveGreenSec / res.cycleTimeSec : 0;
      const qVeh = lr.totalFlow / res.pcuFactorUsed / 3600;
      const webA =
        res.cycleTimeSec > 0 && lr.totalFlow > 0 && lr.effectiveGreenSec > 0
          ? Math.pow(1 - lambda, 2) / Math.max(1e-6, 2 * (1 - lambda * lr.degreeOfSaturation))
          : 0;
      const webB =
        lr.totalFlow > 0 && lr.degreeOfSaturation < 0.999
          ? Math.pow(lr.degreeOfSaturation, 2) / (2 * (1 - lr.degreeOfSaturation))
          : 0;
      const webC =
        res.cycleTimeSec > 0 && lr.totalFlow > 0 && qVeh > 0
          ? 0.65 *
            Math.cbrt(res.cycleTimeSec / (qVeh * qVeh)) *
            Math.pow(lr.degreeOfSaturation, 2 + 5 * lambda)
          : 0;
      const akcQt = lambda * (lr.revisedSatFlow / res.pcuFactorUsed) * (scenario.advancedOptions.akcelikFlowPeriodHr || 0.5);
      const akcXp = 0.67 + ((lr.revisedSatFlow / res.pcuFactorUsed / 3600) * lr.effectiveGreenSec) / 600;

      ws.getCell(r, 27).value = { formula: `IF($R$6<=0,0,V${r}/$R$6)`, result: lambda };
      ws.getCell(r, 28).value = { formula: `M${r}/$R$18/3600`, result: qVeh };
      ws.getCell(r, 29).value = {
        formula: `IF(OR(M${r}<=0,V${r}<=0),0,(1-AA${r})^2/(2*MAX(0.0001,1-AA${r}*W${r})))`,
        result: webA,
      };
      ws.getCell(r, 30).value = {
        formula: `IF(OR(M${r}<=0,W${r}>=0.999),0,W${r}^2/(2*(1-W${r})))`,
        result: webB,
      };
      ws.getCell(r, 31).value = {
        formula: `IF(OR(M${r}<=0,AB${r}<=0,$R$6<=0),0,0.65*($R$6/(AB${r}^2))^(1/3)*W${r}^(2+5*AA${r}))`,
        result: webC,
      };
      ws.getCell(r, 32).value = {
        formula: `IF(OR(M${r}<=0,W${r}>=0.999),0,MAX(0,$R$6*AC${r}+AD${r}/AB${r}-AE${r}))`,
        result: lr.websterDelaySec,
      };
      ws.getCell(r, 33).value = {
        formula: `IF(M${r}<=0,0,MAX(AB${r}*(($R$6-V${r})/2+AF${r}),AB${r}*($R$6-V${r})))`,
        result: lr.websterAvgQueueVeh,
      };
      ws.getCell(r, 34).value = {
        formula: `IF(R${r}<=0,0,AA${r}*(R${r}/$R$18)*$R$19)`,
        result: akcQt,
      };
      ws.getCell(r, 35).value = {
        formula: `0.67+((R${r}/$R$18/3600)*V${r})/600`,
        result: akcXp,
      };
      ws.getCell(r, 36).value = {
        formula: `IF(AND(W${r}>AI${r},AH${r}>0),(AH${r}/4)*((W${r}-1)+SQRT((W${r}-1)^2+12*(W${r}-AI${r})/AH${r})),0)`,
        result: lr.akcelikOverflowVeh,
      };
      ws.getCell(r, 37).value = {
        formula: `IF(OR(M${r}<=0,AB${r}<=0),0,($R$6*(1-AA${r})^2)/(2*MAX(0.0001,1-MIN(0.999,S${r})))+(AJ${r}*W${r})/AB${r})`,
        result: lr.akcelikDelaySec,
      };
      ws.getCell(r, 38).value = {
        formula: `IF(M${r}<=0,0,AB${r}*($R$6-V${r})+AJ${r})`,
        result: lr.akcelikAvgQueueVeh,
      };

      // Number formats & styling
      ws.getCell(r, 3).numFmt = '0.00';
      ws.getCell(r, 5).numFmt = '0.0;-0.0;"-"';
      ws.getCell(r, 8).numFmt = '0.0';
      ws.getCell(r, 9).numFmt = '#,##0';
      ws.getCell(r, 10).numFmt = '#,##0.0';
      ws.getCell(r, 11).numFmt = '#,##0.0';
      ws.getCell(r, 12).numFmt = '#,##0.0';
      ws.getCell(r, 13).numFmt = '#,##0.0';
      ws.getCell(r, 14).numFmt = '0.000';
      ws.getCell(r, 15).numFmt = '#,##0';
      ws.getCell(r, 18).numFmt = '#,##0';
      ws.getCell(r, 19).numFmt = '0.000';
      if (greaterYVal !== '') ws.getCell(r, 20).numFmt = '0.000';
      ws.getCell(r, 21).numFmt = '0.0';
      ws.getCell(r, 22).numFmt = '0';
      ws.getCell(r, 23).numFmt = '0.000';
      ws.getCell(r, 25).numFmt = '0.0';
      ws.getCell(r, 26).numFmt = '0.0';

      for (let c = 1; c <= 26; c++) {
        const cell = ws.getCell(r, c);
        cell.border = THIN_BORDER;
        cell.font = { name: 'Calibri', size: 9 };
        if (c === 2 || c === 6 || c === 7 || c === 24) {
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else if (c >= 3) {
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
        }
      }
    });
  }

  // Lane Total & Flow Balance Verification Row
  ws.getCell(laneTotalRow, 1).value = 'TOTAL / CHECK';
  ws.mergeCells(laneTotalRow, 1, laneTotalRow, 9);
  ws.getCell(laneTotalRow, 10).value = {
    formula: `SUM(J${laneStartRow}:J${laneEndRow})`,
    result: scenario.laneGroups.reduce((a, l) => a + l.flowLeft, 0),
  };
  ws.getCell(laneTotalRow, 11).value = {
    formula: `SUM(K${laneStartRow}:K${laneEndRow})`,
    result: scenario.laneGroups.reduce((a, l) => a + l.flowStraight, 0),
  };
  ws.getCell(laneTotalRow, 12).value = {
    formula: `SUM(L${laneStartRow}:L${laneEndRow})`,
    result: scenario.laneGroups.reduce((a, l) => a + l.flowRight, 0),
  };
  ws.getCell(laneTotalRow, 13).value = {
    formula: `SUM(M${laneStartRow}:M${laneEndRow})`,
    result: res.totalFlowPcu,
  };
  ws.getCell(laneTotalRow, 14).value = {
    formula: `IF(ABS(M${laneTotalRow}-${demandTotalCellRef})<0.5,"Flow Match","Mismatch")`,
    result: Math.abs(res.totalFlowPcu - res.totalDemandPcu) < 0.5 ? 'Flow Match' : 'Mismatch',
  };
  ws.getCell(laneTotalRow, 20).value = {
    formula: `SUM(T${laneStartRow}:T${laneEndRow})`,
    result: res.sumY,
  };
  ws.getCell(laneTotalRow, 23).value = {
    formula: `MAX(W${laneStartRow}:W${laneEndRow})`,
    result: res.maxDegreeOfSaturation,
  };
  for (const colNum of [10, 11, 12, 13]) ws.getCell(laneTotalRow, colNum).numFmt = '#,##0.0';
  ws.getCell(laneTotalRow, 20).numFmt = '0.000';
  ws.getCell(laneTotalRow, 23).numFmt = '0.000';

  for (let c = 1; c <= 26; c++) {
    ws.getCell(laneTotalRow, c).fill = TOTAL_FILL;
    ws.getCell(laneTotalRow, c).font = { name: 'Calibri', size: 9, bold: true };
    ws.getCell(laneTotalRow, c).border = THIN_BORDER;
  }

  let lastRow = laneTotalRow + 1;

  // Optional 2B-3 Detailed Pedestrian Signal Groups Timing Table
  if (
    scenario.advancedOptions?.enableDetailedPedPhases &&
    scenario.pedestrianCrossings.length > 0
  ) {
    const sgTitleRow = lastRow + 1;
    const sgHeaderRow = sgTitleRow + 1;
    ws.mergeCells(sgTitleRow, 1, sgTitleRow, 11);
    ws.getCell(sgTitleRow, 1).value = 'PEDESTRIAN SIGNAL GROUPS (DETAILED TIMING)';
    styleHeaderCell(ws.getCell(sgTitleRow, 1), 'left');
    for (let c = 2; c <= 11; c++) ws.getCell(sgTitleRow, c).fill = HEADER_FILL;

    const sgHeaders = [
      'SG',
      'Crossing',
      'Stages',
      'Delay (s)',
      'Min SG (s)',
      'Actual SG (s)',
      'FG (s)',
      'AR (s)',
      'Min Window (s)',
      'Avail Window (s)',
      'Status',
    ];
    sgHeaders.forEach((h, idx) => {
      const cell = ws.getCell(sgHeaderRow, idx + 1);
      cell.value = h;
      cell.fill = SUBHEADER_FILL;
      cell.font = { name: 'Calibri', size: 9, bold: true };
      cell.border = THIN_BORDER;
    });

    scenario.pedestrianCrossings.forEach((ped, idx) => {
      const r = sgHeaderRow + 1 + idx;
      const resolved = resolvePedCrossingPhasing(ped, scenario.stages);
      const pr = res.pedestrianResults[idx];
      ws.getCell(r, 1).value = resolved.sgCode;
      ws.getCell(r, 2).value = ped.name;
      ws.getCell(r, 3).value = resolved.stageLabel;
      ws.getCell(r, 4).value = resolved.startDelaySec;
      ws.getCell(r, 5).value = resolved.minSgSec;
      ws.getCell(r, 6).value = {
        formula: `J${r}-D${r}-G${r}-H${r}`,
        result: pr?.actualSgSec ?? resolved.minSgSec,
      };
      ws.getCell(r, 7).value = resolved.fgSec;
      ws.getCell(r, 8).value = resolved.endDelaySec;
      ws.getCell(r, 9).value = {
        formula: `D${r}+E${r}+G${r}+H${r}`,
        result: resolved.minRequiredWindowSec,
      };
      ws.getCell(r, 10).value = pr?.availableWindowSec ?? resolved.minRequiredWindowSec;
      ws.getCell(r, 11).value = {
        formula: `IF(J${r}>=I${r},"OK","SHORT")`,
        result: (pr?.windowAdequate ?? true) ? 'OK' : 'SHORT',
      };
      for (let c = 1; c <= 11; c++) {
        ws.getCell(r, c).border = THIN_BORDER;
        ws.getCell(r, c).font = { name: 'Calibri', size: 9 };
      }
      lastRow = r + 1;
    });
  }

  // Optional Pedestrian Crossing Check Table (TPDM Vol. 4 Cl. 3.2.5)
  if (scenario.advancedOptions.enablePedestrianCheck && scenario.pedestrianCrossings.length > 0) {
    const pedTitleRow = lastRow + 1;
    const pedHeaderRow = pedTitleRow + 1;
    ws.mergeCells(pedTitleRow, 1, pedTitleRow, 12);
    ws.getCell(pedTitleRow, 1).value = 'PEDESTRIAN CROSSING CHECK (TPDM VOL. 4 CL. 3.2.5)';
    styleHeaderCell(ws.getCell(pedTitleRow, 1), 'left');
    for (let c = 2; c <= 12; c++) ws.getCell(pedTitleRow, c).fill = HEADER_FILL;

    const pedHeaders = [
      'Crossing',
      'Stage',
      'Width (m)',
      'Refuge (m)',
      'Speed (m/s)',
      'Req SG (s)',
      'Req FG (s)',
      'Provided SG+FG (s)',
      'Timing Status',
      'Lateral W (m)',
      'Cap (ped/h)',
      'Demand (ped/h)',
    ];
    pedHeaders.forEach((h, idx) => {
      const cell = ws.getCell(pedHeaderRow, idx + 1);
      cell.value = h;
      cell.fill = SUBHEADER_FILL;
      cell.font = { name: 'Calibri', size: 9, bold: true };
      cell.border = THIN_BORDER;
    });

    scenario.pedestrianCrossings.forEach((ped, idx) => {
      const r = pedHeaderRow + 1 + idx;
      const pr = res.pedestrianResults[idx];
      ws.getCell(r, 1).value = pr.sgCode ? `SG ${pr.sgCode} - ${ped.name}` : ped.name;
      ws.getCell(r, 2).value = pr.stageLabel ?? ped.stageId;
      ws.getCell(r, 3).value = ped.crossingWidthM;
      ws.getCell(r, 4).value = ped.hasRefuge ? ped.refugeWidthM : 0;
      ws.getCell(r, 5).value = ped.walkingSpeedMs;
      ws.getCell(r, 6).value = {
        formula: `MAX(5,ROUNDUP(IF(D${r}>0,C${r}+D${r},C${r}/2)/E${r},0))`,
        result: pr.reqSgSec,
      };
      ws.getCell(r, 7).value = {
        formula: `ROUNDUP(C${r}/E${r},0)`,
        result: pr.reqFgSec,
      };
      ws.getCell(r, 8).value = pr.providedTotalSec;
      ws.getCell(r, 9).value = {
        formula: `IF(H${r}>=F${r}+G${r},"OK","SHORT")`,
        result: pr.timingAdequate && (pr.windowAdequate ?? true) ? 'OK' : 'SHORT',
      };
      ws.getCell(r, 10).value = ped.lateralWidthM;
      ws.getCell(r, 11).value = {
        formula: `1900*(H${r}/$R$6)*J${r}`,
        result: pr.crossingCapacityPph,
      };
      ws.getCell(r, 12).value = ped.pedFlowPph ?? 0;
      ws.getCell(r, 11).numFmt = '#,##0';
      for (let c = 1; c <= 12; c++) {
        ws.getCell(r, c).border = THIN_BORDER;
        ws.getCell(r, c).font = { name: 'Calibri', size: 9 };
      }
      lastRow = r + 1;
    });
  }

  // Optional Share Effect Notes Table
  const shareLanes = scenario.laneGroups.filter((lg) => (lg.shareEffectPcu || 0) !== 0);
  if (shareLanes.length > 0) {
    const shTitleRow = lastRow + 1;
    const shHeaderRow = shTitleRow + 1;
    ws.mergeCells(shTitleRow, 1, shTitleRow, 10);
    ws.getCell(shTitleRow, 1).value = 'SHARE EFFECT NOTES';
    styleHeaderCell(ws.getCell(shTitleRow, 1), 'left');
    for (let c = 2; c <= 10; c++) ws.getCell(shTitleRow, c).fill = HEADER_FILL;

    ws.getCell(shHeaderRow, 1).value = 'Lane';
    ws.mergeCells(shHeaderRow, 2, shHeaderRow, 3);
    ws.getCell(shHeaderRow, 2).value = 'Share Effect (pcu/h)';
    ws.mergeCells(shHeaderRow, 4, shHeaderRow, 10);
    ws.getCell(shHeaderRow, 4).value = 'Explanation / Factors Considered';
    for (let c = 1; c <= 10; c++) {
      const cell = ws.getCell(shHeaderRow, c);
      cell.fill = SUBHEADER_FILL;
      cell.font = { name: 'Calibri', size: 9, bold: true };
      cell.border = THIN_BORDER;
    }

    shareLanes.forEach((lg, idx) => {
      const r = shHeaderRow + 1 + idx;
      ws.getCell(r, 1).value = lg.label;
      ws.mergeCells(r, 2, r, 3);
      ws.getCell(r, 2).value = lg.shareEffectPcu;
      ws.getCell(r, 2).numFmt = '+#,##0;-#,##0;0';
      ws.mergeCells(r, 4, r, 10);
      ws.getCell(r, 4).value = (lg.shareEffectNote ?? '').trim() || '(No explanation provided)';
      for (let c = 1; c <= 10; c++) {
        ws.getCell(r, c).border = THIN_BORDER;
        ws.getCell(r, c).font = { name: 'Calibri', size: 9 };
      }
      lastRow = r + 1;
    });
  }

  // Notes footer
  ws.getCell(lastRow + 1, 1).value =
    'NOTES: O - Opposing Traffic (-230 pcu/h/lane); N - Nearside / Single Lane (-140 pcu/h; NN: -280); Queue = ROUNDUP(N,0) * 6m / Lanes; Delay uses Webster (X<0.90) & TPDM-corrected Akcelik (X>=0.90).';
  ws.getCell(lastRow + 1, 1).font = { name: 'Calibri', size: 8, italic: true, color: { argb: 'FF475569' } };
  ws.pageSetup.printArea = `A1:Z${lastRow + 1}`;
}

export async function buildExcelWorkbookBuffer(project: RcProject): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = project.meta.preparedBy || 'HK Reserve Capacity Calculator';
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.calcProperties.fullCalcOnLoad = true;

  const usedNames = new Set<string>();
  for (const scenario of project.scenarios) {
    const sheetName = sanitizeSheetName(scenario.name, usedNames);
    const ws = workbook.addWorksheet(sheetName);
    populateScenarioSheet(ws, project, scenario);
  }

  const out = await workbook.xlsx.writeBuffer();
  return out instanceof ArrayBuffer ? out : new Uint8Array(out).buffer;
}

export async function downloadProjectExcel(project: RcProject): Promise<void> {
  const buffer = await buildExcelWorkbookBuffer(project);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (project.meta.jcnNo || 'RC') + '_' + (project.meta.jcnName || 'Junction');
  a.href = url;
  a.download = `${safeName.replace(/[^A-Za-z0-9_-]+/g, '_')}_RC.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
