import type {
  ApproachArm,
  CompassDir,
  LaneGroup,
  Language,
  MovementDemand,
  MovementSignalType,
  NearsideType,
  PedestrianCrossing,
  RcProject,
  ScenarioData,
  SignalStage,
  TurningType,
} from '../types/rc';
import {
  getStageDisplayIntergreen,
  groupConsecutiveStageRuns,
  HK_AMBER_SEC,
  HK_BASE_INTERGREEN_SEC,
  HK_RED_AMBER_SEC,
  resolveControllingPedStageDuration,
  sortStageIds,
} from './stageTiming';

export type QuickSkeletonPresetId =
  | 't-2veh'
  | 't-2veh-ped'
  | 'x-2veh'
  | 'x-3veh-ped'
  | 'custom';

export interface QuickLaneDraft {
  id: string;
  allowedTurns: TurningType[];
  numLanes: number;
  laneWidthM: number;
  nearside: NearsideType;
}

export interface QuickArmDraft {
  id: string;
  direction: CompassDir;
  enabled: boolean;
  name: string;
  customNameEdited: boolean;
  defaultWidthM: number;
  defaultRadiusM: number;
  lanes: QuickLaneDraft[];
}

export interface QuickMovementDraft {
  armId: string;
  turn: TurningType;
  sgCode: string;
  stageIds: string[];
  signalType: MovementSignalType;
  filterStageIds: string[];
  lsSec: number;
  ecoSec: number;
  opposingOverride?: boolean;
}

export interface QuickPedCrossingDraft {
  id: string;
  sgCode: string;
  name: string;
  stageIds: string[];
  startDelaySec: number;
  providedSgSec: number;
  providedFgSec: number;
  endDelaySec: number;
  crossingWidthM: number;
}

export interface QuickJunctionDraft {
  presetId: QuickSkeletonPresetId;
  jcnNo: string;
  jcnName: string;
  scenarioName: string;
  cycleTimeSec: number;
  isNewJunction: boolean;
  vehicleStageCount: number;
  hasPedStage: boolean;
  pedStagePos: number;
  simplePed: {
    startDelaySec: number;
    providedSgSec: number;
    providedFgSec: number;
    endDelaySec: number;
  };
  useDetailedPed: boolean;
  pedCrossings: QuickPedCrossingDraft[];
  arms: QuickArmDraft[];
  movements: QuickMovementDraft[];
}

export interface CompassArmMeta {
  opposite: CompassDir;
  travelCode: string;
  labelEn: string;
  labelZh: string;
  shortLabelEn: string;
  shortLabelZh: string;
  defaultRoadEn: string;
  defaultRoadZh: string;
  isDiagonal: boolean;
}

export const COMPASS_ORDER: CompassDir[] = ['W', 'E', 'N', 'S', 'NW', 'NE', 'SW', 'SE'];

export const COMPASS_ARM_META: Record<CompassDir, CompassArmMeta> = {
  W: {
    opposite: 'E',
    travelCode: 'EB',
    labelEn: 'From West (→ EB)',
    labelZh: '西面來車 (東行 EB)',
    shortLabelEn: 'West → EB',
    shortLabelZh: '西來 東行',
    defaultRoadEn: 'Main Rd (EB)',
    defaultRoadZh: '主路 (東行)',
    isDiagonal: false,
  },
  E: {
    opposite: 'W',
    travelCode: 'WB',
    labelEn: 'From East (← WB)',
    labelZh: '東面來車 (西行 WB)',
    shortLabelEn: 'East ← WB',
    shortLabelZh: '東來 西行',
    defaultRoadEn: 'Main Rd (WB)',
    defaultRoadZh: '主路 (西行)',
    isDiagonal: false,
  },
  N: {
    opposite: 'S',
    travelCode: 'SB',
    labelEn: 'From North (↓ SB)',
    labelZh: '北面來車 (南行 SB)',
    shortLabelEn: 'North ↓ SB',
    shortLabelZh: '北來 南行',
    defaultRoadEn: 'Side / Cross Rd (SB)',
    defaultRoadZh: '支路 / 橫街 (南行)',
    isDiagonal: false,
  },
  S: {
    opposite: 'N',
    travelCode: 'NB',
    labelEn: 'From South (↑ NB)',
    labelZh: '南面來車 (北行 NB)',
    shortLabelEn: 'South ↑ NB',
    shortLabelZh: '南來 北行',
    defaultRoadEn: 'Side / Cross Rd (NB)',
    defaultRoadZh: '支路 / 橫街 (北行)',
    isDiagonal: false,
  },
  NW: {
    opposite: 'SE',
    travelCode: 'SEB',
    labelEn: 'From NW (↘ SEB)',
    labelZh: '西北來車 (東南行)',
    shortLabelEn: 'NW ↘ SEB',
    shortLabelZh: '西北來',
    defaultRoadEn: 'Diagonal Rd (SEB)',
    defaultRoadZh: '斜路 (東南行)',
    isDiagonal: true,
  },
  NE: {
    opposite: 'SW',
    travelCode: 'SWB',
    labelEn: 'From NE (↙ SWB)',
    labelZh: '東北來車 (西南行)',
    shortLabelEn: 'NE ↙ SWB',
    shortLabelZh: '東北來',
    defaultRoadEn: 'Diagonal Rd (SWB)',
    defaultRoadZh: '斜路 (西南行)',
    isDiagonal: true,
  },
  SW: {
    opposite: 'NE',
    travelCode: 'NEB',
    labelEn: 'From SW (↗ NEB)',
    labelZh: '西南來車 (東北行)',
    shortLabelEn: 'SW ↗ NEB',
    shortLabelZh: '西南來',
    defaultRoadEn: 'Diagonal Rd (NEB)',
    defaultRoadZh: '斜路 (東北行)',
    isDiagonal: true,
  },
  SE: {
    opposite: 'NW',
    travelCode: 'NWB',
    labelEn: 'From SE (↖ NWB)',
    labelZh: '東南來車 (西北行)',
    shortLabelEn: 'SE ↖ NWB',
    shortLabelZh: '東南來',
    defaultRoadEn: 'Diagonal Rd (NWB)',
    defaultRoadZh: '斜路 (西北行)',
    isDiagonal: true,
  },
};

