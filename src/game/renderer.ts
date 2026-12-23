import { ENEMIES } from './data/enemies.ts';
import { SPELLS } from './data/spells.ts';
import { TOWERS } from './data/towers.ts';
import type { GameEngine } from './engine.ts';
import {
  GRID_COLS,
  GRID_ROWS,
  type BiomeConfig,
  type EnemyInstance,
  type GridCoord,
  type HazardZone,
  type KnightUnit,
  type MapData,
  type MapProp,
  type PendingMeteor,
  type Projectile,
  type SpecialNode,
  type SpellId,
  type TowerBranch,
  type TowerInstance,
  type TowerType,
  type Vec2,
  type VisualEvent,
} from './types.ts';

export interface RenderOverlayState {
  placementMode: TowerType | null;
  previewTile: GridCoord | null;
  selectedTowerId: string | null;
  rallySelectTowerId: string | null;
  activeSpell: SpellId | null;
  spellPreviewPos: Vec2 | null;
  hoverTile: GridCoord | null;
}

type ParticleShape = 'circle' | 'shard' | 'spark' | 'star' | 'coin';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  shape: ParticleShape;
  rot: number;
  vrot: number;
}

interface ShockRing {
  x: number;
  y: number;
  startR: number;
  endR: number;
  color: string;
  fillColor: string | null;
  lineWidth: number;
  life: number;
  maxLife: number;
}

interface LightningBolt {
  points: Vec2[];
  color: string;
  life: number;
  maxLife: number;
  seed: number;
}

interface ScorchBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
}

