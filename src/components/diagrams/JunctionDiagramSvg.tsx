import { Download, Maximize2, Pencil, X } from 'lucide-react';
import { Suspense, lazy, useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { getLaneStageIds } from '../../engine/stageTiming';
import type {
  Language,
  ScenarioData,
  ScenarioDiagramLayout,
  ScenarioResult,
  TurningType,
} from '../../types/rc';
import { exportSvgToPng } from './exportDiagramPng';
import {
  buildJunctionGeometry,
  CANVAS_H,
  CANVAS_W,
  type JunctionGeometry,
  type MovementGeometry,
} from './junctionGeometry';

const JunctionLayoutEditorModal = lazy(() =>
  import('./JunctionLayoutEditorModal').then((m) => ({
    default: m.JunctionLayoutEditorModal,
  })),
);

export interface JunctionDiagramSvgProps {
  scenario: ScenarioData;
  result: ScenarioResult;
  lang: Language;
  title?: string;
  selectedArmId?: string;
  onSelectArm?: (armId: string) => void;
  onUpdateLayout?: (layout: ScenarioDiagramLayout, syncAllScenarios: boolean) => void;
  scenarioCount?: number;
  compact?: boolean;
  printSizeMm?: { widthMm: number; heightMm: number };
}

interface MovementVisualState {
  color: string;
  opacity: number;
  activeInStage: boolean;
  maxX: number;
  matchedLanes: Array<{
    laneId: string;
    label: string;
    stageId: string;
    revisedSatFlow: number;
    y: number;
    degreeOfSaturation: number;
    queueLenM: number;
  }>;
}

function getMovementVisualState(
  mv: MovementGeometry,
  scenario: ScenarioData,
  result: ScenarioResult,
  stageFilter: string | null,
): MovementVisualState {
  const matchingLaneGroups = scenario.laneGroups.filter(
    (lg) => lg.armId === mv.armId && lg.allowedTurns.includes(mv.turn),
  );

  const matchedLanes = matchingLaneGroups.map((lg) => {
    const lr = result.laneResults.find((r) => r.laneId === lg.id);
    const stageIds =
      lr?.stageIds && lr.stageIds.length > 0 ? lr.stageIds : getLaneStageIds(lg, scenario);
    return {
      laneId: lg.id,
      label: lg.label,
      stageId: stageIds.join('+'),
      revisedSatFlow: lr?.revisedSatFlow ?? 0,
      y: lr?.y ?? 0,
      degreeOfSaturation: lr?.degreeOfSaturation ?? 0,
      queueLenM: lr?.activeQueueLenM ?? 0,
    };
  });

  if (matchingLaneGroups.length === 0) {
    return {
      color: '#64748b',
      opacity: stageFilter ? 0.16 : 0.78,
      activeInStage: false,
      maxX: 0,
      matchedLanes,
    };
  }

  const activeInStage =
    stageFilter === null ||
    matchingLaneGroups.some((lg) => getLaneStageIds(lg, scenario).includes(stageFilter));

  const maxX = matchedLanes.reduce((m, l) => Math.max(m, l.degreeOfSaturation), 0);

  let color = '#15803d'; // X <= 0.90 green
  if (maxX >= 1.0) color = '#c52828'; // X >= 1.0 overloaded red
  else if (maxX > 0.9) color = '#c26d0b'; // 0.90 < X < 1.0 amber

  return {
    color,
    opacity: activeInStage ? 1 : 0.14,
    activeInStage,
    maxX,
    matchedLanes,
  };
}

function turnLabelText(turn: TurningType, lang: Language): string {
  if (lang === 'zh') {
    if (turn === 'L') return '左轉 Left';
    if (turn === 'R') return '右轉 Right';
    return '直行 Straight';
  }
  if (turn === 'L') return 'Left Turn';
  if (turn === 'R') return 'Right Turn';
  return 'Through / Straight';
}

interface DiagramCanvasProps {
  svgRef?: RefObject<SVGSVGElement | null>;
  geometry: JunctionGeometry;
  scenario: ScenarioData;
  result: ScenarioResult;
  lang: Language;
  stageFilter: string | null;
  isPedStageActive: boolean;
  selectedArmId?: string;
  hoveredKey: string | null;
  onHoverChange: (mv: MovementGeometry | null) => void;
  onSelectArm?: (armId: string) => void;
  maxSvgHeight?: string;
  compact?: boolean;
  printSizeMm?: { widthMm: number; heightMm: number };
}

function DiagramCanvas({
  svgRef,
  geometry,
  scenario,
  result,
  lang,
  stageFilter,
  isPedStageActive,
  selectedArmId,
  hoveredKey,
  onHoverChange,
  onSelectArm,
  maxSvgHeight,
  compact = false,
  printSizeMm,
}: DiagramCanvasProps) {
  const gridPatternId = `eng-grid-${useId().replace(/:/g, '')}`;
  const movementVisuals = useMemo(() => {
    const map = new Map<string, MovementVisualState>();
    for (const armLayout of geometry.armLayouts) {
      for (const mv of armLayout.movements) {
        const key = `${mv.armId}::${mv.movementId}::${mv.movementIndex}`;
        map.set(key, getMovementVisualState(mv, scenario, result, stageFilter));
      }
    }
    return map;
  }, [geometry, scenario, result, stageFilter]);

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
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
      aria-label={lang === 'zh' ? '路口車流流向示意圖' : 'Junction Turning Flow Diagram'}
    >
      <defs>
        <pattern id={gridPatternId} width="24" height="24" patternUnits="userSpaceOnUse">
          <path
            d="M 24 0 L 0 0 0 24"
            fill="none"
            stroke="#eef2f6"
            strokeWidth="0.7"
          />
        </pattern>
      </defs>

      {/* Crisp engineering canvas background */}
      <rect x="0" y="0" width={CANVAS_W} height={CANVAS_H} fill="#fcfdff" />
      <rect x="0" y="0" width={CANVAS_W} height={CANVAS_H} fill={`url(#${gridPatternId})`} />

      {/* Optional DS-1 Reference Underlay Image in Custom Mode */}
      {geometry.mode === 'custom' &&
        scenario.diagramLayout?.underlay &&
        (!compact || scenario.diagramLayout.underlay.showInExport) && (
          <image
            data-diagram-underlay="true"
            href={scenario.diagramLayout.underlay.dataUrl}
            x={scenario.diagramLayout.underlay.x}
            y={scenario.diagramLayout.underlay.y}
            width={scenario.diagramLayout.underlay.width}
            height={scenario.diagramLayout.underlay.height}
            opacity={scenario.diagramLayout.underlay.opacity}
            preserveAspectRatio="none"
            pointerEvents="none"
          />
        )}

      {/* Unified Seamless Road Carriageway + Rounded Kerbs (Auto Mode) */}
      <g>
        {geometry.roadFillPath && (
          <path d={geometry.roadFillPath} fill="#eaf0f7" stroke="none" />
        )}
        {geometry.kerbStrokePaths.map((d, idx) => (
          <path
            key={`kerb-${idx}`}
            d={d}
            fill="none"
            stroke="#8fa0b5"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </g>

      {/* Road Dividers, Stop Bars, Exit Chevrons, and Optional Pedestrian Zebra */}
      <g>
        {geometry.armMarkings.map((am) => (
          <g key={`mk-${am.dir}`}>
            {am.dividerLine && (
              <line
                x1={am.dividerLine.x1}
                y1={am.dividerLine.y1}
                x2={am.dividerLine.x2}
                y2={am.dividerLine.y2}
                stroke="#94a3b8"
                strokeWidth="1.35"
                strokeDasharray="6 5"
              />
            )}
            {am.stopBar && (
              <line
                x1={am.stopBar.x1}
                y1={am.stopBar.y1}
                x2={am.stopBar.x2}
                y2={am.stopBar.y2}
                stroke="#334155"
                strokeWidth="2.8"
                strokeLinecap="butt"
              />
            )}
            {am.exitChevronPath && (
              <path
                d={am.exitChevronPath}
                fill="none"
                stroke="#94a3b8"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {isPedStageActive &&
              am.pedZebraLines.map((zl, zIdx) => (
                <line
                  key={`ped-${am.dir}-${zIdx}`}
                  x1={zl.x1}
                  y1={zl.y1}
                  x2={zl.x2}
                  y2={zl.y2}
                  stroke="#0b7285"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  opacity="0.88"
                />
              ))}
          </g>
        ))}
      </g>

      {/* Custom Stop Bars (Under Arrows) */}
      {geometry.mode === 'custom' && (
        <g>
          {geometry.customStopBars.map((sb) => {
            const isSel = selectedArmId === sb.armId;
            return (
              <line
                key={`csb-${sb.armId}`}
                x1={sb.x1}
                y1={sb.y1}
                x2={sb.x2}
                y2={sb.y2}
                stroke={isSel ? '#1b4d7e' : '#334155'}
                strokeWidth={isSel ? '3.4' : '2.8'}
                strokeLinecap="round"
                style={{ cursor: onSelectArm ? 'pointer' : 'default' }}
                onClick={() => onSelectArm?.(sb.armId)}
              />
            );
          })}
        </g>
      )}

      {/* Compact North Compass Rose (top-left) */}
      <g transform="translate(34, 34)">
        <circle cx="0" cy="0" r="18" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
        <polygon points="0,-12 4.5,3 0,0 -4.5,3" fill="#1b4d7e" />
        <polygon points="0,12 4.5,3 0,0 -4.5,3" fill="#cbd5e1" />
        <text
          x="0"
          y="-13"
          dy="26.5"
          textAnchor="middle"
          fontSize="8.5"
          fontWeight="800"
          fill="#334155"
        >
          N
        </text>
      </g>

      {/* White Casing Halo Under-Layer for Clean Arrow Crossings */}
      <g pointerEvents="none">
        {geometry.armLayouts.flatMap((armLayout) =>
          armLayout.movements.map((mv) => {
            const key = `${mv.armId}::${mv.movementId}::${mv.movementIndex}`;
            const st = movementVisuals.get(key)!;
            return (
              <path
                key={`halo-${key}`}
                d={mv.arrowPath}
                fill="none"
                stroke="#ffffff"
                strokeWidth={mv.strokeWidth + 2.4}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={st.opacity > 0.5 ? 0.85 : 0.25}
              />
            );
          }),
        )}
      </g>

      {/* Turning Movement Arrows & Crisp Custom Polygon Arrowheads */}
      <g>
        {geometry.armLayouts.flatMap((armLayout) =>
          armLayout.movements.map((mv) => {
            const key = `${mv.armId}::${mv.movementId}::${mv.movementIndex}`;
            const st = movementVisuals.get(key)!;
            const isHovered = hoveredKey === key;
            const effectiveOpacity =
              hoveredKey === null ? st.opacity : isHovered ? 1 : Math.min(st.opacity, 0.32);

            return (
              <g
                key={`arrow-${key}`}
                opacity={effectiveOpacity}
                style={{ cursor: 'pointer', transition: 'opacity 120ms ease' }}
                onMouseEnter={() => onHoverChange(mv)}
                onMouseLeave={() => onHoverChange(null)}
                onClick={() => onSelectArm?.(mv.armId)}
              >
                {/* Wide invisible hit target for easy hover */}
                <path
                  d={mv.arrowPath}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={Math.max(12, mv.strokeWidth + 8)}
                />
                <path
                  d={mv.arrowPath}
                  fill="none"
                  stroke={st.color}
                  strokeWidth={isHovered ? mv.strokeWidth + 1.1 : mv.strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polygon
                  points={mv.arrowHeadPoints}
                  fill={st.color}
                  stroke={isHovered ? '#ffffff' : 'none'}
                  strokeWidth={isHovered ? 0.8 : 0}
                />
              </g>
            );
          }),
        )}
      </g>

      {/* Tail Approach SG Number Badges (Above Arrows for Crisp Legibility) */}
      {geometry.mode === 'custom' && (
        <g>
          {geometry.customStopBars.map((sb) => {
            const isSel = selectedArmId === sb.armId;
            const badgeCenter = {
              x: sb.tailCenter.x - sb.travelVec.x * 11,
              y: sb.tailCenter.y - sb.travelVec.y * 11,
            };
            return (
              <g
                key={`csb-badge-${sb.armId}`}
                style={{ cursor: onSelectArm ? 'pointer' : 'default' }}
                onClick={() => onSelectArm?.(sb.armId)}
              >
                <circle
                  cx={badgeCenter.x}
                  cy={badgeCenter.y}
                  r={7}
                  fill={isSel ? '#1b4d7e' : '#ffffff'}
                  stroke={isSel ? '#1b4d7e' : '#64748b'}
                  strokeWidth="1.2"
                />
                <text
                  x={badgeCenter.x}
                  y={badgeCenter.y + 3}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="800"
                  fill={isSel ? '#ffffff' : '#1e293b'}
                >
                  {sb.shortCode}
                </text>
              </g>
            );
          })}
        </g>
      )}

      {/* Outer Leader Ticks, Flow Callout Pills, & Approach Header Cards (Zero Overlap) */}
      <g>
        {geometry.armLayouts.map((armLayout) => {
          const isSelected = selectedArmId === armLayout.armId;
          const { headerBox, nameLines, totalFlow, arm } = armLayout;

          return (
            <g key={`callout-${armLayout.armId}`}>
              {/* Movement Leader Lines & Outer Flow Pills */}
              {armLayout.movements.map((mv) => {
                const key = `${mv.armId}::${mv.movementId}::${mv.movementIndex}`;
                const st = movementVisuals.get(key)!;
                const isHovered = hoveredKey === key;
                const effectiveOpacity =
                  hoveredKey === null ? st.opacity : isHovered ? 1 : Math.min(st.opacity, 0.35);
                const { x, y, w, h } = mv.pillBox;
                const flowStr = Math.round(mv.flowPcu).toLocaleString();

                return (
                  <g
                    key={`pill-${key}`}
                    opacity={effectiveOpacity}
                    style={{ cursor: 'pointer', transition: 'opacity 120ms ease' }}
                    onMouseEnter={() => onHoverChange(mv)}
                    onMouseLeave={() => onHoverChange(null)}
                    onClick={() => onSelectArm?.(mv.armId)}
                  >
                    <path
                      d={mv.leaderPath}
                      fill="none"
                      stroke={st.color}
                      strokeWidth={isHovered ? 1.8 : 1.15}
                      strokeDasharray={isHovered ? undefined : '2.5 2'}
                      opacity={0.78}
                    />
                    <circle cx={mv.startPt.x} cy={mv.startPt.y} r={2.3} fill={st.color} />
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={6}
                      fill={isHovered ? '#f8fbff' : '#ffffff'}
                      stroke={st.color}
                      strokeWidth={isHovered ? 2 : 1.3}
                    />
                    <circle cx={x + 10} cy={y + h / 2} r={3.4} fill={st.color} />
                    <text
                      x={x + 17}
                      y={y + h / 2 + 3.8}
                      fontSize={w < 76 ? 10 : 11}
                      fontWeight="700"
                      fill="#1e293b"
                    >
                      {mv.movementId}
                      <tspan fill="#94a3b8" fontWeight="500">
                        {' · '}
                      </tspan>
                      <tspan fill={st.color} fontFamily="JetBrains Mono, Consolas, monospace">
                        {flowStr}
                      </tspan>
                    </text>
                  </g>
                );
              })}

              {/* Approach Arm Header Card (Number + Full Wrapped Name + Total Demand) */}
              <g
                style={{ cursor: onSelectArm ? 'pointer' : 'default' }}
                onClick={() => onSelectArm?.(arm.id)}
              >
                <rect
                  x={headerBox.x}
                  y={headerBox.y}
                  width={headerBox.w}
                  height={headerBox.h}
                  rx={8}
                  fill={isSelected ? '#eff6ff' : '#ffffff'}
                  stroke={isSelected ? '#1b4d7e' : '#94a3b8'}
                  strokeWidth={isSelected ? 2 : 1.3}
                />
                {/* Short code badge */}
                <rect
                  x={headerBox.x + 7}
                  y={headerBox.y + 7}
                  width={20}
                  height={18}
                  rx={4.5}
                  fill={isSelected ? '#1b4d7e' : '#334155'}
                />
                <text
                  x={headerBox.x + 17}
                  y={headerBox.y + 19.5}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="800"
                  fill="#ffffff"
                >
                  {arm.shortCode}
                </text>

                {/* Wrapped Approach Road Name */}
                {nameLines.map((line, lineIdx) => (
                  <text
                    key={`name-${lineIdx}`}
                    x={headerBox.x + 33}
                    y={headerBox.y + 15.5 + lineIdx * (headerBox.w < 160 ? 11.5 : 13)}
                    fontSize={headerBox.w < 160 ? 9.8 : 11}
                    fontWeight="700"
                    fill="#0f172a"
                  >
                    {line}
                  </text>
                ))}

                {/* Total Flow Sigma on right if 1 line, or bottom-right */}
                <text
                  x={headerBox.x + headerBox.w - 8}
                  y={headerBox.y + headerBox.h - 6.5}
                  textAnchor="end"
                  fontSize="9.5"
                  fontWeight="700"
                  fill="#475569"
                  fontFamily="JetBrains Mono, Consolas, monospace"
                >
                  Σ {Math.round(totalFlow).toLocaleString()}
                </text>
              </g>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

export function JunctionDiagramSvg({
  scenario,
  result,
  lang,
  title,
  selectedArmId,
  onSelectArm,
  onUpdateLayout,
  scenarioCount = 1,
  compact = false,
  printSizeMm,
}: JunctionDiagramSvgProps) {
  const [stageFilter, setStageFilter] = useState<string | null>(null);
  const [hoveredMv, setHoveredMv] = useState<MovementGeometry | null>(null);
  const [expanded, setExpanded] = useState<boolean>(false);
  const [editingLayout, setEditingLayout] = useState<boolean>(false);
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

  const geometry = useMemo(() => buildJunctionGeometry(scenario), [scenario]);

  if (scenario.arms.length === 0) {
    return (
      <div
        className="svg-box"
        style={{
          padding: '34px 16px',
          textAlign: 'center',
          fontSize: 12.5,
          color: 'var(--ink-muted)',
        }}
      >
        {lang === 'zh'
          ? '尚未新增來車方向，請於「步驟 1B」點擊「+ 新增來車方向」以繪製路口圖。'
          : 'No approaches added yet. Click "+ Add Approach Arm" in Step 1B to draw the junction diagram.'}
      </div>
    );
  }

  const activeStageObj = stageFilter
    ? scenario.stages.find((s) => s.id === stageFilter) ?? null
    : null;
  const isPedStageActive = activeStageObj?.type === 'pedestrian';

  const hasDuplicateDir =
    new Set(scenario.arms.map((a) => a.direction)).size < scenario.arms.length;
  const showComplexLayoutHint =
    !compact &&
    geometry.mode === 'auto' &&
    Boolean(onUpdateLayout) &&
    (scenario.arms.length > 4 || hasDuplicateDir);

  const hoveredKey = hoveredMv
    ? `${hoveredMv.armId}::${hoveredMv.movementId}::${hoveredMv.movementIndex}`
    : null;

  const hoveredVisual = hoveredMv
    ? getMovementVisualState(hoveredMv, scenario, result, stageFilter)
    : null;

  const hasValidRc = result.laneResults.length > 0 && result.cycleTimeSec > 0;
  const subtitleForExport = hasValidRc
    ? `C = ${result.cycleTimeSec}s · Sum(y) = ${result.sumY.toFixed(3)} · R.C.(C) = ${result.rcCyclePct.toFixed(1)}% · Max X = ${result.maxDegreeOfSaturation.toFixed(3)}`
    : `${scenario.arms.length} arms · ${scenario.name}`;

  const handleDownloadPng = async (fromModal: boolean) => {
    const svgEl = fromModal ? modalSvgRef.current : inlineSvgRef.current;
    if (!svgEl) return;
    const baseName = (scenario.name || 'junction_flow')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    await exportSvgToPng(svgEl, {
      filename: `${baseName || 'junction'}_flow_diagram.png`,
      title: title || scenario.name,
      subtitle: subtitleForExport,
      scale: 2.5,
      excludeUnderlay: Boolean(
        scenario.diagramLayout?.underlay && !scenario.diagramLayout.underlay.showInExport,
      ),
    });
  };

  const renderToolbar = (inModal: boolean) => (
    <div className="diagram-toolbar">
      <div className="diagram-filter-group">
        <button
          type="button"
          className={`turn-chip ${stageFilter === null ? 'active' : ''}`}
          onClick={() => setStageFilter(null)}
        >
          {lang === 'zh' ? '全部流向' : 'All'}
        </button>
        {scenario.stages.map((st) => (
          <button
            key={st.id}
            type="button"
            className={`turn-chip ${stageFilter === st.id ? 'active' : ''}`}
            onClick={() => setStageFilter(st.id)}
          >
            {st.id} {st.type === 'pedestrian' ? '(Ped)' : ''}
          </button>
        ))}
      </div>

      <div className="diagram-action-group">
        {onUpdateLayout && (
          <button
            type="button"
            className={`btn btn-sm ${geometry.mode === 'custom' ? 'btn-primary' : ''}`}
            onClick={() => {
              if (inModal) setExpanded(false);
              setEditingLayout(true);
            }}
            title={
              lang === 'zh'
                ? '開啟版面編輯器：自由拖拉路臂停止線、旋轉方向、彎位與上傳 DS-1 對位底圖'
                : 'Edit Diagram Layout: drag arms, angles, curves, and optional DS-1 underlay'
            }
          >
            <Pencil size={12.5} />
            {lang === 'zh' ? '編輯版面' : 'Edit Layout'}
            {geometry.mode === 'custom' && (
              <span
                style={{
                  marginLeft: 2,
                  fontSize: 10,
                  padding: '0 4px',
                  borderRadius: 4,
                  background: 'rgba(255,255,255,0.22)',
                }}
              >
                {lang === 'zh' ? '自訂' : 'Custom'}
              </span>
            )}
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => handleDownloadPng(inModal)}
          title={lang === 'zh' ? '匯出高解析度 PNG 圖片' : 'Export high-resolution PNG'}
        >
          <Download size={13} />
          {lang === 'zh' ? '匯出 PNG' : 'PNG'}
        </button>
        {!inModal && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setExpanded(true)}
            title={lang === 'zh' ? '放大檢視大圖' : 'Expand Diagram'}
          >
            <Maximize2 size={13} />
            {lang === 'zh' ? '放大' : 'Expand'}
          </button>
        )}
      </div>
    </div>
  );

  const renderHoverTooltip = () => {
    if (!hoveredMv || !hoveredVisual) return null;
    return (
      <div className="diagram-hover-card" role="status">
        <div className="diagram-hover-head">
          <span
            className="diagram-hover-dot"
            style={{ backgroundColor: hoveredVisual.color }}
          />
          <strong>{hoveredMv.movementId}</strong>
          <span className="diagram-hover-turn">{turnLabelText(hoveredMv.turn, lang)}</span>
          <span className="diagram-hover-q tabular-nums">
            q = {Math.round(hoveredMv.flowPcu).toLocaleString()} pcu/h
          </span>
        </div>
        <div className="diagram-hover-arm">
          {hoveredMv.armShortCode}: {hoveredMv.armName}
        </div>
        {hoveredVisual.matchedLanes.length === 0 ? (
          <div className="diagram-hover-empty">
            {lang === 'zh'
              ? '尚未指派至行車線組（請於步驟 3 設定）'
              : 'Not assigned to a lane group yet (Step 3)'}
          </div>
        ) : (
          <div className="diagram-hover-lanes">
            {hoveredVisual.matchedLanes.map((l) => (
              <div key={l.laneId} className="diagram-hover-lane-row tabular-nums">
                <span>
                  <strong>{l.label}</strong> (St.{l.stageId})
                </span>
                <span>S={Math.round(l.revisedSatFlow)}</span>
                <span>y={l.y.toFixed(3)}</span>
                <span style={{ fontWeight: 700, color: hoveredVisual.color }}>
                  X={l.degreeOfSaturation.toFixed(3)}
                </span>
                <span>Q={l.queueLenM.toFixed(0)}m</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderLegend = () => (
    <div
      className="diagram-legend"
      style={
        printSizeMm
          ? { maxWidth: `${printSizeMm.widthMm.toFixed(1)}mm`, margin: '3px auto 0' }
          : undefined
      }
    >
      <div className="diagram-legend-items">
        <span className="diagram-legend-item">
          <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" style={{ flexShrink: 0 }}>
            <circle cx="4" cy="4" r="3.5" fill="#15803d" />
          </svg>
          <span>X ≤ 0.90</span>
        </span>
        <span className="diagram-legend-item">
          <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" style={{ flexShrink: 0 }}>
            <circle cx="4" cy="4" r="3.5" fill="#c26d0b" />
          </svg>
          <span>0.90–0.99</span>
        </span>
        <span className="diagram-legend-item">
          <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" style={{ flexShrink: 0 }}>
            <circle cx="4" cy="4" r="3.5" fill="#c52828" />
          </svg>
          <span>X ≥ 1.0</span>
        </span>
        <span className="diagram-legend-item">
          <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true" style={{ flexShrink: 0 }}>
            <circle cx="4" cy="4" r="3.5" fill="#64748b" />
          </svg>
          <span>{lang === 'zh' ? '未指派 / 非本燈期' : 'Unassigned'}</span>
        </span>
      </div>
      <span className="diagram-legend-note">
        {compact
          ? lang === 'zh'
            ? '箭咀粗細 ∝ 車流量'
            : 'Width ∝ Flow'
          : lang === 'zh'
            ? '箭咀粗細 ∝ 車流量 · 懸停檢視 S / y / X'
            : 'Width ∝ Flow · Hover for S / y / X'}
      </span>
    </div>
  );

  return (
    <div>
      {!compact && renderToolbar(false)}

      <div className="svg-box" style={{ position: 'relative' }}>
        <DiagramCanvas
          svgRef={inlineSvgRef}
          geometry={geometry}
          scenario={scenario}
          result={result}
          lang={lang}
          stageFilter={stageFilter}
          isPedStageActive={isPedStageActive}
          selectedArmId={selectedArmId}
          hoveredKey={hoveredKey}
          onHoverChange={compact ? () => {} : setHoveredMv}
          onSelectArm={compact ? undefined : onSelectArm}
          compact={compact}
          printSizeMm={printSizeMm}
        />
        {!compact && renderHoverTooltip()}
      </div>

      {renderLegend()}

      {showComplexLayoutHint && (
        <div
          style={{
            marginTop: 6,
            padding: '6px 9px',
            borderRadius: 6,
            background: '#f8fafc',
            border: '1px dashed var(--border-strong)',
            fontSize: 11,
            color: 'var(--ink-secondary)',
          }}
        >
          {lang === 'zh'
            ? '提示：此路口有多條路臂或同向支路，可點擊「編輯版面」自由拖拉路臂與箭咀位置（MOC 亦會同步更新）。'
            : 'Tip: Complex/multi-arm junction detected — click "Edit Layout" to arrange arms & arrows freely (MOC syncs automatically).'}
        </div>
      )}

      {/* Fullscreen Lightbox Modal (portaled to document.body above sticky chrome) */}
      {!compact &&
        expanded &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="modal-backdrop no-print"
            role="dialog"
            aria-modal="true"
            aria-label={title || (lang === 'zh' ? '路口流向示意圖大圖檢視' : 'Expanded Junction Flow Diagram')}
            onClick={() => setExpanded(false)}
          >
            <div
              className="modal-panel diagram-modal-panel"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: 'var(--ink-primary)' }}>
                    {title || (lang === 'zh' ? '路口流向示意圖 Junction Flow Diagram' : 'Junction Flow Diagram')}
                  </h3>
                  {hasValidRc && (
                    <span
                      className={`badge tabular-nums ${
                        result.rcCyclePct < 0
                          ? 'badge-red'
                          : result.rcCyclePct < 10
                            ? 'badge-amber'
                            : 'badge-green'
                      }`}
                    >
                      R.C.(C) = {result.rcCyclePct.toFixed(1)}% · Max X ={' '}
                      {result.maxDegreeOfSaturation.toFixed(3)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setExpanded(false)}
                  aria-label={lang === 'zh' ? '關閉大圖檢視' : 'Close expanded diagram'}
                >
                  <X size={15} />
                  {lang === 'zh' ? '關閉' : 'Close'}
                </button>
              </div>
              <div className="modal-body" style={{ padding: '14px 18px' }}>
                {renderToolbar(true)}
                <div className="svg-box" style={{ position: 'relative' }}>
                  <DiagramCanvas
                    svgRef={modalSvgRef}
                    geometry={geometry}
                    scenario={scenario}
                    result={result}
                    lang={lang}
                    stageFilter={stageFilter}
                    isPedStageActive={isPedStageActive}
                    selectedArmId={selectedArmId}
                    hoveredKey={hoveredKey}
                    onHoverChange={setHoveredMv}
                    onSelectArm={onSelectArm}
                    maxSvgHeight="70vh"
                    compact={false}
                  />
                  {renderHoverTooltip()}
                </div>
                {renderLegend()}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Custom Drag Layout Editor Modal */}
      {!compact && onUpdateLayout && editingLayout && (
        <Suspense fallback={null}>
          <JunctionLayoutEditorModal
            open={editingLayout}
            scenario={scenario}
            result={result}
            lang={lang}
            title={title}
            scenarioCount={scenarioCount}
            onSave={onUpdateLayout}
            onClose={() => setEditingLayout(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
