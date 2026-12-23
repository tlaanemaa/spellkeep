import fs from 'node:fs';
import path from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

/**
 * SPELLKEEP Sprite Sheet Processor & PixiJS v8 Texture Atlas Packer
 *
 * Slices 3x2 chroma-key (#FF00FF) sprite sheets, performs border flood-fill +
 * interior pure-magenta cutout + anti-fringe edge decontamination, auto-crops
 * & scales sprites to crisp bottom-anchored frames, and packs a single PixiJS
 * atlas (`public/sprites/atlas.png` + `public/sprites/atlas.json`) plus a visual
 * verification contact sheet.
 */

const BRAIN_DIR = '/home/pibot/.gemini/antigravity-cli/brain/c3360052-10b6-4e22-9d65-813bdde658c7';
const OUT_SPRITES_DIR = '/home/pibot/projects/spellkeep/public/sprites';
const PREVIEW_OUT = path.join(BRAIN_DIR, 'scratch', 'atlas-preview.png');

// Will be populated from CLI args or manifest file
const MANIFEST_PATH = path.join(BRAIN_DIR, 'scratch', 'sprite-sources.json');

function isMagentaBg(r, g, b, strict = false) {
  const minRB = Math.min(r, b);
  const spread = minRB - g;
  if (strict) {
    // Interior holes (between legs, under wings, arches): strictly vivid neon magenta
    return r > 175 && b > 175 && g < 95 && spread > 95 && Math.abs(r - b) < 75;
  }
  // Border flood-fill: tolerates JPEG compression around #FF00FF
  return r > 125 && b > 125 && spread > 45 && Math.abs(r - b) < 95;
}

function isMagentaFringe(r, g, b) {
  const minRB = Math.min(r, b);
  const spread = minRB - g;
  return spread > 28 && r > 90 && b > 90 && Math.abs(r - b) < 100;
}

function extractAndCleanCell(sheetData, sheetW, sheetH, col, row, cols, rows, skipInteriorHoleKey = false) {
  const x0 = Math.floor((col * sheetW) / cols);
  const x1 = Math.floor(((col + 1) * sheetW) / cols);
  const y0 = Math.floor((row * sheetH) / rows);
  const y1 = Math.floor(((row + 1) * sheetH) / rows);
  const w = x1 - x0;
  const h = y1 - y0;

  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((y0 + y) * sheetW + (x0 + x)) * 4;
      const di = (y * w + x) * 4;
      rgba[di] = sheetData[si];
      rgba[di + 1] = sheetData[si + 1];
      rgba[di + 2] = sheetData[si + 2];
      rgba[di + 3] = 255;
    }
  }

  // 1. Border BFS flood-fill to remove outer magenta background
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0;
  let qTail = 0;

  const tryPush = (x, y) => {
    const idx = y * w + x;
    if (visited[idx]) return;
    const di = idx * 4;
    if (isMagentaBg(rgba[di], rgba[di + 1], rgba[di + 2], false)) {
      visited[idx] = 1;
      rgba[di + 3] = 0;
      queue[qTail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    tryPush(x, 0);
    tryPush(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    tryPush(0, y);
    tryPush(w - 1, y);
  }

  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) tryPush(x - 1, y);
    if (x < w - 1) tryPush(x + 1, y);
    if (y > 0) tryPush(x, y - 1);
    if (y < h - 1) tryPush(x, y + 1);
  }

  // 2. Interior enclosed pure-magenta holes (between legs, under wings, arches)
  if (!skipInteriorHoleKey) {
    for (let idx = 0; idx < w * h; idx++) {
      const di = idx * 4;
      if (rgba[di + 3] === 0) continue;
      if (isMagentaBg(rgba[di], rgba[di + 1], rgba[di + 2], true)) {
        rgba[di + 3] = 0;
      }
    }
  }

  // 3. Two-pass fringe cleanup & color decontamination around transparent pixels
  for (let pass = 0; pass < 2; pass++) {
    const toZero = [];
    const toDespill = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const di = idx * 4;
        if (rgba[di + 3] === 0) continue;

        let touchesAlpha = false;
        for (let dy = -1; dy <= 1 && !touchesAlpha; dy++) {
          for (let dx = -1; dx <= 1 && !touchesAlpha; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
              if (rgba[(ny * w + nx) * 4 + 3] === 0) touchesAlpha = true;
            }
          }
        }
        if (!touchesAlpha) continue;

        const r = rgba[di];
        const g = rgba[di + 1];
        const b = rgba[di + 2];
        if (isMagentaBg(r, g, b, false) || (r > 155 && b > 155 && g < 115 && Math.min(r, b) - g > 40)) {
          toZero.push(di);
        } else if (isMagentaFringe(r, g, b)) {
          toDespill.push(di);
        }
      }
    }
    for (const di of toZero) {
      rgba[di + 3] = 0;
    }
    for (const di of toDespill) {
      // Despill magenta fringe cleanly into dark charcoal outline tone
      const g = rgba[di + 1];
      const maxAllowed = Math.min(255, g + 18);
      rgba[di] = Math.min(rgba[di], maxAllowed);
      rgba[di + 2] = Math.min(rgba[di + 2], maxAllowed);
    }
  }

  // 4. Remove isolated 1-2px floating noise specks far from main sprite
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (rgba[idx * 4 + 3] === 0) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h && rgba[(ny * w + nx) * 4 + 3] > 0) {
            neighbors++;
          }
        }
      }
      if (neighbors <= 2) {
        rgba[idx * 4 + 3] = 0;
        continue;
      }
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX < minX || maxY < minY) {
    throw new Error(`Empty sprite cell at col=${col}, row=${row}`);
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const cropped = new Uint8Array(cropW * cropH * 4);
  for (let y = 0; y < cropH; y++) {
    for (let x = 0; x < cropW; x++) {
      const si = ((minY + y) * w + (minX + x)) * 4;
      const di = (y * cropW + x) * 4;
      cropped[di] = rgba[si];
      cropped[di + 1] = rgba[si + 1];
      cropped[di + 2] = rgba[si + 2];
      cropped[di + 3] = rgba[si + 3];
    }
  }
  return { data: cropped, width: cropW, height: cropH };
}

