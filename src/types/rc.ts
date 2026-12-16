export type Language = 'zh' | 'en';

export type JunctionTemplate = 't-junction' | 'crossroad' | 'custom' | 'j3101' | 'j1361';

export type CompassDir = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export type TurningType = 'L' | 'S' | 'R';

export type MovementSignalType = 'standard' | 'filter-early' | 'indicative-eco';

export type NearsideType = 'none' | 'N' | 'NN';

export interface MovementDemand {
  id: string;
  sgCode?: string;
  turn: TurningType;
  flowPcu: number;
  label?: string;
  stageIds?: string[];
  signalType?: MovementSignalType;
  filterStageIds?: string[];
  lsSec?: number;
  ecoSec?: number;
}

export interface ApproachArm {
  id: string;
  name: string;
  shortCode: string;
  direction: CompassDir;
  movements: MovementDemand[];
}

export interface SignalStage {
  id: string;
  label: string;
  type: 'vehicle' | 'pedestrian';
  intergreenSec: number;
  startDelaySec?: number;
  redAmberSec?: number;
  amberSec?: number;
  endDelaySec?: number;
  pedSgSec: number;
  pedFgSec: number;
  manualGreenSec?: number;
}

export interface LaneGroup {
  id: string;
  armId: string;
  label: string;
  stageId: string;
  stageIds?: string[];
  laneWidthM: number;
  numLanes: number;
  turningRadiusM: number;
  opposing: boolean;
  nearside: NearsideType;
  uphillGradientPct: number;
  flareLengthM: number;
  shareEffectPcu: number;
  shareEffectNote?: string;
  allowedTurns: TurningType[];
  flowLeft: number;
  flowStraight: number;
  flowRight: number;
  flowLocked?: boolean;
  greenOffsetSec: number;
  manualGreenSec?: number;
}

export interface PedestrianCrossing {
  id: string;
  sgCode?: string;
  name: string;
  stageId: string;
  stageIds?: string[];
  startDelaySec?: number;
  endDelaySec?: number;
  crossingWidthM: number;
  hasRefuge: boolean;
  refugeWidthM: number;
  walkingSpeedMs: 1.2 | 0.9;
  lateralWidthM: number;
  pedFlowPph?: number;
  providedSgSec: number;
  providedFgSec: number;
}

export interface TpdmAdvancedOptions {
  enableGradient: boolean;
  enablePedestrianCheck: boolean;
  enableDetailedPedPhases?: boolean;
  enforceMinStageGreens?: boolean;
  minVehicleActualGreenSec?: number;
  filterArrowDeductRedAmber?: boolean;
  enableCustomCmax: boolean;
  cMaxSec: number;
  enableCustomPcuFactor: boolean;
  pcuFactor: number;
  akcelikFlowPeriodHr: number;
  autoBalanceFlows?: boolean;
  autoBalanceInteger?: boolean;
}

export interface ProjectMeta {
  jcnNo: string;
  jcnName: string;
  preparedBy: string;
  dateStr: string;
  isNewJunction: boolean;
}

export interface DiagramPoint {
  x: number;
  y: number;
}

export interface CustomArmLayout {
  stopLine: DiagramPoint;
  /** Direction vehicles travel across the stop line, in SVG degrees (0 = East, 90 = South, -90 = North, 180 = West) */
  travelAngleDeg: number;
  tailLength?: number;
  stopLineWidth?: number;
  headerPos: DiagramPoint;
}

export interface CustomMovementLayout {
  ctrlPt: DiagramPoint;
  exitTip: DiagramPoint;
  pillPos: DiagramPoint;
}

export interface DiagramUnderlayConfig {
  dataUrl: string;
  opacity: number;
  x: number;
  y: number;
  width: number;
  height: number;
  showInExport: boolean;
}

export interface ScenarioDiagramLayout {
  mode: 'auto' | 'custom';
  arms: Record<string, CustomArmLayout>;
  movements: Record<string, CustomMovementLayout>;
  underlay?: DiagramUnderlayConfig;
}

export interface ScenarioData {
  id: string;
  name: string;
  template: JunctionTemplate;
  cycleTimeSec: number;
  arms: ApproachArm[];
  stages: SignalStage[];
  laneGroups: LaneGroup[];
  pedestrianCrossings: PedestrianCrossing[];
  advancedOptions: TpdmAdvancedOptions;
  diagramLayout?: ScenarioDiagramLayout;
  notes?: string;
}

