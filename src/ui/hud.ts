import { BIOME_LIST, BIOMES } from '../game/data/biomes.ts';
import { DIFFICULTIES, DIFFICULTY_LIST } from '../game/data/difficulties.ts';
import { ENEMIES, ENEMY_LIST } from '../game/data/enemies.ts';
import { SPELL_LIST, SPELLS } from '../game/data/spells.ts';
import { SYMBIOSIS_LIST } from '../game/data/symbiosis.ts';
import { getTowerTierStats, TOWER_LIST, TOWERS } from '../game/data/towers.ts';
import type { GameEngine } from '../game/engine.ts';
import { generateReadableSeed } from '../game/rng.ts';
import type { HighScoresMap } from '../game/storage.ts';
import { telemetry } from '../game/telemetry.ts';
import {
  CAMPAIGN_WAVES,
  type BiomeId,
  type DifficultyId,
  type GridCoord,
  type SerializedRunState,
  type SpecialNodeType,
  type SpellId,
  type TargetPriority,
  type TowerBranch,
  type TowerInstance,
  type TowerType,
} from '../game/types.ts';
import { getIcon, getSpellIcon, getTowerIcon } from './icons.ts';
import { renderEnemySprite, renderTowerSprite } from './sprites.ts';

export interface HudCallbacks {
  onStartNewRun: (biome: BiomeId, seed: string, difficulty: DifficultyId) => void;
  onSelectDifficulty: (difficulty: DifficultyId) => void;
  onResumeSavedRun: () => void;
  onToggleSpeed: () => void;
  onToggleSound: () => void;
  onOpenPauseMenu: () => void;
  onClosePauseMenu: () => void;
  onSendWave: () => void;
  onSelectTowerToBuild: (type: TowerType) => void;
  onSelectSpell: (spellId: SpellId) => void;
  onConfirmPlacement: () => void;
  onCancelInteraction: () => void;
  onCloseInspector: () => void;
  onUpgradeTower: (towerId: string, branch?: TowerBranch) => void;
  onSellTower: (towerId: string) => void;
  onCycleTargetPriority: (towerId: string) => void;
  onToggleRallyMode: (towerId: string) => void;
  onChooseDecree: (decreeId: string) => void;
  onContinueEndless: () => void;
  onRestartSeed: () => void;
  onReturnToTitle: () => void;
  onSendDebugSnapshot: () => Promise<{ ok: boolean; sessionId: string }>;
}

export interface HudInteractionState {
  placementMode: TowerType | null;
  previewTile: GridCoord | null;
  selectedTowerId: string | null;
  rallySelectTowerId: string | null;
  activeSpell: SpellId | null;
  speed: 1 | 2 | 3;
  soundMuted: boolean;
  paused: boolean;
  screen: 'title' | 'game';
}

export interface PlacementAnchor {
  x: number;
  y: number;
  tileSize: number;
  stageWidth: number;
  stageHeight: number;
}

type CodexTab = 'run' | 'towers' | 'symbiosis' | 'bestiary';

const TOWER_SHORT_NAME: Record<TowerType, string> = {
  watchtower: 'Watch',
  arcane: 'Arcane',
  bombard: 'Bombard',
  frost: 'Frost',
  barracks: 'Barracks',
  sunforge: 'Sun Forge',
};

const SPELL_SHORT_NAME: Record<SpellId, string> = {
  meteor: 'Meteor',
  frostnova: 'Freeze',
  vanguard: 'Knights',
};

const PRIORITY_LABELS: Record<TargetPriority, string> = {
  first: 'First',
  strong: 'Strong',
  close: 'Close',
  weak: 'Weak',
};

const NODE_META: Record<SpecialNodeType, { label: string; bonus: string }> = {
  leyline: { label: 'Arcane Leyline', bonus: '+25% Range · +20% Spd' },
  watchrock: { label: 'Watchrock', bonus: '+25% Dmg · +15% Crit' },
  wellspring: { label: 'Golden Wellspring', bonus: '+15g/Wave · +10% Spd' },
};

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatNum(n: number): string {
  return Math.round(n).toLocaleString();
}

export class HudController {
  readonly canvas: HTMLCanvasElement;
  readonly stageEl: HTMLElement;

  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  // Cached shell elements
  private readonly titleOverlay: HTMLElement;
  private readonly livesPill: HTMLElement;
  private readonly livesValue: HTMLElement;
  private readonly goldValue: HTMLElement;
  private readonly manaValue: HTMLElement;
  private readonly manaFill: HTMLElement;
  private readonly waveValue: HTMLElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly menuBtn: HTMLButtonElement;

  private readonly bossOverlay: HTMLElement;
  private readonly waveBanner: HTMLElement;
  private readonly hintPill: HTMLElement;
  private readonly confirmPopover: HTMLElement;

  private readonly dockDefault: HTMLElement;
  private readonly dockInspector: HTMLElement;

  private readonly decreeBackdrop: HTMLElement;
  private readonly codexBackdrop: HTMLElement;
  private readonly endBackdrop: HTMLElement;

  // Cached dock controls (built once, updated cheaply)
  private readonly spellBtns: Record<
    SpellId,
    {
      btn: HTMLButtonElement;
      cdOverlay: HTMLElement;
      costBadge: HTMLElement;
    }
  >;
  private readonly towerBtns: Record<
    TowerType,
    {
      btn: HTMLButtonElement;
      costEl: HTMLElement;
    }
  >;

  // Title state
  private selectedBiome: BiomeId = 'emerald';
  private selectedDifficulty: DifficultyId = 'knight';
  private seedInputValue: string = generateReadableSeed('emerald');
  private savedRunSnapshot: SerializedRunState | null = null;
  private highScoresSnapshot: HighScoresMap | null = null;

  // Modal & inspector UI state
  private codexOpen = false;
  private codexTab: CodexTab = 'run';
  private codexHasRun = false;
  private sellConfirmTowerId: string | null = null;
  private sellConfirmResetTimer: number | null = null;

  // Diff signatures to avoid redundant DOM rebuilds at 60fps
  private lastBossSig = '';
  private lastWaveBannerWave = -1;
  private lastWaveBannerPhase = '';
  private lastWaveBtnSig = '';
  private lastHintSig = '';
  private lastConfirmSig = '';
  private lastInspectorSig = '';
  private lastInspectorStatsSig = '';
  private lastDecreeSig = '';
  private lastEndSig = '';
  private lastSoundMuted: boolean | null = null;
  private lastSpeed: number | null = null;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;

    this.root.innerHTML = `
      <div class="game-shell">
        <header class="top-bar" aria-label="Game Status">
          <div class="hud-stats">
            <div class="stat-pill lives" id="hud-lives-pill" title="Keep Lives">
              ${getIcon('heart')}
              <span class="tabular" id="hud-lives">20</span>
            </div>
            <div class="stat-pill gold" title="Royal Treasury">
              ${getIcon('coin')}
              <span class="tabular" id="hud-gold">220</span>
            </div>
            <div class="stat-pill mana" title="Arcane Mana">
              ${getIcon('mana')}
              <span class="tabular" id="hud-mana">50</span>
              <div class="mana-mini-track">
                <div class="mana-mini-fill" id="hud-mana-fill" style="width: 50%"></div>
              </div>
            </div>
            <div class="stat-pill wave" title="Current Wave">
              ${getIcon('wave')}
              <span class="tabular" id="hud-wave">W 0/30</span>
            </div>
          </div>
          <div class="hud-actions">
            <button type="button" class="hud-icon-btn tabular" id="btn-speed" aria-label="Toggle Game Speed" title="Game Speed (F)">1×</button>
            <button type="button" class="hud-icon-btn" id="btn-sound" aria-label="Toggle Sound" title="Toggle Sound">${getIcon('sound_on')}</button>
            <button type="button" class="hud-icon-btn" id="btn-menu" aria-label="Pause and Codex" title="Pause / Codex (Esc)">${getIcon('menu')}</button>
          </div>
        </header>

        <main class="stage-area" id="stage-area">
          <canvas id="game-canvas" aria-label="Spellkeep Battlefield"></canvas>
          <div class="boss-bar-overlay hidden" id="boss-overlay"></div>
          <div class="wave-banner hidden" id="wave-banner"></div>
          <div class="hint-pill hidden" id="hint-pill"></div>
          <div class="confirm-popover hidden" id="confirm-popover"></div>
        </main>

        <section class="control-dock" aria-label="Tactical Controls">
          <div class="dock-default" id="dock-default">
            <div class="spell-strip" id="spell-strip"></div>
            <div class="tower-grid" id="tower-grid"></div>
          </div>
          <div class="dock-inspector hidden" id="dock-inspector"></div>
        </section>
      </div>

      <div class="title-overlay" id="title-overlay"></div>
      <div class="modal-backdrop hidden" id="decree-backdrop"></div>
      <div class="modal-backdrop hidden" id="codex-backdrop"></div>
      <div class="modal-backdrop hidden" id="end-backdrop"></div>
    `;

