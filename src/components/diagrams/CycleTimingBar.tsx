import { Download, Maximize2, Route, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { Language, ScenarioData, ScenarioResult } from '../../types/rc';
import {
  buildCycleTimingModel,
  buildDs2ChevronGeometry,
  DS2_BAR_H,
  DS2_LABEL_COL_W,
  DS2_LEGEND_H,
  DS2_MARGIN_TOP,
  DS2_MARGIN_X,
  DS2_PLOT_W,
  DS2_PLOT_X,
  DS2_ROW_PITCH,
  DS2_ROWS_Y,
  type CycleTimingModel,
  type Ds2PedRunTrack,
  type Ds2SignalRow,
  type Ds2VehicleRunTrack,
} from './cycleTimingGeometry';
import { exportDs2SvgToPng } from './exportDiagramPng';

export interface CycleTimingBarProps {
  scenario: ScenarioData;
  result: ScenarioResult;
  lang: Language;
  title?: string;
  compact?: boolean;
  printSizeMm?: { widthMm: number; heightMm: number };
}

interface Ds2CycleSvgProps {
  svgRef?: RefObject<SVGSVGElement | null>;
  model: CycleTimingModel;
  cycleTimeSec: number;
  hoveredRowId: string | null;
  onHoverRow: (row: Ds2SignalRow | null) => void;
  showCriticalPath?: boolean;
  maxSvgHeight?: string;
  printSizeMm?: { widthMm: number; heightMm: number };
}

function delayInsideFontProps(
  boxW: number,
  label: string,
): { fontSize: number; letterSpacing?: number } {
  if (boxW >= 18) return { fontSize: 9.5 };
  if (boxW >= 13.5 && label.length <= 2) return { fontSize: 8.4 };
  if (boxW >= 15) return { fontSize: 8.2 };
  return { fontSize: 7.2, letterSpacing: -0.35 };
}

function Ds2CycleSvg({
  svgRef,
  model,
  cycleTimeSec,
  hoveredRowId,
  onHoverRow,
  showCriticalPath = true,
  maxSvgHeight,
  printSizeMm,
}: Ds2CycleSvgProps) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const hatchId = `ds2-wide-hatch-${uid}`;

  const {
    svgWidth,
    svgHeight,
    keyY,
    keyLines,
    criticalTransitions,
    criticalSummaryLines,
    hasCriticalFloorLock,
    legendY,
    stageWindows,
    rows,
  } = model;
  const plotRight = DS2_PLOT_X + DS2_PLOT_W;
  const tableRight = plotRight;
  const headerBottomY = DS2_MARGIN_TOP + 109; // 119
  const criticalSummaryY = keyY + Math.max(1, keyLines.length) * 14 + 2;

  // Bottom Legend coordinates
  const legInnerTop = legendY + 17;
  const legBarTop = legInnerTop + 19;
  const legBarBot = legBarTop + 18;
  const legBarMid = (legBarTop + legBarBot) / 2;
  const legBotLabelY = legBarBot + 11;
  const legFgChev = buildDs2ChevronGeometry(536, 636, legBarTop, legBarBot, 12);

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${svgWidth} ${svgHeight}`}
      width={printSizeMm ? `${printSizeMm.widthMm.toFixed(1)}mm` : '100%'}
      height={printSizeMm ? `${printSizeMm.heightMm.toFixed(1)}mm` : undefined}
      style={
        printSizeMm
          ? {
              display: 'block',
              width: `${printSizeMm.widthMm.toFixed(1)}mm`,
              height: `${printSizeMm.heightMm.toFixed(1)}mm`,
              margin: '0 auto',
              fontFamily: 'Inter, "Noto Sans TC", system-ui, -apple-system, sans-serif',
            }
          : {
              display: 'block',
              height: 'auto',
              maxHeight: maxSvgHeight,
              fontFamily: 'Inter, "Noto Sans TC", system-ui, -apple-system, sans-serif',
            }
      }
      role="img"
      aria-label="TPDM DS2 Cycle Time Diagram"
    >
      <defs>
        {/* Airy wide-pitch 45 deg diagonal forward hatch matching TPDM DS-2 style */}
        <pattern
          id={hatchId}
          width="13"
          height="13"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="13" stroke="#000000" strokeWidth="1" />
        </pattern>
        {rows
          .filter((r) => r.kind === 'pedestrian')
          .flatMap((r) => {
            const rowIdx = rows.indexOf(r);
            const runs =
              r.pedRuns && r.pedRuns.length > 0
                ? r.pedRuns
                : r.fgBox
                  ? [{ runIdx: 0, fgBox: r.fgBox }]
                  : [];
            return runs
              .filter((tr) => tr.fgBox)
              .map((tr) => (
                <clipPath
                  key={`clip-${r.id}-run-${tr.runIdx}`}
                  id={`clip-${uid}-${r.id}-run-${tr.runIdx}`}
                >
                  <rect
                    x={tr.fgBox!.x1}
                    y={DS2_ROWS_Y + rowIdx * DS2_ROW_PITCH}
                    width={Math.max(0, tr.fgBox!.x2 - tr.fgBox!.x1)}
                    height={DS2_BAR_H}
                  />
                </clipPath>
              ));
          })}
        <clipPath id={`clip-${uid}-leg-fg`}>
          <rect x={536} y={legBarTop} width={100} height={legBarBot - legBarTop} />
        </clipPath>
      </defs>

      {/* Crisp white CAD paper */}
      <rect x="0" y="0" width={svgWidth} height={svgHeight} fill="#ffffff" />

      {/* Top DS2 Bordered Header Block (y = 10..119) */}
      <g>
        <rect
          x={DS2_MARGIN_X}
          y={DS2_MARGIN_TOP}
          width={tableRight - DS2_MARGIN_X}
          height={109}
          fill="#ffffff"
          stroke="#000000"
          strokeWidth="1.15"
        />
        <line x1={DS2_MARGIN_X} y1={32} x2={tableRight} y2={32} stroke="#000000" strokeWidth="0.95" />
        <line x1={DS2_MARGIN_X} y1={51} x2={tableRight} y2={51} stroke="#000000" strokeWidth="0.95" />
        <line x1={DS2_MARGIN_X} y1={70} x2={tableRight} y2={70} stroke="#000000" strokeWidth="0.95" />
        <line x1={DS2_MARGIN_X} y1={89} x2={tableRight} y2={89} stroke="#000000" strokeWidth="1.05" />

        {/* Left Header Vertical Border (stops cleanly at headerBottomY matching DS2 sheet) */}
        <line
          x1={DS2_PLOT_X}
          y1={DS2_MARGIN_TOP}
          x2={DS2_PLOT_X}
          y2={headerBottomY}
          stroke="#000000"
          strokeWidth="1.15"
        />

        {/* Header Row Labels inside narrow 74px column */}
        <g fill="#000000" fontSize="8.5" fontWeight="700" textAnchor="middle">
          <text x={DS2_MARGIN_X + DS2_LABEL_COL_W / 2} y={24}>
            STAGE NO.
          </text>
          <text x={DS2_MARGIN_X + DS2_LABEL_COL_W / 2} y={44.5}>
            ACT. GREEN
          </text>
          <text x={DS2_MARGIN_X + DS2_LABEL_COL_W / 2} y={63.5}>
            EFF. GREEN
          </text>
          <text x={DS2_MARGIN_X + DS2_LABEL_COL_W / 2} y={82.5}>
            INT. / PED
          </text>
          <text x={DS2_MARGIN_X + DS2_LABEL_COL_W / 2} y={101.5} fontSize="8.2">
            SIGNAL
          </text>
          <text x={DS2_MARGIN_X + DS2_LABEL_COL_W / 2} y={113} fontSize="8.2">
            GROUP
          </text>
        </g>

        {/* Stage Columns & Header-only Boundary Ticks (matching 15 | 25 | 12 in image.png) */}
        {stageWindows.map((sw, sIdx) => {
          const cxCell = (sw.xStart + sw.xEnd) / 2;
          const wide = sw.widthPx >= 64;
          const med = sw.widthPx >= 36;
          return (
            <g key={`hd-${sw.stageId}-${sIdx}`}>
              {/* Stage vertical column divider inside top 4 header rows */}
              {sIdx > 0 && (
                <line
                  x1={sw.xStart}
                  y1={DS2_MARGIN_TOP}
                  x2={sw.xStart}
                  y2={89}
                  stroke="#000000"
                  strokeWidth="0.95"
                />
              )}

              {/* Short boundary tick descending inside SIGNAL GROUP row (stops cleanly before Row 1) */}
              <line
                x1={sw.xEnd}
                y1={89}
                x2={sw.xEnd}
                y2={108}
                stroke="#000000"
                strokeWidth="1.05"
              />

              {/* Stage duration number tucked left of boundary tick (like 15 | 25 | 12) */}
              {sw.widthPx >= 22 && (
                <text
                  x={sw.xEnd - 4}
                  y={101.5}
                  textAnchor="end"
                  fontSize="9.5"
                  fontWeight="700"
                  fill="#000000"
                  fontFamily="JetBrains Mono, Consolas, monospace"
                >
                  {sw.durationSec}
                </text>
              )}

              <text
                x={cxCell}
                y={24.5}
                textAnchor="middle"
                fontSize={med ? 12 : 10}
                fontWeight="800"
                fill="#000000"
              >
                {sw.stageId}
                {sw.type === 'pedestrian' && wide ? ' (PED)' : ''}
              </text>
              <text
                x={cxCell}
                y={44.5}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="700"
                fill="#000000"
                fontFamily="JetBrains Mono, Consolas, monospace"
              >
                {sw.type === 'vehicle' ? `${sw.actualGreenSec}s` : '--'}
              </text>
              <text
                x={cxCell}
                y={63.5}
                textAnchor="middle"
                fontSize="9.2"
                fontWeight="600"
                fill="#000000"
                fontFamily="JetBrains Mono, Consolas, monospace"
              >
                {sw.type === 'vehicle'
                  ? `${sw.effectiveGreenSec}s`
                  : wide
                    ? `SG${sw.sgSec}+FG${sw.fgSec}`
                    : `${sw.sgSec}+${sw.fgSec}`}
              </text>
              <text
                x={cxCell}
                y={82.5}
                textAnchor="middle"
                fontSize="9.2"
                fontWeight="600"
                fill="#000000"
                fontFamily="JetBrains Mono, Consolas, monospace"
              >
                {sw.type === 'vehicle'
                  ? `${sw.intergreenSec}s`
                  : `${sw.intergreenTotalSec}s`}
              </text>
            </g>
          );
        })}

        {/* CYCLE LENGTH readout bottom-right inside SIGNAL GROUP strip */}
        <text
          x={tableRight - 6}
          y={114.5}
          textAnchor="end"
          fontSize="9.2"
          fontWeight="800"
          fill="#000000"
        >
          CYCLE LENGTH = {cycleTimeSec} s
        </text>
      </g>

      {/* Floating Signal Group Track Rows (exact HK TD DS2 style from image.png) */}
      {rows.map((row, rIdx) => {
        const barTop = DS2_ROWS_Y + rIdx * DS2_ROW_PITCH;
        const barBot = barTop + DS2_BAR_H;
        const yMid = barTop + DS2_BAR_H / 2;
        const isHovered = hoveredRowId === row.id;
        const isCritRow = showCriticalPath && Boolean(row.isCritical);
        const rowCritColor = row.criticalIsFloorLocked ? '#d97706' : '#dc2626';
        const rowCritBg = row.criticalIsFloorLocked ? '#fffbeb' : '#fef2f2';
        const rowCritTint = row.criticalIsFloorLocked ? '#f59e0b' : '#ef4444';
        const rowCritSolidBg = row.criticalIsFloorLocked ? '#fef3c7' : '#fee2e2';

        return (
          <g
            key={row.id}
            style={{ cursor: 'pointer' }}
            onMouseEnter={() => onHoverRow(row)}
            onMouseLeave={() => onHoverRow(null)}
          >
            {/* Left centered Signal Group number (1, 2, 1a,1b, P, 3...) */}
            {isCritRow && (
              <rect
                x={DS2_MARGIN_X + 6}
                y={barTop + 2}
                width={DS2_LABEL_COL_W - 12}
                height={DS2_BAR_H - 4}
                rx="4"
                fill={rowCritBg}
                stroke={rowCritColor}
                strokeWidth="1.15"
              />
            )}
            <text
              x={DS2_MARGIN_X + DS2_LABEL_COL_W / 2}
              y={row.sgCode.length > 5 ? barTop + 14.5 : barTop + 15.2}
              textAnchor="middle"
              fontSize={row.sgCode.length > 5 ? '9.5' : '12'}
              fontWeight={isCritRow || isHovered ? '800' : '700'}
              fill={isCritRow ? rowCritColor : '#000000'}
            >
              {row.sgCode}
            </text>

            {/* Full-width floating white track container (Red = clean empty white interior) */}
            <rect
              x={DS2_PLOT_X}
              y={barTop}
              width={DS2_PLOT_W}
              height={DS2_BAR_H}
              fill={isHovered ? '#f1f5f9' : '#ffffff'}
              stroke="#000000"
              strokeWidth={isHovered ? 1.5 : 1.1}
            />

            {row.kind === 'vehicle' ? (
              <g>
                {(row.vehicleRuns && row.vehicleRuns.length > 0
                  ? row.vehicleRuns
                  : ([
                      {
                        runIdx: 0,
                        stageIds: row.stageIds ?? [row.stageId],
                        startSec: row.stageStartSec,
                        endSec: row.stageEndSec,
                        xStart: DS2_PLOT_X,
                        xEnd: plotRight,
                        actualGreenSec: row.actualGreenSec,
                        startDelayBox: row.startDelayBox,
                        raBox: row.raBox,
                        greenBox: row.greenBox,
                        amberBox: row.amberBox,
                        endDelayBox: row.endDelayBox,
                      },
                    ] satisfies Ds2VehicleRunTrack[])
                ).map((tr) => {
                  const isCritRun =
                    isCritRow &&
                    (row.criticalStageIds && row.criticalStageIds.length > 0
                      ? tr.stageIds.some((sid) => row.criticalStageIds!.includes(sid))
                      : true);
                  return (
                  <g key={`${row.id}-run-${tr.runIdx}`}>
                    {isCritRun && (
                      <rect
                        x={tr.xStart}
                        y={barTop}
                        width={Math.max(0, tr.xEnd - tr.xStart)}
                        height={DS2_BAR_H}
                        fill={rowCritTint}
                        fillOpacity="0.14"
                      />
                    )}
                    {/* Start Delay D box (before Red/Amber) */}
                    {tr.startDelayBox && (
                      <g>
                        {tr.startDelayBox.x1 > DS2_PLOT_X + 0.5 && (
                          <line
                            x1={tr.startDelayBox.x1}
                            y1={barTop}
                            x2={tr.startDelayBox.x1}
                            y2={barBot}
                            stroke="#000000"
                            strokeWidth="1.05"
                          />
                        )}
                        <line
                          x1={tr.startDelayBox.x2}
                          y1={barTop}
                          x2={tr.startDelayBox.x2}
                          y2={barBot}
                          stroke="#000000"
                          strokeWidth="1.05"
                        />
                        {!tr.startDelayBox.outsideTick ? (
                          <text
                            x={(tr.startDelayBox.x1 + tr.startDelayBox.x2) / 2}
                            y={yMid + 3.2}
                            textAnchor="middle"
                            {...delayInsideFontProps(
                              tr.startDelayBox.x2 - tr.startDelayBox.x1,
                              tr.startDelayBox.label,
                            )}
                            fontWeight="600"
                            fill="#000000"
                          >
                            {tr.startDelayBox.label}
                          </text>
                        ) : tr.startDelayBox.x1 - 24 >= DS2_PLOT_X ? (
                          <g>
                            <line
                              x1={(tr.startDelayBox.x1 + tr.startDelayBox.x2) / 2}
                              y1={yMid}
                              x2={tr.startDelayBox.x1 - 7}
                              y2={yMid}
                              stroke="#000000"
                              strokeWidth="0.95"
                            />
                            <text
                              x={tr.startDelayBox.x1 - 8.5}
                              y={yMid + 3.2}
                              textAnchor="end"
                              fontSize="9.2"
                              fontWeight="600"
                              fill="#000000"
                              paintOrder="stroke"
                              stroke="#ffffff"
                              strokeWidth="2.4"
                            >
                              {tr.startDelayBox.label}
                            </text>
                          </g>
                        ) : (
                          <text
                            x={tr.startDelayBox.x1 + 2}
                            y={yMid + 3.1}
                            textAnchor="start"
                            fontSize="8.4"
                            fontWeight="700"
                            fill="#000000"
                            paintOrder="stroke"
                            stroke={isCritRun ? rowCritSolidBg : '#ffffff'}
                            strokeWidth="2.4"
                          >
                            {tr.startDelayBox.label}
                          </text>
                        )}
                      </g>
                    )}

                    {/* Red / Amber compartment: rectangle with single crisp horizontal midline */}
                    {tr.raBox && (
                      <g>
                        {tr.raBox.x1 > DS2_PLOT_X + 0.5 && (
                          <line
                            x1={tr.raBox.x1}
                            y1={barTop}
                            x2={tr.raBox.x1}
                            y2={barBot}
                            stroke="#000000"
                            strokeWidth="1.05"
                          />
                        )}
                        <line
                          x1={tr.raBox.x2}
                          y1={barTop}
                          x2={tr.raBox.x2}
                          y2={barBot}
                          stroke="#000000"
                          strokeWidth="1.05"
                        />
                        <line
                          x1={tr.raBox.x1}
                          y1={yMid}
                          x2={tr.raBox.x2}
                          y2={yMid}
                          stroke="#000000"
                          strokeWidth="1.05"
                        />
                      </g>
                    )}

                    {/* Vehicular Green compartment: unobstructed wide 45° diagonal hatch */}
                    {tr.greenBox && (
                      <g>
                        <rect
                          x={tr.greenBox.x1}
                          y={barTop}
                          width={Math.max(0, tr.greenBox.x2 - tr.greenBox.x1)}
                          height={DS2_BAR_H}
                          fill={`url(#${hatchId})`}
                        />
                        {!tr.continuesLeft && tr.greenBox.x1 > DS2_PLOT_X + 0.5 && (
                          <line
                            x1={tr.greenBox.x1}
                            y1={barTop}
                            x2={tr.greenBox.x1}
                            y2={barBot}
                            stroke="#000000"
                            strokeWidth="1.05"
                          />
                        )}
                        {!tr.continuesRight && tr.greenBox.x2 < plotRight - 0.5 && (
                          <line
                            x1={tr.greenBox.x2}
                            y1={barTop}
                            x2={tr.greenBox.x2}
                            y2={barBot}
                            stroke="#000000"
                            strokeWidth="1.05"
                          />
                        )}
                      </g>
                    )}

                    {/* Amber compartment: clean empty white rectangle */}
                    {tr.amberBox && (
                      <g>
                        <rect
                          x={tr.amberBox.x1}
                          y={barTop + 0.6}
                          width={Math.max(0, tr.amberBox.x2 - tr.amberBox.x1)}
                          height={DS2_BAR_H - 1.2}
                          fill={isCritRun ? rowCritSolidBg : '#ffffff'}
                        />
                        <line
                          x1={tr.amberBox.x1}
                          y1={barTop}
                          x2={tr.amberBox.x1}
                          y2={barBot}
                          stroke="#000000"
                          strokeWidth="1.05"
                        />
                        {tr.amberBox.x2 < plotRight - 0.5 && (
                          <line
                            x1={tr.amberBox.x2}
                            y1={barTop}
                            x2={tr.amberBox.x2}
                            y2={barBot}
                            stroke="#000000"
                            strokeWidth="1.05"
                          />
                        )}
                      </g>
                    )}

                    {/* Trailing Delay / ECO / AR simplified uniformly to D (box D2 or exterior —D1 tick) */}
                    {tr.endDelayBox && (
                      <g>
                        <rect
                          x={tr.endDelayBox.x1}
                          y={barTop + 0.6}
                          width={Math.max(0, tr.endDelayBox.x2 - tr.endDelayBox.x1)}
                          height={DS2_BAR_H - 1.2}
                          fill={isCritRun ? rowCritSolidBg : '#ffffff'}
                        />
                        <line
                          x1={tr.endDelayBox.x1}
                          y1={barTop}
                          x2={tr.endDelayBox.x1}
                          y2={barBot}
                          stroke="#000000"
                          strokeWidth="1.05"
                        />
                        {tr.endDelayBox.x2 < plotRight - 0.5 && (
                          <line
                            x1={tr.endDelayBox.x2}
                            y1={barTop}
                            x2={tr.endDelayBox.x2}
                            y2={barBot}
                            stroke="#000000"
                            strokeWidth="1.05"
                          />
                        )}
                        {!tr.endDelayBox.outsideTick ? (
                          <text
                            x={(tr.endDelayBox.x1 + tr.endDelayBox.x2) / 2}
                            y={yMid + 3.2}
                            textAnchor="middle"
                            {...delayInsideFontProps(
                              tr.endDelayBox.x2 - tr.endDelayBox.x1,
                              tr.endDelayBox.label,
                            )}
                            fontWeight="600"
                            fill="#000000"
                          >
                            {tr.endDelayBox.label}
                          </text>
                        ) : tr.endDelayBox.x2 + 24 <= svgWidth - 2 ? (
                          <g>
                            <line
                              x1={(tr.endDelayBox.x1 + tr.endDelayBox.x2) / 2}
                              y1={yMid}
                              x2={tr.endDelayBox.x2 + 7}
                              y2={yMid}
                              stroke="#000000"
                              strokeWidth="0.95"
                            />
                            <text
                              x={tr.endDelayBox.x2 + 8.5}
                              y={yMid + 3.2}
                              textAnchor="start"
                              fontSize="9.2"
                              fontWeight="600"
                              fill="#000000"
                            >
                              {tr.endDelayBox.label}
                            </text>
                          </g>
                        ) : (
                          <g>
                            <line
                              x1={tr.endDelayBox.x1}
                              y1={yMid}
                              x2={tr.endDelayBox.x1 - 7}
                              y2={yMid}
                              stroke="#000000"
                              strokeWidth="0.95"
                            />
                            <text
                              x={tr.endDelayBox.x1 - 8.5}
                              y={yMid + 3.2}
                              textAnchor="end"
                              fontSize="9.2"
                              fontWeight="600"
                              fill="#000000"
                            >
                              {tr.endDelayBox.label}
                            </text>
                          </g>
                        )}
                      </g>
                    )}
                    {isCritRun && (
                      <g pointerEvents="none">
                        <line
                          x1={tr.xStart}
                          y1={barTop}
                          x2={tr.xEnd}
                          y2={barTop}
                          stroke={rowCritColor}
                          strokeWidth="2.1"
                        />
                        <line
                          x1={tr.xStart}
                          y1={barBot}
                          x2={tr.xEnd}
                          y2={barBot}
                          stroke={rowCritColor}
                          strokeWidth="2.1"
                        />
                        {!tr.continuesLeft && (
                          <line
                            x1={tr.xStart}
                            y1={barTop}
                            x2={tr.xStart}
                            y2={barBot}
                            stroke={rowCritColor}
                            strokeWidth="2.1"
                          />
                        )}
                        {!tr.continuesRight && (
                          <line
                            x1={tr.xEnd}
                            y1={barTop}
                            x2={tr.xEnd}
                            y2={barBot}
                            stroke={rowCritColor}
                            strokeWidth="2.1"
                          />
                        )}
                      </g>
                    )}
                  </g>
                  );
                })}
              </g>
            ) : (
              <g>
                {(row.pedRuns && row.pedRuns.length > 0
                  ? row.pedRuns
                  : ([
                      {
                        runIdx: 0,
                        stageIds: row.stageIds ?? [row.stageId],
                        startSec: row.stageStartSec,
                        endSec: row.stageEndSec,
                        xStart: DS2_PLOT_X,
                        xEnd: plotRight,
                        startDelayBox: row.startDelayBox,
                        sgBox: row.sgBox,
                        fgBox: row.fgBox,
                        endDelayBox: row.endDelayBox,
                      },
                    ] satisfies Ds2PedRunTrack[])
                ).map((tr) => {
                  const isCritRun =
                    isCritRow &&
                    (row.criticalStageIds && row.criticalStageIds.length > 0
                      ? tr.stageIds.some((sid) => row.criticalStageIds!.includes(sid))
                      : true);
                  const runFgChevron = tr.fgBox
                    ? buildDs2ChevronGeometry(tr.fgBox.x1, tr.fgBox.x2, barTop, barBot, row.fgSec)
                    : null;
                  return (
                    <g key={`${row.id}-ped-run-${tr.runIdx}`}>
                      {isCritRun && (
                        <rect
                          x={tr.xStart}
                          y={barTop}
                          width={Math.max(0, tr.xEnd - tr.xStart)}
                          height={DS2_BAR_H}
                          fill={rowCritTint}
                          fillOpacity="0.14"
                        />
                      )}
                      {/* Pedestrian Delay compartment (e.g., D2, D6, D7) */}
                      {tr.startDelayBox && (
                        <g>
                          {tr.startDelayBox.x1 > DS2_PLOT_X + 0.5 && (
                            <line
                              x1={tr.startDelayBox.x1}
                              y1={barTop}
                              x2={tr.startDelayBox.x1}
                              y2={barBot}
                              stroke="#000000"
                              strokeWidth="1.05"
                            />
                          )}
                          <line
                            x1={tr.startDelayBox.x2}
                            y1={barTop}
                            x2={tr.startDelayBox.x2}
                            y2={barBot}
                            stroke="#000000"
                            strokeWidth="1.05"
                          />
                          {!tr.startDelayBox.outsideTick ? (
                            <text
                              x={(tr.startDelayBox.x1 + tr.startDelayBox.x2) / 2}
                              y={yMid + 3.2}
                              textAnchor="middle"
                              {...delayInsideFontProps(
                                tr.startDelayBox.x2 - tr.startDelayBox.x1,
                                tr.startDelayBox.label,
                              )}
                              fontWeight="600"
                              fill="#000000"
                            >
                              {tr.startDelayBox.label}
                            </text>
                          ) : tr.startDelayBox.x1 - 22 >= DS2_PLOT_X ? (
                            <g>
                              <line
                                x1={(tr.startDelayBox.x1 + tr.startDelayBox.x2) / 2}
                                y1={yMid}
                                x2={tr.startDelayBox.x1 - 6}
                                y2={yMid}
                                stroke="#000000"
                                strokeWidth="0.95"
                              />
                              <text
                                x={tr.startDelayBox.x1 - 7.5}
                                y={yMid + 3.2}
                                textAnchor="end"
                                fontSize="9.2"
                                fontWeight="600"
                                fill="#000000"
                              >
                                {tr.startDelayBox.label}
                              </text>
                            </g>
                          ) : null}
                        </g>
                      )}

                      {/* Pedestrian Steady Green (SG): wide 45° diagonal hatch */}
                      {tr.sgBox && (
                        <g>
                          <rect
                            x={tr.sgBox.x1}
                            y={barTop}
                            width={Math.max(0, tr.sgBox.x2 - tr.sgBox.x1)}
                            height={DS2_BAR_H}
                            fill={`url(#${hatchId})`}
                          />
                          {!tr.continuesLeft && tr.sgBox.x1 > DS2_PLOT_X + 0.5 && (
                            <line
                              x1={tr.sgBox.x1}
                              y1={barTop}
                              x2={tr.sgBox.x1}
                              y2={barBot}
                              stroke="#000000"
                              strokeWidth="1.05"
                            />
                          )}
                          {!tr.continuesRight && tr.sgBox.x2 < plotRight - 0.5 && (
                            <line
                              x1={tr.sgBox.x2}
                              y1={barTop}
                              x2={tr.sgBox.x2}
                              y2={barBot}
                              stroke="#000000"
                              strokeWidth="1.05"
                            />
                          )}
                        </g>
                      )}

                      {/* Pedestrian Flashing Green (FG): wide 45° chevron wave + unboxed FG & sec */}
                      {tr.fgBox && runFgChevron && (
                        <g>
                          <rect
                            x={tr.fgBox.x1}
                            y={barTop + 0.6}
                            width={Math.max(0, tr.fgBox.x2 - tr.fgBox.x1)}
                            height={DS2_BAR_H - 1.2}
                            fill={isCritRun ? rowCritSolidBg : '#ffffff'}
                          />
                          <path
                            d={runFgChevron.path}
                            fill="none"
                            stroke="#000000"
                            strokeWidth="1"
                            strokeLinejoin="miter"
                            clipPath={`url(#clip-${uid}-${row.id}-run-${tr.runIdx})`}
                          />
                          {!(tr.continuesLeft && !tr.sgBox) && tr.fgBox.x1 > DS2_PLOT_X + 0.5 && (
                            <line
                              x1={tr.fgBox.x1}
                              y1={barTop}
                              x2={tr.fgBox.x1}
                              y2={barBot}
                              stroke="#000000"
                              strokeWidth="1.05"
                            />
                          )}
                          {!(tr.continuesRight && !tr.endDelayBox) && tr.fgBox.x2 < plotRight - 0.5 && (
                            <line
                              x1={tr.fgBox.x2}
                              y1={barTop}
                              x2={tr.fgBox.x2}
                              y2={barBot}
                              stroke="#000000"
                              strokeWidth="1.05"
                            />
                          )}
                          <text
                            x={runFgChevron.fgLabelX}
                            y={runFgChevron.fgLabelY}
                            textAnchor="middle"
                            fontSize={runFgChevron.showSecSeparately ? '9' : '8.2'}
                            fontWeight="700"
                            fill="#000000"
                            paintOrder="stroke"
                            stroke={isCritRun ? rowCritSolidBg : '#ffffff'}
                            strokeWidth="2.8"
                          >
                            {runFgChevron.showSecSeparately ? 'FG' : `FG${runFgChevron.secText}`}
                          </text>
                          {runFgChevron.showSecSeparately && (
                            <text
                              x={runFgChevron.secLabelX}
                              y={runFgChevron.secLabelY}
                              textAnchor="middle"
                              fontSize="9"
                              fontWeight="700"
                              fill="#000000"
                              paintOrder="stroke"
                              stroke={isCritRun ? rowCritSolidBg : '#ffffff'}
                              strokeWidth="2.8"
                            >
                              {runFgChevron.secText}
                            </text>
                          )}
                        </g>
                      )}

                      {/* Optional Trailing Delay / AR after Pedestrian FG */}
                      {tr.endDelayBox && (
                        <g>
                          <rect
                            x={tr.endDelayBox.x1}
                            y={barTop + 0.6}
                            width={Math.max(0, tr.endDelayBox.x2 - tr.endDelayBox.x1)}
                            height={DS2_BAR_H - 1.2}
                            fill={isCritRun ? rowCritSolidBg : '#ffffff'}
                          />
                          <line
                            x1={tr.endDelayBox.x1}
                            y1={barTop}
                            x2={tr.endDelayBox.x1}
                            y2={barBot}
                            stroke="#000000"
                            strokeWidth="1.05"
                          />
                          {tr.endDelayBox.x2 < plotRight - 0.5 && (
                            <line
                              x1={tr.endDelayBox.x2}
                              y1={barTop}
                              x2={tr.endDelayBox.x2}
                              y2={barBot}
                              stroke="#000000"
                              strokeWidth="1.05"
                            />
                          )}
                          {!tr.endDelayBox.outsideTick ? (
                            <text
                              x={(tr.endDelayBox.x1 + tr.endDelayBox.x2) / 2}
                              y={yMid + 3.2}
                              textAnchor="middle"
                              {...delayInsideFontProps(
                                tr.endDelayBox.x2 - tr.endDelayBox.x1,
                                tr.endDelayBox.label,
                              )}
                              fontWeight="600"
                              fill="#000000"
                            >
                              {tr.endDelayBox.label}
                            </text>
                          ) : tr.endDelayBox.x2 + 24 <= svgWidth - 2 ? (
                            <g>
                              <line
                                x1={(tr.endDelayBox.x1 + tr.endDelayBox.x2) / 2}
                                y1={yMid}
                                x2={tr.endDelayBox.x2 + 7}
                                y2={yMid}
                                stroke="#000000"
                                strokeWidth="0.95"
                              />
                              <text
                                x={tr.endDelayBox.x2 + 8.5}
                                y={yMid + 3.2}
                                textAnchor="start"
                                fontSize="9.2"
                                fontWeight="600"
                                fill="#000000"
                              >
                                {tr.endDelayBox.label}
                              </text>
                            </g>
                          ) : (
                            <g>
                              <line
                                x1={tr.endDelayBox.x1}
                                y1={yMid}
                                x2={tr.endDelayBox.x1 - 7}
                                y2={yMid}
                                stroke="#000000"
                                strokeWidth="0.95"
                              />
                              <text
                                x={tr.endDelayBox.x1 - 8.5}
                                y={yMid + 3.2}
                                textAnchor="end"
                                fontSize="9.2"
                                fontWeight="600"
                                fill="#000000"
                              >
                                {tr.endDelayBox.label}
                              </text>
                            </g>
                          )}
                        </g>
                      )}
                      {isCritRun && (
                        <g pointerEvents="none">
                          <line
                            x1={tr.xStart}
                            y1={barTop}
                            x2={tr.xEnd}
                            y2={barTop}
                            stroke={rowCritColor}
                            strokeWidth="2.1"
                          />
                          <line
                            x1={tr.xStart}
                            y1={barBot}
                            x2={tr.xEnd}
                            y2={barBot}
                            stroke={rowCritColor}
                            strokeWidth="2.1"
                          />
                          {!tr.continuesLeft && (
                            <line
                              x1={tr.xStart}
                              y1={barTop}
                              x2={tr.xStart}
                              y2={barBot}
                              stroke={rowCritColor}
                              strokeWidth="2.1"
                            />
                          )}
                          {!tr.continuesRight && (
                            <line
                              x1={tr.xEnd}
                              y1={barTop}
                              x2={tr.xEnd}
                              y2={barBot}
                              stroke={rowCritColor}
                              strokeWidth="2.1"
                            />
                          )}
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>
            )}
          </g>
        );
      })}

      {/* Subtle stage boundary alignment guides across tall multi-SG diagrams */}
      {rows.length >= 8 && (
        <g pointerEvents="none">
          {stageWindows.slice(1).map((sw, idx) => (
            <line
              key={`stg-guide-${sw.stageId}-${idx}`}
              x1={sw.xStart}
              y1={headerBottomY}
              x2={sw.xStart}
              y2={DS2_ROWS_Y + rows.length * DS2_ROW_PITCH - (DS2_ROW_PITCH - DS2_BAR_H)}
              stroke="#94a3b8"
              strokeWidth="0.75"
              strokeDasharray="2 3"
              opacity="0.48"
            />
          ))}
        </g>
      )}

      {/* Critical Path vertical handoff transitions between controlling stages */}
      {showCriticalPath && criticalTransitions.length > 0 && (
        <g pointerEvents="none">
          {criticalTransitions.map((t, tIdx) => {
            const tColor = t.isFloorLocked ? '#d97706' : '#dc2626';
            return (
              <g key={`crit-trans-${tIdx}`}>
                <line
                  x1={t.x}
                  y1={t.yFrom}
                  x2={t.x}
                  y2={t.yTo}
                  stroke={tColor}
                  strokeWidth="1.35"
                  strokeDasharray="3 2"
                />
                <circle
                  cx={t.x}
                  cy={t.yFrom}
                  r="2.4"
                  fill={tColor}
                  stroke="#ffffff"
                  strokeWidth="0.7"
                />
                <circle
                  cx={t.x}
                  cy={t.yTo}
                  r="2.4"
                  fill={tColor}
                  stroke="#ffffff"
                  strokeWidth="0.7"
                />
              </g>
            );
          })}
        </g>
      )}

      {/* Compact Signal Group Mapping Key below tracks */}
      <g>
        {keyLines.map((line, lIdx) => (
          <text
            key={`key-${lIdx}`}
            x={DS2_MARGIN_X + 2}
            y={keyY + 10 + lIdx * 14}
            fontSize="8.8"
            fontWeight="600"
            fill="#334155"
          >
            {line}
          </text>
        ))}
      </g>

      {/* Critical Path summary footer above LEGEND */}
      {showCriticalPath && criticalSummaryLines.length > 0 && (
        <g>
          <rect
            x={DS2_MARGIN_X + 2}
            y={criticalSummaryY + 2}
            width="8"
            height="8"
            rx="1.5"
            fill={hasCriticalFloorLock ? '#fef3c7' : '#fee2e2'}
            stroke={hasCriticalFloorLock ? '#d97706' : '#dc2626'}
            strokeWidth="1.3"
          />
          {criticalSummaryLines.map((line, cIdx) => (
            <text
              key={`crit-sum-${cIdx}`}
              x={DS2_MARGIN_X + 14}
              y={criticalSummaryY + 10 + cIdx * 14}
              fontSize="8.7"
              fontWeight="700"
              fill="#b91c1c"
            >
              {line}
            </text>
          ))}
        </g>
      )}

      {/* Authentic TPDM DS-2 Style Monochrome Full-Track LEGEND Box */}
      <g>
        <rect
          x={DS2_MARGIN_X}
          y={legendY}
          width={tableRight - DS2_MARGIN_X}
          height={DS2_LEGEND_H}
          fill="#ffffff"
          stroke="#000000"
          strokeWidth="1.15"
        />
        <line
          x1={DS2_MARGIN_X}
          y1={legInnerTop}
          x2={tableRight}
          y2={legInnerTop}
          stroke="#000000"
          strokeWidth="0.95"
        />
        <text
          x={(DS2_MARGIN_X + tableRight) / 2}
          y={legendY + 11.8}
          textAnchor="middle"
          fontSize="8.8"
          fontWeight="800"
          fill="#000000"
          letterSpacing="0.8"
        >
          LEGEND (ALL TIMING VALUES IN SECONDS)
        </text>

        <line
          x1={360}
          y1={legInnerTop}
          x2={360}
          y2={legendY + DS2_LEGEND_H}
          stroke="#000000"
          strokeWidth="0.95"
        />

        {/* LEFT: VEHICULAR PHASE full rectangular track strip */}
        <g>
          <text x={20} y={legInnerTop + 11} fontSize="8" fontWeight="800" fill="#000000">
            VEHICULAR PHASE
          </text>
          {/* Track outer box */}
          <rect
            x={24}
            y={legBarTop}
            width={324}
            height={legBarBot - legBarTop}
            fill="#ffffff"
            stroke="#000000"
            strokeWidth="1"
          />
          {/* Left Red region (24..124) */}
          <text x={74} y={legBarMid + 2.8} textAnchor="middle" fontSize="8" fontWeight="600" fill="#000000">
            Red
          </text>

          {/* Red/Amber [—] compartment (124..146 = 22px) */}
          <line x1={124} y1={legBarTop} x2={124} y2={legBarBot} stroke="#000000" strokeWidth="1" />
          <line x1={124} y1={legBarMid} x2={146} y2={legBarMid} stroke="#000000" strokeWidth="1" />
          <line x1={146} y1={legBarTop} x2={146} y2={legBarBot} stroke="#000000" strokeWidth="1" />
          <text x={135} y={legBarTop - 4} textAnchor="middle" fontSize="7.4" fontWeight="600" fill="#000000">
            Red/Amber
          </text>
          <text x={135} y={legBotLabelY} textAnchor="middle" fontSize="7.6" fontWeight="700" fill="#000000">
            2 Sec
          </text>

          {/* Wide 45° Green hatch compartment (146..234 = 88px) */}
          <rect
            x={146}
            y={legBarTop}
            width={88}
            height={legBarBot - legBarTop}
            fill={`url(#${hatchId})`}
          />
          <line x1={146} y1={legBarTop} x2={146} y2={legBarBot} stroke="#000000" strokeWidth="1" />
          <line x1={234} y1={legBarTop} x2={234} y2={legBarBot} stroke="#000000" strokeWidth="1" />
          <text
            x={190}
            y={legBarMid + 2.8}
            textAnchor="middle"
            fontSize="8.2"
            fontWeight="800"
            fill="#000000"
            paintOrder="stroke"
            stroke="#ffffff"
            strokeWidth="3.5"
          >
            Green
          </text>

          {/* Empty white Amber compartment (234..267 = 33px, exact 1.5x of R/A) */}
          <line x1={267} y1={legBarTop} x2={267} y2={legBarBot} stroke="#000000" strokeWidth="1" />
          <text x={250.5} y={legBarTop - 4} textAnchor="middle" fontSize="7.4" fontWeight="600" fill="#000000">
            Amber
          </text>
          <text x={250.5} y={legBotLabelY} textAnchor="middle" fontSize="7.6" fontWeight="700" fill="#000000">
            3 Sec
          </text>

          {/* Delay D sample (267..291) */}
          <line x1={291} y1={legBarTop} x2={291} y2={legBarBot} stroke="#000000" strokeWidth="1" />
          <text x={279} y={legBarMid + 2.8} textAnchor="middle" fontSize="8" fontWeight="700" fill="#000000">
            D
          </text>
          <text x={279} y={legBotLabelY} textAnchor="middle" fontSize="7.3" fontWeight="600" fill="#000000">
            Delay
          </text>

          {/* Right Red region (291..348) */}
          <text x={319.5} y={legBarMid + 2.8} textAnchor="middle" fontSize="8" fontWeight="600" fill="#000000">
            Red
          </text>
        </g>

        {/* RIGHT: PEDESTRIAN PHASE full rectangular track strip */}
        <g>
          <text x={368} y={legInnerTop + 11} fontSize="8" fontWeight="800" fill="#000000">
            PEDESTRIAN PHASE
          </text>
          {/* Track outer box */}
          <rect
            x={372}
            y={legBarTop}
            width={324}
            height={legBarBot - legBarTop}
            fill="#ffffff"
            stroke="#000000"
            strokeWidth="1"
          />
          {/* Red left (372..424) */}
          <text x={398} y={legBarMid + 2.8} textAnchor="middle" fontSize="8" fontWeight="600" fill="#000000">
            Red
          </text>

          {/* Delay D (424..456) */}
          <line x1={424} y1={legBarTop} x2={424} y2={legBarBot} stroke="#000000" strokeWidth="1" />
          <line x1={456} y1={legBarTop} x2={456} y2={legBarBot} stroke="#000000" strokeWidth="1" />
          <text x={440} y={legBarMid + 2.8} textAnchor="middle" fontSize="8" fontWeight="700" fill="#000000">
            D
          </text>
          <text x={440} y={legBotLabelY} textAnchor="middle" fontSize="7.3" fontWeight="600" fill="#000000">
            Delay
          </text>

          {/* Ped SG wide hatch (456..536) */}
          <rect
            x={456}
            y={legBarTop}
            width={80}
            height={legBarBot - legBarTop}
            fill={`url(#${hatchId})`}
          />
          <line x1={456} y1={legBarTop} x2={456} y2={legBarBot} stroke="#000000" strokeWidth="1" />
          <line x1={536} y1={legBarTop} x2={536} y2={legBarBot} stroke="#000000" strokeWidth="1" />
          <text
            x={496}
            y={legBarMid + 2.8}
            textAnchor="middle"
            fontSize="8"
            fontWeight="800"
            fill="#000000"
            paintOrder="stroke"
            stroke="#ffffff"
            strokeWidth="3.5"
          >
            Green
          </text>
          <text x={496} y={legBotLabelY} textAnchor="middle" fontSize="7.3" fontWeight="600" fill="#000000">
            SG
          </text>

          {/* Ped FG wide 45° chevrons (536..636) */}
          <path
            d={legFgChev.path}
            fill="none"
            stroke="#000000"
            strokeWidth="1"
            clipPath={`url(#clip-${uid}-leg-fg)`}
          />
          <line x1={636} y1={legBarTop} x2={636} y2={legBarBot} stroke="#000000" strokeWidth="1" />
          <text
            x={legFgChev.fgLabelX}
            y={legFgChev.fgLabelY}
            textAnchor="middle"
            fontSize="7.8"
            fontWeight="700"
            fill="#000000"
            paintOrder="stroke"
            stroke="#ffffff"
            strokeWidth="2.5"
          >
            FG
          </text>
          <text x={586} y={legBotLabelY} textAnchor="middle" fontSize="7.3" fontWeight="600" fill="#000000">
            Flashing Green
          </text>

          {/* Red right (636..696) */}
          <text x={666} y={legBarMid + 2.8} textAnchor="middle" fontSize="8" fontWeight="600" fill="#000000">
            Red
          </text>
        </g>
      </g>
    </svg>
  );
}