export interface LaneTurnOption {
  key: string;
  turns: TurningType[];
  label: string;
  hkCode: string;
  titleEn: string;
  titleZh: string;
}

export const LANE_TURN_OPTIONS: LaneTurnOption[] = [
  { key: 'L', turns: ['L'], label: 'L', hkCode: '1019', titleEn: 'Turn Left (1019)', titleZh: '左轉 (1019)' },
  { key: 'LS', turns: ['L', 'S'], label: 'L+S', hkCode: '1027', titleEn: 'Straight & Left (1027)', titleZh: '直去及左轉 (1027)' },
  { key: 'S', turns: ['S'], label: 'S', hkCode: '1017', titleEn: 'Straight Ahead (1017)', titleZh: '直去 (1017)' },
  { key: 'SR', turns: ['S', 'R'], label: 'S+R', hkCode: '1025', titleEn: 'Straight & Right (1025)', titleZh: '直去及右轉 (1025)' },
  { key: 'R', turns: ['R'], label: 'R', hkCode: '1021', titleEn: 'Turn Right (1021)', titleZh: '右轉 (1021)' },
  { key: 'LSR', turns: ['L', 'S', 'R'], label: 'All', hkCode: '1029', titleEn: 'Straight, Left & Right (1029)', titleZh: '直去、左轉及右轉 (1029)' },
  { key: 'LR', turns: ['L', 'R'], label: 'L+R', hkCode: '1023', titleEn: 'Left & Right (1023)', titleZh: '左轉及右轉 (1023)' },
];

export function getHkRoadArrowCode(turns: TurningType[]): string {
  const key = normalizeTurns(turns).join('');
  return LANE_TURN_OPTIONS.find((o) => o.key === key)?.hkCode ?? '1017';
}

export interface QuickSkeletonPresetInfo {
  id: QuickSkeletonPresetId;
  titleEn: string;
  titleZh: string;
  descEn: string;
  descZh: string;
}

export const QUICK_SKELETON_PRESETS: QuickSkeletonPresetInfo[] = [
  {
    id: 't-2veh-ped',
    titleEn: 'T-Junction (2 Veh + Ped)',
    titleZh: 'T 字路口 (2 車期 + 行人期)',
    descEn: '3 arms (W/E/S) · Stages A, B + Stage C Ped',
    descZh: '3 條路臂 (西/東/南) · A/B 車期 + C 行人期',
  },
  {
    id: 't-2veh',
    titleEn: 'T-Junction (2 Veh)',
    titleZh: 'T 字路口 (2 車期)',
    descEn: '3 arms (W/E/S) · Stages A, B',
    descZh: '3 條路臂 (西/東/南) · A/B 兩組車期',
  },
  {
    id: 'x-2veh',
    titleEn: 'Crossroad (2 Veh)',
    titleZh: '十字路口 (2 車期)',
    descEn: '4 arms (W/E/N/S) · Main A, Cross B',
    descZh: '4 條路臂 (西/東/北/南) · 主路 A / 橫路 B',
  },
  {
    id: 'x-3veh-ped',
    titleEn: 'Crossroad (3 Veh + Ped)',
    titleZh: '十字路口 (3 車期 + 行人期)',
    descEn: '4 arms · Main S/L (A), Right Turn (B), Cross (C), Ped (D)',
    descZh: '4 條路臂 · 直左(A) / 右轉保護(B) / 橫路(C) / 行人(D)',
  },
  {
    id: 'custom',
    titleEn: 'Custom',
    titleZh: '自訂架構',
    descEn: 'Start clean and pick arms, lanes & stages freely',
    descZh: '自行決定來車臂、行車線與燈期順序',
  },
];

const TURN_ORDER: TurningType[] = ['L', 'S', 'R'];

let localCounter = 1;
export function nextQuickLaneId(prefix = 'ql'): string {
  localCounter = (localCounter + 1) % 100000;
  return `${prefix}-${Date.now().toString(36)}-${localCounter.toString(36)}`;
}

export function normalizeTurns(turns: TurningType[]): TurningType[] {
  const set = new Set(turns);
  return TURN_ORDER.filter((t) => set.has(t));
}

export function turnOptionKey(turns: TurningType[]): string {
  return normalizeTurns(turns).join('');
}

export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function buildDraftStages(
  draft: Pick<QuickJunctionDraft, 'vehicleStageCount' | 'hasPedStage' | 'pedStagePos' | 'simplePed'>,
): SignalStage[] {
  const vehCount = clamp(Math.round(draft.vehicleStageCount || 2), 1, 6);
  const totalCount = vehCount + (draft.hasPedStage ? 1 : 0);
  const pedIdx = draft.hasPedStage ? clamp(Math.round(draft.pedStagePos ?? vehCount), 0, vehCount) : -1;

  const startDelaySec = Math.max(0, Math.round(draft.simplePed?.startDelaySec ?? 6));
  const pedSgSec = Math.max(0, Math.round(draft.simplePed?.providedSgSec ?? 5));
  const pedFgSec = Math.max(0, Math.round(draft.simplePed?.providedFgSec ?? 12));
  const endDelaySec = Math.max(0, Math.round(draft.simplePed?.endDelaySec ?? 0));

  const stages: SignalStage[] = [];
  for (let i = 0; i < totalCount; i++) {
    const id = String.fromCharCode(65 + i);
    if (i === pedIdx) {
      stages.push({
        id,
        label: `Stage ${id} (Ped)`,
        type: 'pedestrian',
        intergreenSec: startDelaySec + endDelaySec,
        startDelaySec,
        redAmberSec: 0,
        amberSec: 0,
        endDelaySec,
        pedSgSec,
        pedFgSec,
      });
    } else {
      stages.push({
        id,
        label: `Stage ${id}`,
        type: 'vehicle',
        intergreenSec: HK_BASE_INTERGREEN_SEC,
        startDelaySec: 0,
        redAmberSec: HK_RED_AMBER_SEC,
        amberSec: HK_AMBER_SEC,
        endDelaySec: 0,
        pedSgSec: 0,
        pedFgSec: 0,
      });
    }
  }
  return stages;
}

