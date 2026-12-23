import {
  GRID_COLS,
  GRID_ROWS,
  type BiomeConfig,
  type BiomeId,
  type MapData,
  type MapProp,
  type SpecialNode,
} from '../types.ts';

function hash2d(x: number, y: number, seed = 0): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function seedToNumber(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function smoothNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2d(xi, yi, seed);
  const b = hash2d(xi + 1, yi, seed);
  const c = hash2d(xi, yi + 1, seed);
  const d = hash2d(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, seed: number): number {
  return (
    smoothNoise(x, y, seed) * 0.6 +
    smoothNoise(x * 2.1 + 13.7, y * 2.1 + 7.3, seed + 17) * 0.28 +
    smoothNoise(x * 4.3 + 29.1, y * 4.3 + 19.4, seed + 53) * 0.12
  );
}

interface GroundTheme {
  baseA: string;
  baseB: string;
  sunPatch: string;
  shadePatch: string;
  speckLight: string;
  speckDark: string;
  tuftDark: string;
  tuftMid: string;
  tuftTip: string;
  roadShadow: string;
  roadVerge: string;
  roadMortar: string;
  roadRut: string;
  cobbleColors: readonly string[];
  cobbleHighlight: string;
  cobbleShadow: string;
  vignetteColor: string;
}

const GROUND_THEMES: Record<BiomeId, GroundTheme> = {
  emerald: {
    baseA: '#54823d',
    baseB: '#497335',
    sunPatch: 'rgba(136, 186, 86, 0.26)',
    shadePatch: 'rgba(32, 64, 28, 0.24)',
    speckLight: 'rgba(164, 208, 108, 0.34)',
    speckDark: 'rgba(36, 68, 28, 0.26)',
    tuftDark: '#2f5925',
    tuftMid: '#4c8036',
    tuftTip: '#89ba5b',
    roadShadow: 'rgba(24, 38, 18, 0.42)',
    roadVerge: '#6b7e41',
    roadMortar: '#8f7d60',
    roadRut: 'rgba(92, 74, 48, 0.26)',
    cobbleColors: ['#cab897', '#bfb08f', '#d5c4a3', '#b6a584', '#c7b89c'],
    cobbleHighlight: 'rgba(255, 248, 226, 0.42)',
    cobbleShadow: 'rgba(66, 52, 34, 0.48)',
    vignetteColor: 'rgba(14, 28, 14, 0.42)',
  },
  ashen: {
    baseA: '#433a44',
    baseB: '#38303a',
    sunPatch: 'rgba(108, 86, 94, 0.24)',
    shadePatch: 'rgba(20, 14, 24, 0.34)',
    speckLight: 'rgba(128, 108, 114, 0.26)',
    speckDark: 'rgba(22, 16, 26, 0.36)',
    tuftDark: '#2a2229',
    tuftMid: '#4d3a3c',
    tuftTip: '#7a5244',
    roadShadow: 'rgba(14, 10, 16, 0.56)',
    roadVerge: '#4e4147',
    roadMortar: '#3d343b',
    roadRut: 'rgba(24, 16, 22, 0.32)',
    cobbleColors: ['#6e6369', '#61575e', '#7b7076', '#584e55', '#695f68'],
    cobbleHighlight: 'rgba(206, 186, 188, 0.26)',
    cobbleShadow: 'rgba(18, 12, 20, 0.58)',
    vignetteColor: 'rgba(14, 8, 16, 0.52)',
  },
  frostpeak: {
    baseA: '#b4cbda',
    baseB: '#a1bbd0',
    sunPatch: 'rgba(232, 245, 255, 0.38)',
    shadePatch: 'rgba(84, 118, 148, 0.24)',
    speckLight: 'rgba(245, 252, 255, 0.52)',
    speckDark: 'rgba(92, 122, 150, 0.26)',
    tuftDark: '#5b7d94',
    tuftMid: '#86abc2',
    tuftTip: '#e6f5ff',
    roadShadow: 'rgba(42, 62, 84, 0.44)',
    roadVerge: '#89a1b6',
    roadMortar: '#4b5a6d',
    roadRut: 'rgba(40, 52, 68, 0.28)',
    cobbleColors: ['#77899c', '#6b7c90', '#8798ab', '#627386', '#7d8fa3'],
    cobbleHighlight: 'rgba(226, 242, 255, 0.36)',
    cobbleShadow: 'rgba(28, 38, 52, 0.52)',
    vignetteColor: 'rgba(16, 30, 48, 0.38)',
  },
};

export function bakeTerrainCanvas(
  map: MapData,
  biome: BiomeConfig,
  tileSize: number,
  resolution: number,
): HTMLCanvasElement {
  const boardW = tileSize * GRID_COLS;
  const boardH = tileSize * GRID_ROWS;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(boardW * resolution));
  canvas.height = Math.max(1, Math.round(boardH * resolution));

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.save();
  ctx.scale(resolution, resolution);

  const theme = GROUND_THEMES[biome.id];
  const seedNum = seedToNumber(map.seed);

  // 1. Rich organic painterly meadow / moor / snow ground (NO flat checkerboard!)
  paintOrganicGround(ctx, boardW, boardH, tileSize, biome.id, theme, seedNum);

  // 2. Sculpted medieval cobblestone road along map.polyline
  paintCobblestoneRoad(ctx, map, tileSize, biome.id, theme, seedNum);

  // 3. Special Power Nodes etched richly into terrain
  for (const node of map.specialNodes) {
    paintSpecialNodeBase(ctx, node, tileSize);
  }

  // 4. Ground-level terrain props (ponds, boulders, flowers, tufts, snowdrifts, ember vents, crystals)
  // Note: trees & ruin arches are rendered as live Y-sorted Pixi sprites in Layer 2!
  for (const prop of map.props) {
    if (
      prop.kind === 'tree' ||
      prop.kind === 'pine' ||
      prop.kind === 'dead_tree' ||
      prop.kind === 'ruins'
    ) {
      // Paint a subtle natural soil/moss ring beneath trees & ruin arches so they feel rooted!
      paintPropRootBed(ctx, prop, tileSize, biome.id);
      continue;
    }
    paintBakedProp(ctx, prop, tileSize, biome, seedNum);
  }

  // 5. Soft organic inner vignette along map borders for cinematic framing
  paintInnerVignette(ctx, boardW, boardH, tileSize, theme.vignetteColor);

  ctx.restore();
  return canvas;
}