export function CycleTimingBar({
  scenario,
  result,
  lang,
  title,
  compact = false,
  printSizeMm,
}: CycleTimingBarProps) {
  const [hoveredRow, setHoveredRow] = useState<Ds2SignalRow | null>(null);
  const [expanded, setExpanded] = useState<boolean>(false);
  const [showCriticalPath, setShowCriticalPath] = useState<boolean>(true);
  const inlineSvgRef = useRef<SVGSVGElement | null>(null);
  const modalSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const model = useMemo(
    () => buildCycleTimingModel(scenario, result),
    [scenario, result],
  );

  if (scenario.cycleTimeSec <= 0 || scenario.stages.length === 0) {
    return (
      <div
        className="svg-box"
        style={{
          padding: '14px 12px',
          fontSize: 12,
          color: 'var(--ink-muted)',
          textAlign: 'center',
        }}
      >
        {lang === 'zh'
          ? '請先於「步驟 2」設定週期時間 (C) 及燈期，即顯示 DS2 燈期時序圖'
          : 'Set Cycle Time (C) and signal stages in Step 2 to generate the DS2 Cycle Time Diagram'}
      </div>
    );
  }

  const handleDownloadPng = async (fromModal: boolean) => {
    const svgEl = fromModal ? modalSvgRef.current : inlineSvgRef.current;
    if (!svgEl) return;
    const baseName = (scenario.name || 'cycle_timing')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    await exportDs2SvgToPng(svgEl, {
      filename: `${baseName || 'cycle'}_ds2_timing_diagram.png`,
      width: model.svgWidth,
      height: model.svgHeight,
      title: title || scenario.name,
      subtitle: `C = ${result.cycleTimeSec}s · Sum(G+Int/Ped) = ${result.allocatedCycleSumSec}s · Loss L = ${result.lostTimeSec}s`,
      scale: 2.5,
    });
  };

  const renderToolbar = (inModal: boolean) => (
    <div className="diagram-toolbar">
      <div className="diagram-filter-group">
        <span
          className={`badge tabular-nums ${result.cycleBalanced ? 'badge-green' : 'badge-red'}`}
          style={{ fontSize: 11.5 }}
        >
          {lang === 'zh' ? '週期閉合' : 'Cycle'}: {result.allocatedCycleSumSec}s / {result.cycleTimeSec}s{' '}
          {result.cycleBalanced ? '✓' : '⚠'}
        </span>
        <span className="badge badge-muted tabular-nums" style={{ fontSize: 11.5 }}>
          L = {result.lostTimeSec}s
        </span>
      </div>

      <div className="diagram-action-group">
        <button
          type="button"
          className="btn btn-sm"
          style={
            showCriticalPath
              ? {
                  borderColor: '#fca5a5',
                  background: '#fef2f2',
                  color: '#b91c1c',
                  fontWeight: 700,
                }
              : undefined
          }
          aria-pressed={showCriticalPath}
          onClick={() => setShowCriticalPath((prev) => !prev)}
          title={
            lang === 'zh'
              ? '顯示或隱藏關鍵路徑 (Critical Path)；匯出純黑白 PNG 前可先關閉'
              : 'Toggle Critical Path highlight (turn off before exporting monochrome PNG)'
          }
        >
          <Route size={13} />
          {lang === 'zh' ? '關鍵路徑' : 'Critical Path'}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => handleDownloadPng(inModal)}
          title={lang === 'zh' ? '匯出黑白 DS2 高解析度 PNG 圖表' : 'Export monochrome DS2 PNG'}
        >
          <Download size={13} />
          {lang === 'zh' ? '匯出 PNG' : 'PNG'}
        </button>
        {!inModal && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setExpanded(true)}
            title={lang === 'zh' ? '放大檢視 DS2 時序圖' : 'Expand DS2 Cycle Time Diagram'}
          >
            <Maximize2 size={13} />
            {lang === 'zh' ? '放大' : 'Expand'}
          </button>
        )}
      </div>
    </div>
  );

  const renderHoverTooltip = () => {
    if (!hoveredRow) return null;
    const totalI = hoveredRow.isAllCycle
      ? 0
      : hoveredRow.rcIntergreenSec ??
        hoveredRow.redAmberSec +
          hoveredRow.amberSec +
          hoveredRow.startDelaySec +
          hoveredRow.trailingDelaySec;
    const arrowBadgeLabel =
      hoveredRow.signalType === 'filter-early'
        ? lang === 'zh'
          ? '濾行箭咀'
          : 'Filter Arrow'
        : hoveredRow.signalType === 'indicative-eco'
          ? lang === 'zh'
            ? '指示箭咀'
            : 'Indicative Arrow'
          : null;
    const stageDisplay = hoveredRow.isAllCycle
      ? lang === 'zh'
        ? '全週期連續綠燈 (ALL)'
        : 'All Stages (Continuous)'
      : `Stages ${hoveredRow.runStageLabel || hoveredRow.stageIds.join('+')}`;

    const rawRuns =
      hoveredRow.kind === 'vehicle'
        ? (hoveredRow.vehicleRuns ?? [])
        : (hoveredRow.pedRuns ?? []);
    const orderedRuns = [...rawRuns].sort((a, b) => {
      if (Boolean(a.continuesRight) !== Boolean(b.continuesRight)) return a.continuesRight ? -1 : 1;
      return a.startSec - b.startSec;
    });
    const timeWindowStr = hoveredRow.isAllCycle
      ? `0s–${result.cycleTimeSec}s`
      : orderedRuns.length > 0
        ? orderedRuns
            .map((r) => `${Math.round(r.startSec * 10) / 10}s–${Math.round(r.endSec * 10) / 10}s`)
            .join(', ')
        : `${Math.round(hoveredRow.stageStartSec * 10) / 10}s–${Math.round(hoveredRow.stageEndSec * 10) / 10}s`;

    return (
      <div className="diagram-hover-card" role="status">
        <div className="diagram-hover-head">
          <span
            className="diagram-hover-dot"
            style={{
              backgroundColor: hoveredRow.isCritical
                ? hoveredRow.criticalIsFloorLocked
                  ? '#d97706'
                  : '#dc2626'
                : '#000000',
            }}
          />
          <strong>
            {hoveredRow.sgCode}: {hoveredRow.phaseName}
          </strong>
          <span className="diagram-hover-turn">{stageDisplay}</span>
          {arrowBadgeLabel && (
            <span className="badge badge-info" style={{ padding: '1px 6px', fontSize: 10.5 }}>
              {arrowBadgeLabel}
            </span>
          )}
          <span className="badge badge-muted tabular-nums" style={{ padding: '1px 6px', fontSize: 10.5 }}>
            t = {timeWindowStr}
          </span>
          {hoveredRow.offsetSec !== 0 && (
            <span className="badge badge-navy" style={{ padding: '1px 6px', fontSize: 10.5 }}>
              D{Math.abs(hoveredRow.offsetSec)} ({hoveredRow.offsetSec > 0 ? `+${hoveredRow.offsetSec}` : hoveredRow.offsetSec}s)
            </span>
          )}
          {hoveredRow.isCritical && (
            <span
              className="badge tabular-nums"
              style={{
                padding: '1px 6px',
                fontSize: 10.5,
                background: hoveredRow.criticalIsFloorLocked ? '#fef3c7' : '#fee2e2',
                color: hoveredRow.criticalIsFloorLocked ? '#b45309' : '#b91c1c',
                border: `1px solid ${hoveredRow.criticalIsFloorLocked ? '#fcd34d' : '#fca5a5'}`,
                fontWeight: 700,
              }}
            >
              ★ Critical Path{hoveredRow.criticalDetail ? ` · ${hoveredRow.criticalDetail}` : ''}
            </span>
          )}
        </div>
        {hoveredRow.kind === 'vehicle' ? (
          <div className="diagram-hover-lanes" style={{ marginTop: 4, borderTop: 'none', paddingTop: 0 }}>
            <div className="diagram-hover-lane-row tabular-nums">
              <span>
                {lang === 'zh' ? '車道' : 'Lanes'}: <strong>{hoveredRow.laneTags || '--'}</strong>
              </span>
              {hoveredRow.isAllCycle ? (
                <>
                  <span>
                    G=<strong>{hoveredRow.actualGreenSec}s</strong> (g={hoveredRow.effectiveGreenSec}s)
                  </span>
                  <span>{lang === 'zh' ? '全週期無轉燈 (I=0s)' : 'Continuous Green (I=0s)'}</span>
                </>
              ) : hoveredRow.signalType === 'filter-early' ||
                hoveredRow.signalType === 'indicative-eco' ? (
                <>
                  <span>LS={hoveredRow.startDelaySec}s</span>
                  <span>R/A=0s ({lang === 'zh' ? '無紅黃燈' : 'None'})</span>
                  <span>
                    {lang === 'zh' ? '箭咀綠燈' : 'Arrow Green'}=
                    <strong>{hoveredRow.actualGreenSec}s</strong>
                  </span>
                  <span>
                    Amber=0s (
                    {hoveredRow.signalType === 'filter-early'
                      ? lang === 'zh'
                        ? '銜接全綠'
                        : 'Terminated by Full Green'
                      : lang === 'zh'
                        ? '隨主燈轉黃結束（對頭早截保底）'
                        : 'Terminated at host Amber (opposing ECO)'}
                    )
                  </span>
                  <span>
                    RC I=<strong>{totalI}s</strong>
                  </span>
                </>
              ) : (
                <>
                  <span>LS={hoveredRow.startDelaySec}s</span>
                  <span>R/A={hoveredRow.redAmberSec}s</span>
                  <span>
                    G=<strong>{hoveredRow.actualGreenSec}s</strong> (g={hoveredRow.effectiveGreenSec}s)
                  </span>
                  <span>Amber={hoveredRow.amberSec}s</span>
                  <span>ECO={hoveredRow.trailingDelaySec}s</span>
                  <span>I=<strong>{totalI}s</strong></span>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="diagram-hover-lanes" style={{ marginTop: 4, borderTop: 'none', paddingTop: 0 }}>
            <div className="diagram-hover-lane-row tabular-nums">
              <span>Delay = <strong>{hoveredRow.startDelaySec}s</strong></span>
              <span>SG = <strong>{hoveredRow.sgSec}s</strong></span>
              <span>FG = <strong>{hoveredRow.fgSec}s</strong></span>
              {hoveredRow.trailingDelaySec > 0 && (
                <span>AR = <strong>{hoveredRow.trailingDelaySec}s</strong></span>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div>
      {!compact && renderToolbar(false)}

      <div className="svg-box" style={{ position: 'relative', background: '#ffffff' }}>
        <Ds2CycleSvg
          svgRef={inlineSvgRef}
          model={model}
          cycleTimeSec={result.cycleTimeSec}
          hoveredRowId={hoveredRow?.id ?? null}
          onHoverRow={compact ? () => {} : setHoveredRow}
          showCriticalPath={showCriticalPath}
          printSizeMm={printSizeMm}
        />
        {!compact && renderHoverTooltip()}
      </div>

      {/* Fullscreen Lightbox Modal (portaled to document.body above sticky chrome) */}
      {!compact &&
        expanded &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="modal-backdrop no-print"
            role="dialog"
            aria-modal="true"
            aria-label={title || (lang === 'zh' ? 'DS2 燈期時序圖大圖檢視' : 'Expanded DS2 Cycle Time Diagram')}
            onClick={() => setExpanded(false)}
          >
            <div
              className="modal-panel diagram-modal-panel"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: 'var(--ink-primary)' }}>
                    {title || (lang === 'zh' ? 'DS2 燈期時序圖 Cycle Time Diagram' : 'DS2 Cycle Time Diagram')}
                  </h3>
                  <span className="badge badge-muted tabular-nums">
                    C = {result.cycleTimeSec}s · L = {result.lostTimeSec}s
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setExpanded(false)}
                  aria-label={lang === 'zh' ? '關閉時序大圖檢視' : 'Close expanded timing diagram'}
                >
                  <X size={15} />
                  {lang === 'zh' ? '關閉' : 'Close'}
                </button>
              </div>
              <div className="modal-body" style={{ padding: '14px 18px' }}>
                {renderToolbar(true)}
                <div className="svg-box" style={{ position: 'relative', background: '#ffffff' }}>
                  <Ds2CycleSvg
                    svgRef={modalSvgRef}
                    model={model}
                    cycleTimeSec={result.cycleTimeSec}
                    hoveredRowId={hoveredRow?.id ?? null}
                    onHoverRow={setHoveredRow}
                    showCriticalPath={showCriticalPath}
                    maxSvgHeight="72vh"
                  />
                  {renderHoverTooltip()}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