export function deriveArmTurns(arm: QuickArmDraft): TurningType[] {
  const set = new Set<TurningType>();
  for (const lane of arm.lanes) {
    for (const t of lane.allowedTurns) {
      set.add(t);
    }
  }
  return TURN_ORDER.filter((t) => set.has(t));
}

export function formatArmMovementId(
  armShortCode: string,
  mvIdx: number,
  totalMovementsOnArm: number,
): string {
  if (totalMovementsOnArm <= 1) return armShortCode;
  return `${armShortCode}${String.fromCharCode(97 + mvIdx)}`;
}

export function syncQuickDraftState(draft: QuickJunctionDraft): QuickJunctionDraft {
  const stages = buildDraftStages(draft);
  const vehStages = stages.filter((s) => s.type === 'vehicle');
  const vehStageIds = vehStages.map((s) => s.id);
  const vehStageSet = new Set(vehStageIds);
  const firstVehId = vehStageIds[0] ?? 'A';
  const pedStage = stages.find((s) => s.type === 'pedestrian');
  const allStageIds = stages.map((s) => s.id);
  const allStageSet = new Set(allStageIds);

  const existingByKey = new Map<string, QuickMovementDraft>();
  for (const mv of draft.movements) {
    existingByKey.set(`${mv.armId}::${mv.turn}`, mv);
  }

  const enabledArms = draft.arms.filter((a) => a.enabled);
  const nextMovements: QuickMovementDraft[] = [];

  const usedSgCodes = new Set<string>();
  const survivingByArm = new Map<string, QuickMovementDraft[]>();
  for (const arm of enabledArms) {
    const turns = deriveArmTurns(arm);
    const survivingOnArm = turns
      .map((t) => existingByKey.get(`${arm.id}::${t}`))
      .filter((x): x is QuickMovementDraft => Boolean(x));
    survivingByArm.set(arm.id, survivingOnArm);
    if (survivingOnArm.length > 0 && survivingOnArm[0].sgCode.trim()) {
      usedSgCodes.add(survivingOnArm[0].sgCode.trim());
    }
  }

  const allocateNextFreeSg = (): string => {
    let n = 1;
    while (usedSgCodes.has(String(n))) n += 1;
    const code = String(n);
    usedSgCodes.add(code);
    return code;
  };

  enabledArms.forEach((arm) => {
    const turns = deriveArmTurns(arm);
    const survivingOnArm = survivingByArm.get(arm.id) ?? [];
    const armFallbackStages = survivingOnArm[0]?.stageIds.filter((id) => vehStageSet.has(id)) ?? [];
    const fallbackStageIds = armFallbackStages.length > 0 ? armFallbackStages : [firstVehId];
    const armFallbackSg =
      survivingOnArm.length > 0 && survivingOnArm[0].sgCode.trim()
        ? survivingOnArm[0].sgCode.trim()
        : allocateNextFreeSg();

    for (const turn of turns) {
      const prev = existingByKey.get(`${arm.id}::${turn}`);
      if (prev) {
        const filteredStages = sortStageIds(
          prev.stageIds.filter((id) => vehStageSet.has(id)),
          stages,
          false,
        );
        const stageIds = filteredStages.length > 0 ? filteredStages : fallbackStageIds;
        const allowedSet = new Set(stageIds);
        const signalType: MovementSignalType = prev.signalType ?? 'standard';
        let filterStageIds: string[] = [];
        if (signalType === 'filter-early') {
          const validFilter = sortStageIds(
            (prev.filterStageIds ?? []).filter((id) => allowedSet.has(id)),
            stages,
            false,
          );
          if (validFilter.length > 0) {
            filterStageIds = validFilter;
          } else {
            const runs = groupConsecutiveStageRuns(stageIds, stages);
            filterStageIds =
              runs.length === 1 && runs[0].stageIds.length >= 2
                ? [runs[0].stageIds[0]]
                : [stageIds[0]];
          }
        }
        nextMovements.push({
          ...prev,
          sgCode: prev.sgCode || armFallbackSg,
          stageIds,
          signalType,
          filterStageIds,
          lsSec: Math.max(0, Math.round(prev.lsSec || 0)),
          ecoSec: Math.max(0, Math.round(prev.ecoSec || 0)),
        });
      } else {
        nextMovements.push({
          armId: arm.id,
          turn,
          sgCode: armFallbackSg,
          stageIds: fallbackStageIds,
          signalType: 'standard',
          filterStageIds: [],
          lsSec: 0,
          ecoSec: 0,
        });
      }
    }
  });

  // Preserve movements belonging to temporarily disabled arms so toggling an arm off/on keeps edits
  const enabledArmSet = new Set(enabledArms.map((a) => a.id));
  for (const mv of draft.movements) {
    if (!enabledArmSet.has(mv.armId)) {
      nextMovements.push(mv);
    }
  }

  const defaultPedStageId = pedStage?.id ?? firstVehId;
  const nextPedCrossings = draft.pedCrossings.map((ped) => {
    const valid = sortStageIds(
      ped.stageIds.filter((id) => allStageSet.has(id)),
      stages,
      true,
    );
    return {
      ...ped,
      stageIds: valid.length > 0 ? valid : [defaultPedStageId],
    };
  });

  return {
    ...draft,
    pedStagePos: draft.hasPedStage
      ? clamp(Math.round(draft.pedStagePos), 0, clamp(Math.round(draft.vehicleStageCount), 1, 6))
      : clamp(Math.round(draft.vehicleStageCount), 1, 6),
    movements: nextMovements,
    pedCrossings: nextPedCrossings,
  };
}