const MAX_PARTICLES = 320;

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

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class GameRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  private cssWidth = 360;
  private cssHeight = 480;
  private dpr = 1;
  private tileSize = 40;
  private boardX = 0;
  private boardY = 0;
  private boardWidth = 360;
  private boardHeight = 480;

  private map: MapData | null = null;
  private biome: BiomeConfig | null = null;
  private terrainCanvas: HTMLCanvasElement | null = null;
  private terrainDirty = true;

  private particles: Particle[] = [];
  private rings: ShockRing[] = [];
  private bolts: LightningBolt[] = [];
  private beams: ScorchBeam[] = [];
  private ambientMotes: AmbientMote[] = [];

  private effectTime = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private gateFlashTimer = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not acquire 2D canvas rendering context');
    }
    this.ctx = context;
    this.initAmbientMotes();

    const w = canvas.clientWidth || canvas.width || 360;
    const h = canvas.clientHeight || canvas.height || 480;
    const initialDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.resize(w, h, initialDpr);
  }

  resize(cssWidth: number, cssHeight: number, dpr?: number): void {
    const safeW = Math.max(120, Math.floor(cssWidth));
    const safeH = Math.max(160, Math.floor(cssHeight));
    const resolvedDpr = clamp(
      dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1),
      1,
      3,
    );

    const newTileSize = Math.max(12, Math.floor(Math.min(safeW / GRID_COLS, safeH / GRID_ROWS)));
    const changed =
      safeW !== this.cssWidth ||
      safeH !== this.cssHeight ||
      resolvedDpr !== this.dpr ||
      newTileSize !== this.tileSize;

    this.cssWidth = safeW;
    this.cssHeight = safeH;
    this.dpr = resolvedDpr;
    this.tileSize = newTileSize;
    this.boardWidth = newTileSize * GRID_COLS;
    this.boardHeight = newTileSize * GRID_ROWS;
    this.boardX = Math.floor((safeW - this.boardWidth) / 2);
    // In tall portrait viewports (e.g. iPhone 13 mini), anchor the board near the top
    // so the Wave Preview / Boss bar sits cleanly in the thumb-zone strip below row 11
    // without ever obscuring the Dark Portal at row 0.
    const extraH = safeH - this.boardHeight;
    this.boardY = extraH >= 80 && safeH > safeW ? 8 : Math.floor(extraH / 2);

    const pixelW = Math.round(safeW * resolvedDpr);
    const pixelH = Math.round(safeH * resolvedDpr);
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    }
    const styleW = `${safeW}px`;
    const styleH = `${safeH}px`;
    if (this.canvas.style.width !== styleW) this.canvas.style.width = styleW;
    if (this.canvas.style.height !== styleH) this.canvas.style.height = styleH;

    if (changed) {
      this.terrainDirty = true;
    }
  }

  setMap(map: MapData, biome: BiomeConfig): void {
    this.map = map;
    this.biome = biome;
    this.terrainDirty = true;
    this.particles = [];
    this.rings = [];
    this.bolts = [];
    this.beams = [];
    this.gateFlashTimer = 0;
    this.shakeTime = 0;
    this.initAmbientMotes();
  }

  getBoardRect(): { x: number; y: number; width: number; height: number; tileSize: number } {
    return {
      x: this.boardX,
      y: this.boardY,
      width: this.boardWidth,
      height: this.boardHeight,
      tileSize: this.tileSize,
    };
  }

  screenToWorld(clientX: number, clientY: number): Vec2 | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || this.tileSize <= 0) return null;
    const sx = ((clientX - rect.left) / rect.width) * this.cssWidth;
    const sy = ((clientY - rect.top) / rect.height) * this.cssHeight;
    const wx = (sx - this.boardX) / this.tileSize;
    const wy = (sy - this.boardY) / this.tileSize;
    if (wx < 0 || wx >= GRID_COLS || wy < 0 || wy >= GRID_ROWS) return null;
    return { x: wx, y: wy };
  }

  screenToTile(clientX: number, clientY: number): GridCoord | null {
    const w = this.screenToWorld(clientX, clientY);
    if (!w) return null;
    return {
      col: clamp(Math.floor(w.x), 0, GRID_COLS - 1),
      row: clamp(Math.floor(w.y), 0, GRID_ROWS - 1),
    };
  }

  tileToScreen(col: number, row: number): { x: number; y: number; tileSize: number } {
    return {
      x: this.boardX + (col + 0.5) * this.tileSize,
      y: this.boardY + (row + 0.5) * this.tileSize,
      tileSize: this.tileSize,
    };
  }

  // ---------------------------------------------------------------------------
  // Event Ingestion & Effects Simulation
  // ---------------------------------------------------------------------------

  ingestEvents(events: VisualEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'hit':
          this.spawnBurst(ev.x, ev.y, 4, '#fff2d6', 1.4, 0.22, 'spark', 0.055);
          break;

        case 'crit':
          this.spawnBurst(ev.x, ev.y, 9, '#ffd740', 2.4, 0.34, 'star', 0.09);
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.08,
            endR: 0.48,
            color: '#ffe082',
            fillColor: null,
            lineWidth: 2,
            life: 0.24,
            maxLife: 0.24,
          });
          break;

        case 'shatter':
          this.spawnBurst(ev.x, ev.y, 14, '#b3f0ff', 3.1, 0.46, 'shard', 0.11);
          this.spawnBurst(ev.x, ev.y, 6, '#ffffff', 2.0, 0.3, 'spark', 0.07);
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.12,
            endR: 0.85,
            color: '#e0f7fa',
            fillColor: 'rgba(130, 230, 255, 0.22)',
            lineWidth: 2.5,
            life: 0.32,
            maxLife: 0.32,
          });
          this.triggerShake(0.12, 2.2);
          break;

        case 'superconduct':
          this.spawnBurst(ev.x, ev.y, 12, '#80d8ff', 2.9, 0.36, 'spark', 0.09);
          this.spawnBurst(ev.x, ev.y, 6, '#ea80fc', 2.4, 0.32, 'star', 0.08);
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.1,
            endR: 0.72,
            color: '#b388ff',
            fillColor: 'rgba(128, 216, 255, 0.2)',
            lineWidth: 2.4,
            life: 0.28,
            maxLife: 0.28,
          });
          break;

        case 'lightning':
          if (ev.chainPoints && ev.chainPoints.length >= 2) {
            this.bolts.push({
              points: ev.chainPoints.map((p) => ({ x: p.x, y: p.y })),
              color: ev.color ?? '#c59bff',
              life: 0.24,
              maxLife: 0.24,
              seed: Math.floor(Math.random() * 10000),
            });
            for (let i = 1; i < ev.chainPoints.length; i++) {
              this.spawnBurst(ev.chainPoints[i].x, ev.chainPoints[i].y, 4, '#d1c4e9', 1.8, 0.22, 'spark', 0.06);
            }
          }
          break;

        case 'explosion': {
          const r = ev.radius ?? 1.25;
          const col = ev.color ?? '#ff8a65';
          const isThunder = col === '#90caf9';
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.15,
            endR: r,
            color: isThunder ? '#b3e5fc' : '#ffab40',
            fillColor: isThunder ? 'rgba(144, 202, 249, 0.26)' : 'rgba(255, 112, 67, 0.28)',
            lineWidth: 3.0,
            life: 0.34,
            maxLife: 0.34,
          });
          this.spawnBurst(ev.x, ev.y, 14, isThunder ? '#90caf9' : '#ff7043', 2.8, 0.42, 'circle', 0.11);
          this.spawnBurst(ev.x, ev.y, 8, isThunder ? '#ffffff' : '#ffe082', 3.4, 0.32, 'spark', 0.07);
          this.triggerShake(0.14, 2.8);
          break;
        }

        case 'meteor_cast':
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: (ev.radius ?? 1.75) * 1.15,
            endR: (ev.radius ?? 1.75) * 0.6,
            color: '#ff8a65',
            fillColor: null,
            lineWidth: 2,
            life: 0.42,
            maxLife: 0.42,
          });
          break;

        case 'meteor_impact': {
          const r = ev.radius ?? 1.75;
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.2,
            endR: r * 1.15,
            color: '#ffd54f',
            fillColor: 'rgba(255, 87, 34, 0.38)',
            lineWidth: 4.0,
            life: 0.46,
            maxLife: 0.46,
          });
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.1,
            endR: r * 0.8,
            color: '#ffffff',
            fillColor: null,
            lineWidth: 2.5,
            life: 0.26,
            maxLife: 0.26,
          });
          this.spawnBurst(ev.x, ev.y, 26, '#ff6d00', 4.0, 0.58, 'circle', 0.14);
          this.spawnBurst(ev.x, ev.y, 16, '#fff176', 4.6, 0.42, 'spark', 0.09);
          this.triggerShake(0.28, 5.5);
          break;
        }

        case 'freeze':
          this.spawnBurst(ev.x, ev.y, 6, '#b3e5fc', 1.6, 0.34, 'shard', 0.08);
          break;

        case 'nova': {
          const r = ev.radius ?? 2.35;
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.18,
            endR: r,
            color: ev.color ?? '#81d4fa',
            fillColor: 'rgba(79, 195, 247, 0.22)',
            lineWidth: 3.5,
            life: 0.48,
            maxLife: 0.48,
          });
          this.spawnBurst(ev.x, ev.y, 22, '#e1f5fe', 3.4, 0.5, 'shard', 0.1);
          this.triggerShake(0.14, 2.2);
          break;
        }

        case 'heal':
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.1,
            endR: 0.65,
            color: '#69f0ae',
            fillColor: 'rgba(105, 240, 174, 0.16)',
            lineWidth: 2,
            life: 0.42,
            maxLife: 0.42,
          });
          this.spawnBurst(ev.x, ev.y, 7, '#69f0ae', 1.2, 0.48, 'star', 0.075, -1.6);
          break;

        case 'boss_roar': {
          const r = ev.radius ?? 3.0;
          const col =
            ev.enemyType === 'boss_malakor'
              ? '#69f0ae'
              : ev.enemyType === 'boss_ignis'
                ? '#ff7043'
                : '#ff5252';
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.25,
            endR: r,
            color: col,
            fillColor: 'rgba(255, 82, 82, 0.12)',
            lineWidth: 3.6,
            life: 0.55,
            maxLife: 0.55,
          });
          this.spawnBurst(ev.x, ev.y, 16, col, 3.2, 0.45, 'spark', 0.09);
          this.triggerShake(0.24, 4.2);
          break;
        }

        case 'scorch':
          if (ev.targetX !== undefined && ev.targetY !== undefined) {
            this.beams.push({
              x1: ev.x,
              y1: ev.y,
              x2: ev.targetX,
              y2: ev.targetY,
              life: 0.42,
              maxLife: 0.42,
            });
            this.spawnBurst(ev.targetX, ev.targetY, 16, '#ff6d00', 2.4, 0.5, 'circle', 0.11, -1.2);
          }
          break;

        case 'kill': {
          const def = ev.enemyType ? ENEMIES[ev.enemyType] : null;
          const isBoss = def?.isBoss ?? false;
          const col = def?.accentColor ?? '#ffe082';
          this.spawnBurst(ev.x, ev.y, isBoss ? 28 : 8, col, isBoss ? 3.8 : 2.1, isBoss ? 0.65 : 0.34, 'circle', isBoss ? 0.13 : 0.08);
          this.spawnBurst(ev.x, ev.y, isBoss ? 12 : 3, '#ffd54f', 1.8, 0.44, 'coin', 0.075, -1.5);
          if (isBoss) {
            this.rings.push({
              x: ev.x,
              y: ev.y,
              startR: 0.2,
              endR: 2.2,
              color: '#ffd54f',
              fillColor: 'rgba(255, 213, 79, 0.2)',
              lineWidth: 3.5,
              life: 0.55,
              maxLife: 0.55,
            });
            this.triggerShake(0.32, 6.0);
          }
          break;
        }

        case 'gold':
          this.spawnBurst(ev.x, ev.y, 8, '#ffd54f', 2.0, 0.48, 'coin', 0.085, -1.8);
          break;

        case 'knight_clash':
          this.spawnBurst(ev.x, ev.y, 5, '#fff8e1', 2.0, 0.22, 'spark', 0.065);
          break;

        case 'warp':
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.6,
            endR: 0.08,
            color: '#e040fb',
            fillColor: 'rgba(186, 104, 200, 0.22)',
            lineWidth: 2.4,
            life: 0.32,
            maxLife: 0.32,
          });
          this.spawnBurst(ev.x, ev.y, 10, '#ea80fc', 2.1, 0.36, 'star', 0.08);
          break;

        case 'spell_vanguard':
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.15,
            endR: ev.radius ?? 1.1,
            color: '#9fa8da',
            fillColor: 'rgba(121, 134, 203, 0.25)',
            lineWidth: 2.8,
            life: 0.42,
            maxLife: 0.42,
          });
          this.spawnBurst(ev.x, ev.y, 14, '#c5cae9', 2.2, 0.44, 'star', 0.085, -1.2);
          break;

        case 'tower_build':
        case 'tower_upgrade':
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.18,
            endR: ev.type === 'tower_upgrade' ? 0.92 : 0.72,
            color: ev.type === 'tower_upgrade' ? '#ffe082' : '#ffffff',
            fillColor: null,
            lineWidth: 2.4,
            life: 0.34,
            maxLife: 0.34,
          });
          this.spawnBurst(
            ev.x,
            ev.y,
            ev.type === 'tower_upgrade' ? 14 : 10,
            ev.type === 'tower_upgrade' ? '#ffd54f' : '#e0d6c2',
            2.2,
            0.42,
            ev.type === 'tower_upgrade' ? 'star' : 'circle',
            0.085,
            -1.0,
          );
          break;

        case 'tower_sell':
          this.spawnBurst(ev.x, ev.y, 12, '#ffd54f', 2.3, 0.46, 'coin', 0.085, -1.4);
          break;

        case 'life_lost':
          this.gateFlashTimer = 0.65;
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.2,
            endR: 1.5,
            color: '#ff5252',
            fillColor: 'rgba(255, 82, 82, 0.24)',
            lineWidth: 3.4,
            life: 0.44,
            maxLife: 0.44,
          });
          this.triggerShake(0.24, 4.5);
          break;

        case 'wave_start':
          this.rings.push({
            x: ev.x,
            y: ev.y,
            startR: 0.2,
            endR: 1.4,
            color: '#ce93d8',
            fillColor: 'rgba(156, 39, 176, 0.18)',
            lineWidth: 2.6,
            life: 0.48,
            maxLife: 0.48,
          });
          break;

        case 'wave_clear':
        case 'victory':
        case 'decree_pick':
          this.spawnBurst(ev.x, ev.y, 18, '#ffd54f', 3.0, 0.65, 'star', 0.1, -0.8);
          break;

        case 'defeat':
          this.gateFlashTimer = 1.0;
          this.triggerShake(0.35, 5.5);
          break;
      }
    }
  }

  updateEffects(dt: number): void {
    const safeDt = Math.min(0.1, Math.max(0, dt));
    this.effectTime += safeDt;

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - safeDt);
    }
    if (this.gateFlashTimer > 0) {
      this.gateFlashTimer = Math.max(0, this.gateFlashTimer - safeDt);
    }

    // Update particles
    let write = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life -= safeDt;
      if (p.life <= 0) continue;
      const damp = Math.pow(p.drag, safeDt * 60);
      p.vx *= damp;
      p.vy = p.vy * damp + p.gravity * safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.rot += p.vrot * safeDt;
      this.particles[write++] = p;
    }
    this.particles.length = write;

    // Update rings
    write = 0;
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      r.life -= safeDt;
      if (r.life <= 0) continue;
      this.rings[write++] = r;
    }
    this.rings.length = write;

    // Update chain lightning bolts
    write = 0;
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i];
      b.life -= safeDt;
      if (b.life <= 0) continue;
      this.bolts[write++] = b;
    }
    this.bolts.length = write;

    // Update dragon scorch beams
    write = 0;
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      b.life -= safeDt;
      if (b.life <= 0) continue;
      this.beams[write++] = b;
    }
    this.beams.length = write;

    // Update ambient biome particles
    const biomeId = this.biome?.id ?? 'emerald';
    for (const m of this.ambientMotes) {
      if (biomeId === 'emerald') {
        m.x += (m.vx + Math.sin(this.effectTime * 1.4 + m.phase) * 0.16) * safeDt;
        m.y += (m.vy + Math.cos(this.effectTime * 1.1 + m.phase) * 0.12) * safeDt;
      } else if (biomeId === 'ashen') {
        m.x += (m.vx + Math.sin(this.effectTime * 2.1 + m.phase) * 0.22) * safeDt;
        m.y += m.vy * safeDt;
      } else {
        m.x += (m.vx + Math.sin(this.effectTime * 1.3 + m.phase) * 0.18) * safeDt;
        m.y += m.vy * safeDt;
      }
      if (m.x < -0.2) m.x = GRID_COLS + 0.2;
      if (m.x > GRID_COLS + 0.2) m.x = -0.2;
      if (m.y < -0.2) m.y = GRID_ROWS + 0.2;
      if (m.y > GRID_ROWS + 0.2) m.y = -0.2;
    }
  }

  private triggerShake(duration: number, intensity: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    speed: number,
    maxLife: number,
    shape: ParticleShape,
    size: number,
    gravity = 0.6,
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) {
        this.particles.shift();
      }
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      const life = maxLife * (0.65 + Math.random() * 0.45);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (gravity < 0 ? 0.3 : 0.15),
        size: size * (0.7 + Math.random() * 0.6),
        color,
        alpha: 1,
        life,
        maxLife: life,
        gravity,
        drag: 0.92,
        shape,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 10,
      });
    }
  }

  private initAmbientMotes(): void {
    const biomeId = this.biome?.id ?? 'emerald';
    this.ambientMotes = [];
    for (let i = 0; i < 18; i++) {
      const vx =
        biomeId === 'frostpeak'
          ? 0.25 + (i % 4) * 0.08
          : biomeId === 'ashen'
            ? 0.12 - (i % 3) * 0.08
            : (i % 2 === 0 ? 0.08 : -0.08);
      const vy =
        biomeId === 'frostpeak'
          ? 0.55 + (i % 5) * 0.12
          : biomeId === 'ashen'
            ? -(0.35 + (i % 4) * 0.12)
            : -0.05 + (i % 3) * 0.04;
      this.ambientMotes.push({
        x: ((i * 1.73) % GRID_COLS),
        y: ((i * 2.41) % GRID_ROWS),
        vx,
        vy,
        size: biomeId === 'frostpeak' ? 1.8 + (i % 3) * 0.6 : 1.5 + (i % 3) * 0.5,
        phase: i * 1.37,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Baked Offscreen Terrain Layer
  // ---------------------------------------------------------------------------

  private ensureTerrainBaked(): void {
    if (!this.terrainDirty || !this.map || !this.biome) return;
    if (typeof document === 'undefined') return;

    if (!this.terrainCanvas) {
      this.terrainCanvas = document.createElement('canvas');
    }
    const w = Math.max(1, Math.round(this.boardWidth * this.dpr));
    const h = Math.max(1, Math.round(this.boardHeight * this.dpr));
    this.terrainCanvas.width = w;
    this.terrainCanvas.height = h;

    const tctx = this.terrainCanvas.getContext('2d');
    if (!tctx) return;

    tctx.save();
    tctx.scale(this.dpr, this.dpr);

    this.bakeTerrain(tctx, this.map, this.biome);

    tctx.restore();
    this.terrainDirty = false;
  }

  private bakeTerrain(ctx: CanvasRenderingContext2D, map: MapData, biome: BiomeConfig): void {
    const ts = this.tileSize;
    const pal = biome.palette;
    const seedNum = seedToNumber(map.seed);

    // 1. Subtle checkerboard meadow/heath/snow base
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const isAlt = (r + c) % 2 === 0;
        ctx.fillStyle = isAlt ? pal.grassA : pal.grassB;
        ctx.fillRect(c * ts, r * ts, ts, ts);

        // Painterly mottled lighting patches
        const h1 = hash2d(c, r, seedNum + 11);
        if (h1 > 0.58) {
          ctx.fillStyle = pal.grassHighlight;
          ctx.globalAlpha = 0.14 + (h1 - 0.58) * 0.25;
          ctx.beginPath();
          ctx.ellipse(
            (c + 0.3 + hash2d(c, r, seedNum + 23) * 0.4) * ts,
            (r + 0.3 + hash2d(c, r, seedNum + 29) * 0.4) * ts,
            ts * (0.28 + h1 * 0.22),
            ts * (0.2 + h1 * 0.18),
            h1 * Math.PI,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.globalAlpha = 1;
        } else if (h1 < 0.24) {
          ctx.fillStyle = '#000000';
          ctx.globalAlpha = 0.06;
          ctx.beginPath();
          ctx.ellipse(
            (c + 0.5) * ts,
            (r + 0.5) * ts,
            ts * 0.42,
            ts * 0.32,
            h1 * 3,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.globalAlpha = 1;
        }

        // Biome micro-texture strokes (tiny grass blades / cracks / snow ridges)
        const h2 = hash2d(c, r, seedNum + 47);
        if (map.tiles[r][c] === 'grass' && h2 > 0.35) {
          ctx.save();
          ctx.strokeStyle = biome.id === 'ashen' ? 'rgba(20,14,22,0.22)' : biome.id === 'frostpeak' ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,220,0.12)';
          ctx.lineWidth = Math.max(1, ts * 0.03);
          ctx.lineCap = 'round';
          const bx = (c + 0.2 + h2 * 0.55) * ts;
          const by = (r + 0.25 + hash2d(c, r, seedNum + 53) * 0.5) * ts;
          ctx.beginPath();
          if (biome.id === 'frostpeak') {
            ctx.moveTo(bx - ts * 0.1, by);
            ctx.quadraticCurveTo(bx, by - ts * 0.05, bx + ts * 0.12, by + ts * 0.01);
          } else {
            ctx.moveTo(bx, by);
            ctx.lineTo(bx - ts * 0.05, by - ts * 0.1);
            ctx.moveTo(bx + ts * 0.04, by + ts * 0.02);
            ctx.lineTo(bx + ts * 0.08, by - ts * 0.09);
          }
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 2. Subtle tactical tile hairline grid on grass
    ctx.strokeStyle = biome.id === 'frostpeak' ? 'rgba(40, 62, 85, 0.09)' : 'rgba(255, 255, 255, 0.055)';
    ctx.lineWidth = 1;
    for (let c = 1; c < GRID_COLS; c++) {
      ctx.beginPath();
      ctx.moveTo(c * ts + 0.5, 0);
      ctx.lineTo(c * ts + 0.5, this.boardHeight);
      ctx.stroke();
    }
    for (let r = 1; r < GRID_ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * ts + 0.5);
      ctx.lineTo(this.boardWidth, r * ts + 0.5);
      ctx.stroke();
    }

    // 3. Smooth winding cobblestone road along map.polyline
    if (map.polyline.length >= 2) {
      const traceRoad = () => {
        ctx.beginPath();
        ctx.moveTo(map.polyline[0].x * ts, map.polyline[0].y * ts);
        for (let i = 1; i < map.polyline.length; i++) {
          ctx.lineTo(map.polyline[i].x * ts, map.polyline[i].y * ts);
        }
      };

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Soft ambient verge shadow
      traceRoad();
      ctx.strokeStyle = 'rgba(15, 18, 12, 0.24)';
      ctx.lineWidth = ts * 0.8;
      ctx.stroke();

      // Earthen curb
      traceRoad();
      ctx.strokeStyle = pal.roadBorder;
      ctx.lineWidth = ts * 0.7;
      ctx.stroke();

      // Mortar bed
      traceRoad();
      ctx.strokeStyle = pal.roadFill;
      ctx.lineWidth = ts * 0.58;
      ctx.stroke();

      // Inner subtle worn center highlight
      traceRoad();
      ctx.strokeStyle = 'rgba(255, 248, 228, 0.14)';
      ctx.lineWidth = ts * 0.28;
      ctx.stroke();

      // Procedural rounded cobblestones along the polyline
      const stoneStep = 0.27;
      let nextDist = 0.18;
      let stoneIdx = 0;
      for (let i = 1; i < map.polyline.length; i++) {
        const a = map.polyline[i - 1];
        const b = map.polyline[i];
        const segLen = b.dist - a.dist;
        if (segLen <= 0.0001) continue;
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        const nx = -Math.sin(ang);
        const ny = Math.cos(ang);

        while (nextDist <= b.dist) {
          const t = (nextDist - a.dist) / segLen;
          const cx = a.x + (b.x - a.x) * t;
          const cy = a.y + (b.y - a.y) * t;

          const lanes = stoneIdx % 2 === 0 ? [-0.15, 0.15] : [-0.17, 0.0, 0.17];
          for (let li = 0; li < lanes.length; li++) {
            const h = hash2d(stoneIdx, li, seedNum + 91);
            const jitterAlong = (h - 0.5) * 0.06;
            const jitterSide = (hash2d(stoneIdx, li, seedNum + 107) - 0.5) * 0.05;
            const sx = (cx + Math.cos(ang) * jitterAlong + nx * (lanes[li] + jitterSide)) * ts;
            const sy = (cy + Math.sin(ang) * jitterAlong + ny * (lanes[li] + jitterSide)) * ts;
            const rx = ts * (0.085 + h * 0.04);
            const ry = ts * (0.058 + hash2d(stoneIdx, li, seedNum + 131) * 0.025);

            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(ang + (h - 0.5) * 0.35);

            // Stone body
            ctx.fillStyle = pal.roadStone;
            ctx.globalAlpha = 0.55 + h * 0.32;
            ctx.beginPath();
            ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
            ctx.fill();

            // Subtle dark outline for storybook crispness
            ctx.strokeStyle = pal.roadBorder;
            ctx.globalAlpha = 0.38;
            ctx.lineWidth = Math.max(0.75, ts * 0.02);
            ctx.stroke();

            // Tiny top specular highlight
            ctx.fillStyle = '#ffffff';
            ctx.globalAlpha = 0.16;
            ctx.beginPath();
            ctx.ellipse(-rx * 0.2, -ry * 0.22, rx * 0.45, ry * 0.3, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
          }

          nextDist += stoneStep;
          stoneIdx++;
        }
      }

      ctx.restore();
    }

    // 4. Special Power Nodes (baked carved stone foundations)
    for (const node of map.specialNodes) {
      this.bakeSpecialNode(ctx, node, ts);
    }

    // 5. Non-blocking ambient props first
    for (const prop of map.props) {
      if (!prop.blocking) {
        this.bakeProp(ctx, prop, biome, ts);
      }
    }

    // 6. Blocking grounded props sorted by Y
    const blockingProps = map.props.filter((p) => p.blocking).sort((a, b) => a.y - b.y);
    for (const prop of blockingProps) {
      this.bakeProp(ctx, prop, biome, ts);
    }

    // 7. Soft atmospheric sky glow & edge vignette
    const skyGrad = ctx.createLinearGradient(0, 0, 0, this.boardHeight);
    skyGrad.addColorStop(0, pal.skyGlow);
    skyGrad.addColorStop(0.55, 'rgba(0,0,0,0)');
    skyGrad.addColorStop(1, 'rgba(10, 12, 16, 0.14)');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.boardWidth, this.boardHeight);

    const vig = ctx.createRadialGradient(
      this.boardWidth * 0.5,
      this.boardHeight * 0.5,
      Math.min(this.boardWidth, this.boardHeight) * 0.36,
      this.boardWidth * 0.5,
      this.boardHeight * 0.5,
      Math.max(this.boardWidth, this.boardHeight) * 0.72,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(10, 12, 18, 0.26)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.boardWidth, this.boardHeight);
  }

  private bakeSpecialNode(ctx: CanvasRenderingContext2D, node: SpecialNode, ts: number): void {
    const cx = (node.col + 0.5) * ts;
    const cy = (node.row + 0.5) * ts;
    ctx.save();
    ctx.translate(cx, cy);

    if (node.type === 'leyline') {
      // Arcane Leyline: etched violet sigil ring on dark slate slab
      ctx.fillStyle = 'rgba(28, 20, 48, 0.55)';
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.44, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#b388ff';
      ctx.lineWidth = Math.max(1.5, ts * 0.05);
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.38, 0, Math.PI * 2);
      ctx.stroke();

      // Inner 6-point arcane star
      ctx.strokeStyle = 'rgba(210, 175, 255, 0.75)';
      ctx.lineWidth = Math.max(1, ts * 0.03);
      for (let t = 0; t < 2; t++) {
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3 + (t * Math.PI) / 3 - Math.PI / 2;
          const px = Math.cos(a) * ts * 0.31;
          const py = Math.sin(a) * ts * 0.31;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }

      // Glowing core rune dot
      ctx.fillStyle = '#e2c4ff';
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.08, 0, Math.PI * 2);
      ctx.fill();
    } else if (node.type === 'watchrock') {
      // Elevated octagonal stone dais with warm golden runes
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, ts * 0.08, ts * 0.44, ts * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();

      const drawOctagon = (r: number, yOff: number) => {
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4 + Math.PI / 8;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r * 0.9 + yOff;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };

      drawOctagon(ts * 0.42, ts * 0.04);
      ctx.fillStyle = '#6f675b';
      ctx.fill();
      ctx.strokeStyle = '#3f3931';
      ctx.lineWidth = Math.max(1, ts * 0.035);
      ctx.stroke();

      drawOctagon(ts * 0.37, -ts * 0.02);
      ctx.fillStyle = '#a39986';
      ctx.fill();
      ctx.strokeStyle = '#e7be58';
      ctx.lineWidth = Math.max(1.2, ts * 0.035);
      ctx.stroke();

      // Golden diamond crest in center
      ctx.fillStyle = '#f5cb5c';
      ctx.beginPath();
      ctx.moveTo(0, -ts * 0.16);
      ctx.lineTo(ts * 0.14, -ts * 0.02);
      ctx.lineTo(0, ts * 0.12);
      ctx.lineTo(-ts * 0.14, -ts * 0.02);
      ctx.closePath();
      ctx.fill();
    } else {
      // Golden Wellspring: stone fountain basin with golden trim & shimmering teal water
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.beginPath();
      ctx.ellipse(0, ts * 0.06, ts * 0.44, ts * 0.39, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#9b9585';
      ctx.strokeStyle = '#534f45';
      ctx.lineWidth = Math.max(1.2, ts * 0.035);
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.41, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Teal-gold water pool
      const wg = ctx.createRadialGradient(-ts * 0.08, -ts * 0.08, ts * 0.04, 0, 0, ts * 0.32);
      wg.addColorStop(0, '#9bf6ff');
      wg.addColorStop(0.6, '#2da8b8');
      wg.addColorStop(1, '#1b6c7a');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.31, 0, Math.PI * 2);
      ctx.fill();

      // Golden rim ring
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = Math.max(1.4, ts * 0.045);
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.33, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private bakeProp(
    ctx: CanvasRenderingContext2D,
    prop: MapProp,
    biome: BiomeConfig,
    ts: number,
  ): void {
    const px = prop.x * ts;
    const py = prop.y * ts;
    const s = prop.scale * ts;
    const pal = biome.palette;

    ctx.save();
    ctx.translate(px, py);

    switch (prop.kind) {
      case 'tuft': {
        ctx.strokeStyle = biome.id === 'ashen' ? '#6b5049' : biome.id === 'frostpeak' ? '#7b9cb2' : '#3a6e2d';
        ctx.lineWidth = Math.max(1.1, s * 0.045);
        ctx.lineCap = 'round';
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(i * s * 0.05, s * 0.06);
          ctx.quadraticCurveTo(i * s * 0.09, -s * 0.04, i * s * 0.13, -s * 0.11);
          ctx.stroke();
        }
        break;
      }

      case 'flower': {
        const flowerCols = ['#ffe066', '#ff8fa3', '#e0f2fe'];
        const fc = flowerCols[prop.variant % flowerCols.length];
        ctx.fillStyle = '#3b732e';
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.09, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 3; i++) {
          const a = i * 2.1 + prop.variant;
          ctx.fillStyle = fc;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * s * 0.07, Math.sin(a) * s * 0.07, s * 0.042, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'snowdrift': {
        ctx.fillStyle = 'rgba(240, 249, 255, 0.72)';
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.22, s * 0.1, (prop.variant - 1) * 0.25, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'pond': {
        // Soft muddy/rocky bank
        ctx.fillStyle = pal.roadBorder;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.43, s * 0.34, 0.12 * prop.variant, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;

        const pg = ctx.createRadialGradient(-s * 0.08, -s * 0.08, s * 0.04, 0, 0, s * 0.38);
        pg.addColorStop(0, '#85d1e8');
        pg.addColorStop(0.65, pal.water);
        pg.addColorStop(1, '#26596e');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.37, s * 0.28, 0.12 * prop.variant, 0, Math.PI * 2);
        ctx.fill();

        // Shoreline ripple ring
        ctx.strokeStyle = 'rgba(235, 252, 255, 0.42)';
        ctx.lineWidth = Math.max(1, s * 0.025);
        ctx.beginPath();
        ctx.ellipse(-s * 0.03, -s * 0.02, s * 0.25, s * 0.17, 0.12 * prop.variant, 0, Math.PI * 2);
        ctx.stroke();

        // Lilypad in Emerald Vale
        if (biome.id === 'emerald') {
          ctx.fillStyle = '#4f9c41';
          ctx.beginPath();
          ctx.arc(s * 0.12, s * 0.05, s * 0.075, 0.3, Math.PI * 2 - 0.3);
          ctx.lineTo(s * 0.12, s * 0.05);
          ctx.fill();
        }
        break;
      }

      case 'boulder': {
        // Ground shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
        ctx.beginPath();
        ctx.ellipse(s * 0.04, s * 0.14, s * 0.36, s * 0.21, 0, 0, Math.PI * 2);
        ctx.fill();

        // Main faceted rock
        ctx.fillStyle = pal.rock;
        ctx.strokeStyle = 'rgba(15, 18, 22, 0.55)';
        ctx.lineWidth = Math.max(1.2, s * 0.035);
        ctx.beginPath();
        ctx.moveTo(-s * 0.32, s * 0.1);
        ctx.lineTo(-s * 0.24, -s * 0.18);
        ctx.lineTo(s * 0.04, -s * 0.26);
        ctx.lineTo(s * 0.3, -s * 0.1);
        ctx.lineTo(s * 0.28, s * 0.14);
        ctx.lineTo(-s * 0.1, s * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Sunlit top facet
        ctx.fillStyle = biome.id === 'frostpeak' ? '#e3f2fd' : 'rgba(255, 255, 255, 0.18)';
        ctx.beginPath();
        ctx.moveTo(-s * 0.2, -s * 0.14);
        ctx.lineTo(s * 0.04, -s * 0.23);
        ctx.lineTo(s * 0.2, -s * 0.08);
        ctx.lineTo(-s * 0.04, -s * 0.02);
        ctx.closePath();
        ctx.fill();

        // Moss cap in Emerald
        if (biome.id === 'emerald') {
          ctx.fillStyle = '#5c943d';
          ctx.beginPath();
          ctx.ellipse(-s * 0.06, -s * 0.14, s * 0.14, s * 0.07, -0.2, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'ruins': {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
        ctx.beginPath();
        ctx.ellipse(0, s * 0.16, s * 0.38, s * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Broken stone arch pillars
        const stoneCol = biome.id === 'ashen' ? '#5e5663' : '#969ba3';
        const darkCol = biome.id === 'ashen' ? '#332d38' : '#575d66';
        ctx.fillStyle = stoneCol;
        ctx.strokeStyle = darkCol;
        ctx.lineWidth = Math.max(1.2, s * 0.035);

        // Left pillar
        roundedRectPath(ctx, -s * 0.3, -s * 0.24, s * 0.16, s * 0.4, s * 0.03);
        ctx.fill();
        ctx.stroke();

        // Right broken pillar
        roundedRectPath(ctx, s * 0.14, -s * 0.14, s * 0.16, s * 0.3, s * 0.03);
        ctx.fill();
        ctx.stroke();

        // Top broken lintel
        ctx.beginPath();
        ctx.moveTo(-s * 0.34, -s * 0.22);
        ctx.lineTo(s * 0.12, -s * 0.26);
        ctx.lineTo(s * 0.06, -s * 0.14);
        ctx.lineTo(-s * 0.32, -s * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing accent rune on pillar
        ctx.fillStyle = pal.accent;
        ctx.globalAlpha = 0.7;
        ctx.fillRect(-s * 0.24, -s * 0.06, s * 0.04, s * 0.12);
        ctx.globalAlpha = 1;
        break;
      }

      case 'crystal': {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.beginPath();
        ctx.ellipse(0, s * 0.16, s * 0.34, s * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();

        const shards = [
          { x: -s * 0.14, h: s * 0.3, w: s * 0.12, ang: -0.24, col: '#4fc3f7' },
          { x: s * 0.14, h: s * 0.26, w: s * 0.11, ang: 0.26, col: '#29b6f6' },
          { x: 0, h: s * 0.42, w: s * 0.15, ang: 0.02, col: '#81d4fa' },
        ];
        for (const sh of shards) {
          ctx.save();
          ctx.translate(sh.x, s * 0.12);
          ctx.rotate(sh.ang);
          ctx.fillStyle = sh.col;
          ctx.strokeStyle = '#e1f5fe';
          ctx.lineWidth = Math.max(1, s * 0.025);
          ctx.beginPath();
          ctx.moveTo(-sh.w * 0.5, 0);
          ctx.lineTo(-sh.w * 0.35, -sh.h * 0.72);
          ctx.lineTo(0, -sh.h);
          ctx.lineTo(sh.w * 0.45, -sh.h * 0.65);
          ctx.lineTo(sh.w * 0.5, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        break;
      }

      case 'ember_vent': {
        ctx.fillStyle = '#2d262e';
        ctx.beginPath();
        ctx.ellipse(0, 0, s * (prop.blocking ? 0.36 : 0.18), s * (prop.blocking ? 0.24 : 0.12), 0.2 * prop.variant, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff6d00';
        ctx.beginPath();
        ctx.ellipse(0, 0, s * (prop.blocking ? 0.2 : 0.09), s * (prop.blocking ? 0.11 : 0.05), 0.2 * prop.variant, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffe082';
        ctx.beginPath();
        ctx.ellipse(0, 0, s * (prop.blocking ? 0.09 : 0.04), s * (prop.blocking ? 0.05 : 0.025), 0.2 * prop.variant, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'tree': {
        // Soft ground shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.beginPath();
        ctx.ellipse(s * 0.06, s * 0.16, s * 0.38, s * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();

        // Trunk
        ctx.fillStyle = '#6d4c35';
        roundedRectPath(ctx, -s * 0.08, -s * 0.02, s * 0.16, s * 0.22, s * 0.04);
        ctx.fill();

        // Layered storybook canopy puffs
        const puffs = [
          { x: -s * 0.16, y: -s * 0.08, r: s * 0.23, c: pal.foliageA },
          { x: s * 0.16, y: -s * 0.07, r: s * 0.22, c: pal.foliageA },
          { x: 0, y: -s * 0.2, r: s * 0.27, c: pal.foliageB },
          { x: -s * 0.07, y: -s * 0.26, r: s * 0.16, c: pal.grassHighlight },
        ];
        for (const pf of puffs) {
          ctx.fillStyle = pf.c;
          ctx.beginPath();
          ctx.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'pine': {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
        ctx.beginPath();
        ctx.ellipse(s * 0.05, s * 0.18, s * 0.34, s * 0.19, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#5c4334';
        ctx.fillRect(-s * 0.06, s * 0.02, s * 0.12, s * 0.18);

        // 3 snow-dusted evergreen tiers
        const tiers = [
          { y: s * 0.08, w: s * 0.36, h: s * 0.26, col: pal.foliageA },
          { y: -s * 0.08, w: s * 0.29, h: s * 0.24, col: pal.foliageB },
          { y: -s * 0.22, w: s * 0.2, h: s * 0.22, col: '#4a807d' },
        ];
        for (const tr of tiers) {
          ctx.fillStyle = tr.col;
          ctx.beginPath();
          ctx.moveTo(0, tr.y - tr.h);
          ctx.lineTo(tr.w, tr.y);
          ctx.lineTo(-tr.w, tr.y);
          ctx.closePath();
          ctx.fill();

          // Snow cap
          ctx.fillStyle = 'rgba(235, 248, 255, 0.72)';
          ctx.beginPath();
          ctx.moveTo(0, tr.y - tr.h);
          ctx.lineTo(tr.w * 0.48, tr.y - tr.h * 0.42);
          ctx.lineTo(-tr.w * 0.48, tr.y - tr.h * 0.42);
          ctx.closePath();
          ctx.fill();
        }
        break;
      }

      case 'dead_tree': {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.beginPath();
        ctx.ellipse(s * 0.04, s * 0.16, s * 0.3, s * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#3c3035';
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(2.5, s * 0.09);
        ctx.beginPath();
        ctx.moveTo(0, s * 0.16);
        ctx.quadraticCurveTo(-s * 0.05, -s * 0.06, 0, -s * 0.28);
        ctx.stroke();

        ctx.lineWidth = Math.max(1.5, s * 0.05);
        ctx.beginPath();
        ctx.moveTo(-s * 0.02, -s * 0.08);
        ctx.lineTo(-s * 0.24, -s * 0.22);
        ctx.moveTo(0, -s * 0.14);
        ctx.lineTo(s * 0.23, -s * 0.26);
        ctx.moveTo(-s * 0.13, -s * 0.15);
        ctx.lineTo(-s * 0.16, -s * 0.3);
        ctx.stroke();
        break;
      }
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Main Render Entry Point
  // ---------------------------------------------------------------------------

  render(engine: GameEngine, overlay: RenderOverlayState): void {
    if (this.map !== engine.map || this.biome !== engine.biomeConfig) {
      this.setMap(engine.map, engine.biomeConfig);
    }
    this.ensureTerrainBaked();

    const ctx = this.ctx;
    const biome = engine.biomeConfig;
    const map = engine.map;
    const time = this.effectTime;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Rich biome-matched letterbox background
    const bgTop =
      biome.id === 'emerald' ? '#172318' : biome.id === 'ashen' ? '#1c1419' : '#131d28';
    const bgBot =
      biome.id === 'emerald' ? '#0d1510' : biome.id === 'ashen' ? '#110c10' : '#0b121a';
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.cssHeight);
    bgGrad.addColorStop(0, bgTop);
    bgGrad.addColorStop(1, bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

    // Apply micro screen shake inside board space
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTime > 0) {
      const mag = this.shakeIntensity * clamp(this.shakeTime / 0.22, 0, 1);
      shakeX = (Math.random() * 2 - 1) * mag;
      shakeY = (Math.random() * 2 - 1) * mag;
    }

    ctx.save();
    ctx.translate(this.boardX + shakeX, this.boardY + shakeY);

    // Subtle medieval wooden/stone outer frame glow behind board
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#0f1217';
    ctx.fillRect(0, 0, this.boardWidth, this.boardHeight);
    ctx.restore();

    // Clip world rendering cleanly to board rect
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.boardWidth, this.boardHeight);
    ctx.clip();

    // 2. Blit baked terrain
    if (this.terrainCanvas) {
      ctx.drawImage(this.terrainCanvas, 0, 0, this.boardWidth, this.boardHeight);
    }

    // 3. Animated power node sparkles & wellspring ripples
    this.drawAnimatedPowerNodes(ctx, map, engine, time);

    // 4. Ground Tactical Overlays (placement grid, rally tiles, selected range)
    this.drawGroundOverlays(ctx, engine, overlay, time);

    // 5. Hazard Zones (burning pitch pools & frost zones)
    for (const h of engine.hazards) {
      this.drawHazard(ctx, h, time);
    }

    // 6. Dark Portal landmark (top road entry)
    this.drawDarkPortal(ctx, map.portalTile, time);

    // 7. Spellkeep Gatehouse landmark (bottom road exit)
    this.drawSpellkeepGate(ctx, map.gateTile, engine.lives, engine.maxLives, time);

    // 8. Y-Sorted Ground Entities (Towers, Living Knights, Ground Enemies)
    type DrawItem =
      | { y: number; kind: 'tower'; tower: TowerInstance }
      | { y: number; kind: 'knight'; knight: KnightUnit }
      | { y: number; kind: 'enemy'; enemy: EnemyInstance };

    const drawList: DrawItem[] = [];
    for (const t of engine.towers) {
      drawList.push({ y: t.row + 0.55, kind: 'tower', tower: t });
    }
    for (const k of engine.knights) {
      if (k.alive) {
        drawList.push({ y: k.y, kind: 'knight', knight: k });
      }
    }
    const flyingEnemies: EnemyInstance[] = [];
    for (const e of engine.enemies) {
      if (e.dead || e.reachedGate) continue;
      if (e.isFlying) {
        flyingEnemies.push(e);
      } else {
        drawList.push({ y: e.y, kind: 'enemy', enemy: e });
      }
    }

    drawList.sort((a, b) => a.y - b.y);

    for (const item of drawList) {
      if (item.kind === 'tower') {
        const isSelected = overlay.selectedTowerId === item.tower.id;
        this.drawTower(ctx, item.tower, engine, isSelected, time, 1.0);
      } else if (item.kind === 'knight') {
        this.drawKnight(ctx, item.knight, time);
      } else {
        this.drawEnemy(ctx, item.enemy, engine.totalTime);
      }
    }

    // 9. Ghost Tower Preview & Terrain Bonus Badge (above existing tiles)
    if (overlay.placementMode && overlay.previewTile) {
      this.drawPlacementPreview(ctx, engine, overlay.placementMode, overlay.previewTile, time);
    }

    // 10. Flying Enemies (elevated above ground shadows and towers)
    flyingEnemies.sort((a, b) => a.y - b.y);
    for (const fe of flyingEnemies) {
      this.drawEnemy(ctx, fe, engine.totalTime);
    }

    // 11. Projectiles
    for (const p of engine.projectiles) {
      this.drawProjectile(ctx, p, time);
    }

    // 12. Pending Meteors (shrinking warning ring + descending comet)
    for (const m of engine.pendingMeteors) {
      this.drawPendingMeteor(ctx, m, time);
    }

    // 13. Active Spell Targeting Reticle
    if (overlay.activeSpell && overlay.spellPreviewPos) {
      this.drawSpellPreview(ctx, overlay.activeSpell, overlay.spellPreviewPos, time);
    }

    // 14. VFX Layers (Scorch Beams, Shockwave Rings, Chain Lightning, Particles)
    this.drawScorchBeams(ctx);
    this.drawShockRings(ctx);
    this.drawLightningBolts(ctx);
    this.drawParticles(ctx);

    // 15. Subtle Ambient Biome Motes
    this.drawAmbientMotes(ctx, biome, time);

    // 16. Floating Combat & Gold Texts
    this.drawFloatingTexts(ctx, engine);

    ctx.restore(); // end clip

    // Crisp gilded medieval board border trim
    ctx.strokeStyle = 'rgba(232, 198, 122, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.75, 0.75, this.boardWidth - 1.5, this.boardHeight - 1.5);

    ctx.restore(); // end board translate
    ctx.restore(); // end dpr scale
  }

  // ---------------------------------------------------------------------------
  // Animated Power Nodes & Landmarks
  // ---------------------------------------------------------------------------

  private drawAnimatedPowerNodes(
    ctx: CanvasRenderingContext2D,
    map: MapData,
    engine: GameEngine,
    time: number,
  ): void {
    const ts = this.tileSize;
    for (const node of map.specialNodes) {
      const cx = (node.col + 0.5) * ts;
      const cy = (node.row + 0.5) * ts;
      const occupied = engine.getTowerAt(node.col, node.row) !== null;

      ctx.save();
      ctx.translate(cx, cy);

      if (node.type === 'leyline') {
        ctx.rotate(time * 0.55);
        ctx.strokeStyle = occupied ? 'rgba(195, 155, 255, 0.45)' : 'rgba(210, 170, 255, 0.72)';
        ctx.lineWidth = Math.max(1.2, ts * 0.032);
        ctx.setLineDash([ts * 0.12, ts * 0.1]);
        ctx.beginPath();
        ctx.arc(0, 0, ts * 0.44, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        if (!occupied) {
          for (let i = 0; i < 3; i++) {
            const a = time * 1.4 + i * 2.1;
            const r = ts * (0.24 + Math.sin(time * 2.5 + i) * 0.06);
            ctx.fillStyle = '#f3d5ff';
            ctx.beginPath();
            ctx.arc(Math.cos(a) * r, Math.sin(a) * r, Math.max(1.4, ts * 0.035), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (node.type === 'watchrock') {
        const pulse = 0.25 + 0.2 * Math.sin(time * 2.4 + node.col);
        ctx.strokeStyle = `rgba(255, 215, 95, ${occupied ? pulse * 0.65 : pulse + 0.2})`;
        ctx.lineWidth = Math.max(1.4, ts * 0.04);
        ctx.beginPath();
        ctx.arc(0, -ts * 0.02, ts * 0.41, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Golden Wellspring animated water ripples
        const phase = (time * 0.55 + node.col * 0.2) % 1;
        ctx.strokeStyle = `rgba(220, 252, 255, ${(1 - phase) * (occupied ? 0.35 : 0.72)})`;
        ctx.lineWidth = Math.max(1, ts * 0.03);
        ctx.beginPath();
        ctx.arc(0, 0, ts * (0.08 + phase * 0.24), 0, Math.PI * 2);
        ctx.stroke();

        if (!occupied) {
          const sp = 0.5 + 0.5 * Math.sin(time * 4 + node.row);
          ctx.fillStyle = `rgba(255, 232, 130, ${0.4 + sp * 0.5})`;
          ctx.beginPath();
          ctx.arc(ts * 0.1, -ts * 0.08, Math.max(1.4, ts * 0.038), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }
  }

  private drawDarkPortal(ctx: CanvasRenderingContext2D, tile: GridCoord, time: number): void {
    const ts = this.tileSize;
    const cx = (tile.col + 0.5) * ts;
    const cy = (tile.row + 0.44) * ts;

    ctx.save();
    ctx.translate(cx, cy);

    // Outer mystical glow
    const glow = ctx.createRadialGradient(0, 0, ts * 0.08, 0, 0, ts * 0.56);
    glow.addColorStop(0, 'rgba(213, 0, 249, 0.55)');
    glow.addColorStop(0.55, 'rgba(136, 14, 79, 0.28)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, ts * 0.56, 0, Math.PI * 2);
    ctx.fill();

    // Vortex core
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, ts * 0.3, ts * 0.35, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#190826';
    ctx.fill();

    ctx.rotate(time * 2.2);
    for (let arm = 0; arm < 3; arm++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.strokeStyle = arm === 0 ? '#ff4081' : '#ba68c8';
      ctx.lineWidth = Math.max(1.6, ts * 0.045);
      ctx.beginPath();
      ctx.arc(ts * 0.07, 0, ts * 0.16, 0.2, Math.PI * 1.25);
      ctx.stroke();
    }
    ctx.restore();

    // Obsidian stone arch frame
    ctx.strokeStyle = '#2d2438';
    ctx.lineWidth = Math.max(4, ts * 0.14);
    ctx.beginPath();
    ctx.arc(0, ts * 0.04, ts * 0.36, Math.PI * 0.88, Math.PI * 2.12);
    ctx.stroke();

    ctx.strokeStyle = '#534366';
    ctx.lineWidth = Math.max(1.5, ts * 0.04);
    ctx.beginPath();
    ctx.arc(0, ts * 0.04, ts * 0.36, Math.PI * 0.92, Math.PI * 2.08);
    ctx.stroke();

    // Glowing crimson/violet rune stones around the arch
    for (let i = 0; i < 5; i++) {
      const a = Math.PI + (i / 4) * Math.PI;
      const rx = Math.cos(a) * ts * 0.36;
      const ry = Math.sin(a) * ts * 0.36 + ts * 0.04;
      const pulse = 0.65 + 0.35 * Math.sin(time * 4.5 + i);
      ctx.fillStyle = `rgba(255, 82, 165, ${pulse})`;
      ctx.beginPath();
      ctx.arc(rx, ry, Math.max(1.8, ts * 0.048), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawSpellkeepGate(
    ctx: CanvasRenderingContext2D,
    tile: GridCoord,
    lives: number,
    maxLives: number,
    time: number,
  ): void {
    const ts = this.tileSize;
    const cx = (tile.col + 0.5) * ts;
    const cy = (tile.row + 0.56) * ts;
    const flash = this.gateFlashTimer > 0;

    ctx.save();
    ctx.translate(cx, cy);

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.beginPath();
    ctx.ellipse(0, ts * 0.22, ts * 0.52, ts * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Main stone gatehouse wall
    ctx.fillStyle = '#7e8694';
    ctx.strokeStyle = '#363b45';
    ctx.lineWidth = Math.max(1.3, ts * 0.035);
    roundedRectPath(ctx, -ts * 0.46, -ts * 0.34, ts * 0.92, ts * 0.56, ts * 0.06);
    ctx.fill();
    ctx.stroke();

    // Twin flanking turrets with crenellations
    for (const side of [-1, 1]) {
      const tx = side * ts * 0.35;
      ctx.fillStyle = '#929ba8';
      roundedRectPath(ctx, tx - ts * 0.15, -ts * 0.46, ts * 0.3, ts * 0.66, ts * 0.04);
      ctx.fill();
      ctx.stroke();

      // Crenellations
      ctx.fillStyle = '#aab3c0';
      for (let b = -1; b <= 1; b += 2) {
        ctx.fillRect(tx + b * ts * 0.07 - ts * 0.04, -ts * 0.52, ts * 0.08, ts * 0.08);
      }

      // Fluttering royal sapphire-and-gold pennant
      const wave = Math.sin(time * 5.2 + side) * ts * 0.04;
      ctx.fillStyle = '#1e50a2';
      ctx.beginPath();
      ctx.moveTo(tx, -ts * 0.5);
      ctx.lineTo(tx + side * ts * 0.22, -ts * 0.45 + wave);
      ctx.lineTo(tx, -ts * 0.37);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f5cb5c';
      ctx.lineWidth = Math.max(1, ts * 0.024);
      ctx.stroke();

      // Flickering twin braziers
      const f = 0.8 + 0.25 * Math.sin(time * 13 + side * 2);
      ctx.fillStyle = '#3d332c';
      ctx.fillRect(tx - ts * 0.055, -ts * 0.05, ts * 0.11, ts * 0.07);
      ctx.fillStyle = '#ff8f00';
      ctx.beginPath();
      ctx.arc(tx, -ts * 0.08, ts * 0.065 * f, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff176';
      ctx.beginPath();
      ctx.arc(tx, -ts * 0.09, ts * 0.032 * f, 0, Math.PI * 2);
      ctx.fill();
    }

    // Arched portcullis opening
    ctx.fillStyle = '#1b1e26';
    ctx.beginPath();
    ctx.arc(0, -ts * 0.02, ts * 0.18, Math.PI, 0);
    ctx.lineTo(ts * 0.18, ts * 0.22);
    ctx.lineTo(-ts * 0.18, ts * 0.22);
    ctx.closePath();
    ctx.fill();

    // Iron portcullis grate bars
    ctx.strokeStyle = '#606978';
    ctx.lineWidth = Math.max(1, ts * 0.028);
    for (let x = -0.11; x <= 0.12; x += 0.075) {
      ctx.beginPath();
      ctx.moveTo(x * ts, -ts * 0.18);
      ctx.lineTo(x * ts, ts * 0.21);
      ctx.stroke();
    }
    for (let y = -0.06; y <= 0.15; y += 0.1) {
      ctx.beginPath();
      ctx.moveTo(-ts * 0.17, y * ts);
      ctx.lineTo(ts * 0.17, y * ts);
      ctx.stroke();
    }

    // Crown Ward Crystal (sapphire when healthy, crimson flash on life lost)
    const lowHp = lives <= Math.max(4, Math.floor(maxLives * 0.25));
    const pulse = 0.72 + 0.28 * Math.sin(time * (flash ? 24 : lowHp ? 8 : 3.2));
    const crystalCol = flash ? '#ff3d3d' : lowHp ? '#ff8a65' : '#4fc3f7';
    const crystalCore = flash ? '#ffebee' : '#e1f5fe';

    ctx.fillStyle = flash ? 'rgba(255, 61, 61, 0.45)' : 'rgba(79, 195, 247, 0.35)';
    ctx.beginPath();
    ctx.arc(0, -ts * 0.34, ts * 0.17 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = crystalCol;
    ctx.strokeStyle = '#ffd54f';
    ctx.lineWidth = Math.max(1.1, ts * 0.03);
    ctx.beginPath();
    ctx.moveTo(0, -ts * 0.47);
    ctx.lineTo(ts * 0.09, -ts * 0.34);
    ctx.lineTo(0, -ts * 0.21);
    ctx.lineTo(-ts * 0.09, -ts * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = crystalCore;
    ctx.beginPath();
    ctx.arc(-ts * 0.02, -ts * 0.37, ts * 0.028, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Ground Overlays (Placement Grid, Selection Range, Rally Point)
  // ---------------------------------------------------------------------------

  private drawGroundOverlays(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    overlay: RenderOverlayState,
    time: number,
  ): void {
    const ts = this.tileSize;

    // 1. Placement Mode buildable highlights + pulsing power nodes
    if (overlay.placementMode) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 0; c < GRID_COLS; c++) {
          if (!engine.canBuild(c, r)) continue;
          const node = engine.getSpecialNode(c, r);
          if (node) {
            const col =
              node.type === 'leyline'
                ? `rgba(195, 145, 255, ${0.24 + pulse * 0.22})`
                : node.type === 'watchrock'
                  ? `rgba(255, 213, 79, ${0.24 + pulse * 0.22})`
                  : `rgba(77, 224, 232, ${0.24 + pulse * 0.22})`;
            ctx.fillStyle = col;
            ctx.fillRect(c * ts + 2, r * ts + 2, ts - 4, ts - 4);
            ctx.strokeStyle =
              node.type === 'leyline' ? '#d1a8ff' : node.type === 'watchrock' ? '#ffe082' : '#80f0f7';
            ctx.lineWidth = 2;
            ctx.strokeRect(c * ts + 2, r * ts + 2, ts - 4, ts - 4);
          } else {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
            ctx.fillRect(c * ts + 1.5, r * ts + 1.5, ts - 3, ts - 3);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
            ctx.lineWidth = 1;
            ctx.strokeRect(c * ts + 1.5, r * ts + 1.5, ts - 3, ts - 3);
          }
        }
      }
    }

    // 2. Hover tile subtle corner brackets
    if (overlay.hoverTile && !overlay.activeSpell) {
      const { col, row } = overlay.hoverTile;
      if (col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS) {
        const x = col * ts;
        const y = row * ts;
        const m = ts * 0.22;
        ctx.strokeStyle = 'rgba(255, 245, 200, 0.48)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + m);
        ctx.lineTo(x + 2, y + 2);
        ctx.lineTo(x + m, y + 2);
        ctx.moveTo(x + ts - m, y + 2);
        ctx.lineTo(x + ts - 2, y + 2);
        ctx.lineTo(x + ts - 2, y + m);
        ctx.moveTo(x + 2, y + ts - m);
        ctx.lineTo(x + 2, y + ts - 2);
        ctx.lineTo(x + m, y + ts - 2);
        ctx.moveTo(x + ts - m, y + ts - 2);
        ctx.lineTo(x + ts - 2, y + ts - 2);
        ctx.lineTo(x + ts - 2, y + ts - m);
        ctx.stroke();
      }
    }

    // 3. Selected Tower range circle, Sun Forge aura grid, and Barracks rally flag
    if (overlay.selectedTowerId) {
      const tower = engine.getTowerById(overlay.selectedTowerId);
      if (tower) {
        const stats = engine.getEffectiveTowerStats(tower);
        const cx = (tower.col + 0.5) * ts;
        const cy = (tower.row + 0.5) * ts;

        // Sun Forge 8-neighbor aura highlight
        if (tower.type === 'sunforge') {
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dc === 0 && dr === 0) continue;
              const nc = tower.col + dc;
              const nr = tower.row + dr;
              if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
              ctx.fillStyle = 'rgba(255, 213, 79, 0.18)';
              ctx.fillRect(nc * ts + 2, nr * ts + 2, ts - 4, ts - 4);
              ctx.strokeStyle = 'rgba(255, 224, 130, 0.55)';
              ctx.lineWidth = 1.4;
              ctx.strokeRect(nc * ts + 2, nr * ts + 2, ts - 4, ts - 4);
            }
          }
        }

        // Range circle
        if (stats.range > 0) {
          const rPx = stats.range * ts;
          const ringCol =
            tower.type === 'frost'
              ? '#80deea'
              : tower.type === 'arcane'
                ? '#c3a6ff'
                : tower.type === 'sunforge'
                  ? '#ffe082'
                  : tower.type === 'barracks'
                    ? '#90caf9'
                    : '#fff3c4';

          ctx.save();
          ctx.fillStyle =
            tower.type === 'frost'
              ? 'rgba(79, 195, 247, 0.1)'
              : tower.type === 'arcane'
                ? 'rgba(156, 108, 255, 0.11)'
                : tower.type === 'sunforge'
                  ? 'rgba(255, 213, 79, 0.09)'
                  : 'rgba(255, 244, 196, 0.09)';
          ctx.beginPath();
          ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = ringCol;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([6, 5]);
          ctx.lineDashOffset = -time * 14;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        // Barracks dotted line + waving rally flag
        if (tower.type === 'barracks' && tower.rallyPoint) {
          const rx = tower.rallyPoint.x * ts;
          const ry = tower.rallyPoint.y * ts;
          ctx.save();
          ctx.strokeStyle = 'rgba(144, 202, 249, 0.8)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(rx, ry);
          ctx.stroke();
          ctx.setLineDash([]);

          // Rally flag pennant
          const wave = Math.sin(time * 6) * ts * 0.04;
          ctx.fillStyle = 'rgba(66, 165, 245, 0.25)';
          ctx.beginPath();
          ctx.arc(rx, ry, ts * 0.28, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#90caf9';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.strokeStyle = '#e0e0e0';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx, ry - ts * 0.42);
          ctx.stroke();

          ctx.fillStyle = '#42a5f5';
          ctx.beginPath();
          ctx.moveTo(rx, ry - ts * 0.42);
          ctx.lineTo(rx + ts * 0.26, ry - ts * 0.34 + wave);
          ctx.lineTo(rx, ry - ts * 0.24);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // 4. Rally Select Mode: pulsing golden chevrons on all valid road tiles
    if (overlay.rallySelectTowerId) {
      const validTiles = engine.getValidRallyTiles(overlay.rallySelectTowerId);
      const bob = Math.sin(time * 6.5) * ts * 0.06;
      const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);
      for (const tile of validTiles) {
        const cx = (tile.col + 0.5) * ts;
        const cy = (tile.row + 0.5) * ts;
        ctx.save();
        ctx.fillStyle = `rgba(255, 213, 79, ${0.22 + pulse * 0.16})`;
        ctx.beginPath();
        ctx.arc(cx, cy, ts * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffe082';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Downward golden chevron
        ctx.strokeStyle = '#fff8e1';
        ctx.lineWidth = Math.max(2, ts * 0.065);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - ts * 0.14, cy - ts * 0.14 + bob);
        ctx.lineTo(cx, cy + ts * 0.02 + bob);
        ctx.lineTo(cx + ts * 0.14, cy - ts * 0.14 + bob);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawPlacementPreview(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    towerType: TowerType,
    tile: GridCoord,
    time: number,
  ): void {
    const ts = this.tileSize;
    const canBuild = engine.canBuild(tile.col, tile.row);
    const canAfford = engine.gold >= engine.getBuildCost(towerType);
    const valid = canBuild && canAfford;

    const cx = (tile.col + 0.5) * ts;
    const cy = (tile.row + 0.5) * ts;
    const def = TOWERS[towerType];
    const baseRange = def.lv1.range;
    const node = engine.getSpecialNode(tile.col, tile.row);
    const blessedMult = engine.hasDecree('blessed_ground') ? 1.5 : 1.0;
    const previewRange =
      baseRange *
      (node?.type === 'leyline' ? 1 + 0.25 * blessedMult : 1) *
      (engine.hasDecree('eagle_eye') ? 1.15 : 1);

    // Tile base indicator
    ctx.save();
    ctx.fillStyle = valid ? 'rgba(116, 224, 130, 0.28)' : 'rgba(255, 82, 82, 0.34)';
    ctx.fillRect(tile.col * ts + 2, tile.row * ts + 2, ts - 4, ts - 4);
    ctx.strokeStyle = valid ? '#8cf09b' : '#ff6b6b';
    ctx.lineWidth = 2;
    ctx.strokeRect(tile.col * ts + 2, tile.row * ts + 2, ts - 4, ts - 4);

    // Sun Forge 8-neighbor aura preview
    if (towerType === 'sunforge') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dc === 0 && dr === 0) continue;
          const nc = tile.col + dc;
          const nr = tile.row + dr;
          if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
          ctx.fillStyle = valid ? 'rgba(255, 213, 79, 0.2)' : 'rgba(255, 82, 82, 0.14)';
          ctx.fillRect(nc * ts + 2, nr * ts + 2, ts - 4, ts - 4);
        }
      }
    }

    // Range preview ring
    if (previewRange > 0) {
      ctx.fillStyle = valid ? 'rgba(255, 245, 190, 0.1)' : 'rgba(255, 82, 82, 0.12)';
      ctx.beginPath();
      ctx.arc(cx, cy, previewRange * ts, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = valid ? 'rgba(255, 240, 170, 0.85)' : 'rgba(255, 105, 105, 0.85)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = -time * 16;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // Ghost tower silhouette
    const ghost: TowerInstance = {
      id: '__preview__',
      type: towerType,
      col: tile.col,
      row: tile.row,
      level: 1,
      branch: null,
      targetPriority: 'first',
      totalInvestedGold: 0,
      cooldown: 0,
      specialCooldown: 0,
      aimAngle: -Math.PI / 4,
      lastShotTime: -10,
      kills: 0,
      totalDamage: 0,
      scorchedTimer: 0,
      rallyPoint: null,
      rallyTile: null,
    };
    this.drawTower(ctx, ghost, engine, false, time, valid ? 0.72 : 0.42);

    // Special Power Node Bonus Pill Badge
    if (node && canBuild) {
      const label =
        node.type === 'leyline'
          ? 'LEYLINE +25% RNG +20% SPD'
          : node.type === 'watchrock'
            ? 'WATCHROCK +25% DMG +15% CRIT'
            : 'WELLSPRING +15g/WAVE';
      const accent =
        node.type === 'leyline' ? '#d1a8ff' : node.type === 'watchrock' ? '#ffe082' : '#80f0f7';

      ctx.save();
      const fontSize = Math.max(9, Math.round(ts * 0.24));
      ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
      const textW = ctx.measureText(label).width;
      const padX = 7;
      const boxW = textW + padX * 2;
      const boxH = fontSize + 8;
      const bx = clamp(cx - boxW / 2, 4, this.boardWidth - boxW - 4);
      const by = Math.max(4, tile.row * ts - boxH - 4);

      roundedRectPath(ctx, bx, by, boxW, boxH, 5);
      ctx.fillStyle = 'rgba(15, 18, 28, 0.9)';
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + boxW / 2, by + boxH / 2 + 0.5);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // Towers (6 Types × Lv1 / Lv2 / Lv3A / Lv3B)
  // ---------------------------------------------------------------------------

  private drawTower(
    ctx: CanvasRenderingContext2D,
    tower: TowerInstance,
    engine: GameEngine,
    isSelected: boolean,
    time: number,
    alpha: number,
  ): void {
    const ts = this.tileSize;
    const cx = (tower.col + 0.5) * ts;
    const cy = (tower.row + 0.5) * ts;
    const recoil = clamp(1 - (engine.totalTime - tower.lastShotTime) / 0.18, 0, 1);
    const lv = tower.level;
    const br: TowerBranch | null = tower.branch;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);

    // Selection glow ring
    if (isSelected) {
      const pulse = 0.72 + 0.28 * Math.sin(time * 5.2);
      ctx.strokeStyle = `rgba(255, 224, 130, ${pulse})`;
      ctx.lineWidth = Math.max(2.2, ts * 0.065);
      ctx.beginPath();
      ctx.arc(0, ts * 0.04, ts * 0.47, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Sun Forge aura shimmer if buffed by an adjacent Sun Forge
    if (tower.type !== 'sunforge' && tower.id !== '__preview__') {
      const buffed = engine.towers.some(
        (other) =>
          other.type === 'sunforge' &&
          other.scorchedTimer <= 0 &&
          Math.abs(other.col - tower.col) <= 1 &&
          Math.abs(other.row - tower.row) <= 1,
      );
      if (buffed) {
        ctx.strokeStyle = `rgba(255, 215, 90, ${0.35 + 0.2 * Math.sin(time * 4 + tower.col)})`;
        ctx.lineWidth = Math.max(1.4, ts * 0.04);
        ctx.beginPath();
        ctx.ellipse(0, ts * 0.14, ts * 0.42, ts * 0.28, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Soft contact ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, ts * 0.22, ts * 0.4, ts * 0.23, 0, 0, Math.PI * 2);
    ctx.fill();

    switch (tower.type) {
      case 'watchtower':
        this.drawWatchtower(ctx, ts, lv, br, tower.aimAngle, recoil);
        break;
      case 'arcane':
        this.drawArcaneSpire(ctx, ts, lv, br, recoil, time);
        break;
      case 'bombard':
        this.drawBombard(ctx, ts, lv, br, tower.aimAngle, recoil, time);
        break;
      case 'frost':
        this.drawFrostObelisk(ctx, ts, lv, br, tower.specialCooldown, recoil, time);
        break;
      case 'barracks':
        this.drawBarracks(ctx, ts, lv, br, time);
        break;
      case 'sunforge':
        this.drawSunForge(ctx, ts, lv, br, tower.aimAngle, recoil, time);
        break;
    }

    // Level star/gem pips at base front
    if (tower.id !== '__preview__') {
      const pipCount = lv;
      const pipCol =
        lv === 3 ? (br === 'B' ? '#ff9e80' : '#80f0ff') : lv === 2 ? '#ffe082' : '#e6dcc8';
      const spacing = ts * 0.15;
      const startX = -((pipCount - 1) * spacing) / 2;
      for (let i = 0; i < pipCount; i++) {
        ctx.fillStyle = '#1b1d24';
        ctx.beginPath();
        ctx.arc(startX + i * spacing, ts * 0.34, ts * 0.068, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pipCol;
        ctx.beginPath();
        ctx.arc(startX + i * spacing, ts * 0.34, ts * 0.046, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Scorched fire overlay (Ignis Rex dragon breath debuff)
    if (tower.scorchedTimer > 0) {
      ctx.fillStyle = 'rgba(255, 87, 34, 0.32)';
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.42, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 4; i++) {
        const a = time * 5 + i * 1.57;
        const fx = Math.cos(a) * ts * 0.2;
        const fy = Math.sin(a) * ts * 0.14 - ts * 0.06;
        const fh = ts * (0.16 + 0.07 * Math.sin(time * 14 + i));
        ctx.fillStyle = i % 2 === 0 ? '#ff6d00' : '#ffd740';
        ctx.beginPath();
        ctx.moveTo(fx - ts * 0.07, fy + ts * 0.05);
        ctx.quadraticCurveTo(fx, fy - fh, fx + ts * 0.07, fy + ts * 0.05);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawWatchtower(
    ctx: CanvasRenderingContext2D,
    ts: number,
    lv: 1 | 2 | 3,
    br: TowerBranch | null,
    aimAngle: number,
    recoil: number,
  ): void {
    const isLongbow = lv === 3 && br === 'A';
    const isCrossbow = lv === 3 && br === 'B';

    // Stone plinth
    ctx.fillStyle = isCrossbow ? '#606875' : isLongbow ? '#c7beaa' : '#8d877a';
    ctx.strokeStyle = '#2d2924';
    ctx.lineWidth = Math.max(1.2, ts * 0.035);
    roundedRectPath(ctx, -ts * 0.32, -ts * 0.14, ts * 0.64, ts * 0.44, ts * 0.08);
    ctx.fill();
    ctx.stroke();

    // Timber / Masonry upper tower body
    ctx.fillStyle = isLongbow
      ? '#497d42'
      : isCrossbow
        ? '#8f3030'
        : lv === 2
          ? '#a66b38'
          : '#c28347';
    roundedRectPath(ctx, -ts * 0.26, -ts * 0.3, ts * 0.52, ts * 0.36, ts * 0.07);
    ctx.fill();
    ctx.stroke();

    // Battlement / Canopy trim
    if (isLongbow) {
      // Pointed elven emerald hood trim with gold band
      ctx.fillStyle = '#2e5c2b';
      ctx.beginPath();
      ctx.moveTo(0, -ts * 0.48);
      ctx.lineTo(ts * 0.3, -ts * 0.22);
      ctx.lineTo(-ts * 0.3, -ts * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f2cc6b';
      ctx.lineWidth = Math.max(1.2, ts * 0.032);
      ctx.stroke();
    } else if (isCrossbow) {
      // Heavy iron-riveted parapet
      ctx.fillStyle = '#48505c';
      ctx.fillRect(-ts * 0.3, -ts * 0.34, ts * 0.6, ts * 0.1);
      ctx.strokeRect(-ts * 0.3, -ts * 0.34, ts * 0.6, ts * 0.1);
    } else if (lv >= 2) {
      // Crenellations
      ctx.fillStyle = '#d4c8b0';
      for (let i = -1; i <= 1; i++) {
        ctx.fillRect(i * ts * 0.16 - ts * 0.055, -ts * 0.36, ts * 0.11, ts * 0.08);
      }
    }

    // Rotating Bow / Arbalest Turret
    ctx.save();
    ctx.translate(0, -ts * 0.14);
    ctx.rotate(aimAngle);
    const kick = -recoil * ts * 0.08;
    ctx.translate(kick, 0);

    if (isCrossbow) {
      // Twin-limbed heavy steel arbalest
      ctx.strokeStyle = '#dce6f2';
      ctx.lineWidth = Math.max(2.2, ts * 0.068);
      ctx.beginPath();
      ctx.moveTo(ts * 0.08, -ts * 0.22);
      ctx.quadraticCurveTo(ts * 0.2, 0, ts * 0.08, ts * 0.22);
      ctx.stroke();
      ctx.strokeStyle = '#4a3525';
      ctx.lineWidth = Math.max(2.4, ts * 0.075);
      ctx.beginPath();
      ctx.moveTo(-ts * 0.14, 0);
      ctx.lineTo(ts * 0.28, 0);
      ctx.stroke();
      // Gleaming bolt tip
      ctx.fillStyle = '#ffd54f';
      ctx.beginPath();
      ctx.moveTo(ts * 0.34, 0);
      ctx.lineTo(ts * 0.22, -ts * 0.06);
      ctx.lineTo(ts * 0.22, ts * 0.06);
      ctx.closePath();
      ctx.fill();
    } else {
      // Recurve bow / Venom Longbow
      ctx.strokeStyle = isLongbow ? '#f3d27a' : '#5e3c22';
      ctx.lineWidth = Math.max(2, ts * 0.058);
      ctx.beginPath();
      ctx.arc(0, 0, ts * (isLongbow ? 0.24 : 0.19), -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();

      // Bowstring
      ctx.strokeStyle = 'rgba(255, 250, 230, 0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ts * 0.04, -ts * 0.18);
      ctx.lineTo(-ts * 0.08, 0);
      ctx.lineTo(ts * 0.04, ts * 0.18);
      ctx.stroke();

      // Loaded arrow
      ctx.strokeStyle = isLongbow ? '#76ff03' : '#f5e6c8';
      ctx.lineWidth = Math.max(1.5, ts * 0.042);
      ctx.beginPath();
      ctx.moveTo(-ts * 0.08, 0);
      ctx.lineTo(ts * (isLongbow ? 0.3 : 0.24), 0);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawArcaneSpire(
    ctx: CanvasRenderingContext2D,
    ts: number,
    lv: 1 | 2 | 3,
    br: TowerBranch | null,
    recoil: number,
    time: number,
  ): void {
    const isStorm = lv === 3 && br === 'A';
    const isHexer = lv === 3 && br === 'B';
    const bob = Math.sin(time * 3.8) * ts * 0.04;

    // Carved stepped spire pedestal
    ctx.fillStyle = isHexer ? '#2d223d' : isStorm ? '#3f446b' : '#4a4361';
    ctx.strokeStyle = '#1e192b';
    ctx.lineWidth = Math.max(1.2, ts * 0.035);
    ctx.beginPath();
    ctx.moveTo(-ts * 0.32, ts * 0.28);
    ctx.lineTo(-ts * 0.2, -ts * 0.18);
    ctx.lineTo(ts * 0.2, -ts * 0.18);
    ctx.lineTo(ts * 0.32, ts * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Vertical runic inlay stripe
    ctx.fillStyle = isStorm ? '#80d8ff' : isHexer ? '#ea80fc' : '#b388ff';
    ctx.globalAlpha = 0.78;
    ctx.fillRect(-ts * 0.04, -ts * 0.12, ts * 0.08, ts * 0.32);
    ctx.globalAlpha = 1;

    if (isStorm) {
      // Twin copper-gold Tesla coils flanking a crackling storm orb
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#c88c42';
        ctx.strokeStyle = '#3d2814';
        ctx.lineWidth = Math.max(1, ts * 0.03);
        roundedRectPath(ctx, side * ts * 0.2 - ts * 0.055, -ts * 0.34, ts * 0.11, ts * 0.36, ts * 0.03);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#80d8ff';
        ctx.beginPath();
        ctx.arc(side * ts * 0.2, -ts * 0.35, ts * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
      // Crackling energy arc between coils
      ctx.strokeStyle = '#e0f7fa';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-ts * 0.2, -ts * 0.35);
      ctx.lineTo(0, -ts * 0.32 + Math.sin(time * 24) * ts * 0.06);
      ctx.lineTo(ts * 0.2, -ts * 0.35);
      ctx.stroke();
    } else if (isHexer) {
      // Rotating magenta-violet chronomancy halo
      ctx.save();
      ctx.translate(0, -ts * 0.28 + bob);
      ctx.rotate(time * 1.9);
      ctx.strokeStyle = '#e040fb';
      ctx.lineWidth = Math.max(1.5, ts * 0.042);
      ctx.setLineDash([ts * 0.12, ts * 0.07]);
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    } else if (lv >= 2) {
      // Orbiting golden runic ring
      ctx.save();
      ctx.translate(0, -ts * 0.22);
      ctx.strokeStyle = '#f2c96b';
      ctx.lineWidth = Math.max(1.4, ts * 0.038);
      ctx.beginPath();
      ctx.ellipse(0, 0, ts * 0.26, ts * 0.09, Math.sin(time * 1.5) * 0.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Hovering Arcane Crystal / Storm Orb
    const scale = 1 + recoil * 0.24;
    ctx.save();
    ctx.translate(0, -ts * 0.28 + bob);
    ctx.scale(scale, scale);

    // Aura halo
    ctx.fillStyle = isStorm
      ? 'rgba(128, 216, 255, 0.38)'
      : isHexer
        ? 'rgba(234, 128, 252, 0.38)'
        : 'rgba(179, 136, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(0, 0, ts * 0.21, 0, Math.PI * 2);
    ctx.fill();

    if (isStorm) {
      ctx.fillStyle = '#7c4dff';
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f7fa';
      ctx.beginPath();
      ctx.arc(-ts * 0.03, -ts * 0.03, ts * 0.06, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = isHexer ? '#d500f9' : '#9c6cff';
      ctx.strokeStyle = '#efe5ff';
      ctx.lineWidth = Math.max(1, ts * 0.03);
      ctx.beginPath();
      ctx.moveTo(0, -ts * 0.19);
      ctx.lineTo(ts * 0.12, 0);
      ctx.lineTo(0, ts * 0.16);
      ctx.lineTo(-ts * 0.12, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (isHexer) {
        // Eldritch eye slit
        ctx.fillStyle = '#fff59d';
        ctx.beginPath();
        ctx.ellipse(0, 0, ts * 0.055, ts * 0.03, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawBombard(
    ctx: CanvasRenderingContext2D,
    ts: number,
    lv: 1 | 2 | 3,
    br: TowerBranch | null,
    aimAngle: number,
    recoil: number,
    time: number,
  ): void {
    const isDragon = lv === 3 && br === 'A';
    const isThunder = lv === 3 && br === 'B';

    // Wide fortified circular stone bastion
    ctx.fillStyle = isDragon ? '#59332d' : isThunder ? '#4d5b6e' : '#6c6864';
    ctx.strokeStyle = '#262320';
    ctx.lineWidth = Math.max(1.4, ts * 0.04);
    ctx.beginPath();
    ctx.arc(0, ts * 0.04, ts * 0.37, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner stone rim
    ctx.fillStyle = isDragon ? '#8c3b2b' : isThunder ? '#697b91' : '#8a8279';
    ctx.beginPath();
    ctx.arc(0, ts * 0.01, ts * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Magma glow vents on Dragonfire Mortar
    if (isDragon) {
      const glow = 0.65 + 0.35 * Math.sin(time * 7);
      ctx.strokeStyle = `rgba(255, 138, 0, ${glow})`;
      ctx.lineWidth = Math.max(2, ts * 0.05);
      ctx.beginPath();
      ctx.arc(0, ts * 0.01, ts * 0.28, 0, Math.PI * 2);
      ctx.stroke();
    } else if (isThunder) {
      // Storm-blue capacitor ring
      ctx.strokeStyle = '#81d4fa';
      ctx.lineWidth = Math.max(1.8, ts * 0.045);
      ctx.beginPath();
      ctx.arc(0, ts * 0.01, ts * 0.29, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Rotating heavy mortar barrel
    ctx.save();
    ctx.translate(0, -ts * 0.02);
    ctx.rotate(aimAngle);
    const kick = -recoil * ts * 0.13;
    ctx.translate(kick, 0);

    const barrelW = ts * (lv === 3 ? 0.44 : lv === 2 ? 0.39 : 0.34);
    const barrelH = ts * (lv === 3 ? 0.27 : lv === 2 ? 0.23 : 0.2);

    ctx.fillStyle = isDragon ? '#3b2420' : isThunder ? '#2c3747' : '#31343a';
    ctx.strokeStyle = '#141518';
    ctx.lineWidth = Math.max(1.2, ts * 0.032);
    roundedRectPath(ctx, -ts * 0.12, -barrelH / 2, barrelW, barrelH, ts * 0.05);
    ctx.fill();
    ctx.stroke();

    // Decorative bronze / steel / glowing barrel band
    ctx.fillStyle = isDragon ? '#ff9100' : isThunder ? '#4fc3f7' : lv >= 2 ? '#d9a441' : '#858b94';
    ctx.fillRect(barrelW - ts * 0.21, -barrelH / 2 - 1, ts * 0.075, barrelH + 2);

    // Muzzle mouth
    ctx.fillStyle = isDragon ? '#ff5722' : isThunder ? '#b3e5fc' : '#181a1f';
    ctx.beginPath();
    ctx.ellipse(barrelW - ts * 0.12, 0, ts * 0.045, barrelH * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawFrostObelisk(
    ctx: CanvasRenderingContext2D,
    ts: number,
    lv: 1 | 2 | 3,
    br: TowerBranch | null,
    specialCooldown: number,
    recoil: number,
    time: number,
  ): void {
    const isGlacier = lv === 3 && br === 'A';
    const isRime = lv === 3 && br === 'B';

    // Frosted stone pedestal
    ctx.fillStyle = isRime ? '#2c4a61' : '#6f8ea3';
    ctx.strokeStyle = '#253947';
    ctx.lineWidth = Math.max(1.2, ts * 0.035);
    ctx.beginPath();
    ctx.arc(0, ts * 0.12, ts * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (isGlacier) {
      // Pulsing cryo-nova readiness halo
      const readyPulse = specialCooldown <= 0.6 ? 0.65 + 0.35 * Math.sin(time * 10) : 0.28;
      ctx.fillStyle = `rgba(128, 222, 234, ${readyPulse * 0.45})`;
      ctx.beginPath();
      ctx.arc(0, -ts * 0.08, ts * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tall faceted ice obelisk / prism
    const scale = 1 + recoil * 0.14;
    ctx.save();
    ctx.scale(scale, scale);

    ctx.fillStyle = isRime ? '#00acc1' : isGlacier ? '#80deea' : '#4fc3f7';
    ctx.strokeStyle = '#e1f5fe';
    ctx.lineWidth = Math.max(1.2, ts * 0.032);
    ctx.beginPath();
    ctx.moveTo(0, -ts * (lv === 3 ? 0.48 : lv === 2 ? 0.43 : 0.38));
    ctx.lineTo(ts * 0.21, -ts * 0.08);
    ctx.lineTo(ts * 0.16, ts * 0.22);
    ctx.lineTo(-ts * 0.16, ts * 0.22);
    ctx.lineTo(-ts * 0.21, -ts * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bright icy specular left facet
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.beginPath();
    ctx.moveTo(0, -ts * (lv === 3 ? 0.45 : 0.36));
    ctx.lineTo(-ts * 0.18, -ts * 0.08);
    ctx.lineTo(0, ts * 0.18);
    ctx.closePath();
    ctx.fill();

    // Side crystalline fins for Lv2+
    if (lv >= 2) {
      for (const side of [-1, 1]) {
        ctx.fillStyle = isRime ? '#26c6da' : '#b3e5fc';
        ctx.beginPath();
        ctx.moveTo(side * ts * 0.28, -ts * 0.18);
        ctx.lineTo(side * ts * 0.18, ts * 0.14);
        ctx.lineTo(side * ts * 0.33, ts * 0.1);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();

    // Orbiting ice shards for Lv2+
    if (lv >= 2) {
      const shardCount = lv === 3 ? 3 : 2;
      for (let i = 0; i < shardCount; i++) {
        const a = time * (isRime ? 2.8 : 1.9) + (i * Math.PI * 2) / shardCount;
        const sx = Math.cos(a) * ts * 0.34;
        const sy = Math.sin(a) * ts * 0.14 - ts * 0.12;
        ctx.fillStyle = isRime ? '#84ffff' : '#e1f5fe';
        ctx.beginPath();
        ctx.moveTo(sx, sy - ts * 0.07);
        ctx.lineTo(sx + ts * 0.045, sy);
        ctx.lineTo(sx, sy + ts * 0.07);
        ctx.lineTo(sx - ts * 0.045, sy);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private drawBarracks(
    ctx: CanvasRenderingContext2D,
    ts: number,
    lv: 1 | 2 | 3,
    br: TowerBranch | null,
    time: number,
  ): void {
    const isPaladin = lv === 3 && br === 'A';
    const isSpellblade = lv === 3 && br === 'B';

    // Keep walls
    ctx.fillStyle = isPaladin ? '#ece8dc' : isSpellblade ? '#3c4566' : '#8a919e';
    ctx.strokeStyle = '#272c36';
    ctx.lineWidth = Math.max(1.2, ts * 0.035);
    roundedRectPath(ctx, -ts * 0.35, -ts * 0.16, ts * 0.7, ts * 0.44, ts * 0.06);
    ctx.fill();
    ctx.stroke();

    // Pitched roof
    ctx.fillStyle = isPaladin
      ? '#d9a432'
      : isSpellblade
        ? '#3949ab'
        : lv === 2
          ? '#2e598c'
          : '#4672a6';
    ctx.beginPath();
    ctx.moveTo(0, -ts * (lv === 3 ? 0.46 : 0.39));
    ctx.lineTo(ts * 0.4, -ts * 0.12);
    ctx.lineTo(-ts * 0.4, -ts * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Arched doorway
    ctx.fillStyle = '#21252e';
    ctx.beginPath();
    ctx.arc(0, ts * 0.12, ts * 0.12, Math.PI, 0);
    ctx.lineTo(ts * 0.12, ts * 0.27);
    ctx.lineTo(-ts * 0.12, ts * 0.27);
    ctx.closePath();
    ctx.fill();

    // Roof Emblem (Shield / Sunburst / Rune Blade)
    if (isPaladin) {
      ctx.fillStyle = '#fff59d';
      ctx.beginPath();
      ctx.arc(0, -ts * 0.22, ts * 0.08, 0, Math.PI * 2);
      ctx.fill();
    } else if (isSpellblade) {
      ctx.strokeStyle = '#80f0ff';
      ctx.lineWidth = Math.max(1.6, ts * 0.045);
      ctx.beginPath();
      ctx.moveTo(0, -ts * 0.31);
      ctx.lineTo(0, -ts * 0.15);
      ctx.moveTo(-ts * 0.06, -ts * 0.2);
      ctx.lineTo(ts * 0.06, -ts * 0.2);
      ctx.stroke();
    }

    // Waving banner pennant at apex
    const wave = Math.sin(time * 5.6) * ts * 0.04;
    ctx.strokeStyle = '#e0d6c2';
    ctx.lineWidth = Math.max(1.2, ts * 0.032);
    ctx.beginPath();
    ctx.moveTo(0, -ts * (lv === 3 ? 0.44 : 0.37));
    ctx.lineTo(0, -ts * (lv === 3 ? 0.57 : 0.5));
    ctx.stroke();

    ctx.fillStyle = isPaladin ? '#ffd54f' : isSpellblade ? '#4fc3f7' : '#64b5f6';
    ctx.beginPath();
    ctx.moveTo(0, -ts * (lv === 3 ? 0.57 : 0.5));
    ctx.lineTo(ts * 0.22, -ts * (lv === 3 ? 0.52 : 0.45) + wave);
    ctx.lineTo(0, -ts * (lv === 3 ? 0.46 : 0.4));
    ctx.closePath();
    ctx.fill();
  }

  private drawSunForge(
    ctx: CanvasRenderingContext2D,
    ts: number,
    lv: 1 | 2 | 3,
    br: TowerBranch | null,
    aimAngle: number,
    recoil: number,
    time: number,
  ): void {
    const isSanctum = lv === 3 && br === 'A';
    const isTreasury = lv === 3 && br === 'B';

    // Subtle pulsing solar aura ring at base
    const pulse = 0.45 + 0.3 * Math.sin(time * 3.4);
    ctx.strokeStyle = `rgba(255, 213, 79, ${pulse})`;
    ctx.lineWidth = Math.max(1.5, ts * 0.04);
    ctx.beginPath();
    ctx.arc(0, ts * 0.04, ts * (0.4 + 0.03 * Math.sin(time * 3.4)), 0, Math.PI * 2);
    ctx.stroke();

    // Sandstone / Gilded octagonal pavilion base
    ctx.fillStyle = isTreasury ? '#c49022' : isSanctum ? '#e0cca1' : '#a8834a';
    ctx.strokeStyle = '#4a3519';
    ctx.lineWidth = Math.max(1.3, ts * 0.035);
    ctx.beginPath();
    ctx.arc(0, ts * 0.04, ts * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (isTreasury) {
      // Opulent domed golden vault + gleaming emerald jewel & coins
      ctx.fillStyle = '#ffca28';
      ctx.beginPath();
      ctx.arc(0, -ts * 0.05, ts * 0.25, Math.PI, 0);
      ctx.lineTo(ts * 0.25, ts * 0.14);
      ctx.lineTo(-ts * 0.25, ts * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sparkling emerald vault gem
      ctx.fillStyle = '#00e676';
      ctx.beginPath();
      ctx.moveTo(0, -ts * 0.36);
      ctx.lineTo(ts * 0.09, -ts * 0.25);
      ctx.lineTo(0, -ts * 0.14);
      ctx.lineTo(-ts * 0.09, -ts * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fff8e1';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (isSanctum) {
      // Warbanner Sanctum: white-gold sun temple + radiant aiming sun-disc
      ctx.fillStyle = '#d32f2f';
      ctx.fillRect(-ts * 0.28, -ts * 0.16, ts * 0.1, ts * 0.34);
      ctx.fillRect(ts * 0.18, -ts * 0.16, ts * 0.1, ts * 0.34);

      ctx.save();
      ctx.translate(0, -ts * 0.16);
      ctx.rotate(time * 1.4);
      ctx.fillStyle = '#ffd54f';
      for (let i = 0; i < 8; i++) {
        ctx.rotate(Math.PI / 4);
        ctx.beginPath();
        ctx.moveTo(ts * 0.14, -ts * 0.04);
        ctx.lineTo(ts * (0.24 + recoil * 0.08), 0);
        ctx.lineTo(ts * 0.14, ts * 0.04);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Core sun orb with subtle aim glint
      ctx.fillStyle = '#fff59d';
      ctx.beginPath();
      ctx.arc(
        Math.cos(aimAngle) * ts * 0.04,
        -ts * 0.16 + Math.sin(aimAngle) * ts * 0.04,
        ts * (0.14 + recoil * 0.04),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    } else {
      // Sun Forge / Solar Foundry: glowing anvil brazier & rotating sun gear (Lv2)
      if (lv >= 2) {
        ctx.save();
        ctx.translate(0, -ts * 0.06);
        ctx.rotate(time * 0.9);
        ctx.strokeStyle = '#ffe082';
        ctx.lineWidth = Math.max(1.5, ts * 0.04);
        ctx.setLineDash([ts * 0.09, ts * 0.07]);
        ctx.beginPath();
        ctx.arc(0, 0, ts * 0.24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Brazier core flame
      const f = 0.88 + 0.15 * Math.sin(time * 9);
      ctx.fillStyle = '#ff8f00';
      ctx.beginPath();
      ctx.arc(0, -ts * 0.06, ts * 0.17 * f, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff59d';
      ctx.beginPath();
      ctx.arc(0, -ts * 0.08, ts * 0.095 * f, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---------------------------------------------------------------------------
  // Knights (Footmen, Paladins, Spellblades, Spectral Vanguard)
  // ---------------------------------------------------------------------------

  private drawKnight(ctx: CanvasRenderingContext2D, knight: KnightUnit, time: number): void {
    const ts = this.tileSize;
    const x = knight.x * ts;
    const y = knight.y * ts;
    const isPaladin = knight.auraDps > 0;
    const isSpellblade = knight.magicCleave;
    const isVanguard = knight.isVanguard;
    const lunge = knight.attackAnimTimer > 0 ? Math.sin((knight.attackAnimTimer / 0.22) * Math.PI) : 0;

    ctx.save();
    ctx.translate(x + knight.facing * lunge * ts * 0.12, y);
    if (isVanguard) {
      ctx.globalAlpha = 0.82 + 0.12 * Math.sin(time * 6);
    }

    // Paladin radiant aura ring
    if (isPaladin) {
      ctx.strokeStyle = `rgba(255, 224, 130, ${0.32 + 0.18 * Math.sin(time * 4.5)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, ts * 0.08, ts * 0.34, ts * 0.2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ground shadow
    ctx.fillStyle = isVanguard ? 'rgba(121, 134, 203, 0.35)' : 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, ts * 0.14, ts * 0.17, ts * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body / Cloak
    ctx.fillStyle = isVanguard
      ? '#7986cb'
      : isPaladin
        ? '#f5f0dc'
        : isSpellblade
          ? '#3949ab'
          : '#4973a8';
    ctx.strokeStyle = '#1b202b';
    ctx.lineWidth = Math.max(1, ts * 0.028);
    roundedRectPath(ctx, -ts * 0.11, -ts * 0.08, ts * 0.22, ts * 0.22, ts * 0.06);
    ctx.fill();
    ctx.stroke();

    // Helmet
    ctx.fillStyle = isVanguard ? '#c5cae9' : isPaladin ? '#ffd54f' : '#cfd8dc';
    ctx.beginPath();
    ctx.arc(0, -ts * 0.13, ts * 0.105, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Visor slit
    ctx.fillStyle = isVanguard ? '#e8eaf6' : '#263238';
    ctx.fillRect(-ts * 0.055, -ts * 0.14, ts * 0.11, ts * 0.032);

    // Shield (left/back side)
    ctx.fillStyle = isVanguard
      ? '#9fa8da'
      : isPaladin
        ? '#ffca28'
        : isSpellblade
          ? '#4dd0e1'
          : '#2b5ea8';
    ctx.beginPath();
    ctx.ellipse(-knight.facing * ts * 0.11, ts * 0.02, ts * 0.065, ts * 0.095, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sword / Arcane Blade / Halberd
    ctx.save();
    ctx.translate(knight.facing * ts * 0.11, ts * 0.01);
    ctx.rotate(knight.facing * (-0.4 + lunge * 1.15));
    ctx.strokeStyle = isSpellblade ? '#80f0ff' : isVanguard ? '#e8eaf6' : '#eceff1';
    ctx.lineWidth = Math.max(1.8, ts * 0.048);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -ts * (isVanguard ? 0.28 : 0.22));
    ctx.stroke();
    ctx.restore();

    // Brief hit flash
    if (knight.hitFlashTimer > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(0, -ts * 0.02, ts * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mini HP bar (if damaged or Vanguard showing lifetime bar)
    if (knight.hp < knight.maxHp || isVanguard) {
      const bw = ts * 0.42;
      const bh = Math.max(3, ts * 0.075);
      const bx = -bw / 2;
      const by = -ts * 0.34;
      ctx.fillStyle = 'rgba(15, 18, 25, 0.8)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = isVanguard ? '#9fa8da' : '#69f0ae';
      ctx.fillRect(bx, by, bw * clamp(knight.hp / Math.max(1, knight.maxHp), 0, 1), bh);
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Enemies (All 16 Types + Status Overlays + Boss Health Bars)
  // ---------------------------------------------------------------------------

  private drawEnemy(ctx: CanvasRenderingContext2D, e: EnemyInstance, totalTime: number): void {
    const ts = this.tileSize;
    const x = e.x * ts;
    const y = e.y * ts;
    const r = e.radius * ts;
    const moving = e.freezeTimer <= 0 && e.stunTimer <= 0 && !e.engagedKnightId;
    const walkCycle = moving ? totalTime * (4.5 + e.baseSpeed * 2.5) + e.dist * 3.0 : 0;
    const bob = moving ? Math.abs(Math.sin(walkCycle)) * ts * (e.isBoss ? 0.05 : 0.045) : 0;
    const flyHeight = e.isFlying
      ? ts * (e.isBoss ? 0.42 : 0.3) + Math.sin(totalTime * 6 + e.dist) * ts * 0.045
      : 0;

    ctx.save();
    ctx.translate(x, y);

    // Ground contact shadow (stays on road under flying units!)
    ctx.fillStyle = e.isFlying ? 'rgba(0, 0, 0, 0.26)' : 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(
      0,
      r * 0.46,
      r * (e.isFlying ? 0.92 : 0.88),
      r * (e.isFlying ? 0.42 : 0.48),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Warcry speed frenzy trail ring
    if (e.speedBuffTimer > 0) {
      ctx.strokeStyle = 'rgba(255, 112, 67, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.36, r * 1.12, r * 0.58, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Lift entity by bob + flight altitude
    ctx.save();
    ctx.translate(0, -bob - flyHeight);

    // Wraith spectral translucency & phase flicker
    if (e.type === 'wraith') {
      ctx.globalAlpha = 0.66 + 0.2 * Math.sin(totalTime * 9 + e.dist);
    }

    this.drawEnemySilhouette(ctx, e, r, totalTime, walkCycle);

    // Chilled blue tint
    if (e.slowTimer > 0 && e.freezeTimer <= 0) {
      ctx.fillStyle = 'rgba(79, 195, 247, 0.3)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
      ctx.fill();
    }

    // Frozen faceted ice block encasement
    if (e.freezeTimer > 0) {
      ctx.fillStyle = 'rgba(130, 232, 255, 0.52)';
      ctx.strokeStyle = '#e1f5fe';
      ctx.lineWidth = Math.max(1.4, ts * 0.04);
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, r * 0.55);
      ctx.lineTo(-r * 1.0, -r * 0.35);
      ctx.lineTo(-r * 0.25, -r * 1.05);
      ctx.lineTo(r * 0.75, -r * 0.75);
      ctx.lineTo(r * 1.02, r * 0.25);
      ctx.lineTo(r * 0.35, r * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Brief white hit flash
    if (e.hitFlashTimer > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore(); // end entity lift

    // Status Badges & Indicators above entity
    const topY = -flyHeight - r * 1.25 - bob;

    // Arcane Mark floating violet diamond sigil
    if (e.markTimer > 0) {
      const my = topY - ts * 0.16;
      const ms = ts * 0.09;
      ctx.fillStyle = '#d580ff';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, my - ms);
      ctx.lineTo(ms * 0.8, my);
      ctx.lineTo(0, my + ms);
      ctx.lineTo(-ms * 0.8, my);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Poison droplets rising around enemy
    if (e.poisonTimer > 0) {
      for (let i = 0; i < 3; i++) {
        const phase = (totalTime * 1.8 + i * 0.33) % 1;
        const px = Math.sin(i * 2.4 + totalTime * 3) * r * 0.65;
        const py = -flyHeight + r * 0.3 - phase * r * 1.4;
        ctx.fillStyle = `rgba(118, 255, 3, ${(1 - phase) * 0.85})`;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.5, ts * 0.042), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Armor Shred cracked-armor badge
    if (e.armorShredTimer > 0) {
      ctx.fillStyle = '#ff9100';
      ctx.beginPath();
      ctx.arc(r * 0.85, -flyHeight - r * 0.45, Math.max(2.6, ts * 0.068), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#261808';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(r * 0.82, -flyHeight - r * 0.55);
      ctx.lineTo(r * 0.88, -flyHeight - r * 0.35);
      ctx.stroke();
    }

    // Stun orbiting golden stars
    if (e.stunTimer > 0) {
      for (let i = 0; i < 3; i++) {
        const a = totalTime * 6 + (i * Math.PI * 2) / 3;
        const sx = Math.cos(a) * r * 0.72;
        const sy = topY + Math.sin(a) * r * 0.24;
        ctx.fillStyle = '#ffea00';
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1.8, ts * 0.048), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Health Bar (always shown on Bosses, shown on damaged normal foes)
    if (e.isBoss || e.hp < e.maxHp) {
      const ratio = clamp(e.hp / Math.max(1, e.maxHp), 0, 1);
      const bw = e.isBoss ? ts * 1.15 : Math.max(ts * 0.42, r * 2.1);
      const bh = e.isBoss ? Math.max(5, ts * 0.13) : Math.max(3, ts * 0.078);
      const bx = -bw / 2;
      const by = topY - (e.markTimer > 0 ? ts * 0.03 : 0) - bh;

      ctx.fillStyle = 'rgba(14, 16, 22, 0.86)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);

      if (e.isBoss) {
        ctx.strokeStyle = '#ffd54f';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(bx - 1, by - 1, bw + 2, bh + 2);
      }

      ctx.fillStyle = e.isBoss
        ? '#ff3d3d'
        : ratio > 0.5
          ? '#66bb6a'
          : ratio > 0.25
            ? '#ffb74d'
            : '#ef5350';
      ctx.fillRect(bx, by, bw * ratio, bh);
    }

    ctx.restore();
  }

  private drawEnemySilhouette(
    ctx: CanvasRenderingContext2D,
    e: EnemyInstance,
    r: number,
    totalTime: number,
    walkCycle: number,
  ): void {
    const facing = Math.cos(e.angle) >= 0 ? 1 : -1;
    ctx.strokeStyle = '#181a1f';
    ctx.lineWidth = Math.max(1.1, r * 0.11);

    switch (e.type) {
      case 'goblin': {
        // Pointy ears
        ctx.fillStyle = '#6ca346';
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, -r * 0.3);
        ctx.lineTo(-r * 1.15, -r * 0.55);
        ctx.lineTo(-r * 0.45, -r * 0.05);
        ctx.moveTo(r * 0.55, -r * 0.3);
        ctx.lineTo(r * 1.15, -r * 0.55);
        ctx.lineTo(r * 0.45, -r * 0.05);
        ctx.fill();
        ctx.stroke();

        // Hunched green body + head
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Bright yellow-amber eyes
        ctx.fillStyle = '#ffeb3b';
        ctx.fillRect(-r * 0.32, -r * 0.24, r * 0.2, r * 0.16);
        ctx.fillRect(r * 0.12, -r * 0.24, r * 0.2, r * 0.16);

        // Little dagger
        ctx.strokeStyle = '#cfd8dc';
        ctx.lineWidth = Math.max(1.4, r * 0.14);
        ctx.beginPath();
        ctx.moveTo(facing * r * 0.65, r * 0.1);
        ctx.lineTo(facing * r * 1.08, -r * 0.2);
        ctx.stroke();
        break;
      }

      case 'orc': {
        // Muscular shoulders & iron pauldrons
        ctx.fillStyle = '#4e7d3b';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.08, r * 0.92, r * 0.78, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Leather/iron pauldron
        ctx.fillStyle = '#8d552e';
        ctx.beginPath();
        ctx.arc(-facing * r * 0.58, -r * 0.15, r * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Head with twin horns & tusks
        ctx.fillStyle = '#5a8f43';
        ctx.beginPath();
        ctx.arc(0, -r * 0.36, r * 0.52, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Horns
        ctx.fillStyle = '#e8dec8';
        ctx.beginPath();
        ctx.moveTo(-r * 0.38, -r * 0.65);
        ctx.lineTo(-r * 0.75, -r * 1.0);
        ctx.lineTo(-r * 0.18, -r * 0.78);
        ctx.moveTo(r * 0.38, -r * 0.65);
        ctx.lineTo(r * 0.75, -r * 1.0);
        ctx.lineTo(r * 0.18, -r * 0.78);
        ctx.fill();

        // Angry eyes
        ctx.fillStyle = '#ff5252';
        ctx.fillRect(-r * 0.24, -r * 0.44, r * 0.16, r * 0.12);
        ctx.fillRect(r * 0.08, -r * 0.44, r * 0.16, r * 0.12);
        break;
      }

      case 'wolf': {
        ctx.save();
        ctx.rotate(e.angle);
        const stride = Math.sin(walkCycle) * r * 0.25;

        // Streaming tail
        ctx.strokeStyle = '#3b4054';
        ctx.lineWidth = Math.max(2, r * 0.25);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.85, 0);
        ctx.quadraticCurveTo(-r * 1.25, stride * 0.6, -r * 1.45, -stride * 0.3);
        ctx.stroke();

        // Sleek elongated hound body
        ctx.fillStyle = '#4c5268';
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.0, r * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Pointed snout & ears
        ctx.fillStyle = '#606885';
        ctx.beginPath();
        ctx.moveTo(r * 0.55, -r * 0.42);
        ctx.lineTo(r * 1.32, 0);
        ctx.lineTo(r * 0.55, r * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing ice-blue eyes
        ctx.fillStyle = '#b3e5fc';
        ctx.beginPath();
        ctx.arc(r * 0.78, -r * 0.14, r * 0.11, 0, Math.PI * 2);
        ctx.arc(r * 0.78, r * 0.14, r * 0.11, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        break;
      }

      case 'ironclad': {
        // Heavy steel plate torso
        ctx.fillStyle = '#8996a3';
        roundedRectPath(ctx, -r * 0.78, -r * 0.55, r * 1.56, r * 1.25, r * 0.32);
        ctx.fill();
        ctx.stroke();

        // Greathelm with plume
        ctx.fillStyle = '#cfdbe6';
        roundedRectPath(ctx, -r * 0.48, -r * 0.95, r * 0.96, r * 0.7, r * 0.22);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#263238';
        ctx.fillRect(-r * 0.32, -r * 0.65, r * 0.64, r * 0.14);

        // Tower shield
        ctx.fillStyle = '#b0bec5';
        ctx.strokeStyle = '#37474f';
        roundedRectPath(ctx, facing * r * 0.35 - r * 0.25, -r * 0.35, r * 0.55, r * 0.95, r * 0.12);
        ctx.fill();
        ctx.stroke();
        // Shield cross emblem
        ctx.fillStyle = '#455a64';
        ctx.fillRect(facing * r * 0.35 - r * 0.04, -r * 0.2, r * 0.12, r * 0.62);
        break;
      }

      case 'cultist': {
        // Orbiting anti-magic ward halo
        ctx.save();
        ctx.rotate(totalTime * 2.2);
        ctx.strokeStyle = '#d78cff';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Dark purple hooded robe
        ctx.fillStyle = '#6b3b8c';
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.0);
        ctx.lineTo(r * 0.82, r * 0.72);
        ctx.lineTo(-r * 0.82, r * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Hood cavity + glowing violet eyes
        ctx.fillStyle = '#1b0d29';
        ctx.beginPath();
        ctx.arc(0, -r * 0.32, r * 0.38, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ea80fc';
        ctx.beginPath();
        ctx.arc(-r * 0.14, -r * 0.32, r * 0.09, 0, Math.PI * 2);
        ctx.arc(r * 0.14, -r * 0.32, r * 0.09, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'slime':
      case 'minislime': {
        const wobble = Math.sin(totalTime * 7 + e.dist * 2) * 0.12;
        ctx.fillStyle = e.type === 'slime' ? 'rgba(107, 191, 59, 0.84)' : 'rgba(136, 219, 72, 0.88)';
        ctx.strokeStyle = '#2d5c16';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.08, r * (1.02 + wobble), r * (0.82 - wobble), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Inner ooze bubbles & bright specular shine
        ctx.fillStyle = '#c8ff8c';
        ctx.beginPath();
        ctx.ellipse(-r * 0.32, -r * 0.22, r * 0.26, r * 0.14, -0.4, 0, Math.PI * 2);
        ctx.fill();
        if (e.type === 'slime') {
          ctx.fillStyle = 'rgba(210, 255, 140, 0.65)';
          ctx.beginPath();
          ctx.arc(r * 0.25, r * 0.15, r * 0.16, 0, Math.PI * 2);
          ctx.arc(-r * 0.15, r * 0.28, r * 0.11, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'gargoyle': {
        const flap = Math.sin(totalTime * 11 + e.dist) * 0.48;
        // Flapping stone bat wings
        ctx.fillStyle = '#5c6675';
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.rotate(side * flap);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(side * r * 1.45, -r * 0.65);
          ctx.lineTo(side * r * 1.15, r * 0.25);
          ctx.lineTo(side * r * 0.45, r * 0.1);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Horned stone torso & head
        ctx.fillStyle = '#7b8799';
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.65, r * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Glowing pale cyan eyes
        ctx.fillStyle = '#b3e5fc';
        ctx.beginPath();
        ctx.arc(-r * 0.2, -r * 0.18, r * 0.11, 0, Math.PI * 2);
        ctx.arc(r * 0.2, -r * 0.18, r * 0.11, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'acolyte': {
        // Dark emerald necromancer robe
        ctx.fillStyle = '#2d6359';
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.0);
        ctx.lineTo(r * 0.8, r * 0.72);
        ctx.lineTo(-r * 0.8, r * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Emerald healing staff & glowing orb
        ctx.strokeStyle = '#4e342e';
        ctx.lineWidth = Math.max(1.6, r * 0.14);
        ctx.beginPath();
        ctx.moveTo(facing * r * 0.72, r * 0.55);
        ctx.lineTo(facing * r * 0.72, -r * 0.82);
        ctx.stroke();

        ctx.fillStyle = '#69f0ae';
        ctx.beginPath();
        ctx.arc(facing * r * 0.72, -r * 0.86, r * 0.26, 0, Math.PI * 2);
        ctx.fill();

        // Hooded face
        ctx.fillStyle = '#112924';
        ctx.beginPath();
        ctx.arc(0, -r * 0.34, r * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#69f0ae';
        ctx.fillRect(-r * 0.18, -r * 0.38, r * 0.12, r * 0.1);
        ctx.fillRect(r * 0.06, -r * 0.38, r * 0.12, r * 0.1);
        break;
      }

      case 'ogre': {
        // Massive hulking brute torso
        ctx.fillStyle = '#9c8669';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.08, r * 0.96, r * 0.88, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Bone shoulder spikes
        ctx.fillStyle = '#efe5d1';
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(side * r * 0.65, -r * 0.2);
          ctx.lineTo(side * r * 1.15, -r * 0.65);
          ctx.lineTo(side * r * 0.45, -r * 0.52);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Head
        ctx.fillStyle = '#b09a7d';
        ctx.beginPath();
        ctx.arc(0, -r * 0.42, r * 0.46, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Giant femur club
        ctx.fillStyle = '#f5eedc';
        ctx.save();
        ctx.translate(facing * r * 0.72, r * 0.1);
        ctx.rotate(facing * 0.35);
        roundedRectPath(ctx, -r * 0.14, -r * 0.95, r * 0.28, r * 1.0, r * 0.12);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        break;
      }

      case 'wraith': {
        // Flowing ghostly cloak tail
        const sway = Math.sin(totalTime * 7 + e.dist) * r * 0.2;
        ctx.fillStyle = '#466899';
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.05);
        ctx.quadraticCurveTo(r * 0.9, -r * 0.2, r * 0.65 + sway, r * 0.82);
        ctx.lineTo(sway * 0.5, r * 0.52);
        ctx.lineTo(-r * 0.65 + sway, r * 0.82);
        ctx.quadraticCurveTo(-r * 0.9, -r * 0.2, 0, -r * 1.05);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#99dcff';
        ctx.stroke();

        // Eerie glowing cyan eyes
        ctx.fillStyle = '#e0f7fa';
        ctx.beginPath();
        ctx.arc(-r * 0.2, -r * 0.32, r * 0.14, 0, Math.PI * 2);
        ctx.arc(r * 0.2, -r * 0.32, r * 0.14, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'ram': {
        ctx.save();
        ctx.rotate(e.angle);

        // 4 dark iron wheels
        ctx.fillStyle = '#2d2824';
        for (const wx of [-r * 0.55, r * 0.45]) {
          for (const wy of [-r * 0.72, r * 0.72]) {
            roundedRectPath(ctx, wx - r * 0.22, wy - r * 0.14, r * 0.44, r * 0.28, r * 0.06);
            ctx.fill();
          }
        }

        // Sloped timber-and-iron roof canopy
        ctx.fillStyle = '#7d563c';
        roundedRectPath(ctx, -r * 0.95, -r * 0.64, r * 1.8, r * 1.28, r * 0.18);
        ctx.fill();
        ctx.stroke();

        // Iron roof bands
        ctx.fillStyle = '#90a4ae';
        ctx.fillRect(-r * 0.5, -r * 0.64, r * 0.18, r * 1.28);
        ctx.fillRect(r * 0.25, -r * 0.64, r * 0.18, r * 1.28);

        // Protruding bronze ram head at front
        ctx.fillStyle = '#d4a657';
        ctx.beginPath();
        ctx.moveTo(r * 0.8, -r * 0.26);
        ctx.lineTo(r * 1.32, 0);
        ctx.lineTo(r * 0.8, r * 0.26);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.restore();
        break;
      }

      case 'skeleton': {
        // Ribcage torso
        ctx.fillStyle = '#d8d4c5';
        roundedRectPath(ctx, -r * 0.45, -r * 0.15, r * 0.9, r * 0.78, r * 0.2);
        ctx.fill();
        ctx.stroke();

        // Ivory skull
        ctx.fillStyle = '#f2efe4';
        ctx.beginPath();
        ctx.arc(0, -r * 0.42, r * 0.52, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Glowing emerald eye sockets
        ctx.fillStyle = '#69f0ae';
        ctx.beginPath();
        ctx.arc(-r * 0.18, -r * 0.42, r * 0.12, 0, Math.PI * 2);
        ctx.arc(r * 0.18, -r * 0.42, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'boss_gruk': {
        // Warlord red cape
        ctx.fillStyle = '#9e1c1c';
        ctx.beginPath();
        ctx.moveTo(-r * 0.75, -r * 0.2);
        ctx.lineTo(r * 0.75, -r * 0.2);
        ctx.lineTo(r * 0.98, r * 0.85);
        ctx.lineTo(-r * 0.98, r * 0.85);
        ctx.closePath();
        ctx.fill();

        // Armored juggernaut body
        ctx.fillStyle = '#436932';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.08, r * 0.96, r * 0.84, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Gilded spiked pauldrons
        ctx.fillStyle = '#e6b84c';
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(side * r * 0.72, -r * 0.15, r * 0.36, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Horned warlord helm
        ctx.fillStyle = '#527d3e';
        ctx.beginPath();
        ctx.arc(0, -r * 0.45, r * 0.52, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffd54f';
        ctx.beginPath();
        ctx.moveTo(-r * 0.42, -r * 0.72);
        ctx.lineTo(-r * 0.95, -r * 1.25);
        ctx.lineTo(-r * 0.15, -r * 0.88);
        ctx.moveTo(r * 0.42, -r * 0.72);
        ctx.lineTo(r * 0.95, -r * 1.25);
        ctx.lineTo(r * 0.15, -r * 0.88);
        ctx.fill();
        ctx.stroke();

        // Glowing eyes
        ctx.fillStyle = '#ff5252';
        ctx.fillRect(-r * 0.24, -r * 0.52, r * 0.16, r * 0.12);
        ctx.fillRect(r * 0.08, -r * 0.52, r * 0.16, r * 0.12);

        // Colossal Battleaxe
        ctx.save();
        ctx.translate(facing * r * 0.82, r * 0.1);
        ctx.rotate(facing * 0.22);
        ctx.strokeStyle = '#5d4037';
        ctx.lineWidth = Math.max(2.4, r * 0.16);
        ctx.beginPath();
        ctx.moveTo(0, r * 0.55);
        ctx.lineTo(0, -r * 0.92);
        ctx.stroke();
        ctx.fillStyle = '#cfd8dc';
        ctx.beginPath();
        ctx.arc(facing * r * 0.12, -r * 0.65, r * 0.36, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        break;
      }

      case 'boss_malakor': {
        // Orbiting emerald necromantic runes
        for (let i = 0; i < 3; i++) {
          const a = totalTime * 2.4 + (i * Math.PI * 2) / 3;
          ctx.fillStyle = '#72ffc6';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 1.15, Math.sin(a) * r * 0.52, r * 0.16, 0, Math.PI * 2);
          ctx.fill();
        }

        // Towering violet sovereign robes
        ctx.fillStyle = '#463366';
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.12);
        ctx.lineTo(r * 0.95, r * 0.86);
        ctx.lineTo(-r * 0.95, r * 0.86);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Gold & jade mantle trim
        ctx.strokeStyle = '#72ffc6';
        ctx.lineWidth = Math.max(1.5, r * 0.1);
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, -r * 0.12);
        ctx.lineTo(0, r * 0.35);
        ctx.lineTo(r * 0.55, -r * 0.12);
        ctx.stroke();

        // Skull & obsidian crown
        ctx.fillStyle = '#e0e6e1';
        ctx.beginPath();
        ctx.arc(0, -r * 0.46, r * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1a1626';
        ctx.stroke();

        ctx.fillStyle = '#1f162e';
        ctx.beginPath();
        ctx.moveTo(-r * 0.42, -r * 0.72);
        ctx.lineTo(-r * 0.52, -r * 1.24);
        ctx.lineTo(-r * 0.18, -r * 0.88);
        ctx.lineTo(0, -r * 1.32);
        ctx.lineTo(r * 0.18, -r * 0.88);
        ctx.lineTo(r * 0.52, -r * 1.24);
        ctx.lineTo(r * 0.42, -r * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#72ffc6';
        ctx.stroke();

        // Glowing jade eyes
        ctx.fillStyle = '#69f0ae';
        ctx.beginPath();
        ctx.arc(-r * 0.16, -r * 0.46, r * 0.12, 0, Math.PI * 2);
        ctx.arc(r * 0.16, -r * 0.46, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'boss_ignis': {
        // Colossal winged Dread Wyrm oriented along flight angle
        ctx.save();
        ctx.rotate(e.angle);
        const wingBeat = Math.sin(totalTime * 7.5) * 0.42;

        // Swishing spiked tail
        const tailWave = Math.sin(totalTime * 6.5) * r * 0.3;
        ctx.strokeStyle = '#8e1c16';
        ctx.lineWidth = Math.max(3, r * 0.28);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.7, 0);
        ctx.quadraticCurveTo(-r * 1.35, tailWave, -r * 1.85, -tailWave * 0.6);
        ctx.stroke();

        // Vast leathery ember-veined dragon wings
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.rotate(side * wingBeat);
          ctx.fillStyle = '#991f1a';
          ctx.strokeStyle = '#290c0a';
          ctx.lineWidth = Math.max(1.4, r * 0.09);
          ctx.beginPath();
          ctx.moveTo(r * 0.2, 0);
          ctx.lineTo(-r * 0.15, side * r * 1.9);
          ctx.lineTo(-r * 0.95, side * r * 1.45);
          ctx.lineTo(-r * 0.65, side * r * 0.55);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Ember veins
          ctx.strokeStyle = '#ffab40';
          ctx.lineWidth = Math.max(1, r * 0.06);
          ctx.beginPath();
          ctx.moveTo(r * 0.1, side * r * 0.2);
          ctx.lineTo(-r * 0.22, side * r * 1.5);
          ctx.moveTo(-r * 0.1, side * r * 0.2);
          ctx.lineTo(-r * 0.72, side * r * 1.25);
          ctx.stroke();
          ctx.restore();
        }

        // Crimson scaled dragon body
        ctx.fillStyle = '#b52f24';
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.05, r * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Dorsal golden spine plates
        ctx.fillStyle = '#ffb74d';
        for (let sx = -0.5; sx <= 0.4; sx += 0.3) {
          ctx.beginPath();
          ctx.arc(sx * r, 0, r * 0.14, 0, Math.PI * 2);
          ctx.fill();
        }

        // Horned Dragon Head
        ctx.fillStyle = '#c62828';
        ctx.beginPath();
        ctx.moveTo(r * 0.65, -r * 0.42);
        ctx.lineTo(r * 1.55, 0);
        ctx.lineTo(r * 0.65, r * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Curved golden horns
        ctx.strokeStyle = '#ffe082';
        ctx.lineWidth = Math.max(2, r * 0.12);
        ctx.beginPath();
        ctx.moveTo(r * 0.75, -r * 0.3);
        ctx.lineTo(r * 0.35, -r * 0.78);
        ctx.moveTo(r * 0.75, r * 0.3);
        ctx.lineTo(r * 0.35, r * 0.78);
        ctx.stroke();

        // Molten golden eyes
        ctx.fillStyle = '#fff176';
        ctx.beginPath();
        ctx.arc(r * 1.0, -r * 0.15, r * 0.12, 0, Math.PI * 2);
        ctx.arc(r * 1.0, r * 0.15, r * 0.12, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Projectiles, Hazards, Pending Meteors & Spell Preview
  // ---------------------------------------------------------------------------

  private drawProjectile(ctx: CanvasRenderingContext2D, p: Projectile, time: number): void {
    const ts = this.tileSize;
    const x = p.x * ts;
    const y = p.y * ts;
    const angle = Math.atan2(p.targetY - p.startY, p.targetX - p.startX);

    // Lobbed artillery shell with parabolic arc height & ground shadow
    if (p.arcHeight > 0) {
      const alt = 4 * p.progress * (1 - p.progress) * p.arcHeight * ts;
      const shScale = clamp(1 - alt / (ts * 2.2), 0.45, 1);

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.beginPath();
      ctx.ellipse(x, y, ts * 0.14 * shScale, ts * 0.08 * shScale, 0, 0, Math.PI * 2);
      ctx.fill();

      const sy = y - alt;
      ctx.save();
      ctx.translate(x, sy);

      // Smoke puff trail
      ctx.fillStyle = p.kind === 'fire_shell' ? 'rgba(255, 145, 0, 0.45)' : 'rgba(210, 210, 210, 0.38)';
      ctx.beginPath();
      ctx.arc(-Math.cos(angle) * ts * 0.12, -Math.sin(angle) * ts * 0.12 + ts * 0.06, ts * 0.09, 0, Math.PI * 2);
      ctx.fill();

      // Shell body
      ctx.fillStyle =
        p.kind === 'fire_shell'
          ? '#ff5722'
          : p.kind === 'thunder_shell'
            ? '#4fc3f7'
            : '#2c3038';
      ctx.strokeStyle = p.kind === 'fire_shell' ? '#ffe082' : p.kind === 'thunder_shell' ? '#e1f5fe' : '#90a4ae';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    switch (p.kind) {
      case 'arrow':
      case 'poison_arrow': {
        const isVenom = p.kind === 'poison_arrow';
        ctx.strokeStyle = isVenom ? '#76ff03' : '#e6c896';
        ctx.lineWidth = Math.max(1.8, ts * 0.05);
        ctx.beginPath();
        ctx.moveTo(-ts * 0.18, 0);
        ctx.lineTo(ts * 0.16, 0);
        ctx.stroke();
        // Arrowhead
        ctx.fillStyle = isVenom ? '#ccff90' : '#eceff1';
        ctx.beginPath();
        ctx.moveTo(ts * 0.24, 0);
        ctx.lineTo(ts * 0.11, -ts * 0.06);
        ctx.lineTo(ts * 0.11, ts * 0.06);
        ctx.closePath();
        ctx.fill();
        // Fletching
        ctx.strokeStyle = isVenom ? '#00e676' : '#ffffff';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-ts * 0.18, 0);
        ctx.lineTo(-ts * 0.24, -ts * 0.055);
        ctx.moveTo(-ts * 0.18, 0);
        ctx.lineTo(-ts * 0.24, ts * 0.055);
        ctx.stroke();
        break;
      }

      case 'bolt': {
        ctx.strokeStyle = '#ffd54f';
        ctx.lineWidth = Math.max(2.4, ts * 0.068);
        ctx.beginPath();
        ctx.moveTo(-ts * 0.2, 0);
        ctx.lineTo(ts * 0.18, 0);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(ts * 0.28, 0);
        ctx.lineTo(ts * 0.12, -ts * 0.075);
        ctx.lineTo(ts * 0.12, ts * 0.075);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'arcane_orb': {
        ctx.fillStyle = 'rgba(179, 136, 255, 0.42)';
        ctx.beginPath();
        ctx.arc(0, 0, ts * 0.17, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#a270ff';
        ctx.beginPath();
        ctx.arc(0, 0, ts * 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ts * 0.02, 0, ts * 0.05, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'hex_bolt': {
        ctx.rotate(time * 16);
        ctx.fillStyle = 'rgba(224, 64, 251, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, ts * 0.19, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ea80fc';
        ctx.beginPath();
        ctx.moveTo(ts * 0.16, 0);
        ctx.lineTo(0, ts * 0.12);
        ctx.lineTo(-ts * 0.16, 0);
        ctx.lineTo(0, -ts * 0.12);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'frost_shard': {
        ctx.fillStyle = 'rgba(79, 195, 247, 0.35)';
        ctx.beginPath();
        ctx.ellipse(0, 0, ts * 0.22, ts * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b3f0ff';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ts * 0.22, 0);
        ctx.lineTo(0, -ts * 0.085);
        ctx.lineTo(-ts * 0.18, 0);
        ctx.lineTo(0, ts * 0.085);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }

      case 'sunbeam': {
        ctx.fillStyle = 'rgba(255, 213, 79, 0.4)';
        ctx.beginPath();
        ctx.ellipse(0, 0, ts * 0.28, ts * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff59d';
        ctx.lineWidth = Math.max(2.6, ts * 0.075);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-ts * 0.22, 0);
        ctx.lineTo(ts * 0.24, 0);
        ctx.stroke();
        break;
      }

      default:
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, ts * 0.09, 0, Math.PI * 2);
        ctx.fill();
        break;
    }

    ctx.restore();
  }

  private drawHazard(ctx: CanvasRenderingContext2D, h: HazardZone, time: number): void {
    const ts = this.tileSize;
    const x = h.x * ts;
    const y = h.y * ts;
    const r = h.radius * ts;
    const fade = clamp(h.remaining / Math.min(0.6, h.duration), 0, 1);

    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = fade;

    if (h.kind === 'burn') {
      // Charred pitch base
      const g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
      g.addColorStop(0, 'rgba(255, 110, 0, 0.52)');
      g.addColorStop(0.55, 'rgba(180, 40, 10, 0.36)');
      g.addColorStop(1, 'rgba(30, 14, 10, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Flickering flame tongues
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + Math.sin(time * 2 + i) * 0.2;
        const dist = r * (0.28 + (i % 2) * 0.28);
        const fx = Math.cos(a) * dist;
        const fy = Math.sin(a) * dist;
        const fh = ts * (0.16 + 0.08 * Math.sin(time * 13 + i * 1.9));
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 145, 0, 0.85)' : 'rgba(255, 238, 88, 0.85)';
        ctx.beginPath();
        ctx.moveTo(fx - ts * 0.06, fy + ts * 0.04);
        ctx.quadraticCurveTo(fx, fy - fh, fx + ts * 0.06, fy + ts * 0.04);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      const g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
      g.addColorStop(0, 'rgba(128, 222, 234, 0.38)');
      g.addColorStop(0.7, 'rgba(79, 195, 247, 0.2)');
      g.addColorStop(1, 'rgba(79, 195, 247, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(225, 245, 254, 0.48)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawPendingMeteor(ctx: CanvasRenderingContext2D, m: PendingMeteor, time: number): void {
    const ts = this.tileSize;
    const tx = m.x * ts;
    const ty = m.y * ts;
    const r = m.radius * ts;
    const progress = clamp(1 - m.delay / Math.max(0.01, m.maxDelay), 0, 1);

    ctx.save();

    // Ground danger zone fill & outer blast ring
    ctx.fillStyle = `rgba(255, 87, 34, ${0.14 + progress * 0.2})`;
    ctx.beginPath();
    ctx.arc(tx, ty, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ff6d2e';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = -time * 24;
    ctx.stroke();
    ctx.setLineDash([]);

    // Shrinking telegraph inner ring
    ctx.strokeStyle = '#ffe082';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(tx, ty, r * (1 - progress * 0.85), 0, Math.PI * 2);
    ctx.stroke();

    // Descending blazing comet from upper-right sky
    const startX = tx + ts * 2.8;
    const startY = ty - ts * 5.2;
    const curX = startX + (tx - startX) * progress;
    const curY = startY + (ty - startY) * progress;

    // Fiery tail gradient
    const tailGrad = ctx.createLinearGradient(curX, curY, curX + ts * 1.1, curY - ts * 2.0);
    tailGrad.addColorStop(0, 'rgba(255, 238, 88, 0.95)');
    tailGrad.addColorStop(0.4, 'rgba(255, 109, 0, 0.72)');
    tailGrad.addColorStop(1, 'rgba(255, 61, 0, 0)');
    ctx.strokeStyle = tailGrad;
    ctx.lineWidth = ts * 0.34;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(curX, curY);
    ctx.lineTo(curX + ts * 1.1, curY - ts * 2.0);
    ctx.stroke();

    // Glowing molten meteor rock
    ctx.fillStyle = '#ff6d00';
    ctx.beginPath();
    ctx.arc(curX, curY, ts * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff9c4';
    ctx.beginPath();
    ctx.arc(curX - ts * 0.04, curY + ts * 0.04, ts * 0.14, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawSpellPreview(
    ctx: CanvasRenderingContext2D,
    spellId: SpellId,
    pos: Vec2,
    time: number,
  ): void {
    const ts = this.tileSize;
    const def = SPELLS[spellId];
    const cx = pos.x * ts;
    const cy = pos.y * ts;
    const r = def.radius * ts;

    ctx.save();
    ctx.translate(cx, cy);

    const fill =
      spellId === 'meteor'
        ? 'rgba(255, 109, 46, 0.22)'
        : spellId === 'frostnova'
          ? 'rgba(79, 195, 247, 0.22)'
          : 'rgba(121, 134, 203, 0.24)';

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Rotating arcane dashed outer boundary
    ctx.rotate(time * 0.9);
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Inner accent ring & crosshairs
    ctx.strokeStyle = def.accentColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
    ctx.moveTo(-r * 0.45, 0);
    ctx.lineTo(-r * 0.16, 0);
    ctx.moveTo(r * 0.16, 0);
    ctx.lineTo(r * 0.45, 0);
    ctx.moveTo(0, -r * 0.45);
    ctx.lineTo(0, -r * 0.16);
    ctx.moveTo(0, r * 0.16);
    ctx.lineTo(0, r * 0.45);
    ctx.stroke();

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // VFX: Beams, Shockwave Rings, Chain Lightning, Particles, Ambient, Texts
  // ---------------------------------------------------------------------------

  private drawScorchBeams(ctx: CanvasRenderingContext2D): void {
    const ts = this.tileSize;
    for (const b of this.beams) {
      const a = clamp(b.life / b.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255, 87, 34, 0.72)';
      ctx.lineWidth = ts * (0.26 * a + 0.08);
      ctx.beginPath();
      ctx.moveTo(b.x1 * ts, b.y1 * ts);
      ctx.lineTo(b.x2 * ts, b.y2 * ts);
      ctx.stroke();

      ctx.strokeStyle = '#fff59d';
      ctx.lineWidth = ts * (0.1 * a + 0.03);
      ctx.beginPath();
      ctx.moveTo(b.x1 * ts, b.y1 * ts);
      ctx.lineTo(b.x2 * ts, b.y2 * ts);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawShockRings(ctx: CanvasRenderingContext2D): void {
    const ts = this.tileSize;
    for (const ring of this.rings) {
      const p = 1 - clamp(ring.life / ring.maxLife, 0, 1);
      const ease = 1 - Math.pow(1 - p, 2.2);
      const r = (ring.startR + (ring.endR - ring.startR) * ease) * ts;
      const alpha = 1 - p;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(ring.x * ts, ring.y * ts, Math.max(1, r), 0, Math.PI * 2);
      if (ring.fillColor) {
        ctx.fillStyle = ring.fillColor;
        ctx.fill();
      }
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = ring.lineWidth * (0.5 + 0.5 * alpha);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawLightningBolts(ctx: CanvasRenderingContext2D): void {
    const ts = this.tileSize;
    for (const bolt of this.bolts) {
      const alpha = clamp(bolt.life / bolt.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const buildPath = () => {
        ctx.beginPath();
        for (let i = 0; i < bolt.points.length - 1; i++) {
          const a = bolt.points[i];
          const b = bolt.points[i + 1];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const steps = Math.max(3, Math.min(7, Math.ceil(dist * 3)));
          const nx = dist > 0.001 ? -dy / dist : 0;
          const ny = dist > 0.001 ? dx / dist : 0;

          ctx.moveTo(a.x * ts, a.y * ts);
          for (let s = 1; s < steps; s++) {
            const t = s / steps;
            const jitter = (hash2d(i * 19 + s, Math.floor(this.effectTime * 40), bolt.seed) - 0.5) * 0.28;
            const px = (a.x + dx * t + nx * jitter) * ts;
            const py = (a.y + dy * t + ny * jitter) * ts;
            ctx.lineTo(px, py);
          }
          ctx.lineTo(b.x * ts, b.y * ts);
        }
      };

      // Outer luminous glow
      buildPath();
      ctx.strokeStyle = bolt.color;
      ctx.lineWidth = Math.max(4, ts * 0.13);
      ctx.stroke();

      // Inner electric white-cyan core
      buildPath();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.6, ts * 0.048);
      ctx.stroke();

      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    const ts = this.tileSize;
    for (const p of this.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1) * p.alpha;
      const px = p.x * ts;
      const py = p.y * ts;
      const sz = p.size * ts * (0.45 + 0.55 * a);

      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(px, py);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;

      switch (p.shape) {
        case 'circle':
          ctx.beginPath();
          ctx.arc(0, 0, sz, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'shard':
          ctx.beginPath();
          ctx.moveTo(0, -sz * 1.4);
          ctx.lineTo(sz * 0.7, 0);
          ctx.lineTo(0, sz * 1.2);
          ctx.lineTo(-sz * 0.7, 0);
          ctx.closePath();
          ctx.fill();
          break;
        case 'spark':
          ctx.fillRect(-sz * 1.3, -sz * 0.35, sz * 2.6, sz * 0.7);
          break;
        case 'star':
          ctx.beginPath();
          for (let i = 0; i < 4; i++) {
            const ang = (i * Math.PI) / 2;
            ctx.lineTo(Math.cos(ang) * sz * 1.3, Math.sin(ang) * sz * 1.3);
            ctx.lineTo(Math.cos(ang + Math.PI / 4) * sz * 0.45, Math.sin(ang + Math.PI / 4) * sz * 0.45);
          }
          ctx.closePath();
          ctx.fill();
          break;
        case 'coin':
          ctx.beginPath();
          ctx.ellipse(0, 0, sz * 0.9, sz * 0.65, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#fff8e1';
          ctx.lineWidth = 1;
          ctx.stroke();
          break;
      }

      ctx.restore();
    }
  }

  private drawAmbientMotes(
    ctx: CanvasRenderingContext2D,
    biome: BiomeConfig,
    time: number,
  ): void {
    const ts = this.tileSize;
    ctx.save();
    for (const m of this.ambientMotes) {
      const twinkle = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.6 + m.phase));
      ctx.globalAlpha = biome.id === 'frostpeak' ? 0.55 : twinkle * 0.65;
      ctx.fillStyle = biome.palette.ambient;
      ctx.beginPath();
      ctx.arc(m.x * ts, m.y * ts, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const ts = this.tileSize;
    if (engine.floatingTexts.length === 0) return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    for (const ft of engine.floatingTexts) {
      const ratio = clamp(ft.life / Math.max(0.01, ft.maxLife), 0, 1);
      const alpha = ratio < 0.35 ? ratio / 0.35 : 1;
      const pop = ratio > 0.85 ? 1 + (ratio - 0.85) * 1.4 : 1;
      const fontSize = Math.max(11, Math.round(ts * 0.33 * ft.scale * pop));

      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
      const x = clamp(ft.x * ts, ts * 0.8, this.boardWidth - ts * 0.8);
      const y = clamp(ft.y * ts, ts * 0.4, this.boardHeight - ts * 0.3);

      ctx.strokeStyle = 'rgba(12, 14, 20, 0.92)';
      ctx.lineWidth = Math.max(3, fontSize * 0.25);
      ctx.strokeText(ft.text, x, y);

      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, x, y);
    }

    ctx.restore();
  }
}
