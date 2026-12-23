import {
  Application,
  Assets,
  CanvasSource,
  Container,
  Graphics,
  Sprite,
  Spritesheet,
  Text,
  Texture,
} from 'pixi.js';
import { ENEMIES } from './data/enemies.ts';
import { SPELLS } from './data/spells.ts';
import { TOWERS } from './data/towers.ts';
import type { GameEngine } from './engine.ts';
import { bakeTerrainCanvas } from './render/terrainBaker.ts';
import { createUtilityTextures, type UtilityTextures } from './render/textures.ts';
import { telemetry } from './telemetry.ts';
import {
  GRID_COLS,
  GRID_ROWS,
  type BiomeConfig,
  type BiomeId,
  type EnemyInstance,
  type EnemyType,
  type GridCoord,
  type MapData,
  type SpellId,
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

// -----------------------------------------------------------------------------
// Visual Constants & Sprite Mappings
// -----------------------------------------------------------------------------

const MAX_PARTICLES = 280;
const MAX_RINGS = 40;
const MAX_SLASHES = 20;
const MAX_PILLARS = 16;
const MAX_CRATERS = 24;
const AMBIENT_COUNT = 44;

const ENEMY_FRAME_MAP: Record<EnemyType, string> = {
  goblin: 'enemy_goblin',
  orc: 'enemy_orc',
  wolf: 'enemy_wolf',
  ironclad: 'enemy_ironclad',
  cultist: 'enemy_cultist',
  slime: 'enemy_slime',
  minislime: 'enemy_slime',
  gargoyle: 'enemy_gargoyle',
  acolyte: 'enemy_acolyte',
  ogre: 'enemy_ogre',
  wraith: 'enemy_wraith',
  ram: 'enemy_ram',
  skeleton: 'enemy_skeleton',
  boss_gruk: 'enemy_boss_gruk',
  boss_malakor: 'enemy_boss_malakor',
  boss_ignis: 'enemy_boss_ignis',
};

const ENEMY_SIZE_MULT: Record<EnemyType, number> = {
  goblin: 0.78,
  minislime: 0.54,
  skeleton: 0.82,
  wolf: 0.88,
  slime: 0.84,
  orc: 0.94,
  cultist: 0.92,
  acolyte: 0.94,
  ironclad: 1.0,
  gargoyle: 1.14,
  wraith: 1.08,
  ogre: 1.24,
  ram: 1.24,
  boss_gruk: 1.54,
  boss_malakor: 1.58,
  boss_ignis: 1.82,
};

const BIOME_BACKDROP: Record<
  BiomeId,
  { bg: number; outer: number; border: number; innerGlow: number }
> = {
  emerald: { bg: 0x2c4b23, outer: 0x3b632d, border: 0x4b7739, innerGlow: 0x76b852 },
  ashen: { bg: 0x241d26, outer: 0x322835, border: 0x473645, innerGlow: 0xe86e33 },
  frostpeak: { bg: 0x628099, outer: 0x7a99b2, border: 0x9ab7cc, innerGlow: 0x73cfff },
};

const TOWER_MUZZLE_COLOR: Record<TowerType, number> = {
  watchtower: 0xffe49c,
  arcane: 0xc59bff,
  bombard: 0xff8b3d,
  frost: 0x8beeff,
  barracks: 0x90caf9,
  sunforge: 0xffe57f,
};

const TOWER_T3_PEDESTAL_COLOR: Record<TowerType, { A: number; B: number }> = {
  watchtower: { A: 0x5be86b, B: 0xffc44d },
  arcane: { A: 0x6ce5ff, B: 0xe668ff },
  bombard: { A: 0xff6b2b, B: 0x66c2ff },
  frost: { A: 0x78eaff, B: 0x588aff },
  barracks: { A: 0xffd54f, B: 0x70b8ff },
  sunforge: { A: 0xffdf59, B: 0x52eb9c },
};

// -----------------------------------------------------------------------------
// Internal VFX & Actor Interfaces
// -----------------------------------------------------------------------------

type ParticleTexKind = 'glow' | 'spark' | 'smoke' | 'star';

interface VfxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  color: number;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  texKind: ParticleTexKind;
  additive: boolean;
  alignVelocity: boolean;
  rot: number;
  vrot: number;
}

interface ShockRing {
  x: number;
  y: number;
  startR: number;
  endR: number;
  color: number;
  alpha: number;
  life: number;
  maxLife: number;
}

interface SlashVfx {
  x: number;
  y: number;
  angle: number;
  scale: number;
  color: number;
  life: number;
  maxLife: number;
}

interface LightPillar {
  x: number;
  y: number;
  width: number;
  height: number;
  color: number;
  life: number;
  maxLife: number;
}

interface ScorchCrater {
  x: number;
  y: number;
  radius: number;
  rotation: number;
  life: number;
  maxLife: number;
}

interface LightningBolt {
  points: Vec2[];
  color: number;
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

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  kind: 'firefly' | 'leaf' | 'ember' | 'snow';
  tint: number;
}

interface CloudShadow {
  x: number;
  y: number;
  vx: number;
  vy: number;
  scaleX: number;
  scaleY: number;
  alpha: number;
  sprite: Sprite;
}

interface SwayingTreeActor {
  container: Container;
  sprite: Sprite;
  shadow: Sprite;
  wx: number;
  wy: number;
  baseScaleX: number;
  baseScaleY: number;
  phase: number;
}

interface TowerActor {
  container: Container;
  shadow: Sprite;
  pedestalRune: Sprite;
  mythicRune: Sprite;
  pedestalRing: Graphics;
  buffGlow: Sprite;
  sprite: Sprite;
  mythicCrown: Sprite;
  muzzleGlow: Sprite;
  scorchGlow: Sprite;
  pips: Graphics;
  lastKey: string;
  lastIdleFxTime: number;
  lastShotFxTime: number;
}

interface EnemyActor {
  container: Container;
  shadow: Sprite;
  bossRune: Sprite;
  bossGlow: Sprite;
  sprite: Sprite;
  flashSprite: Sprite;
  eliteCrown: Sprite;
  type: EnemyType;
  phase: number;
  facing: 1 | -1;
  lastDustTime: number;
  lastPoisonTime: number;
  lastAmbientTime: number;
}

interface SymbiosisFlare {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: number;
  life: number;
  maxLife: number;
}

interface KnightActor {
  container: Container;
  shadow: Sprite;
  auraRune: Sprite;
  auraGlow: Sprite;
  sprite: Sprite;
  flashSprite: Sprite;
  lastFrame: string;
}

interface NodeAnimActor {
  col: number;
  row: number;
  type: 'leyline' | 'watchrock' | 'wellspring';
  rune: Sprite;
  glow: Sprite;
}

interface PondRippleActor {
  x: number;
  y: number;
  scale: number;
  phase: number;
  ring: Sprite;
}

// -----------------------------------------------------------------------------
// Math & Color Helpers
// -----------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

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