export function updateDraftStageConfig(
  draft: QuickJunctionDraft,
  patch: Partial<Pick<QuickJunctionDraft, 'vehicleStageCount' | 'hasPedStage' | 'pedStagePos'>>,
): QuickJunctionDraft {
  const prevStages = buildDraftStages(draft);
  const prevVehIds = prevStages.filter((s) => s.type === 'vehicle').map((s) => s.id);
  const prevPedId = prevStages.find((s) => s.type === 'pedestrian')?.id;

  const nextVehCount = clamp(
    Math.round(patch.vehicleStageCount ?? draft.vehicleStageCount),
    1,
    6,
  );
  const nextHasPed = patch.hasPedStage ?? draft.hasPedStage;
  const nextPedPos =
    patch.pedStagePos !== undefined
      ? clamp(Math.round(patch.pedStagePos), 0, nextVehCount)
      : !draft.hasPedStage && nextHasPed
        ? nextVehCount
        : clamp(Math.round(draft.pedStagePos), 0, nextVehCount);

  const nextCandidate: QuickJunctionDraft = {
    ...draft,
    vehicleStageCount: nextVehCount,
    hasPedStage: nextHasPed,
    pedStagePos: nextPedPos,
  };

  const nextStages = buildDraftStages(nextCandidate);
  const nextVehIds = nextStages.filter((s) => s.type === 'vehicle').map((s) => s.id);
  const nextPedId = nextStages.find((s) => s.type === 'pedestrian')?.id;

  const vehOrdinalMap = new Map<string, string>();
  prevVehIds.forEach((oldId, ordinal) => {
    if (ordinal < nextVehIds.length) {
      vehOrdinalMap.set(oldId, nextVehIds[ordinal]);
    }
  });

  const mapVehIds = (ids: string[]): string[] => {
    const mapped = ids
      .map((id) => vehOrdinalMap.get(id))
      .filter((x): x is string => Boolean(x));
    const sorted = sortStageIds(mapped, nextStages, false);
    return sorted.length > 0 ? sorted : [nextVehIds[0] ?? 'A'];
  };

  const nextMovements = draft.movements.map((mv) => {
    const remappedStages = mapVehIds(mv.stageIds);
    const remappedSet = new Set(remappedStages);
    const remappedFilters =
      mv.signalType === 'filter-early'
        ? sortStageIds(
            mv.filterStageIds
              .map((id) => vehOrdinalMap.get(id))
              .filter((x): x is string => typeof x === 'string' && remappedSet.has(x)),
            nextStages,
            false,
          )
        : [];
    return {
      ...mv,
      stageIds: remappedStages,
      filterStageIds: remappedFilters,
    };
  });

  const nextPedCrossings = draft.pedCrossings.map((ped) => {
    const mapped: string[] = [];
    for (const id of ped.stageIds) {
      if (prevPedId && id === prevPedId) {
        if (nextPedId) mapped.push(nextPedId);
      } else {
        const mappedVeh = vehOrdinalMap.get(id);
        if (mappedVeh) mapped.push(mappedVeh);
      }
    }
    const sorted = sortStageIds(mapped, nextStages, true);
    const fallback = nextPedId ? [nextPedId] : [nextVehIds[0] ?? 'A'];
    return {
      ...ped,
      stageIds: sorted.length > 0 ? sorted : fallback,
    };
  });

  return syncQuickDraftState({
    ...nextCandidate,
    movements: nextMovements,
    pedCrossings: nextPedCrossings,
  });
}

export function seedDetailedPedCrossings(
  draft: QuickJunctionDraft,
  lang: Language,
): QuickPedCrossingDraft[] {
  const stages = buildDraftStages(draft);
  const pedStage = stages.find((s) => s.type === 'pedestrian');
  const firstStage = stages[0];
  const defaultStageId = pedStage?.id ?? firstStage?.id ?? 'A';

  const enabledArms = draft.arms.filter((a) => a.enabled);
  const maxVehSgNum = draft.movements
    .filter((m) => enabledArms.some((a) => a.id === m.armId))
    .reduce((maxVal, m) => {
      const n = parseInt(m.sgCode, 10);
      return Number.isFinite(n) ? Math.max(maxVal, n) : maxVal;
    }, enabledArms.length);

  const list = enabledArms.map((arm, idx) => ({
    id: `qped-${arm.direction.toLowerCase()}-${idx + 1}`,
    sgCode: String(maxVehSgNum + idx + 1),
    name:
      lang === 'zh'
        ? `${arm.name.split('(')[0].trim()} 過路處`
        : `${arm.name.split('(')[0].trim()} Crossing`,
    stageIds: [defaultStageId],
    startDelaySec: pedStage ? draft.simplePed.startDelaySec : 0,
    providedSgSec: pedStage ? draft.simplePed.providedSgSec : 5,
    providedFgSec: pedStage ? draft.simplePed.providedFgSec : 10,
    endDelaySec: pedStage ? draft.simplePed.endDelaySec : 0,
    crossingWidthM: 12,
  }));

  if (list.length === 0) {
    return [
      {
        id: 'qped-1',
        sgCode: 'P1',
        name: lang === 'zh' ? '行人過路處 1' : 'Pedestrian Crossing 1',
        stageIds: [defaultStageId],
        startDelaySec: 0,
        providedSgSec: 5,
        providedFgSec: 10,
        endDelaySec: 0,
        crossingWidthM: 12,
      },
    ];
  }
  return list;
}