function resizePremultiplied(src, targetSize, pad = 6) {
  const usable = targetSize - pad * 2;
  const scale = Math.min(usable / src.width, usable / src.height);
  const dstW = Math.max(1, Math.round(src.width * scale));
  const dstH = Math.max(1, Math.round(src.height * scale));
  const out = new Uint8Array(targetSize * targetSize * 4);

  const offsetX = Math.floor((targetSize - dstW) / 2);
  // Bottom-aligned inside padding so every tower, tree & unit sits cleanly on ground!
  const offsetY = targetSize - pad - dstH;

  for (let y = 0; y < dstH; y++) {
    const sy0 = (y / dstH) * src.height;
    const sy1 = ((y + 1) / dstH) * src.height;
    const iy0 = Math.floor(sy0);
    const iy1 = Math.min(src.height - 1, Math.floor(sy1));

    for (let x = 0; x < dstW; x++) {
      const sx0 = (x / dstW) * src.width;
      const sx1 = ((x + 1) / dstW) * src.width;
      const ix0 = Math.floor(sx0);
      const ix1 = Math.min(src.width - 1, Math.floor(sx1));

      let rSum = 0, gSum = 0, bSum = 0, aSum = 0, wSum = 0;
      for (let sy = iy0; sy <= iy1; sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0);
        if (wy <= 0) continue;
        for (let sx = ix0; sx <= ix1; sx++) {
          const wx = Math.min(sx + 1, sx1) - Math.max(sx, sx0);
          if (wx <= 0) continue;
          const weight = wx * wy;
          const si = (sy * src.width + sx) * 4;
          const a = src.data[si + 3] / 255;
          rSum += src.data[si] * a * weight;
          gSum += src.data[si + 1] * a * weight;
          bSum += src.data[si + 2] * a * weight;
          aSum += a * weight;
          wSum += weight;
        }
      }

      if (wSum > 0 && aSum > 0.02 * wSum) {
        const outAlpha = aSum / wSum;
        const di = ((offsetY + y) * targetSize + (offsetX + x)) * 4;
        // Crisp alpha threshold on very faint edges to preserve pixel-art punch
        out[di] = Math.min(255, Math.round(rSum / aSum));
        out[di + 1] = Math.min(255, Math.round(gSum / aSum));
        out[di + 2] = Math.min(255, Math.round(bSum / aSum));
        out[di + 3] = outAlpha < 0.2 ? 0 : Math.min(255, Math.round(Math.min(1, outAlpha * 1.15) * 255));
      }
    }
  }

  return { data: out, width: targetSize, height: targetSize };
}