function hexToNumber(hex: string | undefined, fallback: number): number {
  if (!hex) return fallback;
  const cleaned = hex.startsWith('#') ? hex.slice(1) : hex;
  const parsed = Number.parseInt(cleaned, 16);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function drawDashedCircle(
  g: Graphics,
  cx: number,
  cy: number,
  radius: number,
  dashLen: number,
  gapLen: number,
  phaseAngle: number,
): void {
  const circ = Math.max(1, 2 * Math.PI * radius);
  const step = dashLen + gapLen;
  const count = Math.max(12, Math.round(circ / step));
  const arcPerStep = (Math.PI * 2) / count;
  const dashArc = arcPerStep * (dashLen / step);

  for (let i = 0; i < count; i++) {
    const a0 = phaseAngle + i * arcPerStep;
    const a1 = a0 + dashArc;
    const steps = 3;
    g.moveTo(cx + Math.cos(a0) * radius, cy + Math.sin(a0) * radius);
    for (let s = 1; s <= steps; s++) {
      const a = a0 + ((a1 - a0) * s) / steps;
      g.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    }
  }
}

function drawDashedLine(
  g: Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  dashLen: number,
  gapLen: number,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return;
  const ux = dx / dist;
  const uy = dy / dist;
  let pos = 0;
  while (pos < dist) {
    const end = Math.min(dist, pos + dashLen);
    g.moveTo(x1 + ux * pos, y1 + uy * pos);
    g.lineTo(x1 + ux * end, y1 + uy * end);
    pos += dashLen + gapLen;
  }
}

// -----------------------------------------------------------------------------
// GameRenderer (PixiJS v8 WebGL2)
// -----------------------------------------------------------------------------

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  readonly readyPromise: Promise<void>;

  private app: Application | null = null;
  private sheet: Spritesheet | null = null;
  private tex: UtilityTextures | null = null;
  private ready = false;
  private destroyed = false;
  private recovering = false;
  private recoveryCount = 0;

  // Layout state (always valid synchronously even before Pixi async init completes)
  private cssWidth = 360;
  private cssHeight = 480;
  private dpr = 1;
  private tileSize = 40;
  private boardX = 0;
  private boardY = 0;
  private boardWidth = 360;
  private boardHeight = 480;

  // Current map / biome
  private map: MapData | null = null;
  private biome: BiomeConfig | null = null;
  private terrainDirty = true;
  private staticWorldDirty = true;
  private backdropDirty = true;

  // Scene Graph
  private backdropGfx: Graphics | null = null;
  private worldContainer: Container | null = null;

  // Layer 0: Terrain + Animated Nodes/Ripples
  private layer0Terrain: Container | null = null;
  private terrainSprite: Sprite | null = null;
  private terrainTexture: Texture | null = null;
  private terrainAnimLayer: Container | null = null;
  private nodeAnimActors: NodeAnimActor[] = [];
  private pondRippleActors: PondRippleActor[] = [];

  // Layer 1: Ground Decals, Scorched Craters, Hazards, Tactical Overlays & Symbiosis Tethers
  private layer1Decals: Container | null = null;
  private craterContainer: Container | null = null;
  private craterSprites: Sprite[] = [];
  private hazardGfx: Graphics | null = null;
  private hazardGfxHasContent = false;
  private overlayGfx: Graphics | null = null;
  private symbiosisGfx: Graphics | null = null;
  private symbiosisGfxHasContent = false;
  private symbiosisBeadPool: Sprite[] = [];
  private symbiosisFlares: SymbiosisFlare[] = [];
  private contextLost = false;
  private contextLostCount = 0;
  private contextRestoredCount = 0;
  private lastHealthCheckTime = 0;

  // Layer 2: Y-Sorted 2.5D Living World
  private layer2Actors: Container | null = null;
  private staticActorContainers: Container[] = [];
  private swayingTrees: SwayingTreeActor[] = [];

  // Landmark actors (Portal & Castle Gate)
  private portalContainer: Container | null = null;
  private portalSprite: Sprite | null = null;
  private portalVortex: Sprite | null = null;
  private portalGlow: Sprite | null = null;

  private castleContainer: Container | null = null;
  private castleSprite: Sprite | null = null;
  private castleTorchL: Sprite | null = null;
  private castleTorchR: Sprite | null = null;
  private castleCrystalGlow: Sprite | null = null;

  // Managed dynamic actors
  private towerActors = new Map<string, TowerActor>();
  private enemyActors = new Map<string, EnemyActor>();
  private knightActors = new Map<string, KnightActor>();

  // Placement ghost actor (inside Layer 2)
  private ghostContainer: Container | null = null;
  private ghostGlow: Sprite | null = null;
  private ghostSprite: Sprite | null = null;

  // Layer 3: Projectiles & Trails
  private layer3Projectiles: Container | null = null;
  private projectileGfx: Graphics | null = null;
  private projectileGlowPool: Sprite[] = [];

  // Layer 4: Additive Lighting & Burst VFX
  private layer4Vfx: Container | null = null;
  private lightPool: Sprite[] = [];
  private meteorRunePool: Sprite[] = [];
  private vfxGfx: Graphics | null = null;
  private ringSprites: Sprite[] = [];
  private slashSprites: Sprite[] = [];
  private pillarSprites: Sprite[] = [];
  private particleSprites: Sprite[] = [];

  // Layer 5: Living Atmosphere (Full-Canvas Cloud Shadows, Biome Light Shafts, Ambient Particles & Boss Vignette)
  private layer5Atmosphere: Container | null = null;
  private cloudShadows: CloudShadow[] = [];
  private lightShafts: Sprite[] = [];
  private bossVignetteGfx: Graphics | null = null;
  private ambientMotes: AmbientParticle[] = [];
  private ambientSprites: Sprite[] = [];

  // Layer 6: Batched Unit HP/Status Overlays, Floating Combat Texts, Node Badge, Spell Reticle
  private layer6Ui: Container | null = null;
  private unitOverlayGfx: Graphics | null = null;
  private unitOverlayGfxHasContent = false;
  private spellReticleContainer: Container | null = null;
  private spellReticleRune: Sprite | null = null;
  private spellReticleGfx: Graphics | null = null;
  private nodeBadgeContainer: Container | null = null;
  private nodeBadgeBg: Graphics | null = null;
  private nodeBadgeText: Text | null = null;
  private floatingTextPool = new Map<string, Text>();

  // Active simulation VFX arrays
  private particles: VfxParticle[] = [];
  private rings: ShockRing[] = [];
  private slashes: SlashVfx[] = [];
  private pillars: LightPillar[] = [];
  private craters: ScorchCrater[] = [];
  private bolts: LightningBolt[] = [];
  private beams: ScorchBeam[] = [];

  // Clocks & screen juice
  private effectTime = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private gateFlashTimer = 0;
  private lastPortalSparkTime = 0;
  private lastHazardSparkTime = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const w = canvas.clientWidth || canvas.width || 360;
    const h = canvas.clientHeight || canvas.height || 480;
    const initialDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.updateLayoutMetrics(w, h, initialDpr);
    this.initAmbientData();

    this.readyPromise = this.initPixi();
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  private getEffectiveMaxParticles(): number {
    return this.dpr > 1.5 || this.cssWidth < 600 ? 150 : MAX_PARTICLES;
  }

  private attachCanvasContextListeners(targetCanvas: HTMLCanvasElement): void {
    // Registered AFTER app.init() so PixiJS's GlContextSystem runs first
    targetCanvas.addEventListener(
      'webglcontextlost',
      (e) => {
        if (targetCanvas !== this.canvas) return;
        e.preventDefault();
        this.contextLost = true;
        this.contextLostCount++;
        telemetry.log(
          'webgl_context_lost',
          `WebGL context lost (#${this.contextLostCount})`,
          'error',
          {
            lostCount: this.contextLostCount,
            cssW: this.cssWidth,
            cssH: this.cssHeight,
            dpr: this.dpr,
            canvasW: this.canvas.width,
            canvasH: this.canvas.height,
            enemies: this.enemyActors.size,
            towers: this.towerActors.size,
            particles: this.particles.length,
          },
          true,
        );
      },
      false,
    );
    targetCanvas.addEventListener(
      'webglcontextrestored',
      () => {
        if (targetCanvas !== this.canvas) return;
        this.contextLost = false;
        this.contextRestoredCount++;
        telemetry.log(
          'webgl_context_restored',
          `WebGL context restored (#${this.contextRestoredCount}) — rebuilding clean GPU state`,
          'warn',
          {
            restoredCount: this.contextRestoredCount,
          },
          true,
        );
        void this.recoverRenderer('context_restored');
      },
      false,
    );
  }

  private async recoverRenderer(reason: string): Promise<void> {
    if (this.destroyed || this.recovering) return;
    const parent = typeof document !== 'undefined' ? this.canvas.parentElement : null;
    if (!parent) return;
    this.recovering = true;
    this.ready = false;

    try {
      const oldCanvas = this.canvas;
      const oldApp = this.app;
      const oldTex = this.tex;
      const oldTerrainTex = this.terrainTexture;

      this.app = null;
      this.tex = null;
      this.sheet = null;
      this.terrainTexture = null;

      // Clear managed references (old stage will be destroyed with oldApp)
      this.towerActors.clear();
      this.enemyActors.clear();
      this.knightActors.clear();
      this.floatingTextPool.clear();
      this.staticActorContainers = [];
      this.swayingTrees = [];
      this.nodeAnimActors = [];
      this.pondRippleActors = [];
      this.portalContainer = null;
      this.portalSprite = null;
      this.portalVortex = null;
      this.portalGlow = null;
      this.castleContainer = null;
      this.castleSprite = null;
      this.castleTorchL = null;
      this.castleTorchR = null;
      this.castleCrystalGlow = null;
      this.backdropGfx = null;
      this.worldContainer = null;
      this.layer0Terrain = null;
      this.terrainSprite = null;
      this.terrainAnimLayer = null;
      this.layer1Decals = null;
      this.craterContainer = null;
      this.craterSprites = [];
      this.hazardGfx = null;
      this.hazardGfxHasContent = false;
      this.overlayGfx = null;
      this.symbiosisGfx = null;
      this.symbiosisGfxHasContent = false;
      this.symbiosisBeadPool = [];
      this.layer2Actors = null;
      this.ghostContainer = null;
      this.ghostGlow = null;
      this.ghostSprite = null;
      this.layer3Projectiles = null;
      this.projectileGfx = null;
      this.projectileGlowPool = [];
      this.layer4Vfx = null;
      this.lightPool = [];
      this.meteorRunePool = [];
      this.vfxGfx = null;
      this.ringSprites = [];
      this.slashSprites = [];
      this.pillarSprites = [];
      this.particleSprites = [];
      this.layer5Atmosphere = null;
      this.cloudShadows = [];
      this.lightShafts = [];
      this.bossVignetteGfx = null;
      this.ambientSprites = [];
      this.layer6Ui = null;
      this.unitOverlayGfx = null;
      this.unitOverlayGfxHasContent = false;
      this.spellReticleContainer = null;
      this.spellReticleRune = null;
      this.spellReticleGfx = null;
      this.nodeBadgeContainer = null;
      this.nodeBadgeBg = null;
      this.nodeBadgeText = null;

      // Swap in a fresh <canvas> DOM element so the new WebGL2 context starts 100% clean
      const freshCanvas = document.createElement('canvas');
      freshCanvas.id = oldCanvas.id || 'game-canvas';
      const aria = oldCanvas.getAttribute('aria-label');
      if (aria) freshCanvas.setAttribute('aria-label', aria);
      freshCanvas.className = oldCanvas.className;
      parent.replaceChild(freshCanvas, oldCanvas);
      this.canvas = freshCanvas;

      // Cleanly dispose old GPU objects on the detached canvas
      try {
        oldTerrainTex?.destroy(true);
      } catch {
        // ignore
      }
      try {
        oldTex?.destroy();
      } catch {
        // ignore
      }
      try {
        oldApp?.destroy(false, { children: true });
      } catch {
        // ignore
      }
      try {
        await Assets.unload('./sprites/atlas.json');
      } catch {
        // ignore
      }

      this.contextLost = false;
      this.recoveryCount++;
      await this.initPixi();

      const rebuiltSheet = this.sheet as Spritesheet | null;
      telemetry.log(
        'webgl_recovery_ok',
        `WebGL renderer rebuilt cleanly (${reason}, #${this.recoveryCount})`,
        'info',
        {
          reason,
          recoveryCount: this.recoveryCount,
          ready: this.ready,
          atlasW: rebuiltSheet?.textureSource?.width ?? 0,
        },
        true,
      );
    } catch (err) {
      telemetry.log(
        'webgl_recovery_error',
        err instanceof Error ? err.message : String(err),
        'error',
        { reason },
        true,
      );
    } finally {
      this.recovering = false;
    }
  }

  private async initPixi(): Promise<void> {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    try {
      const app = new Application();
      const renderRes = Math.min(this.dpr, 2);
      await app.init({
        canvas: this.canvas,
        width: this.cssWidth,
        height: this.cssHeight,
        resolution: renderRes,
        autoDensity: true,
        antialias: false,
        preference: 'webgl',
        autoStart: false,
        backgroundAlpha: 1,
        backgroundColor: 0x2c4b23,
      });

      if (this.destroyed) {
        app.destroy(false);
        return;
      }

      this.app = app;
      this.tex = createUtilityTextures();

      // Load our 36-sprite 32-bit pixel-art texture atlas
      const loaded = await Assets.load<Spritesheet>('./sprites/atlas.json');
      if (this.destroyed) {
        this.tex.destroy();
        app.destroy(false);
        return;
      }
      this.sheet = loaded;

      // Ensure smooth downscaling and prevent PixiJS v8 60s GCSystem from ever evicting our sprite atlas
      if (this.sheet?.textureSource) {
        this.sheet.textureSource.scaleMode = 'linear';
        this.sheet.textureSource.autoGarbageCollect = false;
      }

      this.buildSceneGraph();
      this.attachCanvasContextListeners(this.canvas);

      // Apply any resize/map that arrived while async init was in flight
      app.renderer.resize(this.cssWidth, this.cssHeight, Math.min(this.dpr, 2));
      this.terrainDirty = true;
      this.staticWorldDirty = true;
      this.backdropDirty = true;
      this.ready = true;

      const gl = this.getWebGLContext();
      let glRenderer = '';
      let glVersion = '';
      let maxTexSize = 0;
      if (gl) {
        try {
          glVersion = String(gl.getParameter(gl.VERSION) ?? '');
          maxTexSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) ?? 0);
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          glRenderer = dbg
            ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
            : String(gl.getParameter(gl.RENDERER) ?? '');
        } catch {
          // ignore restricted WebGL info
        }
      }
      telemetry.log('webgl_init', 'PixiJS v8 renderer initialized', 'info', {
        rendererType: app.renderer.name,
        glVersion: glVersion.slice(0, 80),
        glRenderer: glRenderer.slice(0, 80),
        maxTexSize,
        renderRes,
        dpr: this.dpr,
        cssW: this.cssWidth,
        cssH: this.cssHeight,
        atlasFrames: Object.keys(this.sheet?.textures ?? {}).length,
        atlasW: this.sheet?.textureSource?.width ?? 0,
        atlasH: this.sheet?.textureSource?.height ?? 0,
      });
    } catch (err) {
      console.error('[GameRenderer] Failed to initialize PixiJS v8:', err);
      telemetry.log(
        'webgl_init_error',
        err instanceof Error ? err.message : String(err),
        'error',
        {
          cssW: this.cssWidth,
          cssH: this.cssHeight,
          dpr: this.dpr,
        },
        true,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Scene Graph Construction
  // ---------------------------------------------------------------------------

  private buildSceneGraph(): void {
    if (!this.app || !this.tex) return;
    const stage = this.app.stage;

    // Outer biome backdrop behind the board
    this.backdropGfx = new Graphics();
    stage.addChild(this.backdropGfx);

    // Master world container anchored at (boardX + shakeX, boardY + shakeY)
    this.worldContainer = new Container();
    this.worldContainer.position.set(this.boardX, this.boardY);
    stage.addChild(this.worldContainer);

    // Layer 0 — Organic Baked Terrain + Animated Power Node Halos & Pond Ripples
    this.layer0Terrain = new Container();
    this.terrainSprite = new Sprite();
    this.terrainAnimLayer = new Container();
    this.layer0Terrain.addChild(this.terrainSprite, this.terrainAnimLayer);
    this.worldContainer.addChild(this.layer0Terrain);

    // Layer 1 — Ground Decals, Scorched Craters, Hazards & Tactical Overlays
    this.layer1Decals = new Container();
    this.craterContainer = new Container();
    this.craterSprites = [];
    for (let i = 0; i < MAX_CRATERS; i++) {
      const sp = new Sprite(this.tex.crater);
      sp.anchor.set(0.5);
      sp.visible = false;
      this.craterContainer.addChild(sp);
      this.craterSprites.push(sp);
    }
    this.hazardGfx = new Graphics();
    this.overlayGfx = new Graphics();
    this.symbiosisGfx = new Graphics();
    this.symbiosisBeadPool = [];
    this.layer1Decals.addChild(this.craterContainer, this.hazardGfx, this.overlayGfx, this.symbiosisGfx);
    for (let i = 0; i < 48; i++) {
      const bead = new Sprite(this.tex.glow);
      bead.anchor.set(0.5);
      bead.blendMode = 'add';
      bead.visible = false;
      this.layer1Decals.addChild(bead);
      this.symbiosisBeadPool.push(bead);
    }
    this.worldContainer.addChild(this.layer1Decals);

    // Layer 2 — Y-Sorted 2.5D Living World
    this.layer2Actors = new Container();
    this.layer2Actors.sortableChildren = true;
    this.worldContainer.addChild(this.layer2Actors);

    // Reusable placement ghost container inside Layer 2
    this.ghostContainer = new Container();
    this.ghostContainer.visible = false;
    this.ghostGlow = new Sprite(this.tex.glow);
    this.ghostGlow.anchor.set(0.5);
    this.ghostGlow.blendMode = 'add';
    this.ghostSprite = new Sprite();
    this.ghostSprite.anchor.set(0.5, 0.9);
    this.ghostContainer.addChild(this.ghostGlow, this.ghostSprite);
    this.layer2Actors.addChild(this.ghostContainer);

    // Layer 3 — Dynamic Projectiles & Additive Glows
    this.layer3Projectiles = new Container();
    this.projectileGfx = new Graphics();
    this.layer3Projectiles.addChild(this.projectileGfx);
    this.projectileGlowPool = [];
    for (let i = 0; i < 64; i++) {
      const sp = new Sprite(this.tex.glow);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      this.layer3Projectiles.addChild(sp);
      this.projectileGlowPool.push(sp);
    }
    this.worldContainer.addChild(this.layer3Projectiles);

    // Layer 4 — WebGL Additive Lighting & Pooled Burst VFX
    this.layer4Vfx = new Container();
    this.lightPool = [];
    for (let i = 0; i < 64; i++) {
      const sp = new Sprite(this.tex.glow);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      this.layer4Vfx.addChild(sp);
      this.lightPool.push(sp);
    }
    this.meteorRunePool = [];
    for (let i = 0; i < 8; i++) {
      const sp = new Sprite(this.tex.rune);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      this.layer4Vfx.addChild(sp);
      this.meteorRunePool.push(sp);
    }
    this.ringSprites = [];
    for (let i = 0; i < MAX_RINGS; i++) {
      const sp = new Sprite(this.tex.ring);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      this.layer4Vfx.addChild(sp);
      this.ringSprites.push(sp);
    }
    this.pillarSprites = [];
    for (let i = 0; i < MAX_PILLARS; i++) {
      const sp = new Sprite(this.tex.pillar);
      sp.anchor.set(0.5, 0.94);
      sp.blendMode = 'add';
      sp.visible = false;
      this.layer4Vfx.addChild(sp);
      this.pillarSprites.push(sp);
    }
    this.slashSprites = [];
    for (let i = 0; i < MAX_SLASHES; i++) {
      const sp = new Sprite(this.tex.slash);
      sp.anchor.set(0.45, 0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      this.layer4Vfx.addChild(sp);
      this.slashSprites.push(sp);
    }
    this.vfxGfx = new Graphics();
    this.layer4Vfx.addChild(this.vfxGfx);

    this.particleSprites = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const sp = new Sprite(this.tex.glow);
      sp.anchor.set(0.5);
      sp.visible = false;
      this.layer4Vfx.addChild(sp);
      this.particleSprites.push(sp);
    }
    this.worldContainer.addChild(this.layer4Vfx);

    // Layer 5 — Full-Canvas Living Atmosphere (Unclipped cloud shadows + ambient biome particles)
    this.layer5Atmosphere = new Container();
    this.worldContainer.addChild(this.layer5Atmosphere);

    // 5 drifting cloud shadow sprites spanning the full canvas
    const bounds = this.getVisibleWorldBounds();
    const spanW = Math.max(GRID_COLS, bounds.maxX - bounds.minX) + 4;
    const spanH = Math.max(GRID_ROWS, bounds.maxY - bounds.minY) + 4;
    this.cloudShadows = [];
    for (let i = 0; i < 5; i++) {
      const sp = new Sprite(this.tex.cloud);
      sp.anchor.set(0.5);
      sp.alpha = 0.12;
      this.layer5Atmosphere.addChild(sp);
      this.cloudShadows.push({
        x: bounds.minX - 2 + ((i * 3.3 + 1.1) % spanW),
        y: bounds.minY - 2 + ((i * 3.7 + 1.5) % spanH),
        vx: 0.22 + (i % 3) * 0.06,
        vy: 0.1 + (i % 2) * 0.04,
        scaleX: 2.6 + (i % 3) * 0.75,
        scaleY: 1.9 + (i % 2) * 0.55,
        alpha: 0.1 + (i % 2) * 0.03,
        sprite: sp,
      });
    }

    // Biome volumetric light shafts (sunlit god-rays / volcanic haze / boreal aurora ribbons)
    this.lightShafts = [];
    for (let i = 0; i < 3; i++) {
      const sh = new Sprite(this.tex.lightShaft);
      sh.anchor.set(0.5);
      sh.blendMode = 'add';
      sh.alpha = 0.08;
      this.layer5Atmosphere.addChild(sh);
      this.lightShafts.push(sh);
    }

    // Ambient biome particles
    this.ambientSprites = [];
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const sp = new Sprite(this.tex.glow);
      sp.anchor.set(0.5);
      this.layer5Atmosphere.addChild(sp);
      this.ambientSprites.push(sp);
    }

    // Pulsing crimson edge vignette when a Boss is alive (screen-space on stage above atmosphere)
    this.bossVignetteGfx = new Graphics();
    this.bossVignetteGfx.visible = false;
    stage.addChild(this.bossVignetteGfx);

    // Layer 6 — Batched Unit HP/Status Overlays, Spell Reticle, Power Node Badge, Floating Combat Texts
    this.layer6Ui = new Container();
    this.worldContainer.addChild(this.layer6Ui);

    this.unitOverlayGfx = new Graphics();
    this.layer6Ui.addChild(this.unitOverlayGfx);

    this.spellReticleContainer = new Container();
    this.spellReticleContainer.visible = false;
    this.spellReticleRune = new Sprite(this.tex.rune);
    this.spellReticleRune.anchor.set(0.5);
    this.spellReticleRune.blendMode = 'add';
    this.spellReticleGfx = new Graphics();
    this.spellReticleContainer.addChild(this.spellReticleRune, this.spellReticleGfx);
    this.layer6Ui.addChild(this.spellReticleContainer);

    this.nodeBadgeContainer = new Container();
    this.nodeBadgeContainer.visible = false;
    this.nodeBadgeBg = new Graphics();
    this.nodeBadgeText = new Text({
      text: '',
      style: {
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
        fontSize: 11,
        fontWeight: '800',
        fill: '#ffffff',
      },
    });
    this.nodeBadgeText.anchor.set(0.5);
    this.nodeBadgeContainer.addChild(this.nodeBadgeBg, this.nodeBadgeText);
    this.layer6Ui.addChild(this.nodeBadgeContainer);
  }

  private getFrame(name: string): Texture {
    const tex = this.sheet?.textures?.[name];
    return tex ?? Texture.WHITE;
  }

  // ---------------------------------------------------------------------------
  // Exact Public API (100% Compatible with src/main.ts)
  // ---------------------------------------------------------------------------

  private getVisibleWorldBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    const ts = Math.max(1, this.tileSize);
    return {
      minX: -this.boardX / ts,
      maxX: (this.cssWidth - this.boardX) / ts,
      minY: -this.boardY / ts,
      maxY: (this.cssHeight - this.boardY) / ts,
    };
  }

  private updateLayoutMetrics(cssWidth: number, cssHeight: number, dpr?: number): boolean {
    const safeW = Math.max(120, Math.floor(cssWidth));
    const safeH = Math.max(160, Math.floor(cssHeight));
    const resolvedDpr = clamp(
      dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1),
      1,
      3,
    );

    const newTileSize = Math.max(12, Math.floor(Math.min(safeW / GRID_COLS, safeH / GRID_ROWS)));
    const newBoardWidth = newTileSize * GRID_COLS;
    const newBoardHeight = newTileSize * GRID_ROWS;
    const newBoardX = Math.floor((safeW - newBoardWidth) / 2);

    // Smart multi-aspect vertical placement:
    // Tall portrait phones get breathing room above the Dark Portal + lush open meadow below for HUD
    const extraH = safeH - newBoardHeight;
    let newBoardY: number;
    if (safeH > safeW && extraH >= 110) {
      newBoardY = Math.min(Math.floor(extraH * 0.22), Math.floor(newTileSize * 0.7));
    } else if (safeH > safeW && extraH >= 70) {
      newBoardY = 8;
    } else {
      newBoardY = Math.floor(extraH / 2);
    }

    const changed =
      safeW !== this.cssWidth ||
      safeH !== this.cssHeight ||
      resolvedDpr !== this.dpr ||
      newTileSize !== this.tileSize ||
      newBoardX !== this.boardX ||
      newBoardY !== this.boardY;

    this.cssWidth = safeW;
    this.cssHeight = safeH;
    this.dpr = resolvedDpr;
    this.tileSize = newTileSize;
    this.boardWidth = newBoardWidth;
    this.boardHeight = newBoardHeight;
    this.boardX = newBoardX;
    this.boardY = newBoardY;

    return changed;
  }

  resize(cssWidth: number, cssHeight: number, dpr?: number): void {
    const prevW = this.cssWidth;
    const prevH = this.cssHeight;
    const changed = this.updateLayoutMetrics(cssWidth, cssHeight, dpr);

    if (this.ready && this.app) {
      const renderRes = Math.min(this.dpr, 2);
      this.app.renderer.resize(this.cssWidth, this.cssHeight, renderRes);
    } else {
      // Keep canvas CSS dimensions synchronized before Pixi finishes async init
      const styleW = `${this.cssWidth}px`;
      const styleH = `${this.cssHeight}px`;
      if (this.canvas.style.width !== styleW) this.canvas.style.width = styleW;
      if (this.canvas.style.height !== styleH) this.canvas.style.height = styleH;
    }

    if (changed) {
      this.terrainDirty = true;
      this.staticWorldDirty = true;
      this.backdropDirty = true;

      // Re-spread full-canvas atmosphere motes & clouds if viewport aspect/size shifted noticeably
      if (
        Math.abs(this.cssWidth - prevW) > 48 ||
        Math.abs(this.cssHeight - prevH) > 48
      ) {
        this.initAmbientData();
        const b = this.getVisibleWorldBounds();
        const spanW = Math.max(GRID_COLS, b.maxX - b.minX) + 4;
        const spanH = Math.max(GRID_ROWS, b.maxY - b.minY) + 4;
        for (let i = 0; i < this.cloudShadows.length; i++) {
          this.cloudShadows[i].x = b.minX - 2 + ((i * 3.3 + 1.1) % spanW);
          this.cloudShadows[i].y = b.minY - 2 + ((i * 3.7 + 1.5) % spanH);
        }
      }
    }
  }

  setMap(map: MapData, biome: BiomeConfig): void {
    this.map = map;
    this.biome = biome;
    this.terrainDirty = true;
    this.staticWorldDirty = true;
    this.backdropDirty = true;

    this.particles = [];
    this.rings = [];
    this.slashes = [];
    this.pillars = [];
    this.craters = [];
    this.bolts = [];
    this.beams = [];
    this.symbiosisFlares = [];
    this.gateFlashTimer = 0;
    this.shakeTime = 0;
    this.shakeIntensity = 0;

    // Clear managed dynamic actors so stale IDs from a previous run never linger
    this.clearDynamicActors();
    this.initAmbientData();
  }

  private getWebGLContext(): WebGLRenderingContext | WebGL2RenderingContext | null {
    const r = this.app?.renderer as unknown as {
      gl?: WebGLRenderingContext | WebGL2RenderingContext;
    } | null;
    return r?.gl ?? null;
  }

  getDiagnostics(engine: GameEngine | null): Record<string, unknown> {
    const gl = this.getWebGLContext();
    let glLost: boolean | null = null;
    let glErr: number | null = null;
    if (gl) {
      try {
        glLost = gl.isContextLost();
        glErr = glLost ? -1 : gl.getError();
      } catch {
        glErr = -2;
      }
    }

    const src = this.sheet?.textureSource;
    const sampleEnemies = Array.from(this.enemyActors.entries())
      .slice(0, 4)
      .map(([id, a]) => ({
        id,
        t: a.type,
        x: Math.round(a.container.x),
        y: Math.round(a.container.y),
        vis: a.container.visible && a.sprite.visible,
        a: Number(a.sprite.alpha.toFixed(2)),
        sx: Number(a.sprite.scale.x.toFixed(2)),
        sy: Number(a.sprite.scale.y.toFixed(2)),
        texW: a.sprite.texture?.width ?? 0,
        texWhite: a.sprite.texture === Texture.WHITE,
        texDead: Boolean(a.sprite.texture?.destroyed),
      }));

    const sampleTowers = Array.from(this.towerActors.entries())
      .slice(0, 4)
      .map(([id, a]) => ({
        id,
        x: Math.round(a.container.x),
        y: Math.round(a.container.y),
        vis: a.container.visible && a.sprite.visible,
        sx: Number(a.sprite.scale.x.toFixed(2)),
        texW: a.sprite.texture?.width ?? 0,
        texWhite: a.sprite.texture === Texture.WHITE,
        texDead: Boolean(a.sprite.texture?.destroyed),
      }));

    return {
      ready: this.ready,
      recovering: this.recovering,
      recoveryCount: this.recoveryCount,
      contextLost: this.contextLost,
      lostCount: this.contextLostCount,
      restoredCount: this.contextRestoredCount,
      glLost,
      glErr,
      cssW: this.cssWidth,
      cssH: this.cssHeight,
      canvasW: this.canvas.width,
      canvasH: this.canvas.height,
      dpr: this.dpr,
      tileSize: this.tileSize,
      boardX: this.boardX,
      boardY: this.boardY,
      atlasW: src?.width ?? 0,
      atlasH: src?.height ?? 0,
      atlasDead: Boolean(src?.destroyed),
      atlasGc: src?.autoGarbageCollect ?? null,
      terrainDead: Boolean(this.terrainTexture?.destroyed),
      worldVis: this.worldContainer?.visible ?? false,
      l2Vis: this.layer2Actors?.visible ?? false,
      l2Alpha: this.layer2Actors?.alpha ?? 0,
      l2Children: this.layer2Actors?.children.length ?? 0,
      towerActors: this.towerActors.size,
      enemyActors: this.enemyActors.size,
      knightActors: this.knightActors.size,
      particles: this.particles.length,
      wave: engine?.wave ?? -1,
      phase: engine?.phase ?? 'none',
      biome: engine?.biome ?? 'none',
      difficulty: engine?.difficulty ?? 'none',
      engTowers: engine?.towers.length ?? 0,
      engEnemies: engine ? engine.enemies.filter((e) => !e.dead && !e.reachedGate).length : 0,
      sampleEnemies: JSON.stringify(sampleEnemies),
      sampleTowers: JSON.stringify(sampleTowers),
    };
  }

  checkRenderHealth(engine: GameEngine | null): void {
    if (!this.ready || !engine) return;
    const now = performance.now();
    if (now - this.lastHealthCheckTime < 3000) return;
    this.lastHealthCheckTime = now;

    const issues: string[] = [];
    const gl = this.getWebGLContext();
    if (gl) {
      try {
        if (gl.isContextLost()) {
          issues.push('gl_context_lost');
        } else {
          const err = gl.getError();
          if (err !== 0) {
            issues.push(`gl_err_0x${err.toString(16)}`);
          }
        }
      } catch {
        issues.push('gl_query_threw');
      }
    }

    const src = this.sheet?.textureSource;
    if (!src || src.destroyed || src.width === 0) {
      issues.push('atlas_source_invalid');
    }

    if (!this.layer2Actors || !this.layer2Actors.visible || this.layer2Actors.alpha <= 0) {
      issues.push('layer2_hidden');
    }

    const activeEnemies = engine.enemies.filter((e) => !e.dead && !e.reachedGate).length;
    if (activeEnemies > 0 && this.enemyActors.size === 0) {
      issues.push(`missing_enemy_actors(${activeEnemies})`);
    }
    if (engine.towers.length > 0 && this.towerActors.size === 0) {
      issues.push(`missing_tower_actors(${engine.towers.length})`);
    }

    for (const actor of this.enemyActors.values()) {
      if (
        actor.sprite.texture === Texture.WHITE ||
        actor.sprite.texture?.destroyed ||
        !Number.isFinite(actor.container.x) ||
        !Number.isFinite(actor.sprite.scale.x) ||
        actor.sprite.scale.y === 0
      ) {
        issues.push('bad_enemy_sprite');
        break;
      }
    }

    for (const actor of this.towerActors.values()) {
      if (
        actor.sprite.texture === Texture.WHITE ||
        actor.sprite.texture?.destroyed ||
        !Number.isFinite(actor.container.x) ||
        !Number.isFinite(actor.sprite.scale.x) ||
        actor.sprite.scale.y === 0
      ) {
        issues.push('bad_tower_sprite');
        break;
      }
    }

    if (issues.length > 0) {
      telemetry.logDedup(
        'render_anomaly',
        `Render anomaly: ${issues.join(', ')}`,
        'error',
        10_000,
        this.getDiagnostics(engine),
        true,
      );

      // Auto-recover if WebGL left a stale INVALID_OPERATION (0x502) or invalid atlas after context restore
      if (
        !this.recovering &&
        this.recoveryCount < 4 &&
        (issues.includes('atlas_source_invalid') ||
          (this.contextRestoredCount > 0 && issues.includes('gl_err_0x502')))
      ) {
        void this.recoverRenderer(`watchdog:${issues.join(',')}`);
      }
    }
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
  // Event Ingestion & VFX Simulation
  // ---------------------------------------------------------------------------

  ingestEvents(events: VisualEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'hit':
          this.spawnBurst(ev.x, ev.y, 4, 0xfff0cc, 1.8, 0.22, 'spark', 0.14, true, 0.5);
          break;

        case 'crit':
          this.spawnBurst(ev.x, ev.y, 10, 0xffd740, 2.8, 0.36, 'star', 0.18, true, 0.4);
          this.spawnBurst(ev.x, ev.y, 6, 0xffffff, 3.2, 0.24, 'spark', 0.16, true, 0.3);
          this.pushRing(ev.x, ev.y, 0.1, 0.62, 0xffe082, 0.9, 0.24);
          break;

        case 'shatter':
          this.spawnBurst(ev.x, ev.y, 16, 0x9ef0ff, 3.4, 0.48, 'spark', 0.22, true, 1.2);
          this.spawnBurst(ev.x, ev.y, 8, 0xffffff, 2.2, 0.32, 'star', 0.16, true, 0.4);
          this.spawnBurst(ev.x, ev.y, 5, 0xb8f4ff, 1.1, 0.44, 'smoke', 0.38, false, -0.4);
          this.pushRing(ev.x, ev.y, 0.12, 1.0, 0x9ef4ff, 0.95, 0.34);
          this.triggerShake(0.14, 2.8);
          break;

        case 'superconduct':
          this.spawnBurst(ev.x, ev.y, 14, 0x7ae2ff, 3.3, 0.36, 'spark', 0.2, true, 0.2);
          this.spawnBurst(ev.x, ev.y, 8, 0xe88cff, 2.6, 0.34, 'star', 0.18, true, -0.3);
          this.pushRing(ev.x, ev.y, 0.12, 0.85, 0x9ce2ff, 0.95, 0.28);
          break;

        case 'symbiosis_trigger': {
          const col = hexToNumber(ev.color, 0x67e8f9);
          this.pushRing(ev.x, ev.y, 0.1, 0.95, col, 0.95, 0.36);
          this.spawnBurst(ev.x, ev.y, 12, col, 2.8, 0.42, 'star', 0.19, true, -0.5);
          if (ev.targetX !== undefined && ev.targetY !== undefined) {
            if (this.symbiosisFlares.length >= 16) this.symbiosisFlares.shift();
            this.symbiosisFlares.push({
              x1: ev.x,
              y1: ev.y,
              x2: ev.targetX,
              y2: ev.targetY,
              color: col,
              life: 0.55,
              maxLife: 0.55,
            });
            this.spawnBurst(ev.targetX, ev.targetY, 9, col, 2.4, 0.36, 'spark', 0.18, true, 0.1);
            this.pushRing(ev.targetX, ev.targetY, 0.08, 0.72, col, 0.85, 0.3);
          }
          break;
        }

        case 'lightning':
          if (ev.chainPoints && ev.chainPoints.length >= 2) {
            const col = hexToNumber(ev.color, 0x9be2ff);
            this.bolts.push({
              points: ev.chainPoints.map((p) => ({ x: p.x, y: p.y })),
              color: col,
              life: 0.26,
              maxLife: 0.26,
              seed: Math.floor(Math.random() * 10000),
            });
            for (let i = 1; i < ev.chainPoints.length; i++) {
              const pt = ev.chainPoints[i];
              this.spawnBurst(pt.x, pt.y, 6, 0x9be8ff, 2.3, 0.24, 'spark', 0.16, true, 0.2);
              this.pushRing(pt.x, pt.y, 0.06, 0.36, col, 0.75, 0.18);
            }
          }
          break;

        case 'explosion': {
          const r = ev.radius ?? 1.25;
          const isThunder = ev.color === '#90caf9';
          const mainCol = isThunder ? 0x80d8ff : 0xff7b29;
          const hotCol = isThunder ? 0xffffff : 0xffe484;
          this.pushRing(ev.x, ev.y, 0.14, r * 1.05, mainCol, 0.95, 0.36);
          this.pushRing(ev.x, ev.y, 0.08, r * 0.65, hotCol, 0.9, 0.22);
          this.spawnBurst(ev.x, ev.y, 16, mainCol, 3.4, 0.44, 'spark', 0.22, true, 1.3);
          this.spawnBurst(ev.x, ev.y, 8, hotCol, 2.6, 0.3, 'glow', 0.34, true, 0.2);
          this.spawnBurst(ev.x, ev.y, 6, 0x302724, 1.2, 0.62, 'smoke', 0.48, false, -0.8);
          this.pushCrater(ev.x, ev.y, r * 0.55);
          this.triggerShake(0.16, 3.2);
          break;
        }

        case 'meteor_cast':
          this.pushRing(ev.x, ev.y, (ev.radius ?? 1.75) * 1.1, (ev.radius ?? 1.75) * 0.45, 0xff7043, 0.75, 0.44);
          break;

        case 'meteor_impact': {
          const r = ev.radius ?? 1.75;
          // Blinding flash + dual fire shockwave rings + 28 molten sparks + smoke + scorched crater!
          this.pushRing(ev.x, ev.y, 0.2, r * 1.25, 0xff8a24, 1.0, 0.48);
          this.pushRing(ev.x, ev.y, 0.12, r * 0.85, 0xfff3a8, 1.0, 0.28);
          this.spawnBurst(ev.x, ev.y, 26, 0xff7818, 4.5, 0.58, 'spark', 0.26, true, 1.6);
          this.spawnBurst(ev.x, ev.y, 14, 0xfff18c, 3.4, 0.36, 'glow', 0.42, true, 0.3);
          this.spawnBurst(ev.x, ev.y, 10, 0x261c19, 1.6, 0.85, 'smoke', 0.62, false, -1.1);
          this.pushCrater(ev.x, ev.y, r * 0.82);
          this.triggerShake(0.32, 6.2);
          break;
        }

        case 'freeze':
          this.spawnBurst(ev.x, ev.y, 8, 0xa8f0ff, 2.0, 0.34, 'spark', 0.16, true, 0.4);
          this.pushRing(ev.x, ev.y, 0.08, 0.45, 0x80e8ff, 0.7, 0.24);
          break;

        case 'nova': {
          const r = ev.radius ?? 2.35;
          const col = hexToNumber(ev.color, 0x70dcff);
          this.pushRing(ev.x, ev.y, 0.16, r * 1.06, col, 1.0, 0.5);
          this.pushRing(ev.x, ev.y, 0.1, r * 0.72, 0xffffff, 0.85, 0.32);
          this.spawnBurst(ev.x, ev.y, 24, 0xbef5ff, 3.8, 0.54, 'spark', 0.22, true, 0.4);
          this.spawnBurst(ev.x, ev.y, 10, 0xd8f8ff, 1.8, 0.55, 'smoke', 0.48, false, -0.35);
          this.triggerShake(0.16, 2.6);
          break;
        }

        case 'heal':
          this.pushRing(ev.x, ev.y, 0.1, 0.7, 0x69f0ae, 0.8, 0.44);
          this.spawnBurst(ev.x, ev.y, 9, 0x76ffb8, 1.4, 0.54, 'star', 0.16, true, -1.8);
          break;

        case 'boss_roar': {
          const r = ev.radius ?? 3.0;
          const col =
            ev.enemyType === 'boss_malakor'
              ? 0x69f0ae
              : ev.enemyType === 'boss_ignis'
                ? 0xff6e30
                : 0xff4747;
          this.pushRing(ev.x, ev.y, 0.22, r, col, 1.0, 0.58);
          this.pushRing(ev.x, ev.y, 0.14, r * 0.65, 0xffffff, 0.7, 0.34);
          this.spawnBurst(ev.x, ev.y, 20, col, 3.6, 0.48, 'spark', 0.22, true, 0.3);
          this.triggerShake(0.28, 4.8);
          break;
        }

        case 'scorch':
          if (ev.targetX !== undefined && ev.targetY !== undefined) {
            this.beams.push({
              x1: ev.x,
              y1: ev.y,
              x2: ev.targetX,
              y2: ev.targetY,
              life: 0.46,
              maxLife: 0.46,
            });
            this.spawnBurst(ev.targetX, ev.targetY, 18, 0xff6a18, 2.8, 0.52, 'spark', 0.2, true, -1.2);
            this.spawnBurst(ev.targetX, ev.targetY, 6, 0x2a1a16, 1.0, 0.6, 'smoke', 0.42, false, -0.9);
            this.pushRing(ev.targetX, ev.targetY, 0.1, 0.75, 0xff7043, 0.9, 0.34);
          }
          break;

        case 'kill': {
          const def = ev.enemyType ? ENEMIES[ev.enemyType] : null;
          const isBoss = def?.isBoss ?? false;
          const col = hexToNumber(def?.accentColor, 0xffe082);
          this.spawnBurst(
            ev.x,
            ev.y,
            isBoss ? 30 : 9,
            col,
            isBoss ? 4.2 : 2.3,
            isBoss ? 0.68 : 0.36,
            'spark',
            isBoss ? 0.26 : 0.16,
            true,
            0.8,
          );
          this.spawnBurst(
            ev.x,
            ev.y,
            isBoss ? 14 : 4,
            0xffd952,
            2.1,
            0.48,
            'star',
            isBoss ? 0.22 : 0.15,
            true,
            -1.9,
          );
          if (isBoss) {
            this.pushRing(ev.x, ev.y, 0.2, 2.4, 0xffd54f, 1.0, 0.58);
            this.pushRing(ev.x, ev.y, 0.12, 1.6, 0xffffff, 0.9, 0.36);
            this.pushPillar(ev.x, ev.y, 1.2, 3.6, 0xffe082, 0.55);
            this.triggerShake(0.36, 6.4);
          }
          break;
        }

        case 'gold':
          this.spawnBurst(ev.x, ev.y, 10, 0xffdf54, 2.1, 0.52, 'star', 0.17, true, -2.1);
          break;

        case 'knight_clash': {
          const ang = (Math.random() - 0.5) * 1.4;
          this.pushSlash(ev.x, ev.y, ang, 0.68, 0xfff3c4, 0.2);
          this.spawnBurst(ev.x, ev.y, 7, 0xffe082, 2.5, 0.24, 'spark', 0.15, true, 0.6);
          break;
        }

        case 'warp':
          this.pushRing(ev.x, ev.y, 0.68, 0.06, 0xe052ff, 0.95, 0.34);
          this.spawnBurst(ev.x, ev.y, 12, 0xea80fc, 2.4, 0.38, 'star', 0.16, true, -0.4);
          break;

        case 'spell_vanguard':
          // Twin vertical sapphire-gold celestial light pillars crashing down!
          this.pushPillar(ev.x - 0.26, ev.y, 0.72, 3.8, 0x70d4ff, 0.62);
          this.pushPillar(ev.x + 0.26, ev.y, 0.72, 3.8, 0xffe28a, 0.58);
          this.pushRing(ev.x, ev.y, 0.15, ev.radius ?? 1.25, 0x8ad8ff, 0.95, 0.48);
          this.spawnBurst(ev.x, ev.y, 18, 0xb8ecff, 2.6, 0.5, 'star', 0.18, true, -1.6);
          this.triggerShake(0.14, 2.4);
          break;

        case 'tower_build':
        case 'tower_upgrade': {
          const isUpgrade = ev.type === 'tower_upgrade';
          this.pushPillar(ev.x, ev.y, isUpgrade ? 0.92 : 0.72, isUpgrade ? 3.2 : 2.5, isUpgrade ? 0xffdf66 : 0xfff3d4, isUpgrade ? 0.52 : 0.42);
          this.pushRing(ev.x, ev.y, 0.16, isUpgrade ? 1.05 : 0.82, isUpgrade ? 0xffe082 : 0xffffff, 0.9, 0.38);
          this.spawnBurst(
            ev.x,
            ev.y,
            isUpgrade ? 16 : 11,
            isUpgrade ? 0xffd740 : 0xfff0c8,
            2.4,
            0.48,
            'star',
            0.18,
            true,
            -1.4,
          );
          break;
        }

        case 'tower_sell':
          this.spawnBurst(ev.x, ev.y, 14, 0xffd54f, 2.5, 0.48, 'star', 0.17, true, -1.8);
          break;

        case 'life_lost':
          this.gateFlashTimer = 0.75;
          this.pushRing(ev.x, ev.y, 0.2, 1.7, 0xff4242, 1.0, 0.48);
          this.spawnBurst(ev.x, ev.y, 14, 0xff5252, 2.8, 0.42, 'spark', 0.2, true, 0.5);
          this.triggerShake(0.28, 5.0);
          break;

        case 'wave_start':
          this.pushRing(ev.x, ev.y, 0.18, 1.6, 0xd17aff, 0.95, 0.5);
          this.spawnBurst(ev.x, ev.y, 14, 0xe08cff, 2.4, 0.46, 'star', 0.18, true, -0.5);
          break;

        case 'wave_clear':
        case 'victory':
        case 'decree_pick':
          this.pushPillar(ev.x, ev.y, 1.0, 3.2, 0xffdf66, 0.55);
          this.spawnBurst(ev.x, ev.y, 20, 0xffd54f, 3.2, 0.68, 'star', 0.2, true, -1.1);
          break;

        case 'defeat':
          this.gateFlashTimer = 1.2;
          this.triggerShake(0.38, 6.0);
          break;
      }
    }
  }

  updateEffects(dt: number): void {
    const safeDt = Math.min(0.1, Math.max(0, dt));
    this.effectTime += safeDt;

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - safeDt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }
    if (this.gateFlashTimer > 0) {
      this.gateFlashTimer = Math.max(0, this.gateFlashTimer - safeDt);
    }

    // Update VFX particles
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

    // Update shock rings
    write = 0;
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      r.life -= safeDt;
      if (r.life <= 0) continue;
      this.rings[write++] = r;
    }
    this.rings.length = write;

    // Update sword slashes
    write = 0;
    for (let i = 0; i < this.slashes.length; i++) {
      const s = this.slashes[i];
      s.life -= safeDt;
      if (s.life <= 0) continue;
      this.slashes[write++] = s;
    }
    this.slashes.length = write;

    // Update celestial light pillars
    write = 0;
    for (let i = 0; i < this.pillars.length; i++) {
      const p = this.pillars[i];
      p.life -= safeDt;
      if (p.life <= 0) continue;
      this.pillars[write++] = p;
    }
    this.pillars.length = write;

    // Update scorched craters (7s lifetime)
    write = 0;
    for (let i = 0; i < this.craters.length; i++) {
      const c = this.craters[i];
      c.life -= safeDt;
      if (c.life <= 0) continue;
      this.craters[write++] = c;
    }
    this.craters.length = write;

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

    // Update symbiosis combo tether flares
    write = 0;
    for (let i = 0; i < this.symbiosisFlares.length; i++) {
      const f = this.symbiosisFlares[i];
      f.life -= safeDt;
      if (f.life <= 0) continue;
      this.symbiosisFlares[write++] = f;
    }
    this.symbiosisFlares.length = write;

    // Update drifting cloud shadows across full visible canvas bounds
    const bounds = this.getVisibleWorldBounds();
    const cloudMinX = bounds.minX - 3.2;
    const cloudMaxX = bounds.maxX + 3.2;
    const cloudMinY = bounds.minY - 2.6;
    const cloudMaxY = bounds.maxY + 2.6;
    for (const c of this.cloudShadows) {
      c.x += c.vx * safeDt;
      c.y += c.vy * safeDt;
      if (c.x > cloudMaxX) c.x = cloudMinX;
      if (c.y > cloudMaxY) c.y = cloudMinY;
    }

    // Update biome ambient particles across full visible canvas edge-to-edge
    const moteMinX = bounds.minX - 0.5;
    const moteMaxX = bounds.maxX + 0.5;
    const moteMinY = bounds.minY - 0.5;
    const moteMaxY = bounds.maxY + 0.5;
    const biomeId = this.biome?.id ?? 'emerald';
    for (const m of this.ambientMotes) {
      if (biomeId === 'emerald') {
        m.x += (m.vx + Math.sin(this.effectTime * 1.4 + m.phase) * 0.2) * safeDt;
        m.y += (m.vy + Math.cos(this.effectTime * 1.1 + m.phase) * 0.14) * safeDt;
      } else if (biomeId === 'ashen') {
        m.x += (m.vx + Math.sin(this.effectTime * 2.4 + m.phase) * 0.26) * safeDt;
        m.y += m.vy * safeDt;
      } else {
        m.x += (m.vx + Math.sin(this.effectTime * 1.5 + m.phase) * 0.22) * safeDt;
        m.y += m.vy * safeDt;
      }
      if (m.x < moteMinX) m.x = moteMaxX;
      if (m.x > moteMaxX) m.x = moteMinX;
      if (m.y < moteMinY) m.y = moteMaxY;
      if (m.y > moteMaxY) m.y = moteMinY;
    }
  }

  private triggerShake(duration: number, intensity: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private pushRing(
    x: number,
    y: number,
    startR: number,
    endR: number,
    color: number,
    alpha: number,
    maxLife: number,
  ): void {
    if (this.rings.length >= MAX_RINGS) this.rings.shift();
    this.rings.push({ x, y, startR, endR, color, alpha, life: maxLife, maxLife });
  }

  private pushSlash(
    x: number,
    y: number,
    angle: number,
    scale: number,
    color: number,
    maxLife: number,
  ): void {
    if (this.slashes.length >= MAX_SLASHES) this.slashes.shift();
    this.slashes.push({ x, y, angle, scale, color, life: maxLife, maxLife });
  }

  private pushPillar(
    x: number,
    y: number,
    width: number,
    height: number,
    color: number,
    maxLife: number,
  ): void {
    if (this.pillars.length >= MAX_PILLARS) this.pillars.shift();
    this.pillars.push({ x, y, width, height, color, life: maxLife, maxLife });
  }

  private pushCrater(x: number, y: number, radius: number): void {
    if (this.craters.length >= MAX_CRATERS) this.craters.shift();
    this.craters.push({
      x,
      y,
      radius,
      rotation: Math.random() * Math.PI * 2,
      life: 7.0,
      maxLife: 7.0,
    });
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    color: number,
    speed: number,
    maxLife: number,
    texKind: ParticleTexKind,
    size: number,
    additive = true,
    gravity = 0.6,
  ): void {
    const cap = this.getEffectiveMaxParticles();
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= cap) {
        this.particles.shift();
      }
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.3 + Math.random() * 0.9);
      const life = maxLife * (0.65 + Math.random() * 0.45);
      const sz = size * (0.72 + Math.random() * 0.56);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (gravity < 0 ? 0.35 : 0.2),
        size: sz,
        endSize: texKind === 'smoke' ? sz * 1.9 : sz * 0.2,
        color,
        alpha: texKind === 'smoke' ? 0.55 : 1.0,
        life,
        maxLife: life,
        gravity,
        drag: texKind === 'smoke' ? 0.94 : 0.91,
        texKind,
        additive,
        alignVelocity: texKind === 'spark',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 8,
      });
    }
  }

  private spawnSingleParticle(p: VfxParticle): void {
    const cap = this.getEffectiveMaxParticles();
    if (this.particles.length >= cap) {
      this.particles.shift();
    }
    this.particles.push(p);
  }

  private initAmbientData(): void {
    const biomeId = this.biome?.id ?? 'emerald';
    const bounds = this.getVisibleWorldBounds();
    const spanX = Math.max(GRID_COLS, bounds.maxX - bounds.minX);
    const spanY = Math.max(GRID_ROWS, bounds.maxY - bounds.minY);
    this.ambientMotes = [];
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const rx = ((i * 0.381966 + 0.17) % 1);
      const ry = ((i * 0.618034 + 0.29) % 1);
      const x = bounds.minX + rx * spanX;
      const y = bounds.minY + ry * spanY;
      if (biomeId === 'emerald') {
        const isLeaf = i % 3 === 0;
        this.ambientMotes.push({
          x,
          y,
          vx: isLeaf ? 0.26 + (i % 4) * 0.05 : (i % 2 === 0 ? 0.08 : -0.08),
          vy: isLeaf ? 0.18 + (i % 3) * 0.04 : -0.04 + (i % 3) * 0.03,
          size: isLeaf ? 0.14 : 0.18 + (i % 3) * 0.05,
          phase: i * 1.37,
          kind: isLeaf ? 'leaf' : 'firefly',
          tint: isLeaf ? 0x8cd95b : i % 2 === 0 ? 0xeeff8a : 0xffdf78,
        });
      } else if (biomeId === 'ashen') {
        this.ambientMotes.push({
          x,
          y,
          vx: 0.14 - (i % 4) * 0.07,
          vy: -(0.42 + (i % 5) * 0.14),
          size: 0.14 + (i % 3) * 0.05,
          phase: i * 1.61,
          kind: 'ember',
          tint: i % 3 === 0 ? 0xffe070 : 0xff7b2e,
        });
      } else {
        this.ambientMotes.push({
          x,
          y,
          vx: 0.34 + (i % 4) * 0.09,
          vy: 0.62 + (i % 5) * 0.15,
          size: 0.12 + (i % 3) * 0.04,
          phase: i * 1.19,
          kind: 'snow',
          tint: i % 3 === 0 ? 0xd2f4ff : 0xffffff,
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Baked Terrain, Outer Backdrop & Static World Props Rebuild
  // ---------------------------------------------------------------------------

  private rebuildBackdropIfNeeded(): void {
    if (!this.backdropDirty || !this.backdropGfx) return;
    const g = this.backdropGfx;
    const biomeId = this.biome?.id ?? 'emerald';
    const colors = BIOME_BACKDROP[biomeId];
    const w = this.cssWidth;
    const h = this.cssHeight;

    // Seamless biome-matched safety fill behind full-bleed terrain (zero black slivers under camera shake)
    if (this.app) {
      this.app.renderer.background.color = colors.bg;
    }
    g.clear();
    g.rect(0, 0, w, h).fill({ color: colors.bg, alpha: 1 });

    this.backdropDirty = false;
  }

  private rebuildTerrainIfNeeded(): void {
    if (!this.terrainDirty || !this.map || !this.biome || !this.terrainSprite) return;

    // Oversize baked terrain slightly beyond viewport so even max camera shake never reveals an edge
    const shakeBleed = 12;
    const bakeW = this.cssWidth + shakeBleed * 2;
    const bakeH = this.cssHeight + shakeBleed * 2;
    const maxDim = Math.max(bakeW, bakeH, 1);
    const bakeRes = Math.min(this.dpr, 2, 4096 / maxDim);

    const offscreen = bakeTerrainCanvas(
      this.map,
      this.biome,
      bakeW,
      bakeH,
      this.boardX + shakeBleed,
      this.boardY + shakeBleed,
      this.tileSize,
      bakeRes,
    );

    // Destroy previous terrain texture cleanly to prevent GPU memory leaks
    if (this.terrainTexture) {
      this.terrainTexture.destroy(true);
      this.terrainTexture = null;
    }

    const source = new CanvasSource({
      resource: offscreen,
      resolution: bakeRes,
      scaleMode: 'linear',
    });
    this.terrainTexture = new Texture({ source });
    this.terrainSprite.texture = this.terrainTexture;
    this.terrainSprite.position.set(-this.boardX - shakeBleed, -this.boardY - shakeBleed);
    this.terrainSprite.width = bakeW;
    this.terrainSprite.height = bakeH;

    this.terrainDirty = false;
  }

  private rebuildStaticWorldIfNeeded(): void {
    if (!this.staticWorldDirty || !this.map || !this.biome || !this.layer2Actors || !this.tex) {
      return;
    }

    // 1. Clean up old static prop containers
    for (const c of this.staticActorContainers) {
      c.parent?.removeChild(c);
      c.destroy({ children: true });
    }
    this.staticActorContainers = [];
    this.swayingTrees = [];

    if (this.portalContainer) {
      this.portalContainer.parent?.removeChild(this.portalContainer);
      this.portalContainer.destroy({ children: true });
      this.portalContainer = null;
    }
    if (this.castleContainer) {
      this.castleContainer.parent?.removeChild(this.castleContainer);
      this.castleContainer.destroy({ children: true });
      this.castleContainer = null;
    }

    // 2. Clean up animated terrain overlays (Power Node halos & pond ripples)
    if (this.terrainAnimLayer) {
      const removed = this.terrainAnimLayer.removeChildren();
      for (const ch of removed) ch.destroy({ children: true });
    }
    this.nodeAnimActors = [];
    this.pondRippleActors = [];

    const ts = this.tileSize;
    const map = this.map;
    const biomeId = this.biome.id;
    const treeFrame =
      biomeId === 'frostpeak'
        ? 'prop_tree_pine'
        : biomeId === 'ashen'
          ? 'prop_tree_ashen'
          : 'prop_tree_oak';

    // 3. Animated Power Node Rune Halos & Pond Ripples (Layer 0 anim)
    if (this.terrainAnimLayer) {
      for (const node of map.specialNodes) {
        const cx = (node.col + 0.5) * ts;
        const cy = (node.row + 0.5) * ts;
        const color =
          node.type === 'leyline' ? 0xc89bff : node.type === 'watchrock' ? 0xffd54f : 0x62f4ff;

        const glow = new Sprite(this.tex.glow);
        glow.anchor.set(0.5);
        glow.blendMode = 'add';
        glow.tint = color;
        glow.position.set(cx, cy);
        glow.width = ts * 1.15;
        glow.height = ts * 1.15;
        glow.alpha = 0.28;

        const rune = new Sprite(this.tex.rune);
        rune.anchor.set(0.5);
        rune.blendMode = 'add';
        rune.tint = color;
        rune.position.set(cx, cy);
        rune.width = ts * 0.92;
        rune.height = ts * 0.92;
        rune.alpha = 0.58;

        this.terrainAnimLayer.addChild(glow, rune);
        this.nodeAnimActors.push({ col: node.col, row: node.row, type: node.type, rune, glow });
      }

      for (const prop of map.props) {
        if (prop.kind !== 'pond') continue;
        const ring = new Sprite(this.tex.ring);
        ring.anchor.set(0.5);
        ring.blendMode = 'add';
        ring.tint = biomeId === 'ashen' ? 0xffb347 : 0xb8f4ff;
        ring.position.set(prop.x * ts, prop.y * ts);
        this.terrainAnimLayer.addChild(ring);
        this.pondRippleActors.push({
          x: prop.x,
          y: prop.y,
          scale: prop.scale,
          phase: prop.col * 1.7 + prop.row * 2.3,
          ring,
        });
      }
    }

    // 4. In-map Y-Sorted Swaying Trees & Ruin Arches
    for (const prop of map.props) {
      if (prop.kind === 'tree' || prop.kind === 'pine' || prop.kind === 'dead_tree') {
        const frame =
          prop.kind === 'pine'
            ? 'prop_tree_pine'
            : prop.kind === 'dead_tree'
              ? 'prop_tree_ashen'
              : treeFrame;
        this.createSwayingTree(
          prop.x,
          prop.y + 0.18,
          frame,
          prop.scale * 1.38,
          prop.variant % 2 === 1 ? -1 : 1,
        );
      } else if (prop.kind === 'ruins') {
        this.createRuinArch(prop.x, prop.y + 0.14, prop.scale * 1.24, prop.variant % 2 === 1 ? -1 : 1);
      }
    }

    // 5. Lush Framing Forest Border Clusters around outer perimeter (never blocking playable grass/road!)
    const seedNum = seedToNumber(map.seed);
    const placeBorderTree = (wx: number, wy: number, idx: number, sizeScale: number) => {
      const flip = hash2d(idx, 7, seedNum) > 0.5 ? -1 : 1;
      const sc = sizeScale * (0.9 + hash2d(idx, 8, seedNum) * 0.32);
      this.createSwayingTree(wx, wy, treeFrame, sc, flip);
    };

    // Left & Right edge forest fringe (scales smoothly to lush multi-row flanks on iPad / Desktop / Ultrawide!)
    const sideTiles = this.boardX / ts;
    const bottomSpare = this.cssHeight - (this.boardY + this.boardHeight);
    const extraSideRows =
      sideTiles >= 0.45 ? Math.min(6, Math.max(2, Math.ceil(sideTiles / 0.85) + 1)) : 1;
    const flankMinRow = this.boardY >= ts * 0.45 ? -1 : 0;
    const flankMaxRow = bottomSpare >= ts * 0.65 ? GRID_ROWS : GRID_ROWS - 1;
    let borderIdx = 0;

    for (let layer = 0; layer < extraSideRows; layer++) {
      const xOffset = layer === 0 ? (sideTiles < 0.45 ? 0.58 : 0.52) : 0.52 + layer * 0.84;
      if (layer > 0 && xOffset > sideTiles + 0.9) break;
      const densityCutoff = layer === 0 ? 0.26 : 0.34;
      const layerScale = 1.28 + Math.min(layer, 3) * 0.05;

      for (let r = flankMinRow; r <= flankMaxRow; r++) {
        // Left flank
        if (hash2d(r, 100 + layer * 17, seedNum) > densityCutoff) {
          const jitterX = (hash2d(r, 110 + layer * 17, seedNum) - 0.5) * 0.24;
          const jitterY = (hash2d(r, 120 + layer * 17, seedNum) - 0.5) * 0.44;
          placeBorderTree(-xOffset + jitterX, r + 0.65 + jitterY, borderIdx++, layerScale);
        }
        // Right flank
        if (hash2d(r, 200 + layer * 17, seedNum) > densityCutoff) {
          const jitterX = (hash2d(r, 210 + layer * 17, seedNum) - 0.5) * 0.24;
          const jitterY = (hash2d(r, 220 + layer * 17, seedNum) - 0.5) * 0.44;
          placeBorderTree(GRID_COLS + xOffset + jitterX, r + 0.65 + jitterY, borderIdx++, layerScale);
        }
      }
    }

    // Top-corner framing boughs (when viewport has top headroom, staying well clear of Dark Portal!)
    if (this.boardY >= ts * 0.45) {
      const topY = -Math.min(0.28, (this.boardY / ts) * 0.26);
      for (let c = 0; c < GRID_COLS; c++) {
        if (Math.abs(c - map.portalTile.col) <= 1) continue;
        if (map.tiles[0][c] === 'road') continue;
        // Favor outer left/right corners cleanly on portrait while framing the upper verge
        const isCorner = c <= 1 || c >= GRID_COLS - 2;
        const threshold = isCorner ? 0.3 : 0.54;
        if (hash2d(c, 300, seedNum) > threshold) {
          placeBorderTree(
            c + 0.5 + (hash2d(c, 301, seedNum) - 0.5) * 0.25,
            topY,
            borderIdx++,
            1.18,
          );
        }
      }
    }

    // Bottom corner framing trees:
    // - Landscape with spare bottom margin: classic corner framing
    // - Tall portrait phones with tall bottom meadow (>= 1.4 tiles): 1–2 subtle trees tucked strictly
    //   into the far outer bottom-left/bottom-right edges so the center Wave Banner & Castle stay wide open!
    if (this.cssWidth > this.cssHeight && bottomSpare >= ts * 0.65) {
      for (const c of [0, 1, GRID_COLS - 2, GRID_COLS - 1]) {
        if (Math.abs(c - map.gateTile.col) <= 1) continue;
        if (hash2d(c, 400, seedNum) > 0.35) {
          placeBorderTree(
            c + 0.5 + (hash2d(c, 401, seedNum) - 0.5) * 0.2,
            GRID_ROWS + 0.58,
            borderIdx++,
            1.26,
          );
        }
      }
    } else if (this.cssHeight >= this.cssWidth && bottomSpare >= ts * 1.4) {
      const deepY = GRID_ROWS + Math.min(1.65, (bottomSpare / ts) * 0.64);
      const farEdges: Array<{ wx: number; seedCol: number }> = [
        { wx: 0.1, seedCol: 10 },
        { wx: GRID_COLS - 0.1, seedCol: 20 },
      ];
      for (const edge of farEdges) {
        if (Math.abs(edge.wx - (map.gateTile.col + 0.5)) < 2.1) continue;
        placeBorderTree(
          edge.wx + (hash2d(edge.seedCol, 410, seedNum) - 0.5) * 0.14,
          deepY + (hash2d(edge.seedCol, 411, seedNum) - 0.5) * 0.18,
          borderIdx++,
          1.16,
        );
      }
    }

    // 6. Dark Portal Landmark at map.portalTile (anchored at bottom of row 0 so arch never clips on portrait!)
    {
      const px = (map.portalTile.col + 0.5) * ts;
      const py = (map.portalTile.row + 0.94) * ts;
      const c = new Container();
      c.position.set(px, py);
      c.zIndex = Math.round((map.portalTile.row + 0.94) * 100);

      const targetSize = ts * 1.32;

      const shadow = new Sprite(this.tex.shadow);
      shadow.anchor.set(0.5);
      shadow.width = ts * 1.38;
      shadow.height = ts * 0.56;
      shadow.y = ts * 0.03;

      const glow = new Sprite(this.tex.glow);
      glow.anchor.set(0.5);
      glow.blendMode = 'add';
      glow.tint = 0xc94bff;
      glow.width = ts * 1.65;
      glow.height = ts * 1.65;
      glow.y = -targetSize * 0.42;
      glow.alpha = 0.55;

      const sp = new Sprite(this.getFrame('prop_dark_portal'));
      sp.anchor.set(0.5, 0.9);
      const scale = targetSize / Math.max(1, sp.texture.height);
      sp.scale.set(scale);

      const vortex = new Sprite(this.tex.rune);
      vortex.anchor.set(0.5);
      vortex.blendMode = 'add';
      vortex.tint = 0xe878ff;
      vortex.width = targetSize * 0.52;
      vortex.height = targetSize * 0.64;
      vortex.y = -targetSize * 0.42;
      vortex.alpha = 0.72;

      c.addChild(shadow, glow, sp, vortex);
      this.layer2Actors.addChild(c);

      this.portalContainer = c;
      this.portalSprite = sp;
      this.portalVortex = vortex;
      this.portalGlow = glow;
    }

    // 7. Spellkeep Castle Gatehouse Landmark at map.gateTile
    {
      const gx = (map.gateTile.col + 0.5) * ts;
      const gy = (map.gateTile.row + 0.92) * ts;
      const c = new Container();
      c.position.set(gx, gy);
      c.zIndex = Math.round((map.gateTile.row + 0.92) * 100);

      const targetSize = ts * 1.66;

      const shadow = new Sprite(this.tex.shadow);
      shadow.anchor.set(0.5);
      shadow.width = ts * 1.82;
      shadow.height = ts * 0.7;
      shadow.y = ts * 0.05;

      const sp = new Sprite(this.getFrame('prop_castle_gate'));
      sp.anchor.set(0.5, 0.9);
      const scale = targetSize / Math.max(1, sp.texture.height);
      sp.scale.set(scale);

      // Twin warm flickering additive torchlight halos aligned to gatehouse wall torches
      const torchL = new Sprite(this.tex.glow);
      torchL.anchor.set(0.5);
      torchL.blendMode = 'add';
      torchL.tint = 0xffa638;
      torchL.position.set(-targetSize * 0.16, -targetSize * 0.24);
      torchL.width = ts * 0.88;
      torchL.height = ts * 0.88;

      const torchR = new Sprite(this.tex.glow);
      torchR.anchor.set(0.5);
      torchR.blendMode = 'add';
      torchR.tint = 0xffa638;
      torchR.position.set(targetSize * 0.16, -targetSize * 0.24);
      torchR.width = ts * 0.88;
      torchR.height = ts * 0.88;

      // Glowing sapphire peak crystal halo (flashes crimson on life_lost!)
      const crystal = new Sprite(this.tex.glow);
      crystal.anchor.set(0.5);
      crystal.blendMode = 'add';
      crystal.tint = 0x5cd8ff;
      crystal.position.set(0, -targetSize * 0.7);
      crystal.width = ts * 0.96;
      crystal.height = ts * 0.96;

      c.addChild(shadow, sp, torchL, torchR, crystal);
      this.layer2Actors.addChild(c);

      this.castleContainer = c;
      this.castleSprite = sp;
      this.castleTorchL = torchL;
      this.castleTorchR = torchR;
      this.castleCrystalGlow = crystal;
    }

    this.staticWorldDirty = false;
  }

  private createSwayingTree(
    wx: number,
    wy: number,
    frameName: string,
    sizeMult: number,
    flipX: 1 | -1,
  ): void {
    if (!this.layer2Actors || !this.tex) return;
    const ts = this.tileSize;
    const c = new Container();
    c.position.set(wx * ts, wy * ts);
    c.zIndex = Math.round(wy * 100);

    const shadow = new Sprite(this.tex.shadow);
    shadow.anchor.set(0.5);
    shadow.width = ts * 0.86 * sizeMult;
    shadow.height = ts * 0.36 * sizeMult;
    shadow.y = ts * 0.02;

    const sp = new Sprite(this.getFrame(frameName));
    sp.anchor.set(0.5, 0.93);
    const targetH = ts * sizeMult;
    const baseScale = targetH / Math.max(1, sp.texture.height);
    sp.scale.set(baseScale * flipX, baseScale);

    c.addChild(shadow, sp);
    this.layer2Actors.addChild(c);
    this.staticActorContainers.push(c);
    this.swayingTrees.push({
      container: c,
      sprite: sp,
      shadow,
      wx,
      wy,
      baseScaleX: baseScale * flipX,
      baseScaleY: baseScale,
      phase: wx * 1.13 + wy * 0.77,
    });
  }

  private createRuinArch(wx: number, wy: number, sizeMult: number, flipX: 1 | -1): void {
    if (!this.layer2Actors || !this.tex) return;
    const ts = this.tileSize;
    const c = new Container();
    c.position.set(wx * ts, wy * ts);
    c.zIndex = Math.round(wy * 100);

    const shadow = new Sprite(this.tex.shadow);
    shadow.anchor.set(0.5);
    shadow.width = ts * 0.96 * sizeMult;
    shadow.height = ts * 0.4 * sizeMult;
    shadow.y = ts * 0.03;

    const sp = new Sprite(this.getFrame('prop_ruin_arch'));
    sp.anchor.set(0.5, 0.92);
    const scale = (ts * sizeMult) / Math.max(1, sp.texture.height);
    sp.scale.set(scale * flipX, scale);

    c.addChild(shadow, sp);
    this.layer2Actors.addChild(c);
    this.staticActorContainers.push(c);
  }

  private clearDynamicActors(): void {
    for (const a of this.towerActors.values()) {
      a.container.parent?.removeChild(a.container);
      a.container.destroy({ children: true });
    }
    this.towerActors.clear();

    for (const a of this.enemyActors.values()) {
      a.container.parent?.removeChild(a.container);
      a.container.destroy({ children: true });
    }
    this.enemyActors.clear();

    for (const a of this.knightActors.values()) {
      a.container.parent?.removeChild(a.container);
      a.container.destroy({ children: true });
    }
    this.knightActors.clear();

    for (const txt of this.floatingTextPool.values()) {
      txt.parent?.removeChild(txt);
      txt.destroy();
    }
    this.floatingTextPool.clear();
  }

  // ---------------------------------------------------------------------------
  // Master Frame Render
  // ---------------------------------------------------------------------------

  render(engine: GameEngine, overlay: RenderOverlayState): void {
    if (this.map !== engine.map || this.biome !== engine.biomeConfig) {
      this.setMap(engine.map, engine.biomeConfig);
    }

    if (!this.ready || this.contextLost || !this.app || !this.worldContainer || !this.tex) {
      return;
    }

    this.rebuildBackdropIfNeeded();
    this.rebuildTerrainIfNeeded();
    this.rebuildStaticWorldIfNeeded();

    const t = this.effectTime;

    // Micro camera-shake offset
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTime > 0 && this.shakeIntensity > 0) {
      const mag = this.shakeIntensity * clamp(this.shakeTime * 4.5, 0, 1);
      shakeX = (Math.random() - 0.5) * 2 * mag;
      shakeY = (Math.random() - 0.5) * 2 * mag;
    }
    this.worldContainer.position.set(this.boardX + shakeX, this.boardY + shakeY);

    // Layer 0 Animations: Power Nodes & Pond Ripples
    this.updateTerrainAnimations(engine, t);

    // Layer 1: Scorched Craters, Hazard Zones, Tactical Ground Overlays & Symbiosis Energy Tethers
    this.updateCraters();
    this.renderHazards(engine, t);
    this.renderGroundOverlays(engine, overlay, t);
    this.renderSymbiosisTethers(engine, overlay, t);

    // Clear batched unit HP/status overlay before knight & enemy sync
    let unitOverlayDrawn = false;
    if (this.unitOverlayGfx && this.unitOverlayGfxHasContent) {
      this.unitOverlayGfx.clear();
      this.unitOverlayGfxHasContent = false;
    }

    // Layer 2: Living World (Swaying Trees, Portal, Castle, Towers, Ghost, Knights, Enemies)
    this.updateSwayingTrees(t);
    this.updateLandmarks(engine, t);
    this.syncTowers(engine, t);
    this.updatePlacementGhost(engine, overlay, t);
    if (this.syncKnights(engine, t)) unitOverlayDrawn = true;
    if (this.syncEnemies(engine, t)) unitOverlayDrawn = true;
    this.unitOverlayGfxHasContent = unitOverlayDrawn;

    // Layer 3: Dynamic Projectiles & Trails
    this.renderProjectiles(engine, t);

    // Layer 4: Dynamic Lights, Pending Meteors, Rings, Pillars, Slashes, Bolts, Beams, Particles
    this.renderVfxAndLights(engine, t);

    // Layer 5: Cloud Shadows, Biome Light Shafts, Ambient Particles & Boss Edge Vignette
    this.updateAtmosphere(engine, t);

    // Layer 6: Spell Reticle & Floating Combat Texts
    this.renderSpellReticle(overlay, t);
    this.syncFloatingTexts(engine);

    // Explicit PixiJS v8 render pass
    this.app.renderer.render(this.app.stage);
  }

  // ---------------------------------------------------------------------------
  // Layer 0: Power Node Halos & Pond Ripples
  // ---------------------------------------------------------------------------

  private updateTerrainAnimations(engine: GameEngine, t: number): void {
    const ts = this.tileSize;
    for (const n of this.nodeAnimActors) {
      const occupied = engine.getTowerAt(n.col, n.row) !== null;
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.8 + n.col * 1.1 + n.row * 0.7);
      n.rune.rotation = t * (n.type === 'leyline' ? 0.55 : -0.35);
      n.rune.alpha = occupied ? 0.25 : 0.45 + pulse * 0.3;
      const sz = ts * (occupied ? 1.02 : 0.88 + pulse * 0.08);
      n.rune.width = sz;
      n.rune.height = sz;
      n.glow.alpha = occupied ? 0.16 : 0.22 + pulse * 0.18;
    }

    for (const p of this.pondRippleActors) {
      const cyc = ((t * 0.45 + p.phase) % 1 + 1) % 1;
      const rx = ts * p.scale * (0.22 + cyc * 0.62);
      p.ring.width = rx;
      p.ring.height = rx * 0.72;
      p.ring.alpha = Math.sin(cyc * Math.PI) * 0.32;
    }
  }

  // ---------------------------------------------------------------------------
  // Layer 1: Scorched Craters, Hazards & Tactical Overlays
  // ---------------------------------------------------------------------------

  private updateCraters(): void {
    const ts = this.tileSize;
    for (let i = 0; i < MAX_CRATERS; i++) {
      const sp = this.craterSprites[i];
      if (!sp) continue;
      const c = this.craters[i];
      if (!c) {
        sp.visible = false;
        continue;
      }
      sp.visible = true;
      sp.position.set(c.x * ts, c.y * ts);
      sp.rotation = c.rotation;
      const diam = c.radius * 2 * ts;
      sp.width = diam;
      sp.height = diam * 0.82;
      sp.alpha = clamp(c.life / 2.2, 0, 1) * 0.78;
    }
  }

  private renderHazards(engine: GameEngine, t: number): void {
    if (!this.hazardGfx) return;
    const g = this.hazardGfx;
    if (engine.hazards.length === 0) {
      if (this.hazardGfxHasContent) {
        g.clear();
        this.hazardGfxHasContent = false;
      }
      return;
    }
    g.clear();
    this.hazardGfxHasContent = true;

    const ts = this.tileSize;
    const emitSparks = t - this.lastHazardSparkTime > 0.09;
    if (emitSparks) this.lastHazardSparkTime = t;

    for (const h of engine.hazards) {
      const cx = h.x * ts;
      const cy = h.y * ts;
      const r = h.radius * ts;
      const fade = clamp(h.remaining / 0.75, 0, 1);

      if (h.kind === 'burn') {
        const flicker = 0.88 + Math.sin(t * 14 + h.x * 3) * 0.12;
        // Charred dark rim
        g.ellipse(cx, cy, r * 1.02, r * 0.84).fill({ color: 0x260c06, alpha: 0.44 * fade });
        // Molten magma bed
        g.ellipse(cx, cy, r * 0.86 * flicker, r * 0.68 * flicker).fill({
          color: 0xff5a18,
          alpha: 0.42 * fade,
        });
        // Hot inner golden-orange tongues
        for (let k = 0; k < 3; k++) {
          const a = t * 1.8 + k * 2.1 + h.x;
          const ox = Math.cos(a) * r * 0.28;
          const oy = Math.sin(a) * r * 0.2;
          g.ellipse(cx + ox, cy + oy, r * 0.36, r * 0.26).fill({
            color: 0xffb732,
            alpha: 0.42 * fade,
          });
        }

        if (emitSparks && fade > 0.2) {
          const ang = Math.random() * Math.PI * 2;
          const rad = Math.random() * h.radius * 0.72;
          this.spawnSingleParticle({
            x: h.x + Math.cos(ang) * rad,
            y: h.y + Math.sin(ang) * rad * 0.8,
            vx: (Math.random() - 0.5) * 0.35,
            vy: -(0.7 + Math.random() * 0.9),
            size: 0.14,
            endSize: 0.03,
            color: Math.random() > 0.35 ? 0xff9828 : 0xffe478,
            alpha: 0.95,
            life: 0.48,
            maxLife: 0.48,
            gravity: -0.6,
            drag: 0.96,
            texKind: 'spark',
            additive: true,
            alignVelocity: true,
            rot: 0,
            vrot: 0,
          });
        }
      } else {
        // Shimmering translucent hexagonal frost patch
        const shimmer = 0.85 + Math.sin(t * 5 + h.y * 2) * 0.15;
        const pts: number[] = [];
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + 0.2;
          pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.82);
        }
        g.poly(pts)
          .fill({ color: 0x5ccfff, alpha: 0.24 * fade * shimmer })
          .stroke({ width: 1.8, color: 0xc2f5ff, alpha: 0.58 * fade });

        if (emitSparks && Math.random() < 0.6) {
          const ang = Math.random() * Math.PI * 2;
          const rad = Math.random() * h.radius * 0.75;
          this.spawnSingleParticle({
            x: h.x + Math.cos(ang) * rad,
            y: h.y + Math.sin(ang) * rad * 0.8,
            vx: 0,
            vy: -0.25,
            size: 0.14,
            endSize: 0.04,
            color: 0xd8f8ff,
            alpha: 0.85,
            life: 0.42,
            maxLife: 0.42,
            gravity: 0,
            drag: 0.95,
            texKind: 'star',
            additive: true,
            alignVelocity: false,
            rot: Math.random() * Math.PI,
            vrot: 2,
          });
        }
      }
    }
  }

  private renderGroundOverlays(
    engine: GameEngine,
    overlay: RenderOverlayState,
    t: number,
  ): void {
    if (!this.overlayGfx) return;
    const g = this.overlayGfx;
    g.clear();
    const ts = this.tileSize;

    // 1. Placement Mode: gentle pulsing medieval corner brackets on valid buildable tiles ONLY
    if (overlay.placementMode) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.5);
      const arm = ts * 0.22;
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let c = 0; c < GRID_COLS; c++) {
          if (!engine.canBuild(c, r)) continue;
          const node = engine.getSpecialNode(c, r);
          const x = c * ts + 2.5;
          const y = r * ts + 2.5;
          const w = ts - 5;
          const h = ts - 5;

          if (node) {
            const col =
              node.type === 'leyline' ? 0xd4a8ff : node.type === 'watchrock' ? 0xffe082 : 0x7df4ff;
            g.roundRect(x, y, w, h, 5).fill({ color: col, alpha: 0.16 + pulse * 0.16 });
            this.strokeCornerBrackets(g, x, y, w, h, arm * 1.15, col, 2.2, 0.85 + pulse * 0.15);
          } else {
            g.roundRect(x, y, w, h, 4).fill({ color: 0xfff8dc, alpha: 0.04 + pulse * 0.03 });
            this.strokeCornerBrackets(g, x, y, w, h, arm, 0xfff2c6, 1.4, 0.34 + pulse * 0.18);
          }
        }
      }
    }

    // 2. Desktop Hover Tile subtle corner brackets
    if (overlay.hoverTile && !overlay.activeSpell) {
      const { col, row } = overlay.hoverTile;
      if (col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS) {
        this.strokeCornerBrackets(
          g,
          col * ts + 2,
          row * ts + 2,
          ts - 4,
          ts - 4,
          ts * 0.24,
          0xfff6d2,
          1.8,
          0.62,
        );
      }
    }

    // 3. Tile-first preview highlight (when player tapped an empty grass tile before choosing tower)
    if (overlay.previewTile && !overlay.placementMode) {
      const { col, row } = overlay.previewTile;
      if (engine.canBuild(col, row)) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 5.2);
        g.roundRect(col * ts + 2, row * ts + 2, ts - 4, ts - 4, 5).fill({
          color: 0xffe082,
          alpha: 0.16 + pulse * 0.1,
        });
        this.strokeCornerBrackets(
          g,
          col * ts + 2,
          row * ts + 2,
          ts - 4,
          ts - 4,
          ts * 0.28,
          0xffe694,
          2.2,
          0.9,
        );
      }
    }

    // 4. Placement Preview range circle, tile highlight & Sun Forge 3x3 aura
    if (overlay.placementMode && overlay.previewTile) {
      const { col, row } = overlay.previewTile;
      const canBuild = engine.canBuild(col, row);
      const canAfford = engine.gold >= engine.getBuildCost(overlay.placementMode);
      const valid = canBuild && canAfford;

      const cx = (col + 0.5) * ts;
      const cy = (row + 0.5) * ts;
      const def = TOWERS[overlay.placementMode];
      const node = engine.getSpecialNode(col, row);
      const blessedMult = engine.hasDecree('blessed_ground') ? 1.5 : 1.0;
      const previewRange =
        def.lv1.range *
        (node?.type === 'leyline' ? 1 + 0.25 * blessedMult : 1) *
        (engine.hasDecree('eagle_eye') ? 1.15 : 1);

      const tileCol = valid ? 0x7ef596 : 0xff5a5a;
      g.roundRect(col * ts + 2, row * ts + 2, ts - 4, ts - 4, 5)
        .fill({ color: tileCol, alpha: valid ? 0.22 : 0.3 })
        .stroke({ width: 2, color: tileCol, alpha: 0.9 });

      // Sun Forge 8-neighbor aura preview
      if (overlay.placementMode === 'sunforge') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dc === 0 && dr === 0) continue;
            const nc = col + dc;
            const nr = row + dr;
            if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
            g.roundRect(nc * ts + 2.5, nr * ts + 2.5, ts - 5, ts - 5, 4)
              .fill({ color: valid ? 0xffd54f : 0xff5252, alpha: 0.16 })
              .stroke({ width: 1.2, color: valid ? 0xffe082 : 0xff7777, alpha: 0.5 });
          }
        }
      }

      if (previewRange > 0) {
        const rPx = previewRange * ts;
        const ringCol = valid ? 0xfff0a6 : 0xff6b6b;
        g.circle(cx, cy, rPx).fill({ color: ringCol, alpha: 0.09 });
        drawDashedCircle(g, cx, cy, rPx, 7, 5, -t * 0.45);
        g.stroke({ width: 1.8, color: ringCol, alpha: 0.88 });
      }
    }

    // 5. Selected Tower range circle, Sun Forge aura grid & Barracks rally flag
    if (overlay.selectedTowerId) {
      const tower = engine.getTowerById(overlay.selectedTowerId);
      if (tower) {
        const stats = engine.getEffectiveTowerStats(tower);
        const cx = (tower.col + 0.5) * ts;
        const cy = (tower.row + 0.5) * ts;

        // Selection ring around tower tile
        this.strokeCornerBrackets(
          g,
          tower.col * ts + 1.5,
          tower.row * ts + 1.5,
          ts - 3,
          ts - 3,
          ts * 0.26,
          0xffe680,
          2.2,
          0.95,
        );

        // Sun Forge 8-neighbor golden aura grid
        if (tower.type === 'sunforge') {
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dc === 0 && dr === 0) continue;
              const nc = tower.col + dc;
              const nr = tower.row + dr;
              if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
              g.roundRect(nc * ts + 2, nr * ts + 2, ts - 4, ts - 4, 4)
                .fill({ color: 0xffd54f, alpha: 0.16 })
                .stroke({ width: 1.4, color: 0xffe082, alpha: 0.55 });
            }
          }
        }

        // Dashed range ring
        if (stats.range > 0) {
          const rPx = stats.range * ts;
          const ringCol =
            tower.type === 'frost'
              ? 0x80e8ff
              : tower.type === 'arcane'
                ? 0xc8a6ff
                : tower.type === 'sunforge'
                  ? 0xffe082
                  : tower.type === 'barracks'
                    ? 0x90caf9
                    : 0xfff3c4;
          g.circle(cx, cy, rPx).fill({ color: ringCol, alpha: 0.08 });
          drawDashedCircle(g, cx, cy, rPx, 7, 5, -t * 0.4);
          g.stroke({ width: 1.9, color: ringCol, alpha: 0.88 });
        }

        // Barracks dotted rally path + waving rally flag
        if (tower.type === 'barracks' && tower.rallyPoint) {
          const rx = tower.rallyPoint.x * ts;
          const ry = tower.rallyPoint.y * ts;
          drawDashedLine(g, cx, cy, rx, ry, 5, 4);
          g.stroke({ width: 2, color: 0x90caf9, alpha: 0.82 });

          g.circle(rx, ry, ts * 0.28)
            .fill({ color: 0x42a5f5, alpha: 0.24 })
            .stroke({ width: 1.6, color: 0x90caf9, alpha: 0.9 });

          // Flagpole
          g.moveTo(rx, ry)
            .lineTo(rx, ry - ts * 0.44)
            .stroke({ width: 2.2, color: 0xe8eef5, alpha: 0.95 });

          // Waving blue pennant
          const wave = Math.sin(t * 6.2) * ts * 0.045;
          g.poly([
            rx,
            ry - ts * 0.44,
            rx + ts * 0.28,
            ry - ts * 0.35 + wave,
            rx,
            ry - ts * 0.24,
          ]).fill({ color: 0x42a5f5, alpha: 0.95 });
        }
      }
    }

    // 6. Rally Select Mode: pulsing golden chevrons on valid road tiles
    if (overlay.rallySelectTowerId) {
      const validTiles = engine.getValidRallyTiles(overlay.rallySelectTowerId);
      const bob = Math.sin(t * 6.5) * ts * 0.06;
      const pulse = 0.5 + 0.5 * Math.sin(t * 5.2);
      for (const tile of validTiles) {
        const cx = (tile.col + 0.5) * ts;
        const cy = (tile.row + 0.5) * ts;
        g.circle(cx, cy, ts * 0.36)
          .fill({ color: 0xffd54f, alpha: 0.22 + pulse * 0.16 })
          .stroke({ width: 2, color: 0xffe082, alpha: 0.95 });
        g.moveTo(cx - ts * 0.14, cy - ts * 0.13 + bob)
          .lineTo(cx, cy + ts * 0.03 + bob)
          .lineTo(cx + ts * 0.14, cy - ts * 0.13 + bob)
          .stroke({ width: Math.max(2, ts * 0.065), color: 0xfff8e1, cap: 'round', join: 'round' });
      }
    }
  }

  private strokeCornerBrackets(
    g: Graphics,
    x: number,
    y: number,
    w: number,
    h: number,
    arm: number,
    color: number,
    width: number,
    alpha: number,
  ): void {
    g.moveTo(x, y + arm).lineTo(x, y).lineTo(x + arm, y);
    g.moveTo(x + w - arm, y).lineTo(x + w, y).lineTo(x + w, y + arm);
    g.moveTo(x, y + h - arm).lineTo(x, y + h).lineTo(x + arm, y + h);
    g.moveTo(x + w - arm, y + h).lineTo(x + w, y + h).lineTo(x + w, y + h - arm);
    g.stroke({ width, color, alpha, cap: 'round', join: 'round' });
  }

  private renderSymbiosisTethers(
    engine: GameEngine,
    overlay: RenderOverlayState,
    t: number,
  ): void {
    if (!this.symbiosisGfx) return;
    const g = this.symbiosisGfx;

    const links = engine.getActiveSymbiosisLinks();
    const previewMatches =
      overlay.placementMode &&
      overlay.previewTile &&
      engine.canBuild(overlay.previewTile.col, overlay.previewTile.row)
        ? engine.previewSymbiosisAt(
            overlay.placementMode,
            overlay.previewTile.col,
            overlay.previewTile.row,
          )
        : [];
    const hasAny =
      links.length > 0 || previewMatches.length > 0 || this.symbiosisFlares.length > 0;

    if (!hasAny) {
      if (this.symbiosisGfxHasContent) {
        g.clear();
        this.symbiosisGfxHasContent = false;
        for (let i = 0; i < this.symbiosisBeadPool.length; i++) {
          this.symbiosisBeadPool[i].visible = false;
        }
      }
      return;
    }

    g.clear();
    this.symbiosisGfxHasContent = true;
    const ts = this.tileSize;
    let beadIdx = 0;

    const drawCurvedLink = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      color: number,
      intensity: number,
      beadCount: number,
      phaseSeed: number,
    ) => {
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const bend = Math.min(ts * 0.38, dist * 0.18) * (phaseSeed % 2 === 0 ? 1 : -1);
      const cx = mx + (-dy / dist) * bend;
      const cy = my + (dx / dist) * bend;

      // Soft outer luminous glow arc
      g.moveTo(x1, y1)
        .quadraticCurveTo(cx, cy, x2, y2)
        .stroke({ width: 2.6 + intensity * 4.4, color, alpha: 0.22 + intensity * 0.42, cap: 'round' });

      // Crisp bright energy filament
      g.moveTo(x1, y1)
        .quadraticCurveTo(cx, cy, x2, y2)
        .stroke({ width: 1.1 + intensity * 1.4, color: 0xffffff, alpha: 0.24 + intensity * 0.62, cap: 'round' });

      // Flowing glowing energy beads travelling along the Bezier tether
      for (let b = 0; b < beadCount && beadIdx < this.symbiosisBeadPool.length; b++) {
        const u = ((t * (0.48 + intensity * 0.45) + b / beadCount + phaseSeed * 0.17) % 1 + 1) % 1;
        const inv = 1 - u;
        const bx = inv * inv * x1 + 2 * inv * u * cx + u * u * x2;
        const by = inv * inv * y1 + 2 * inv * u * cy + u * u * y2;
        const bead = this.symbiosisBeadPool[beadIdx++];
        bead.visible = true;
        bead.position.set(bx, by);
        bead.tint = color;
        const sz = ts * (0.16 + intensity * 0.16);
        bead.width = sz;
        bead.height = sz;
        bead.alpha = 0.38 + intensity * 0.58;
      }
    };

    // 1. Active Symbiosis Links on battlefield
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      const ta = engine.getTowerById(link.towerAId);
      const tb = engine.getTowerById(link.towerBId);
      if (!ta || !tb) continue;

      const isSelected =
        overlay.selectedTowerId === ta.id || overlay.selectedTowerId === tb.id;
      const x1 = (ta.col + 0.5) * ts;
      const y1 = (ta.row + 0.55) * ts;
      const x2 = (tb.col + 0.5) * ts;
      const y2 = (tb.row + 0.55) * ts;
      const col = hexToNumber(link.color, 0x67e8f9);

      const pulse = 0.5 + 0.5 * Math.sin(t * 3.2 + i * 1.1);
      const intensity = isSelected ? 0.85 + pulse * 0.15 : 0.18 + pulse * 0.08;
      drawCurvedLink(x1, y1, x2, y2, col, intensity, isSelected ? 3 : 1, i);
    }

    // 2. Live Preview Symbiosis Tethers while placing a tower!
    if (previewMatches.length > 0 && overlay.previewTile) {
      const { col, row } = overlay.previewTile;
      const px = (col + 0.5) * ts;
      const py = (row + 0.55) * ts;
      const pulse = 0.65 + 0.35 * Math.sin(t * 6.5);
      for (let i = 0; i < previewMatches.length; i++) {
        const m = previewMatches[i];
        const tx = (m.partnerCol + 0.5) * ts;
        const ty = (m.partnerRow + 0.55) * ts;
        const c = hexToNumber(m.def.color, 0xffe082);
        drawCurvedLink(px, py, tx, ty, c, 0.72 + pulse * 0.28, 3, i + 7);
        // Highlight partner tower ring
        g.circle(tx, ty, ts * 0.42).stroke({ width: 2.2, color: c, alpha: 0.75 * pulse });
      }
    }

    // 3. Active Combat Symbiosis Combo Flares
    for (let i = 0; i < this.symbiosisFlares.length; i++) {
      const f = this.symbiosisFlares[i];
      const frac = clamp(f.life / f.maxLife, 0, 1);
      drawCurvedLink(f.x1 * ts, f.y1 * ts, f.x2 * ts, f.y2 * ts, f.color, frac * 1.15, 2, i + 13);
    }

    for (let i = beadIdx; i < this.symbiosisBeadPool.length; i++) {
      this.symbiosisBeadPool[i].visible = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Layer 2: Living World (Swaying Trees, Landmarks, Towers, Ghost, Knights, Enemies)
  // ---------------------------------------------------------------------------

  private updateSwayingTrees(t: number): void {
    const ts = this.tileSize;
    for (const tree of this.swayingTrees) {
      const sway =
        Math.sin(t * 1.9 + tree.wx * 0.7 + tree.wy * 0.4) * 0.055 +
        Math.sin(t * 0.8 + tree.wx * 0.3) * 0.025;
      tree.sprite.skew.x = sway;
      tree.sprite.scale.y = tree.baseScaleY * (1 + Math.sin(t * 2.1 + tree.phase) * 0.02);
      tree.shadow.x = sway * ts * 0.28;
    }
  }

  private updateLandmarks(engine: GameEngine, t: number): void {
    const ts = this.tileSize;

    // Dark Portal breathing & vortex spin + orbiting violet sparks
    if (this.portalSprite && this.portalVortex && this.portalGlow && this.map) {
      const breathe = 1 + Math.sin(t * 2.4) * 0.025;
      const baseScale = (ts * 1.32) / Math.max(1, this.portalSprite.texture.height);
      this.portalSprite.scale.set(baseScale * breathe, baseScale * (2 - breathe));

      this.portalVortex.rotation = t * 1.65;
      this.portalVortex.alpha = 0.62 + Math.sin(t * 4.2) * 0.16;
      this.portalGlow.alpha = 0.45 + Math.sin(t * 3.1) * 0.16;

      if (t - this.lastPortalSparkTime > 0.24) {
        this.lastPortalSparkTime = t;
        const ang = Math.random() * Math.PI * 2;
        const px = this.map.portalTile.col + 0.5 + Math.cos(ang) * 0.3;
        const py = this.map.portalTile.row + 0.42 + Math.sin(ang) * 0.22;
        this.spawnSingleParticle({
          x: px,
          y: py,
          vx: -Math.sin(ang) * 0.45,
          vy: -0.35 + Math.cos(ang) * 0.2,
          size: 0.15,
          endSize: 0.03,
          color: Math.random() > 0.4 ? 0xd96bff : 0xff6ec7,
          alpha: 0.9,
          life: 0.65,
          maxLife: 0.65,
          gravity: -0.2,
          drag: 0.97,
          texKind: 'star',
          additive: true,
          alignVelocity: false,
          rot: 0,
          vrot: 3,
        });
      }
    }

    // Spellkeep Castle Gatehouse flickering torches & sapphire/crimson peak crystal
    if (this.castleTorchL && this.castleTorchR && this.castleCrystalGlow) {
      const flickL = 0.84 + Math.sin(t * 15.3) * 0.1 + Math.sin(t * 23.1) * 0.06;
      const flickR = 0.84 + Math.sin(t * 14.1 + 1.4) * 0.1 + Math.sin(t * 21.7) * 0.06;
      this.castleTorchL.alpha = 0.65 * flickL;
      this.castleTorchL.width = ts * 0.85 * flickL;
      this.castleTorchL.height = ts * 0.85 * flickL;

      this.castleTorchR.alpha = 0.65 * flickR;
      this.castleTorchR.width = ts * 0.85 * flickR;
      this.castleTorchR.height = ts * 0.85 * flickR;

      if (this.gateFlashTimer > 0) {
        const flash = clamp(this.gateFlashTimer * 2.2, 0, 1);
        this.castleCrystalGlow.tint = 0xff3b3b;
        this.castleCrystalGlow.alpha = 0.7 + flash * 0.3;
        const sz = ts * (1.2 + flash * 0.7);
        this.castleCrystalGlow.width = sz;
        this.castleCrystalGlow.height = sz;
        if (this.castleSprite) {
          this.castleSprite.tint = flash > 0.4 ? 0xffb3b3 : 0xffffff;
        }
      } else {
        const lifeRatio = clamp(engine.lives / Math.max(1, engine.maxLives), 0, 1);
        const pulse = 0.88 + Math.sin(t * 3.2) * 0.12;
        this.castleCrystalGlow.tint = lifeRatio < 0.35 ? 0xff7043 : 0x5cd8ff;
        this.castleCrystalGlow.alpha = 0.56 * pulse;
        this.castleCrystalGlow.width = ts * 0.96 * pulse;
        this.castleCrystalGlow.height = ts * 0.96 * pulse;
        if (this.castleSprite) this.castleSprite.tint = 0xffffff;
      }
    }
  }

  private syncTowers(engine: GameEngine, t: number): void {
    if (!this.layer2Actors || !this.tex) return;
    const ts = this.tileSize;
    const seen = new Set<string>();

    for (const tower of engine.towers) {
      seen.add(tower.id);
      let actor = this.towerActors.get(tower.id);
      if (!actor) {
        actor = this.createTowerActor();
        this.towerActors.set(tower.id, actor);
        this.layer2Actors.addChild(actor.container);
      }

      const cx = (tower.col + 0.5) * ts;
      const cy = (tower.row + 0.72) * ts;
      actor.container.position.set(cx, cy);
      actor.container.zIndex = Math.round((tower.row + 0.72) * 100);

      const frameName = tower.level >= 4 ? `tower_${tower.type}_t3` : `tower_${tower.type}_base`;
      const sizeMult =
        tower.level === 5
          ? 1.44
          : tower.level === 4
            ? 1.36
            : tower.level === 3
              ? 1.28
              : tower.level === 2
                ? 1.2
                : 1.13;
      const stateKey = `${frameName}:${tower.level}:${tower.branch ?? ''}:${ts}`;

      if (actor.lastKey !== stateKey) {
        actor.lastKey = stateKey;
        actor.sprite.texture = this.getFrame(frameName);

        actor.shadow.width = ts * (sizeMult * 0.9);
        actor.shadow.height = ts * (sizeMult * 0.4);
        actor.shadow.y = ts * 0.04;

        // 5-Tier visual base progression:
        // Lv2 silver-stone ring, Lv3 gilded rune base, Lv4 Branch A/B citadel halo, Lv5 Mythic dual divine halo + golden crown!
        actor.pedestalRing.clear();
        actor.mythicRune.visible = false;
        actor.mythicCrown.visible = false;
        if (tower.level === 2) {
          actor.pedestalRing
            .ellipse(0, ts * 0.02, ts * 0.43, ts * 0.24)
            .fill({ color: 0xcbd5e1, alpha: 0.14 })
            .stroke({ width: 1.6, color: 0xe2e8f0, alpha: 0.7 });
          actor.pedestalRune.visible = false;
        } else if (tower.level === 3) {
          actor.pedestalRing
            .ellipse(0, ts * 0.02, ts * 0.46, ts * 0.26)
            .fill({ color: 0xffd54f, alpha: 0.16 })
            .stroke({ width: 1.9, color: 0xf6c95e, alpha: 0.85 });
          actor.pedestalRune.visible = true;
          actor.pedestalRune.tint = 0xffe082;
          actor.pedestalRune.width = ts * 0.96;
          actor.pedestalRune.height = ts * 0.55;
          actor.pedestalRune.y = ts * 0.02;
        } else if (tower.level >= 4) {
          const branchCol =
            tower.branch === 'B'
              ? TOWER_T3_PEDESTAL_COLOR[tower.type].B
              : TOWER_T3_PEDESTAL_COLOR[tower.type].A;
          const isMythic = tower.level === 5;
          actor.pedestalRing
            .ellipse(0, ts * 0.02, ts * (isMythic ? 0.54 : 0.49), ts * (isMythic ? 0.31 : 0.28))
            .fill({ color: isMythic ? 0xffd54f : branchCol, alpha: isMythic ? 0.22 : 0.16 })
            .stroke({ width: isMythic ? 2.4 : 2.0, color: isMythic ? 0xffe57f : branchCol, alpha: 0.92 });
          actor.pedestalRune.visible = true;
          actor.pedestalRune.tint = branchCol;
          actor.pedestalRune.width = ts * (isMythic ? 1.18 : 1.1);
          actor.pedestalRune.height = ts * (isMythic ? 0.68 : 0.64);
          actor.pedestalRune.y = ts * 0.02;

          if (isMythic) {
            actor.mythicRune.visible = true;
            actor.mythicRune.tint = 0xffe066;
            actor.mythicRune.width = ts * 1.38;
            actor.mythicRune.height = ts * 0.8;
            actor.mythicRune.y = ts * 0.02;
            actor.mythicCrown.visible = true;
            actor.mythicCrown.width = ts * 0.46;
            actor.mythicCrown.height = ts * 0.36;
          }
        } else {
          actor.pedestalRune.visible = false;
        }

        // Crisp glowing level pips (5-tier) below base
        this.drawTowerPips(actor.pips, tower, ts);
      }

      // Spin Lv3-Lv5 rune pedestals & float Lv5 Mythic crown
      if (actor.pedestalRune.visible) {
        actor.pedestalRune.rotation = t * (tower.branch === 'B' ? -0.82 : 0.82);
        actor.pedestalRune.alpha =
          (tower.level === 3 ? 0.36 : tower.level === 5 ? 0.72 : 0.54) +
          Math.sin(t * 3.5 + tower.col) * 0.14;
      }
      if (actor.mythicRune.visible) {
        actor.mythicRune.rotation = -t * 0.55;
        actor.mythicRune.alpha = 0.56 + Math.sin(t * 4.4 + tower.row) * 0.18;
      }

      // Sun Forge or Symbiosis aura glow check
      const towerLinks = engine.getTowerSymbiosis(tower.id);
      const buffedByForge =
        tower.type !== 'sunforge' &&
        engine.towers.some(
          (other) =>
            other.type === 'sunforge' &&
            other.scorchedTimer <= 0 &&
            Math.abs(other.col - tower.col) <= 1 &&
            Math.abs(other.row - tower.row) <= 1,
        );
      if (buffedByForge || towerLinks.length > 0) {
        actor.buffGlow.visible = true;
        actor.buffGlow.tint = buffedByForge
          ? 0xffe066
          : hexToNumber(towerLinks[0].color, 0x7dd3fc);
        actor.buffGlow.width = ts * (tower.level === 5 ? 1.3 : 1.15);
        actor.buffGlow.height = ts * (tower.level === 5 ? 0.74 : 0.64);
        actor.buffGlow.alpha = (buffedByForge ? 0.24 : 0.18) + Math.sin(t * 4.2 + tower.col) * 0.08;
      } else {
        actor.buffGlow.visible = false;
      }

      // Alive idle breathing + firing squash-and-stretch recoil bounce + additive muzzle flash!
      const recoil = clamp(1 - (engine.totalTime - tower.lastShotTime) / 0.18, 0, 1);
      const squash = Math.sin(recoil * Math.PI);
      const targetH = ts * sizeMult;
      const baseScale = targetH / Math.max(1, actor.sprite.texture.height);
      const idleBreath =
        tower.type === 'arcane' || tower.type === 'frost' || tower.type === 'sunforge'
          ? Math.sin(t * 3.2 + tower.col * 1.3 + tower.row) * 0.022
          : Math.sin(t * 2.1 + tower.col) * 0.01;
      actor.sprite.scale.set(
        baseScale * (1 + squash * 0.15 - idleBreath * 0.4),
        baseScale * (1 - squash * 0.13 + idleBreath),
      );

      if (actor.mythicCrown.visible) {
        actor.mythicCrown.position.set(
          0,
          -targetH * 0.98 + Math.sin(t * 3.8 + tower.col) * ts * 0.045,
        );
      }

      // Bombard firing smoke puff burst!
      if (
        tower.type === 'bombard' &&
        tower.lastShotTime > 0 &&
        tower.lastShotTime !== actor.lastShotFxTime &&
        engine.totalTime - tower.lastShotTime < 0.12
      ) {
        actor.lastShotFxTime = tower.lastShotTime;
        this.spawnBurst(tower.col + 0.5, tower.row + 0.25, 4, 0xd4cfc7, 0.9, 0.45, 'smoke', 0.34, false, -0.7);
      }

      // Continuous alive tower idle particles (subtle, rate-limited per tower!)
      if (tower.scorchedTimer <= 0 && t - actor.lastIdleFxTime > (tower.level === 5 ? 0.42 : 0.85)) {
        actor.lastIdleFxTime = t + Math.random() * 0.35;
        if (tower.level === 5) {
          this.spawnSingleParticle({
            x: tower.col + 0.5 + (Math.random() - 0.5) * 0.55,
            y: tower.row + 0.55,
            vx: (Math.random() - 0.5) * 0.2,
            vy: -(0.55 + Math.random() * 0.45),
            size: 0.14,
            endSize: 0.03,
            color: 0xffe57f,
            alpha: 0.9,
            life: 0.72,
            maxLife: 0.72,
            gravity: -0.2,
            drag: 0.97,
            texKind: 'star',
            additive: true,
            alignVelocity: false,
            rot: 0,
            vrot: 3,
          });
        } else if (tower.type === 'arcane' || tower.type === 'frost' || tower.type === 'sunforge') {
          const pCol =
            tower.type === 'frost'
              ? 0x99f0ff
              : tower.type === 'sunforge'
                ? 0xffb732
                : tower.branch === 'B'
                  ? 0xe879f9
                  : 0x8be0ff;
          this.spawnSingleParticle({
            x: tower.col + 0.5 + (Math.random() - 0.5) * 0.36,
            y: tower.row + 0.32,
            vx: (Math.random() - 0.5) * 0.22,
            vy: tower.type === 'frost' ? 0.18 : -0.45,
            size: 0.11,
            endSize: 0.02,
            color: pCol,
            alpha: 0.78,
            life: 0.58,
            maxLife: 0.58,
            gravity: 0,
            drag: 0.96,
            texKind: tower.type === 'frost' ? 'star' : 'glow',
            additive: true,
            alignVelocity: false,
            rot: 0,
            vrot: 2,
          });
        }
      }

      if (recoil > 0.35 && tower.type !== 'barracks') {
        const flashAmt = (recoil - 0.35) / 0.65;
        actor.muzzleGlow.visible = true;
        actor.muzzleGlow.tint = TOWER_MUZZLE_COLOR[tower.type];
        actor.muzzleGlow.position.set(0, -targetH * 0.66);
        const fSz = ts * (0.65 + flashAmt * 0.55);
        actor.muzzleGlow.width = fSz;
        actor.muzzleGlow.height = fSz;
        actor.muzzleGlow.alpha = flashAmt * 0.92;
      } else {
        actor.muzzleGlow.visible = false;
      }

      // Scorched overlay (Ignis Rex dragon breath disables tower!)
      if (tower.scorchedTimer > 0) {
        actor.sprite.tint = 0x8a4838;
        actor.scorchGlow.visible = true;
        const flick = 0.85 + Math.sin(t * 18 + tower.col) * 0.15;
        actor.scorchGlow.position.set(0, -targetH * 0.4);
        actor.scorchGlow.width = ts * 1.15 * flick;
        actor.scorchGlow.height = ts * 1.15 * flick;
        actor.scorchGlow.alpha = 0.65 * flick;
        if (Math.random() < 0.2) {
          this.spawnSingleParticle({
            x: tower.col + 0.5 + (Math.random() - 0.5) * 0.4,
            y: tower.row + 0.4,
            vx: (Math.random() - 0.5) * 0.4,
            vy: -(0.8 + Math.random() * 0.8),
            size: 0.16,
            endSize: 0.04,
            color: 0xff7020,
            alpha: 0.95,
            life: 0.45,
            maxLife: 0.45,
            gravity: -0.6,
            drag: 0.95,
            texKind: 'spark',
            additive: true,
            alignVelocity: true,
            rot: 0,
            vrot: 0,
          });
        }
      } else {
        actor.sprite.tint = 0xffffff;
        actor.scorchGlow.visible = false;
      }
    }

    // Remove sold/deleted towers cleanly
    for (const [id, actor] of this.towerActors) {
      if (!seen.has(id)) {
        actor.container.parent?.removeChild(actor.container);
        actor.container.destroy({ children: true });
        this.towerActors.delete(id);
      }
    }
  }

  private createTowerActor(): TowerActor {
    const tex = this.tex!;
    const container = new Container();

    const shadow = new Sprite(tex.shadow);
    shadow.anchor.set(0.5);

    const buffGlow = new Sprite(tex.glow);
    buffGlow.anchor.set(0.5);
    buffGlow.blendMode = 'add';
    buffGlow.visible = false;

    const pedestalRing = new Graphics();

    const pedestalRune = new Sprite(tex.rune);
    pedestalRune.anchor.set(0.5);
    pedestalRune.blendMode = 'add';
    pedestalRune.visible = false;

    const mythicRune = new Sprite(tex.rune);
    mythicRune.anchor.set(0.5);
    mythicRune.blendMode = 'add';
    mythicRune.visible = false;

    const sprite = new Sprite();
    sprite.anchor.set(0.5, 0.9);

    const mythicCrown = new Sprite(tex.crown);
    mythicCrown.anchor.set(0.5);
    mythicCrown.visible = false;

    const muzzleGlow = new Sprite(tex.glow);
    muzzleGlow.anchor.set(0.5);
    muzzleGlow.blendMode = 'add';
    muzzleGlow.visible = false;

    const scorchGlow = new Sprite(tex.glow);
    scorchGlow.anchor.set(0.5);
    scorchGlow.blendMode = 'add';
    scorchGlow.tint = 0xff5a18;
    scorchGlow.visible = false;

    const pips = new Graphics();

    container.addChild(
      shadow,
      buffGlow,
      pedestalRing,
      mythicRune,
      pedestalRune,
      sprite,
      mythicCrown,
      muzzleGlow,
      scorchGlow,
      pips,
    );

    return {
      container,
      shadow,
      pedestalRune,
      mythicRune,
      pedestalRing,
      buffGlow,
      sprite,
      mythicCrown,
      muzzleGlow,
      scorchGlow,
      pips,
      lastKey: '',
      lastIdleFxTime: Math.random() * 0.6,
      lastShotFxTime: -1,
    };
  }

  private drawTowerPips(g: Graphics, tower: TowerInstance, ts: number): void {
    g.clear();
    const count = tower.level;
    const pipR = Math.max(1.9, ts * (count >= 4 ? 0.052 : 0.06));
    const gap = pipR * 2.38;
    const startX = -((count - 1) * gap) / 2;
    const y = ts * 0.13;

    const pipColor =
      tower.level === 5
        ? 0xfff08a
        : tower.level === 4
          ? tower.branch === 'B'
            ? TOWER_T3_PEDESTAL_COLOR[tower.type].B
            : TOWER_T3_PEDESTAL_COLOR[tower.type].A
          : 0xffd54f;

    for (let i = 0; i < count; i++) {
      const px = startX + i * gap;
      g.circle(px, y, pipR + 1.05).fill({ color: 0x0b0e14, alpha: 0.92 });
      g.circle(px, y, pipR).fill({ color: pipColor, alpha: 1 });
    }
  }

  private updatePlacementGhost(
    engine: GameEngine,
    overlay: RenderOverlayState,
    t: number,
  ): void {
    if (!this.ghostContainer || !this.ghostSprite || !this.ghostGlow) return;
    if (!overlay.placementMode || !overlay.previewTile) {
      this.ghostContainer.visible = false;
      if (this.nodeBadgeContainer) this.nodeBadgeContainer.visible = false;
      return;
    }

    const ts = this.tileSize;
    const { col, row } = overlay.previewTile;
    const canBuild = engine.canBuild(col, row);
    const canAfford = engine.gold >= engine.getBuildCost(overlay.placementMode);
    const valid = canBuild && canAfford;

    const cx = (col + 0.5) * ts;
    const cy = (row + 0.72) * ts;
    this.ghostContainer.visible = true;
    this.ghostContainer.position.set(cx, cy);
    this.ghostContainer.zIndex = Math.round((row + 0.74) * 100);

    const frame = `tower_${overlay.placementMode}_base`;
    this.ghostSprite.texture = this.getFrame(frame);
    const scale = (ts * 1.16) / Math.max(1, this.ghostSprite.texture.height);
    const bob = Math.sin(t * 5.2) * 1.8;
    this.ghostSprite.scale.set(scale);
    this.ghostSprite.y = bob;
    this.ghostSprite.alpha = valid ? 0.76 : 0.44;
    this.ghostSprite.tint = valid ? 0xd8fff0 : 0xff7070;

    this.ghostGlow.tint = valid ? 0x62f5a8 : 0xff4a4a;
    this.ghostGlow.width = ts * 1.35;
    this.ghostGlow.height = ts * 0.75;
    this.ghostGlow.alpha = 0.42 + Math.sin(t * 5.2) * 0.14;

    // Power Node floating bonus pill badge in Layer 6
    const node = engine.getSpecialNode(col, row);
    if (node && canBuild && this.nodeBadgeContainer && this.nodeBadgeBg && this.nodeBadgeText) {
      const label =
        node.type === 'leyline'
          ? 'LEYLINE +25% RNG +20% SPD'
          : node.type === 'watchrock'
            ? 'WATCHROCK +25% DMG +15% CRIT'
            : 'WELLSPRING +15g/WAVE';
      const accent =
        node.type === 'leyline' ? 0xd1a8ff : node.type === 'watchrock' ? 0xffe082 : 0x80f0f7;

      this.nodeBadgeContainer.visible = true;
      if (this.nodeBadgeText.text !== label) {
        this.nodeBadgeText.text = label;
      }
      this.nodeBadgeText.style.fontSize = Math.max(9, Math.round(ts * 0.23));
      this.nodeBadgeText.style.fill = accent;

      const tw = this.nodeBadgeText.width;
      const bw = tw + 14;
      const bh = Math.max(17, Math.round(ts * 0.42));
      const bx = clamp(cx, bw / 2 + 4, this.boardWidth - bw / 2 - 4);
      const by = Math.max(bh / 2 + 4, row * ts - bh * 0.65);

      this.nodeBadgeContainer.position.set(bx, by);
      this.nodeBadgeBg.clear();
      this.nodeBadgeBg
        .roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2)
        .fill({ color: 0x0b101a, alpha: 0.92 })
        .stroke({ width: 1.4, color: accent, alpha: 0.9 });
    } else if (this.nodeBadgeContainer) {
      this.nodeBadgeContainer.visible = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Layer 2: Friendly Knights
  // ---------------------------------------------------------------------------

  private syncKnights(engine: GameEngine, t: number): boolean {
    if (!this.layer2Actors || !this.tex) return false;
    const ts = this.tileSize;
    const seen = new Set<string>();
    const ov = this.unitOverlayGfx;
    let drewOverlay = false;

    for (const k of engine.knights) {
      if (!k.alive) continue;
      seen.add(k.id);

      let actor = this.knightActors.get(k.id);
      if (!actor) {
        actor = this.createKnightActor();
        this.knightActors.set(k.id, actor);
        this.layer2Actors.addChild(actor.container);
      }

      const frameName = k.isVanguard
        ? 'knight_footman'
        : k.auraDps > 0
          ? 'knight_paladin'
          : k.magicCleave
            ? 'knight_spellblade'
            : 'knight_footman';

      if (actor.lastFrame !== frameName) {
        actor.lastFrame = frameName;
        const frameTex = this.getFrame(frameName);
        actor.sprite.texture = frameTex;
        actor.flashSprite.texture = frameTex;
      }

      const sizeMult = k.isVanguard
        ? 0.9
        : k.auraDps > 0
          ? 0.98
          : k.magicCleave
            ? 0.92
            : 0.86;
      const targetH = ts * sizeMult;
      const baseScale = targetH / Math.max(1, actor.sprite.texture.height);

      // Attack lunge, combat squash-stretch & idle breathing bob
      const lunge = k.attackAnimTimer > 0 ? Math.sin(clamp(k.attackAnimTimer / 0.22, 0, 1) * Math.PI) : 0;
      const breath = Math.sin(t * 4.8 + k.homeX * 3);
      const bob = breath * ts * 0.024 - lunge * ts * 0.04;
      const lungeX = lunge * k.facing * ts * 0.18;

      actor.container.position.set(k.x * ts + lungeX, k.y * ts);
      actor.container.zIndex = Math.round(k.y * 100) + 12;

      actor.shadow.width = ts * (0.62 - lunge * 0.06);
      actor.shadow.height = ts * 0.26;
      actor.shadow.y = ts * 0.02;

      actor.sprite.scale.set(
        baseScale * (1 + lunge * 0.12 - breath * 0.018) * k.facing,
        baseScale * (1 - lunge * 0.08 + breath * 0.022),
      );
      actor.sprite.y = bob;
      actor.sprite.rotation = lunge * k.facing * 0.22;

      const hasRunicAegis = Boolean(k.towerId && engine.hasTowerSymbiosis(k.towerId, 'runic_aegis'));
      const hasSolarInq = Boolean(k.towerId && engine.hasTowerSymbiosis(k.towerId, 'solar_inquisition'));
      const hasFrostguard = Boolean(k.towerId && engine.hasTowerSymbiosis(k.towerId, 'frostguard'));

      if (k.isVanguard) {
        actor.sprite.tint = 0x8ef2ff;
        actor.sprite.alpha = 0.84 + Math.sin(t * 6) * 0.08;
        actor.auraGlow.visible = true;
        actor.auraGlow.tint = 0x5ce6ff;
        actor.auraGlow.width = ts * 0.95;
        actor.auraGlow.height = ts * 0.55;
        actor.auraGlow.alpha = 0.42;
        actor.auraRune.visible = true;
        actor.auraRune.tint = 0x7aeaff;
        actor.auraRune.width = ts * 0.72;
        actor.auraRune.height = ts * 0.42;
        actor.auraRune.rotation = t * 1.4;
        actor.auraRune.alpha = 0.5;
      } else if (k.auraDps > 0 || hasSolarInq) {
        // Paladin / Solar Inquisition golden radiant aura
        actor.sprite.tint = 0xffffff;
        actor.sprite.alpha = 1;
        actor.auraGlow.visible = true;
        actor.auraGlow.tint = hasSolarInq ? 0xffb732 : 0xffd54f;
        actor.auraGlow.width = ts * 1.05;
        actor.auraGlow.height = ts * 0.58;
        actor.auraGlow.alpha = 0.34 + Math.sin(t * 4.5) * 0.1;
        actor.auraRune.visible = true;
        actor.auraRune.tint = 0xffe082;
        actor.auraRune.width = ts * 0.8;
        actor.auraRune.height = ts * 0.46;
        actor.auraRune.rotation = t * 0.95;
        actor.auraRune.alpha = 0.5;
      } else if (hasRunicAegis) {
        // Runic Aegis violet arcane shield halo
        actor.sprite.tint = 0xffffff;
        actor.sprite.alpha = 1;
        actor.auraGlow.visible = true;
        actor.auraGlow.tint = 0xc084fc;
        actor.auraGlow.width = ts * 0.98;
        actor.auraGlow.height = ts * 0.56;
        actor.auraGlow.alpha = 0.32 + Math.sin(t * 4.2) * 0.1;
        actor.auraRune.visible = true;
        actor.auraRune.tint = 0xd8b4fe;
        actor.auraRune.width = ts * 0.76;
        actor.auraRune.height = ts * 0.44;
        actor.auraRune.rotation = -t * 1.1;
        actor.auraRune.alpha = 0.52;
      } else if (hasFrostguard) {
        // Frostguard icy chilling ward ring
        actor.sprite.tint = 0xffffff;
        actor.sprite.alpha = 1;
        actor.auraGlow.visible = true;
        actor.auraGlow.tint = 0x7dd3fc;
        actor.auraGlow.width = ts * 0.95;
        actor.auraGlow.height = ts * 0.54;
        actor.auraGlow.alpha = 0.3 + Math.sin(t * 3.8) * 0.08;
        actor.auraRune.visible = true;
        actor.auraRune.tint = 0x99f0ff;
        actor.auraRune.width = ts * 0.74;
        actor.auraRune.height = ts * 0.42;
        actor.auraRune.rotation = t * 0.7;
        actor.auraRune.alpha = 0.46;
      } else if (k.magicCleave) {
        // Spellblade arcane sheen
        actor.sprite.tint = 0xffffff;
        actor.sprite.alpha = 1;
        actor.auraGlow.visible = true;
        actor.auraGlow.tint = 0x70b8ff;
        actor.auraGlow.width = ts * 0.85;
        actor.auraGlow.height = ts * 0.46;
        actor.auraGlow.alpha = 0.25;
        actor.auraRune.visible = false;
      } else {
        actor.sprite.tint = 0xffffff;
        actor.sprite.alpha = 1;
        actor.auraGlow.visible = false;
        actor.auraRune.visible = false;
      }

      // Hit flash
      if (k.hitFlashTimer > 0) {
        actor.flashSprite.visible = true;
        actor.flashSprite.scale.copyFrom(actor.sprite.scale);
        actor.flashSprite.y = actor.sprite.y;
        actor.flashSprite.rotation = actor.sprite.rotation;
        actor.flashSprite.alpha = clamp(k.hitFlashTimer * 8, 0, 0.85);
      } else {
        actor.flashSprite.visible = false;
      }

      // Batched HP bar on shared unitOverlayGfx (zero per-knight Graphics!)
      const hpRatio = clamp(k.hp / Math.max(1, k.maxHp), 0, 1);
      if (ov && (hpRatio < 0.99 || k.isVanguard)) {
        drewOverlay = true;
        this.drawMiniHpBarAt(
          ov,
          k.x * ts + lungeX,
          k.y * ts - targetH * 0.98,
          ts * 0.62,
          Math.max(3, ts * 0.085),
          hpRatio,
          k.isVanguard ? 0x64e8ff : 0x52e87a,
          false,
        );
      }
    }

    for (const [id, actor] of this.knightActors) {
      if (!seen.has(id)) {
        actor.container.parent?.removeChild(actor.container);
        actor.container.destroy({ children: true });
        this.knightActors.delete(id);
      }
    }
    return drewOverlay;
  }

  private createKnightActor(): KnightActor {
    const tex = this.tex!;
    const container = new Container();

    const shadow = new Sprite(tex.shadow);
    shadow.anchor.set(0.5);

    const auraGlow = new Sprite(tex.glow);
    auraGlow.anchor.set(0.5);
    auraGlow.blendMode = 'add';
    auraGlow.visible = false;

    const auraRune = new Sprite(tex.rune);
    auraRune.anchor.set(0.5);
    auraRune.blendMode = 'add';
    auraRune.visible = false;

    const sprite = new Sprite();
    sprite.anchor.set(0.5, 0.92);

    const flashSprite = new Sprite();
    flashSprite.anchor.set(0.5, 0.92);
    flashSprite.blendMode = 'add';
    flashSprite.tint = 0xffffff;
    flashSprite.visible = false;

    container.addChild(shadow, auraGlow, auraRune, sprite, flashSprite);
    return {
      container,
      shadow,
      auraRune,
      auraGlow,
      sprite,
      flashSprite,
      lastFrame: '',
    };
  }

  // ---------------------------------------------------------------------------
  // Layer 2: All 16 Enemies & 3 Epic Bosses
  // ---------------------------------------------------------------------------

  private syncEnemies(engine: GameEngine, t: number): boolean {
    if (!this.layer2Actors || !this.tex) return false;
    const ts = this.tileSize;
    const seen = new Set<string>();
    const ov = this.unitOverlayGfx;
    let drewOverlay = false;

    for (const enemy of engine.enemies) {
      if (enemy.dead || enemy.reachedGate) continue;
      seen.add(enemy.id);

      let actor = this.enemyActors.get(enemy.id);
      if (!actor) {
        actor = this.createEnemyActor(enemy);
        this.enemyActors.set(enemy.id, actor);
        this.layer2Actors.addChild(actor.container);
      }

      const isWinged = enemy.type === 'gargoyle' || enemy.type === 'boss_ignis';
      const isEthereal = enemy.type === 'wraith' || enemy.type === 'boss_malakor';
      const isHovering = enemy.isFlying || isWinged || isEthereal;
      const eliteScaleBoost = enemy.isElite && !enemy.isBoss ? 1.1 : 1.0;
      const sizeMult = (ENEMY_SIZE_MULT[enemy.type] ?? 0.92) * eliteScaleBoost;
      const targetH = ts * sizeMult;
      const baseScale = targetH / Math.max(1, actor.sprite.texture.height);

      // Smooth facing hysteresis so vertical road stretches don't jitter
      const cosA = Math.cos(enemy.angle);
      if (cosA < -0.18) actor.facing = -1;
      else if (cosA > 0.18) actor.facing = 1;

      actor.container.position.set(enemy.x * ts, enemy.y * ts);
      // Flying units soar cleanly above ground crowds & towers!
      const zBoost = enemy.isFlying ? 2500 : enemy.isBoss ? 25 : enemy.isElite ? 10 : 0;
      actor.container.zIndex = Math.round(enemy.y * 100) + zBoost;

      let spriteOffsetY = 0;
      let spriteRot = 0;
      let scaleX = baseScale * actor.facing;
      let scaleY = baseScale;
      const moving = enemy.freezeTimer <= 0 && enemy.stunTimer <= 0 && !enemy.engagedKnightId;

      if (isHovering) {
        if (isWinged) {
          // Wing-flap beat: brisk downstroke lift + smoother glide recovery
          const flapFreq = enemy.type === 'boss_ignis' ? 5.2 : 7.4;
          const flapRaw = Math.sin(t * flapFreq + actor.phase);
          const flapBeat = flapRaw > 0 ? Math.pow(flapRaw, 0.72) : -Math.pow(-flapRaw, 1.2);
          spriteOffsetY = -ts * (0.31 + flapBeat * 0.095);
          spriteRot = Math.sin(t * 2.4 + actor.phase) * 0.09 * actor.facing;
          // Wing span breathes slightly with flap stroke
          scaleX = baseScale * (1 + flapBeat * 0.075) * actor.facing;
          scaleY = baseScale * (1 - flapBeat * 0.065);
          const shadowScale = 0.84 - flapBeat * 0.11;
          actor.shadow.width = ts * sizeMult * 0.64 * shadowScale;
          actor.shadow.height = ts * sizeMult * 0.26 * shadowScale;
          actor.shadow.alpha = 0.62;

          // Ignis Rex molten ember wake!
          if (enemy.type === 'boss_ignis' && t - actor.lastAmbientTime > 0.18) {
            actor.lastAmbientTime = t;
            this.spawnSingleParticle({
              x: enemy.x - Math.cos(enemy.angle) * 0.25 + (Math.random() - 0.5) * 0.35,
              y: enemy.y - 0.35 + (Math.random() - 0.5) * 0.2,
              vx: (Math.random() - 0.5) * 0.4,
              vy: -0.5 - Math.random() * 0.5,
              size: 0.18,
              endSize: 0.04,
              color: Math.random() > 0.4 ? 0xff7020 : 0xffd54f,
              alpha: 0.9,
              life: 0.5,
              maxLife: 0.5,
              gravity: -0.2,
              drag: 0.96,
              texKind: 'spark',
              additive: true,
              alignVelocity: true,
              rot: 0,
              vrot: 0,
            });
          }
        } else {
          // Ethereal levitators (Wraith / Lich Sovereign Malakor)
          const floatWave = Math.sin(t * 3.6 + actor.phase);
          spriteOffsetY = -ts * (0.2 + floatWave * 0.075);
          spriteRot = Math.sin(t * 2.2 + actor.phase) * 0.06 * actor.facing;
          scaleX = baseScale * (1 - floatWave * 0.03) * actor.facing;
          scaleY = baseScale * (1 + floatWave * 0.045);
          actor.shadow.width = ts * sizeMult * 0.56;
          actor.shadow.height = ts * sizeMult * 0.22;
          actor.shadow.alpha = 0.48;

          if (t - actor.lastAmbientTime > (enemy.isBoss ? 0.22 : 0.42)) {
            actor.lastAmbientTime = t;
            this.spawnSingleParticle({
              x: enemy.x + (Math.random() - 0.5) * 0.28,
              y: enemy.y - 0.12,
              vx: -Math.cos(enemy.angle) * 0.25,
              vy: -0.35,
              size: enemy.isBoss ? 0.2 : 0.14,
              endSize: 0.04,
              color: enemy.isBoss ? 0x69f0ae : 0x70e8ff,
              alpha: 0.72,
              life: 0.46,
              maxLife: 0.46,
              gravity: -0.15,
              drag: 0.95,
              texKind: 'glow',
              additive: true,
              alignVelocity: false,
              rot: 0,
              vrot: 0,
            });
          }
        }
      } else if (enemy.type === 'slime' || enemy.type === 'minislime') {
        // Gelatinous rhythmic blob squish-and-stretch + toxic bubbles
        const phase = enemy.dist * 10.5 + actor.phase;
        const sq = moving ? Math.sin(phase) : Math.sin(t * 4.2 + actor.phase) * 0.45;
        const hop = moving ? Math.max(0, Math.sin(phase)) : 0;
        spriteOffsetY = -hop * ts * 0.11;
        scaleX = baseScale * (1 - sq * 0.16) * actor.facing;
        scaleY = baseScale * (1 + sq * 0.15);
        actor.shadow.width = ts * sizeMult * 0.74 * (1 - sq * 0.12);
        actor.shadow.height = ts * sizeMult * 0.3;
        actor.shadow.alpha = 0.85;
        if (t - actor.lastAmbientTime > 0.65) {
          actor.lastAmbientTime = t + Math.random() * 0.3;
          this.spawnSingleParticle({
            x: enemy.x + (Math.random() - 0.5) * 0.24,
            y: enemy.y - 0.18,
            vx: (Math.random() - 0.5) * 0.15,
            vy: -0.42,
            size: 0.11,
            endSize: 0.03,
            color: 0x86efac,
            alpha: 0.8,
            life: 0.42,
            maxLife: 0.42,
            gravity: -0.2,
            drag: 0.96,
            texKind: 'glow',
            additive: true,
            alignVelocity: false,
            rot: 0,
            vrot: 0,
          });
        }
      } else if (enemy.type === 'wolf') {
        // Quadruped crouching sprint gallop surge
        const gallop = enemy.dist * 12.5 + actor.phase;
        const surge = moving ? Math.sin(gallop) : 0;
        const hop = moving ? Math.abs(Math.sin(gallop)) : 0;
        spriteOffsetY = -hop * ts * 0.1;
        spriteRot = moving ? surge * 0.09 * actor.facing : 0;
        scaleX = baseScale * (1 + (hop - 0.35) * 0.14) * actor.facing;
        scaleY = baseScale * (1 - (hop - 0.35) * 0.1);
        actor.shadow.width = ts * sizeMult * 0.74;
        actor.shadow.height = ts * sizeMult * 0.26;
        actor.shadow.alpha = 0.88;
        if (moving && t - actor.lastDustTime > 0.36) {
          actor.lastDustTime = t + Math.random() * 0.14;
          this.spawnSingleParticle({
            x: enemy.x - Math.cos(enemy.angle) * 0.14,
            y: enemy.y + 0.04,
            vx: -Math.cos(enemy.angle) * 0.42,
            vy: -0.22,
            size: 0.15,
            endSize: 0.3,
            color: this.biome?.id === 'frostpeak' ? 0xdceeff : 0xc8baa0,
            alpha: 0.32,
            life: 0.32,
            maxLife: 0.32,
            gravity: -0.1,
            drag: 0.9,
            texKind: 'smoke',
            additive: false,
            alignVelocity: false,
            rot: Math.random() * Math.PI * 2,
            vrot: 2,
          });
        }
      } else if (enemy.type === 'ram') {
        // Heavy wheeled Siege Ram wooden rumble + wheel dust
        const rumble = moving ? Math.sin(t * 24 + actor.phase) : 0;
        spriteOffsetY = rumble * ts * 0.018;
        spriteRot = rumble * 0.022;
        scaleX = baseScale * actor.facing;
        scaleY = baseScale;
        actor.shadow.width = ts * sizeMult * 0.84;
        actor.shadow.height = ts * sizeMult * 0.34;
        actor.shadow.alpha = 0.92;
        if (moving && t - actor.lastDustTime > 0.28) {
          actor.lastDustTime = t;
          this.spawnSingleParticle({
            x: enemy.x - Math.cos(enemy.angle) * 0.2,
            y: enemy.y + 0.06,
            vx: -Math.cos(enemy.angle) * 0.32,
            vy: -0.18,
            size: 0.2,
            endSize: 0.38,
            color: this.biome?.id === 'frostpeak' ? 0xdceeff : 0xb8a88e,
            alpha: 0.34,
            life: 0.38,
            maxLife: 0.38,
            gravity: -0.08,
            drag: 0.92,
            texKind: 'smoke',
            additive: false,
            alignVelocity: false,
            rot: Math.random() * Math.PI * 2,
            vrot: 1.5,
          });
        }
      } else {
        // Bipeds: Heavy bruisers (orc, ironclad, ogre, boss_gruk) vs Nimble marchers (goblin, skeleton, cultist, acolyte)
        const isHeavy =
          enemy.type === 'orc' ||
          enemy.type === 'ironclad' ||
          enemy.type === 'ogre' ||
          enemy.type === 'boss_gruk';
        const strideFreq = isHeavy ? 7.8 : 11.2;
        const stride = enemy.dist * strideFreq + actor.phase;
        const sinS = Math.sin(stride);
        const hop = moving ? Math.abs(sinS) : 0;
        const hopAmp = isHeavy ? 0.062 : 0.1;
        const downStomp = moving && hop < 0.2 ? 1 - hop / 0.2 : 0;

        spriteOffsetY = -hop * ts * hopAmp;
        spriteRot = moving ? sinS * (isHeavy ? 0.065 : 0.115) : 0;

        // Expressive stride squash on down-step & stretch at hop peak
        if (moving) {
          const sx = isHeavy
            ? 1 + downStomp * 0.09 - hop * 0.04
            : 1 + downStomp * 0.06 - hop * 0.05;
          const sy = isHeavy
            ? 1 - downStomp * 0.1 + hop * 0.05
            : 1 - downStomp * 0.06 + hop * 0.07;
          scaleX = baseScale * sx * actor.facing;
          scaleY = baseScale * sy;
        } else {
          const idleB = Math.sin(t * 3.8 + actor.phase) * 0.03;
          scaleX = baseScale * (1 - idleB * 0.5) * actor.facing;
          scaleY = baseScale * (1 + idleB);
        }

        actor.shadow.width = ts * sizeMult * 0.68 * (1 - hop * 0.11);
        actor.shadow.height = ts * sizeMult * 0.28 * (1 - hop * 0.11);
        actor.shadow.alpha = 0.9;

        // Heavy footstep stomp dust & occasional nimble dust puffs
        if (moving && t - actor.lastDustTime > (enemy.isBoss ? 0.3 : isHeavy ? 0.48 : 0.78)) {
          actor.lastDustTime = t + Math.random() * 0.2;
          this.spawnSingleParticle({
            x: enemy.x + (Math.random() - 0.5) * 0.14,
            y: enemy.y + 0.05,
            vx: -Math.cos(enemy.angle) * 0.28 + (Math.random() - 0.5) * 0.18,
            vy: -0.18 - Math.random() * 0.16,
            size: enemy.isBoss ? 0.28 : isHeavy ? 0.2 : 0.14,
            endSize: enemy.isBoss ? 0.48 : isHeavy ? 0.36 : 0.26,
            color: this.biome?.id === 'frostpeak' ? 0xdceeff : 0xc8baa0,
            alpha: isHeavy ? 0.34 : 0.25,
            life: 0.38,
            maxLife: 0.38,
            gravity: -0.1,
            drag: 0.92,
            texKind: 'smoke',
            additive: false,
            alignVelocity: false,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 2,
          });
        }
      }

      actor.sprite.position.set(0, spriteOffsetY);
      actor.sprite.scale.set(scaleX, scaleY);
      actor.sprite.rotation = spriteRot;

      // Base tint & status coloring
      let tint = enemy.type === 'minislime' ? 0xcaff7a : 0xffffff;
      let alpha = enemy.type === 'wraith' ? 0.82 + Math.sin(t * 6.5 + actor.phase) * 0.1 : 1.0;

      if (enemy.freezeTimer > 0) {
        tint = 0x9cf0ff;
      } else if (enemy.slowTimer > 0) {
        tint = 0xa8d8ff;
      } else if (enemy.poisonTimer > 0) {
        tint = 0x9eff8c;
      } else if (enemy.speedBuffTimer > 0) {
        tint = 0xffc6a8;
      }
      actor.sprite.tint = tint;
      actor.sprite.alpha = alpha;

      // Tactile white hit flash (additive duplicate overlay!)
      if (enemy.hitFlashTimer > 0) {
        actor.flashSprite.visible = true;
        actor.flashSprite.position.copyFrom(actor.sprite.position);
        actor.flashSprite.scale.copyFrom(actor.sprite.scale);
        actor.flashSprite.rotation = actor.sprite.rotation;
        actor.flashSprite.alpha = clamp(enemy.hitFlashTimer * 9.5, 0, 0.9);
      } else {
        actor.flashSprite.visible = false;
      }

      // Boss & Elite Champion pulsing ground aura + Elite golden crown!
      if (enemy.isBoss) {
        const bossCol =
          enemy.type === 'boss_malakor'
            ? 0x5effb0
            : enemy.type === 'boss_ignis'
              ? 0xff6228
              : 0xffb738;
        const pulse = 0.88 + Math.sin(t * 3.8) * 0.12;
        actor.bossRune.visible = true;
        actor.bossRune.tint = bossCol;
        actor.bossRune.rotation = t * 0.85;
        actor.bossRune.width = ts * 1.48 * pulse;
        actor.bossRune.height = ts * 0.78 * pulse;
        actor.bossRune.alpha = 0.75;

        actor.bossGlow.visible = true;
        actor.bossGlow.tint = bossCol;
        actor.bossGlow.width = ts * 1.75 * pulse;
        actor.bossGlow.height = ts * 0.94 * pulse;
        actor.bossGlow.alpha = 0.42;
        actor.eliteCrown.visible = false;
      } else if (enemy.isElite) {
        const pulse = 0.88 + Math.sin(t * 4.4 + actor.phase) * 0.12;
        actor.bossRune.visible = true;
        actor.bossRune.tint = 0xffd54f;
        actor.bossRune.rotation = t * 0.7;
        actor.bossRune.width = ts * 0.98 * pulse;
        actor.bossRune.height = ts * 0.52 * pulse;
        actor.bossRune.alpha = 0.58;

        actor.bossGlow.visible = true;
        actor.bossGlow.tint = 0xffe066;
        actor.bossGlow.width = ts * 1.15 * pulse;
        actor.bossGlow.height = ts * 0.62 * pulse;
        actor.bossGlow.alpha = 0.34;

        actor.eliteCrown.visible = true;
        actor.eliteCrown.width = ts * 0.38;
        actor.eliteCrown.height = ts * 0.3;
        actor.eliteCrown.position.set(
          0,
          spriteOffsetY - targetH * 1.07 + Math.sin(t * 4.5 + actor.phase) * ts * 0.035,
        );
      } else {
        actor.bossRune.visible = false;
        actor.bossGlow.visible = false;
        actor.eliteCrown.visible = false;
      }

      // Poison bubbling motes
      if (enemy.poisonTimer > 0 && t - actor.lastPoisonTime > 0.34) {
        actor.lastPoisonTime = t;
        this.spawnSingleParticle({
          x: enemy.x + (Math.random() - 0.5) * 0.25,
          y: enemy.y - 0.25,
          vx: (Math.random() - 0.5) * 0.2,
          vy: -0.55,
          size: 0.13,
          endSize: 0.04,
          color: 0x76ff52,
          alpha: 0.9,
          life: 0.44,
          maxLife: 0.44,
          gravity: -0.3,
          drag: 0.96,
          texKind: 'glow',
          additive: true,
          alignVelocity: false,
          rot: 0,
          vrot: 0,
        });
      }

      // Batched status graphics & HP bar on shared unitOverlayGfx (zero per-enemy Graphics churn!)
      if (ov) {
        const ex = enemy.x * ts;
        const ey = enemy.y * ts;
        if (enemy.freezeTimer > 0 || enemy.markTimer > 0 || enemy.stunTimer > 0) {
          drewOverlay = true;
          this.drawEnemyStatusVisualsAt(ov, ex, ey, enemy, targetH, spriteOffsetY, t);
        }

        const hpRatio = clamp(enemy.hp / Math.max(1, enemy.maxHp), 0, 1);
        if (enemy.isBoss || hpRatio < 0.995) {
          drewOverlay = true;
          const barW = enemy.isBoss ? ts * 1.25 : ts * Math.max(0.56, sizeMult * 0.66);
          const barH = enemy.isBoss ? Math.max(5, ts * 0.13) : Math.max(3, ts * 0.085);
          const fillCol = enemy.isBoss
            ? 0xff4040
            : hpRatio > 0.5
              ? 0xef5350
              : hpRatio > 0.25
                ? 0xff9800
                : 0xff3d00;
          this.drawMiniHpBarAt(
            ov,
            ex,
            ey + spriteOffsetY - targetH * (enemy.isBoss ? 0.96 : 0.95),
            barW,
            barH,
            hpRatio,
            fillCol,
            enemy.isBoss,
          );
        }
      }
    }

    // Cleanup dead/leaked enemies cleanly
    for (const [id, actor] of this.enemyActors) {
      if (!seen.has(id)) {
        actor.container.parent?.removeChild(actor.container);
        actor.container.destroy({ children: true });
        this.enemyActors.delete(id);
      }
    }
    return drewOverlay;
  }

  private createEnemyActor(enemy: EnemyInstance): EnemyActor {
    const tex = this.tex!;
    const frame = this.getFrame(ENEMY_FRAME_MAP[enemy.type] ?? 'enemy_goblin');
    const container = new Container();

    const shadow = new Sprite(tex.shadow);
    shadow.anchor.set(0.5);

    const bossGlow = new Sprite(tex.glow);
    bossGlow.anchor.set(0.5);
    bossGlow.blendMode = 'add';
    bossGlow.visible = false;

    const bossRune = new Sprite(tex.rune);
    bossRune.anchor.set(0.5);
    bossRune.blendMode = 'add';
    bossRune.visible = false;

    const anchorY = frame.defaultAnchor?.y ?? 0.92;
    const sprite = new Sprite(frame);
    sprite.anchor.set(0.5, anchorY);

    const flashSprite = new Sprite(frame);
    flashSprite.anchor.set(0.5, anchorY);
    flashSprite.blendMode = 'add';
    flashSprite.tint = 0xffffff;
    flashSprite.visible = false;

    const eliteCrown = new Sprite(tex.crown);
    eliteCrown.anchor.set(0.5);
    eliteCrown.visible = false;

    container.addChild(shadow, bossGlow, bossRune, sprite, flashSprite, eliteCrown);
    return {
      container,
      shadow,
      bossRune,
      bossGlow,
      sprite,
      flashSprite,
      eliteCrown,
      type: enemy.type,
      phase: Math.random() * Math.PI * 2,
      facing: 1,
      lastDustTime: 0,
      lastPoisonTime: 0,
      lastAmbientTime: 0,
    };
  }

  private drawEnemyStatusVisualsAt(
    g: Graphics,
    ox: number,
    oy: number,
    enemy: EnemyInstance,
    targetH: number,
    offsetY: number,
    t: number,
  ): void {
    // 1. Translucent crystalline diamond ice cage when Frozen
    if (enemy.freezeTimer > 0) {
      const cy = oy + offsetY - targetH * 0.45;
      const rx = targetH * 0.36;
      const ry = targetH * 0.46;
      g.poly([
        ox,
        cy - ry,
        ox + rx,
        cy - ry * 0.15,
        ox + rx * 0.72,
        cy + ry * 0.85,
        ox - rx * 0.72,
        cy + ry * 0.85,
        ox - rx,
        cy - ry * 0.15,
      ])
        .fill({ color: 0x80e8ff, alpha: 0.28 })
        .stroke({ width: 1.6, color: 0xe6fbff, alpha: 0.88 });
      // Inner crystal facet line
      g.moveTo(ox, cy - ry)
        .lineTo(ox - rx * 0.2, cy + ry * 0.75)
        .stroke({ width: 1.1, color: 0xffffff, alpha: 0.65 });
    }

    // 2. Pulsing violet Arcane Mark diamond sigil overhead
    if (enemy.markTimer > 0) {
      const pulse = 1 + Math.sin(t * 7.5) * 0.14;
      const my = oy + offsetY - targetH * 1.12;
      const r = Math.max(4, targetH * 0.13) * pulse;
      g.poly([ox, my - r, ox + r * 0.82, my, ox, my + r, ox - r * 0.82, my])
        .fill({ color: 0xd08aff, alpha: 0.9 })
        .stroke({ width: 1.4, color: 0xffffff, alpha: 0.9 });
    }

    // 3. Orbiting golden stun stars above head
    if (enemy.stunTimer > 0) {
      const sy = oy + offsetY - targetH * 1.04;
      const rx = targetH * 0.28;
      const ry = targetH * 0.1;
      for (let i = 0; i < 3; i++) {
        const a = t * 6.5 + (i * Math.PI * 2) / 3;
        const sx = ox + Math.cos(a) * rx;
        const py = sy + Math.sin(a) * ry;
        g.circle(sx, py, Math.max(2, targetH * 0.055)).fill({ color: 0xffe45e, alpha: 0.95 });
      }
    }
  }

  private drawMiniHpBarAt(
    g: Graphics,
    cx: number,
    cy: number,
    width: number,
    height: number,
    ratio: number,
    fillColor: number,
    isBoss: boolean,
  ): void {
    const x = cx - width / 2;
    const y = cy - height / 2;
    // Crisp dark border + background
    g.roundRect(x - 1, y - 1, width + 2, height + 2, 2.5)
      .fill({ color: 0x090c12, alpha: 0.92 })
      .stroke({ width: isBoss ? 1.4 : 0.8, color: isBoss ? 0xf5c851 : 0x090c12, alpha: 0.95 });
    if (ratio > 0) {
      g.roundRect(x, y, Math.max(1.5, width * ratio), height, 1.5).fill({
        color: fillColor,
        alpha: 1,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Layer 3: Dynamic Projectiles & Motion Trails
  // ---------------------------------------------------------------------------

  private renderProjectiles(engine: GameEngine, t: number): void {
    if (!this.projectileGfx) return;
    const g = this.projectileGfx;
    g.clear();

    const ts = this.tileSize;
    let glowIdx = 0;

    const allocGlow = (x: number, y: number, size: number, color: number, alpha: number) => {
      if (glowIdx >= this.projectileGlowPool.length) return;
      const sp = this.projectileGlowPool[glowIdx++];
      sp.visible = true;
      sp.position.set(x, y);
      sp.width = size;
      sp.height = size;
      sp.tint = color;
      sp.alpha = alpha;
    };

    for (const p of engine.projectiles) {
      const arcOffset = p.arcHeight > 0 ? Math.sin(p.progress * Math.PI) * p.arcHeight * ts : 0;
      const px = p.x * ts;
      const py = p.y * ts - arcOffset;
      const ang = Math.atan2(p.targetY - p.startY, p.targetX - p.startX);
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);

      switch (p.kind) {
        case 'arrow':
        case 'poison_arrow': {
          const isVenom = p.kind === 'poison_arrow';
          const len = ts * 0.38;
          // Crisp velocity streak tail
          g.moveTo(px - dx * len * 1.4, py - dy * len * 1.4)
            .lineTo(px, py)
            .stroke({
              width: 2.0,
              color: isVenom ? 0x76ff52 : 0xfff3cc,
              alpha: 0.55,
              cap: 'round',
            });
          // Wooden/feathered arrow shaft
          g.moveTo(px - dx * len * 0.65, py - dy * len * 0.65)
            .lineTo(px + dx * len * 0.35, py + dy * len * 0.35)
            .stroke({ width: 2.2, color: isVenom ? 0x52cc3a : 0xd8a668, cap: 'round' });
          // Gleaming arrowhead
          g.circle(px + dx * len * 0.35, py + dy * len * 0.35, 2.2).fill({
            color: isVenom ? 0xb4ff6e : 0xffffff,
          });
          if (isVenom) {
            allocGlow(px, py, ts * 0.42, 0x66ff4d, 0.55);
          }
          break;
        }

        case 'bolt': {
          // Heavy golden-tipped armor-piercing crossbow bolt
          const len = ts * 0.44;
          g.moveTo(px - dx * len * 1.6, py - dy * len * 1.6)
            .lineTo(px, py)
            .stroke({ width: 2.6, color: 0xffd54f, alpha: 0.6, cap: 'round' });
          g.moveTo(px - dx * len * 0.6, py - dy * len * 0.6)
            .lineTo(px + dx * len * 0.45, py + dy * len * 0.45)
            .stroke({ width: 3.0, color: 0xffe484, cap: 'round' });
          allocGlow(px + dx * len * 0.35, py + dy * len * 0.35, ts * 0.46, 0xffe066, 0.72);
          break;
        }

        case 'arcane_orb':
        case 'hex_bolt': {
          const isHex = p.kind === 'hex_bolt';
          const coreCol = isHex ? 0xf062ff : 0xb388ff;
          const haloCol = isHex ? 0xd538ff : 0x7a62ff;
          // Trailing energy ribbon
          g.moveTo(px - dx * ts * 0.45, py - dy * ts * 0.45)
            .lineTo(px, py)
            .stroke({ width: 3.2, color: haloCol, alpha: 0.45, cap: 'round' });
          g.circle(px, py, Math.max(3.2, ts * 0.095)).fill({ color: coreCol });
          g.circle(px, py, Math.max(1.8, ts * 0.05)).fill({ color: 0xffffff });
          allocGlow(px, py, ts * 0.68, haloCol, 0.78);

          if (Math.random() < 0.32) {
            this.spawnSingleParticle({
              x: p.x,
              y: p.y - arcOffset / ts,
              vx: (Math.random() - 0.5) * 0.4,
              vy: (Math.random() - 0.5) * 0.4,
              size: 0.11,
              endSize: 0.02,
              color: coreCol,
              alpha: 0.85,
              life: 0.24,
              maxLife: 0.24,
              gravity: 0,
              drag: 0.92,
              texKind: 'star',
              additive: true,
              alignVelocity: false,
              rot: 0,
              vrot: 4,
            });
          }
          break;
        }

        case 'shell':
        case 'fire_shell':
        case 'thunder_shell': {
          // Ground shadow directly beneath arcing cannonball!
          const shScale = clamp(1 - arcOffset / (ts * 2.2), 0.45, 1);
          g.ellipse(p.x * ts, p.y * ts, ts * 0.14 * shScale, ts * 0.07 * shScale).fill({
            color: 0x0a0d12,
            alpha: 0.42 * shScale,
          });

          const r = Math.max(4, ts * 0.125);
          const isFire = p.kind === 'fire_shell';
          const isThunder = p.kind === 'thunder_shell';
          const shellCol = isThunder ? 0x456380 : 0x262930;
          const fuseCol = isThunder ? 0x80e8ff : isFire ? 0xff7020 : 0xffb74d;

          g.circle(px, py, r)
            .fill({ color: shellCol })
            .stroke({ width: 1.2, color: isThunder ? 0x9be8ff : 0x5c6470 });
          g.circle(px - r * 0.3, py - r * 0.3, r * 0.35).fill({ color: 0xffffff, alpha: 0.45 });
          allocGlow(px, py, ts * (isFire ? 0.75 : 0.52), fuseCol, isFire ? 0.85 : 0.65);

          // Continuous trailing smoke & ember puffs
          if (Math.random() < 0.55) {
            this.spawnSingleParticle({
              x: p.x,
              y: p.y - arcOffset / ts,
              vx: (Math.random() - 0.5) * 0.3,
              vy: -0.25,
              size: isFire ? 0.2 : 0.17,
              endSize: 0.32,
              color: isFire ? 0xff7824 : isThunder ? 0x8be2ff : 0x524c48,
              alpha: isFire ? 0.8 : 0.45,
              life: 0.34,
              maxLife: 0.34,
              gravity: -0.2,
              drag: 0.93,
              texKind: isFire ? 'glow' : 'smoke',
              additive: isFire || isThunder,
              alignVelocity: false,
              rot: Math.random() * Math.PI,
              vrot: 2,
            });
          }
          break;
        }

        case 'frost_shard': {
          // Spinning faceted cyan crystal
          const spin = t * 14 + p.x;
          const r = Math.max(3.6, ts * 0.115);
          const c1 = Math.cos(spin);
          const s1 = Math.sin(spin);
          g.poly([
            px + c1 * r * 1.35,
            py + s1 * r * 1.35,
            px - s1 * r * 0.65,
            py + c1 * r * 0.65,
            px - c1 * r * 1.35,
            py - s1 * r * 1.35,
            px + s1 * r * 0.65,
            py - c1 * r * 0.65,
          ])
            .fill({ color: 0x8ef0ff })
            .stroke({ width: 1.1, color: 0xffffff, alpha: 0.9 });
          allocGlow(px, py, ts * 0.58, 0x62dcff, 0.72);
          break;
        }

        case 'sunbeam': {
          const len = ts * 0.68;
          g.moveTo(px - dx * len, py - dy * len)
            .lineTo(px + dx * len * 0.3, py + dy * len * 0.3)
            .stroke({ width: 4.2, color: 0xffdf59, alpha: 0.85, cap: 'round' });
          g.moveTo(px - dx * len * 0.8, py - dy * len * 0.8)
            .lineTo(px + dx * len * 0.3, py + dy * len * 0.3)
            .stroke({ width: 1.8, color: 0xffffff, alpha: 0.95, cap: 'round' });
          allocGlow(px, py, ts * 0.82, 0xffe470, 0.9);
          break;
        }

        default: {
          g.circle(px, py, 3.2).fill({ color: 0xffffff });
          allocGlow(px, py, ts * 0.45, 0x9be8ff, 0.7);
          break;
        }
      }
    }

    // Hide unused projectile glow sprites
    for (let i = glowIdx; i < this.projectileGlowPool.length; i++) {
      this.projectileGlowPool[i].visible = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Layer 4: Dynamic Lights, Pending Meteors, Rings, Pillars, Slashes, Bolts, Particles
  // ---------------------------------------------------------------------------

  private renderVfxAndLights(engine: GameEngine, t: number): void {
    if (!this.vfxGfx || !this.tex) return;
    const g = this.vfxGfx;
    g.clear();
    const ts = this.tileSize;

    // 1. Dynamic Persistent Tower & Hazard Lights
    let lightIdx = 0;
    const addLight = (x: number, y: number, size: number, color: number, alpha: number) => {
      if (lightIdx >= this.lightPool.length) return;
      const sp = this.lightPool[lightIdx++];
      sp.visible = true;
      sp.position.set(x, y);
      sp.width = size;
      sp.height = size;
      sp.tint = color;
      sp.alpha = alpha;
    };

    for (const tower of engine.towers) {
      if (tower.scorchedTimer > 0) continue;
      const cx = (tower.col + 0.5) * ts;
      const cy = (tower.row + 0.72) * ts;
      if (tower.level === 5) {
        const pulse = 0.88 + Math.sin(t * 4.2 + tower.col) * 0.12;
        addLight(cx, cy - ts * 0.45, ts * 1.75 * pulse, 0xffd966, 0.32 * pulse);
      }
      if (tower.type === 'sunforge') {
        const flick = 0.85 + Math.sin(t * 11 + tower.col * 2) * 0.15;
        const ox = tower.level >= 4 ? 0 : ts * 0.16;
        const oy = tower.level >= 4 ? -ts * 0.78 : -ts * 0.26;
        addLight(cx + ox, cy + oy, ts * 1.55 * flick, 0xffb732, 0.42 * flick);
      } else if (tower.type === 'arcane') {
        const pulse = 0.85 + Math.sin(t * 4.5 + tower.row) * 0.15;
        const col = tower.level >= 4 && tower.branch === 'B' ? 0xe066ff : 0x90d8ff;
        addLight(cx, cy - ts * (tower.level >= 4 ? 0.94 : 0.86), ts * 1.15 * pulse, col, 0.44 * pulse);
      } else if (tower.type === 'frost') {
        const pulse = 0.86 + Math.sin(t * 3.8 + tower.col) * 0.14;
        addLight(cx, cy - ts * (tower.level >= 4 ? 0.9 : 0.84), ts * 1.08 * pulse, 0x6ee4ff, 0.38 * pulse);
      }
    }

    for (const h of engine.hazards) {
      const fade = clamp(h.remaining / 0.75, 0, 1);
      if (h.kind === 'burn') {
        const flick = 0.88 + Math.sin(t * 16 + h.x) * 0.12;
        addLight(h.x * ts, h.y * ts, h.radius * 2.4 * ts * flick, 0xff6d1c, 0.35 * fade);
      } else {
        addLight(h.x * ts, h.y * ts, h.radius * 2.1 * ts, 0x62dcff, 0.22 * fade);
      }
    }

    // 2. Pending Meteors (Ground target rune sigil + blazing comet streaking from upper sky!)
    let meteorRuneIdx = 0;
    for (const m of engine.pendingMeteors) {
      const tx = m.x * ts;
      const ty = m.y * ts;
      const rPx = m.radius * ts;
      const progress = clamp(1 - m.delay / Math.max(0.05, m.maxDelay), 0, 1);

      // Pulsing target magic circle
      if (meteorRuneIdx < this.meteorRunePool.length) {
        const rune = this.meteorRunePool[meteorRuneIdx++];
        rune.visible = true;
        rune.position.set(tx, ty);
        rune.tint = 0xff6228;
        rune.rotation = t * 2.8;
        const sc = rPx * 2 * (1.06 - progress * 0.12);
        rune.width = sc;
        rune.height = sc;
        rune.alpha = 0.52 + progress * 0.42;
      }

      // Danger perimeter & shrinking lock-on circle
      g.circle(tx, ty, rPx)
        .fill({ color: 0xff4500, alpha: 0.14 + progress * 0.16 })
        .stroke({ width: 2.2, color: 0xffb74d, alpha: 0.9 });
      g.circle(tx, ty, rPx * (1 - progress * 0.85)).stroke({
        width: 2.0,
        color: 0xffe082,
        alpha: 0.85,
      });

      // Blazing comet streaking diagonally from upper-right sky
      const startOffX = ts * 2.8;
      const startOffY = -ts * 5.2;
      const mx = tx + startOffX * (1 - progress);
      const my = ty + startOffY * (1 - progress);
      const tailX = mx + startOffX * 0.34;
      const tailY = my + startOffY * 0.34;

      // Fiery comet ribbon
      g.moveTo(tailX, tailY)
        .lineTo(mx, my)
        .stroke({ width: ts * 0.44, color: 0xff5a12, alpha: 0.45, cap: 'round' });
      g.moveTo(mx + startOffX * 0.18, my + startOffY * 0.18)
        .lineTo(mx, my)
        .stroke({ width: ts * 0.24, color: 0xffd54f, alpha: 0.88, cap: 'round' });

      // Molten rock core
      g.circle(mx, my, ts * 0.22).fill({ color: 0xfff3a8 });
      g.circle(mx, my, ts * 0.13).fill({ color: 0xffffff });
      addLight(mx, my, ts * 1.9, 0xff7818, 0.92);

      // Roaring trail sparks
      if (Math.random() < 0.75) {
        this.spawnSingleParticle({
          x: mx / ts,
          y: my / ts,
          vx: (Math.random() - 0.5) * 1.2 + 0.8,
          vy: (Math.random() - 0.5) * 1.2 - 1.2,
          size: 0.24,
          endSize: 0.05,
          color: Math.random() > 0.35 ? 0xff7818 : 0xffe478,
          alpha: 0.95,
          life: 0.28,
          maxLife: 0.28,
          gravity: 0.4,
          drag: 0.92,
          texKind: 'spark',
          additive: true,
          alignVelocity: true,
          rot: 0,
          vrot: 0,
        });
      }
    }

    for (let i = meteorRuneIdx; i < this.meteorRunePool.length; i++) {
      this.meteorRunePool[i].visible = false;
    }

    // 3. Expanding Additive Shockwave Rings
    for (let i = 0; i < MAX_RINGS; i++) {
      const sp = this.ringSprites[i];
      const r = this.rings[i];
      if (!r) {
        sp.visible = false;
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - prog, 2.2);
      const rad = (r.startR + (r.endR - r.startR) * eased) * ts;
      sp.visible = true;
      sp.position.set(r.x * ts, r.y * ts);
      sp.width = Math.max(4, rad * 2);
      sp.height = Math.max(4, rad * 2);
      sp.tint = r.color;
      sp.alpha = clamp(1 - prog, 0, 1) * r.alpha;
    }

    // 4. Vertical Celestial Light Pillars (Summon Vanguard / Tower Build / Upgrade)
    for (let i = 0; i < MAX_PILLARS; i++) {
      const sp = this.pillarSprites[i];
      const p = this.pillars[i];
      if (!p) {
        sp.visible = false;
        continue;
      }
      const prog = 1 - p.life / p.maxLife;
      const fade = prog < 0.15 ? prog / 0.15 : 1 - (prog - 0.15) / 0.85;
      sp.visible = true;
      sp.position.set(p.x * ts, p.y * ts);
      sp.width = p.width * ts * (1.15 - prog * 0.45);
      sp.height = p.height * ts;
      sp.tint = p.color;
      sp.alpha = clamp(fade, 0, 1) * 0.92;
    }

    // 5. Crescent Sword-Slash Arcs (Knight Melee Clashes!)
    for (let i = 0; i < MAX_SLASHES; i++) {
      const sp = this.slashSprites[i];
      const s = this.slashes[i];
      if (!s) {
        sp.visible = false;
        continue;
      }
      const prog = 1 - s.life / s.maxLife;
      sp.visible = true;
      sp.position.set(s.x * ts, s.y * ts);
      sp.rotation = s.angle + prog * 0.55;
      const sz = s.scale * ts * (0.75 + prog * 0.55);
      sp.width = sz;
      sp.height = sz;
      sp.tint = s.color;
      sp.alpha = clamp(1 - prog, 0, 1) * 0.95;
    }

    // 6. Multi-Segment Jagged Branching Chain Lightning Bolts
    for (const bolt of this.bolts) {
      const alpha = clamp(bolt.life / bolt.maxLife, 0, 1);
      const pts = bolt.points;
      if (pts.length < 2) continue;

      for (let i = 0; i < pts.length - 1; i++) {
        const x1 = pts[i].x * ts;
        const y1 = pts[i].y * ts;
        const x2 = pts[i + 1].x * ts;
        const y2 = pts[i + 1].y * ts;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / len;
        const ny = dx / len;
        const segs = Math.max(4, Math.min(8, Math.round(len / 18)));

        const jagged: Array<{ x: number; y: number }> = [{ x: x1, y: y1 }];
        for (let s = 1; s < segs; s++) {
          const frac = s / segs;
          const jitter = (hash2d(bolt.seed + i * 17, s, Math.floor(t * 24)) - 0.5) * ts * 0.42;
          jagged.push({
            x: x1 + dx * frac + nx * jitter,
            y: y1 + dy * frac + ny * jitter,
          });
        }
        jagged.push({ x: x2, y: y2 });

        // Wide cyan/violet outer bolt
        g.moveTo(jagged[0].x, jagged[0].y);
        for (let s = 1; s < jagged.length; s++) g.lineTo(jagged[s].x, jagged[s].y);
        g.stroke({ width: 5.5, color: bolt.color, alpha: alpha * 0.5, cap: 'round', join: 'round' });

        // Crisp blazing white inner core
        g.moveTo(jagged[0].x, jagged[0].y);
        for (let s = 1; s < jagged.length; s++) g.lineTo(jagged[s].x, jagged[s].y);
        g.stroke({ width: 2.0, color: 0xffffff, alpha: alpha * 0.98, cap: 'round', join: 'round' });

        // Occasional electric fork branch off midpoint
        if (jagged.length >= 4) {
          const mid = jagged[Math.floor(jagged.length / 2)];
          const bAng = Math.atan2(dy, dx) + (i % 2 === 0 ? 0.65 : -0.65);
          const bLen = ts * 0.38;
          g.moveTo(mid.x, mid.y)
            .lineTo(mid.x + Math.cos(bAng) * bLen, mid.y + Math.sin(bAng) * bLen)
            .stroke({ width: 1.6, color: bolt.color, alpha: alpha * 0.72, cap: 'round' });
        }

        // Electric flash glow node at chained target
        addLight(x2, y2, ts * 0.92, bolt.color, alpha * 0.85);
      }
    }

    // 7. Blazing Dragon Scorch Beams (Ignis Rex)
    for (const b of this.beams) {
      const alpha = clamp(b.life / b.maxLife, 0, 1);
      const x1 = b.x1 * ts;
      const y1 = b.y1 * ts;
      const x2 = b.x2 * ts;
      const y2 = b.y2 * ts;

      g.moveTo(x1, y1)
        .lineTo(x2, y2)
        .stroke({ width: ts * 0.34 * alpha + 3, color: 0xff4a12, alpha: alpha * 0.55, cap: 'round' });
      g.moveTo(x1, y1)
        .lineTo(x2, y2)
        .stroke({ width: ts * 0.16 * alpha + 1.5, color: 0xffb732, alpha: alpha * 0.88, cap: 'round' });
      g.moveTo(x1, y1)
        .lineTo(x2, y2)
        .stroke({ width: 2.2, color: 0xffffff, alpha: alpha * 0.95, cap: 'round' });
      addLight(x2, y2, ts * 1.45, 0xff6218, alpha * 0.85);
    }

    // Hide unused dynamic lights
    for (let i = lightIdx; i < this.lightPool.length; i++) {
      this.lightPool[i].visible = false;
    }

    // 8. Pooled Burst Particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const sp = this.particleSprites[i];
      const p = this.particles[i];
      if (!p) {
        sp.visible = false;
        continue;
      }
      const prog = 1 - p.life / p.maxLife;
      const sz = (p.size + (p.endSize - p.size) * prog) * ts;

      sp.visible = true;
      sp.texture =
        p.texKind === 'spark'
          ? this.tex.spark
          : p.texKind === 'smoke'
            ? this.tex.smoke
            : p.texKind === 'star'
              ? this.tex.star
              : this.tex.glow;
      sp.blendMode = p.additive ? 'add' : 'normal';
      sp.position.set(p.x * ts, p.y * ts);
      sp.tint = p.color;
      sp.alpha = clamp(1 - prog * prog, 0, 1) * p.alpha;

      if (p.alignVelocity) {
        const speed = Math.hypot(p.vx, p.vy);
        sp.rotation = speed > 0.05 ? Math.atan2(p.vy, p.vx) : p.rot;
        sp.width = Math.max(3, sz * (1.5 + clamp(speed * 0.35, 0, 1.5)));
        sp.height = Math.max(2, sz * 0.52);
      } else {
        sp.rotation = p.rot;
        sp.width = Math.max(2, sz);
        sp.height = Math.max(2, sz);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Layer 5: Living Atmosphere (Drifting Cloud Shadows & Biome Particles)
  // ---------------------------------------------------------------------------

  private updateAtmosphere(engine: GameEngine, t: number): void {
    if (!this.tex) return;
    const ts = this.tileSize;
    const biomeId = this.biome?.id ?? 'emerald';

    for (const c of this.cloudShadows) {
      c.sprite.position.set(c.x * ts, c.y * ts);
      c.sprite.width = c.scaleX * ts * 1.35;
      c.sprite.height = c.scaleY * ts * 0.95;
      c.sprite.alpha = c.alpha;
    }

    // Biome Volumetric Light Shafts (Emerald sunlit god-rays / Ashen volcanic glow / Frostpeak aurora ribbons!)
    const bounds = this.getVisibleWorldBounds();
    const spanW = (bounds.maxX - bounds.minX) * ts;
    const spanH = (bounds.maxY - bounds.minY) * ts;
    const midX = ((bounds.minX + bounds.maxX) * 0.5) * ts;
    const midY = ((bounds.minY + bounds.maxY) * 0.5) * ts;

    for (let i = 0; i < this.lightShafts.length; i++) {
      const sh = this.lightShafts[i];
      const drift = Math.sin(t * (0.28 + i * 0.08) + i * 2.1);
      const breathe = 0.5 + 0.5 * Math.sin(t * (0.55 + i * 0.14) + i * 1.7);
      if (biomeId === 'emerald') {
        sh.tint = 0xfff3b0;
        sh.rotation = -0.52;
        sh.width = Math.max(120, spanW * 0.34);
        sh.height = Math.max(360, spanH * 1.35);
        sh.position.set(midX + (i - 1) * spanW * 0.32 + drift * ts * 0.85, midY);
        sh.alpha = 0.045 + breathe * 0.045;
      } else if (biomeId === 'ashen') {
        sh.tint = i === 1 ? 0xff5a1f : 0xc026d3;
        sh.rotation = 0.35 * (i - 1);
        sh.width = Math.max(150, spanW * 0.42);
        sh.height = Math.max(340, spanH * 1.15);
        sh.position.set(midX + (i - 1) * spanW * 0.34 + drift * ts * 0.6, midY + ts * 0.6);
        sh.alpha = 0.05 + breathe * 0.045;
      } else {
        // Frostpeak shimmering boreal aurora ribbons
        sh.tint = i === 1 ? 0x5eead4 : 0x60a5fa;
        sh.rotation = -0.32 + drift * 0.06;
        sh.width = Math.max(140, spanW * 0.38);
        sh.height = Math.max(360, spanH * 1.25);
        sh.position.set(midX + (i - 1) * spanW * 0.34 + drift * ts * 0.9, midY - ts * 0.4);
        sh.alpha = 0.045 + breathe * 0.048;
      }
    }

    // Pulsing crimson screen-edge vignette when any Boss is alive
    if (this.bossVignetteGfx) {
      const hasBoss = engine.enemies.some((e) => e.isBoss && !e.dead && !e.reachedGate);
      if (hasBoss) {
        this.bossVignetteGfx.visible = true;
        this.bossVignetteGfx.clear();
        const pulse = 0.5 + 0.5 * Math.sin(t * 3.8);
        const w = this.cssWidth;
        const h = this.cssHeight;
        const edge = Math.max(14, Math.min(w, h) * 0.045);
        this.bossVignetteGfx
          .rect(0, 0, w, h)
          .stroke({ width: edge * 1.6, color: 0xef4444, alpha: 0.1 + pulse * 0.12 });
      } else {
        this.bossVignetteGfx.visible = false;
      }
    }

    for (let i = 0; i < this.ambientSprites.length; i++) {
      const sp = this.ambientSprites[i];
      const m = this.ambientMotes[i];
      if (!m) {
        sp.visible = false;
        continue;
      }
      sp.visible = true;
      sp.position.set(m.x * ts, m.y * ts);
      sp.tint = m.tint;

      const twinkle = 0.45 + 0.55 * Math.sin(t * 2.8 + m.phase);
      if (m.kind === 'firefly') {
        sp.texture = this.tex.glow;
        sp.blendMode = 'add';
        const sz = m.size * ts * (0.85 + twinkle * 0.55);
        sp.width = sz;
        sp.height = sz;
        sp.alpha = 0.25 + twinkle * 0.65;
      } else if (m.kind === 'leaf') {
        sp.texture = this.tex.spark;
        sp.blendMode = 'normal';
        sp.width = m.size * ts * 0.85;
        sp.height = m.size * ts * 0.45;
        sp.rotation = t * 2.2 + m.phase;
        sp.alpha = 0.65;
      } else if (m.kind === 'ember') {
        sp.texture = this.tex.glow;
        sp.blendMode = 'add';
        const sz = m.size * ts * (0.8 + twinkle * 0.5);
        sp.width = sz;
        sp.height = sz;
        sp.alpha = 0.35 + twinkle * 0.6;
      } else {
        // Frostpeak snow flurry
        sp.texture = i % 3 === 0 ? this.tex.star : this.tex.glow;
        sp.blendMode = 'add';
        const sz = m.size * ts * (0.8 + twinkle * 0.35);
        sp.width = sz;
        sp.height = sz;
        sp.rotation = t * 1.4 + m.phase;
        sp.alpha = 0.42 + twinkle * 0.48;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Layer 6: Spell Reticle & Pooled Floating Combat Texts
  // ---------------------------------------------------------------------------

  private renderSpellReticle(overlay: RenderOverlayState, t: number): void {
    if (!this.spellReticleContainer || !this.spellReticleRune || !this.spellReticleGfx) return;
    if (!overlay.activeSpell || !overlay.spellPreviewPos) {
      this.spellReticleContainer.visible = false;
      return;
    }

    const spell = SPELLS[overlay.activeSpell];
    const ts = this.tileSize;
    const cx = overlay.spellPreviewPos.x * ts;
    const cy = overlay.spellPreviewPos.y * ts;
    const rPx = spell.radius * ts;
    const col = hexToNumber(spell.color, 0xff8a65);
    const accent = hexToNumber(spell.accentColor, 0xffffff);

    this.spellReticleContainer.visible = true;
    this.spellReticleContainer.position.set(cx, cy);

    this.spellReticleRune.tint = col;
    this.spellReticleRune.rotation = t * 1.3;
    const pulse = 0.96 + Math.sin(t * 5.2) * 0.04;
    this.spellReticleRune.width = rPx * 2 * pulse;
    this.spellReticleRune.height = rPx * 2 * pulse;
    this.spellReticleRune.alpha = 0.72;

    const g = this.spellReticleGfx;
    g.clear();
    g.circle(0, 0, rPx).fill({ color: col, alpha: 0.14 });
    drawDashedCircle(g, 0, 0, rPx, 8, 5, -t * 0.8);
    g.stroke({ width: 2.2, color: accent, alpha: 0.92 });
    // Center crosshair
    g.moveTo(-8, 0).lineTo(8, 0).moveTo(0, -8).lineTo(0, 8).stroke({
      width: 1.8,
      color: 0xffffff,
      alpha: 0.85,
    });
  }

  private syncFloatingTexts(engine: GameEngine): void {
    if (!this.layer6Ui) return;
    const ts = this.tileSize;
    const seen = new Set<string>();
    const maxTexts = this.dpr > 1.5 || this.cssWidth < 600 ? 14 : 28;
    const list =
      engine.floatingTexts.length > maxTexts
        ? engine.floatingTexts.slice(engine.floatingTexts.length - maxTexts)
        : engine.floatingTexts;

    for (const ft of list) {
      seen.add(ft.id);
      let label = this.floatingTextPool.get(ft.id);
      if (!label) {
        const basePx = Math.max(11, Math.round(ts * 0.31 * ft.scale));
        label = new Text({
          text: ft.text,
          style: {
            fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
            fontSize: basePx,
            fontWeight: '800',
            fill: ft.color,
            stroke: { color: '#090c14', width: 3.6, join: 'round' },
            letterSpacing: 0.3,
          },
        });
        label.anchor.set(0.5);
        this.floatingTextPool.set(ft.id, label);
        this.layer6Ui.addChild(label);
      }

      const progress = clamp(1 - ft.life / Math.max(0.05, ft.maxLife), 0, 1);
      const pop = progress < 0.14 ? 0.8 + (progress / 0.14) * 0.32 : 1.12 - (progress - 0.14) * 0.18;
      label.position.set(ft.x * ts, ft.y * ts - progress * ts * 0.42);
      label.scale.set(pop);
      label.alpha = progress > 0.65 ? clamp((1 - progress) / 0.35, 0, 1) : 1;
    }

    // Destroy expired floating texts cleanly (zero leaks, zero per-frame allocations)
    for (const [id, txt] of this.floatingTextPool) {
      if (!seen.has(id)) {
        txt.parent?.removeChild(txt);
        txt.destroy();
        this.floatingTextPool.delete(id);
      }
    }
  }
}
