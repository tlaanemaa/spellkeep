import './styles/main.css';
import { SoundEngine } from './game/audio.ts';
import { GameEngine } from './game/engine.ts';
import { GameRenderer, type RenderOverlayState } from './game/renderer.ts';
import {
  clearActiveRun,
  loadActiveRun,
  loadHighScores,
  loadSettings,
  recordRunScore,
  saveActiveRun,
  saveSettings,
} from './game/storage.ts';
import { telemetry } from './game/telemetry.ts';
import {
  type BiomeId,
  type DifficultyId,
  type GamePhase,
  type GridCoord,
  type SpellId,
  type TargetPriority,
  type TowerBranch,
  type TowerType,
  type Vec2,
} from './game/types.ts';
import { HudController, type HudInteractionState, type PlacementAnchor } from './ui/hud.ts';

const TARGET_PRIORITY_ORDER: readonly TargetPriority[] = ['first', 'strong', 'close', 'weak'];
const TOWER_HOTKEYS: readonly TowerType[] = [
  'watchtower',
  'arcane',
  'bombard',
  'frost',
  'barracks',
  'sunforge',
];

interface SpellkeepDebugHandle {
  getEngine: () => GameEngine | null;
  getBoardRect: () => { x: number; y: number; width: number; height: number; tileSize: number };
  getDiagnostics: () => Record<string, unknown>;
  getState: () => {
    screen: 'title' | 'game';
    paused: boolean;
    speed: 1 | 2 | 3;
    soundMuted: boolean;
    phase: GamePhase | null;
    wave: number;
    gold: number;
    lives: number;
    mana: number;
    score: number;
    seed: string | null;
    biome: BiomeId | null;
    difficulty: DifficultyId | null;
    towerCount: number;
    enemyCount: number;
    decreeCount: number;
    combosTriggered: number;
    interaction: RenderOverlayState;
  };
}

declare global {
  interface Window {
    __SPELLKEEP__?: SpellkeepDebugHandle;
  }
}

class SpellkeepApp {
  private readonly hud: HudController;
  private readonly renderer: GameRenderer;
  private readonly sound: SoundEngine;

  private engine: GameEngine | null = null;
  private screen: 'title' | 'game' = 'title';
  private paused = false;
  private orientationPauseUntil = 0;

  private speed: 1 | 2 | 3;
  private soundMuted: boolean;
  private difficulty: DifficultyId;

  // Interactive overlay state
  private placementMode: TowerType | null = null;
  private previewTile: GridCoord | null = null;
  private selectedTowerId: string | null = null;
  private rallySelectTowerId: string | null = null;
  private activeSpell: SpellId | null = null;
  private spellPreviewPos: Vec2 | null = null;
  private hoverTile: GridCoord | null = null;

  // Lifecycle tracking
  private lastPhase: GamePhase | null = null;
  private recordedVictory = false;
  private recordedDefeat = false;
  private lastFrameTime = performance.now();
  private stageWidth = 0;
  private stageHeight = 0;

  // Pointer gesture tracking
  private activePointerId: number | null = null;
  private pointerDownPos: { x: number; y: number } | null = null;

