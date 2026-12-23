import { BIOMES } from './data/biomes.ts';
import { SeededRNG } from './rng.ts';
import {
  GRID_COLS,
  GRID_ROWS,
  type BiomeId,
  type GridCoord,
  type MapData,
  type MapProp,
  type PathPolylinePoint,
  type PathSample,
  type PropKind,
  type SpecialNode,
  type SpecialNodeType,
  type TileType,
} from './types.ts';

const ORTHO_DIRS: readonly GridCoord[] = [
  { col: 1, row: 0 },
  { col: -1, row: 0 },
  { col: 0, row: 1 },
  { col: 0, row: -1 },
];

function coordKey(c: number, r: number): number {
  return r * GRID_COLS + c;
}

function inBounds(col: number, row: number): boolean {
  return col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS;
}

export function countPathTurns(path: readonly GridCoord[]): number {
  let turns = 0;
  for (let i = 1; i < path.length - 1; i++) {
    const dc1 = path[i].col - path[i - 1].col;
    const dr1 = path[i].row - path[i - 1].row;
    const dc2 = path[i + 1].col - path[i].col;
    const dr2 = path[i + 1].row - path[i].row;
    if (dc1 !== dc2 || dr1 !== dr2) {
      turns++;
    }
  }
  return turns;
}

