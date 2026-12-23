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
  roadMortarRgb: string;
  roadVergeRgb: string;
  roadRut: string;
  cobbleColors: readonly string[];
  cobbleHighlight: string;
  cobbleShadow: string;
  outerShadeRgb: string;
  edgeVignette: string;
  boundaryLight: string;
  boundaryShadow: string;
  cornerTick: string;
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
    roadMortarRgb: '143, 125, 96',
    roadVergeRgb: '107, 126, 65',
    roadRut: 'rgba(92, 74, 48, 0.26)',
    cobbleColors: ['#cab897', '#bfb08f', '#d5c4a3', '#b6a584', '#c7b89c'],
    cobbleHighlight: 'rgba(255, 248, 226, 0.42)',
    cobbleShadow: 'rgba(66, 52, 34, 0.48)',
    outerShadeRgb: '20, 44, 18',
    edgeVignette: 'rgba(14, 30, 14, 0.26)',
    boundaryLight: 'rgba(224, 238, 178, 0.24)',
    boundaryShadow: 'rgba(24, 46, 20, 0.24)',
    cornerTick: 'rgba(238, 228, 176, 0.44)',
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
    roadMortarRgb: '61, 52, 59',
    roadVergeRgb: '78, 65, 71',
    roadRut: 'rgba(24, 16, 22, 0.32)',
    cobbleColors: ['#6e6369', '#61575e', '#7b7076', '#584e55', '#695f68'],
    cobbleHighlight: 'rgba(206, 186, 188, 0.26)',
    cobbleShadow: 'rgba(18, 12, 20, 0.58)',
    outerShadeRgb: '16, 10, 22',
    edgeVignette: 'rgba(12, 8, 16, 0.34)',
    boundaryLight: 'rgba(218, 152, 114, 0.22)',
    boundaryShadow: 'rgba(16, 10, 18, 0.32)',
    cornerTick: 'rgba(234, 164, 116, 0.4)',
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
    roadMortarRgb: '75, 90, 109',
    roadVergeRgb: '137, 161, 182',
    roadRut: 'rgba(40, 52, 68, 0.28)',
    cobbleColors: ['#77899c', '#6b7c90', '#8798ab', '#627386', '#7d8fa3'],
    cobbleHighlight: 'rgba(226, 242, 255, 0.36)',
    cobbleShadow: 'rgba(28, 38, 52, 0.52)',
    outerShadeRgb: '24, 46, 70',
    edgeVignette: 'rgba(18, 36, 56, 0.24)',
    boundaryLight: 'rgba(234, 248, 255, 0.32)',
    boundaryShadow: 'rgba(42, 68, 96, 0.24)',
    cornerTick: 'rgba(230, 246, 255, 0.52)',
  },
};

