import {
  getStageDisplayIntergreen,
  groupConsecutiveStageRuns,
  HK_AMBER_SEC,
  HK_RED_AMBER_SEC,
  resolveAllMovementsPhasing,
  resolveControllingPedStageDuration,
  resolvePedCrossingPhasing,
  resolveStageTimingParts,
} from '../../engine/stageTiming';
import type { MovementSignalType, ScenarioData, ScenarioResult } from '../../types/rc';

export const DS2_W = 720;
export const DS2_MARGIN_X = 12;
export const DS2_RIGHT_MARGIN = 30;
export const DS2_MARGIN_TOP = 10;
export const DS2_LABEL_COL_W = 74;
export const DS2_PLOT_X = DS2_MARGIN_X + DS2_LABEL_COL_W; // 86
export const DS2_PLOT_W = DS2_W - DS2_PLOT_X - DS2_MARGIN_X; // 622
export const DS2_SVG_W = DS2_PLOT_X + DS2_PLOT_W + DS2_RIGHT_MARGIN; // 738

export const DS2_HEADER_H = 109; // 22 + 19 + 19 + 19 + 30
export const DS2_ROWS_Y = DS2_MARGIN_TOP + DS2_HEADER_H + 8; // 127
export const DS2_BAR_H = 22;
export const DS2_ROW_GAP = 8;
export const DS2_ROW_PITCH = DS2_BAR_H + DS2_ROW_GAP; // 30
export const DS2_LEGEND_H = 78;

export interface StageWindow {
  stageId: string;
  label: string;
  type: 'vehicle' | 'pedestrian';
  startSec: number;
  endSec: number;
  durationSec: number;
  xStart: number;
  xEnd: number;
  widthPx: number;
  actualGreenSec: number;
  effectiveGreenSec: number;
  intergreenSec: number;
  intergreenTotalSec: number;
  startDelaySec: number;
  redAmberSec: number;
  amberSec: number;
  endDelaySec: number;
  sgSec: number;
  fgSec: number;
}

export interface Ds2Box {
  x1: number;
  x2: number;
  sec: number;
  label: string;
  outsideTick: boolean;
}

export interface ChevronWaveGeometry {
  path: string;
  fgLabelX: number;
  fgLabelY: number;
  secLabelX: number;
  secLabelY: number;
  secText: string;
  showSecSeparately: boolean;
}

export interface Ds2VehicleRunTrack {
  runIdx: number;
  stageIds: string[];
  startSec: number;
  endSec: number;
  xStart: number;
  xEnd: number;
  actualGreenSec: number;
  continuesLeft?: boolean;
  continuesRight?: boolean;
  startDelayBox?: Ds2Box;
  raBox?: Ds2Box;
  greenBox?: Ds2Box;
  amberBox?: Ds2Box;
  endDelayBox?: Ds2Box;
}

export interface Ds2PedRunTrack {
  runIdx: number;
  stageIds: string[];
  startSec: number;
  endSec: number;
  xStart: number;
  xEnd: number;
  continuesLeft?: boolean;
  continuesRight?: boolean;
  startDelayBox?: Ds2Box;
  sgBox?: Ds2Box;
  fgBox?: Ds2Box;
  endDelayBox?: Ds2Box;
}

export interface Ds2CriticalTransition {
  x: number;
  yFrom: number;
  yTo: number;
  isFloorLocked?: boolean;
}

export interface Ds2SignalRow {
  id: string;
  sgCode: string;
  phaseName: string;
  laneTags: string;
  laneIds?: string[];
  pedCrossingId?: string;
  stageId: string;
  stageIds: string[];
  movementIds?: string[];
  kind: 'vehicle' | 'pedestrian';
  signalType?: MovementSignalType;
  filterStageIds?: string[];
  filterHandoffLabel?: string;
  rcIntergreenSec?: number;
  isAllCycle?: boolean;
  wrapsAround?: boolean;
  runStageLabel?: string;
  isCritical?: boolean;
  criticalIsFloorLocked?: boolean;
  criticalDetail?: string;
  criticalStageIds?: string[];
  stageStartSec: number;
  stageEndSec: number;
  actualGreenSec: number;
  effectiveGreenSec: number;
  startDelaySec: number;
  redAmberSec: number;
  amberSec: number;
  trailingDelaySec: number;
  offsetSec: number;
  sgSec: number;
  fgSec: number;
  vehicleRuns?: Ds2VehicleRunTrack[];
  pedRuns?: Ds2PedRunTrack[];
  // Primary track boxes (kept for single-stage & backwards-compatible callers)
  startDelayBox?: Ds2Box;
  raBox?: Ds2Box;
  greenBox?: Ds2Box;
  amberBox?: Ds2Box;
  endDelayBox?: Ds2Box;
  sgBox?: Ds2Box;
  fgBox?: Ds2Box;
}

export interface CycleTimingModel {
  totalSec: number;
  svgWidth: number;
  svgHeight: number;
  keyY: number;
  keyLines: string[];
  criticalTransitions: Ds2CriticalTransition[];
  criticalSummaryLines: string[];
  hasCriticalFloorLock: boolean;
  legendY: number;
  stageWindows: StageWindow[];
  rows: Ds2SignalRow[];
}