  constructor(root: HTMLElement) {
    telemetry.install();

    const settings = loadSettings();
    this.speed = settings.speed;
    this.soundMuted = settings.soundMuted;
    this.difficulty = settings.difficulty;
    this.sound = new SoundEngine(this.soundMuted);

    this.hud = new HudController(root, {
      onStartNewRun: (biome, seed, difficulty) => this.startNewRun(biome, seed, difficulty),
      onSelectDifficulty: (difficulty) => {
        this.difficulty = difficulty;
        saveSettings({ difficulty });
      },
      onResumeSavedRun: () => this.resumeSavedRun(),
      onToggleSpeed: () => this.cycleSpeed(),
      onToggleSound: () => this.toggleSound(),
      onOpenPauseMenu: () => this.openPauseMenu(),
      onClosePauseMenu: () => this.closePauseMenu(),
      onSendWave: () => this.sendWave(),
      onSelectTowerToBuild: (type) => this.selectTowerToBuild(type),
      onSelectSpell: (spellId) => this.selectSpell(spellId),
      onConfirmPlacement: () => this.confirmPlacement(),
      onCancelInteraction: () => this.cancelInteraction(),
      onCloseInspector: () => this.closeInspector(),
      onUpgradeTower: (towerId, branch) => this.upgradeTower(towerId, branch),
      onSellTower: (towerId) => this.sellTower(towerId),
      onCycleTargetPriority: (towerId) => this.cycleTargetPriority(towerId),
      onToggleRallyMode: (towerId) => this.toggleRallyMode(towerId),
      onChooseDecree: (decreeId) => this.chooseDecree(decreeId),
      onContinueEndless: () => this.continueEndless(),
      onRestartSeed: () => this.restartCurrentSeed(),
      onReturnToTitle: () => this.returnToTitle(),
      onSendDebugSnapshot: () => this.sendDebugSnapshot(),
    });

    this.renderer = new GameRenderer(this.hud.canvas);

    this.bindAudioUnlock();
    this.bindCanvasEvents();
    this.bindKeyboardEvents();
    this.bindLifecycleAndResize();
    this.exposeDebugHandle();

    // Show Title Screen on boot
    this.hud.showTitleScreen(loadActiveRun(), loadHighScores(), this.difficulty);
    this.resizeCanvas();
    this.syncHud();

    requestAnimationFrame(() => this.loop());
  }

  // ---------------------------------------------------------------------------
  // Run Lifecycle
  // ---------------------------------------------------------------------------

  private startNewRun(biome: BiomeId, seed: string, difficulty?: DifficultyId): void {
    this.sound.unlock();
    this.sound.playUiClick();

    const chosenDifficulty = difficulty ?? this.difficulty;
    this.difficulty = chosenDifficulty;
    saveSettings({ difficulty: chosenDifficulty });

    this.engine = new GameEngine(seed, biome, chosenDifficulty);
    this.renderer.setMap(this.engine.map, this.engine.biomeConfig);

    this.screen = 'game';
    this.paused = false;
    this.recordedVictory = false;
    this.recordedDefeat = false;
    this.lastPhase = this.engine.phase;
    this.clearInteractionState();

    this.hud.closeCodex();
    this.hud.hideTitleScreen();
    this.resizeCanvas();
    this.persistRun();
    this.syncHud();

    telemetry.log('run_start', `New run: ${biome} (${chosenDifficulty}) seed ${seed}`, 'info', {
      biome,
      difficulty: chosenDifficulty,
      seed,
    });
  }

  private resumeSavedRun(): void {
    const saved = loadActiveRun();
    if (!saved || saved.phase === 'defeat') {
      this.sound.playUiError();
      this.hud.showTitleScreen(null, loadHighScores(), this.difficulty);
      return;
    }

    this.sound.unlock();
    this.sound.playUiClick();

    this.engine = GameEngine.deserialize(saved);
    this.renderer.setMap(this.engine.map, this.engine.biomeConfig);

    this.screen = 'game';
    this.paused = false;
    this.recordedVictory = this.engine.campaignWon;
    this.recordedDefeat = false;
    this.lastPhase = this.engine.phase;
    this.clearInteractionState();

    this.hud.closeCodex();
    this.hud.hideTitleScreen();
    this.resizeCanvas();
    this.syncHud();

    telemetry.log(
      'run_resume',
      `Resumed run: ${this.engine.biome} W${this.engine.wave} (${this.engine.phase})`,
      'info',
      {
        biome: this.engine.biome,
        difficulty: this.engine.difficulty,
        seed: this.engine.seed,
        wave: this.engine.wave,
        phase: this.engine.phase,
        towers: this.engine.towers.length,
        enemies: this.engine.enemies.length,
      },
    );
  }