export function isValidNonAdjacentPath(
  path: readonly GridCoord[],
  minLen: number,
  maxLen: number,
  minTurns = 4,
): boolean {
  if (path.length < minLen || path.length > maxLen) return false;
  if (path[0].row !== 0 || path[path.length - 1].row !== GRID_ROWS - 1) return false;
  if (countPathTurns(path) < minTurns) return false;

  const indexMap = new Map<number, number>();
  for (let i = 0; i < path.length; i++) {
    const { col, row } = path[i];
    if (!inBounds(col, row)) return false;
    const k = coordKey(col, row);
    if (indexMap.has(k)) return false;
    indexMap.set(k, i);
  }

  for (let i = 0; i < path.length; i++) {
    const { col, row } = path[i];
    if (i > 0) {
      const dist = Math.abs(col - path[i - 1].col) + Math.abs(row - path[i - 1].row);
      if (dist !== 1) return false;
    }
    for (const d of ORTHO_DIRS) {
      const nc = col + d.col;
      const nr = row + d.row;
      if (!inBounds(nc, nr)) continue;
      const ni = indexMap.get(coordKey(nc, nr));
      if (ni !== undefined && Math.abs(ni - i) !== 1) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Generates a winding switchback path with optional vertical jogs via constrained backtracking.
 */
function tryGenerateDfsPath(
  rng: SeededRNG,
  minLen: number,
  maxLen: number,
): GridCoord[] | null {
  const startCol = rng.int(1, GRID_COLS - 2);
  const path: GridCoord[] = [{ col: startCol, row: 0 }];
  const visited = new Set<number>([coordKey(startCol, 0)]);

  let stepsBudget = 320;

  function hasOtherPathNeighbor(col: number, row: number, parentCol: number, parentRow: number): boolean {
    for (const d of ORTHO_DIRS) {
      const nc = col + d.col;
      const nr = row + d.row;
      if (nc === parentCol && nr === parentRow) continue;
      if (inBounds(nc, nr) && visited.has(coordKey(nc, nr))) {
        return true;
      }
    }
    return false;
  }

  function dfs(): boolean {
    stepsBudget--;
    if (stepsBudget <= 0) return false;

    const cur = path[path.length - 1];
    if (cur.row === GRID_ROWS - 1) {
      return path.length >= minLen && path.length <= maxLen && countPathTurns(path) >= 4;
    }

    if (path.length >= maxLen) return false;

    const remainingMinRows = GRID_ROWS - 1 - cur.row;
    if (path.length + remainingMinRows > maxLen) return false;

    const prev = path.length >= 2 ? path[path.length - 2] : null;
    const prevDc = prev ? cur.col - prev.col : 0;
    const prevDr = prev ? cur.row - prev.row : 1;

    // Score candidate directions to favor wide, scenic switchbacks.
    const candidates: Array<{ col: number; row: number; weight: number }> = [];
    for (const d of ORTHO_DIRS) {
      const nc = cur.col + d.col;
      const nr = cur.row + d.row;
      if (!inBounds(nc, nr)) continue;
      // Avoid going back onto row 0 except start, and avoid early exit on row 11.
      if (nr === 0) continue;
      if (nr === GRID_ROWS - 1 && path.length + 1 < minLen) continue;
      if (visited.has(coordKey(nc, nr))) continue;
      if (hasOtherPathNeighbor(nc, nr, cur.col, cur.row)) continue;

      let weight = 1.0;
      const isHorizontal = d.col !== 0;
      const continuing = d.col === prevDc && d.row === prevDr;

      if (isHorizontal) {
        // Favor long horizontal sweeps when we still need path length
        weight += path.length < minLen ? 2.4 : 1.1;
        if (continuing) weight += 1.6;
        // Prefer staying slightly inside outer edges occasionally for tower pockets
        if (nc === 0 || nc === GRID_COLS - 1) weight *= 0.65;
      } else if (d.row === 1) {
        // Downward movement
        weight += cur.row <= 1 ? 1.8 : 1.25;
        if (prevDr === 1) weight += 0.35;
      } else {
        // Upward movement: rare, only for occasional interesting U-bends in mid-map
        weight = cur.row >= 3 && cur.row <= GRID_ROWS - 3 && path.length < minLen - 4 ? 0.55 : 0.1;
      }

      candidates.push({ col: nc, row: nr, weight: weight * rng.range(0.55, 1.45) });
    }

    candidates.sort((a, b) => b.weight - a.weight);

    for (const cand of candidates) {
      const k = coordKey(cand.col, cand.row);
      path.push({ col: cand.col, row: cand.row });
      visited.add(k);
      if (dfs()) return true;
      visited.delete(k);
      path.pop();
    }

    return false;
  }

  return dfs() ? path : null;
}

/**
 * Guaranteed constructive serpentine fallback generator so every seed produces a clean valid map.
 */
function buildGuaranteedSwitchbackPath(
  rng: SeededRNG,
  minLen: number,
  maxLen: number,
): GridCoord[] {
  for (let attempt = 0; attempt < 50; attempt++) {
    const startCol = rng.int(1, 2);
    const goRightFirst = rng.chance(0.5);
    const col0 = goRightFirst ? startCol : GRID_COLS - 1 - startCol;

    const r1 = rng.int(2, 3);
    const r2 = r1 + rng.int(2, 3);
    const r3 = Math.min(GRID_ROWS - 2, r2 + rng.int(2, 3));
    const r4 = r3 + 2 <= GRID_ROWS - 2 ? r3 + 2 : null;

    const rows = r4 !== null ? [r1, r2, r3, r4] : [r1, r2, r3];
    const path: GridCoord[] = [];

    const pushTo = (tc: number, tr: number) => {
      if (path.length === 0) {
        path.push({ col: tc, row: tr });
        return;
      }
      let { col, row } = path[path.length - 1];
      while (col !== tc) {
        col += Math.sign(tc - col);
        path.push({ col, row });
      }
      while (row !== tr) {
        row += Math.sign(tr - row);
        path.push({ col, row });
      }
    };

    pushTo(col0, 0);
    let curCol = col0;
    let dir = goRightFirst ? 1 : -1;

    for (const targetRow of rows) {
      pushTo(curCol, targetRow);
      const targetCol =
        dir > 0 ? rng.int(GRID_COLS - 3, GRID_COLS - 1) : rng.int(0, 2);
      if (targetCol !== curCol) {
        pushTo(targetCol, targetRow);
        curCol = targetCol;
      }
      dir *= -1;
    }

    pushTo(curCol, GRID_ROWS - 1);

    if (isValidNonAdjacentPath(path, minLen, maxLen, 4)) {
      return path;
    }
  }

  // Deterministic fail-safe serpentine (length = 35, 6 turns, strictly non-adjacent)
  const fallback: GridCoord[] = [];
  const add = (c: number, r: number) => fallback.push({ col: c, row: r });
  for (let r = 0; r <= 2; r++) add(1, r);
  for (let c = 2; c <= 7; c++) add(c, 2);
  for (let r = 3; r <= 5; r++) add(7, r);
  for (let c = 6; c >= 1; c--) add(c, 5);
  for (let r = 6; r <= 8; r++) add(1, r);
  for (let c = 2; c <= 7; c++) add(c, 8);
  for (let r = 9; r <= 11; r++) add(7, r);
  return fallback;
}

/**
 * Converts grid road tiles into a smooth rounded-corner polyline with cumulative arc-length.
 */
export function buildSmoothPolyline(pathTiles: readonly GridCoord[]): {
  polyline: PathPolylinePoint[];
  totalLength: number;
} {
  const centers = pathTiles.map((t) => ({ x: t.col + 0.5, y: t.row + 0.5 }));
  // Extend slightly into portal (top) and gate (bottom)
  const raw: Array<{ x: number; y: number }> = [
    { x: centers[0].x, y: 0.12 },
    ...centers,
    { x: centers[centers.length - 1].x, y: GRID_ROWS - 0.12 },
  ];

  // Compress collinear interior points so only true corners get Bezier rounding
  const simplified: Array<{ x: number; y: number }> = [raw[0]];
  for (let i = 1; i < raw.length - 1; i++) {
    const prev = simplified[simplified.length - 1];
    const cur = raw[i];
    const next = raw[i + 1];
    const dx1 = cur.x - prev.x;
    const dy1 = cur.y - prev.y;
    const dx2 = next.x - cur.x;
    const dy2 = next.y - cur.y;
    const cross = Math.abs(dx1 * dy2 - dy1 * dx2);
    if (cross > 1e-4) {
      simplified.push(cur);
    }
  }
  simplified.push(raw[raw.length - 1]);

  const smoothPts: Array<{ x: number; y: number }> = [simplified[0]];
  const CORNER_RADIUS = 0.36;
  const ARC_STEPS = 5;

  for (let i = 1; i < simplified.length - 1; i++) {
    const prev = simplified[i - 1];
    const cur = simplified[i];
    const next = simplified[i + 1];

    const v1x = prev.x - cur.x;
    const v1y = prev.y - cur.y;
    const len1 = Math.hypot(v1x, v1y);
    const v2x = next.x - cur.x;
    const v2y = next.y - cur.y;
    const len2 = Math.hypot(v2x, v2y);

    const inset = Math.min(CORNER_RADIUS, len1 * 0.42, len2 * 0.42);
    const pStart = {
      x: cur.x + (v1x / len1) * inset,
      y: cur.y + (v1y / len1) * inset,
    };
    const pEnd = {
      x: cur.x + (v2x / len2) * inset,
      y: cur.y + (v2y / len2) * inset,
    };

    for (let s = 0; s <= ARC_STEPS; s++) {
      const t = s / ARC_STEPS;
      const omt = 1 - t;
      smoothPts.push({
        x: omt * omt * pStart.x + 2 * omt * t * cur.x + t * t * pEnd.x,
        y: omt * omt * pStart.y + 2 * omt * t * cur.y + t * t * pEnd.y,
      });
    }
  }
  smoothPts.push(simplified[simplified.length - 1]);

  const polyline: PathPolylinePoint[] = [];
  let acc = 0;
  for (let i = 0; i < smoothPts.length; i++) {
    const pt = smoothPts[i];
    if (i > 0) {
      const prev = smoothPts[i - 1];
      const seg = Math.hypot(pt.x - prev.x, pt.y - prev.y);
      if (seg < 1e-5) continue;
      acc += seg;
    }
    polyline.push({ x: pt.x, y: pt.y, dist: acc });
  }

  return { polyline, totalLength: acc };
}

/**
 * Samples world coordinates and heading angle along the smooth road polyline at `distance`.
 */
export function samplePath(map: MapData, distance: number): PathSample {
  const pts = map.polyline;
  if (pts.length === 0) return { x: 4.5, y: 0.5, angle: Math.PI / 2 };
  if (pts.length === 1 || distance <= 0) {
    const a =
      pts.length > 1 ? Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) : Math.PI / 2;
    return { x: pts[0].x, y: pts[0].y, angle: a };
  }
  const last = pts[pts.length - 1];
  if (distance >= last.dist) {
    const prev = pts[pts.length - 2];
    return {
      x: last.x,
      y: last.y,
      angle: Math.atan2(last.y - prev.y, last.x - prev.x),
    };
  }

  // Binary search segment containing distance
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].dist <= distance) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const a = pts[lo];
  const b = pts[hi];
  const segLen = Math.max(1e-6, b.dist - a.dist);
  const t = (distance - a.dist) / segLen;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

/**
 * Finds the nearest road distance along the polyline for any world point (useful for Vanguard/Rally).
 */
export function findNearestPathPoint(
  map: MapData,
  x: number,
  y: number,
): { x: number; y: number; dist: number; distanceSq: number } {
  let best = { x: map.polyline[0].x, y: map.polyline[0].y, dist: 0, distanceSq: Infinity };
  for (let i = 0; i < map.polyline.length - 1; i++) {
    const a = map.polyline[i];
    const b = map.polyline[i + 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abLenSq = abx * abx + aby * aby;
    if (abLenSq < 1e-8) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / abLenSq));
    const px = a.x + abx * t;
    const py = a.y + aby * t;
    const dSq = (px - x) * (px - x) + (py - y) * (py - y);
    if (dSq < best.distanceSq) {
      best = {
        x: px,
        y: py,
        dist: a.dist + (b.dist - a.dist) * t,
        distanceSq: dSq,
      };
    }
  }
  return best;
}