export function getEffectiveLaneStageIds(
  arm: QuickArmDraft,
  lane: QuickLaneDraft,
  movementsByArmTurn: Map<string, QuickMovementDraft>,
  stages: SignalStage[],
): string[] {
  const combined: string[] = [];
  for (const t of lane.allowedTurns) {
    const mv = movementsByArmTurn.get(`${arm.id}::${t}`);
    if (mv) combined.push(...mv.stageIds);
  }
  const sorted = sortStageIds(combined, stages, false);
  if (sorted.length > 0) return sorted;
  const firstVeh = stages.find((s) => s.type === 'vehicle');
  return firstVeh ? [firstVeh.id] : ['A'];
}

export function detectOpposingRightTurns(draft: QuickJunctionDraft): Record<string, boolean> {
  const stages = buildDraftStages(draft);
  const enabledArms = draft.arms.filter((a) => a.enabled);
  const armByDir = new Map<CompassDir, QuickArmDraft>();
  for (const arm of enabledArms) {
    armByDir.set(arm.direction, arm);
  }

  const mvMap = new Map<string, QuickMovementDraft>();
  for (const mv of draft.movements) {
    mvMap.set(`${mv.armId}::${mv.turn}`, mv);
  }

  const result: Record<string, boolean> = {};
  for (const arm of enabledArms) {
    const rMv = mvMap.get(`${arm.id}::R`);
    if (!rMv) {
      result[arm.id] = false;
      continue;
    }
    const oppDir = COMPASS_ARM_META[arm.direction].opposite;
    const oppArm = armByDir.get(oppDir);
    if (!oppArm) {
      result[arm.id] = false;
      continue;
    }
    const oppStageSet = new Set<string>();
    for (const oppTurn of ['S', 'L'] as TurningType[]) {
      const oppMv = mvMap.get(`${oppArm.id}::${oppTurn}`);
      if (oppMv) {
        for (const sid of oppMv.stageIds) oppStageSet.add(sid);
      }
    }
    if (oppStageSet.size === 0) {
      result[arm.id] = false;
      continue;
    }

    const rLanes = arm.lanes.filter((l) => l.allowedTurns.includes('R'));
    const rightStageSet = new Set<string>(rMv.stageIds);
    for (const rl of rLanes) {
      for (const sid of getEffectiveLaneStageIds(arm, rl, mvMap, stages)) {
        rightStageSet.add(sid);
      }
    }

    let conflict = false;
    for (const sid of rightStageSet) {
      if (oppStageSet.has(sid)) {
        conflict = true;
        break;
      }
    }
    result[arm.id] = conflict;
  }

  return result;
}

export function validateQuickDraft(draft: QuickJunctionDraft, lang: Language): string[] {
  const errors: string[] = [];
  const enabledArms = draft.arms.filter((a) => a.enabled);

  if (enabledArms.length === 0) {
    errors.push(
      lang === 'zh'
        ? '請最少啟用 1 條來車路臂'
        : 'Enable at least 1 approach arm',
    );
  }

  if (!Number.isFinite(draft.cycleTimeSec) || draft.cycleTimeSec < 30 || draft.cycleTimeSec > 240) {
    errors.push(
      lang === 'zh'
        ? '週期時間 Cycle Time 須介乎 30 至 240 秒之間'
        : 'Cycle Time must be between 30s and 240s',
    );
  }

  const stages = buildDraftStages(draft);
  const vehStageSet = new Set(stages.filter((s) => s.type === 'vehicle').map((s) => s.id));
  if (vehStageSet.size === 0) {
    errors.push(
      lang === 'zh' ? '最少需要 1 個行車燈期' : 'At least 1 vehicle signal stage is required',
    );
  }

  const mvMap = new Map<string, QuickMovementDraft>();
  for (const mv of draft.movements) {
    mvMap.set(`${mv.armId}::${mv.turn}`, mv);
  }

  for (const arm of enabledArms) {
    if (arm.lanes.length === 0) {
      errors.push(
        lang === 'zh'
          ? `路臂「${arm.name}」最少需要 1 條行車線`
          : `Arm "${arm.name}" requires at least 1 lane`,
      );
      continue;
    }
    arm.lanes.forEach((lane, lIdx) => {
      if (lane.allowedTurns.length === 0) {
        errors.push(
          lang === 'zh'
            ? `路臂「${arm.name}」第 ${lIdx + 1} 條車道未選擇轉向箭咀`
            : `Arm "${arm.name}" Lane ${lIdx + 1} has no turning arrows selected`,
        );
      }
      if (!Number.isFinite(lane.laneWidthM) || lane.laneWidthM < 2.0 || lane.laneWidthM > 5.5) {
        errors.push(
          lang === 'zh'
            ? `路臂「${arm.name}」第 ${lIdx + 1} 條車道闊度須在 2.0m – 5.5m 之間`
            : `Arm "${arm.name}" Lane ${lIdx + 1} width must be between 2.0m and 5.5m`,
        );
      }
    });

    const turns = deriveArmTurns(arm);
    for (const t of turns) {
      const mv = mvMap.get(`${arm.id}::${t}`);
      const validStages = (mv?.stageIds ?? []).filter((id) => vehStageSet.has(id));
      if (validStages.length === 0) {
        errors.push(
          lang === 'zh'
            ? `路臂「${arm.name}」轉向 ${t} 尚未選擇運行燈期`
            : `Arm "${arm.name}" turn ${t} has no active vehicle stage selected`,
        );
      }
    }
  }

  if (draft.useDetailedPed) {
    if (draft.pedCrossings.length === 0) {
      errors.push(
        lang === 'zh'
          ? '已啟用詳細行人過路檢查，請最少保留 1 組行人燈'
          : 'Detailed Pedestrian SGs enabled: keep at least 1 crossing',
      );
    } else {
      const allStageSet = new Set(stages.map((s) => s.id));
      draft.pedCrossings.forEach((ped, idx) => {
        if (!ped.stageIds.some((id) => allStageSet.has(id))) {
          errors.push(
            lang === 'zh'
              ? `行人燈 #${idx + 1} (${ped.sgCode}) 未指派運行燈期`
              : `Pedestrian SG #${idx + 1} (${ped.sgCode}) has no active stage`,
          );
        }
      });
    }
  }

  return errors;
}