  private restartCurrentSeed(): void {
    if (!this.engine) return;
    this.startNewRun(this.engine.biome, this.engine.seed, this.engine.difficulty);
  }

  private returnToTitle(): void {
    this.sound.playUiClick();
    if (this.engine && this.engine.phase !== 'defeat') {
      this.persistRun();
    }
    this.screen = 'title';
    this.paused = false;
    this.clearInteractionState();
    this.hud.closeCodex();
    this.hud.showTitleScreen(loadActiveRun(), loadHighScores(), this.difficulty);
    this.syncHud();
  }

  private persistRun(): void {
    if (!this.engine) return;
    if (this.engine.phase === 'defeat') {
      clearActiveRun();
      return;
    }
    saveActiveRun(this.engine.serialize());
  }

  // ---------------------------------------------------------------------------
  // HUD & Tactical Actions
  // ---------------------------------------------------------------------------

  private cycleSpeed(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 3 : 1;
    saveSettings({ speed: this.speed });
    this.syncHud();
  }

  private toggleSound(): void {
    this.sound.unlock();
    this.soundMuted = !this.soundMuted;
    this.sound.setMuted(this.soundMuted);
    saveSettings({ soundMuted: this.soundMuted });
    if (!this.soundMuted) {
      this.sound.playUiClick();
    }
    this.syncHud();
  }

  private openPauseMenu(): void {
    this.sound.unlock();
    this.sound.playUiClick();
    if (this.hud.isCodexOpen()) {
      this.closePauseMenu();
      return;
    }
    if (this.screen === 'game' && this.engine) {
      this.paused = true;
      this.persistRun();
      this.hud.openCodex('run', true, this.engine);
    } else {
      this.hud.openCodex('towers', false, null);
    }
    this.syncHud();
  }

  private closePauseMenu(): void {
    this.sound.playUiClick();
    this.hud.closeCodex();
    if (this.screen === 'game') {
      this.paused = false;
    }
    this.syncHud();
  }

  private async sendDebugSnapshot(): Promise<{ ok: boolean; sessionId: string }> {
    const diag = this.renderer.getDiagnostics(this.engine);
    telemetry.log(
      'debug_snapshot',
      `User debug snapshot (W${this.engine?.wave ?? 0}, ${this.engine?.phase ?? 'title'})`,
      'warn',
      {
        ...diag,
        screen: this.screen,
        paused: this.paused,
        speed: this.speed,
        crumbs: telemetry.getRecentBreadcrumbs(16).join(' | '),
      },
      false,
    );
    const ok = await telemetry.flushNow();
    return { ok, sessionId: telemetry.sessionId };
  }

  private sendWave(): void {
    if (!this.engine || this.screen !== 'game') return;
    if (!this.hud.isCodexOpen()) {
      this.paused = false;
    }
    this.sound.unlock();
    if (this.engine.startNextWave()) {
      this.flushVisualEvents();
      this.persistRun();
      this.syncHud();
      telemetry.log('wave_start', `Wave ${this.engine.wave} started`, 'info', {
        wave: this.engine.wave,
        biome: this.engine.biome,
        difficulty: this.engine.difficulty,
        towers: this.engine.towers.length,
        gold: Math.floor(this.engine.gold),
        lives: this.engine.lives,
      });
    } else {
      this.sound.playUiError();
    }
  }

  private selectTowerToBuild(type: TowerType): void {
    if (!this.engine || this.screen !== 'game') return;
    this.sound.unlock();

    // Flow 2 (Tile-first): player already selected an empty grass tile
    if (this.previewTile && this.engine.canBuild(this.previewTile.col, this.previewTile.row)) {
      if (this.placementMode === type) {
        // Second tap on same tower button while previewing on a tile -> confirm build!
        this.confirmPlacement();
        return;
      }
      this.placementMode = type;
      this.selectedTowerId = null;
      this.activeSpell = null;
      this.spellPreviewPos = null;
      this.rallySelectTowerId = null;
      this.sound.playUiClick();
      this.syncHud();
      return;
    }

    // Flow 1 (Tower-first): toggle placement mode
    if (this.placementMode === type) {
      this.placementMode = null;
      this.previewTile = null;
      this.sound.playUiClick();
    } else {
      this.placementMode = type;
      this.previewTile = null;
      this.selectedTowerId = null;
      this.activeSpell = null;
      this.spellPreviewPos = null;
      this.rallySelectTowerId = null;
      this.sound.playUiClick();
    }
    this.syncHud();
  }