    this.canvas = this.root.querySelector<HTMLCanvasElement>('#game-canvas')!;
    this.stageEl = this.root.querySelector<HTMLElement>('#stage-area')!;
    this.titleOverlay = this.root.querySelector<HTMLElement>('#title-overlay')!;

    this.livesPill = this.root.querySelector<HTMLElement>('#hud-lives-pill')!;
    this.livesValue = this.root.querySelector<HTMLElement>('#hud-lives')!;
    this.goldValue = this.root.querySelector<HTMLElement>('#hud-gold')!;
    this.manaValue = this.root.querySelector<HTMLElement>('#hud-mana')!;
    this.manaFill = this.root.querySelector<HTMLElement>('#hud-mana-fill')!;
    this.waveValue = this.root.querySelector<HTMLElement>('#hud-wave')!;

    this.speedBtn = this.root.querySelector<HTMLButtonElement>('#btn-speed')!;
    this.soundBtn = this.root.querySelector<HTMLButtonElement>('#btn-sound')!;
    this.menuBtn = this.root.querySelector<HTMLButtonElement>('#btn-menu')!;

    this.bossOverlay = this.root.querySelector<HTMLElement>('#boss-overlay')!;
    this.waveBanner = this.root.querySelector<HTMLElement>('#wave-banner')!;
    this.hintPill = this.root.querySelector<HTMLElement>('#hint-pill')!;
    this.confirmPopover = this.root.querySelector<HTMLElement>('#confirm-popover')!;

    this.dockDefault = this.root.querySelector<HTMLElement>('#dock-default')!;
    this.dockInspector = this.root.querySelector<HTMLElement>('#dock-inspector')!;

    this.decreeBackdrop = this.root.querySelector<HTMLElement>('#decree-backdrop')!;
    this.codexBackdrop = this.root.querySelector<HTMLElement>('#codex-backdrop')!;
    this.endBackdrop = this.root.querySelector<HTMLElement>('#end-backdrop')!;

    // Build persistent Spell Strip buttons
    const spellStrip = this.root.querySelector<HTMLElement>('#spell-strip')!;
    const spellBtnMap = {} as HudController['spellBtns'];
    for (const sp of SPELL_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'spell-btn';
      btn.dataset.spellId = sp.id;
      btn.title = `${sp.name}: ${sp.shortDesc}`;
      btn.innerHTML = `
        <div class="spell-cd-overlay" style="transform: scaleX(0)"></div>
        <div class="spell-btn-left">
          <span class="spell-icon" style="color: ${sp.color}">${getSpellIcon(sp.id)}</span>
          <span class="spell-name">${SPELL_SHORT_NAME[sp.id]}</span>
        </div>
        <span class="spell-cost-badge tabular">${sp.manaCost}</span>
      `;
      btn.addEventListener('click', () => this.callbacks.onSelectSpell(sp.id));
      spellStrip.appendChild(btn);
      spellBtnMap[sp.id] = {
        btn,
        cdOverlay: btn.querySelector<HTMLElement>('.spell-cd-overlay')!,
        costBadge: btn.querySelector<HTMLElement>('.spell-cost-badge')!,
      };
    }
    this.spellBtns = spellBtnMap;

    // Build persistent 6-Tower Build Grid buttons
    const towerGrid = this.root.querySelector<HTMLElement>('#tower-grid')!;
    const towerBtnMap = {} as HudController['towerBtns'];
    for (const tw of TOWER_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tower-btn';
      btn.dataset.towerType = tw.type;
      btn.style.setProperty('--tower-color', tw.color);
      btn.style.setProperty('--tower-accent', tw.accentColor);
      btn.title = `${tw.name} (${tw.role}): ${tw.description}`;
      btn.innerHTML = `
        <span class="tower-btn-icon">${getTowerIcon(tw.type)}</span>
        <span class="tower-btn-meta">
          <span class="tower-btn-name">${TOWER_SHORT_NAME[tw.type]}</span>
          <span class="tower-btn-cost tabular">${tw.lv1.cost}g</span>
        </span>
      `;
      btn.addEventListener('click', () => this.callbacks.onSelectTowerToBuild(tw.type));
      towerGrid.appendChild(btn);
      towerBtnMap[tw.type] = {
        btn,
        costEl: btn.querySelector<HTMLElement>('.tower-btn-cost')!,
      };
    }
    this.towerBtns = towerBtnMap;

    // Top bar actions
    this.speedBtn.addEventListener('click', () => this.callbacks.onToggleSpeed());
    this.soundBtn.addEventListener('click', () => this.callbacks.onToggleSound());
    this.menuBtn.addEventListener('click', () => this.callbacks.onOpenPauseMenu());