function makeAllEightArms(lang: Language): QuickArmDraft[] {
  return COMPASS_ORDER.map((dir) => {
    const meta = COMPASS_ARM_META[dir];
    return {
      id: `arm-${dir.toLowerCase()}`,
      direction: dir,
      enabled: false,
      name: lang === 'zh' ? meta.defaultRoadZh : meta.defaultRoadEn,
      customNameEdited: false,
      defaultWidthM: 3.0,
      defaultRadiusM: 10,
      lanes: [
        {
          id: nextQuickLaneId(dir.toLowerCase()),
          allowedTurns: ['S'],
          numLanes: 1,
          laneWidthM: 3.0,
          nearside: 'N',
        },
      ],
    };
  });
}

export function createQuickDraftFromPreset(
  presetId: QuickSkeletonPresetId,
  lang: Language,
): QuickJunctionDraft {
  const arms = makeAllEightArms(lang);
  const byDir = new Map<CompassDir, QuickArmDraft>(arms.map((a) => [a.direction, a]));

  const setArm = (
    dir: CompassDir,
    lanes: Array<{ turns: TurningType[]; numLanes?: number; nearside?: NearsideType }>,
    roadName?: { en: string; zh: string },
  ) => {
    const arm = byDir.get(dir);
    if (!arm) return;
    arm.enabled = true;
    if (roadName) {
      arm.name = lang === 'zh' ? roadName.zh : roadName.en;
    }
    arm.lanes = lanes.map((spec, idx) => ({
      id: nextQuickLaneId(dir.toLowerCase()),
      allowedTurns: normalizeTurns(spec.turns),
      numLanes: spec.numLanes ?? 1,
      laneWidthM: 3.0,
      nearside: spec.nearside ?? (idx === 0 ? 'N' : 'none'),
    }));
  };

  let vehicleStageCount = 2;
  let hasPedStage = false;
  let pedStagePos = 2;
  const movements: QuickMovementDraft[] = [];

  const pushArmMovements = (
    dir: CompassDir,
    sgCode: string,
    stageIds: string[],
    perTurnStages?: Partial<Record<TurningType, string[]>>,
  ) => {
    const arm = byDir.get(dir);
    if (!arm) return;
    const turns = deriveArmTurns(arm);
    for (const t of turns) {
      movements.push({
        armId: arm.id,
        turn: t,
        sgCode,
        stageIds: perTurnStages?.[t] ?? stageIds,
        signalType: 'standard',
        filterStageIds: [],
        lsSec: 0,
        ecoSec: 0,
      });
    }
  };

  if (presetId === 't-2veh' || presetId === 't-2veh-ped') {
    setArm('W', [{ turns: ['S'] }, { turns: ['S', 'R'] }]);
    setArm('E', [{ turns: ['L', 'S'] }, { turns: ['S'] }]);
    setArm('S', [{ turns: ['L'] }, { turns: ['R'] }]);
    vehicleStageCount = 2;
    hasPedStage = presetId === 't-2veh-ped';
    pedStagePos = 2;
    pushArmMovements('W', '1', ['A']);
    pushArmMovements('E', '2', ['A']);
    pushArmMovements('S', '3', ['B']);
  } else if (presetId === 'x-2veh') {
    setArm('W', [{ turns: ['L', 'S'] }, { turns: ['S', 'R'] }]);
    setArm('E', [{ turns: ['L', 'S'] }, { turns: ['S', 'R'] }]);
    setArm('N', [{ turns: ['L', 'S'] }, { turns: ['S', 'R'] }]);
    setArm('S', [{ turns: ['L', 'S'] }, { turns: ['S', 'R'] }]);
    vehicleStageCount = 2;
    hasPedStage = false;
    pedStagePos = 2;
    pushArmMovements('W', '1', ['A']);
    pushArmMovements('E', '2', ['A']);
    pushArmMovements('N', '3', ['B']);
    pushArmMovements('S', '4', ['B']);
  } else if (presetId === 'x-3veh-ped') {
    setArm('W', [{ turns: ['L', 'S'] }, { turns: ['R'] }]);
    setArm('E', [{ turns: ['L', 'S'] }, { turns: ['R'] }]);
    setArm('N', [{ turns: ['L', 'S'] }, { turns: ['S', 'R'] }]);
    setArm('S', [{ turns: ['L', 'S'] }, { turns: ['S', 'R'] }]);
    vehicleStageCount = 3;
    hasPedStage = true;
    pedStagePos = 3;
    pushArmMovements('W', '1', ['A'], { L: ['A'], S: ['A'], R: ['B'] });
    pushArmMovements('E', '2', ['A'], { L: ['A'], S: ['A'], R: ['B'] });
    pushArmMovements('N', '3', ['C']);
    pushArmMovements('S', '4', ['C']);
  } else {
    setArm('W', [{ turns: ['S'] }, { turns: ['S'] }]);
    setArm('E', [{ turns: ['S'] }, { turns: ['S'] }]);
    setArm('S', [{ turns: ['L'] }, { turns: ['R'] }]);
    vehicleStageCount = 2;
    hasPedStage = false;
    pedStagePos = 2;
    pushArmMovements('W', '1', ['A']);
    pushArmMovements('E', '2', ['A']);
    pushArmMovements('S', '3', ['B']);
  }

  return syncQuickDraftState({
    presetId,
    jcnNo: '',
    jcnName: '',
    scenarioName: 'AM Peak',
    cycleTimeSec: 120,
    isNewJunction: false,
    vehicleStageCount,
    hasPedStage,
    pedStagePos,
    simplePed: {
      startDelaySec: 0,
      providedSgSec: 5,
      providedFgSec: 12,
      endDelaySec: 0,
    },
    useDetailedPed: false,
    pedCrossings: [],
    arms,
    movements,
  });
}