function fmtSec(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

function timeToX(sec: number, totalSec: number): number {
  const clamped = Math.max(0, Math.min(totalSec, sec));
  return DS2_PLOT_X + (clamped / totalSec) * DS2_PLOT_W;
}

interface CompartmentSpec {
  key: string;
  sec: number;
}

function allocateCompartmentBoxes(
  xStart: number,
  widthPx: number,
  specs: CompartmentSpec[],
): Map<string, { x1: number; x2: number }> {
  const result = new Map<string, { x1: number; x2: number }>();
  const active = specs.filter((s) => s.sec > 0.01);
  if (active.length === 0 || widthPx <= 0.1) return result;

  const totalSec = active.reduce((acc, s) => acc + s.sec, 0);
  let cursorX = xStart;
  for (let i = 0; i < active.length; i++) {
    const w =
      i === active.length - 1
        ? xStart + widthPx - cursorX
        : (active[i].sec / totalSec) * widthPx;
    result.set(active[i].key, { x1: cursorX, x2: cursorX + Math.max(0, w) });
    cursorX += Math.max(0, w);
  }
  return result;
}

function needsOutsideDelayTick(boxW: number, label: string): boolean {
  const minInsidePx = label.length <= 2 ? 9.2 : 13.5;
  return boxW < minInsidePx;
}

export function buildDs2ChevronGeometry(
  x1: number,
  x2: number,
  yTop: number,
  yBot: number,
  fgSec: number,
): ChevronWaveGeometry {
  const w = Math.max(1, x2 - x1);
  // Target ~45 deg diagonal strokes (horizontal leg ~= barH), minimum 3 half-steps so FG & sec stay inside separate bays
  const barH = yBot - yTop;
  const targetLeg = Math.min(barH, Math.max(12, w / 3.4));
  const halfSteps = Math.max(3, Math.round(w / targetLeg));
  const dx = w / halfSteps;

  const pts: string[] = [`M ${x1.toFixed(1)} ${yBot.toFixed(1)}`];
  for (let i = 1; i <= halfSteps; i++) {
    const xi = x1 + i * dx;
    const yi = i % 2 === 1 ? yTop : yBot;
    pts.push(`L ${xi.toFixed(1)} ${yi.toFixed(1)}`);
  }

  const secStr = fmtSec(fgSec);
  // Upright triangle peak 1 is centered at x1 + dx; inverted valley 1 is centered at x1 + 2*dx
  const bay1X = Math.min(x2 - 8, x1 + dx);
  const bay2X = Math.min(x2 - 8, x1 + 2 * dx);
  const showSecSeparately = halfSteps >= 3 && dx >= 12.5 && bay2X - bay1X >= 11;

  return {
    path: pts.join(' '),
    fgLabelX: showSecSeparately ? bay1X : x1 + w / 2,
    fgLabelY: showSecSeparately ? yBot - 6 : (yTop + yBot) / 2 + 3.2,
    secLabelX: bay2X,
    secLabelY: yTop + 10.5,
    secText: secStr,
    showSecSeparately,
  };
}

function wrapKeyEntries(entries: string[], maxChars = 98): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const item of entries) {
    const sep = cur ? '   ·   ' : '';
    if (cur && cur.length + sep.length + item.length > maxChars) {
      lines.push(cur);
      cur = item;
    } else {
      cur = `${cur}${sep}${item}`;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function buildCycleTimingModel(
  scenario: ScenarioData,
  result: ScenarioResult,
): CycleTimingModel {
  const totalSec = Math.max(1, result.allocatedCycleSumSec, result.cycleTimeSec);

  // 1. Chronological stage windows across [0 .. totalSec]
  let cursor = 0;
  const stageWindows: StageWindow[] = scenario.stages.map((st, idx) => {
    const sr = result.stageResults[idx];
    const parts = resolveStageTimingParts(st);
    const startSec = cursor;

    const actualGreenSec = st.type === 'vehicle' ? Math.max(0, sr?.actualGreenSec ?? 0) : 0;
    const effectiveGreenSec = st.type === 'vehicle' ? Math.max(0, sr?.effectiveGreenSec ?? 0) : 0;
    const pedCtrl =
      st.type === 'pedestrian' ? resolveControllingPedStageDuration(st, scenario) : null;
    const sgSec = pedCtrl ? pedCtrl.minSgSec : 0;
    const fgSec = pedCtrl ? pedCtrl.fgSec : 0;

    const vehIntergreenSec =
      st.type === 'vehicle'
        ? (sr?.controllingIntergreenSec ?? getStageDisplayIntergreen(st, scenario).intergreenSec)
        : pedCtrl!.intergreenSec;

    const durationSec =
      st.type === 'vehicle'
        ? (sr?.stageWindowSec ?? actualGreenSec + vehIntergreenSec)
        : pedCtrl!.durationSec;

    const endSec = startSec + durationSec;
    cursor = endSec;

    const xStart = timeToX(startSec, totalSec);
    const xEnd = timeToX(endSec, totalSec);

    return {
      stageId: st.id,
      label: st.label,
      type: st.type,
      startSec,
      endSec,
      durationSec,
      xStart,
      xEnd,
      widthPx: xEnd - xStart,
      actualGreenSec,
      effectiveGreenSec,
      intergreenSec: vehIntergreenSec,
      intergreenTotalSec: sr?.intergreenTotalSec ?? (vehIntergreenSec + sgSec + fgSec),
      startDelaySec: pedCtrl ? pedCtrl.startDelaySec : parts.startDelaySec,
      redAmberSec: parts.redAmberSec,
      amberSec: parts.amberSec,
      endDelaySec: pedCtrl ? pedCtrl.endDelaySec : parts.endDelaySec,
      sgSec,
      fgSec,
    };
  });

  interface PendingRow {
    firstStageIdx: number;
    kindOrder: number;
    armOrder: number;
    row: Ds2SignalRow;
  }
  const pending: PendingRow[] = [];

  // 2A. Movement-driven vehicular tracks per arm (Option 1A: merge when identical, split when differing)
  const resolvedMovements = resolveAllMovementsPhasing(scenario);
  const coveredVehicleStageIds = new Set<string>();

  scenario.arms.forEach((arm, armIdx) => {
    const armMvs = resolvedMovements.filter((m) => m.armId === arm.id);
    if (armMvs.length === 0) return;

    interface MvCluster {
      sgCode?: string;
      signalType: MovementSignalType;
      stageIds: string[];
      filterStageIds: string[];
      lsSec: number;
      ecoSec: number;
      rcIntergreenSec: number;
      movementIds: string[];
      laneLabels: Set<string>;
      laneIds: Set<string>;
      legacyOffsetSec: number;
    }

    const clustersMap = new Map<string, MvCluster>();
    const clusterOrder: string[] = [];

    for (const mv of armMvs) {
      const matchingLanes = scenario.laneGroups.filter(
        (lg) => lg.armId === arm.id && lg.allowedTurns.includes(mv.turn),
      );
      let effLs = mv.lsSec;
      let effEco = mv.ecoSec;
      let legacyOffsetSec = 0;

      if (!mv.hasExplicitTiming && matchingLanes.length > 0) {
        const negOffsets = matchingLanes
          .filter((l) => (l.greenOffsetSec || 0) < 0)
          .map((l) => Math.abs(l.greenOffsetSec));
        if (negOffsets.length > 0) {
          const maxLag = Math.max(...negOffsets);
          effEco += maxLag;
          legacyOffsetSec = -maxLag;
        }
      }

      const key = `${mv.sgCode ?? ''}::${mv.signalType}::${mv.stageIds.join('+')}::${mv.filterStageIds.join('+')}::${effLs}::${effEco}`;
      let cl = clustersMap.get(key);
      if (!cl) {
        cl = {
          sgCode: mv.sgCode,
          signalType: mv.signalType,
          stageIds: mv.stageIds,
          filterStageIds: mv.filterStageIds,
          lsSec: effLs,
          ecoSec: effEco,
          rcIntergreenSec: mv.intergreenSec,
          movementIds: [],
          laneLabels: new Set<string>(),
          laneIds: new Set<string>(),
          legacyOffsetSec,
        };
        clustersMap.set(key, cl);
        clusterOrder.push(key);
      }
      cl.movementIds.push(mv.movementId);
      for (const lg of matchingLanes) {
        cl.laneLabels.add(lg.label);
        cl.laneIds.add(lg.id);
      }
    }

    const isSplitArm = clusterOrder.length > 1;
    clusterOrder.forEach((key, clIdx) => {
      const cl = clustersMap.get(key)!;
      const runs = groupConsecutiveStageRuns(cl.stageIds, scenario.stages);
      if (runs.length === 0) return;

      for (const sid of cl.stageIds) coveredVehicleStageIds.add(sid);

      const mvJoined = cl.movementIds.join(',');
      const sgCode = cl.sgCode
        ? cl.sgCode
        : isSplitArm
          ? mvJoined.length <= 7
            ? mvJoined
            : `${arm.shortCode}.${clIdx + 1}`
          : arm.shortCode || cl.movementIds[0] || String(armIdx + 1);
      const phaseName = isSplitArm
        ? `${arm.name} (${cl.movementIds.join(', ')})`
        : arm.name;
      const laneTags = Array.from(cl.laneLabels).join(', ') || cl.movementIds.join(', ');

      const plotRight = DS2_PLOT_X + DS2_PLOT_W;
      let trackSeq = 0;

      if (cl.signalType === 'filter-early') {
        const arrowStageIds =
          cl.filterStageIds.length > 0 ? cl.filterStageIds : cl.stageIds;
        const arrowRuns = groupConsecutiveStageRuns(arrowStageIds, scenario.stages);
        if (arrowRuns.length === 0) return;

        const vehicleRuns: Ds2VehicleRunTrack[] = arrowRuns.flatMap((run) => {
          if (run.isAllCycle) {
            return [
              {
                runIdx: trackSeq++,
                stageIds: cl.stageIds,
                startSec: 0,
                endSec: totalSec,
                xStart: DS2_PLOT_X,
                xEnd: plotRight,
                actualGreenSec: totalSec,
                continuesLeft: true,
                continuesRight: true,
                greenBox: {
                  x1: DS2_PLOT_X,
                  x2: plotRight,
                  sec: totalSec,
                  label: `${fmtSec(totalSec)}s`,
                  outsideTick: false,
                },
              },
            ];
          }

          const nextIdx = stageWindows.length > 0 ? (run.endIdx + 1) % stageWindows.length : 0;
          const nextStageWin = stageWindows[nextIdx];
          const nextStageId = nextStageWin?.stageId;
          let nextHostLsSec = 0;
          if (nextStageId) {
            const stdStartingNext = armMvs.find(
              (m) =>
                m.signalType === 'standard' &&
                groupConsecutiveStageRuns(m.stageIds, scenario.stages).some(
                  (r) => r.startIdx === nextIdx,
                ),
            );
            const stdContainingNext =
              stdStartingNext ??
              armMvs.find(
                (m) => m.signalType === 'standard' && m.stageIds.includes(nextStageId),
              );
            nextHostLsSec = stdContainingNext?.lsSec ?? 0;
          }
          const overrunSec =
            stageWindows.length > 1 && nextStageWin
              ? Math.min(nextStageWin.durationSec, nextHostLsSec + HK_RED_AMBER_SEC)
              : 0;

          if (run.wrapsAround) {
            const swHeadEnd = stageWindows[run.endIdx];
            const swTailStart = stageWindows[run.startIdx];
            const headEndSec = Math.min(totalSec, swHeadEnd.endSec + overrunSec);
            const headXStart = DS2_PLOT_X;
            const headXEnd = timeToX(headEndSec, totalSec);
            const headGreenSec = Math.round(headEndSec * 10) / 10;

            const leftTrack: Ds2VehicleRunTrack = {
              runIdx: trackSeq++,
              stageIds: cl.stageIds,
              startSec: 0,
              endSec: headEndSec,
              xStart: headXStart,
              xEnd: headXEnd,
              actualGreenSec: headGreenSec,
              continuesLeft: true,
              greenBox: {
                x1: headXStart,
                x2: headXEnd,
                sec: headGreenSec,
                label: `${fmtSec(headGreenSec)}s`,
                outsideTick: false,
              },
            };

            const tailXStart = swTailStart.xStart;
            const tailXEnd = plotRight;
            const tailWidthPx = Math.max(0, tailXEnd - tailXStart);
            const tailDurSec = Math.max(0, totalSec - swTailStart.startSec);
            const tailGreenSec = Math.max(0, Math.round((tailDurSec - cl.lsSec) * 10) / 10);
            const tailBoxes = allocateCompartmentBoxes(tailXStart, tailWidthPx, [
              { key: 'startD', sec: cl.lsSec },
              { key: 'green', sec: tailGreenSec },
            ]);
            const tStartDR = tailBoxes.get('startD');
            const tGrR = tailBoxes.get('green');
            const tailStartLabel = `D${fmtSec(cl.lsSec)}`;

            const rightTrack: Ds2VehicleRunTrack = {
              runIdx: trackSeq++,
              stageIds: cl.stageIds,
              startSec: swTailStart.startSec,
              endSec: totalSec,
              xStart: tailXStart,
              xEnd: tailXEnd,
              actualGreenSec: tailGreenSec,
              continuesRight: true,
              startDelayBox: tStartDR
                ? {
                    ...tStartDR,
                    sec: cl.lsSec,
                    label: tailStartLabel,
                    outsideTick: needsOutsideDelayTick(tStartDR.x2 - tStartDR.x1, tailStartLabel),
                  }
                : undefined,
              greenBox: tGrR
                ? {
                    ...tGrR,
                    sec: tailGreenSec,
                    label: `${fmtSec(tailGreenSec)}s`,
                    outsideTick: false,
                  }
                : undefined,
            };

            return [leftTrack, rightTrack];
          }

          const swStart = stageWindows[run.startIdx];
          const swEnd = stageWindows[run.endIdx];
          const rawEndSec = swEnd.endSec + overrunSec;

          if (rawEndSec > totalSec + 1e-6) {
            const wrapOverrunSec = Math.min(totalSec, rawEndSec - totalSec);
            const wrapGreenSec = Math.round(wrapOverrunSec * 10) / 10;
            const leftXEnd = timeToX(wrapOverrunSec, totalSec);

            const leftTrack: Ds2VehicleRunTrack = {
              runIdx: trackSeq++,
              stageIds: cl.stageIds,
              startSec: 0,
              endSec: wrapOverrunSec,
              xStart: DS2_PLOT_X,
              xEnd: leftXEnd,
              actualGreenSec: wrapGreenSec,
              continuesLeft: true,
              greenBox: {
                x1: DS2_PLOT_X,
                x2: leftXEnd,
                sec: wrapGreenSec,
                label: `${fmtSec(wrapGreenSec)}s`,
                outsideTick: false,
              },
            };

            const tailXStart = swStart.xStart;
            const tailWidthPx = Math.max(0, plotRight - tailXStart);
            const tailDurSec = Math.max(0, totalSec - swStart.startSec);
            const tailGreenSec = Math.max(0, Math.round((tailDurSec - cl.lsSec) * 10) / 10);
            const tailBoxes = allocateCompartmentBoxes(tailXStart, tailWidthPx, [
              { key: 'startD', sec: cl.lsSec },
              { key: 'green', sec: tailGreenSec },
            ]);
            const tStartDR = tailBoxes.get('startD');
            const tGrR = tailBoxes.get('green');
            const tailStartLabel = `D${fmtSec(cl.lsSec)}`;

            const rightTrack: Ds2VehicleRunTrack = {
              runIdx: trackSeq++,
              stageIds: cl.stageIds,
              startSec: swStart.startSec,
              endSec: totalSec,
              xStart: tailXStart,
              xEnd: plotRight,
              actualGreenSec: tailGreenSec,
              continuesRight: true,
              startDelayBox: tStartDR
                ? {
                    ...tStartDR,
                    sec: cl.lsSec,
                    label: tailStartLabel,
                    outsideTick: needsOutsideDelayTick(tStartDR.x2 - tStartDR.x1, tailStartLabel),
                  }
                : undefined,
              greenBox: tGrR
                ? {
                    ...tGrR,
                    sec: tailGreenSec,
                    label: `${fmtSec(tailGreenSec)}s`,
                    outsideTick: false,
                  }
                : undefined,
            };

            return [leftTrack, rightTrack];
          }

          const endSec = Math.min(totalSec, rawEndSec);
          const runXStart = swStart.xStart;
          const runXEnd = timeToX(endSec, totalSec);
          const runWidthPx = Math.max(0, runXEnd - runXStart);
          const spanSec = Math.max(0, endSec - swStart.startSec);
          const greenSec = Math.max(0, Math.round((spanSec - cl.lsSec) * 10) / 10);
          const boxes = allocateCompartmentBoxes(runXStart, runWidthPx, [
            { key: 'startD', sec: cl.lsSec },
            { key: 'green', sec: greenSec },
          ]);
          const startDR = boxes.get('startD');
          const grR = boxes.get('green');
          const startLabel = `D${fmtSec(cl.lsSec)}`;

          return [
            {
              runIdx: trackSeq++,
              stageIds: cl.stageIds,
              startSec: swStart.startSec,
              endSec,
              xStart: runXStart,
              xEnd: runXEnd,
              actualGreenSec: greenSec,
              startDelayBox: startDR
                ? {
                    ...startDR,
                    sec: cl.lsSec,
                    label: startLabel,
                    outsideTick: needsOutsideDelayTick(startDR.x2 - startDR.x1, startLabel),
                  }
                : undefined,
              greenBox: grR
                ? {
                    ...grR,
                    sec: greenSec,
                    label: `${fmtSec(greenSec)}s`,
                    outsideTick: false,
                  }
                : undefined,
            },
          ];
        });

        const totalArrowGreen =
          Math.round(vehicleRuns.reduce((acc, tr) => acc + tr.actualGreenSec, 0) * 10) / 10;
        const handoffStages = cl.stageIds.filter((sid) => !arrowStageIds.includes(sid));
        const filterHandoffLabel =
          handoffStages.length > 0
            ? `Filter ${arrowStageIds.join('+')}→${handoffStages.join('+')}`
            : `Filter ${arrowStageIds.join('+')}`;

        const primaryRun = vehicleRuns[0];
        const startBoxTrack = vehicleRuns.find((tr) => tr.startDelayBox) ?? primaryRun;

        pending.push({
          firstStageIdx: Math.min(...arrowRuns[0].stageIndices),
          kindOrder: 0,
          armOrder: armIdx * 100 + clIdx,
          row: {
            id: `veh-${arm.id}-${cl.stageIds.join('+')}-${clIdx}-${cl.movementIds.join('-')}`,
            sgCode,
            phaseName,
            laneTags,
            laneIds: Array.from(cl.laneIds),
            stageId: cl.stageIds[0] ?? '',
            stageIds: cl.stageIds,
            movementIds: cl.movementIds,
            kind: 'vehicle',
            signalType: 'filter-early',
            filterStageIds: arrowStageIds,
            filterHandoffLabel,
            rcIntergreenSec: cl.rcIntergreenSec,
            isAllCycle: false,
            wrapsAround: arrowRuns[0].wrapsAround,
            runStageLabel: arrowRuns[0].wrapsAround ? cl.stageIds.join('→') : cl.stageIds.join('+'),
            stageStartSec: primaryRun.startSec,
            stageEndSec: vehicleRuns[vehicleRuns.length - 1].endSec,
            actualGreenSec: totalArrowGreen,
            effectiveGreenSec: totalArrowGreen,
            startDelaySec: cl.lsSec,
            redAmberSec: 0,
            amberSec: 0,
            trailingDelaySec: 0,
            offsetSec: cl.legacyOffsetSec,
            sgSec: 0,
            fgSec: 0,
            vehicleRuns,
            startDelayBox: startBoxTrack?.startDelayBox,
            greenBox: primaryRun?.greenBox,
          },
        });
        return;
      }

      if (cl.signalType === 'indicative-eco') {
        const vehicleRuns: Ds2VehicleRunTrack[] = runs.flatMap((run) => {
          if (run.isAllCycle) {
            return [
              {
                runIdx: trackSeq++,
                stageIds: run.stageIds,
                startSec: 0,
                endSec: totalSec,
                xStart: DS2_PLOT_X,
                xEnd: plotRight,
                actualGreenSec: totalSec,
                continuesLeft: true,
                continuesRight: true,
                greenBox: {
                  x1: DS2_PLOT_X,
                  x2: plotRight,
                  sec: totalSec,
                  label: `${fmtSec(totalSec)}s`,
                  outsideTick: false,
                },
              },
            ];
          }

          const matchingStdEcos = armMvs
            .filter((m) => m.signalType === 'standard')
            .filter((m) =>
              groupConsecutiveStageRuns(m.stageIds, scenario.stages).some(
                (r) => r.endIdx === run.endIdx,
              ),
            )
            .map((m) => m.ecoSec);
          const hostEcoSec = Math.max(
            cl.ecoSec,
            ...(matchingStdEcos.length > 0 ? matchingStdEcos : [0]),
          );
          const cutEarlySec = HK_AMBER_SEC + hostEcoSec;

          if (run.wrapsAround) {
            const swHeadEnd = stageWindows[run.endIdx];
            const swTailStart = stageWindows[run.startIdx];
            const headEndSec = Math.max(0, swHeadEnd.endSec - cutEarlySec);
            const headXEnd = timeToX(headEndSec, totalSec);
            const headGreenSec = Math.round(headEndSec * 10) / 10;

            const tracks: Ds2VehicleRunTrack[] = [];
            if (headEndSec > 0.05) {
              tracks.push({
                runIdx: trackSeq++,
                stageIds: run.stageIds,
                startSec: 0,
                endSec: headEndSec,
                xStart: DS2_PLOT_X,
                xEnd: headXEnd,
                actualGreenSec: headGreenSec,
                continuesLeft: true,
                greenBox: {
                  x1: DS2_PLOT_X,
                  x2: headXEnd,
                  sec: headGreenSec,
                  label: `${fmtSec(headGreenSec)}s`,
                  outsideTick: false,
                },
              });
            }

            const tailXStart = swTailStart.xStart;
            const tailWidthPx = Math.max(0, plotRight - tailXStart);
            const tailDurSec = Math.max(0, totalSec - swTailStart.startSec);
            const tailGreenSec = Math.max(0, Math.round((tailDurSec - cl.lsSec) * 10) / 10);
            const tailBoxes = allocateCompartmentBoxes(tailXStart, tailWidthPx, [
              { key: 'startD', sec: cl.lsSec },
              { key: 'green', sec: tailGreenSec },
            ]);
            const tStartDR = tailBoxes.get('startD');
            const tGrR = tailBoxes.get('green');
            const tailStartLabel = `D${fmtSec(cl.lsSec)}`;

            tracks.push({
              runIdx: trackSeq++,
              stageIds: run.stageIds,
              startSec: swTailStart.startSec,
              endSec: totalSec,
              xStart: tailXStart,
              xEnd: plotRight,
              actualGreenSec: tailGreenSec,
              continuesRight: true,
              startDelayBox: tStartDR
                ? {
                    ...tStartDR,
                    sec: cl.lsSec,
                    label: tailStartLabel,
                    outsideTick: needsOutsideDelayTick(tStartDR.x2 - tStartDR.x1, tailStartLabel),
                  }
                : undefined,
              greenBox: tGrR
                ? {
                    ...tGrR,
                    sec: tailGreenSec,
                    label: `${fmtSec(tailGreenSec)}s`,
                    outsideTick: false,
                  }
                : undefined,
            });
            return tracks;
          }

          const swStart = stageWindows[run.startIdx];
          const swEnd = stageWindows[run.endIdx];
          const endSec = Math.max(swStart.startSec + cl.lsSec, swEnd.endSec - cutEarlySec);
          const runXStart = swStart.xStart;
          const runXEnd = timeToX(endSec, totalSec);
          const runWidthPx = Math.max(0, runXEnd - runXStart);
          const greenSec = Math.max(0, Math.round((endSec - swStart.startSec - cl.lsSec) * 10) / 10);
          const boxes = allocateCompartmentBoxes(runXStart, runWidthPx, [
            { key: 'startD', sec: cl.lsSec },
            { key: 'green', sec: greenSec },
          ]);
          const startDR = boxes.get('startD');
          const grR = boxes.get('green');
          const startLabel = `D${fmtSec(cl.lsSec)}`;

          return [
            {
              runIdx: trackSeq++,
              stageIds: run.stageIds,
              startSec: swStart.startSec,
              endSec,
              xStart: runXStart,
              xEnd: runXEnd,
              actualGreenSec: greenSec,
              startDelayBox: startDR
                ? {
                    ...startDR,
                    sec: cl.lsSec,
                    label: startLabel,
                    outsideTick: needsOutsideDelayTick(startDR.x2 - startDR.x1, startLabel),
                  }
                : undefined,
              greenBox: grR
                ? {
                    ...grR,
                    sec: greenSec,
                    label: `${fmtSec(greenSec)}s`,
                    outsideTick: false,
                  }
                : undefined,
            },
          ];
        });

        const totalIndicGreen =
          Math.round(vehicleRuns.reduce((acc, tr) => acc + tr.actualGreenSec, 0) * 10) / 10;
        const primaryRun = vehicleRuns[0];
        const startBoxTrack = vehicleRuns.find((tr) => tr.startDelayBox) ?? primaryRun;

        pending.push({
          firstStageIdx: Math.min(...runs[0].stageIndices),
          kindOrder: 0,
          armOrder: armIdx * 100 + clIdx,
          row: {
            id: `veh-${arm.id}-${cl.stageIds.join('+')}-${clIdx}-${cl.movementIds.join('-')}`,
            sgCode,
            phaseName,
            laneTags,
            laneIds: Array.from(cl.laneIds),
            stageId: cl.stageIds[0] ?? '',
            stageIds: cl.stageIds,
            movementIds: cl.movementIds,
            kind: 'vehicle',
            signalType: 'indicative-eco',
            filterHandoffLabel: `Indicative ${cl.stageIds.join('+')}`,
            rcIntergreenSec: cl.rcIntergreenSec,
            isAllCycle: runs.length === 1 && runs[0].isAllCycle,
            wrapsAround: runs.length === 1 && runs[0].wrapsAround,
            runStageLabel: runs[0].wrapsAround ? cl.stageIds.join('→') : cl.stageIds.join('+'),
            stageStartSec: primaryRun.startSec,
            stageEndSec: vehicleRuns[vehicleRuns.length - 1].endSec,
            actualGreenSec: totalIndicGreen,
            effectiveGreenSec: totalIndicGreen,
            startDelaySec: cl.lsSec,
            redAmberSec: 0,
            amberSec: 0,
            trailingDelaySec: 0,
            offsetSec: cl.legacyOffsetSec,
            sgSec: 0,
            fgSec: 0,
            vehicleRuns,
            startDelayBox: startBoxTrack?.startDelayBox,
            greenBox: primaryRun?.greenBox,
          },
        });
        return;
      }

      const vehicleRuns: Ds2VehicleRunTrack[] = runs.flatMap((run) => {
        if (run.isAllCycle) {
          return [
            {
              runIdx: trackSeq++,
              stageIds: run.stageIds,
              startSec: 0,
              endSec: totalSec,
              xStart: DS2_PLOT_X,
              xEnd: plotRight,
              actualGreenSec: totalSec,
              continuesLeft: true,
              continuesRight: true,
              greenBox: {
                x1: DS2_PLOT_X,
                x2: plotRight,
                sec: totalSec,
                label: `${fmtSec(totalSec)}s`,
                outsideTick: false,
              },
            },
          ];
        }

        if (run.wrapsAround) {
          const swHeadEnd = stageWindows[run.endIdx];
          const swTailStart = stageWindows[run.startIdx];

          // Left segment (head, 0 .. swHeadEnd.endSec): Green continuing from t=0 + Amber + trailing D (no D/RA at start)
          const headXStart = DS2_PLOT_X;
          const headXEnd = swHeadEnd.xEnd;
          const headWidthPx = Math.max(0, headXEnd - headXStart);
          const headDurSec = Math.max(0, swHeadEnd.endSec);
          const headGreenSec = Math.max(
            0,
            Math.round((headDurSec - HK_AMBER_SEC - cl.ecoSec) * 10) / 10,
          );
          const headSpecs: CompartmentSpec[] = [
            { key: 'green', sec: headGreenSec },
            { key: 'amber', sec: HK_AMBER_SEC },
            { key: 'endD', sec: cl.ecoSec },
          ];
          const headBoxes = allocateCompartmentBoxes(headXStart, headWidthPx, headSpecs);
          const hGrR = headBoxes.get('green');
          const hAmR = headBoxes.get('amber');
          const hEndDR = headBoxes.get('endD');
          const headEndLabel = `D${fmtSec(cl.ecoSec)}`;

          const leftTrack: Ds2VehicleRunTrack = {
            runIdx: trackSeq++,
            stageIds: run.stageIds,
            startSec: 0,
            endSec: swHeadEnd.endSec,
            xStart: headXStart,
            xEnd: headXEnd,
            actualGreenSec: headGreenSec,
            continuesLeft: true,
            greenBox: hGrR
              ? {
                  ...hGrR,
                  sec: headGreenSec,
                  label: `${fmtSec(headGreenSec)}s`,
                  outsideTick: false,
                }
              : undefined,
            amberBox: hAmR
              ? {
                  ...hAmR,
                  sec: HK_AMBER_SEC,
                  label: `${HK_AMBER_SEC}s`,
                  outsideTick: false,
                }
              : undefined,
            endDelayBox: hEndDR
              ? {
                  ...hEndDR,
                  sec: cl.ecoSec,
                  label: headEndLabel,
                  outsideTick: needsOutsideDelayTick(hEndDR.x2 - hEndDR.x1, headEndLabel),
                }
              : undefined,
          };

          // Right segment (tail, swTailStart.startSec .. totalSec): LS D + R/A + Green continuing to t=C (no Amber/ECO at end)
          const tailXStart = swTailStart.xStart;
          const tailXEnd = plotRight;
          const tailWidthPx = Math.max(0, tailXEnd - tailXStart);
          const tailDurSec = Math.max(0, totalSec - swTailStart.startSec);
          const tailGreenSec = Math.max(
            0,
            Math.round((tailDurSec - cl.lsSec - HK_RED_AMBER_SEC) * 10) / 10,
          );
          const tailSpecs: CompartmentSpec[] = [
            { key: 'startD', sec: cl.lsSec },
            { key: 'ra', sec: HK_RED_AMBER_SEC },
            { key: 'green', sec: tailGreenSec },
          ];
          const tailBoxes = allocateCompartmentBoxes(tailXStart, tailWidthPx, tailSpecs);
          const tStartDR = tailBoxes.get('startD');
          const tRaR = tailBoxes.get('ra');
          const tGrR = tailBoxes.get('green');
          const tailStartLabel = `D${fmtSec(cl.lsSec)}`;

          const rightTrack: Ds2VehicleRunTrack = {
            runIdx: trackSeq++,
            stageIds: run.stageIds,
            startSec: swTailStart.startSec,
            endSec: totalSec,
            xStart: tailXStart,
            xEnd: tailXEnd,
            actualGreenSec: tailGreenSec,
            continuesRight: true,
            startDelayBox: tStartDR
              ? {
                  ...tStartDR,
                  sec: cl.lsSec,
                  label: tailStartLabel,
                  outsideTick: needsOutsideDelayTick(tStartDR.x2 - tStartDR.x1, tailStartLabel),
                }
              : undefined,
            raBox: tRaR
              ? {
                  ...tRaR,
                  sec: HK_RED_AMBER_SEC,
                  label: `${HK_RED_AMBER_SEC}s`,
                  outsideTick: false,
                }
              : undefined,
            greenBox: tGrR
              ? {
                  ...tGrR,
                  sec: tailGreenSec,
                  label: `${fmtSec(tailGreenSec)}s`,
                  outsideTick: false,
                }
              : undefined,
          };

          return [leftTrack, rightTrack];
        }

        // Standard contiguous linear run [run.startIdx .. run.endIdx]
        const swStart = stageWindows[run.startIdx];
        const swEnd = stageWindows[run.endIdx];
        const runXStart = swStart.xStart;
        const runXEnd = swEnd.xEnd;
        const runWidthPx = Math.max(0, runXEnd - runXStart);
        const runDurSec = Math.max(0, swEnd.endSec - swStart.startSec);
        const runTotalInt =
          cl.lsSec + HK_RED_AMBER_SEC + HK_AMBER_SEC + cl.ecoSec;
        const runActualGreen = Math.max(
          0,
          Math.round((runDurSec - runTotalInt) * 10) / 10,
        );

        const specs: CompartmentSpec[] = [
          { key: 'startD', sec: cl.lsSec },
          { key: 'ra', sec: HK_RED_AMBER_SEC },
          { key: 'green', sec: runActualGreen },
          { key: 'amber', sec: HK_AMBER_SEC },
          { key: 'endD', sec: cl.ecoSec },
        ];

        const boxes = allocateCompartmentBoxes(runXStart, runWidthPx, specs);
        const startDR = boxes.get('startD');
        const raR = boxes.get('ra');
        const grR = boxes.get('green');
        const amR = boxes.get('amber');
        const endDR = boxes.get('endD');
        const startLabel = `D${fmtSec(cl.lsSec)}`;
        const endLabel = `D${fmtSec(cl.ecoSec)}`;

        return [
          {
            runIdx: trackSeq++,
            stageIds: run.stageIds,
            startSec: swStart.startSec,
            endSec: swEnd.endSec,
            xStart: runXStart,
            xEnd: runXEnd,
            actualGreenSec: runActualGreen,
            startDelayBox: startDR
              ? {
                  ...startDR,
                  sec: cl.lsSec,
                  label: startLabel,
                  outsideTick: needsOutsideDelayTick(startDR.x2 - startDR.x1, startLabel),
                }
              : undefined,
            raBox: raR
              ? {
                  ...raR,
                  sec: HK_RED_AMBER_SEC,
                  label: `${HK_RED_AMBER_SEC}s`,
                  outsideTick: false,
                }
              : undefined,
            greenBox: grR
              ? {
                  ...grR,
                  sec: runActualGreen,
                  label: `${fmtSec(runActualGreen)}s`,
                  outsideTick: false,
                }
              : undefined,
            amberBox: amR
              ? {
                  ...amR,
                  sec: HK_AMBER_SEC,
                  label: `${HK_AMBER_SEC}s`,
                  outsideTick: false,
                }
              : undefined,
            endDelayBox: endDR
              ? {
                  ...endDR,
                  sec: cl.ecoSec,
                  label: endLabel,
                  outsideTick: needsOutsideDelayTick(endDR.x2 - endDR.x1, endLabel),
                }
              : undefined,
          },
        ];
      });

      // Compute total actual & effective green from logical runs (avoid double counting across wrapped halves)
      let totalActualGreen = 0;
      let totalEffGreen = 0;
      for (const run of runs) {
        if (run.isAllCycle) {
          totalActualGreen += totalSec;
          totalEffGreen += totalSec;
        } else {
          const winSum = run.stageIndices.reduce(
            (acc, idx) => acc + (stageWindows[idx]?.durationSec ?? 0),
            0,
          );
          const runTotalInt =
            cl.lsSec + HK_RED_AMBER_SEC + HK_AMBER_SEC + cl.ecoSec;
          const act = Math.max(0, Math.round((winSum - runTotalInt) * 10) / 10);
          totalActualGreen += act;
          totalEffGreen += act > 0 ? act + 1 : 0;
        }
      }
      totalActualGreen = Math.round(totalActualGreen * 10) / 10;
      totalEffGreen = Math.round(totalEffGreen * 10) / 10;

      const isAllCycle = runs.length === 1 && runs[0].isAllCycle;
      const wrapsAround = runs.length === 1 && runs[0].wrapsAround;
      const runStageLabel = isAllCycle
        ? 'ALL'
        : wrapsAround
          ? runs[0].stageIds.join('→')
          : cl.stageIds.join('+');

      const primaryRun = vehicleRuns[0];
      const startBoxTrack = vehicleRuns.find((tr) => tr.startDelayBox) ?? primaryRun;
      const raBoxTrack = vehicleRuns.find((tr) => tr.raBox) ?? primaryRun;
      const endBoxTrack =
        [...vehicleRuns].reverse().find((tr) => tr.amberBox || tr.endDelayBox) ?? primaryRun;

      pending.push({
        firstStageIdx: Math.min(...runs[0].stageIndices),
        kindOrder: 0,
        armOrder: armIdx * 100 + clIdx,
        row: {
          id: `veh-${arm.id}-${cl.stageIds.join('+')}-${clIdx}-${cl.movementIds.join('-')}`,
          sgCode,
          phaseName,
          laneTags,
          laneIds: Array.from(cl.laneIds),
          stageId: cl.stageIds[0] ?? '',
          stageIds: cl.stageIds,
          movementIds: cl.movementIds,
          kind: 'vehicle',
          signalType: 'standard',
          rcIntergreenSec: cl.rcIntergreenSec,
          isAllCycle,
          wrapsAround,
          runStageLabel,
          stageStartSec: primaryRun.startSec,
          stageEndSec: vehicleRuns[vehicleRuns.length - 1].endSec,
          actualGreenSec: totalActualGreen,
          effectiveGreenSec: totalEffGreen,
          startDelaySec: isAllCycle ? 0 : cl.lsSec,
          redAmberSec: isAllCycle ? 0 : HK_RED_AMBER_SEC,
          amberSec: isAllCycle ? 0 : HK_AMBER_SEC,
          trailingDelaySec: isAllCycle ? 0 : cl.ecoSec,
          offsetSec: cl.legacyOffsetSec,
          sgSec: 0,
          fgSec: 0,
          vehicleRuns,
          startDelayBox: startBoxTrack?.startDelayBox,
          raBox: raBoxTrack?.raBox,
          greenBox: primaryRun?.greenBox,
          amberBox: endBoxTrack?.amberBox,
          endDelayBox: endBoxTrack?.endDelayBox,
        },
      });
    });
  });

  // 2B. Fallback tracks for empty vehicle stages (no movements mapped) + all Pedestrian stages
  stageWindows.forEach((sw, swIdx) => {
    if (sw.type === 'vehicle') {
      if (coveredVehicleStageIds.has(sw.stageId)) return;
      const specs: CompartmentSpec[] = [
        { key: 'startD', sec: sw.startDelaySec },
        { key: 'ra', sec: sw.redAmberSec },
        { key: 'green', sec: sw.actualGreenSec },
        { key: 'amber', sec: sw.amberSec },
        { key: 'endD', sec: sw.endDelaySec },
      ];
      const boxes = allocateCompartmentBoxes(sw.xStart, sw.widthPx, specs);
      const startDR = boxes.get('startD');
      const raR = boxes.get('ra');
      const grR = boxes.get('green');
      const amR = boxes.get('amber');
      const endDR = boxes.get('endD');
      const startLabel = `D${fmtSec(sw.startDelaySec)}`;
      const endLabel = `D${fmtSec(sw.endDelaySec)}`;
      const track: Ds2VehicleRunTrack = {
        runIdx: 0,
        stageIds: [sw.stageId],
        startSec: sw.startSec,
        endSec: sw.endSec,
        xStart: sw.xStart,
        xEnd: sw.xEnd,
        actualGreenSec: sw.actualGreenSec,
        startDelayBox: startDR
          ? {
              ...startDR,
              sec: sw.startDelaySec,
              label: startLabel,
              outsideTick: needsOutsideDelayTick(startDR.x2 - startDR.x1, startLabel),
            }
          : undefined,
        raBox: raR
          ? { ...raR, sec: sw.redAmberSec, label: `${fmtSec(sw.redAmberSec)}s`, outsideTick: false }
          : undefined,
        greenBox: grR
          ? { ...grR, sec: sw.actualGreenSec, label: `${fmtSec(sw.actualGreenSec)}s`, outsideTick: false }
          : undefined,
        amberBox: amR
          ? { ...amR, sec: sw.amberSec, label: `${fmtSec(sw.amberSec)}s`, outsideTick: false }
          : undefined,
        endDelayBox: endDR
          ? {
              ...endDR,
              sec: sw.endDelaySec,
              label: endLabel,
              outsideTick: needsOutsideDelayTick(endDR.x2 - endDR.x1, endLabel),
            }
          : undefined,
      };
      pending.push({
        firstStageIdx: swIdx,
        kindOrder: 0,
        armOrder: 10000 + swIdx,
        row: {
          id: `veh-fallback-${sw.stageId}`,
          sgCode: sw.stageId,
          phaseName: sw.label,
          laneTags: '',
          stageId: sw.stageId,
          stageIds: [sw.stageId],
          kind: 'vehicle',
          stageStartSec: sw.startSec,
          stageEndSec: sw.endSec,
          actualGreenSec: sw.actualGreenSec,
          effectiveGreenSec: sw.effectiveGreenSec,
          startDelaySec: sw.startDelaySec,
          redAmberSec: sw.redAmberSec,
          amberSec: sw.amberSec,
          trailingDelaySec: sw.endDelaySec,
          offsetSec: 0,
          sgSec: 0,
          fgSec: 0,
          vehicleRuns: [track],
          startDelayBox: track.startDelayBox,
          raBox: track.raBox,
          greenBox: track.greenBox,
          amberBox: track.amberBox,
          endDelayBox: track.endDelayBox,
        },
      });
    } else {
      if (scenario.advancedOptions?.enableDetailedPedPhases && scenario.pedestrianCrossings.length > 0) {
        return;
      }

      const pedItems = [
        {
          id: 'all',
          sgCode: 'P',
          phaseName: sw.label || `Pedestrian (${sw.stageId})`,
          sgSec: sw.sgSec,
          fgSec: sw.fgSec,
        },
      ];

      pedItems.forEach((ped, pedIdx) => {
        const specs: CompartmentSpec[] = [
          { key: 'startD', sec: sw.startDelaySec },
          { key: 'sg', sec: ped.sgSec },
          { key: 'fg', sec: ped.fgSec },
          { key: 'endD', sec: sw.endDelaySec },
        ];

        const boxes = allocateCompartmentBoxes(sw.xStart, sw.widthPx, specs);
        const startDR = boxes.get('startD');
        const sgR = boxes.get('sg');
        const fgR = boxes.get('fg');
        const endDR = boxes.get('endD');
        const pedStartLabel = `D${fmtSec(sw.startDelaySec)}`;
        const pedEndLabel = `D${fmtSec(sw.endDelaySec)}`;

        const track: Ds2PedRunTrack = {
          runIdx: 0,
          stageIds: [sw.stageId],
          startSec: sw.startSec,
          endSec: sw.endSec,
          xStart: sw.xStart,
          xEnd: sw.xEnd,
          startDelayBox: startDR
            ? {
                ...startDR,
                sec: sw.startDelaySec,
                label: pedStartLabel,
                outsideTick: needsOutsideDelayTick(startDR.x2 - startDR.x1, pedStartLabel),
              }
            : undefined,
          sgBox: sgR
            ? {
                ...sgR,
                sec: ped.sgSec,
                label: `${fmtSec(ped.sgSec)}s`,
                outsideTick: false,
              }
            : undefined,
          fgBox: fgR
            ? {
                ...fgR,
                sec: ped.fgSec,
                label: `FG ${fmtSec(ped.fgSec)}`,
                outsideTick: false,
              }
            : undefined,
          endDelayBox: endDR
            ? {
                ...endDR,
                sec: sw.endDelaySec,
                label: pedEndLabel,
                outsideTick: needsOutsideDelayTick(endDR.x2 - endDR.x1, pedEndLabel),
              }
            : undefined,
        };

        pending.push({
          firstStageIdx: swIdx,
          kindOrder: 1,
          armOrder: pedIdx,
          row: {
            id: `ped-${sw.stageId}-${ped.id}`,
            sgCode: ped.sgCode,
            phaseName: ped.phaseName,
            laneTags: `${sw.stageId} (Ped)`,
            stageId: sw.stageId,
            stageIds: [sw.stageId],
            kind: 'pedestrian',
            stageStartSec: sw.startSec,
            stageEndSec: sw.endSec,
            actualGreenSec: ped.sgSec,
            effectiveGreenSec: ped.sgSec + ped.fgSec,
            startDelaySec: sw.startDelaySec,
            redAmberSec: 0,
            amberSec: 0,
            trailingDelaySec: sw.endDelaySec,
            offsetSec: 0,
            sgSec: ped.sgSec,
            fgSec: ped.fgSec,
            pedRuns: [track],
            startDelayBox: track.startDelayBox,
            sgBox: track.sgBox,
            fgBox: track.fgBox,
            endDelayBox: track.endDelayBox,
          },
        });
      });
    }
  });

  // 2C. Detailed Pedestrian Signal Groups (2B-3: multi-stage, cyclic wraparound, 3380 style)
  const useDetailedPed = Boolean(scenario.advancedOptions?.enableDetailedPedPhases);
  if (useDetailedPed && scenario.pedestrianCrossings.length > 0) {
    const plotRight = DS2_PLOT_X + DS2_PLOT_W;
    scenario.pedestrianCrossings.forEach((ped, pedIdx) => {
      const resolved = resolvePedCrossingPhasing(ped, scenario.stages);
      const runs = resolved.runs;
      if (runs.length === 0) return;

      let trackSeq = 0;
      const pedRuns: Ds2PedRunTrack[] = runs.flatMap((run): Ds2PedRunTrack[] => {
        if (run.isAllCycle) {
          const fullSpecs: CompartmentSpec[] = [
            { key: 'sg', sec: totalSec },
          ];
          const boxes = allocateCompartmentBoxes(DS2_PLOT_X, DS2_PLOT_W, fullSpecs);
          const sgR = boxes.get('sg');
          return [
            {
              runIdx: trackSeq++,
              stageIds: run.stageIds,
              startSec: 0,
              endSec: totalSec,
              xStart: DS2_PLOT_X,
              xEnd: plotRight,
              continuesLeft: true,
              continuesRight: true,
              sgBox: sgR
                ? {
                    ...sgR,
                    sec: totalSec,
                    label: `${fmtSec(totalSec)}s`,
                    outsideTick: false,
                  }
                : undefined,
            },
          ];
        }

        if (run.wrapsAround) {
          const swHeadEnd = stageWindows[run.stageIndices[run.stageIndices.length - 1]];
          const swTailStart = stageWindows[run.stageIndices[0]];

          // Left segment (head: 0 .. swHeadEnd.endSec): SG + FG + AR (continues across t=0 from left)
          const headXStart = DS2_PLOT_X;
          const headXEnd = swHeadEnd.xEnd;
          const headWidthPx = Math.max(0, headXEnd - headXStart);
          const headDurSec = Math.max(0, swHeadEnd.endSec);
          const headSgSec = Math.max(
            0,
            Math.round((headDurSec - resolved.fgSec - resolved.endDelaySec) * 10) / 10,
          );
          const headSpecs: CompartmentSpec[] = [
            { key: 'sg', sec: headSgSec },
            { key: 'fg', sec: resolved.fgSec },
            { key: 'endD', sec: resolved.endDelaySec },
          ];
          const headBoxes = allocateCompartmentBoxes(headXStart, headWidthPx, headSpecs);
          const hSgR = headBoxes.get('sg');
          const hFgR = headBoxes.get('fg');
          const hEndDR = headBoxes.get('endD');
          const headEndLabel = `D${fmtSec(resolved.endDelaySec)}`;

          const leftTrack: Ds2PedRunTrack = {
            runIdx: trackSeq++,
            stageIds: run.stageIds,
            startSec: 0,
            endSec: swHeadEnd.endSec,
            xStart: headXStart,
            xEnd: headXEnd,
            continuesLeft: true,
            sgBox: hSgR
              ? {
                  ...hSgR,
                  sec: headSgSec,
                  label: `${fmtSec(headSgSec)}s`,
                  outsideTick: false,
                }
              : undefined,
            fgBox: hFgR
              ? {
                  ...hFgR,
                  sec: resolved.fgSec,
                  label: `FG ${fmtSec(resolved.fgSec)}`,
                  outsideTick: false,
                }
              : undefined,
            endDelayBox: hEndDR
              ? {
                  ...hEndDR,
                  sec: resolved.endDelaySec,
                  label: headEndLabel,
                  outsideTick: needsOutsideDelayTick(hEndDR.x2 - hEndDR.x1, headEndLabel),
                }
              : undefined,
          };

          // Right segment (tail: swTailStart.startSec .. totalSec): Delay D + SG continuing to t=C
          const tailXStart = swTailStart.xStart;
          const tailXEnd = plotRight;
          const tailWidthPx = Math.max(0, tailXEnd - tailXStart);
          const tailDurSec = Math.max(0, totalSec - swTailStart.startSec);
          const tailSgSec = Math.max(
            0,
            Math.round((tailDurSec - resolved.startDelaySec) * 10) / 10,
          );
          const tailSpecs: CompartmentSpec[] = [
            { key: 'startD', sec: resolved.startDelaySec },
            { key: 'sg', sec: tailSgSec },
          ];
          const tailBoxes = allocateCompartmentBoxes(tailXStart, tailWidthPx, tailSpecs);
          const tStartDR = tailBoxes.get('startD');
          const tSgR = tailBoxes.get('sg');
          const tailStartLabel = `D${fmtSec(resolved.startDelaySec)}`;

          const rightTrack: Ds2PedRunTrack = {
            runIdx: trackSeq++,
            stageIds: run.stageIds,
            startSec: swTailStart.startSec,
            endSec: totalSec,
            xStart: tailXStart,
            xEnd: tailXEnd,
            continuesRight: true,
            startDelayBox: tStartDR
              ? {
                  ...tStartDR,
                  sec: resolved.startDelaySec,
                  label: tailStartLabel,
                  outsideTick: needsOutsideDelayTick(tStartDR.x2 - tStartDR.x1, tailStartLabel),
                }
              : undefined,
            sgBox: tSgR
              ? {
                  ...tSgR,
                  sec: tailSgSec,
                  label: `${fmtSec(tailSgSec)}s`,
                  outsideTick: false,
                }
              : undefined,
          };

          return [leftTrack, rightTrack];
        }

        // Standard contiguous linear run [run.startIdx .. run.endIdx]
        const swStart = stageWindows[run.startIdx];
        const swEnd = stageWindows[run.endIdx];
        const runXStart = swStart.xStart;
        const runXEnd = swEnd.xEnd;
        const runWidthPx = Math.max(0, runXEnd - runXStart);
        const runDurSec = Math.max(0, swEnd.endSec - swStart.startSec);
        const runActualSg = Math.max(
          0,
          Math.round(
            (runDurSec - resolved.startDelaySec - resolved.fgSec - resolved.endDelaySec) * 10,
          ) / 10,
        );
        const specs: CompartmentSpec[] = [
          { key: 'startD', sec: resolved.startDelaySec },
          { key: 'sg', sec: runActualSg },
          { key: 'fg', sec: resolved.fgSec },
          { key: 'endD', sec: resolved.endDelaySec },
        ];

        const boxes = allocateCompartmentBoxes(runXStart, runWidthPx, specs);
        const startDR = boxes.get('startD');
        const sgR = boxes.get('sg');
        const fgR = boxes.get('fg');
        const endDR = boxes.get('endD');
        const startLabel = `D${fmtSec(resolved.startDelaySec)}`;
        const endLabel = `D${fmtSec(resolved.endDelaySec)}`;

        return [
          {
            runIdx: trackSeq++,
            stageIds: run.stageIds,
            startSec: swStart.startSec,
            endSec: swEnd.endSec,
            xStart: runXStart,
            xEnd: runXEnd,
            startDelayBox: startDR
              ? {
                  ...startDR,
                  sec: resolved.startDelaySec,
                  label: startLabel,
                  outsideTick: needsOutsideDelayTick(startDR.x2 - startDR.x1, startLabel),
                }
              : undefined,
            sgBox: sgR
              ? {
                  ...sgR,
                  sec: runActualSg,
                  label: `${fmtSec(runActualSg)}s`,
                  outsideTick: false,
                }
              : undefined,
            fgBox: fgR
              ? {
                  ...fgR,
                  sec: resolved.fgSec,
                  label: `FG ${fmtSec(resolved.fgSec)}`,
                  outsideTick: false,
                }
              : undefined,
            endDelayBox: endDR
              ? {
                  ...endDR,
                  sec: resolved.endDelaySec,
                  label: endLabel,
                  outsideTick: needsOutsideDelayTick(endDR.x2 - endDR.x1, endLabel),
                }
              : undefined,
          },
        ];
      });

      let totalActualSg = 0;
      for (const run of runs) {
        if (run.isAllCycle) {
          totalActualSg += totalSec;
        } else {
          const winSum = run.stageIndices.reduce(
            (acc, idx) => acc + (stageWindows[idx]?.durationSec ?? 0),
            0,
          );
          totalActualSg += Math.max(
            0,
            Math.round(
              (winSum - resolved.startDelaySec - resolved.fgSec - resolved.endDelaySec) * 10,
            ) / 10,
          );
        }
      }
      totalActualSg = Math.round(totalActualSg * 10) / 10;
      const fgDisplay = resolved.isAllStage ? 0 : resolved.fgSec;

      const primaryRun = pedRuns[0];
      const startBoxTrack = pedRuns.find((tr) => tr.startDelayBox) ?? primaryRun;
      const sgBoxTrack = pedRuns.find((tr) => tr.sgBox) ?? primaryRun;
      const fgBoxTrack = pedRuns.find((tr) => tr.fgBox) ?? primaryRun;
      const endBoxTrack = [...pedRuns].reverse().find((tr) => tr.endDelayBox) ?? primaryRun;

      pending.push({
        firstStageIdx: Math.min(...runs[0].stageIndices),
        kindOrder: 1,
        armOrder: pedIdx,
        row: {
          id: `ped-sg-${ped.id}`,
          sgCode: resolved.sgCode,
          phaseName: ped.name || `Pedestrian SG ${resolved.sgCode}`,
          laneTags: `${resolved.stageLabel} (Ped)`,
          pedCrossingId: ped.id,
          stageId: resolved.stageIds[0] ?? ped.stageId,
          stageIds: resolved.stageIds,
          kind: 'pedestrian',
          isAllCycle: resolved.isAllStage,
          wrapsAround: resolved.hasCyclicWrap,
          runStageLabel: resolved.stageLabel,
          stageStartSec: primaryRun.startSec,
          stageEndSec: pedRuns[pedRuns.length - 1].endSec,
          actualGreenSec: totalActualSg,
          effectiveGreenSec: totalActualSg + fgDisplay,
          startDelaySec: resolved.isAllStage ? 0 : resolved.startDelaySec,
          redAmberSec: 0,
          amberSec: 0,
          trailingDelaySec: resolved.isAllStage ? 0 : resolved.endDelaySec,
          offsetSec: 0,
          sgSec: totalActualSg,
          fgSec: fgDisplay,
          pedRuns,
          startDelayBox: startBoxTrack?.startDelayBox,
          sgBox: sgBoxTrack?.sgBox,
          fgBox: fgBoxTrack?.fgBox,
          endDelayBox: endBoxTrack?.endDelayBox,
        },
      });
    });
  }

  pending.sort((a, b) => {
    if (useDetailedPed) {
      if (a.kindOrder !== b.kindOrder) return a.kindOrder - b.kindOrder;
      const sgCmp = a.row.sgCode.localeCompare(b.row.sgCode, undefined, { numeric: true });
      if (sgCmp !== 0) return sgCmp;
      return a.armOrder - b.armOrder;
    }
    if (a.firstStageIdx !== b.firstStageIdx) return a.firstStageIdx - b.firstStageIdx;
    if (a.kindOrder !== b.kindOrder) return a.kindOrder - b.kindOrder;
    return a.armOrder - b.armOrder;
  });
  const rows = pending.map((p) => p.row);

  // 3. Map Critical Path edges to DS2 rows & compute vertical hand-off connectors
  const sameStageSet = (a: string[], b: string[]): boolean =>
    a.length === b.length && a.every((s) => b.includes(s));

  const stageOrderMap = new Map<string, number>();
  scenario.stages.forEach((st, idx) => stageOrderMap.set(st.id, idx));

  const matchedEdges: Array<{
    edge: NonNullable<ScenarioResult['criticalPath']>[number];
    matchedRowIndices: number[];
    earliestIdx: number;
    firstStageIdx: number;
    lastStageIdx: number;
  }> = [];

  for (const edge of result.criticalPath ?? []) {
    let matchedIndices: number[] = [];
    if (edge.isPed) {
      if (useDetailedPed && edge.pedCrossingIds && edge.pedCrossingIds.length > 0) {
        matchedIndices = rows
          .map((r, rIdx) =>
            r.kind === 'pedestrian' &&
            r.pedCrossingId &&
            edge.pedCrossingIds!.includes(r.pedCrossingId)
              ? rIdx
              : -1,
          )
          .filter((i) => i >= 0);
      } else {
        matchedIndices = rows
          .map((r, rIdx) =>
            r.kind === 'pedestrian' && sameStageSet(r.stageIds, edge.stageIds) ? rIdx : -1,
          )
          .filter((i) => i >= 0);
      }
    } else if (!edge.isFloorLocked) {
      matchedIndices = rows
        .map((r, rIdx) =>
          r.kind === 'vehicle' &&
          r.signalType !== 'indicative-eco' &&
          r.laneIds?.some((id) => edge.laneIds.includes(id)) &&
          (sameStageSet(r.stageIds, edge.stageIds) ||
            edge.stageIds.every((s) => r.stageIds.includes(s)))
            ? rIdx
            : -1,
        )
        .filter((i) => i >= 0);
      if (matchedIndices.length === 0) {
        matchedIndices = rows
          .map((r, rIdx) =>
            r.kind === 'vehicle' &&
            r.signalType !== 'indicative-eco' &&
            sameStageSet(r.stageIds, edge.stageIds)
              ? rIdx
              : -1,
          )
          .filter((i) => i >= 0);
      }
    } else {
      matchedIndices = rows
        .map((r, rIdx) =>
          r.kind === 'vehicle' && sameStageSet(r.stageIds, edge.stageIds) ? rIdx : -1,
        )
        .filter((i) => i >= 0);
      if (matchedIndices.length === 0 && edge.stageIds.length > 0) {
        matchedIndices = rows
          .map((r, rIdx) =>
            r.kind === 'vehicle' && r.stageIds.includes(edge.stageIds[0]) ? rIdx : -1,
          )
          .filter((i) => i >= 0);
      }
    }

    const detail = edge.isFloorLocked
      ? edge.governedBy ?? edge.laneLabel
      : edge.isPed
        ? `${edge.laneLabel} (${edge.lostTimeSec}s)`
        : `${edge.laneLabel || 'Stage'} (y=${edge.y.toFixed(3)}, I=${edge.intergreenSec}s)`;

    for (const rIdx of matchedIndices) {
      const row = rows[rIdx];
      row.isCritical = true;
      row.criticalIsFloorLocked = Boolean(edge.isFloorLocked || row.criticalIsFloorLocked);
      row.criticalDetail = row.criticalDetail ? `${row.criticalDetail}; ${detail}` : detail;
      row.criticalStageIds = Array.from(
        new Set([...(row.criticalStageIds ?? []), ...edge.stageIds]),
      );
    }

    const stageIdxs = edge.stageIds
      .map((sid) => stageOrderMap.get(sid))
      .filter((n): n is number => n !== undefined);
    if (stageIdxs.length > 0) {
      matchedEdges.push({
        edge,
        matchedRowIndices: matchedIndices,
        earliestIdx: Math.min(...stageIdxs),
        firstStageIdx: stageIdxs[0],
        lastStageIdx: stageIdxs[stageIdxs.length - 1],
      });
    }
  }

  matchedEdges.sort((a, b) => a.earliestIdx - b.earliestIdx);

  const criticalTransitions: Ds2CriticalTransition[] = [];
  for (let i = 0; i < matchedEdges.length - 1; i++) {
    const prev = matchedEdges[i];
    const next = matchedEdges[i + 1];
    const prevEndSw = stageWindows[prev.lastStageIdx];
    const nextStartSw = stageWindows[next.firstStageIdx];
    if (!prevEndSw || !nextStartSw) continue;
    if (Math.abs(prevEndSw.xEnd - nextStartSw.xStart) >= 1.5) continue;

    const r1 = prev.matchedRowIndices[0];
    const r2 = next.matchedRowIndices[0];
    if (r1 !== undefined && r2 !== undefined && r1 !== r2) {
      const topRow = Math.min(r1, r2);
      const botRow = Math.max(r1, r2);
      criticalTransitions.push({
        x: prevEndSw.xEnd,
        yFrom: DS2_ROWS_Y + topRow * DS2_ROW_PITCH + DS2_BAR_H,
        yTo: DS2_ROWS_Y + botRow * DS2_ROW_PITCH,
        isFloorLocked: Boolean(prev.edge.isFloorLocked || next.edge.isFloorLocked),
      });
    }
  }

  const criticalEntries = matchedEdges.map((me) => {
    const stTag = me.edge.stageIds.join('+');
    const sgNames = Array.from(
      new Set(
        me.matchedRowIndices
          .map((i) => rows[i]?.sgCode)
          .filter((s): s is string => Boolean(s)),
      ),
    );
    const targetName =
      sgNames.length > 0
        ? sgNames.map((code) => (code === 'P' ? 'P' : `SG ${code}`)).join('/')
        : me.edge.laneLabel || 'Stage';
    if (me.edge.isFloorLocked) {
      return `${stTag}: ${targetName} [${me.edge.governedBy ?? me.edge.laneLabel}]`;
    }
    if (me.edge.isPed) {
      return `${stTag}: ${targetName} (${me.edge.lostTimeSec}s)`;
    }
    return `${stTag}: ${targetName} (y=${me.edge.y.toFixed(3)})`;
  });

  const criticalPrefix = 'Critical Path: ';
  const criticalSuffix = `   |   Y = ${result.sumY.toFixed(3)} · L = ${result.lostTimeSec}s`;
  const criticalSummaryLines: string[] = [];
  if (criticalEntries.length > 0) {
    const full = `${criticalPrefix}${criticalEntries.join(' → ')}${criticalSuffix}`;
    if (full.length <= 104) {
      criticalSummaryLines.push(full);
    } else {
      let cur = criticalPrefix;
      criticalEntries.forEach((item, idx) => {
        const piece = idx === 0 ? item : ` → ${item}`;
        const tail = idx === criticalEntries.length - 1 ? criticalSuffix : '';
        if (cur !== criticalPrefix && cur.length + piece.length + tail.length > 102) {
          criticalSummaryLines.push(cur);
          cur = `→ ${item}${tail}`;
        } else {
          cur = `${cur}${piece}${tail}`;
        }
      });
      if (cur) criticalSummaryLines.push(cur);
    }
  }
  const hasCriticalFloorLock = matchedEdges.some((me) => Boolean(me.edge.isFloorLocked));

  const keyEntries = rows.map((r) => {
    const stageStr = r.isAllCycle
      ? '[ALL] '
      : r.filterHandoffLabel
        ? `[${r.filterHandoffLabel}] `
        : r.stageIds.length > 1
          ? `[${r.runStageLabel || r.stageIds.join('+')}] `
          : '';
    return `${r.sgCode}: ${stageStr}${r.phaseName}${r.laneTags ? ` (${r.laneTags})` : ''}`;
  });
  const keyLines = wrapKeyEntries(keyEntries);
  const rowsEndY = DS2_ROWS_Y + Math.max(1, rows.length) * DS2_ROW_PITCH;
  const keyY = rowsEndY + 4;
  const criticalBlockH =
    criticalSummaryLines.length > 0 ? criticalSummaryLines.length * 14 + 6 : 0;
  const legendY = keyY + Math.max(1, keyLines.length) * 14 + criticalBlockH + 6;
  const svgHeight = legendY + DS2_LEGEND_H + 10;

  return {
    totalSec,
    svgWidth: DS2_SVG_W,
    svgHeight,
    keyY,
    keyLines,
    criticalTransitions,
    criticalSummaryLines,
    hasCriticalFloorLock,
    legendY,
    stageWindows,
    rows,
  };
}