  private confirmPlacement(): void {
    if (!this.engine || !this.placementMode || !this.previewTile) return;
    this.sound.unlock();
    const { col, row } = this.previewTile;
    const built = this.engine.buildTower(this.placementMode, col, row);
    if (built) {
      this.flushVisualEvents();
      this.placementMode = null;
      this.previewTile = null;
      this.persistRun();
    } else {
      this.sound.playUiError();
    }
    this.syncHud();
  }

  private selectSpell(spellId: SpellId): void {
    if (!this.engine || this.screen !== 'game') return;
    this.sound.unlock();

    if (this.activeSpell === spellId) {
      this.activeSpell = null;
      this.spellPreviewPos = null;
      this.sound.playUiClick();
      this.syncHud();
      return;
    }

    const runtime = this.engine.spells[spellId];
    const cost = this.engine.getEffectiveSpellCost(spellId);
    if (runtime.cooldownRemaining > 0.05 || this.engine.mana < cost) {
      this.sound.playUiError();
      return;
    }

    this.activeSpell = spellId;
    this.spellPreviewPos = null;
    this.placementMode = null;
    this.previewTile = null;
    this.selectedTowerId = null;
    this.rallySelectTowerId = null;
    this.sound.playUiClick();
    this.syncHud();
  }

  private upgradeTower(towerId: string, branch?: TowerBranch): void {
    if (!this.engine) return;
    this.sound.unlock();
    if (this.engine.upgradeTower(towerId, branch)) {
      this.flushVisualEvents();
      this.persistRun();
    } else {
      this.sound.playUiError();
    }
    this.syncHud();
  }

  private sellTower(towerId: string): void {
    if (!this.engine) return;
    this.sound.unlock();
    const refund = this.engine.sellTower(towerId);
    if (refund > 0) {
      this.flushVisualEvents();
      if (this.selectedTowerId === towerId) {
        this.selectedTowerId = null;
      }
      if (this.rallySelectTowerId === towerId) {
        this.rallySelectTowerId = null;
      }
      this.persistRun();
    } else {
      this.sound.playUiError();
    }
    this.syncHud();
  }

  private cycleTargetPriority(towerId: string): void {
    if (!this.engine) return;
    const tower = this.engine.getTowerById(towerId);
    if (!tower) return;
    const idx = TARGET_PRIORITY_ORDER.indexOf(tower.targetPriority);
    const next = TARGET_PRIORITY_ORDER[(idx + 1) % TARGET_PRIORITY_ORDER.length];
    this.engine.setTargetPriority(towerId, next);
    this.sound.playUiClick();
    this.persistRun();
    this.syncHud();
  }

  private toggleRallyMode(towerId: string): void {
    if (!this.engine) return;
    const tower = this.engine.getTowerById(towerId);
    if (!tower || tower.type !== 'barracks') return;
    this.rallySelectTowerId = this.rallySelectTowerId === towerId ? null : towerId;
    this.sound.playUiClick();
    this.syncHud();
  }

  private chooseDecree(decreeId: string): void {
    if (!this.engine) return;
    this.sound.unlock();
    if (this.engine.chooseDecree(decreeId)) {
      this.flushVisualEvents();
      this.persistRun();
    } else {
      this.sound.playUiError();
    }
    this.syncHud();
  }

  private continueEndless(): void {
    if (!this.engine) return;
    this.sound.unlock();
    if (this.engine.continueEndless()) {
      this.sound.playUiClick();
      this.persistRun();
    }
    this.syncHud();
  }