export function bakeTerrainCanvas(
  map: MapData,
  biome: BiomeConfig,
  cssWidth: number,
  cssHeight: number,
  boardX: number,
  boardY: number,
  tileSize: number,
  dpr: number,
): HTMLCanvasElement {
  const safeW = Math.max(1, cssWidth);
  const safeH = Math.max(1, cssHeight);
  const boardW = tileSize * GRID_COLS;
  const boardH = tileSize * GRID_ROWS;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(safeW * dpr));
  canvas.height = Math.max(1, Math.round(safeH * dpr));

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.save();
  ctx.scale(dpr, dpr);

  const theme = GROUND_THEMES[biome.id];
  const seedNum = seedToNumber(map.seed);

  // 1. Full-canvas edge-to-edge organic painterly meadow / moor / snow ground
  paintOrganicGround(
    ctx,
    safeW,
    safeH,
    boardX,
    boardY,
    tileSize,
    biome.id,
    theme,
    seedNum,
  );

  // 2. Gentle woodland-shade falloff in surrounding landscape bleed so 9x12 stays bright focal point
  paintOuterLandscapeShade(ctx, safeW, safeH, boardX, boardY, boardW, boardH, tileSize, theme);

  // 3. Board-anchored world features at exact (boardX + wx * tileSize, boardY + wy * tileSize)
  ctx.save();
  ctx.translate(boardX, boardY);

  // 3a. Graceful upper portal threshold & scenic lower royal castle cobblestone approach
  const bottomMargin = Math.max(0, safeH - (boardY + boardH));
  paintRoadApproaches(
    ctx,
    map,
    tileSize,
    boardY,
    bottomMargin,
    biome.id,
    theme,
    seedNum,
  );

  // 3b. Sculpted medieval cobblestone road along map.polyline
  paintCobblestoneRoad(ctx, map, tileSize, biome.id, theme, seedNum);

  // 3c. Special Power Nodes etched richly into terrain
  for (const node of map.specialNodes) {
    paintSpecialNodeBase(ctx, node, tileSize);
  }

  // 3d. Ground-level terrain props (ponds, boulders, flowers, tufts, snowdrifts, ember vents, crystals)
  // Note: trees & ruin arches are rendered as live Y-sorted Pixi sprites in Layer 2!
  for (const prop of map.props) {
    if (
      prop.kind === 'tree' ||
      prop.kind === 'pine' ||
      prop.kind === 'dead_tree' ||
      prop.kind === 'ruins'
    ) {
      paintPropRootBed(ctx, prop, tileSize, biome.id);
      continue;
    }
    paintBakedProp(ctx, prop, tileSize, biome, seedNum);
  }

  // 3e. Subtle, refined medieval boundary framing the 9x12 playable battlefield (no heavy black box!)
  paintPlayableBoundary(ctx, map, boardW, boardH, tileSize, theme);

  ctx.restore();

  // 4. Delicate outer screen-edge painterly vignette for storybook cohesion
  paintOuterEdgeVignette(ctx, safeW, safeH, tileSize, theme.edgeVignette);

  ctx.restore();
  return canvas;
}