function main() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`Missing manifest: ${MANIFEST_PATH}`);
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const sprites = [];

  for (const sheet of manifest.sheets) {
    console.log(`Processing ${sheet.file}...`);
    const raw = fs.readFileSync(sheet.file);
    const decoded = jpeg.decode(raw, { useTArray: true });
    for (const item of sheet.items) {
      const cleaned = extractAndCleanCell(
        decoded.data,
        decoded.width,
        decoded.height,
        item.col,
        item.row,
        sheet.cols,
        sheet.rows,
        Boolean(item.skipInteriorHoleKey),
      );
      const size = item.size || 160;
      const resized = resizePremultiplied(cleaned, size, item.pad ?? 6);
      sprites.push({
        name: item.name,
        size,
        data: resized.data,
        anchorX: item.anchorX ?? 0.5,
        anchorY: item.anchorY ?? 0.92,
      });
    }
  }

  // Pack cleanly into a fixed-cell grid atlas (6 cols x N rows of 160x160 cells)
  const cell = 160;
  const atlasCols = 6;
  const atlasRows = Math.ceil(sprites.length / atlasCols);
  const atlasW = atlasCols * cell;
  const atlasH = atlasRows * cell;

  const atlasPng = new PNG({ width: atlasW, height: atlasH });
  const previewPng = new PNG({ width: atlasW, height: atlasH });

  // Fill preview checkerboard (dark meadow green + slate so any magenta fringe jumps out immediately!)
  for (let y = 0; y < atlasH; y++) {
    for (let x = 0; x < atlasW; x++) {
      const di = (y * atlasW + x) * 4;
      const checker = ((x >> 4) + (y >> 4)) & 1;
      previewPng.data[di] = checker ? 46 : 62;
      previewPng.data[di + 1] = checker ? 86 : 108;
      previewPng.data[di + 2] = checker ? 52 : 66;
      previewPng.data[di + 3] = 255;
    }
  }

  const frames = {};
  sprites.forEach((sp, i) => {
    const col = i % atlasCols;
    const row = Math.floor(i / atlasCols);
    const ox = col * cell + Math.floor((cell - sp.size) / 2);
    const oy = row * cell + Math.floor((cell - sp.size) / 2);

    for (let y = 0; y < sp.size; y++) {
      for (let x = 0; x < sp.size; x++) {
        const si = (y * sp.size + x) * 4;
        const a = sp.data[si + 3];
        if (a === 0) continue;
        const di = ((oy + y) * atlasW + (ox + x)) * 4;
        atlasPng.data[di] = sp.data[si];
        atlasPng.data[di + 1] = sp.data[si + 1];
        atlasPng.data[di + 2] = sp.data[si + 2];
        atlasPng.data[di + 3] = a;

        // Composite onto preview checkerboard
        const af = a / 255;
        previewPng.data[di] = Math.round(sp.data[si] * af + previewPng.data[di] * (1 - af));
        previewPng.data[di + 1] = Math.round(sp.data[si + 1] * af + previewPng.data[di + 1] * (1 - af));
        previewPng.data[di + 2] = Math.round(sp.data[si + 2] * af + previewPng.data[di + 2] * (1 - af));
      }
    }

    frames[sp.name] = {
      frame: { x: ox, y: oy, w: sp.size, h: sp.size },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: sp.size, h: sp.size },
      sourceSize: { w: sp.size, h: sp.size },
      anchor: { x: sp.anchorX, y: sp.anchorY },
    };
  });

  fs.mkdirSync(OUT_SPRITES_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_SPRITES_DIR, 'atlas.png'), PNG.sync.write(atlasPng));
  fs.writeFileSync(
    path.join(OUT_SPRITES_DIR, 'atlas.json'),
    JSON.stringify(
      {
        frames,
        meta: {
          app: 'Spellkeep Sprite Packer',
          image: 'atlas.png',
          format: 'RGBA8888',
          size: { w: atlasW, h: atlasH },
          scale: '1',
        },
      },
      null,
      2,
    ),
  );
  fs.writeFileSync(PREVIEW_OUT, PNG.sync.write(previewPng));

  const atlasSizeKb = Math.round(fs.statSync(path.join(OUT_SPRITES_DIR, 'atlas.png')).size / 1024);
  console.log(`Packed ${sprites.length} sprites into ${atlasW}x${atlasH} atlas (${atlasSizeKb} KB)!`);
  console.log(`Preview saved to ${PREVIEW_OUT}`);
}

main();