    // Backdrop click on Codex closes it
    this.codexBackdrop.addEventListener('click', (e) => {
      if (e.target === this.codexBackdrop) {
        this.callbacks.onClosePauseMenu();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Title Screen
  // ---------------------------------------------------------------------------

  showTitleScreen(
    savedRun: SerializedRunState | null,
    highScores: HighScoresMap,
    difficulty?: DifficultyId,
  ): void {
    this.savedRunSnapshot = savedRun;
    this.highScoresSnapshot = highScores;
    if (difficulty) {
      this.selectedDifficulty = difficulty;
    }
    this.titleOverlay.classList.remove('hidden');
    this.decreeBackdrop.classList.add('hidden');
    this.endBackdrop.classList.add('hidden');
    this.resetDiffSignatures();
    this.renderTitleScreen();
  }

  hideTitleScreen(): void {
    this.resetDiffSignatures();
    this.titleOverlay.classList.add('hidden');
  }

  private resetDiffSignatures(): void {
    this.lastBossSig = '';
    this.lastWaveBannerWave = -1;
    this.lastWaveBannerPhase = '';
    this.lastWaveBtnSig = '';
    this.lastHintSig = '';
    this.lastConfirmSig = '';
    this.lastInspectorSig = '';
    this.lastInspectorStatsSig = '';
    this.lastDecreeSig = '';
    this.lastEndSig = '';
    this.clearSellConfirm();
  }

  private renderTitleScreen(): void {
    const saved = this.savedRunSnapshot;
    const scores = this.highScoresSnapshot;

    const resumeHtml =
      saved && saved.phase !== 'defeat'
        ? `
          <button type="button" class="resume-banner ornate-frame" id="btn-resume-run">
            <div class="resume-banner-info">
              <div class="resume-banner-label">
                ${getIcon('play')}
                <span>Resume Chronicle</span>
              </div>
              <div class="resume-banner-meta tabular">
                ${escapeHtml(BIOMES[saved.biome].name)} · ${escapeHtml(DIFFICULTIES[saved.difficulty ?? 'knight'].name)} · Wave ${saved.wave}${saved.endlessMode ? ' ∞' : `/${CAMPAIGN_WAVES}`}
              </div>
            </div>
            <span class="resume-cta-pill">Continue</span>
          </button>
        `
        : '';

    const diffCardsHtml = DIFFICULTY_LIST.map((diff) => {
      const active = diff.id === this.selectedDifficulty;
      const iconName =
        diff.id === 'squire' ? 'shield' : diff.id === 'knight' ? 'crown' : 'skull';
      return `
        <button
          type="button"
          class="diff-pill-card ${active ? 'selected' : ''} diff-${diff.id}"
          data-difficulty="${diff.id}"
        >
          <div class="diff-pill-top">
            ${getIcon(iconName)}
            <span class="diff-pill-name">${escapeHtml(diff.name)}</span>
          </div>
          <div class="diff-pill-sub">${escapeHtml(diff.subtitle)}</div>
        </button>
      `;
    }).join('');

    const activeDiff = DIFFICULTIES[this.selectedDifficulty];

    const biomeCardsHtml = BIOME_LIST.map((biome) => {
      const selected = biome.id === this.selectedBiome;
      const hs = scores?.[biome.id];
      let bestBadge = 'Uncharted';
      if (hs && hs.bestWave > 0) {
        const crownStr = hs.victories > 0 ? `★×${hs.victories} · ` : '';
        bestBadge = `${crownStr}W${hs.bestWave} · ${formatNum(hs.bestScore)}`;
      }
      return `
        <button
          type="button"
          class="biome-card ${selected ? 'selected' : ''}"
          data-biome="${biome.id}"
          style="--biome-swatch: ${biome.palette.accent}"
        >
          <div class="biome-card-top">
            <span class="biome-card-name">${escapeHtml(biome.name)}</span>
            <span class="biome-best-badge tabular">${bestBadge}</span>
          </div>
          <div class="biome-card-sub">${escapeHtml(biome.subtitle)}</div>
          <div class="biome-card-mod">${escapeHtml(biome.modifierSummary)}</div>
        </button>
      `;
    }).join('');

    const embersHtml = Array.from({ length: 12 }, (_, i) => {
      const left = 6 + ((i * 8.3) % 88);
      const delay = (i * 0.65).toFixed(2);
      const dur = (5.5 + (i % 4) * 1.4).toFixed(1);
      return `<span class="title-ember" style="left:${left.toFixed(1)}%;animation-delay:-${delay}s;animation-duration:${dur}s"></span>`;
    }).join('');

    this.titleOverlay.innerHTML = `
      <div class="title-embers" aria-hidden="true">${embersHtml}</div>
      <div class="title-card ornate-panel">
        <span class="filigree-corner tl" aria-hidden="true"></span>
        <span class="filigree-corner tr" aria-hidden="true"></span>
        <span class="filigree-corner bl" aria-hidden="true"></span>
        <span class="filigree-corner br" aria-hidden="true"></span>

        <div class="title-hero">
          <div class="crest-stage">
            <div class="crest-rune-ring" aria-hidden="true"></div>
            <div class="crest-medallion">
              <img src="./crest.jpg" alt="Spellkeep Royal Crest" />
            </div>
          </div>
          <h1 class="title-wordmark">SPELLKEEP</h1>
          <div class="rune-divider" aria-hidden="true"><span class="rune-diamond"></span></div>
          <p class="title-tagline">Symbiosis &amp; Ascension · Medieval Tower Defense</p>
        </div>

        ${resumeHtml}

        <div>
          <div class="section-label">Choose Your Realm</div>
          <div class="biome-list">
            ${biomeCardsHtml}
          </div>
        </div>

        <div>
          <div class="section-label-row">
            <span class="section-label">Difficulty</span>
            <span class="diff-summary-chip tabular">${activeDiff.startingLives} Lives · ${activeDiff.startingGold}g · ${Math.round(activeDiff.enemyHpMult * 100)}% HP</span>
          </div>
          <div class="diff-grid">
            ${diffCardsHtml}
          </div>
        </div>

        <div class="seed-row">
          <span class="seed-label">Seed</span>
          <input
            type="text"
            class="seed-input"
            id="title-seed-input"
            value="${escapeHtml(this.seedInputValue)}"
            maxlength="24"
            spellcheck="false"
            autocomplete="off"
            aria-label="Map Seed"
          />
          <button type="button" class="seed-reroll-btn" id="btn-reroll-seed" title="Reroll Map Seed">
            ${getIcon('dice')}
            <span>Reroll</span>
          </button>
        </div>

        <div class="title-actions">
          <button type="button" class="btn-primary-gold shimmer-cta" id="btn-start-run">
            ${getIcon('shield')}
            <span>Defend the Keep</span>
          </button>
          <button type="button" class="btn-secondary-slate" id="btn-title-codex">
            ${getIcon('book')}
            <span>Grimoire &amp; Combos</span>
          </button>
        </div>
      </div>
    `;

    // Wire events (update selections in-place so the title hero, crest, and animations never flicker)
    this.titleOverlay.querySelector('#btn-resume-run')?.addEventListener('click', () => {
      this.callbacks.onResumeSavedRun();
    });

    const seedInput = this.titleOverlay.querySelector<HTMLInputElement>('#title-seed-input');
    const diffChip = this.titleOverlay.querySelector<HTMLElement>('.diff-summary-chip');
    const biomeCards = this.titleOverlay.querySelectorAll<HTMLButtonElement>('.biome-card');
    const diffCards = this.titleOverlay.querySelectorAll<HTMLButtonElement>('.diff-pill-card');

    biomeCards.forEach((card) => {
      card.addEventListener('click', () => {
        const biome = card.dataset.biome as BiomeId;
        if (biome && biome !== this.selectedBiome) {
          this.selectedBiome = biome;
          this.seedInputValue = generateReadableSeed(biome);
          biomeCards.forEach((c) => c.classList.toggle('selected', c.dataset.biome === biome));
          if (seedInput) {
            seedInput.value = this.seedInputValue;
          }
        }
      });
    });

    diffCards.forEach((card) => {
      card.addEventListener('click', () => {
        const diff = card.dataset.difficulty as DifficultyId;
        if (diff && diff !== this.selectedDifficulty) {
          this.selectedDifficulty = diff;
          this.callbacks.onSelectDifficulty(diff);
          diffCards.forEach((c) => c.classList.toggle('selected', c.dataset.difficulty === diff));
          const cfg = DIFFICULTIES[diff];
          if (diffChip && cfg) {
            diffChip.textContent = `${cfg.startingLives} Lives · ${cfg.startingGold}g · ${Math.round(cfg.enemyHpMult * 100)}% HP`;
          }
        }
      });
    });

    seedInput?.addEventListener('input', () => {
      this.seedInputValue = seedInput.value.toUpperCase();
    });

    this.titleOverlay.querySelector('#btn-reroll-seed')?.addEventListener('click', () => {
      this.seedInputValue = generateReadableSeed(this.selectedBiome);
      if (seedInput) {
        seedInput.value = this.seedInputValue;
      }
    });

    this.titleOverlay.querySelector('#btn-start-run')?.addEventListener('click', () => {
      const cleaned = this.seedInputValue.trim() || generateReadableSeed(this.selectedBiome);
      this.seedInputValue = cleaned;
      this.callbacks.onStartNewRun(this.selectedBiome, cleaned, this.selectedDifficulty);
    });

    this.titleOverlay.querySelector('#btn-title-codex')?.addEventListener('click', () => {
      this.openCodex('symbiosis', false, null);
    });
  }

  // ---------------------------------------------------------------------------
  // Per-Frame / State Sync (Cheap Diffing)
  // ---------------------------------------------------------------------------

  sync(
    engine: GameEngine | null,
    interaction: HudInteractionState,
    placementAnchor: PlacementAnchor | null,
  ): void {
    // Top bar speed / sound toggles
    if (this.lastSpeed !== interaction.speed) {
      this.lastSpeed = interaction.speed;
      this.speedBtn.textContent = `${interaction.speed}×`;
      this.speedBtn.classList.toggle('active', interaction.speed > 1);
    }
    if (this.lastSoundMuted !== interaction.soundMuted) {
      this.lastSoundMuted = interaction.soundMuted;
      this.soundBtn.innerHTML = interaction.soundMuted ? getIcon('sound_off') : getIcon('sound_on');
      this.soundBtn.classList.toggle('active', !interaction.soundMuted);
    }

    if (!engine || interaction.screen !== 'game') {
      return;
    }

    // 1. Top Bar Numbers
    this.livesValue.textContent = `${engine.lives}`;
    this.livesPill.classList.toggle('low', engine.lives <= 5);
    this.goldValue.textContent = `${Math.floor(engine.gold)}g`;
    this.manaValue.textContent = `${Math.floor(engine.mana)}`;
    const manaPct = Math.max(0, Math.min(100, (engine.mana / engine.maxMana) * 100));
    this.manaFill.style.width = `${manaPct.toFixed(1)}%`;
    this.waveValue.textContent = engine.endlessMode
      ? `W ${engine.wave} ∞`
      : `W ${engine.wave}/${CAMPAIGN_WAVES}`;

    // 2. Boss Health Bar
    this.syncBossBar(engine);

    // 3. Wave Preview Banner
    this.syncWaveBanner(engine);

    // 4. Contextual Hint Pill
    this.syncHintPill(engine, interaction);

    // 5. Floating Placement Confirm Popover
    this.syncConfirmPopover(engine, interaction, placementAnchor);

    // 6. Bottom Dock (Default vs Tower Inspector)
    const selectedTower = interaction.selectedTowerId
      ? engine.getTowerById(interaction.selectedTowerId)
      : null;

    if (selectedTower) {
      this.dockDefault.classList.add('hidden');
      this.dockInspector.classList.remove('hidden');
      this.syncTowerInspector(engine, selectedTower, interaction);
    } else {
      this.dockInspector.classList.add('hidden');
      this.dockDefault.classList.remove('hidden');
      this.clearSellConfirm();
      this.syncDefaultDock(engine, interaction);
    }

    // 7. Royal Decree Draft Modal
    this.syncDecreeModal(engine);

    // 8. Victory / Defeat Modal
    this.syncEndModal(engine);
  }

  private syncBossBar(engine: GameEngine): void {
    const boss = engine.enemies.find((e) => e.isBoss && !e.dead && !e.reachedGate);
    if (!boss) {
      if (this.lastBossSig !== '') {
        this.lastBossSig = '';
        this.bossOverlay.classList.add('hidden');
      }
      return;
    }
    const hpCur = Math.max(0, Math.ceil(boss.hp));
    const hpMax = Math.max(1, Math.ceil(boss.maxHp));
    const sig = `${boss.id}:${hpCur}/${hpMax}`;
    if (sig === this.lastBossSig) return;
    this.lastBossSig = sig;

    const def = ENEMIES[boss.type];
    const pct = Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100));
    this.bossOverlay.classList.remove('hidden');
    this.bossOverlay.innerHTML = `
      <div class="boss-bar-header">
        <div class="boss-bar-title">
          ${getIcon('skull')}
          <span class="boss-name">${escapeHtml(def.name)}</span>
          <span class="boss-subtitle">${escapeHtml(def.title)}</span>
        </div>
        <span class="boss-hp-text tabular">${formatNum(hpCur)} / ${formatNum(hpMax)}</span>
      </div>
      <div class="boss-hp-track">
        <div class="boss-hp-fill" style="width: ${pct.toFixed(1)}%"></div>
      </div>
    `;
  }

  private syncWaveBanner(engine: GameEngine): void {
    if (engine.phase !== 'prep') {
      if (this.lastWaveBannerPhase !== engine.phase) {
        this.lastWaveBannerPhase = engine.phase;
        this.waveBanner.classList.add('hidden');
      }
      return;
    }

    const nextWaveNum = engine.wave + 1;
    const bonus = engine.getEarlyCallBonus();
    const secs = engine.wave > 0 ? Math.ceil(engine.prepTimer) : 0;

    if (this.lastWaveBannerPhase !== 'prep' || this.lastWaveBannerWave !== nextWaveNum) {
      this.lastWaveBannerPhase = 'prep';
      this.lastWaveBannerWave = nextWaveNum;
      this.lastWaveBtnSig = '';

      const preview = engine.getNextWavePreview();
      const enemiesHtml = preview.entries
        .slice(0, 4)
        .map((entry) => {
          const def = ENEMIES[entry.enemyType];
          const eliteTag = (entry.eliteCount ?? 0) > 0 ? `<span class="elite-mini-tag">★${entry.eliteCount}</span>` : '';
          return `
            <span class="enemy-badge">
              ${renderEnemySprite(entry.enemyType, 18, 'enemy-badge-sprite')}
              <span>${escapeHtml(def.name)} ×${entry.count}</span>
              ${eliteTag}
            </span>
          `;
        })
        .join('');

      const tagsHtml = preview.threatTags
        .slice(0, 4)
        .map((tag) => {
          const lower = tag.toLowerCase();
          let cls = '';
          if (lower.includes('fly')) cls = 'flying';
          else if (lower.includes('magic')) cls = 'magic';
          else if (lower.includes('boss')) cls = 'boss';
          else if (lower.includes('elite')) cls = 'elite';
          return `<span class="trait-chip ${cls}">${escapeHtml(tag)}</span>`;
        })
        .join('');

      this.waveBanner.classList.remove('hidden');
      this.waveBanner.innerHTML = `
        <div class="wave-banner-top">
          <div class="wave-banner-info">
            <div class="wave-banner-heading">
              <span>Wave ${preview.waveNumber}: ${escapeHtml(preview.title)}</span>
              ${preview.isBossWave ? '<span class="boss-tag">BOSS</span>' : ''}
            </div>
            <div class="wave-threat-row">${tagsHtml}</div>
          </div>
          <button type="button" class="send-wave-btn" id="btn-send-wave">
            ${getIcon('play')}<span class="send-wave-label"></span><span class="wave-countdown tabular hidden"></span>
          </button>
        </div>
        <div class="wave-threat-row">${enemiesHtml}</div>
      `;

      this.waveBanner.querySelector('#btn-send-wave')?.addEventListener('click', () => {
        this.callbacks.onSendWave();
      });
    }

    const btnSig = `${nextWaveNum}:${bonus.gold}:${secs}`;
    if (btnSig !== this.lastWaveBtnSig) {
      this.lastWaveBtnSig = btnSig;
      const labelEl = this.waveBanner.querySelector<HTMLElement>('.send-wave-label');
      const timerEl = this.waveBanner.querySelector<HTMLElement>('.wave-countdown');
      if (labelEl) {
        if (engine.wave === 0) {
          labelEl.textContent = 'SEND WAVE 1';
        } else {
          const bonusStr = bonus.gold > 0 ? ` (+${bonus.gold}g)` : '';
          labelEl.textContent = `SEND${bonusStr}`;
        }
      }
      if (timerEl) {
        if (engine.wave > 0 && secs > 0) {
          timerEl.textContent = `${secs}s`;
          timerEl.classList.remove('hidden');
        } else {
          timerEl.textContent = '';
          timerEl.classList.add('hidden');
        }
      }
    }
  }

  private syncHintPill(engine: GameEngine, interaction: HudInteractionState): void {
    let text = '';
    if (interaction.activeSpell) {
      const sp = SPELLS[interaction.activeSpell];
      text = `Tap battlefield to cast ${sp.name}`;
    } else if (interaction.rallySelectTowerId) {
      text = 'Tap a highlighted road tile to move Knight Rally';
    } else if (interaction.placementMode && !interaction.previewTile) {
      const tw = TOWERS[interaction.placementMode];
      text = `${tw.name} (${engine.getBuildCost(tw.type)}g) · ${tw.damageSummary} · ${tw.comboHint}`;
    } else if (!interaction.placementMode && interaction.previewTile) {
      const node = engine.getSpecialNode(interaction.previewTile.col, interaction.previewTile.row);
      text = node
        ? `${NODE_META[node.type].label} (${NODE_META[node.type].bonus}) — pick a tower below`
        : 'Tile selected — tap a tower below to build';
    }

    if (text === this.lastHintSig) return;
    this.lastHintSig = text;

    if (!text) {
      this.hintPill.classList.add('hidden');
      return;
    }

    this.hintPill.classList.remove('hidden');
    this.hintPill.innerHTML = `
      <span class="hint-pill-text">${escapeHtml(text)}</span>
      <button type="button" class="hint-cancel-btn" id="btn-hint-cancel" aria-label="Cancel">${getIcon('close')}</button>
    `;
    this.hintPill.querySelector('#btn-hint-cancel')?.addEventListener('click', () => {
      this.callbacks.onCancelInteraction();
    });
  }

  private syncConfirmPopover(
    engine: GameEngine,
    interaction: HudInteractionState,
    anchor: PlacementAnchor | null,
  ): void {
    if (!interaction.placementMode || !interaction.previewTile || !anchor) {
      if (this.lastConfirmSig !== '') {
        this.lastConfirmSig = '';
        this.confirmPopover.classList.add('hidden');
      }
      return;
    }

    const { col, row } = interaction.previewTile;
    const type = interaction.placementMode;
    const canBuild = engine.canBuild(col, row);
    const cost = engine.getBuildCost(type);
    const canAfford = engine.gold >= cost;
    const node = engine.getSpecialNode(col, row);
    const symMatches = canBuild ? engine.previewSymbiosisAt(type, col, row) : [];
    const symSig = symMatches.map((m) => m.def.id).join(',');

    const sig = `${type}:${col},${row}:${canBuild}:${cost}:${canAfford}:${node?.type ?? ''}:${symSig}:${Math.round(anchor.x)},${Math.round(anchor.y)}`;
    if (sig === this.lastConfirmSig) return;
    this.lastConfirmSig = sig;

    const twDef = TOWERS[type];
    const nodeHtml = node
      ? `<div class="confirm-node-badge ${node.type}">${NODE_META[node.type].label} · ${NODE_META[node.type].bonus}</div>`
      : '';
    const symHtml =
      symMatches.length > 0
        ? `<div class="confirm-sym-row">${symMatches
            .slice(0, 3)
            .map(
              (m) =>
                `<span class="confirm-sym-badge" style="--sym-color:${m.def.color}">✦ ${escapeHtml(m.def.name)}</span>`,
            )
            .join('')}</div>`
        : '';

    this.confirmPopover.classList.remove('hidden');
    this.confirmPopover.innerHTML = `
      <div class="confirm-tower-brief">
        ${renderTowerSprite(type, 1, 28, 'confirm-tower-sprite')}
        <div class="confirm-tower-copy">
          <div class="confirm-tower-name">${escapeHtml(twDef.name)}</div>
          <div class="confirm-tower-role">${escapeHtml(twDef.damageSummary)}</div>
        </div>
      </div>
      ${nodeHtml}
      ${symHtml}
      <div class="confirm-actions">
        <button
          type="button"
          class="confirm-build-btn"
          id="btn-confirm-build"
          ${!canBuild || !canAfford ? 'disabled' : ''}
        >
          ${getIcon('check')}
          <span>Build ${escapeHtml(TOWER_SHORT_NAME[type])} (${cost}g)</span>
        </button>
        <button type="button" class="confirm-cancel-btn" id="btn-confirm-cancel" aria-label="Cancel placement">
          ${getIcon('close')}
        </button>
      </div>
    `;

    this.confirmPopover.querySelector('#btn-confirm-build')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onConfirmPlacement();
    });
    this.confirmPopover.querySelector('#btn-confirm-cancel')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onCancelInteraction();
    });

    // Measure & clamp neatly inside stage bounds so it never clips on 375px screens
    const popRect = this.confirmPopover.getBoundingClientRect();
    const popW = popRect.width || 196;
    const popH = popRect.height || 52;
    const margin = 8;

    let left = anchor.x - popW / 2;
    left = Math.max(margin, Math.min(anchor.stageWidth - popW - margin, left));

    // Prefer above the tile; flip below if too close to top edge or wave banner
    let top = anchor.y - anchor.tileSize * 0.65 - popH - 6;
    if (top < margin + 4) {
      top = anchor.y + anchor.tileSize * 0.65 + 6;
    }
    top = Math.max(margin, Math.min(anchor.stageHeight - popH - margin, top));

    this.confirmPopover.style.left = `${Math.round(left)}px`;
    this.confirmPopover.style.top = `${Math.round(top)}px`;
  }

  private syncDefaultDock(engine: GameEngine, interaction: HudInteractionState): void {
    // Spells
    for (const sp of SPELL_LIST) {
      const ui = this.spellBtns[sp.id];
      const runtime = engine.spells[sp.id];
      const cost = engine.getEffectiveSpellCost(sp.id);
      const onCd = runtime.cooldownRemaining > 0.05;
      const canAfford = engine.mana >= cost;
      const active = interaction.activeSpell === sp.id;

      ui.btn.classList.toggle('active', active);
      ui.btn.classList.toggle('on-cooldown', onCd);
      ui.btn.classList.toggle('unaffordable', !onCd && !canAfford);

      if (onCd) {
        const ratio = Math.max(0, Math.min(1, runtime.cooldownRemaining / Math.max(0.1, runtime.maxCooldown)));
        ui.cdOverlay.style.transform = `scaleX(${ratio.toFixed(3)})`;
        ui.costBadge.textContent = `${Math.ceil(runtime.cooldownRemaining)}s`;
      } else {
        ui.cdOverlay.style.transform = 'scaleX(0)';
        ui.costBadge.textContent = `${cost}`;
      }
    }

    // 6 Towers
    for (const tw of TOWER_LIST) {
      const ui = this.towerBtns[tw.type];
      const cost = engine.getBuildCost(tw.type);
      const canAfford = engine.gold >= cost;
      const selected = interaction.placementMode === tw.type;

      ui.costEl.textContent = `${cost}g`;
      ui.btn.classList.toggle('selected', selected);
      ui.btn.classList.toggle('unaffordable', !canAfford);
    }
  }

  private syncTowerInspector(
    engine: GameEngine,
    tower: TowerInstance,
    interaction: HudInteractionState,
  ): void {
    const eff = engine.getEffectiveTowerStats(tower);
    const options = engine.getUpgradeOptions(tower.id);
    const refund = engine.getSellRefund(tower.id);
    const symLinks = engine.getTowerSymbiosis(tower.id);
    const rallyActive = interaction.rallySelectTowerId === tower.id;
    const isConfirmSell = this.sellConfirmTowerId === tower.id;
    const affordMask = options.map((o) => `${o.targetLevel}:${o.cost}:${o.canAfford ? 1 : 0}`).join('|');

    const sig = [
      tower.id,
      tower.level,
      tower.branch ?? '-',
      tower.targetPriority,
      affordMask,
      refund,
      rallyActive ? 1 : 0,
      isConfirmSell ? 1 : 0,
      eff.buffs.join(','),
      symLinks.map((s) => s.id).join(','),
    ].join('|');

    if (sig !== this.lastInspectorSig) {
      this.lastInspectorSig = sig;
      const def = TOWERS[tower.type];
      const tierStats = getTowerTierStats(tower.type, tower.level, tower.branch);

      const buffsHtml = eff.buffs
        .map((b) => `<span class="buff-pill">${escapeHtml(b)}</span>`)
        .join('');

      const symHtml = symLinks
        .map(
          (s) =>
            `<span class="sym-link-pill" style="--sym-color:${s.color}" title="${escapeHtml(s.shortEffect)}">✦ ${escapeHtml(s.name)}</span>`,
        )
        .join('');

      // Compact live stat pills so players clearly understand what the tower actually does!
      const statChips: string[] = [];
      if (tower.type === 'barracks') {
        statChips.push(`<span class="stat-chip tabular">${eff.knightCount} Knights</span>`);
        statChips.push(`<span class="stat-chip tabular">${Math.round(eff.knightHp)} HP</span>`);
        statChips.push(`<span class="stat-chip tabular">${Math.round(eff.knightDamage)} DMG</span>`);
        statChips.push(`<span class="stat-chip tabular">${Math.round(eff.knightArmor * 100)}% ARM</span>`);
      } else if (tower.type === 'sunforge' && eff.damage <= 0) {
        statChips.push(`<span class="stat-chip gold tabular">+${eff.goldPerWave}g/W</span>`);
        statChips.push(`<span class="stat-chip tabular">+${Math.round(eff.auraAttackSpeedBonus * 100)}% SPD Aura</span>`);
        statChips.push(`<span class="stat-chip tabular">+${Math.round(eff.auraDamageBonus * 100)}% DMG Aura</span>`);
      } else {
        statChips.push(`<span class="stat-chip tabular">${Math.round(eff.damage)} DMG</span>`);
        statChips.push(`<span class="stat-chip tabular">${eff.fireRate.toFixed(1)}/s</span>`);
        statChips.push(`<span class="stat-chip tabular">${eff.range.toFixed(1)} RNG</span>`);
        statChips.push(
          `<span class="stat-chip type-${eff.damageType}">${eff.damageType === 'magic' ? 'Magic' : 'Physical'}</span>`,
        );
      }

      let upgradeHtml = '';
      if (tower.level < 5 && options.length > 0) {
        const isBranch = options.length === 2;
        const cards = options
          .map((opt) => {
            const isMythic = Boolean(opt.isMythic);
            const prefix = isMythic
              ? `${getIcon('crown')} Mythic: `
              : opt.branch
                ? ''
                : `Lv${opt.targetLevel} · `;
            const deltasHtml =
              opt.statDeltas.length > 0
                ? `<div class="upgrade-deltas">${opt.statDeltas
                    .slice(0, 3)
                    .map((d) => `<span class="delta-chip tabular">${escapeHtml(d)}</span>`)
                    .join('')}</div>`
                : '';
            return `
              <button
                type="button"
                class="upgrade-card-btn ${isMythic ? 'mythic' : ''}"
                data-upgrade-branch="${opt.branch ?? ''}"
                ${opt.canAfford ? '' : 'disabled'}
              >
                <div class="upgrade-card-top">
                  <span class="upgrade-card-name">${prefix}${escapeHtml(opt.stats.name)}</span>
                  <span class="upgrade-card-cost tabular">${opt.cost}g</span>
                </div>
                ${deltasHtml}
                <div class="upgrade-card-tag">${escapeHtml(isBranch ? opt.stats.shortTag : opt.stats.description)}</div>
              </button>
            `;
          })
          .join('');
        upgradeHtml = `<div class="inspector-upgrades ${isBranch ? 'branches' : ''}">${cards}</div>`;
      } else {
        upgradeHtml = `
          <div class="max-tier-banner mythic-apex">
            <div class="max-tier-title">${getIcon('crown')} Mythic Apex · ${escapeHtml(eff.shortTag)}</div>
            <div class="max-tier-desc">${escapeHtml(tierStats.description)}</div>
          </div>
        `;
      }

      let leftActionHtml = '';
      if (tower.type === 'barracks') {
        leftActionHtml = `
          <button type="button" class="inspector-action-btn ${rallyActive ? 'active' : ''}" id="btn-move-rally">
            ${getIcon('flag')}
            <span>${rallyActive ? 'Tap Road Tile…' : 'Move Rally'}</span>
          </button>
        `;
      } else if (tower.type === 'sunforge' && eff.damage <= 0) {
        const spdPct = Math.round(eff.auraAttackSpeedBonus * 100);
        const dmgPct = Math.round(eff.auraDamageBonus * 100);
        leftActionHtml = `
          <div class="inspector-aura-chip">
            ${getIcon('sparkle')}
            <span>Aura +${spdPct}% Spd · +${dmgPct}% Dmg · +${eff.goldPerWave}g</span>
          </div>
        `;
      } else {
        leftActionHtml = `
          <button type="button" class="inspector-action-btn" id="btn-cycle-target">
            ${getIcon('target')}
            <span>Target: ${PRIORITY_LABELS[tower.targetPriority]}</span>
          </button>
        `;
      }

      const levelBadge =
        tower.level === 5
          ? `<span class="level-pill mythic">${getIcon('crown')} Lv5 MYTHIC</span>`
          : `<span class="level-pill">Lv${tower.level}${tower.branch ?? ''}/5</span>`;

      this.dockInspector.innerHTML = `
        <div class="inspector-header">
          <div class="inspector-identity">
            <div class="inspector-icon-badge sprite-badge" style="border-color: ${tower.level === 5 ? '#f5d068' : def.color}">
              ${renderTowerSprite(tower.type, tower.level, 34)}
            </div>
            <div class="inspector-title-col">
              <div class="inspector-title-row">
                <span class="inspector-name">${escapeHtml(eff.name)}</span>
                ${levelBadge}
              </div>
              <div class="inspector-subrow">
                <span class="tabular" id="inspector-combat-stats">${tower.kills} kills · ${formatNum(tower.totalDamage)} dmg</span>
                ${buffsHtml}
                ${symHtml}
              </div>
            </div>
          </div>
          <button type="button" class="inspector-close-btn" id="btn-close-inspector" aria-label="Close Inspector">
            ${getIcon('close')}
          </button>
        </div>

        <div class="inspector-stats-bar">${statChips.join('')}</div>

        ${upgradeHtml}

        <div class="inspector-footer">
          ${leftActionHtml}
          <button type="button" class="sell-btn ${isConfirmSell ? 'confirm' : ''}" id="btn-sell-tower">
            ${getIcon('trash')}
            <span>${isConfirmSell ? `Confirm? +${refund}g` : `Sell +${refund}g`}</span>
          </button>
        </div>
      `;

      // Bind buttons
      this.dockInspector.querySelector('#btn-close-inspector')?.addEventListener('click', () => {
        this.clearSellConfirm();
        this.callbacks.onCloseInspector();
      });

      this.dockInspector.querySelectorAll<HTMLButtonElement>('[data-upgrade-branch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.clearSellConfirm();
          const b = btn.dataset.upgradeBranch;
          const branch = b === 'A' || b === 'B' ? b : undefined;
          this.callbacks.onUpgradeTower(tower.id, branch);
        });
      });

      this.dockInspector.querySelector('#btn-cycle-target')?.addEventListener('click', () => {
        this.callbacks.onCycleTargetPriority(tower.id);
      });

      this.dockInspector.querySelector('#btn-move-rally')?.addEventListener('click', () => {
        this.callbacks.onToggleRallyMode(tower.id);
      });

      this.dockInspector.querySelector('#btn-sell-tower')?.addEventListener('click', () => {
        if (this.sellConfirmTowerId === tower.id) {
          this.clearSellConfirm();
          this.callbacks.onSellTower(tower.id);
        } else {
          this.sellConfirmTowerId = tower.id;
          if (this.sellConfirmResetTimer !== null) {
            window.clearTimeout(this.sellConfirmResetTimer);
          }
          this.sellConfirmResetTimer = window.setTimeout(() => {
            this.sellConfirmTowerId = null;
            this.sellConfirmResetTimer = null;
            this.lastInspectorSig = '';
          }, 3000);
          this.lastInspectorSig = '';
        }
      });
    }

    // Cheap live update of kills & total damage without touching buttons
    const statsSig = `${tower.kills}:${Math.round(tower.totalDamage)}`;
    if (statsSig !== this.lastInspectorStatsSig) {
      this.lastInspectorStatsSig = statsSig;
      const statsEl = this.dockInspector.querySelector<HTMLElement>('#inspector-combat-stats');
      if (statsEl) {
        statsEl.textContent = `${tower.kills} kills · ${formatNum(tower.totalDamage)} dmg`;
      }
    }
  }

  private clearSellConfirm(): void {
    this.sellConfirmTowerId = null;
    if (this.sellConfirmResetTimer !== null) {
      window.clearTimeout(this.sellConfirmResetTimer);
      this.sellConfirmResetTimer = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Royal Decree Draft Modal
  // ---------------------------------------------------------------------------

  private syncDecreeModal(engine: GameEngine): void {
    if (engine.phase !== 'decree_draft') {
      if (this.lastDecreeSig !== '') {
        this.lastDecreeSig = '';
        this.decreeBackdrop.classList.add('hidden');
      }
      return;
    }

    const choices = engine.getPendingDecrees();
    const sig = `${engine.wave}:${choices.map((c) => c.id).join(',')}`;
    if (sig === this.lastDecreeSig) return;
    this.lastDecreeSig = sig;

    const cardsHtml = choices
      .map(
        (d) => `
          <button type="button" class="decree-card rarity-${d.rarity}" data-decree-id="${d.id}">
            <div>
              <div class="decree-card-meta">
                <span class="decree-rarity-pill">${d.rarity}</span>
                <span class="decree-category-pill">${d.category}</span>
              </div>
              <div class="decree-card-name" style="margin-top: 6px">${escapeHtml(d.name)}</div>
              <p class="decree-card-desc" style="margin-top: 5px">${escapeHtml(d.description)}</p>
            </div>
            <div class="decree-pick-footer">Enact Decree</div>
          </button>
        `,
      )
      .join('');

    this.decreeBackdrop.classList.remove('hidden');
    this.decreeBackdrop.innerHTML = `
      <div class="modal-dialog decree-modal ornate-panel" role="dialog" aria-modal="true" aria-label="Royal Decree Draft">
        <span class="filigree-corner tl" aria-hidden="true"></span>
        <span class="filigree-corner tr" aria-hidden="true"></span>
        <span class="filigree-corner bl" aria-hidden="true"></span>
        <span class="filigree-corner br" aria-hidden="true"></span>
        <div class="modal-header">
          <div>
            <div class="modal-title">${getIcon('crown')}<span>Royal Decree</span></div>
            <div class="modal-subtitle">Wave ${engine.wave} Cleared — Choose 1 Relic to Empower Your Keep</div>
          </div>
        </div>
        <div class="modal-body">
          <div class="decree-grid">${cardsHtml}</div>
        </div>
      </div>
    `;

    this.decreeBackdrop.querySelectorAll<HTMLButtonElement>('[data-decree-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.decreeId;
        if (id) this.callbacks.onChooseDecree(id);
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Victory / Defeat Modal
  // ---------------------------------------------------------------------------

  private syncEndModal(engine: GameEngine): void {
    if (engine.phase !== 'victory' && engine.phase !== 'defeat') {
      if (this.lastEndSig !== '') {
        this.lastEndSig = '';
        this.endBackdrop.classList.add('hidden');
      }
      return;
    }

    const sig = `${engine.phase}:${engine.wave}:${engine.score}`;
    if (sig === this.lastEndSig) return;
    this.lastEndSig = sig;

    const isVictory = engine.phase === 'victory';
    const title = isVictory ? 'The Keep Stands!' : 'The Keep Has Fallen';
    const subtitle = isVictory
      ? `Dread Wyrm Ignis Rex slain in ${BIOMES[engine.biome].name} (${DIFFICULTIES[engine.difficulty].name})!`
      : `Overwhelmed on Wave ${engine.wave} in ${BIOMES[engine.biome].name} (${DIFFICULTIES[engine.difficulty].name})`;

    const actionsHtml = isVictory
      ? `
          <button type="button" class="btn-primary-gold" id="btn-end-endless">
            ${getIcon('sparkle')}
            <span>Continue Endless Ascension</span>
          </button>
          <button type="button" class="btn-secondary-slate" id="btn-end-title">
            <span>New Realm</span>
          </button>
        `
      : `
          <button type="button" class="btn-primary-gold" id="btn-end-retry">
            ${getIcon('restart')}
            <span>Retry Seed (${escapeHtml(engine.seed)})</span>
          </button>
          <button type="button" class="btn-secondary-slate" id="btn-end-title">
            <span>New Realm</span>
          </button>
        `;

    this.endBackdrop.classList.remove('hidden');
    this.endBackdrop.innerHTML = `
      <div class="modal-dialog ornate-panel" role="dialog" aria-modal="true" aria-label="${title}">
        <span class="filigree-corner tl" aria-hidden="true"></span>
        <span class="filigree-corner tr" aria-hidden="true"></span>
        <span class="filigree-corner bl" aria-hidden="true"></span>
        <span class="filigree-corner br" aria-hidden="true"></span>
        <div class="modal-body">
          <div class="end-hero">
            <div class="end-emblem ${isVictory ? 'victory' : 'defeat'}">
              ${isVictory ? getIcon('crown') : getIcon('skull')}
            </div>
            <h2 class="end-title">${title}</h2>
            <p class="modal-subtitle">${escapeHtml(subtitle)}</p>
          </div>

          <div class="end-stats-grid">
            <div class="end-stat-box">
              <span class="end-stat-label">Score</span>
              <span class="end-stat-val gold tabular">${formatNum(engine.score)}</span>
            </div>
            <div class="end-stat-box">
              <span class="end-stat-label">Wave</span>
              <span class="end-stat-val tabular">${engine.wave}${engine.endlessMode ? ' ∞' : `/${CAMPAIGN_WAVES}`}</span>
            </div>
            <div class="end-stat-box">
              <span class="end-stat-label">Slain</span>
              <span class="end-stat-val tabular">${formatNum(engine.stats.totalKills)}</span>
            </div>
            <div class="end-stat-box">
              <span class="end-stat-label">Gold Earned</span>
              <span class="end-stat-val gold tabular">${formatNum(engine.stats.totalGoldEarned)}g</span>
            </div>
            <div class="end-stat-box">
              <span class="end-stat-label">Combos</span>
              <span class="end-stat-val gold tabular">${engine.stats.combosTriggered}</span>
            </div>
            <div class="end-stat-box">
              <span class="end-stat-label">Shatters</span>
              <span class="end-stat-val tabular">${engine.stats.shattersTriggered}</span>
            </div>
            <div class="end-stat-box">
              <span class="end-stat-label">Spells Cast</span>
              <span class="end-stat-val tabular">${engine.stats.spellsCast}</span>
            </div>
            <div class="end-stat-box">
              <span class="end-stat-label">Decrees</span>
              <span class="end-stat-val tabular">${engine.decrees.length}</span>
            </div>
          </div>

          <div class="end-actions">${actionsHtml}</div>
        </div>
      </div>
    `;

    this.endBackdrop.querySelector('#btn-end-endless')?.addEventListener('click', () => {
      this.callbacks.onContinueEndless();
    });
    this.endBackdrop.querySelector('#btn-end-retry')?.addEventListener('click', () => {
      this.callbacks.onRestartSeed();
    });
    this.endBackdrop.querySelector('#btn-end-title')?.addEventListener('click', () => {
      this.callbacks.onReturnToTitle();
    });
  }

  // ---------------------------------------------------------------------------
  // Pause / Codex / Active Decrees Modal
  // ---------------------------------------------------------------------------

  openCodex(tab: CodexTab, hasActiveRun: boolean, engine: GameEngine | null): void {
    this.codexOpen = true;
    this.codexHasRun = hasActiveRun;
    this.codexTab = !hasActiveRun && tab === 'run' ? 'towers' : tab;
    this.codexBackdrop.classList.remove('hidden');
    this.renderCodex(engine);
  }

  closeCodex(): void {
    this.codexOpen = false;
    this.codexBackdrop.classList.add('hidden');
  }

  isCodexOpen(): boolean {
    return this.codexOpen;
  }

  private renderCodex(engine: GameEngine | null): void {
    const tabsHtml = `
      <div class="modal-tabs four-tabs">
        ${
          this.codexHasRun
            ? `<button type="button" class="modal-tab-btn ${this.codexTab === 'run' ? 'active' : ''}" data-tab="run">Run</button>`
            : ''
        }
        <button type="button" class="modal-tab-btn ${this.codexTab === 'towers' ? 'active' : ''}" data-tab="towers">Towers</button>
        <button type="button" class="modal-tab-btn ${this.codexTab === 'symbiosis' ? 'active' : ''}" data-tab="symbiosis">Symbiosis</button>
        <button type="button" class="modal-tab-btn ${this.codexTab === 'bestiary' ? 'active' : ''}" data-tab="bestiary">Bestiary</button>
      </div>
    `;

    let bodyHtml = '';
    if (this.codexTab === 'run' && engine) {
      const decrees = engine.getActiveDecrees();
      const activeLinks = engine.getActiveSymbiosisLinks();
      const decreeListHtml =
        decrees.length > 0
          ? `<div class="decree-list-compact">${decrees
              .map(
                (d) => `
                  <div class="decree-row-item rarity-${d.rarity}">
                    <div class="decree-row-title">${escapeHtml(d.name)} <span style="opacity:0.7;font-size:10.5px;text-transform:uppercase">(${d.rarity})</span></div>
                    <div class="decree-row-effect">${escapeHtml(d.shortEffect)}</div>
                  </div>
                `,
              )
              .join('')}</div>`
          : `<p class="codex-card-text">No Royal Decrees enacted yet. Clear Wave 4 to draft your first relic.</p>`;

      bodyHtml = `
        <button type="button" class="btn-primary-gold shimmer-cta" id="btn-codex-resume">
          ${getIcon('play')}
          <span>Resume Battle</span>
        </button>

        <div class="seed-copy-box">
          <div>
            <div style="font-size:10.5px;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.06em">
              ${escapeHtml(BIOMES[engine.biome].name)} · ${escapeHtml(DIFFICULTIES[engine.difficulty].name)} · Wave ${engine.wave}
            </div>
            <div class="seed-copy-value">${escapeHtml(engine.seed)}</div>
          </div>
          <button type="button" class="seed-copy-btn" id="btn-copy-seed">
            ${getIcon('copy')}
            <span>Copy Seed</span>
          </button>
        </div>

        <div class="codex-card">
          <div class="codex-card-title">
            <span>Active Symbiosis Links (${activeLinks.length})</span>
            <span>${engine.stats.combosTriggered} Combos</span>
          </div>
          <p class="codex-card-text">
            ${
              activeLinks.length > 0
                ? activeLinks
                    .map(
                      (l) =>
                        `<span class="sym-link-pill" style="--sym-color:${l.color};margin:2px 4px 2px 0">✦ ${escapeHtml(l.name)}</span>`,
                    )
                    .join('')
                : 'Build partner towers within 2 tiles of each other to unlock glowing Symbiosis combos. Open the <strong>Symbiosis</strong> tab for all 8 recipes!'
            }
          </p>
        </div>

        <div class="codex-card">
          <div class="codex-card-title"><span>Active Royal Decrees (${decrees.length})</span></div>
          ${decreeListHtml}
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <button type="button" class="btn-secondary-slate" id="btn-codex-restart">
            ${getIcon('restart')}
            <span>Restart Seed</span>
          </button>
          <button type="button" class="btn-danger-slate" id="btn-codex-title">
            <span>Return to Title</span>
          </button>
        </div>

        <div class="seed-copy-box">
          <div>
            <div style="font-size:10px;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.06em">
              Diagnostics · Session ${escapeHtml(telemetry.sessionId)}
            </div>
            <div style="font-size:11px;color:var(--text-muted)">Tap if sprites vanish or something glitches</div>
          </div>
          <button type="button" class="seed-copy-btn" id="btn-send-debug-snapshot">
            <span>Send Log</span>
          </button>
        </div>
      `;
    } else if (this.codexTab === 'towers') {
      bodyHtml = TOWER_LIST.map((tw) => {
        const strengthsHtml = tw.strengths
          .map((s) => `<span class="bestiary-pill">${escapeHtml(s)}</span>`)
          .join('');
        return `
          <div class="grimoire-tower-card" style="--tower-accent:${tw.accentColor}">
            <div class="grimoire-tower-head">
              <div class="grimoire-sprite-pair">
                <div class="grimoire-sprite-frame">${renderTowerSprite(tw.type, 1, 42)}</div>
                <span class="grimoire-arrow">→</span>
                <div class="grimoire-sprite-frame mythic">${renderTowerSprite(tw.type, 5, 42)}</div>
              </div>
              <div class="grimoire-tower-meta">
                <div class="bestiary-name">${escapeHtml(tw.name)} <span class="grimoire-cost tabular">${tw.lv1.cost}g</span></div>
                <div class="grimoire-summary">${escapeHtml(tw.damageSummary)}</div>
                <div class="bestiary-pills" style="margin-top:4px">${strengthsHtml}</div>
              </div>
            </div>
            <p class="codex-card-text">${escapeHtml(tw.description)}</p>
            <div class="tier-ladder">
              <div class="tier-step"><strong>Lv1–3:</strong> ${escapeHtml(tw.lv1.name)} → ${escapeHtml(tw.lv2.name)} → ${escapeHtml(tw.lv3.name)}</div>
              <div class="tier-step branch-a"><strong>Branch A (Lv4→5):</strong> ${escapeHtml(tw.lv4A.name)} → <em>${escapeHtml(tw.lv5A.name)}</em> — ${escapeHtml(tw.lv5A.shortTag)}</div>
              <div class="tier-step branch-b"><strong>Branch B (Lv4→5):</strong> ${escapeHtml(tw.lv4B.name)} → <em>${escapeHtml(tw.lv5B.name)}</em> — ${escapeHtml(tw.lv5B.shortTag)}</div>
            </div>
            <div class="grimoire-combo-hint">✦ ${escapeHtml(tw.comboHint)}</div>
          </div>
        `;
      }).join('');
    } else if (this.codexTab === 'symbiosis') {
      const activeIds = new Set((engine?.getActiveSymbiosisLinks() ?? []).map((l) => l.id));
      const introCard = `
        <div class="codex-card">
          <div class="codex-card-title"><span>How Tower Symbiosis Works</span><span>Within 2.3 Tiles</span></div>
          <p class="codex-card-text">
            Build compatible partner towers near each other to forge glowing <strong>Symbiosis Energy Tethers</strong>. Preview lines light up automatically before you confirm placement!
          </p>
        </div>
      `;
      const recipesHtml = SYMBIOSIS_LIST.map((sym) => {
        const isActive = activeIds.has(sym.id);
        const ta = TOWERS[sym.towerA];
        const tb = TOWERS[sym.towerB];
        return `
          <div class="symbiosis-card ${isActive ? 'is-active' : ''}" style="--sym-color:${sym.color}">
            <div class="symbiosis-card-top">
              <div class="symbiosis-pair-sprites">
                <div class="sym-sprite-box">${renderTowerSprite(sym.towerA, 1, 34)}</div>
                <span class="sym-plus">✦</span>
                <div class="sym-sprite-box">${renderTowerSprite(sym.towerB, 1, 34)}</div>
              </div>
              <div class="symbiosis-title-wrap">
                <div class="symbiosis-name">${escapeHtml(sym.name)}</div>
                <div class="symbiosis-partners">${escapeHtml(ta.name)} + ${escapeHtml(tb.name)}</div>
              </div>
              ${isActive ? '<span class="sym-active-badge">ACTIVE</span>' : ''}
            </div>
            <p class="codex-card-text">${escapeHtml(sym.description)}</p>
          </div>
        `;
      }).join('');

      const nodesCard = `
        <div class="codex-card">
          <div class="codex-card-title"><span>Procedural Power Nodes &amp; Controls</span></div>
          <p class="codex-card-text">
            <strong style="color:#c4b5fd">Arcane Leyline:</strong> +25% Range &amp; +20% Attack Speed.<br />
            <strong style="color:#fca5a5">Watchrock:</strong> +25% Damage &amp; +15% Crit Chance.<br />
            <strong style="color:#fde68a">Golden Wellspring:</strong> +15g/Wave (occupied or adjacent) &amp; +10% Speed.<br />
            <strong>Desktop Keys:</strong> <code>1–6</code> Towers · <code>Q/W/E</code> Spells · <code>Space</code> Wave/Pause · <code>F</code> Speed.
          </p>
        </div>
      `;
      bodyHtml = introCard + recipesHtml + nodesCard;
    } else {
      bodyHtml = ENEMY_LIST.map((e) => {
        const pills: string[] = [`<span class="bestiary-pill tabular">HP ${formatNum(e.hp)}</span>`];
        if (e.armor > 0) {
          pills.push(`<span class="bestiary-pill armor">Armor ${Math.round(e.armor * 100)}%</span>`);
        }
        if (e.magicResist > 0) {
          pills.push(`<span class="bestiary-pill mr">Magic Res ${Math.round(e.magicResist * 100)}%</span>`);
        }
        if (e.evasion > 0) {
          pills.push(`<span class="bestiary-pill evasion">Evasion ${Math.round(e.evasion * 100)}%</span>`);
        }
        if (e.isFlying) {
          pills.push(`<span class="bestiary-pill flying">Flying</span>`);
        }
        if (e.isBoss) {
          pills.push(`<span class="bestiary-pill boss">Milestone Boss</span>`);
        }

        return `
          <div class="bestiary-item ${e.isBoss ? 'boss' : ''}">
            <div class="bestiary-top">
              <div class="bestiary-name-wrap">
                <div class="bestiary-sprite-box ${e.isBoss ? 'boss' : ''}">${renderEnemySprite(e.type, e.isBoss ? 42 : 34)}</div>
                <div>
                  <div class="bestiary-name">${escapeHtml(e.name)}</div>
                  <div class="bestiary-sub">${escapeHtml(e.title)}</div>
                </div>
              </div>
              <span class="bestiary-wave">Wave ${e.firstWave}+</span>
            </div>
            <div class="bestiary-pills">${pills.join('')}</div>
            <p class="codex-card-text">${escapeHtml(e.description)}</p>
            <p class="bestiary-tip"><strong>Counterplay:</strong> ${escapeHtml(e.counterplay)}</p>
          </div>
        `;
      }).join('');
    }

    this.codexBackdrop.innerHTML = `
      <div class="modal-dialog ornate-panel" role="dialog" aria-modal="true" aria-label="Pause and Grimoire">
        <span class="filigree-corner tl" aria-hidden="true"></span>
        <span class="filigree-corner tr" aria-hidden="true"></span>
        <span class="filigree-corner bl" aria-hidden="true"></span>
        <span class="filigree-corner br" aria-hidden="true"></span>
        <div class="modal-header">
          <div>
            <div class="modal-title">${getIcon('book')}<span>${this.codexHasRun ? 'Keep Command & Grimoire' : 'Royal Grimoire'}</span></div>
          </div>
          <button type="button" class="modal-close-btn" id="btn-codex-close" aria-label="Close">
            ${getIcon('close')}
          </button>
        </div>
        ${tabsHtml}
        <div class="modal-body">${bodyHtml}</div>
      </div>
    `;

    this.codexBackdrop.querySelector('#btn-codex-close')?.addEventListener('click', () => {
      this.callbacks.onClosePauseMenu();
    });
    this.codexBackdrop.querySelector('#btn-codex-resume')?.addEventListener('click', () => {
      this.callbacks.onClosePauseMenu();
    });
    this.codexBackdrop.querySelector('#btn-codex-restart')?.addEventListener('click', () => {
      this.callbacks.onRestartSeed();
    });
    this.codexBackdrop.querySelector('#btn-codex-title')?.addEventListener('click', () => {
      this.callbacks.onReturnToTitle();
    });

    const debugBtn = this.codexBackdrop.querySelector<HTMLButtonElement>('#btn-send-debug-snapshot');
    debugBtn?.addEventListener('click', () => {
      debugBtn.disabled = true;
      debugBtn.innerHTML = '<span>Sending…</span>';
      this.callbacks
        .onSendDebugSnapshot()
        .then(({ ok, sessionId }) => {
          if (!debugBtn.isConnected) return;
          debugBtn.innerHTML = ok
            ? `${getIcon('check')}<span>Sent (${escapeHtml(sessionId)})</span>`
            : '<span>Send Failed</span>';
          window.setTimeout(() => {
            if (debugBtn.isConnected) {
              debugBtn.disabled = false;
              debugBtn.innerHTML = '<span>Send Log</span>';
            }
          }, 2500);
        })
        .catch(() => {
          if (debugBtn.isConnected) {
            debugBtn.disabled = false;
            debugBtn.innerHTML = '<span>Send Log</span>';
          }
        });
    });

    const copyBtn = this.codexBackdrop.querySelector<HTMLButtonElement>('#btn-copy-seed');
    copyBtn?.addEventListener('click', () => {
      if (!engine) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(engine.seed).catch(() => {});
      }
      copyBtn.innerHTML = `${getIcon('check')}<span>Copied!</span>`;
      window.setTimeout(() => {
        if (copyBtn.isConnected) {
          copyBtn.innerHTML = `${getIcon('copy')}<span>Copy Seed</span>`;
        }
      }, 1500);
    });

    this.codexBackdrop.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        const nextTab = tabBtn.dataset.tab as CodexTab;
        if (nextTab && nextTab !== this.codexTab) {
          this.codexTab = nextTab;
          this.renderCodex(engine);
        }
      });
    });
  }
}