function paintOrganicGround(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  boardX: number,
  boardY: number,
  ts: number,
  biomeId: BiomeId,
  theme: GroundTheme,
  seedNum: number,
): void {
  // Base vertical gradient across entire full-bleed canvas
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, theme.baseA);
  bg.addColorStop(0.55, theme.baseB);
  bg.addColorStop(1, theme.baseA);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // World-tile-anchored cell range covering the entire full-bleed canvas
  const minCol = Math.floor(-boardX / ts) - 1;
  const maxCol = Math.ceil((w - boardX) / ts) + 1;
  const minRow = Math.floor(-boardY / ts) - 1;
  const maxRow = Math.ceil((h - boardY) / ts) + 1;

  const sunMid = theme.sunPatch.replace(/[\d.]+\)$/, '0.09)');
  const shadeMid = theme.shadePatch.replace(/[\d.]+\)$/, '0.08)');

  // 1. Multi-layered soft painterly noise patches (dappled sunlight & cool shade)
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      if (hash2d(c, r, seedNum + 1) > 0.66) continue;
      const wx = c + hash2d(c, r, seedNum + 2);
      const wy = r + hash2d(c, r, seedNum + 3);
      const px = boardX + wx * ts;
      const py = boardY + wy * ts;
      const n = fbm(wx / 2.2, wy / 2.2, seedNum);
      const rx = ts * (0.9 + hash2d(c, r, seedNum + 4) * 1.85);
      const ry = rx * (0.55 + hash2d(c, r, seedNum + 5) * 0.45);
      const rot = hash2d(c, r, seedNum + 6) * Math.PI;
      const isSun = n > 0.5;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, isSun ? theme.sunPatch : theme.shadePatch);
      g.addColorStop(0.65, isSun ? sunMid : shadeMid);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 2. Biome-specific surface details across the full landscape (magma fissures / frost drifts)
  if (biomeId === 'ashen') {
    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        if (hash2d(c, r, seedNum + 31) > 0.14) continue;
        const fx = boardX + (c + hash2d(c, r, seedNum + 32)) * ts;
        const fy = boardY + (r + hash2d(c, r, seedNum + 33)) * ts;
        const len = ts * (0.55 + hash2d(c, r, seedNum + 34) * 0.85);
        const ang = hash2d(c, r, seedNum + 35) * Math.PI * 2;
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

        if (hash2d(c, r, seedNum + 36) > 0.45) {
          ctx.strokeStyle = 'rgba(255, 118, 42, 0.38)';
          ctx.lineWidth = Math.max(0.8, ts * 0.025);
          ctx.stroke();
        }
      }
    }
  } else if (biomeId === 'frostpeak') {
    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        if (hash2d(c, r, seedNum + 41) > 0.24) continue;
        const sx = boardX + (c + hash2d(c, r, seedNum + 42)) * ts;
        const sy = boardY + (r + hash2d(c, r, seedNum + 43)) * ts;
        const rw = ts * (0.7 + hash2d(c, r, seedNum + 44) * 1.1);
        const rh = ts * (0.14 + hash2d(c, r, seedNum + 45) * 0.14);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(-0.18 + hash2d(c, r, seedNum + 46) * 0.16);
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
  }

  // 3. Fine painterly texture grain & pebbles across entire canvas
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      for (let k = 0; k < 2; k++) {
        const sOff = seedNum + 110 + k * 13;
        const sx = boardX + (c + hash2d(c, r, sOff)) * ts;
        const sy = boardY + (r + hash2d(c, r, sOff + 1)) * ts;
        const rad = Math.max(0.9, ts * (0.022 + hash2d(c, r, sOff + 2) * 0.03));
        ctx.fillStyle = (c + r + k) % 2 === 0 ? theme.speckLight : theme.speckDark;
        ctx.beginPath();
        ctx.ellipse(sx, sy, rad * 1.3, rad * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 4. Scattered pixel-styled grass tufts / heather / frost sprigs + wildflowers + outer landscape details
  const flowerColors = ['#fff2a6', '#ff9ec4', '#9ed8ff', '#ffffff'];
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      const isOuter = c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS;
      const cellTufts = hash2d(c, r, seedNum + 200) > 0.72 ? 2 : 1;

      for (let k = 0; k < cellTufts; k++) {
        const sOff = seedNum + 210 + k * 23;
        const gx = boardX + (c + hash2d(c, r, sOff)) * ts;
        const gy = boardY + (r + hash2d(c, r, sOff + 1)) * ts;
        const s = ts * (0.08 + hash2d(c, r, sOff + 2) * 0.065);
        const blades = 3 + (Math.abs(c * 3 + r + k) % 2);

        ctx.lineCap = 'round';
        for (let b = 0; b < blades; b++) {
          const spread = (b - (blades - 1) / 2) * 0.42;
          const bh = s * (0.85 + hash2d(c, r, sOff + 3 + b) * 0.5);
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

        // Tiny wildflower / clover clusters in Emerald (slightly richer in outer wild meadow)
        const flowerThreshold = isOuter ? 0.64 : 0.74;
        if (biomeId === 'emerald' && hash2d(c, r, sOff + 9) > flowerThreshold) {
          const col = flowerColors[Math.abs(c * 7 + r * 5 + k) % flowerColors.length];
          for (let f = 0; f < 3; f++) {
            const fx = gx + (hash2d(c, r, sOff + 12 + f) - 0.5) * ts * 0.24;
            const fy = gy + (hash2d(c, r, sOff + 16 + f) - 0.5) * ts * 0.18;
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(fx, fy, Math.max(1.2, ts * 0.036), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Subtle small pebbles & clover tufts in the outer countryside bleed
      if (isOuter && hash2d(c, r, seedNum + 310) > 0.74) {
        const px = boardX + (c + 0.2 + hash2d(c, r, seedNum + 311) * 0.6) * ts;
        const py = boardY + (r + 0.2 + hash2d(c, r, seedNum + 312) * 0.6) * ts;
        if (biomeId === 'frostpeak') {
          ctx.fillStyle = 'rgba(236, 248, 255, 0.55)';
          ctx.beginPath();
          ctx.ellipse(px, py, ts * 0.16, ts * 0.075, -0.14, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = biomeId === 'ashen' ? '#362e3a' : '#6f777d';
          ctx.beginPath();
          ctx.ellipse(px, py, ts * 0.085, ts * 0.055, 0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = biomeId === 'ashen' ? 'rgba(140, 118, 128, 0.28)' : 'rgba(235, 242, 226, 0.26)';
          ctx.beginPath();
          ctx.ellipse(px - ts * 0.02, py - ts * 0.015, ts * 0.04, ts * 0.024, 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
}

function paintOuterLandscapeShade(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  boardX: number,
  boardY: number,
  boardW: number,
  boardH: number,
  ts: number,
  theme: GroundTheme,
): void {
  const cx = boardX + boardW * 0.5;
  const cy = boardY + boardH * 0.5;
  // Keep narrow portrait left/right board edges bright while giving wider flanks lush woodland shade
  const rx = boardX >= ts * 0.8 ? boardW * 0.82 : Math.max(boardW * 0.88, w * 0.62);
  const ry = boardH * 0.78;
  const maxR = Math.max(rx, ry);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(rx / maxR, ry / maxR);
  const g = ctx.createRadialGradient(0, 0, maxR * 0.58, 0, 0, maxR * 1.48);
  g.addColorStop(0, `rgba(${theme.outerShadeRgb}, 0)`);
  g.addColorStop(0.28, `rgba(${theme.outerShadeRgb}, 0.15)`);
  g.addColorStop(0.62, `rgba(${theme.outerShadeRgb}, 0.31)`);
  g.addColorStop(1, `rgba(${theme.outerShadeRgb}, 0.44)`);
  ctx.fillStyle = g;
  ctx.fillRect(
    (-cx - 2) * (maxR / rx),
    (-cy - 2) * (maxR / ry),
    (w + 4) * (maxR / rx),
    (h + 4) * (maxR / ry),
  );
  ctx.restore();
}

function paintRoadApproaches(
  ctx: CanvasRenderingContext2D,
  map: MapData,
  ts: number,
  topMargin: number,
  bottomMargin: number,
  biomeId: BiomeId,
  theme: GroundTheme,
  seedNum: number,
): void {
  // 1. Dark Portal threshold & subtle upward trail blend
  {
    const px = (map.portalTile.col + 0.5) * ts;
    const py = (map.portalTile.row + 0.5) * ts;

    // Ground shadow bed anchoring the Dark Portal arch
    const pg = ctx.createRadialGradient(px, py + ts * 0.22, ts * 0.12, px, py + ts * 0.22, ts * 0.76);
    pg.addColorStop(
      0,
      biomeId === 'ashen'
        ? 'rgba(28, 12, 34, 0.54)'
        : biomeId === 'frostpeak'
          ? 'rgba(38, 48, 76, 0.42)'
          : 'rgba(26, 20, 40, 0.44)',
    );
    pg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(px, py + ts * 0.22, ts * 0.76, ts * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gentle upward cobblestone fade-out when viewport has top meadow margin
    if (topMargin > ts * 0.22) {
      const extTiles = Math.min(0.65, (topMargin / ts) * 0.55);
      const startY = py;
      const endY = -extTiles * ts;

      ctx.save();
      const vergeGrad = ctx.createLinearGradient(px, startY, px, endY);
      vergeGrad.addColorStop(0, `rgba(${theme.roadVergeRgb}, 0.85)`);
      vergeGrad.addColorStop(0.55, `rgba(${theme.roadVergeRgb}, 0.35)`);
      vergeGrad.addColorStop(1, `rgba(${theme.roadVergeRgb}, 0)`);
      ctx.strokeStyle = vergeGrad;
      ctx.lineWidth = ts * 0.76;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px, startY);
      ctx.lineTo(px, endY);
      ctx.stroke();

      const mortarGrad = ctx.createLinearGradient(px, startY, px, endY);
      mortarGrad.addColorStop(0, `rgba(${theme.roadMortarRgb}, 0.82)`);
      mortarGrad.addColorStop(0.5, `rgba(${theme.roadMortarRgb}, 0.28)`);
      mortarGrad.addColorStop(1, `rgba(${theme.roadMortarRgb}, 0)`);
      ctx.strokeStyle = mortarGrad;
      ctx.lineWidth = ts * 0.62;
      ctx.beginPath();
      ctx.moveTo(px, startY);
      ctx.lineTo(px, endY);
      ctx.stroke();

      // Weathered fading flagstones ascending behind the portal
      const steps = Math.max(2, Math.round(extTiles / 0.22));
      for (let s = 1; s <= steps; s++) {
        const frac = s / (steps + 0.6);
        const sy = startY - frac * (startY - endY);
        const fade = Math.max(0.12, 1 - frac * 0.85);
        const rowOffsets = s % 2 === 0 ? [-0.18, 0.0, 0.18] : [-0.14, 0.14];
        for (let j = 0; j < rowOffsets.length; j++) {
          const cx = px + (rowOffsets[j] + (hash2d(s, j + 40, seedNum) - 0.5) * 0.06) * ts;
          const cy = sy + (hash2d(s, j + 50, seedNum) - 0.5) * 0.06 * ts;
          const sw = ts * (0.14 + hash2d(s, j + 60, seedNum) * 0.05);
          const sh = ts * (0.1 + hash2d(s, j + 70, seedNum) * 0.04);
          const col = theme.cobbleColors[(s * 3 + j) % theme.cobbleColors.length];
          ctx.save();
          ctx.globalAlpha = fade;
          ctx.translate(cx, cy);
          ctx.rotate((hash2d(s, j + 80, seedNum) - 0.5) * 0.28);
          ctx.fillStyle = theme.cobbleShadow;
          drawRoundedStone(ctx, 0.8, 1.0, sw, sh, Math.min(sw, sh) * 0.36);
          ctx.fill();
          ctx.fillStyle = col;
          drawRoundedStone(ctx, 0, 0, sw, sh, Math.min(sw, sh) * 0.36);
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }

  // 2. Scenic royal cobblestone courtyard & approach extending gently beneath Spellkeep Castle Gatehouse
  {
    const gx = (map.gateTile.col + 0.5) * ts;
    const baseY = (map.gateTile.row + 0.5) * ts;

    // Ground anchor apron right around the gatehouse foundation
    const gateBed = ctx.createRadialGradient(
      gx,
      (map.gateTile.row + 0.88) * ts,
      ts * 0.18,
      gx,
      (map.gateTile.row + 0.88) * ts,
      ts * 0.92,
    );
    gateBed.addColorStop(0, theme.roadShadow);
    gateBed.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gateBed;
    ctx.beginPath();
    ctx.ellipse(gx, (map.gateTile.row + 0.88) * ts, ts * 0.92, ts * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    if (bottomMargin > ts * 0.32) {
      const approachTiles = Math.min(1.2, (bottomMargin / ts) * 0.48);
      const startY = baseY;
      const endY = (GRID_ROWS + approachTiles) * ts;

      ctx.save();
      // Softly widening & fading grassy/mossy road verge
      const vergeGrad = ctx.createLinearGradient(gx, startY, gx, endY);
      vergeGrad.addColorStop(0, `rgba(${theme.roadVergeRgb}, 0.95)`);
      vergeGrad.addColorStop(0.58, `rgba(${theme.roadVergeRgb}, 0.48)`);
      vergeGrad.addColorStop(1, `rgba(${theme.roadVergeRgb}, 0)`);
      ctx.fillStyle = vergeGrad;
      ctx.beginPath();
      ctx.moveTo(gx - ts * 0.42, startY);
      ctx.lineTo(gx + ts * 0.42, startY);
      ctx.quadraticCurveTo(gx + ts * 0.54, (startY + endY) * 0.5, gx + ts * 0.34, endY);
      ctx.lineTo(gx - ts * 0.34, endY);
      ctx.quadraticCurveTo(gx - ts * 0.54, (startY + endY) * 0.5, gx - ts * 0.42, startY);
      ctx.closePath();
      ctx.fill();

      // Warm mortar foundation fading smoothly into meadow
      const mortarGrad = ctx.createLinearGradient(gx, startY, gx, endY);
      mortarGrad.addColorStop(0, `rgba(${theme.roadMortarRgb}, 0.92)`);
      mortarGrad.addColorStop(0.55, `rgba(${theme.roadMortarRgb}, 0.42)`);
      mortarGrad.addColorStop(1, `rgba(${theme.roadMortarRgb}, 0)`);
      ctx.fillStyle = mortarGrad;
      ctx.beginPath();
      ctx.moveTo(gx - ts * 0.35, startY);
      ctx.lineTo(gx + ts * 0.35, startY);
      ctx.quadraticCurveTo(gx + ts * 0.44, (startY + endY) * 0.5, gx + ts * 0.25, endY);
      ctx.lineTo(gx - ts * 0.25, endY);
      ctx.quadraticCurveTo(gx - ts * 0.44, (startY + endY) * 0.5, gx - ts * 0.35, startY);
      ctx.closePath();
      ctx.fill();

      // Staggered royal courtyard flagstones tapering organically into wild grass
      const totalSpan = endY - (GRID_ROWS - 0.15) * ts;
      const rows = Math.max(2, Math.round(totalSpan / (ts * 0.21)));
      for (let r = 0; r < rows; r++) {
        const frac = (r + 0.5) / (rows + 0.35);
        const sy = (GRID_ROWS - 0.15) * ts + frac * totalSpan;
        const fade = Math.max(0.14, 1 - frac * 0.82);
        const spread = 1 + Math.sin(frac * Math.PI) * 0.18 - frac * 0.26;
        const offsets = r % 2 === 0 ? [-0.24, -0.08, 0.08, 0.24] : [-0.18, 0.0, 0.18];

        for (let j = 0; j < offsets.length; j++) {
          // Drop occasional outer stones near the far tip so the path dissolves naturally
          if (frac > 0.65 && (j === 0 || j === offsets.length - 1) && hash2d(r, j + 91, seedNum) > 0.55) {
            continue;
          }
          const cx = gx + (offsets[j] * spread + (hash2d(r, j + 11, seedNum) - 0.5) * 0.05) * ts;
          const cy = sy + (hash2d(r, j + 21, seedNum) - 0.5) * 0.045 * ts;
          const sw = ts * (0.15 + hash2d(r, j + 31, seedNum) * 0.055);
          const sh = ts * (0.11 + hash2d(r, j + 41, seedNum) * 0.04);
          const col = theme.cobbleColors[(r * 5 + j + 2) % theme.cobbleColors.length];

          ctx.save();
          ctx.globalAlpha = fade;
          ctx.translate(cx, cy);
          ctx.rotate((hash2d(r, j + 51, seedNum) - 0.5) * 0.2);

          ctx.fillStyle = theme.cobbleShadow;
          drawRoundedStone(ctx, 0.9, 1.1, sw, sh, Math.min(sw, sh) * 0.36);
          ctx.fill();

          ctx.fillStyle = col;
          drawRoundedStone(ctx, 0, 0, sw, sh, Math.min(sw, sh) * 0.36);
          ctx.fill();

          ctx.fillStyle = theme.cobbleHighlight;
          drawRoundedStone(ctx, -sw * 0.12, -sh * 0.16, sw * 0.62, sh * 0.42, Math.min(sw, sh) * 0.24);
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();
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
      const rx = s * 0.48;
      const ry = s * 0.36;

      ctx.fillStyle = biome.id === 'ashen' ? '#3a2420' : biome.id === 'frostpeak' ? '#7b94a8' : '#586942';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 1.12, ry * 1.14, 0.12, 0, Math.PI * 2);
      ctx.fill();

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
        ctx.fillStyle = '#ff9ec4';
        ctx.beginPath();
        ctx.arc(cx + rx * 0.2, cy + ry * 0.08, s * 0.042, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'boulder': {
      ctx.fillStyle = 'rgba(10, 14, 16, 0.38)';
      ctx.beginPath();
      ctx.ellipse(cx + s * 0.05, cy + s * 0.16, s * 0.36, s * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();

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

      ctx.fillStyle = biome.id === 'frostpeak' ? '#e6f5ff' : biome.id === 'emerald' ? '#5e9644' : rockLit;
      ctx.beginPath();
      ctx.ellipse(cx - s * 0.04, cy - s * 0.15, s * 0.16, s * 0.075, -0.2, 0, Math.PI * 2);
      ctx.fill();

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

function paintPlayableBoundary(
  ctx: CanvasRenderingContext2D,
  map: MapData,
  boardW: number,
  boardH: number,
  ts: number,
  theme: GroundTheme,
): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const pad = 1;
  const portalGapL = Math.max(pad, (map.portalTile.col - 0.15) * ts);
  const portalGapR = Math.min(boardW - pad, (map.portalTile.col + 1.15) * ts);
  const gateGapL = Math.max(pad, (map.gateTile.col - 0.22) * ts);
  const gateGapR = Math.min(boardW - pad, (map.gateTile.col + 1.22) * ts);

  const tracePerimeter = (inset: number) => {
    const x0 = inset;
    const y0 = inset;
    const x1 = boardW - inset;
    const y1 = boardH - inset;

    ctx.beginPath();
    // Top edge (split gently around Dark Portal)
    if (portalGapL > x0 + 4) {
      ctx.moveTo(x0, y0);
      ctx.lineTo(portalGapL, y0);
    }
    if (portalGapR < x1 - 4) {
      ctx.moveTo(portalGapR, y0);
      ctx.lineTo(x1, y0);
    }
    // Right edge
    ctx.moveTo(x1, y0);
    ctx.lineTo(x1, y1);
    // Bottom edge (split gently around Spellkeep Castle Gatehouse)
    if (gateGapR < x1 - 4) {
      ctx.moveTo(x1, y1);
      ctx.lineTo(gateGapR, y1);
    }
    if (gateGapL > x0 + 4) {
      ctx.moveTo(gateGapL, y1);
      ctx.lineTo(x0, y1);
    }
    // Left edge
    ctx.moveTo(x0, y1);
    ctx.lineTo(x0, y0);
  };

  // Soft outer depth stroke
  ctx.strokeStyle = theme.boundaryShadow;
  ctx.lineWidth = 2.4;
  tracePerimeter(0);
  ctx.stroke();

  // Soft warm-mossy inner hairline
  ctx.strokeStyle = theme.boundaryLight;
  ctx.lineWidth = 1.25;
  tracePerimeter(pad);
  ctx.stroke();

  // Delicate carved medieval corner ticks
  const tick = Math.max(10, Math.min(20, ts * 0.36));
  const cOff = 1.5;
  ctx.strokeStyle = theme.cornerTick;
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(cOff, cOff + tick);
  ctx.lineTo(cOff, cOff);
  ctx.lineTo(cOff + tick, cOff);
  // Top-right
  ctx.moveTo(boardW - cOff - tick, cOff);
  ctx.lineTo(boardW - cOff, cOff);
  ctx.lineTo(boardW - cOff, cOff + tick);
  // Bottom-left
  ctx.moveTo(cOff, boardH - cOff - tick);
  ctx.lineTo(cOff, boardH - cOff);
  ctx.lineTo(cOff + tick, boardH - cOff);
  // Bottom-right
  ctx.moveTo(boardW - cOff - tick, boardH - cOff);
  ctx.lineTo(boardW - cOff, boardH - cOff);
  ctx.lineTo(boardW - cOff, boardH - cOff - tick);
  ctx.stroke();

  // Tiny corner rivet dots
  ctx.fillStyle = theme.cornerTick;
  const corners: Array<[number, number]> = [
    [cOff + 4, cOff + 4],
    [boardW - cOff - 4, cOff + 4],
    [cOff + 4, boardH - cOff - 4],
    [boardW - cOff - 4, boardH - cOff - 4],
  ];
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function paintOuterEdgeVignette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  ts: number,
  color: string,
): void {
  const edge = Math.max(12, Math.min(28, ts * 0.5));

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