function turnHumanLabel(turn: TurningType): string {
  if (turn === 'L') return 'Left';
  if (turn === 'R') return 'Right';
  return 'Straight';
}

export function buildProjectFromQuickDraft(
  inputDraft: QuickJunctionDraft,
  opts?: { previewEqualGreens?: boolean; idSuffix?: string },
): RcProject {
  const draft = syncQuickDraftState(inputDraft);
  const stages = buildDraftStages(draft);
  const suffix =
    opts?.idSuffix ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const enabledArms = draft.arms.filter((a) => a.enabled);
  const mvMap = new Map<string, QuickMovementDraft>();
  for (const mv of draft.movements) {
    mvMap.set(`${mv.armId}::${mv.turn}`, mv);
  }
  const autoOpposing = detectOpposingRightTurns(draft);
  const firstVehId = stages.find((s) => s.type === 'vehicle')?.id ?? 'A';

  const arms: ApproachArm[] = [];
  const laneGroups: LaneGroup[] = [];

  enabledArms.forEach((armDraft, armIdx) => {
    const shortCode = String(armIdx + 1);
    const armTurns = deriveArmTurns(armDraft);
    const mvIdByTurn = new Map<TurningType, string>();
    const armMovements: MovementDemand[] = armTurns.map((turn, mvIdx) => {
      const mvId = formatArmMovementId(shortCode, mvIdx, armTurns.length);
      mvIdByTurn.set(turn, mvId);
      const spec = mvMap.get(`${armDraft.id}::${turn}`);
      const stageIds =
        spec && spec.stageIds.length > 0 ? sortStageIds(spec.stageIds, stages, false) : [firstVehId];
      const signalType: MovementSignalType = spec?.signalType ?? 'standard';
      let filterStageIds: string[] | undefined = undefined;
      if (signalType === 'filter-early') {
        const validFilters = sortStageIds(
          (spec?.filterStageIds ?? []).filter((id) => stageIds.includes(id)),
          stages,
          false,
        );
        filterStageIds = validFilters.length > 0 ? validFilters : [stageIds[0]];
      }

      return {
        id: mvId,
        sgCode: spec?.sgCode?.trim() || shortCode,
        turn,
        flowPcu: 0,
        label: `${armDraft.name.trim() || `Approach ${shortCode}`} ${turnHumanLabel(turn)}`,
        stageIds,
        signalType,
        filterStageIds,
        lsSec: Math.max(0, Math.round(spec?.lsSec ?? 0)),
        ecoSec: Math.max(0, Math.round(spec?.ecoSec ?? 0)),
      };
    });

    arms.push({
      id: armDraft.id,
      name: armDraft.name.trim() || `Approach ${shortCode}`,
      shortCode,
      direction: armDraft.direction,
      movements: armMovements,
    });

    armDraft.lanes.forEach((laneDraft, lIdx) => {
      const allowedTurns = normalizeTurns(laneDraft.allowedTurns);
      if (allowedTurns.length === 0) return;

      const laneNum = clamp(Math.round(laneDraft.numLanes || 1), 1, 6);
      const baseCode = allowedTurns.map((t) => mvIdByTurn.get(t) ?? shortCode).join('');
      const samePrefixCount = armDraft.lanes
        .slice(0, lIdx)
        .filter((prevL) => {
          const prevCode = normalizeTurns(prevL.allowedTurns)
            .map((t) => mvIdByTurn.get(t) ?? shortCode)
            .join('');
          return prevCode === baseCode;
        }).length;
      const laneTag =
        laneNum > 1
          ? `${baseCode} (${laneNum}L)`
          : samePrefixCount > 0
            ? `${baseCode}-${samePrefixCount + 1}`
            : baseCode;

      const effectiveStages = getEffectiveLaneStageIds(armDraft, laneDraft, mvMap, stages);
      const hasTurning = allowedTurns.includes('L') || allowedTurns.includes('R');
      const rMv = mvMap.get(`${armDraft.id}::R`);
      const isOpposing = allowedTurns.includes('R')
        ? rMv?.opposingOverride !== undefined
          ? rMv.opposingOverride
          : Boolean(autoOpposing[armDraft.id])
        : false;

      laneGroups.push({
        id: `lg-${armDraft.id}-${lIdx + 1}`,
        armId: armDraft.id,
        label: laneTag,
        stageId: effectiveStages[0] ?? firstVehId,
        stageIds: effectiveStages,
        laneWidthM: clamp(Number(laneDraft.laneWidthM) || armDraft.defaultWidthM || 3.0, 2.0, 5.5),
        numLanes: laneNum,
        turningRadiusM: hasTurning ? Math.max(3, Number(armDraft.defaultRadiusM) || 10) : 0,
        opposing: isOpposing,
        nearside: laneDraft.nearside,
        uphillGradientPct: 0,
        flareLengthM: 0,
        shareEffectPcu: 0,
        allowedTurns,
        flowLeft: 0,
        flowStraight: 0,
        flowRight: 0,
        greenOffsetSec: 0,
      });
    });
  });

  const pedStage = stages.find((s) => s.type === 'pedestrian');
  const pedestrianCrossings: PedestrianCrossing[] = draft.useDetailedPed
    ? draft.pedCrossings.map((ped, idx) => {
        const sortedIds = sortStageIds(ped.stageIds, stages, true);
        const finalIds = sortedIds.length > 0 ? sortedIds : [pedStage?.id ?? firstVehId];
        return {
          id: ped.id || `ped-${idx + 1}`,
          sgCode: ped.sgCode.trim() || `P${idx + 1}`,
          name: ped.name.trim() || `Pedestrian ${ped.sgCode || idx + 1}`,
          stageId: finalIds[0],
          stageIds: finalIds,
          startDelaySec: Math.max(0, Math.round(ped.startDelaySec || 0)),
          endDelaySec: Math.max(0, Math.round(ped.endDelaySec || 0)),
          crossingWidthM: Math.max(2, Number(ped.crossingWidthM) || 12),
          hasRefuge: false,
          refugeWidthM: 0,
          walkingSpeedMs: 1.2,
          lateralWidthM: 3.0,
          providedSgSec: Math.max(0, Math.round(ped.providedSgSec || 0)),
          providedFgSec: Math.max(0, Math.round(ped.providedFgSec || 0)),
        };
      })
    : pedStage
      ? [
          {
            id: 'ped-1',
            sgCode: 'P1',
            name: 'All-Red Pedestrian Stage',
            stageId: pedStage.id,
            stageIds: [pedStage.id],
            startDelaySec: draft.simplePed.startDelaySec,
            endDelaySec: draft.simplePed.endDelaySec,
            crossingWidthM: Math.max(
              3,
              Math.round((draft.simplePed.providedFgSec || 10) * 1.2 * 10) / 10,
            ),
            hasRefuge: false,
            refugeWidthM: 0,
            walkingSpeedMs: 1.2,
            lateralWidthM: 3.0,
            providedSgSec: draft.simplePed.providedSgSec,
            providedFgSec: draft.simplePed.providedFgSec,
          },
        ]
      : [];

  const cycleTimeSec = clamp(Math.round(draft.cycleTimeSec || 120), 30, 240);
  const scenario: ScenarioData = {
    id: `sc-${suffix}`,
    name: draft.scenarioName.trim() || 'AM Peak',
    template: 'custom',
    cycleTimeSec,
    arms,
    stages,
    laneGroups,
    pedestrianCrossings,
    advancedOptions: {
      enableGradient: false,
      enablePedestrianCheck: draft.useDetailedPed,
      enableDetailedPedPhases: draft.useDetailedPed,
      enforceMinStageGreens: true,
      minVehicleActualGreenSec: 5,
      filterArrowDeductRedAmber: false,
      enableCustomCmax: false,
      cMaxSec: 120,
      enableCustomPcuFactor: false,
      pcuFactor: 1.2,
      akcelikFlowPeriodHr: 0.5,
      autoBalanceFlows: true,
      autoBalanceInteger: true,
    },
    notes: 'Created with Quick Junction Builder (enter traffic flows in Step 1B).',
  };

  // Sync stage baseline intergreens from movement timings
  scenario.stages = scenario.stages.map((st) => {
    if (st.type !== 'vehicle') return st;
    const disp = getStageDisplayIntergreen(st, scenario);
    return {
      ...st,
      startDelaySec: disp.lsSec,
      redAmberSec: HK_RED_AMBER_SEC,
      amberSec: HK_AMBER_SEC,
      endDelaySec: disp.ecoSec,
      intergreenSec: disp.intergreenSec,
    };
  });

  // Preview-only equal effective green split so zero-flow DS2 bar preview renders readable proportions
  if (opts?.previewEqualGreens) {
    const pedTotal = scenario.stages
      .filter((s) => s.type === 'pedestrian')
      .reduce((acc, s) => acc + resolveControllingPedStageDuration(s, scenario).durationSec, 0);
    const vehStages = scenario.stages.filter((s) => s.type === 'vehicle');
    const vehIntergreenSum = vehStages.reduce((acc, s) => acc + s.intergreenSec, 0);
    if (vehStages.length > 0) {
      const availAct = Math.max(vehStages.length * 5, cycleTimeSec - pedTotal - vehIntergreenSum);
      const basePerStage = Math.max(5, Math.floor(availAct / vehStages.length));
      let rem = Math.max(0, availAct - basePerStage * vehStages.length);
      const actGreenByStageId = new Map<string, number>();
      vehStages.forEach((st) => {
        const extra = rem > 0 ? 1 : 0;
        if (rem > 0) rem -= 1;
        actGreenByStageId.set(st.id, basePerStage + extra);
      });
      scenario.stages = scenario.stages.map((st) =>
        st.type === 'vehicle'
          ? { ...st, manualGreenSec: (actGreenByStageId.get(st.id) ?? basePerStage) + 1 }
          : st,
      );
    }
  }

  const jcnName =
    draft.jcnName.trim() ||
    arms
      .slice(0, 2)
      .map((a) => a.name.replace(/\s*\([^)]*\)\s*$/g, '').trim())
      .filter(Boolean)
      .join(' / ') ||
    'New Junction';

  return {
    id: `proj-qb-${suffix}`,
    meta: {
      jcnNo: draft.jcnNo.trim() || 'NEW',
      jcnName,
      preparedBy: '',
      dateStr: new Date().toISOString().slice(0, 10),
      isNewJunction: draft.isNewJunction,
    },
    scenarios: [scenario],
    activeScenarioId: scenario.id,
    updatedAt: new Date().toISOString(),
  };
}