function paintOrganicGround(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  ts: number,
  biomeId: BiomeId,
  theme: GroundTheme,
  seedNum: number,
): void {
  // Base vertical gradient (subtle top-to-bottom atmospheric depth)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, theme.baseA);
  bg.addColorStop(0.55, theme.baseB);
  bg.addColorStop(1, theme.baseA);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Multi-layered soft painterly noise patches (dappled sunlight & cool shade)
  const patchCount = 72;
  for (let i = 0; i < patchCount; i++) {
    const px = hash2d(i, 1, seedNum) * w;
    const py = hash2d(i, 2, seedNum) * h;
    const n = fbm(px / (ts * 2.2), py / (ts * 2.2), seedNum);
    const rx = ts * (0.9 + hash2d(i, 3, seedNum) * 1.9);
    const ry = rx * (0.55 + hash2d(i, 4, seedNum) * 0.45);
    const rot = hash2d(i, 5, seedNum) * Math.PI;
    const isSun = n > 0.5;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, isSun ? theme.sunPatch : theme.shadePatch);
    g.addColorStop(0.65, isSun ? theme.sunPatch.replace(/[\d.]+\)$/, '0.09)') : theme.shadePatch.replace(/[\d.]+\)$/, '0.08)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Biome-specific micro surface details (pebbles, clover, magma cracks, frost ripples)
  if (biomeId === 'ashen') {
    // Subtle glowing magma fissures & basalt cracks in the moor
    for (let i = 0; i < 14; i++) {
      const fx = hash2d(i, 31, seedNum) * w;
      const fy = hash2d(i, 32, seedNum) * h;
      const len = ts * (0.55 + hash2d(i, 33, seedNum) * 0.85);
      const ang = hash2d(i, 34, seedNum) * Math.PI * 2;
      const mx = fx + Math.cos(ang + 0.35) * len * 0.5;
      const my = fy + Math.sin(ang + 0.35) * len * 0.5;
      const ex = fx + Math.cos(ang) * len;
      const ey = fy + Math.sin(ang) * len;

      ctx.strokeStyle = 'rgba(18, 12, 18, 0.55)';
      ctx.lineWidth = Math.max(1.5, ts * 0.06);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(mx, my);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      if (hash2d(i, 35, seedNum) > 0.45) {
        ctx.strokeStyle = 'rgba(255, 118, 42, 0.38)';
        ctx.lineWidth = Math.max(0.8, ts * 0.025);
        ctx.stroke();
      }
    }
  } else if (biomeId === 'frostpeak') {
    // Wind-swept snow drifts & delicate ice sheen bands
    for (let i = 0; i < 24; i++) {
      const sx = hash2d(i, 41, seedNum) * w;
      const sy = hash2d(i, 42, seedNum) * h;
      const rw = ts * (0.7 + hash2d(i, 43, seedNum) * 1.1);
      const rh = ts * (0.14 + hash2d(i, 44, seedNum) * 0.14);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-0.18 + hash2d(i, 45, seedNum) * 0.16);
      ctx.fillStyle = 'rgba(242, 250, 255, 0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(92, 126, 156, 0.14)';
      ctx.beginPath();
      ctx.ellipse(0, rh * 0.65, rw * 0.85, rh * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Fine painterly texture grain & tiny pebbles
  const speckCount = 220;
  for (let i = 0; i < speckCount; i++) {
    const sx = hash2d(i, 11, seedNum) * w;
    const sy = hash2d(i, 12, seedNum) * h;
    const r = Math.max(0.9, ts * (0.022 + hash2d(i, 13, seedNum) * 0.03));
    ctx.fillStyle = i % 2 === 0 ? theme.speckLight : theme.speckDark;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r * 1.3, r * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Scattered pixel-styled grass tufts / heather / frost sprigs + tiny wildflowers
  const tuftCount = 135;
  for (let i = 0; i < tuftCount; i++) {
    const gx = hash2d(i, 21, seedNum) * w;
    const gy = hash2d(i, 22, seedNum) * h;
    const s = ts * (0.08 + hash2d(i, 23, seedNum) * 0.065);
    const blades = 3 + (i % 2);

    ctx.lineCap = 'round';
    for (let b = 0; b < blades; b++) {
      const spread = (b - (blades - 1) / 2) * 0.42;
      const bh = s * (0.85 + hash2d(i, 24 + b, seedNum) * 0.5);
      ctx.strokeStyle = b === 0 ? theme.tuftDark : b === blades - 1 ? theme.tuftTip : theme.tuftMid;
      ctx.lineWidth = Math.max(1.1, ts * 0.032);
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(
        gx + spread * bh * 0.7,
        gy - bh * 0.6,
        gx + spread * bh * 1.25,
        gy - bh,
      );
      ctx.stroke();
    }

    // Tiny wildflower / clover clusters in Emerald
    if (biomeId === 'emerald' && hash2d(i, 29, seedNum) > 0.72) {
      const flowerColors = ['#fff2a6', '#ff9ec4', '#9ed8ff', '#ffffff'];
      const col = flowerColors[i % flowerColors.length];
      for (let f = 0; f < 3; f++) {
        const fx = gx + (hash2d(i, 60 + f, seedNum) - 0.5) * ts * 0.22;
        const fy = gy + (hash2d(i, 70 + f, seedNum) - 0.5) * ts * 0.16;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(fx, fy, Math.max(1.2, ts * 0.036), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function strokePolyline(ctx: CanvasRenderingContext2D, map: MapData, ts: number): void {
  const pts = map.polyline;
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x * ts, pts[0].y * ts);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x * ts, pts[i].y * ts);
  }
  ctx.stroke();
}

function paintCobblestoneRoad(
  ctx: CanvasRenderingContext2D,
  map: MapData,
  ts: number,
  biomeId: BiomeId,
  theme: GroundTheme,
  seedNum: number,
): void {
  const pts = map.polyline;
  if (pts.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Wide earthen outer ambient-occlusion shadow
  ctx.strokeStyle = theme.roadShadow;
  ctx.lineWidth = ts * 0.94;
  strokePolyline(ctx, map, ts);

  // 2. Mossy / grassy / snowy road verge border
  ctx.strokeStyle = theme.roadVerge;
  ctx.lineWidth = ts * 0.84;
  strokePolyline(ctx, map, ts);

  // 3. Sculpted dark stone curb rim
  ctx.strokeStyle = theme.cobbleShadow;
  ctx.lineWidth = ts * 0.76;
  strokePolyline(ctx, map, ts);

  // 4. Warm mortar bed
  ctx.strokeStyle = theme.roadMortar;
  ctx.lineWidth = ts * 0.7;
  strokePolyline(ctx, map, ts);

  // 5. Individually shaded rounded medieval cobblestones spaced smoothly along polyline
  const stepDist = 0.22;
  let stoneIdx = 0;
  for (let d = 0.08; d <= map.totalPathLength - 0.08; d += stepDist) {
    // Sample position & tangent along polyline
    const sample = samplePolyline(pts, d);
    const nx = -Math.sin(sample.angle);
    const ny = Math.cos(sample.angle);

    // 3 rows across the road width (center + staggered left/right)
    const rowOffsets = stoneIdx % 2 === 0 ? [-0.2, 0.0, 0.2] : [-0.23, -0.07, 0.09, 0.23];
    for (let j = 0; j < rowOffsets.length; j++) {
      const lat = rowOffsets[j] + (hash2d(stoneIdx, j * 3 + 1, seedNum) - 0.5) * 0.05;
      const along = (hash2d(stoneIdx, j * 3 + 2, seedNum) - 0.5) * 0.05;
      const wx = sample.x + nx * lat + Math.cos(sample.angle) * along;
      const wy = sample.y + ny * lat + Math.sin(sample.angle) * along;
      const cx = wx * ts;
      const cy = wy * ts;

      const sw = ts * (0.145 + hash2d(stoneIdx, j * 3 + 3, seedNum) * 0.055);
      const sh = ts * (0.105 + hash2d(stoneIdx, j * 3 + 4, seedNum) * 0.04);
      const jitterRot = sample.angle + (hash2d(stoneIdx, j * 3 + 5, seedNum) - 0.5) * 0.25;
      const col = theme.cobbleColors[(stoneIdx * 5 + j) % theme.cobbleColors.length];

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(jitterRot);

      // Bottom-right mortar shadow
      ctx.fillStyle = theme.cobbleShadow;
      drawRoundedStone(ctx, 0.9, 1.1, sw, sh, Math.min(sw, sh) * 0.38);
      ctx.fill();

      // Main stone body
      ctx.fillStyle = col;
      drawRoundedStone(ctx, 0, 0, sw, sh, Math.min(sw, sh) * 0.38);
      ctx.fill();

      // Top-left warm directional highlight
      ctx.fillStyle = theme.cobbleHighlight;
      drawRoundedStone(ctx, -sw * 0.12, -sh * 0.16, sw * 0.65, sh * 0.45, Math.min(sw, sh) * 0.26);
      ctx.fill();

      ctx.restore();
    }

    // Occasional moss / frost speck tucked in road edge crevices
    if (stoneIdx % 3 === 0) {
      const side = stoneIdx % 6 === 0 ? -1 : 1;
      const edgeLat = side * (0.31 + hash2d(stoneIdx, 91, seedNum) * 0.06);
      const mx = (sample.x + nx * edgeLat) * ts;
      const my = (sample.y + ny * edgeLat) * ts;
      ctx.fillStyle =
        biomeId === 'emerald'
          ? 'rgba(72, 128, 46, 0.55)'
          : biomeId === 'frostpeak'
            ? 'rgba(225, 244, 255, 0.55)'
            : 'rgba(190, 92, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(mx, my, ts * 0.075, ts * 0.05, sample.angle, 0, Math.PI * 2);
      ctx.fill();
    }

    stoneIdx++;
  }

  // 6. Subtle worn twin wagon ruts along the road center for medieval realism
  ctx.strokeStyle = theme.roadRut;
  ctx.lineWidth = Math.max(1.4, ts * 0.055);
  for (const offset of [-0.14, 0.14]) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const ang = Math.atan2(next.y - prev.y, next.x - prev.x);
      const rx = (pts[i].x - Math.sin(ang) * offset) * ts;
      const ry = (pts[i].y + Math.cos(ang) * offset) * ts;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.stroke();
  }

  ctx.restore();
}

function drawRoundedStone(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  r: number,
): void {
  const x = cx - w / 2;
  const y = cy - h / 2;
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function samplePolyline(
  pts: MapData['polyline'],
  dist: number,
): { x: number; y: number; angle: number } {
  if (dist <= 0 || pts.length < 2) {
    const a = pts.length > 1 ? Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) : Math.PI / 2;
    return { x: pts[0].x, y: pts[0].y, angle: a };
  }
  const last = pts[pts.length - 1];
  if (dist >= last.dist) {
    const prev = pts[pts.length - 2];
    return { x: last.x, y: last.y, angle: Math.atan2(last.y - prev.y, last.x - prev.x) };
  }
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].dist <= dist) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const t = (dist - a.dist) / Math.max(1e-6, b.dist - a.dist);
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

function paintSpecialNodeBase(ctx: CanvasRenderingContext2D, node: SpecialNode, ts: number): void {
  const cx = (node.col + 0.5) * ts;
  const cy = (node.row + 0.5) * ts;
  const r = ts * 0.44;

  ctx.save();
  // Ground recess shadow
  ctx.fillStyle = 'rgba(10, 14, 18, 0.36)';
  ctx.beginPath();
  ctx.arc(cx, cy + ts * 0.03, r * 1.04, 0, Math.PI * 2);
  ctx.fill();

  if (node.type === 'leyline') {
    // Carved dark slate medallion with inlaid glowing arcane amethyst grooves
    const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#5a3599');
    g.addColorStop(0.55, '#3b275c');
    g.addColorStop(1, '#261c38');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#c89bff';
    ctx.lineWidth = Math.max(1.6, ts * 0.045);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2);
    ctx.stroke();

    // Inner rune star
    ctx.strokeStyle = 'rgba(225, 198, 255, 0.85)';
    ctx.lineWidth = Math.max(1.2, ts * 0.032);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6;
      const px = cx + Math.cos(a) * r * 0.58;
      const py = cy + Math.sin(a) * r * 0.58;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  } else if (node.type === 'watchrock') {
    // Raised golden-trimmed octagonal highland flagstone dais
    ctx.fillStyle = '#5d636b';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f2c96b';
    ctx.lineWidth = Math.max(1.6, ts * 0.045);
    ctx.stroke();

    // Inner beveled stone highlight
    ctx.fillStyle = '#7e8690';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = cx + Math.cos(a) * r * 0.72;
      const py = cy + Math.sin(a) * r * 0.72;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Crosshair sightlines
    ctx.strokeStyle = 'rgba(255, 224, 130, 0.78)';
    ctx.lineWidth = Math.max(1.2, ts * 0.03);
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.45, cy);
    ctx.lineTo(cx + r * 0.45, cy);
    ctx.moveTo(cx, cy - r * 0.45);
    ctx.lineTo(cx, cy + r * 0.45);
    ctx.stroke();
  } else {
    // Golden Wellspring stone rim + luminous turquoise spring water
    ctx.fillStyle = '#8b8373';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e5be60';
    ctx.lineWidth = Math.max(1.5, ts * 0.042);
    ctx.stroke();

    const wg = ctx.createRadialGradient(cx - r * 0.15, cy - r * 0.15, r * 0.08, cx, cy, r * 0.78);
    wg.addColorStop(0, '#a6fff8');
    wg.addColorStop(0.5, '#3dc5cf');
    wg.addColorStop(1, '#1b6e82');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.76, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function paintPropRootBed(
  ctx: CanvasRenderingContext2D,
  prop: MapProp,
  ts: number,
  biomeId: BiomeId,
): void {
  const cx = prop.x * ts;
  const cy = (prop.y + 0.12) * ts;
  const rx = ts * 0.38 * prop.scale;
  const ry = ts * 0.22 * prop.scale;
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
  const col =
    biomeId === 'emerald'
      ? 'rgba(34, 58, 22, 0.36)'
      : biomeId === 'ashen'
        ? 'rgba(20, 12, 18, 0.45)'
        : 'rgba(66, 94, 118, 0.34)';
  g.addColorStop(0, col);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintBakedProp(
  ctx: CanvasRenderingContext2D,
  prop: MapProp,
  ts: number,
  biome: BiomeConfig,
  seedNum: number,
): void {
  const cx = prop.x * ts;
  const cy = prop.y * ts;
  const s = prop.scale * ts;

  ctx.save();

  switch (prop.kind) {
    case 'pond': {
      // Layered organic shoreline + turquoise/deep water + stones + lily pads
      const rx = s * 0.48;
      const ry = s * 0.36;

      // Muddy/pebbled outer shoreline
      ctx.fillStyle = biome.id === 'ashen' ? '#3a2420' : biome.id === 'frostpeak' ? '#7b94a8' : '#586942';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 1.12, ry * 1.14, 0.12, 0, Math.PI * 2);
      ctx.fill();

      // Water gradient
      const wg = ctx.createRadialGradient(cx - rx * 0.15, cy - ry * 0.2, rx * 0.1, cx, cy, rx);
      if (biome.id === 'ashen') {
        wg.addColorStop(0, '#ffae42');
        wg.addColorStop(0.55, '#d64924');
        wg.addColorStop(1, '#611d14');
      } else if (biome.id === 'frostpeak') {
        wg.addColorStop(0, '#9be6ff');
        wg.addColorStop(0.55, '#4c94b8');
        wg.addColorStop(1, '#265370');
      } else {
        wg.addColorStop(0, '#62c4d6');
        wg.addColorStop(0.58, '#2d7d96');
        wg.addColorStop(1, '#184c63');
      }
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0.12, 0, Math.PI * 2);
      ctx.fill();

      // Rim stones around shoreline
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + prop.variant * 0.6;
        const sx = cx + Math.cos(a) * rx * 0.98;
        const sy = cy + Math.sin(a) * ry * 0.98;
        ctx.fillStyle = i % 2 === 0 ? '#7d858c' : '#656c73';
        ctx.beginPath();
        ctx.ellipse(sx, sy, s * 0.085, s * 0.06, a, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.ellipse(sx - 1, sy - 1, s * 0.04, s * 0.025, a, 0, Math.PI * 2);
        ctx.fill();
      }

      // Lily pads & tiny lotus in Emerald
      if (biome.id === 'emerald') {
        const pads = [
          { dx: -0.24, dy: -0.06, r: 0.11, rot: 0.4 },
          { dx: 0.2, dy: 0.1, r: 0.1, rot: 2.3 },
        ];
        for (const p of pads) {
          ctx.fillStyle = '#4c9440';
          ctx.beginPath();
          ctx.moveTo(cx + rx * p.dx, cy + ry * p.dy);
          ctx.arc(cx + rx * p.dx, cy + ry * p.dy, s * p.r, p.rot, p.rot + Math.PI * 1.78);
          ctx.closePath();
          ctx.fill();
        }
        // Tiny pink lotus blossom
        ctx.fillStyle = '#ff9ec4';
        ctx.beginPath();
        ctx.arc(cx + rx * 0.2, cy + ry * 0.08, s * 0.042, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'boulder': {
      // Ground shadow
      ctx.fillStyle = 'rgba(10, 14, 16, 0.38)';
      ctx.beginPath();
      ctx.ellipse(cx + s * 0.05, cy + s * 0.16, s * 0.36, s * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();

      // Main faceted rock
      const rockDark = biome.id === 'ashen' ? '#2c2530' : biome.id === 'frostpeak' ? '#516073' : '#5e656b';
      const rockMid = biome.id === 'ashen' ? '#463d4a' : biome.id === 'frostpeak' ? '#748599' : '#80888f';
      const rockLit = biome.id === 'ashen' ? '#635869' : biome.id === 'frostpeak' ? '#b8cde0' : '#a7b0b8';

      ctx.fillStyle = rockDark;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.32, cy + s * 0.12);
      ctx.lineTo(cx - s * 0.24, cy - s * 0.18);
      ctx.lineTo(cx + s * 0.06, cy - s * 0.26);
      ctx.lineTo(cx + s * 0.32, cy - s * 0.06);
      ctx.lineTo(cx + s * 0.28, cy + s * 0.16);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = rockMid;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.26, cy + s * 0.04);
      ctx.lineTo(cx - s * 0.22, cy - s * 0.16);
      ctx.lineTo(cx + s * 0.05, cy - s * 0.23);
      ctx.lineTo(cx + s * 0.22, cy - s * 0.06);
      ctx.lineTo(cx + s * 0.08, cy + s * 0.08);
      ctx.closePath();
      ctx.fill();

      // Top highlight or moss / snow cap
      ctx.fillStyle = biome.id === 'frostpeak' ? '#e6f5ff' : biome.id === 'emerald' ? '#5e9644' : rockLit;
      ctx.beginPath();
      ctx.ellipse(cx - s * 0.04, cy - s * 0.15, s * 0.16, s * 0.075, -0.2, 0, Math.PI * 2);
      ctx.fill();

      // Companion side stone
      ctx.fillStyle = rockDark;
      ctx.beginPath();
      ctx.ellipse(cx + s * 0.26, cy + s * 0.14, s * 0.13, s * 0.09, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rockMid;
      ctx.beginPath();
      ctx.ellipse(cx + s * 0.24, cy + s * 0.12, s * 0.09, s * 0.055, 0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'crystal': {
      // Ground shadow & frosty base
      ctx.fillStyle = 'rgba(20, 48, 72, 0.34)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + s * 0.14, s * 0.34, s * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();

      const shards = [
        { dx: -0.14, dy: 0.08, w: 0.12, h: 0.32, tilt: -0.28, col: '#5ac4e8' },
        { dx: 0.15, dy: 0.1, w: 0.11, h: 0.28, tilt: 0.32, col: '#48a9d6' },
        { dx: 0.0, dy: 0.12, w: 0.15, h: 0.44, tilt: 0.04, col: '#84e4ff' },
      ];
      for (const sh of shards) {
        ctx.save();
        ctx.translate(cx + s * sh.dx, cy + s * sh.dy);
        ctx.rotate(sh.tilt);
        ctx.fillStyle = sh.col;
        ctx.beginPath();
        ctx.moveTo(0, -s * sh.h);
        ctx.lineTo(s * sh.w * 0.55, -s * sh.h * 0.3);
        ctx.lineTo(s * sh.w * 0.42, 0);
        ctx.lineTo(-s * sh.w * 0.42, 0);
        ctx.lineTo(-s * sh.w * 0.55, -s * sh.h * 0.3);
        ctx.closePath();
        ctx.fill();

        // Bright crystal facet edge
        ctx.fillStyle = 'rgba(240, 252, 255, 0.65)';
        ctx.beginPath();
        ctx.moveTo(0, -s * sh.h);
        ctx.lineTo(-s * sh.w * 0.05, -s * sh.h * 0.1);
        ctx.lineTo(-s * sh.w * 0.45, -s * sh.h * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      break;
    }

    case 'ember_vent': {
      // Charred volcanic fissure with glowing molten core
      const r = s * (prop.blocking ? 0.38 : 0.2);
      ctx.fillStyle = '#241a21';
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.12, r * 0.78, 0.2, 0, Math.PI * 2);
      ctx.fill();

      const eg = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r * 0.85);
      eg.addColorStop(0, '#ffe078');
      eg.addColorStop(0.45, '#ff6d24');
      eg.addColorStop(0.85, '#7a1f14');
      eg.addColorStop(1, 'rgba(36, 26, 33, 0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 0.85, r * 0.55, 0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'flower': {
      const palette = ['#ffe57f', '#ff9ec4', '#9be2ff', '#ffffff'];
      const col = palette[(prop.variant + Math.floor(hash2d(prop.col, prop.row, seedNum) * 4)) % palette.length];
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + prop.variant;
        const fx = cx + Math.cos(ang) * s * 0.11;
        const fy = cy + Math.sin(ang) * s * 0.08;
        ctx.fillStyle = '#3b6e2d';
        ctx.fillRect(fx - 0.8, fy, 1.6, s * 0.07);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(fx, fy, Math.max(1.4, s * 0.045), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'snowdrift': {
      ctx.fillStyle = 'rgba(240, 250, 255, 0.65)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 0.22, s * 0.1, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(130, 165, 195, 0.25)';
      ctx.beginPath();
      ctx.ellipse(cx + s * 0.02, cy + s * 0.05, s * 0.2, s * 0.05, -0.15, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'tuft': {
      const theme = GROUND_THEMES[biome.id];
      ctx.lineCap = 'round';
      for (let b = -1; b <= 1; b++) {
        ctx.strokeStyle = b === 0 ? theme.tuftTip : theme.tuftMid;
        ctx.lineWidth = Math.max(1.2, s * 0.035);
        ctx.beginPath();
        ctx.moveTo(cx, cy + s * 0.04);
        ctx.quadraticCurveTo(cx + b * s * 0.06, cy - s * 0.04, cx + b * s * 0.12, cy - s * 0.11);
        ctx.stroke();
      }
      break;
    }

    default:
      break;
  }

  ctx.restore();
}

function paintInnerVignette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  ts: number,
  color: string,
): void {
  const edge = Math.max(14, ts * 0.55);

  const top = ctx.createLinearGradient(0, 0, 0, edge);
  top.addColorStop(0, color);
  top.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, w, edge);

  const bot = ctx.createLinearGradient(0, h, 0, h - edge);
  bot.addColorStop(0, color);
  bot.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bot;
  ctx.fillRect(0, h - edge, w, edge);

  const left = ctx.createLinearGradient(0, 0, edge, 0);
  left.addColorStop(0, color);
  left.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = left;
  ctx.fillRect(0, 0, edge, h);

  const right = ctx.createLinearGradient(w, 0, w - edge, 0);
  right.addColorStop(0, color);
  right.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = right;
  ctx.fillRect(w - edge, 0, edge, h);
}