/**
 * Generates a full deterministic MapData for a given seed and biome.
 */
export function generateMap(seed: string, biome: BiomeId): MapData {
  const rng = new SeededRNG(`${seed}:map:${biome}`);
  const biomeCfg = BIOMES[biome];
  const minLen = biomeCfg.modifiers.minPathLength;
  const maxLen = 40;

  let pathTiles: GridCoord[] | null = null;
  for (let attempt = 0; attempt < 45; attempt++) {
    const candidate = tryGenerateDfsPath(rng, minLen, maxLen);
    if (candidate && isValidNonAdjacentPath(candidate, minLen, maxLen, 4)) {
      pathTiles = candidate;
      break;
    }
  }

  if (!pathTiles) {
    pathTiles = buildGuaranteedSwitchbackPath(rng, minLen, maxLen);
  }

  // Populate base tiles
  const tiles: TileType[][] = Array.from({ length: GRID_ROWS }, () =>
    Array.from({ length: GRID_COLS }, () => 'grass' as TileType),
  );
  const roadSet = new Set<number>();
  for (const pt of pathTiles) {
    tiles[pt.row][pt.col] = 'road';
    roadSet.add(coordKey(pt.col, pt.row));
  }

  // Score every grass tile by road adjacency & bend coverage
  interface GrassCandidate {
    col: number;
    row: number;
    orthoRoads: number;
    nearRoads: number;
    bendScore: number;
  }

  const grassCandidates: GrassCandidate[] = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      if (tiles[r][c] !== 'grass') continue;
      let orthoRoads = 0;
      for (const d of ORTHO_DIRS) {
        const nc = c + d.col;
        const nr = r + d.row;
        if (inBounds(nc, nr) && roadSet.has(coordKey(nc, nr))) {
          orthoRoads++;
        }
      }
      let nearRoads = 0;
      for (const pt of pathTiles) {
        const dist = Math.hypot(pt.col - c, pt.row - r);
        if (dist <= 2.3) nearRoads++;
      }
      const bendScore = orthoRoads * 3.5 + nearRoads + rng.range(0, 0.8);
      grassCandidates.push({ col: c, row: r, orthoRoads, nearRoads, bendScore });
    }
  }

  // Place 3–4 Special Power Nodes on prime bend-adjacent grass tiles
  const nodeCount = rng.chance(0.55) ? 4 : 3;
  const nodeTypesPool: SpecialNodeType[] = ['leyline', 'watchrock', 'wellspring'];
  const chosenTypes: SpecialNodeType[] = rng.shuffle(nodeTypesPool);
  if (nodeCount === 4) {
    chosenTypes.push(rng.pick(nodeTypesPool));
  }

  const bendCandidates = grassCandidates
    .filter((g) => g.orthoRoads >= 1 && g.row >= 1 && g.row <= GRID_ROWS - 2)
    .sort((a, b) => b.bendScore - a.bendScore);

  const specialNodes: SpecialNode[] = [];
  const specialSet = new Set<number>();

  for (const nodeType of chosenTypes) {
    let picked: GrassCandidate | undefined;
    // First pass: prefer tiles at least distance 2.2 away from other special nodes
    for (const cand of bendCandidates) {
      const k = coordKey(cand.col, cand.row);
      if (specialSet.has(k)) continue;
      const tooClose = specialNodes.some(
        (n) => Math.hypot(n.col - cand.col, n.row - cand.row) < 2.1,
      );
      if (!tooClose) {
        picked = cand;
        break;
      }
    }
    // Second pass: relax spacing if tight
    if (!picked) {
      picked = bendCandidates.find((c) => !specialSet.has(coordKey(c.col, c.row)));
    }
    if (picked) {
      specialNodes.push({ col: picked.col, row: picked.row, type: nodeType });
      specialSet.add(coordKey(picked.col, picked.row));
    }
  }

  // Place 4–7 decorative blocked terrain tiles AWAY from prime bends
  const blockedCount = rng.int(4, 7);
  const blockedCandidates = grassCandidates
    .filter((g) => !specialSet.has(coordKey(g.col, g.row)) && g.orthoRoads <= 1)
    .sort((a, b) => a.nearRoads - b.nearRoads + rng.range(-1.5, 1.5));

  const props: MapProp[] = [];
  const blockingPropKinds: Record<BiomeId, readonly PropKind[]> = {
    emerald: ['tree', 'boulder', 'pond', 'ruins'],
    ashen: ['dead_tree', 'boulder', 'ruins', 'ember_vent'],
    frostpeak: ['pine', 'boulder', 'crystal', 'ruins'],
  };

  let placedBlocked = 0;
  for (const cand of blockedCandidates) {
    if (placedBlocked >= blockedCount) break;
    tiles[cand.row][cand.col] = 'blocked';
    placedBlocked++;
    const kind = rng.pick(blockingPropKinds[biome]);
    props.push({
      x: cand.col + 0.5,
      y: cand.row + 0.5,
      col: cand.col,
      row: cand.row,
      kind,
      scale: rng.range(0.88, 1.14),
      variant: rng.int(0, 2),
      blocking: true,
    });
  }

  // Place non-blocking ambient props (flowers, tufts, snowdrifts) on open grass corners
  const ambientKinds: Record<BiomeId, readonly PropKind[]> = {
    emerald: ['flower', 'tuft'],
    ashen: ['tuft', 'ember_vent'],
    frostpeak: ['snowdrift', 'tuft'],
  };
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      if (tiles[r][c] !== 'grass') continue;
      if (specialSet.has(coordKey(c, r))) continue;
      if (rng.chance(0.24)) {
        props.push({
          x: c + rng.range(0.2, 0.8),
          y: r + rng.range(0.2, 0.8),
          col: c,
          row: r,
          kind: rng.pick(ambientKinds[biome]),
          scale: rng.range(0.7, 1.05),
          variant: rng.int(0, 2),
          blocking: false,
        });
      }
    }
  }

  const { polyline, totalLength } = buildSmoothPolyline(pathTiles);

  return {
    seed,
    biome,
    cols: GRID_COLS,
    rows: GRID_ROWS,
    tiles,
    pathTiles,
    polyline,
    totalPathLength: totalLength,
    portalTile: pathTiles[0],
    gateTile: pathTiles[pathTiles.length - 1],
    specialNodes,
    props,
  };
}