export interface RcProject {
  id: string;
  meta: ProjectMeta;
  scenarios: ScenarioData[];
  activeScenarioId: string;
  updatedAt: string;
}

export interface LaneResult {
  laneId: string;
  armId: string;
  stageId: string;
  stageIds?: string[];
  intergreenSec?: number;
  label: string;
  straightAheadSatFlow: number;
  gradientDeduction: number;
  nearsideDeduction: number;
  opposingDeduction: number;
  flareCapPcu: number | null;
  flareExceeded: boolean;
  totalFlow: number;
  turningProportion: number;
  satFlow: number;
  revisedSatFlow: number;
  y: number;
  isCriticalInStage: boolean;
  requiredGreenSec: number;
  effectiveGreenSec: number;
  actualGreenSec: number;
  degreeOfSaturation: number;
  delayModelUsed: 'webster' | 'akcelik';
  websterDelaySec: number;
  websterAvgQueueVeh: number;
  websterQueueLenM: number;
  akcelikDelaySec: number;
  akcelikOverflowVeh: number;
  akcelikAvgQueueVeh: number;
  akcelikQueueLenM: number;
  activeDelaySec: number;
  activeAvgQueueVeh: number;
  activeQueueLenM: number;
}

export interface StageResult {
  stageId: string;
  label: string;
  type: 'vehicle' | 'pedestrian';
  intergreenTotalSec: number;
  controllingIntergreenSec?: number;
  controlledByPedSg?: string;
  criticalY: number;
  requiredGreenSec: number;
  autoEffectiveGreenSec: number;
  effectiveGreenSec: number;
  actualGreenSec: number;
  isManualGreen: boolean;
  stageWindowSec?: number;
  criticalLaneLabel?: string;
  governedBy?: string;
  isFloorLocked?: boolean;
}

export interface PedestrianResult {
  crossingId: string;
  sgCode?: string;
  name: string;
  stageLabel?: string;
  reqFgSec: number;
  reqSgSec: number;
  reqTotalSec: number;
  providedSgSec?: number;
  providedFgSec?: number;
  actualSgSec?: number;
  availableWindowSec?: number;
  minRequiredWindowSec?: number;
  windowAdequate?: boolean;
  providedTotalSec: number;
  timingAdequate: boolean;
  crossingCapacityPph: number;
  capacityAdequate: boolean;
  isCriticalStage: boolean;
}

export interface EngineeringAlert {
  id: string;
  severity: 'error' | 'warning' | 'info';
  code: string;
  messageZh: string;
  messageEn: string;
  clauseRef?: string;
}

export interface ArmFlowBalance {
  armId: string;
  armName: string;
  demandLeft: number;
  demandStraight: number;
  demandRight: number;
  assignedLeft: number;
  assignedStraight: number;
  assignedRight: number;
  maxY: number;
  minY: number;
  ySpread: number;
  balanced: boolean;
}

export interface CriticalPathEdgeSummary {
  stageIds: string[];
  laneIds: string[];
  laneLabel: string;
  pedCrossingIds?: string[];
  y: number;
  intergreenSec: number;
  lostTimeSec: number;
  isPed: boolean;
  isFloorLocked?: boolean;
  governedBy?: string;
}

export interface ScenarioResult {
  numVehicleStages: number;
  cycleTimeSec: number;
  sumY: number;
  totalIntergreenAndPedSec: number;
  lostTimeSec: number;
  totalFlowPcu: number;
  totalDemandPcu: number;
  coSec: number;
  cmSec: number;
  cpSec: number;
  cMaxSec: number;
  yUlt: number;
  rcUltPct: number;
  yMax: number;
  rcCyclePct: number;
  xOptimum: number;
  pcuFactorUsed: number;
  allocatedCycleSumSec: number;
  cycleBalanced: boolean;
  maxDegreeOfSaturation: number;
  laneResults: LaneResult[];
  stageResults: StageResult[];
  pedestrianResults: PedestrianResult[];
  armBalances: ArmFlowBalance[];
  alerts: EngineeringAlert[];
  criticalPath?: CriticalPathEdgeSummary[];
}