  private closeInspector(): void {
    this.selectedTowerId = null;
    this.rallySelectTowerId = null;
    this.sound.playUiClick();
    this.syncHud();
  }

  private cancelInteraction(): void {
    this.clearInteractionState();
    this.sound.playUiClick();
    this.syncHud();
  }

  private clearInteractionState(): void {
    this.placementMode = null;
    this.previewTile = null;
    this.selectedTowerId = null;
    this.rallySelectTowerId = null;
    this.activeSpell = null;
    this.spellPreviewPos = null;
  }

  // ---------------------------------------------------------------------------
  // Canvas Pointer Interaction (Unified iOS Touch + Desktop Mouse)
  // ---------------------------------------------------------------------------

  private bindCanvasEvents(): void {
    // Delegate on stageEl so pointer controls survive a WebGL context-loss canvas swap seamlessly
    const stage = this.hud.stageEl;

    stage.addEventListener('pointerdown', (e) => {
      if (e.target !== this.renderer.getCanvas()) return;
      if (this.screen !== 'game' || !this.engine || this.paused) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.sound.unlock();
      this.activePointerId = e.pointerId;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };

      if (this.activeSpell) {
        const world = this.renderer.screenToWorld(e.clientX, e.clientY);
        if (world) {
          this.spellPreviewPos = world;
        }
      }
    });

    stage.addEventListener('pointermove', (e) => {
      if (this.screen !== 'game' || !this.engine) return;
      if (e.pointerType === 'mouse' && e.target === this.renderer.getCanvas()) {
        this.hoverTile = this.renderer.screenToTile(e.clientX, e.clientY);
      }
      if (this.activeSpell) {
        this.spellPreviewPos = this.renderer.screenToWorld(e.clientX, e.clientY);
      }
    });

    stage.addEventListener('pointerleave', () => {
      this.hoverTile = null;
      if (this.activePointerId === null) {
        this.spellPreviewPos = null;
      }
    });

    stage.addEventListener('pointerup', (e) => {
      if (this.activePointerId !== e.pointerId) return;
      const down = this.pointerDownPos;
      this.activePointerId = null;
      this.pointerDownPos = null;

      if (this.screen !== 'game' || !this.engine || this.paused) return;
      if (
        this.engine.phase === 'decree_draft' ||
        this.engine.phase === 'victory' ||
        this.engine.phase === 'defeat'
      ) {
        return;
      }

      // Guard against accidental drag for tile taps (allow drag-to-aim for spells)
      if (!this.activeSpell && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 28) {
        return;
      }

      this.handleCanvasTap(e.clientX, e.clientY);
    });

