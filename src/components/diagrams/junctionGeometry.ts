import type {
  ApproachArm,
  CompassDir,
  ScenarioData,
  ScenarioDiagramLayout,
  TurningType,
} from '../../types/rc';

export const CANVAS_W = 680;
export const CANVAS_H = 560;
export const CX = 340;
export const CY = 280;
export const ROAD_HALF_W = 42;
export const FILLET_R = 16;
export const CORE_DIST = ROAD_HALF_W + FILLET_R; // 58
export const STOP_DIST = CORE_DIST + 4; // 62
export const ARM_LEN = 152;

export const CW_DIRS: CompassDir[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export const DIR_ANGLES_DEG: Record<CompassDir, number> = {
  E: 0,
  SE: 45,
  S: 90,
  SW: 135,
  W: 180,
  NW: -135,
  N: -90,
  NE: -45,
};

export interface Vec2 {
  x: number;
  y: number;
}

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ArmRoadMarkings {
  dir: CompassDir;
  hasIncoming: boolean;
  isExitOnly: boolean;
  dividerLine?: { x1: number; y1: number; x2: number; y2: number };
  stopBar?: { x1: number; y1: number; x2: number; y2: number };
  exitChevronPath?: string;
  pedZebraLines: Array<{ x1: number; y1: number; x2: number; y2: number }>;
}

export interface MovementGeometry {
  armId: string;
  armShortCode: string;
  armName: string;
  movementId: string;
  movementIndex: number;
  turn: TurningType;
  flowPcu: number;
  label?: string;
  strokeWidth: number;
  arrowPath: string;
  arrowHeadPoints: string;
  startPt: Vec2;
  stopPt: Vec2;
  ctrlPt?: Vec2;
  exitTip: Vec2;
  pillBox: RectBox;
  leaderPath: string;
}

export interface ArmCalloutLayout {
  armId: string;
  arm: ApproachArm;
  totalFlow: number;
  headerBox: RectBox;
  nameLines: string[];
  movements: MovementGeometry[];
}

export interface CustomStopBarLine {
  armId: string;
  shortCode: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  center: Vec2;
  travelVec: Vec2;
  leftVec: Vec2;
  tailCenter: Vec2;
  angleDeg: number;
}

export interface JunctionGeometry {
  mode: 'auto' | 'custom';
  roadDirs: CompassDir[];
  roadFillPath: string;
  kerbStrokePaths: string[];
  armMarkings: ArmRoadMarkings[];
  customStopBars: CustomStopBarLine[];
  armLayouts: ArmCalloutLayout[];
}

export function getCustomMovementKey(armId: string, movementId: string): string {
  return `${armId}::${movementId}`;
}

export function vecFromDeg(deg: number): Vec2 {
  const rad = (deg * Math.PI) / 180;
  return { x: Math.cos(rad), y: Math.sin(rad) };
}

function addVec(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

function scaleVec(v: Vec2, s: number): Vec2 {
  return { x: v.x * s, y: v.y * s };
}

function ptStr(p: Vec2): string {
  return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
}

export function oppOf(d: CompassDir): CompassDir {
  return CW_DIRS[(CW_DIRS.indexOf(d) + 4) % 8];
}

export function leftExitOf(d: CompassDir): CompassDir {
  return CW_DIRS[(CW_DIRS.indexOf(d) + 2) % 8];
}

export function rightExitOf(d: CompassDir): CompassDir {
  return CW_DIRS[(CW_DIRS.indexOf(d) + 6) % 8];
}

export function getTurnDeltaSteps(entryDir: CompassDir, exitDir: CompassDir): number {
  const inIdx = (CW_DIRS.indexOf(entryDir) + 4) % 8;
  const exitIdx = CW_DIRS.indexOf(exitDir);
  let d = (exitIdx - inIdx + 8) % 8;
  if (d > 4) d -= 8; // -3..-1 = Left, 0 = Straight, +1..+3 = Right, 4 = U-turn
  return d;
}

export function resolveTurnExitDirection(
  entryDir: CompassDir,
  turn: TurningType,
  activeIncomingDirs: ReadonlySet<CompassDir>,
): CompassDir {
  if (turn === 'S') return oppOf(entryDir);
  const canonicalStep = turn === 'L' ? -2 : 2;
  let bestDir: CompassDir | null = null;
  let bestScore = Infinity;

  for (const cand of activeIncomingDirs) {
    if (cand === entryDir) continue;
    const step = getTurnDeltaSteps(entryDir, cand);
    const inSector = turn === 'L' ? step >= -3 && step <= -1 : step >= 1 && step <= 3;
    if (!inSector) continue;
    // Exact ±90 deg wins first; gentle ±45 deg (±1 step) beats sharp ±135 deg (±3 step)
    const score = Math.abs(step - canonicalStep) * 10 + Math.abs(step);
    if (score < bestScore) {
      bestScore = score;
      bestDir = cand;
    }
  }

  if (bestDir) return bestDir;
  return turn === 'L' ? leftExitOf(entryDir) : rightExitOf(entryDir);
}

export function getDirVectors(dir: CompassDir): {
  deg: number;
  outVec: Vec2;
  inVec: Vec2;
  leftVec: Vec2;
  rightVec: Vec2;
  cwPerp: Vec2;
  ccwPerp: Vec2;
} {
  const deg = DIR_ANGLES_DEG[dir];
  const outVec = vecFromDeg(deg);
  const inVec = { x: -outVec.x, y: -outVec.y };
  // HK Left-Hand Drive: facing IN toward junction (inVec), keep LEFT => (inVec.y, -inVec.x)
  const leftVec = { x: inVec.y, y: -inVec.x };
  const rightVec = { x: -leftVec.x, y: -leftVec.y };
  // Looking OUT from junction center along outVec:
  // clockwise perp in SVG (+y down) is (-outVec.y, outVec.x) = leftVec
  const cwPerp = { x: -outVec.y, y: outVec.x };
  const ccwPerp = { x: outVec.y, y: -outVec.x };
  return { deg, outVec, inVec, leftVec, rightVec, cwPerp, ccwPerp };
}

function charUnits(ch: string): number {
  const code = ch.charCodeAt(0);
  // CJK & fullwidth characters are ~1.75x width of narrow ASCII glyphs
  if (code >= 0x2e80) return 1.75;
  return ch === ' ' ? 0.55 : ch === ch.toUpperCase() && /[A-Z]/.test(ch) ? 1.15 : 0.95;
}

function stringUnits(text: string): number {
  let total = 0;
  for (const ch of text) total += charUnits(ch);
  return total;
}

export function wrapLabel(text: string, maxUnits: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [''];
  if (stringUnits(trimmed) <= maxUnits) return [trimmed];

  const tokens = trimmed.includes(' ') ? trimmed.split(/\s+/) : Array.from(trimmed);
  const joiner = trimmed.includes(' ') ? ' ' : '';
  const lines: string[] = [];
  let current = '';

  for (const tok of tokens) {
    const candidate = current ? `${current}${joiner}${tok}` : tok;
    if (stringUnits(candidate) <= maxUnits || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = tok;
      if (lines.length === 2) break;
    }
  }
  if (current && lines.length < 2) {
    lines.push(current);
  }

  // Ellipsize second line if overflow remains or last line itself exceeds maxUnits
  const usedChars = lines.join(joiner).length;
  if (lines.length === 2 && usedChars < trimmed.length) {
    let last = lines[1];
    while (last.length > 3 && stringUnits(`${last}…`) > maxUnits) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[1] = `${last}…`;
  } else if (stringUnits(lines[lines.length - 1]) > maxUnits) {
    let last = lines[lines.length - 1];
    while (last.length > 3 && stringUnits(`${last}…`) > maxUnits) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[lines.length - 1] = `${last}…`;
  }

  return lines.slice(0, 2);
}

function computeLateralOffsets(count: number, roadHalfW = ROAD_HALF_W): number[] {
  if (count <= 0) return [];
  const base =
    count === 1
      ? [21]
      : count === 2
        ? [30, 12]
        : count === 3
          ? [33, 21, 9]
          : Array.from({ length: count }, (_, i) => {
              const minOff = 8;
              const maxOff = 35;
              const step = (maxOff - minOff) / (count - 1);
              return Number((maxOff - i * step).toFixed(1));
            });
  if (roadHalfW >= 40) return base;
  const ratio = roadHalfW / ROAD_HALF_W;
  return base.map((v) => Number((v * ratio).toFixed(1)));
}

function buildArrowHeadPolygon(tip: Vec2, dir: Vec2, headLen: number, halfW: number): string {
  const perp = { x: -dir.y, y: dir.x };
  const base = { x: tip.x - dir.x * headLen, y: tip.y - dir.y * headLen };
  const notch = { x: tip.x - dir.x * (headLen * 0.8), y: tip.y - dir.y * (headLen * 0.8) };
  const pLeft = { x: base.x + perp.x * halfW, y: base.y + perp.y * halfW };
  const pRight = { x: base.x - perp.x * halfW, y: base.y - perp.y * halfW };
  return `${ptStr(tip)} ${ptStr(pLeft)} ${ptStr(notch)} ${ptStr(pRight)}`;
}

function buildRoadShell(scenario: ScenarioData): {
  shell: {
    roadDirs: CompassDir[];
    roadFillPath: string;
    kerbStrokePaths: string[];
    armMarkings: ArmRoadMarkings[];
  };
  effRoadHalfW: number;
  effCoreDist: number;
  hasAcuteGap: boolean;
  activeIncomingDirs: Set<CompassDir>;
} {
  const activeIncomingDirs = new Set<CompassDir>(scenario.arms.map((a) => a.direction));
  const dirSet = new Set<CompassDir>();
  for (const arm of scenario.arms) {
    dirSet.add(arm.direction);
    if (arm.movements.length > 0) {
      for (const mv of arm.movements) {
        dirSet.add(resolveTurnExitDirection(arm.direction, mv.turn, activeIncomingDirs));
      }
    } else {
      for (const lg of scenario.laneGroups) {
        if (lg.armId !== arm.id) continue;
        for (const t of lg.allowedTurns) {
          dirSet.add(resolveTurnExitDirection(arm.direction, t, activeIncomingDirs));
        }
      }
    }
  }

  // Sort clockwise by 0..360 angle (E=0, SE=45, S=90, SW=135, W=180, NW=225, N=270, NE=315)
  const angle0to360 = (d: CompassDir) => ((DIR_ANGLES_DEG[d] % 360) + 360) % 360;
  const roadDirs = Array.from(dirSet).sort((a, b) => angle0to360(a) - angle0to360(b));

  let minGapDeg = 360;
  if (roadDirs.length > 1) {
    for (let i = 0; i < roadDirs.length; i++) {
      const a = angle0to360(roadDirs[i]);
      const b = angle0to360(roadDirs[(i + 1) % roadDirs.length]);
      const gap = ((b - a) + 360) % 360;
      if (gap > 0 && gap < minGapDeg) minGapDeg = gap;
    }
  }
  const hasAcuteGap = roadDirs.length > 1 && minGapDeg <= 45;
  const effRoadHalfW = hasAcuteGap ? 32 : ROAD_HALF_W;
  const effFilletR = hasAcuteGap ? 12 : FILLET_R;
  const effCoreDist = hasAcuteGap ? 80 : CORE_DIST;
  const effStopDist = hasAcuteGap ? 84 : STOP_DIST;

  const center = { x: CX, y: CY };
  const kerbStrokePaths: string[] = [];
  const fillParts: string[] = [];

  if (roadDirs.length > 0) {
    for (let i = 0; i < roadDirs.length; i++) {
      const dA = roadDirs[i];
      const dB = roadDirs[(i + 1) % roadDirs.length];
      const vA = getDirVectors(dA);
      const vB = getDirVectors(dB);
      const angA = angle0to360(dA);
      const angB = angle0to360(dB);
      const rawGap = ((angB - angA) + 360) % 360;
      const gapDeg = roadDirs.length === 1 ? 360 : rawGap;

      const aOut = addVec(center, addVec(scaleVec(vA.outVec, ARM_LEN), scaleVec(vA.cwPerp, effRoadHalfW)));
      const bOut = addVec(center, addVec(scaleVec(vB.outVec, ARM_LEN), scaleVec(vB.ccwPerp, effRoadHalfW)));

      let kerbInner = '';
      if (gapDeg > 0 && gapDeg <= 135) {
        const halfRad = (gapDeg * Math.PI) / 360;
        const dInt = effRoadHalfW / Math.tan(halfRad);
        const tOff = effFilletR / Math.tan(halfRad);
        const tangentDist = Math.min(ARM_LEN - 6, dInt + tOff);
        const pCorner = addVec(center, addVec(scaleVec(vA.outVec, dInt), scaleVec(vA.cwPerp, effRoadHalfW)));
        const tA = addVec(center, addVec(scaleVec(vA.outVec, tangentDist), scaleVec(vA.cwPerp, effRoadHalfW)));
        const tB = addVec(center, addVec(scaleVec(vB.outVec, tangentDist), scaleVec(vB.ccwPerp, effRoadHalfW)));
        kerbInner = `L ${ptStr(tA)} Q ${ptStr(pCorner)} ${ptStr(tB)} L ${ptStr(bOut)}`;
      } else if (gapDeg === 180) {
        kerbInner = `L ${ptStr(bOut)}`;
      } else {
        // gapDeg in (180..360]: round center shoulder smoothly with sweep=1, largeArc=0
        const tA = addVec(center, scaleVec(vA.cwPerp, effRoadHalfW));
        const tB = addVec(center, scaleVec(vB.ccwPerp, effRoadHalfW));
        kerbInner = `L ${ptStr(tA)} A ${effRoadHalfW} ${effRoadHalfW} 0 0 1 ${ptStr(tB)} L ${ptStr(bOut)}`;
      }

      kerbStrokePaths.push(`M ${ptStr(aOut)} ${kerbInner}`);
      if (i === 0) {
        fillParts.push(`M ${ptStr(aOut)} ${kerbInner}`);
      } else {
        // Trace across arm dA outer road cap from dA's ccw outer corner to aOut
        fillParts.push(`L ${ptStr(aOut)} ${kerbInner}`);
      }
    }
    fillParts.push('Z');
  }

  const armMarkings: ArmRoadMarkings[] = roadDirs.map((dir) => {
    const v = getDirVectors(dir);
    const hasIncoming = activeIncomingDirs.has(dir);
    const isExitOnly = !hasIncoming;

    const divStart = addVec(center, scaleVec(v.outVec, effCoreDist));
    const divEnd = addVec(center, scaleVec(v.outVec, ARM_LEN - 6));

    const stopBar = hasIncoming
      ? {
          x1: CX + v.outVec.x * effStopDist + v.leftVec.x * 1,
          y1: CY + v.outVec.y * effStopDist + v.leftVec.y * 1,
          x2: CX + v.outVec.x * effStopDist + v.leftVec.x * (effRoadHalfW - 2),
          y2: CY + v.outVec.y * effStopDist + v.leftVec.y * (effRoadHalfW - 2),
        }
      : undefined;

    let exitChevronPath: string | undefined;
    if (isExitOnly) {
      const tip = addVec(
        center,
        addVec(scaleVec(v.outVec, ARM_LEN - 18), scaleVec(v.ccwPerp, effRoadHalfW * 0.5)),
      );
      const back = scaleVec(v.outVec, -10);
      const wing = scaleVec(v.ccwPerp, hasAcuteGap ? 5 : 6);
      const p1 = addVec(tip, addVec(back, wing));
      const p2 = addVec(tip, addVec(back, scaleVec(wing, -1)));
      exitChevronPath = `M ${ptStr(p1)} L ${ptStr(tip)} L ${ptStr(p2)}`;
    }

    // Pedestrian zebra crossing bars across road neck
    const pedZebraLines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const stripeOffsets = hasAcuteGap ? [-22, -13, -4, 4, 13, 22] : [-30, -18, -6, 6, 18, 30];
    const zebraIn = hasAcuteGap ? effCoreDist - 6 : effCoreDist - 10;
    const zebraOut = hasAcuteGap ? effCoreDist + 2 : effCoreDist + 4;
    for (const sOff of stripeOffsets) {
      const p1 = addVec(center, addVec(scaleVec(v.outVec, zebraIn), scaleVec(v.cwPerp, sOff)));
      const p2 = addVec(center, addVec(scaleVec(v.outVec, zebraOut), scaleVec(v.cwPerp, sOff)));
      pedZebraLines.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
    }

    return {
      dir,
      hasIncoming,
      isExitOnly,
      dividerLine: { x1: divStart.x, y1: divStart.y, x2: divEnd.x, y2: divEnd.y },
      stopBar,
      exitChevronPath,
      pedZebraLines,
    };
  });

  return {
    shell: {
      roadDirs,
      roadFillPath: fillParts.join(' '),
      kerbStrokePaths,
      armMarkings,
    },
    effRoadHalfW,
    effCoreDist,
    hasAcuteGap,
    activeIncomingDirs,
  };
}

function buildAutoJunctionGeometry(scenario: ScenarioData): JunctionGeometry {
  const { shell, effRoadHalfW, effCoreDist, hasAcuteGap, activeIncomingDirs } =
    buildRoadShell(scenario);
  const center = { x: CX, y: CY };

  const allFlows = scenario.arms.flatMap((a) => a.movements.map((m) => m.flowPcu || 0));
  const maxFlow = Math.max(100, ...allFlows);

  const turnRank: Record<TurningType, number> = { L: 0, S: 1, R: 2 };

  // Group arms by compass direction to detect multi-arm shared approaches
  const dirArmGroups = new Map<CompassDir, ApproachArm[]>();
  for (const arm of scenario.arms) {
    const arr = dirArmGroups.get(arm.direction) ?? [];
    arr.push(arm);
    dirArmGroups.set(arm.direction, arr);
  }
  const hasDuplicateDir = Array.from(dirArmGroups.values()).some((arr) => arr.length > 1);
  const isDenseLayout = scenario.arms.length > 4 || hasDuplicateDir;

  // Assign parallel arrow lateral offsets across ALL movements sharing the same entry direction
  const dirMovementOffsets = new Map<string, number>();
  for (const [dir, armsInDir] of dirArmGroups.entries()) {
    const combined: Array<{ armId: string; mvIdx: number; turn: TurningType }> = [];
    armsInDir.forEach((a) => {
      a.movements.forEach((mv, idx) => {
        combined.push({ armId: a.id, mvIdx: idx, turn: mv.turn });
      });
    });
    if (hasDuplicateDir) {
      combined.sort((a, b) => {
        const td = turnRank[a.turn] - turnRank[b.turn];
        return td !== 0 ? td : a.mvIdx - b.mvIdx;
      });
      const offs = computeLateralOffsets(combined.length, effRoadHalfW);
      combined.forEach((entry, sIdx) => {
        dirMovementOffsets.set(`${dir}::${entry.armId}::${entry.mvIdx}`, offs[sIdx]);
      });
    } else {
      armsInDir.forEach((a) => {
        const indexedMvs = a.movements.map((mv, idx) => ({ mv, idx }));
        indexedMvs.sort((x, y) => {
          const diff = turnRank[x.mv.turn] - turnRank[y.mv.turn];
          return diff !== 0 ? diff : x.idx - y.idx;
        });
        const offs = computeLateralOffsets(indexedMvs.length, effRoadHalfW);
        indexedMvs.forEach((entry, sIdx) => {
          dirMovementOffsets.set(`${dir}::${a.id}::${entry.idx}`, offs[sIdx]);
        });
      });
    }
  }

  const armLayouts: ArmCalloutLayout[] = scenario.arms.map((arm) => {
    const v = getDirVectors(arm.direction);
    const indexedMvs = arm.movements.map((mv, idx) => ({ mv, idx }));
    // Sort in HK Left-Hand-Drive lane order: L (nearside kerb) -> S -> R (centerline)
    indexedMvs.sort((a, b) => {
      const diff = turnRank[a.mv.turn] - turnRank[b.mv.turn];
      return diff !== 0 ? diff : a.idx - b.idx;
    });

    interface RawMovement {
      mv: ApproachArm['movements'][number];
      mvIdx: number;
      laneOffset: number;
      startPt: Vec2;
      stopPt: Vec2;
      ctrlPt: Vec2;
      exitTip: Vec2;
      arrowPath: string;
      arrowHeadPoints: string;
      strokeWidth: number;
    }

    const rawMvs: RawMovement[] = indexedMvs.map(({ mv, idx }) => {
      const laneOffset =
        dirMovementOffsets.get(`${arm.direction}::${arm.id}::${idx}`) ??
        Math.round(effRoadHalfW * 0.5);
      const startPt = addVec(
        center,
        addVec(scaleVec(v.outVec, ARM_LEN - 6), scaleVec(v.leftVec, laneOffset)),
      );
      const stopPt = addVec(
        center,
        addVec(scaleVec(v.outVec, effCoreDist), scaleVec(v.leftVec, laneOffset)),
      );

      const flowRatio = Math.sqrt(Math.max(0, mv.flowPcu || 0) / maxFlow);
      const strokeWidth = Number((2.2 + 3.2 * flowRatio).toFixed(2));
      const headLen = 7.5 + strokeWidth * 1.05;
      const headHalfW = 3.6 + strokeWidth * 0.62;

      let exitTip: Vec2;
      let ctrlPt: Vec2;
      let arrowPath: string;
      let exitDir: Vec2;

      if (mv.turn === 'S') {
        exitDir = v.inVec;
        const straightReach = Math.max(112, effCoreDist + 42);
        exitTip = addVec(
          center,
          addVec(scaleVec(v.inVec, straightReach), scaleVec(v.leftVec, laneOffset)),
        );
        ctrlPt = {
          x: Number(((stopPt.x + exitTip.x) / 2).toFixed(1)),
          y: Number(((stopPt.y + exitTip.y) / 2).toFixed(1)),
        };
        const lineEnd = addVec(exitTip, scaleVec(exitDir, -headLen * 0.72));
        arrowPath = `M ${ptStr(startPt)} L ${ptStr(lineEnd)}`;
      } else {
        const resolvedExit = resolveTurnExitDirection(arm.direction, mv.turn, activeIncomingDirs);
        const deltaSteps = getTurnDeltaSteps(arm.direction, resolvedExit);

        if (Math.abs(deltaSteps) === 2 && !hasAcuteGap) {
          if (mv.turn === 'L') {
            exitDir = v.leftVec;
            const exitOffset = 28;
            const ctrl = addVec(
              center,
              addVec(scaleVec(v.outVec, exitOffset), scaleVec(v.leftVec, laneOffset)),
            );
            ctrlPt = ctrl;
            const curveEnd = addVec(
              center,
              addVec(scaleVec(v.outVec, exitOffset), scaleVec(v.leftVec, CORE_DIST)),
            );
            exitTip = addVec(
              center,
              addVec(scaleVec(v.outVec, exitOffset), scaleVec(v.leftVec, 102)),
            );
            const lineEnd = addVec(exitTip, scaleVec(exitDir, -headLen * 0.72));
            arrowPath = `M ${ptStr(startPt)} L ${ptStr(stopPt)} Q ${ptStr(ctrl)} ${ptStr(curveEnd)} L ${ptStr(lineEnd)}`;
          } else {
            exitDir = v.rightVec;
            const exitOffset = 14;
            const ctrl = addVec(
              center,
              addVec(scaleVec(v.leftVec, laneOffset), scaleVec(v.inVec, exitOffset)),
            );
            ctrlPt = ctrl;
            const curveEnd = addVec(
              center,
              addVec(scaleVec(v.rightVec, CORE_DIST), scaleVec(v.inVec, exitOffset)),
            );
            exitTip = addVec(
              center,
              addVec(scaleVec(v.rightVec, 96), scaleVec(v.inVec, exitOffset)),
            );
            const lineEnd = addVec(exitTip, scaleVec(exitDir, -headLen * 0.72));
            arrowPath = `M ${ptStr(startPt)} L ${ptStr(stopPt)} Q ${ptStr(ctrl)} ${ptStr(curveEnd)} L ${ptStr(lineEnd)}`;
          }
        } else {
          const exitV = getDirVectors(resolvedExit);
          exitDir = exitV.outVec;
          const exitLeft = exitV.ccwPerp; // HK LHT exit lane half
          const exitOffset =
            mv.turn === 'L'
              ? Math.round(effRoadHalfW * 0.62)
              : Math.round(effRoadHalfW * 0.36);
          const curveEnd = addVec(
            center,
            addVec(scaleVec(exitDir, effCoreDist), scaleVec(exitLeft, exitOffset)),
          );
          const exitReach = Math.max(106, effCoreDist + 34);
          exitTip = addVec(
            center,
            addVec(scaleVec(exitDir, exitReach), scaleVec(exitLeft, exitOffset)),
          );
          const dist = Math.hypot(curveEnd.x - stopPt.x, curveEnd.y - stopPt.y);
          const k =
            Math.abs(deltaSteps) === 3 ? Math.max(30, dist * 0.52) : Math.max(22, dist * 0.46);
          const c1 = addVec(stopPt, scaleVec(v.inVec, k));
          const c2 = addVec(curveEnd, scaleVec(exitDir, -k));
          ctrlPt = {
            x: Number(((c1.x + c2.x) / 2).toFixed(1)),
            y: Number(((c1.y + c2.y) / 2).toFixed(1)),
          };
          const lineEnd = addVec(exitTip, scaleVec(exitDir, -headLen * 0.72));
          arrowPath = `M ${ptStr(startPt)} L ${ptStr(stopPt)} C ${ptStr(c1)} ${ptStr(c2)} ${ptStr(curveEnd)} L ${ptStr(lineEnd)}`;
        }
      }

      const arrowHeadPoints = buildArrowHeadPolygon(exitTip, exitDir, headLen, headHalfW);

      return {
        mv,
        mvIdx: idx,
        laneOffset,
        startPt,
        stopPt,
        ctrlPt,
        exitTip,
        arrowPath,
        arrowHeadPoints,
        strokeWidth,
      };
    });

    const totalFlow = arm.movements.reduce((s, m) => s + (m.flowPcu || 0), 0);

    let headerBox: RectBox;
    let nameLines: string[];
    const movements: MovementGeometry[] = [];

    if (!isDenseLayout) {
      // Exact standard 1..4 unique-arm deterministic callout layout
      if (arm.direction === 'W') {
        const pillW = 94;
        const pillH = 21;
        const pitch = 24;
        const centerY = 259;
        const count = rawMvs.length;
        const startY = centerY - ((count - 1) * pitch) / 2;

        rawMvs.forEach((rm, i) => {
          const cyPill = startY + i * pitch;
          const box: RectBox = { x: 82, y: cyPill - pillH / 2, w: pillW, h: pillH };
          const attachX = box.x + box.w;
          const elbowX = rm.startPt.x - 5;
          const leaderPath = `M ${attachX.toFixed(1)} ${cyPill.toFixed(1)} L ${elbowX.toFixed(1)} ${cyPill.toFixed(1)} L ${rm.startPt.x.toFixed(1)} ${rm.startPt.y.toFixed(1)}`;
          movements.push({
            armId: arm.id,
            armShortCode: arm.shortCode,
            armName: arm.name,
            movementId: rm.mv.id,
            movementIndex: rm.mvIdx,
            turn: rm.mv.turn,
            flowPcu: rm.mv.flowPcu,
            label: rm.mv.label,
            strokeWidth: rm.strokeWidth,
            arrowPath: rm.arrowPath,
            arrowHeadPoints: rm.arrowHeadPoints,
            startPt: rm.startPt,
            stopPt: rm.stopPt,
            ctrlPt: rm.ctrlPt,
            exitTip: rm.exitTip,
            pillBox: box,
            leaderPath,
          });
        });

        const topPillTop = count > 0 ? startY - pillH / 2 : 248;
        nameLines = wrapLabel(arm.name, 20);
        const headerH = nameLines.length > 1 ? 44 : 36;
        headerBox = {
          x: 12,
          y: Math.max(66, topPillTop - 10 - headerH),
          w: 168,
          h: headerH,
        };
      } else if (arm.direction === 'E') {
        const tbSorted = [...rawMvs].sort((a, b) => a.startPt.y - b.startPt.y);
        const pillW = 94;
        const pillH = 21;
        const pitch = 24;
        const centerY = 301;
        const count = tbSorted.length;
        const startY = centerY - ((count - 1) * pitch) / 2;

        tbSorted.forEach((rm, i) => {
          const cyPill = startY + i * pitch;
          const box: RectBox = { x: 504, y: cyPill - pillH / 2, w: pillW, h: pillH };
          const attachX = box.x;
          const elbowX = rm.startPt.x + 5;
          const leaderPath = `M ${attachX.toFixed(1)} ${cyPill.toFixed(1)} L ${elbowX.toFixed(1)} ${cyPill.toFixed(1)} L ${rm.startPt.x.toFixed(1)} ${rm.startPt.y.toFixed(1)}`;
          movements.push({
            armId: arm.id,
            armShortCode: arm.shortCode,
            armName: arm.name,
            movementId: rm.mv.id,
            movementIndex: rm.mvIdx,
            turn: rm.mv.turn,
            flowPcu: rm.mv.flowPcu,
            label: rm.mv.label,
            strokeWidth: rm.strokeWidth,
            arrowPath: rm.arrowPath,
            arrowHeadPoints: rm.arrowHeadPoints,
            startPt: rm.startPt,
            stopPt: rm.stopPt,
            ctrlPt: rm.ctrlPt,
            exitTip: rm.exitTip,
            pillBox: box,
            leaderPath,
          });
        });

        const bottomPillBottom = count > 0 ? startY + (count - 1) * pitch + pillH / 2 : 312;
        nameLines = wrapLabel(arm.name, 20);
        const headerH = nameLines.length > 1 ? 44 : 36;
        headerBox = {
          x: 500,
          y: Math.min(CANVAS_H - headerH - 12, bottomPillBottom + 10),
          w: 168,
          h: headerH,
        };
      } else if (arm.direction === 'S') {
        const lrSorted = [...rawMvs].sort((a, b) => a.startPt.x - b.startPt.x);
        const count = lrSorted.length;
        const pillW = count >= 4 ? 72 : 80;
        const pillH = 22;
        const gap = 6;
        const totalW = count * pillW + Math.max(0, count - 1) * gap;
        const centerX = 319;
        const leftStart = centerX - totalW / 2;

        lrSorted.forEach((rm, i) => {
          const px = leftStart + i * (pillW + gap);
          const cxPill = px + pillW / 2;
          const box: RectBox = { x: px, y: 446, w: pillW, h: pillH };
          const leaderPath = `M ${cxPill.toFixed(1)} ${box.y.toFixed(1)} L ${cxPill.toFixed(1)} ${(rm.startPt.y + 6).toFixed(1)} L ${rm.startPt.x.toFixed(1)} ${rm.startPt.y.toFixed(1)}`;
          movements.push({
            armId: arm.id,
            armShortCode: arm.shortCode,
            armName: arm.name,
            movementId: rm.mv.id,
            movementIndex: rm.mvIdx,
            turn: rm.mv.turn,
            flowPcu: rm.mv.flowPcu,
            label: rm.mv.label,
            strokeWidth: rm.strokeWidth,
            arrowPath: rm.arrowPath,
            arrowHeadPoints: rm.arrowHeadPoints,
            startPt: rm.startPt,
            stopPt: rm.stopPt,
            ctrlPt: rm.ctrlPt,
            exitTip: rm.exitTip,
            pillBox: box,
            leaderPath,
          });
        });

        nameLines = wrapLabel(arm.name, 26);
        const headerH = nameLines.length > 1 ? 44 : 36;
        headerBox = {
          x: centerX - 118,
          y: 478,
          w: 236,
          h: headerH,
        };
      } else if (arm.direction === 'N') {
        const lrSorted = [...rawMvs].sort((a, b) => a.startPt.x - b.startPt.x);
        const count = lrSorted.length;
        const pillW = count >= 4 ? 72 : 80;
        const pillH = 22;
        const gap = 6;
        const totalW = count * pillW + Math.max(0, count - 1) * gap;
        const centerX = 361;
        const leftStart = centerX - totalW / 2;

        lrSorted.forEach((rm, i) => {
          const px = leftStart + i * (pillW + gap);
          const cxPill = px + pillW / 2;
          const box: RectBox = { x: px, y: 86, w: pillW, h: pillH };
          const attachY = box.y + box.h;
          const leaderPath = `M ${cxPill.toFixed(1)} ${attachY.toFixed(1)} L ${cxPill.toFixed(1)} ${(rm.startPt.y - 6).toFixed(1)} L ${rm.startPt.x.toFixed(1)} ${rm.startPt.y.toFixed(1)}`;
          movements.push({
            armId: arm.id,
            armShortCode: arm.shortCode,
            armName: arm.name,
            movementId: rm.mv.id,
            movementIndex: rm.mvIdx,
            turn: rm.mv.turn,
            flowPcu: rm.mv.flowPcu,
            label: rm.mv.label,
            strokeWidth: rm.strokeWidth,
            arrowPath: rm.arrowPath,
            arrowHeadPoints: rm.arrowHeadPoints,
            startPt: rm.startPt,
            stopPt: rm.stopPt,
            ctrlPt: rm.ctrlPt,
            exitTip: rm.exitTip,
            pillBox: box,
            leaderPath,
          });
        });

        nameLines = wrapLabel(arm.name, 26);
        const headerH = nameLines.length > 1 ? 44 : 36;
        headerBox = {
          x: centerX - 118,
          y: 78 - headerH,
          w: 236,
          h: headerH,
        };
      } else {
        // Diagonal arms: NE, NW, SE, SW
        const tbSorted = [...rawMvs].sort((a, b) => a.startPt.y - b.startPt.y);
        const isLeftHalf = arm.direction === 'NW' || arm.direction === 'SW';
        const isTopHalf = arm.direction === 'NE' || arm.direction === 'NW';
        const pillW = 86;
        const pillH = 21;
        const pitch = 24;
        const count = tbSorted.length;

        const anchor = addVec(
          center,
          addVec(scaleVec(v.outVec, 198), scaleVec(v.leftVec, 24)),
        );
        const clampedX = Math.max(18, Math.min(CANVAS_W - 180, isLeftHalf ? anchor.x - 86 : anchor.x));
        const baseCenterY = Math.max(82, Math.min(CANVAS_H - 92, anchor.y));
        const startY = baseCenterY - ((count - 1) * pitch) / 2;

        tbSorted.forEach((rm, i) => {
          const cyPill = startY + i * pitch;
          const box: RectBox = {
            x: clampedX,
            y: cyPill - pillH / 2,
            w: pillW,
            h: pillH,
          };
          const attachX = isLeftHalf ? box.x + box.w : box.x;
          const leaderPath = `M ${attachX.toFixed(1)} ${cyPill.toFixed(1)} L ${rm.startPt.x.toFixed(1)} ${rm.startPt.y.toFixed(1)}`;
          movements.push({
            armId: arm.id,
            armShortCode: arm.shortCode,
            armName: arm.name,
            movementId: rm.mv.id,
            movementIndex: rm.mvIdx,
            turn: rm.mv.turn,
            flowPcu: rm.mv.flowPcu,
            label: rm.mv.label,
            strokeWidth: rm.strokeWidth,
            arrowPath: rm.arrowPath,
            arrowHeadPoints: rm.arrowHeadPoints,
            startPt: rm.startPt,
            stopPt: rm.stopPt,
            ctrlPt: rm.ctrlPt,
            exitTip: rm.exitTip,
            pillBox: box,
            leaderPath,
          });
        });

        nameLines = wrapLabel(arm.name, 20);
        const headerH = nameLines.length > 1 ? 44 : 36;
        const headerY = isTopHalf
          ? Math.max(14, startY - pillH / 2 - 10 - headerH)
          : Math.min(CANVAS_H - headerH - 12, startY + (count - 1) * pitch + pillH / 2 + 10);
        headerBox = {
          x: Math.max(12, Math.min(CANVAS_W - 180, clampedX)),
          y: headerY,
          w: 168,
          h: headerH,
        };
      }
    } else {
      // Dense Multi-Arm Perimeter Anchor Placement (>4 arms or shared directions)
      const armsInDir = dirArmGroups.get(arm.direction) ?? [arm];
      const slotIdx = Math.max(0, armsInDir.findIndex((a) => a.id === arm.id));
      const countInDir = armsInDir.length;
      const fanStepDeg = countInDir >= 3 ? 22 : 28;
      const fanDeg =
        countInDir > 1 ? (slotIdx - (countInDir - 1) / 2) * fanStepDeg : 0;
      const effDeg = DIR_ANGLES_DEG[arm.direction] + fanDeg;
      const effVec = vecFromDeg(effDeg);

      const headerW = 150;
      nameLines = wrapLabel(arm.name, 16);
      const headerH = nameLines.length > 1 ? 42 : 34;
      const pillW = 72;
      const pillH = 19;
      const pitch = 22;

      const tbSorted = [...rawMvs].sort((a, b) => a.startPt.y - b.startPt.y);
      const count = tbSorted.length;

      // Perimeter anchor point outside road core
      const anchorX = CX + effVec.x * 246;
      const anchorY = CY + effVec.y * 212;
      const isLeftSide = anchorX < CX - 20;
      const isRightSide = anchorX > CX + 20;
      const isTopHalf = anchorY < CY;

      const boxX = isLeftSide
        ? Math.max(8, Math.min(182 - headerW, anchorX - headerW / 2))
        : isRightSide
          ? Math.min(CANVAS_W - headerW - 8, Math.max(498, anchorX - headerW / 2))
          : Math.max(8, Math.min(CANVAS_W - headerW - 8, anchorX - headerW / 2));

      const pillsBlockH = count > 0 ? (count - 1) * pitch + pillH : 0;
      const clusterH = headerH + (count > 0 ? 5 + pillsBlockH : 0);
      const minTopY = boxX < 62 ? 60 : 8;
      const clusterTop = Math.max(
        minTopY,
        Math.min(CANVAS_H - clusterH - 8, anchorY - clusterH / 2),
      );

      headerBox = {
        x: boxX,
        y: isTopHalf ? clusterTop : clusterTop + pillsBlockH + 5,
        w: headerW,
        h: headerH,
      };

      const pillsStartY = isTopHalf ? clusterTop + headerH + 5 : clusterTop;
      const pillX = isLeftSide
        ? boxX + headerW - pillW
        : boxX;

      tbSorted.forEach((rm, i) => {
        const py = pillsStartY + i * pitch;
        const box: RectBox = {
          x: pillX,
          y: py,
          w: pillW,
          h: pillH,
        };
        const cyPill = box.y + box.h / 2;
        const attachX = box.x + box.w / 2 < CX ? box.x + box.w : box.x;
        const leaderPath = `M ${attachX.toFixed(1)} ${cyPill.toFixed(1)} L ${rm.startPt.x.toFixed(1)} ${rm.startPt.y.toFixed(1)}`;
        movements.push({
          armId: arm.id,
          armShortCode: arm.shortCode,
          armName: arm.name,
          movementId: rm.mv.id,
          movementIndex: rm.mvIdx,
          turn: rm.mv.turn,
          flowPcu: rm.mv.flowPcu,
          label: rm.mv.label,
          strokeWidth: rm.strokeWidth,
          arrowPath: rm.arrowPath,
          arrowHeadPoints: rm.arrowHeadPoints,
          startPt: rm.startPt,
          stopPt: rm.stopPt,
          ctrlPt: rm.ctrlPt,
          exitTip: rm.exitTip,
          pillBox: box,
          leaderPath,
        });
      });
    }

    return {
      armId: arm.id,
      arm,
      totalFlow,
      headerBox,
      nameLines,
      movements,
    };
  });

  const hasDiagonalArm = scenario.arms.some(
    (a) => !['W', 'E', 'N', 'S'].includes(a.direction),
  );

  if (isDenseLayout || hasDiagonalArm) {
    // Deterministic separation solver keeping boxes inside viewBox & clear of North compass + central road intersection
    const compassFixed: RectBox = { x: 8, y: 8, w: 50, h: 50 };
    const centerRoadFixed: RectBox = {
      x: CX - ARM_LEN + 10,
      y: CY - ARM_LEN + 10,
      w: (ARM_LEN - 10) * 2,
      h: (ARM_LEN - 10) * 2,
    };

    const allMovableBoxes: Array<{ box: RectBox; kind: 'header' | 'pill'; armIdx: number }> = [];
    armLayouts.forEach((al, armIdx) => {
      allMovableBoxes.push({ box: al.headerBox, kind: 'header', armIdx });
      al.movements.forEach((mv) => {
        allMovableBoxes.push({ box: mv.pillBox, kind: 'pill', armIdx });
      });
    });

    const clampBox = (b: RectBox) => {
      b.x = Math.max(6, Math.min(CANVAS_W - b.w - 6, b.x));
      b.y = Math.max(6, Math.min(CANVAS_H - b.h - 6, b.y));
    };

    const margin = 4;
    for (let iter = 0; iter < 60; iter++) {
      let moved = false;

      // Push clear of fixed North compass badge
      for (const item of allMovableBoxes) {
        if (rectsOverlap(item.box, compassFixed, margin)) {
          const rightPush = compassFixed.x + compassFixed.w + margin - item.box.x;
          const downPush = compassFixed.y + compassFixed.h + margin - item.box.y;
          if (rightPush < downPush) item.box.x += rightPush;
          else item.box.y += downPush;
          clampBox(item.box);
          moved = true;
        }
        // Gentle nudge away from deep road core in dense layouts
        if (isDenseLayout && rectsOverlap(item.box, centerRoadFixed, 0)) {
          const cxB = item.box.x + item.box.w / 2;
          const cyB = item.box.y + item.box.h / 2;
          const pushL = item.box.x + item.box.w - centerRoadFixed.x;
          const pushR = centerRoadFixed.x + centerRoadFixed.w - item.box.x;
          const pushU = item.box.y + item.box.h - centerRoadFixed.y;
          const pushD = centerRoadFixed.y + centerRoadFixed.h - item.box.y;
          const minHoriz = cxB < CX ? pushL : pushR;
          const minVert = cyB < CY ? pushU : pushD;
          if (minHoriz <= minVert && minHoriz < 110) {
            item.box.x += cxB < CX ? -Math.min(18, minHoriz) : Math.min(18, minHoriz);
            clampBox(item.box);
          } else if (minVert < 110) {
            item.box.y += cyB < CY ? -Math.min(18, minVert) : Math.min(18, minVert);
            clampBox(item.box);
          }
        }
      }

      // Pairwise separation across all header & pill boxes
      for (let i = 0; i < allMovableBoxes.length; i++) {
        for (let j = i + 1; j < allMovableBoxes.length; j++) {
          const a = allMovableBoxes[i].box;
          const b = allMovableBoxes[j].box;
          if (!rectsOverlap(a, b, margin)) continue;

          const overlapX = Math.min(a.x + a.w + margin - b.x, b.x + b.w + margin - a.x);
          const overlapY = Math.min(a.y + a.h + margin - b.y, b.y + b.h + margin - a.y);

          if (overlapY <= overlapX * 1.35) {
            const sign = a.y + a.h / 2 <= b.y + b.h / 2 ? -1 : 1;
            const shift = Math.max(1, overlapY * 0.55);
            a.y += sign * shift;
            b.y -= sign * shift;
          } else {
            const sign = a.x + a.w / 2 <= b.x + b.w / 2 ? -1 : 1;
            const shift = Math.max(1, overlapX * 0.55);
            a.x += sign * shift;
            b.x -= sign * shift;
          }
          clampBox(a);
          clampBox(b);
          moved = true;
        }
      }

      if (!moved) break;
    }

    // Recompute leader paths from final separated pill positions to approach arrow bases
    for (const al of armLayouts) {
      for (const mv of al.movements) {
        const b = mv.pillBox;
        const cxP = b.x + b.w / 2;
        const cyP = b.y + b.h / 2;
        const dx = mv.startPt.x - cxP;
        const dy = mv.startPt.y - cyP;
        let ax = cxP;
        let ay = cyP;
        if (Math.abs(dx) * b.h >= Math.abs(dy) * b.w) {
          ax = dx >= 0 ? b.x + b.w : b.x;
        } else {
          ay = dy >= 0 ? b.y + b.h : b.y;
        }
        mv.leaderPath = `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${mv.startPt.x.toFixed(1)} ${mv.startPt.y.toFixed(1)}`;
      }
    }
  }

  return {
    mode: 'auto',
    ...shell,
    customStopBars: [],
    armLayouts,
  };
}

function normalizeAngleDeg(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a <= -180) a += 360;
  return Number(a.toFixed(1));
}

function computeShortestLeaderPath(box: RectBox, target: Vec2): string {
  const cxP = box.x + box.w / 2;
  const cyP = box.y + box.h / 2;
  const dx = target.x - cxP;
  const dy = target.y - cyP;
  let ax = cxP;
  let ay = cyP;
  if (Math.abs(dx) * box.h >= Math.abs(dy) * box.w) {
    ax = dx >= 0 ? box.x + box.w : box.x;
  } else {
    ay = dy >= 0 ? box.y + box.h : box.y;
  }
  return `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${target.x.toFixed(1)} ${target.y.toFixed(1)}`;
}

export function createInitialCustomLayout(scenario: ScenarioData): ScenarioDiagramLayout {
  const autoGeom = buildAutoJunctionGeometry(scenario);
  const arms: ScenarioDiagramLayout['arms'] = {};
  const movements: ScenarioDiagramLayout['movements'] = {};
  const center = { x: CX, y: CY };

  for (const autoArm of autoGeom.armLayouts) {
    const arm = autoArm.arm;
    const travelAngleDeg = normalizeAngleDeg(DIR_ANGLES_DEG[arm.direction] + 180);
    let stopLine: Vec2;
    if (autoArm.movements.length > 0) {
      const sumX = autoArm.movements.reduce((s, m) => s + m.stopPt.x, 0);
      const sumY = autoArm.movements.reduce((s, m) => s + m.stopPt.y, 0);
      stopLine = {
        x: Number((sumX / autoArm.movements.length).toFixed(1)),
        y: Number((sumY / autoArm.movements.length).toFixed(1)),
      };
    } else {
      const v = getDirVectors(arm.direction);
      const pt = addVec(center, addVec(scaleVec(v.outVec, CORE_DIST), scaleVec(v.leftVec, 21)));
      stopLine = { x: Number(pt.x.toFixed(1)), y: Number(pt.y.toFixed(1)) };
    }

    arms[arm.id] = {
      stopLine,
      travelAngleDeg,
      tailLength: 34,
      headerPos: {
        x: Number(autoArm.headerBox.x.toFixed(1)),
        y: Number(autoArm.headerBox.y.toFixed(1)),
      },
    };

    for (const mv of autoArm.movements) {
      const ctrlPt = mv.ctrlPt ?? {
        x: Number(((mv.stopPt.x + mv.exitTip.x) / 2).toFixed(1)),
        y: Number(((mv.stopPt.y + mv.exitTip.y) / 2).toFixed(1)),
      };
      movements[getCustomMovementKey(arm.id, mv.movementId)] = {
        ctrlPt: { x: Number(ctrlPt.x.toFixed(1)), y: Number(ctrlPt.y.toFixed(1)) },
        exitTip: { x: Number(mv.exitTip.x.toFixed(1)), y: Number(mv.exitTip.y.toFixed(1)) },
        pillPos: { x: Number(mv.pillBox.x.toFixed(1)), y: Number(mv.pillBox.y.toFixed(1)) },
      };
    }
  }

  return {
    mode: 'custom',
    arms,
    movements,
    underlay: scenario.diagramLayout?.underlay
      ? { ...scenario.diagramLayout.underlay }
      : undefined,
  };
}

export function buildCustomJunctionGeometry(
  scenario: ScenarioData,
  layout: ScenarioDiagramLayout,
): JunctionGeometry {
  const allFlows = scenario.arms.flatMap((a) => a.movements.map((m) => m.flowPcu || 0));
  const maxFlow = Math.max(100, ...allFlows);
  const turnRank: Record<TurningType, number> = { L: 0, S: 1, R: 2 };

  let autoFallbackCache: JunctionGeometry | null = null;
  const getAutoFallback = () => {
    if (!autoFallbackCache) {
      autoFallbackCache = buildAutoJunctionGeometry(scenario);
    }
    return autoFallbackCache;
  };

  const customStopBars: CustomStopBarLine[] = [];
  const armLayouts: ArmCalloutLayout[] = [];

  for (const arm of scenario.arms) {
    const existingArm = layout.arms[arm.id];
    let armCfg = existingArm;
    if (!armCfg) {
      const fbArm = getAutoFallback().armLayouts.find((a) => a.armId === arm.id);
      const fbTravelDeg = normalizeAngleDeg(DIR_ANGLES_DEG[arm.direction] + 180);
      const v = getDirVectors(arm.direction);
      const defaultStop = fbArm?.movements.length
        ? {
            x:
              fbArm.movements.reduce((s, m) => s + m.stopPt.x, 0) /
              fbArm.movements.length,
            y:
              fbArm.movements.reduce((s, m) => s + m.stopPt.y, 0) /
              fbArm.movements.length,
          }
        : addVec(
            { x: CX, y: CY },
            addVec(scaleVec(v.outVec, CORE_DIST), scaleVec(v.leftVec, 21)),
          );
      armCfg = {
        stopLine: defaultStop,
        travelAngleDeg: fbTravelDeg,
        tailLength: 34,
        headerPos: fbArm
          ? { x: fbArm.headerBox.x, y: fbArm.headerBox.y }
          : { x: 16, y: 70 },
      };
    }

    const rad = (armCfg.travelAngleDeg * Math.PI) / 180;
    const travelVec: Vec2 = { x: Math.cos(rad), y: Math.sin(rad) };
    const backVec: Vec2 = { x: -travelVec.x, y: -travelVec.y };
    // HK Left-Hand Drive: facing along travelVec, LEFT is (travelVec.y, -travelVec.x)
    const leftVec: Vec2 = { x: travelVec.y, y: -travelVec.x };
    const tailLen = armCfg.tailLength ?? 34;

    const indexedMvs = arm.movements.map((mv, idx) => ({ mv, idx }));
    indexedMvs.sort((a, b) => {
      const diff = turnRank[a.mv.turn] - turnRank[b.mv.turn];
      return diff !== 0 ? diff : a.idx - b.idx;
    });

    const laneGap = 11;
    const count = indexedMvs.length;
    const halfBar = armCfg.stopLineWidth
      ? armCfg.stopLineWidth / 2
      : Math.max(12, ((Math.max(1, count) - 1) * laneGap) / 2 + 8);

    const barP1 = addVec(armCfg.stopLine, scaleVec(leftVec, halfBar));
    const barP2 = addVec(armCfg.stopLine, scaleVec(leftVec, -halfBar));
    const tailCenter = addVec(armCfg.stopLine, scaleVec(backVec, tailLen));

    customStopBars.push({
      armId: arm.id,
      shortCode: arm.shortCode,
      x1: barP1.x,
      y1: barP1.y,
      x2: barP2.x,
      y2: barP2.y,
      center: armCfg.stopLine,
      travelVec,
      leftVec,
      tailCenter,
      angleDeg: armCfg.travelAngleDeg,
    });

    const nameLines = wrapLabel(arm.name, 20);
    const headerW = 148;
    const headerH = nameLines.length > 1 ? 42 : 34;
    const headerBox: RectBox = {
      x: Math.max(4, Math.min(CANVAS_W - headerW - 4, armCfg.headerPos.x)),
      y: Math.max(4, Math.min(CANVAS_H - headerH - 4, armCfg.headerPos.y)),
      w: headerW,
      h: headerH,
    };

    const totalFlow = arm.movements.reduce((s, m) => s + (m.flowPcu || 0), 0);
    const movements: MovementGeometry[] = [];

    indexedMvs.forEach(({ mv, idx }, sortedIdx) => {
      const lateralOff = count <= 1 ? 0 : ((count - 1) / 2 - sortedIdx) * laneGap;
      const stopPt = addVec(armCfg.stopLine, scaleVec(leftVec, lateralOff));
      const startPt = addVec(stopPt, scaleVec(backVec, tailLen));

      const mvKey = getCustomMovementKey(arm.id, mv.id);
      const savedMv = layout.movements[mvKey] ?? layout.movements[mv.id];

      let ctrlPt: Vec2;
      let exitTip: Vec2;
      let rawPillPos: Vec2;

      if (savedMv) {
        ctrlPt = savedMv.ctrlPt;
        exitTip = savedMv.exitTip;
        rawPillPos = savedMv.pillPos;
      } else {
        exitTip = addVec(stopPt, scaleVec(travelVec, 85));
        ctrlPt = {
          x: Number(((stopPt.x + exitTip.x) / 2).toFixed(1)),
          y: Number(((stopPt.y + exitTip.y) / 2).toFixed(1)),
        };
        const fbPillX =
          startPt.x < CX
            ? Math.max(8, startPt.x - 108)
            : Math.min(CANVAS_W - 96, startPt.x + 24);
        const fbPillY = Math.max(
          8,
          Math.min(CANVAS_H - 28, startPt.y - 10 + sortedIdx * 24),
        );
        rawPillPos = { x: fbPillX, y: fbPillY };
      }

      let dx = exitTip.x - ctrlPt.x;
      let dy = exitTip.y - ctrlPt.y;
      let dist = Math.hypot(dx, dy);
      if (dist < 1) {
        dx = exitTip.x - stopPt.x;
        dy = exitTip.y - stopPt.y;
        dist = Math.hypot(dx, dy);
      }
      const exitDir: Vec2 =
        dist >= 1 ? { x: dx / dist, y: dy / dist } : travelVec;

      const flowRatio = Math.sqrt(Math.max(0, mv.flowPcu || 0) / maxFlow);
      const strokeWidth = Number((2.2 + 3.2 * flowRatio).toFixed(2));
      const headLen = 7.5 + strokeWidth * 1.05;
      const headHalfW = 3.6 + strokeWidth * 0.62;
      const lineEnd = addVec(exitTip, scaleVec(exitDir, -headLen * 0.72));

      const arrowPath = `M ${ptStr(startPt)} L ${ptStr(stopPt)} Q ${ptStr(ctrlPt)} ${ptStr(lineEnd)}`;
      const arrowHeadPoints = buildArrowHeadPolygon(exitTip, exitDir, headLen, headHalfW);

      const flowStr = Math.round(mv.flowPcu || 0).toLocaleString();
      const pillText = `${mv.id} · ${flowStr}`;
      const pillW = Math.min(106, Math.max(70, Math.round(stringUnits(pillText) * 5.8 + 26)));
      const pillH = 20;
      const pillBox: RectBox = {
        x: Math.max(4, Math.min(CANVAS_W - pillW - 4, rawPillPos.x)),
        y: Math.max(4, Math.min(CANVAS_H - pillH - 4, rawPillPos.y)),
        w: pillW,
        h: pillH,
      };
      const leaderPath = computeShortestLeaderPath(pillBox, startPt);

      movements.push({
        armId: arm.id,
        armShortCode: arm.shortCode,
        armName: arm.name,
        movementId: mv.id,
        movementIndex: idx,
        turn: mv.turn,
        flowPcu: mv.flowPcu,
        label: mv.label,
        strokeWidth,
        arrowPath,
        arrowHeadPoints,
        startPt,
        stopPt,
        ctrlPt,
        exitTip,
        pillBox,
        leaderPath,
      });
    });

    armLayouts.push({
      armId: arm.id,
      arm,
      totalFlow,
      headerBox,
      nameLines,
      movements,
    });
  }

  return {
    mode: 'custom',
    roadDirs: [],
    roadFillPath: '',
    kerbStrokePaths: [],
    armMarkings: [],
    customStopBars,
    armLayouts,
  };
}

export function buildJunctionGeometry(scenario: ScenarioData): JunctionGeometry {
  if (scenario.diagramLayout?.mode === 'custom') {
    return buildCustomJunctionGeometry(scenario, scenario.diagramLayout);
  }
  return buildAutoJunctionGeometry(scenario);
}

export function rectsOverlap(a: RectBox, b: RectBox, margin = 0): boolean {
  return (
    a.x < b.x + b.w + margin &&
    a.x + a.w + margin > b.x &&
    a.y < b.y + b.h + margin &&
    a.y + a.h + margin > b.y
  );
}