    stage.addEventListener('pointercancel', () => {
      this.activePointerId = null;
      this.pointerDownPos = null;
    });
  }

  private handleCanvasTap(clientX: number, clientY: number): void {
    if (!this.engine) return;

    // 1. Active Spell Aiming Mode -> Cast immediately on tap!
    if (this.activeSpell) {
      const world = this.renderer.screenToWorld(clientX, clientY);
      if (!world) {
        this.activeSpell = null;
        this.spellPreviewPos = null;
        this.sound.playUiClick();
        this.syncHud();
        return;
      }
      if (this.engine.castSpell(this.activeSpell, world.x, world.y)) {
        this.flushVisualEvents();
        this.activeSpell = null;
        this.spellPreviewPos = null;
        this.persistRun();
      } else {
        this.sound.playUiError();
      }
      this.syncHud();
      return;
    }

    const tile = this.renderer.screenToTile(clientX, clientY);
    if (!tile) {
      this.clearInteractionState();
      this.syncHud();
      return;
    }

    // 2. Barracks Rally Selection Mode
    if (this.rallySelectTowerId) {
      const moved = this.engine.setRallyPoint(this.rallySelectTowerId, tile.col, tile.row);
      if (moved) {
        this.rallySelectTowerId = null;
        this.sound.playUiClick();
        this.persistRun();
      } else {
        // Check if tapped another tower or outside valid road tiles
        const clickedTower = this.engine.getTowerAt(tile.col, tile.row);
        if (clickedTower && clickedTower.id !== this.rallySelectTowerId) {
          this.rallySelectTowerId = null;
          this.selectedTowerId = clickedTower.id;
          this.sound.playUiClick();
        } else {
          this.sound.playUiError();
        }
      }
      this.syncHud();
      return;
    }

    // 3. Tapped an existing tower -> open Tower Inspector
    const existingTower = this.engine.getTowerAt(tile.col, tile.row);
    if (existingTower) {
      this.placementMode = null;
      this.previewTile = null;
      this.selectedTowerId = existingTower.id;
      this.sound.playUiClick();
      this.syncHud();
      return;
    }

    // 4. Tapped a buildable grass tile
    if (this.engine.canBuild(tile.col, tile.row)) {
      if (this.placementMode) {
        // Flow 1 (Tower-first): second tap on same preview tile confirms build!
        if (
          this.previewTile &&
          this.previewTile.col === tile.col &&
          this.previewTile.row === tile.row
        ) {
          this.confirmPlacement();
          return;
        }
        this.previewTile = { col: tile.col, row: tile.row };
        this.selectedTowerId = null;
        this.sound.playUiClick();
        this.syncHud();
        return;
      }

      // Flow 2 (Tile-first): highlight grass tile so user can pick a tower from the dock
      if (
        this.previewTile &&
        this.previewTile.col === tile.col &&
        this.previewTile.row === tile.row
      ) {
        this.previewTile = null;
      } else {
        this.previewTile = { col: tile.col, row: tile.row };
      }
      this.selectedTowerId = null;
      this.sound.playUiClick();
      this.syncHud();
      return;
    }

    // 5. Tapped road / blocked tile -> dismiss active inspector or preview
    if (this.selectedTowerId || this.placementMode || this.previewTile) {
      this.clearInteractionState();
      this.syncHud();
    }
  }

  // ---------------------------------------------------------------------------
  // Desktop Keyboard Shortcuts
  // ---------------------------------------------------------------------------

  private bindKeyboardEvents(): void {
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (this.screen !== 'game' || !this.engine) return;
      this.sound.unlock();

      if (e.key === 'Escape') {
        e.preventDefault();
        if (this.hud.isCodexOpen()) {
          this.closePauseMenu();
        } else if (
          this.placementMode ||
          this.previewTile ||
          this.selectedTowerId ||
          this.activeSpell ||
          this.rallySelectTowerId
        ) {
          this.cancelInteraction();
        } else {
          this.openPauseMenu();
        }
        return;
      }

      if (this.hud.isCodexOpen() || this.engine.phase === 'decree_draft') {
        return;
      }

      const keyLower = e.key.toLowerCase();

      // 1-6 Tower hotkeys
      if (e.key >= '1' && e.key <= '6') {
        const idx = Number(e.key) - 1;
        const type = TOWER_HOTKEYS[idx];
        if (type) {
          e.preventDefault();
          this.selectTowerToBuild(type);
        }
        return;
      }

      // Q / W / E Spell hotkeys
      if (keyLower === 'q') {
        e.preventDefault();
        this.selectSpell('meteor');
        return;
      }
      if (keyLower === 'w') {
        e.preventDefault();
        this.selectSpell('frostnova');
        return;
      }
      if (keyLower === 'e') {
        e.preventDefault();
        this.selectSpell('vanguard');
        return;
      }

      // F Speed toggle
      if (keyLower === 'f') {
        e.preventDefault();
        this.cycleSpeed();
        return;
      }

      // Space: Start Wave in prep, or Pause in wave
      if (e.code === 'Space') {
        e.preventDefault();
        if (this.engine.phase === 'prep' && !this.paused) {
          this.sendWave();
        } else {
          this.openPauseMenu();
        }
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Audio Unlock, Resize, Orientation & iOS Safari Auto-Save
  // ---------------------------------------------------------------------------

  private bindAudioUnlock(): void {
    const unlockOnce = () => {
      this.sound.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });
  }

  private bindLifecycleAndResize(): void {
    const scheduleResize = () => {
      requestAnimationFrame(() => this.resizeCanvas());
    };

    const scheduleSettledResize = () => {
      scheduleResize();
      window.setTimeout(() => this.resizeCanvas(), 80);
      window.setTimeout(() => this.resizeCanvas(), 300);
    };

    window.addEventListener('resize', scheduleResize);
    window.visualViewport?.addEventListener('resize', scheduleResize);

    window.addEventListener('pageshow', () => {
      scheduleSettledResize();
    });

    window.addEventListener('orientationchange', () => {
      // Brief pause grace window so monsters don't leak during screen rotation
      this.orientationPauseUntil = performance.now() + 360;
      scheduleSettledResize();
    });

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => this.resizeCanvas());
      ro.observe(this.hud.stageEl);
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.persistRun();
      } else if (document.visibilityState === 'visible') {
        scheduleSettledResize();
      }
    });

    window.addEventListener('pagehide', () => {
      this.persistRun();
    });

    // Ensure iOS standalone PWA cold start picks up final settled full-screen dimensions
    scheduleSettledResize();
  }

  private resizeCanvas(): void {
    const rect = this.hud.stageEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (Math.abs(w - this.stageWidth) < 1 && Math.abs(h - this.stageHeight) < 1) return;
    this.stageWidth = w;
    this.stageHeight = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.renderer.resize(w, h, dpr);
    this.syncHud();
  }

  // ---------------------------------------------------------------------------
  // Main Loop
  // ---------------------------------------------------------------------------

  private loop(): void {
    // Always schedule next frame first so a transient rendering/audio error can never freeze the game loop
    requestAnimationFrame(() => this.loop());

    const now = performance.now();
    const rawDt = Math.max(0, Math.min(0.1, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (this.screen === 'game' && this.engine) {
      const simPaused =
        this.paused ||
        now < this.orientationPauseUntil ||
        this.engine.phase === 'decree_draft' ||
        this.engine.phase === 'victory' ||
        this.engine.phase === 'defeat';

      try {
        if (!simPaused) {
          this.engine.update(rawDt * this.speed);
          this.flushVisualEvents();
          this.checkPhaseTransitions();
        }
      } catch (err) {
        telemetry.logDedup(
          'loop_error',
          `Simulation error: ${err instanceof Error ? err.message : String(err)}`,
          'error',
          5000,
          {
            stage: 'sim',
            stack: err instanceof Error ? (err.stack ?? '').slice(0, 400) : '',
            wave: this.engine.wave,
            phase: this.engine.phase,
          },
          true,
        );
      }

      try {
        this.renderer.updateEffects(rawDt);
        this.renderer.render(this.engine, this.getOverlayState());
        this.renderer.checkRenderHealth(this.engine);
      } catch (err) {
        telemetry.logDedup(
          'loop_error',
          `Render error: ${err instanceof Error ? err.message : String(err)}`,
          'error',
          5000,
          {
            stage: 'render',
            stack: err instanceof Error ? (err.stack ?? '').slice(0, 400) : '',
            ...this.renderer.getDiagnostics(this.engine),
          },
          true,
        );
      }

      try {
        this.syncHud();
      } catch (err) {
        telemetry.logDedup(
          'loop_error',
          `HUD sync error: ${err instanceof Error ? err.message : String(err)}`,
          'error',
          5000,
          {
            stage: 'hud',
            stack: err instanceof Error ? (err.stack ?? '').slice(0, 400) : '',
          },
          true,
        );
      }
    }
  }

  private flushVisualEvents(): void {
    if (!this.engine) return;
    const events = this.engine.drainVisualEvents();
    if (events.length === 0) return;
    this.renderer.ingestEvents(events);
    this.sound.playEvents(events);
  }

  private checkPhaseTransitions(): void {
    if (!this.engine) return;
    const current = this.engine.phase;
    if (current === this.lastPhase) return;
    const prev = this.lastPhase;
    this.lastPhase = current;

    // Auto-save on wave completion, decree draft, victory
    if (prev === 'wave' && (current === 'prep' || current === 'decree_draft')) {
      this.persistRun();
      telemetry.log('wave_clear', `Wave ${this.engine.wave} cleared`, 'info', {
        wave: this.engine.wave,
        lives: this.engine.lives,
        towers: this.engine.towers.length,
        kills: this.engine.stats.totalKills,
      });
    }

    if (current === 'decree_draft') {
      this.clearInteractionState();
    }

    if (current === 'victory' && !this.recordedVictory) {
      this.recordedVictory = true;
      this.clearInteractionState();
      recordRunScore(
        this.engine.biome,
        this.engine.wave,
        this.engine.score,
        this.engine.seed,
        true,
        this.engine.difficulty,
      );
      this.persistRun();
    }

    if (current === 'defeat' && !this.recordedDefeat) {
      this.recordedDefeat = true;
      this.clearInteractionState();
      recordRunScore(
        this.engine.biome,
        this.engine.wave,
        this.engine.score,
        this.engine.seed,
        false,
        this.engine.difficulty,
      );
      clearActiveRun();
    }
  }

  private getOverlayState(): RenderOverlayState {
    return {
      placementMode: this.placementMode,
      previewTile: this.previewTile,
      selectedTowerId: this.selectedTowerId,
      rallySelectTowerId: this.rallySelectTowerId,
      activeSpell: this.activeSpell,
      spellPreviewPos: this.spellPreviewPos,
      hoverTile: this.hoverTile,
    };
  }

  private syncHud(): void {
    const interaction: HudInteractionState = {
      placementMode: this.placementMode,
      previewTile: this.previewTile,
      selectedTowerId: this.selectedTowerId,
      rallySelectTowerId: this.rallySelectTowerId,
      activeSpell: this.activeSpell,
      speed: this.speed,
      soundMuted: this.soundMuted,
      paused: this.paused,
      screen: this.screen,
    };

    let anchor: PlacementAnchor | null = null;
    if (this.engine && this.placementMode && this.previewTile && this.stageWidth > 0) {
      const screenPos = this.renderer.tileToScreen(this.previewTile.col, this.previewTile.row);
      anchor = {
        x: screenPos.x,
        y: screenPos.y,
        tileSize: screenPos.tileSize,
        stageWidth: this.stageWidth,
        stageHeight: this.stageHeight,
      };
    }

    this.hud.sync(this.engine, interaction, anchor);
  }

  private exposeDebugHandle(): void {
    window.__SPELLKEEP__ = {
      getEngine: () => this.engine,
      getBoardRect: () => this.renderer.getBoardRect(),
      getDiagnostics: () => this.renderer.getDiagnostics(this.engine),
      getState: () => ({
        screen: this.screen,
        paused: this.paused,
        speed: this.speed,
        soundMuted: this.soundMuted,
        phase: this.engine?.phase ?? null,
        wave: this.engine?.wave ?? 0,
        gold: this.engine?.gold ?? 0,
        lives: this.engine?.lives ?? 0,
        mana: this.engine?.mana ?? 0,
        score: this.engine?.score ?? 0,
        seed: this.engine?.seed ?? null,
        biome: this.engine?.biome ?? null,
        difficulty: this.engine?.difficulty ?? null,
        towerCount: this.engine?.towers.length ?? 0,
        enemyCount: this.engine?.enemies.length ?? 0,
        decreeCount: this.engine?.decrees.length ?? 0,
        combosTriggered: this.engine?.stats.combosTriggered ?? 0,
        interaction: this.getOverlayState(),
      }),
    };
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new SpellkeepApp(appRoot);
}
