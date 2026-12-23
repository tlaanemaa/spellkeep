import { BIOMES } from './data/biomes.ts';
import {
  DECREE_BY_ID,
  DECREE_RARITY_WEIGHT,
  DECREES,
  shouldTriggerDecreeDraft,
} from './data/decrees.ts';
import { DIFFICULTIES } from './data/difficulties.ts';
import { ENEMIES } from './data/enemies.ts';
import {
  getFrostNovaDamage,
  getMeteorBurnDps,
  getMeteorDamage,
  getVanguardStats,
  SPELLS,
} from './data/spells.ts';
import {
  findSymbiosisForPair,
  SYMBIOSIS_BY_ID,
  SYMBIOSIS_RANGE,
} from './data/symbiosis.ts';
import { getTowerTierStats, TOWERS } from './data/towers.ts';
import { getWaveDefinition, getWavePreview } from './data/waves.ts';
import { findNearestPathPoint, generateMap, samplePath } from './mapGen.ts';
import { SeededRNG } from './rng.ts';
import {
  CAMPAIGN_WAVES,
  GRID_COLS,
  GRID_ROWS,
  MAX_MANA,
  SAVE_STATE_VERSION,
  SELL_REFUND_RATE,
  type ActiveSymbiosisLink,
  type BiomeConfig,
  type BiomeId,
  type DamageType,
  type DecreeDefinition,
  type DifficultyConfig,
  type DifficultyId,
  type EffectiveTowerStats,
  type EnemyInstance,
  type EnemyType,
  type FloatingText,
  type GamePhase,
  type GridCoord,
  type HazardZone,
  type KnightUnit,
  type MapData,
  type PendingMeteor,
  type Projectile,
  type ProjectileKind,
  type RunStats,
  type ScheduledSpawn,
  type SerializedRunState,
  type SpecialNode,
  type SpellId,
  type SpellRuntimeState,
  type SymbiosisId,
  type SymbiosisPreviewMatch,
  type TargetPriority,
  type TowerBranch,
  type TowerInstance,
  type TowerTierStats,
  type TowerType,
  type UpgradeOption,
  type Vec2,
  type VisualEvent,
  type WavePreview,
} from './types.ts';

const DEFAULT_PREP_DURATION = 14;
const BASE_MANA_REGEN = 2.8;
const BASE_KILL_MANA = 1.5;
const SYMBIOSIS_EVENT_THROTTLE = 0.35;

interface DamageOptions {
  armorPierce?: number;
  critChance?: number;
  critMult?: number;
  isBurn?: boolean;
  isLightning?: boolean;
  isArrow?: boolean;
  isSpell?: boolean;
  isDot?: boolean;
  hasStormfrost?: boolean;
  hasShatterburst?: boolean;
  isTwin?: boolean;
  sourceTowerId?: string | null;
}

function computeStatDeltas(
  type: TowerType,
  prev: TowerTierStats,
  next: TowerTierStats,
): string[] {
  const deltas: string[] = [];

  if (type === 'barracks') {
    if (next.knightCount > prev.knightCount) {
      deltas.push(`+${next.knightCount - prev.knightCount} KNIGHT`);
    }
    if (next.knightHp > prev.knightHp) {
      deltas.push(`+${next.knightHp - prev.knightHp} HP`);
    }
    if (next.knightDamage > prev.knightDamage) {
      deltas.push(`+${Math.round(next.knightDamage - prev.knightDamage)} DMG`);
    }
    if (next.knightArmor > prev.knightArmor + 0.005) {
      deltas.push(`+${Math.round((next.knightArmor - prev.knightArmor) * 100)}% ARM`);
    }
    if (next.knightDodge > prev.knightDodge + 0.005) {
      deltas.push(`+${Math.round((next.knightDodge - prev.knightDodge) * 100)}% DODGE`);
    }
    if (next.knightAuraDps > prev.knightAuraDps) {
      deltas.push(
        prev.knightAuraDps === 0
          ? `${next.knightAuraDps} AURA DPS`
          : `+${next.knightAuraDps - prev.knightAuraDps} AURA`,
      );
    }
    if (next.knightMagicCleave && !prev.knightMagicCleave) {
      deltas.push('MAGIC CLEAVE');
    }
    if (prev.knightRespawnTime - next.knightRespawnTime >= 0.8) {
      deltas.push(`-${(prev.knightRespawnTime - next.knightRespawnTime).toFixed(1)}s RESPAWN`);
    }
    return deltas.slice(0, 4);
  }

  if (type === 'sunforge') {
    if (next.auraAttackSpeedBonus > prev.auraAttackSpeedBonus + 0.005) {
      deltas.push(
        `+${Math.round((next.auraAttackSpeedBonus - prev.auraAttackSpeedBonus) * 100)}% AURA SPD`,
      );
    }
    if (next.auraDamageBonus > prev.auraDamageBonus + 0.005) {
      deltas.push(
        `+${Math.round((next.auraDamageBonus - prev.auraDamageBonus) * 100)}% AURA DMG`,
      );
    }
    if (next.goldPerWave > prev.goldPerWave) {
      deltas.push(`+${next.goldPerWave - prev.goldPerWave}g/WAVE`);
    }
    if (next.killGoldBonus > prev.killGoldBonus + 0.005) {
      deltas.push(`+${Math.round(next.killGoldBonus * 100)}% LOOT`);
    }
    if (next.damage > 0 && prev.damage === 0) {
      deltas.push(`SUNBEAM ${next.damage}`);
    } else if (next.damage > prev.damage) {
      deltas.push(`+${Math.round(next.damage - prev.damage)} BEAM`);
    }
    if (next.multiShot > prev.multiShot) {
      deltas.push('TWIN BEAM');
    }
    return deltas.slice(0, 4);
  }

  if (next.damage > prev.damage) {
    deltas.push(`+${Math.round(next.damage - prev.damage)} DMG`);
  }
  if (next.range > prev.range + 0.04) {
    deltas.push(`+${(next.range - prev.range).toFixed(2).replace(/0$/, '')} RNG`);
  }
  if (prev.fireRate > 0 && next.fireRate > prev.fireRate + 0.01) {
    const pct = Math.round(((next.fireRate - prev.fireRate) / prev.fireRate) * 100);
    if (pct >= 3) deltas.push(`+${pct}% SPD`);
  }
  if (next.multiShot > prev.multiShot) {
    deltas.push(`${next.multiShot + 1}× VOLLEY`);
  }
  if (next.pierceCount > prev.pierceCount) {
    deltas.push(`+${next.pierceCount - prev.pierceCount} PIERCE`);
  }
  if (next.chainTargets > prev.chainTargets) {
    deltas.push(
      prev.chainTargets === 0
        ? `${next.chainTargets}-CHAIN`
        : `+${next.chainTargets - prev.chainTargets} CHAINS`,
    );
  }
  if (next.freezeDuration > prev.freezeDuration) {
    deltas.push(
      prev.freezeDuration === 0
        ? `${next.freezeDuration}s FREEZE`
        : `+${(next.freezeDuration - prev.freezeDuration).toFixed(1)}s FREEZE`,
    );
  }
  if (next.poisonPctHp > prev.poisonPctHp + 0.001) {
    deltas.push(`${(next.poisonPctHp * 100).toFixed(1)}% HP POISON`);
  }
  if (next.armorPierce > prev.armorPierce + 0.05) {
    deltas.push(`${Math.round(next.armorPierce * 100)}% ARM PIERCE`);
  }
  if (next.burnDps > prev.burnDps) {
    deltas.push(
      prev.burnDps === 0
        ? `${next.burnDps} BURN DPS`
        : `+${next.burnDps - prev.burnDps} BURN`,
    );
  }
  if (next.stunDuration > prev.stunDuration) {
    deltas.push(`${next.stunDuration}s STUN`);
  }
  if (next.armorShred > prev.armorShred + 0.04) {
    deltas.push(`${Math.round(next.armorShred * 100)}% SHRED`);
  }
  if (next.magicResistStrip > prev.magicResistStrip + 0.04) {
    deltas.push(`${Math.round(next.magicResistStrip * 100)}% MR STRIP`);
  }
  if (next.warpChance > prev.warpChance + 0.01) {
    deltas.push(`${Math.round(next.warpChance * 100)}% WARP`);
  }
  if (next.rimeAmpBonus > prev.rimeAmpBonus + 0.01) {
    deltas.push(`+${Math.round(next.rimeAmpBonus * 100)}% AMP`);
  }
  if (next.frostZoneDuration > prev.frostZoneDuration) {
    deltas.push('FROST FIELD');
  }
  if (next.critChance > prev.critChance + 0.02) {
    deltas.push(`+${Math.round((next.critChance - prev.critChance) * 100)}% CRIT`);
  }
  if (next.splashRadius > prev.splashRadius + 0.04) {
    deltas.push(`+${(next.splashRadius - prev.splashRadius).toFixed(2).replace(/0$/, '')} AoE`);
  }
  if (next.slowFactor > prev.slowFactor + 0.02) {
    deltas.push(`${Math.round(next.slowFactor * 100)}% SLOW`);
  }
  if (next.markBonus > prev.markBonus + 0.01) {
    deltas.push(`+${Math.round(next.markBonus * 100)}% MARK`);
  }

  return deltas.slice(0, 4);
}

export class GameEngine {
  readonly seed: string;
  readonly biome: BiomeId;
  readonly biomeConfig: BiomeConfig;
  readonly difficulty: DifficultyId;
  readonly difficultyConfig: DifficultyConfig;
  readonly map: MapData;

  private rng: SeededRNG;
  private nextEntityId = 1;

  phase: GamePhase = 'prep';
  endlessMode = false;
  campaignWon = false;

  wave = 0;
  waveElapsed = 0;
  prepTimer = 0;
  totalTime = 0;

  gold: number;
  lives: number;
  maxLives: number;
  mana = 50;
  maxMana = MAX_MANA;
  score = 0;

  towers: TowerInstance[] = [];
  knights: KnightUnit[] = [];
  enemies: EnemyInstance[] = [];
  projectiles: Projectile[] = [];
  hazards: HazardZone[] = [];
  pendingMeteors: PendingMeteor[] = [];
  floatingTexts: FloatingText[] = [];

  spells: Record<SpellId, SpellRuntimeState>;
  decrees: string[] = [];
  pendingDecreeChoices: string[] = [];

  private spawnQueue: ScheduledSpawn[] = [];
  private currentWaveReward = 0;
  private visualEvents: VisualEvent[] = [];

  private activeSymbiosisLinks: ActiveSymbiosisLink[] = [];
  private towerSymbiosisIds: Map<string, Set<SymbiosisId>> = new Map();
  private lastSymbiosisEventTime: Map<string, number> = new Map();

  stats: RunStats;

  constructor(
    seed: string,
    biome: BiomeId = 'emerald',
    difficulty: DifficultyId = 'knight',
  ) {
    this.seed = seed;
    this.biome = biome;
    this.biomeConfig = BIOMES[biome];
    this.difficulty = difficulty;
    this.difficultyConfig = DIFFICULTIES[difficulty];
    this.map = generateMap(seed, biome);
    this.rng = new SeededRNG(`${seed}:sim:${biome}`);

    this.gold = this.difficultyConfig.startingGold;
    this.lives = this.difficultyConfig.startingLives;
    this.maxLives = this.difficultyConfig.startingLives;

    this.stats = {
      totalKills: 0,
      totalGoldEarned: this.difficultyConfig.startingGold,
      totalDamageDealt: 0,
      spellsCast: 0,
      earlyCalls: 0,
      shattersTriggered: 0,
      superconductsTriggered: 0,
      combosTriggered: 0,
      towersBuilt: 0,
    };

    this.spells = {
      meteor: {
        id: 'meteor',
        cooldownRemaining: 0,
        maxCooldown: SPELLS.meteor.cooldown,
        manaCost: SPELLS.meteor.manaCost,
      },
      frostnova: {
        id: 'frostnova',
        cooldownRemaining: 0,
        maxCooldown: SPELLS.frostnova.cooldown,
        manaCost: SPELLS.frostnova.manaCost,
      },
      vanguard: {
        id: 'vanguard',
        cooldownRemaining: 0,
        maxCooldown: SPELLS.vanguard.cooldown,
        manaCost: SPELLS.vanguard.manaCost,
      },
    };
  }

  private allocId(prefix: string): string {
    const id = `${prefix}_${this.nextEntityId}`;
    this.nextEntityId++;
    return id;
  }

  private emit(event: VisualEvent): void {
    this.visualEvents.push(event);
  }

  private emitSymbiosisTrigger(
    id: SymbiosisId,
    x: number,
    y: number,
    targetX?: number,
    targetY?: number,
    label?: string,
  ): void {
    this.stats.combosTriggered++;
    const last = this.lastSymbiosisEventTime.get(id) ?? -10;
    if (this.totalTime - last < SYMBIOSIS_EVENT_THROTTLE) {
      return;
    }
    this.lastSymbiosisEventTime.set(id, this.totalTime);
    const def = SYMBIOSIS_BY_ID[id];
    this.emit({
      type: 'symbiosis_trigger',
      x,
      y,
      targetX,
      targetY,
      color: def.color,
      text: label ?? def.name,
    });
  }

  private addFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale = 1,
    duration = 0.85,
  ): void {
    this.floatingTexts.push({
      id: this.allocId('ft'),
      x,
      y,
      text,
      color,
      life: duration,
      maxLife: duration,
      scale,
    });
    if (this.floatingTexts.length > 60) {
      this.floatingTexts.shift();
    }
  }

  drainVisualEvents(): VisualEvent[] {
    if (this.visualEvents.length === 0) return [];
    const drained = this.visualEvents;
    this.visualEvents = [];
    return drained;
  }

  hasDecree(id: string): boolean {
    return this.decrees.includes(id);
  }

  getActiveDecrees(): DecreeDefinition[] {
    return this.decrees
      .map((id) => DECREE_BY_ID[id])
      .filter((d): d is DecreeDefinition => Boolean(d));
  }

  getPendingDecrees(): DecreeDefinition[] {
    return this.pendingDecreeChoices
      .map((id) => DECREE_BY_ID[id])
      .filter((d): d is DecreeDefinition => Boolean(d));
  }

  // ---------------------------------------------------------------------------
  // Symbiosis System (8 Named Tower Combos)
  // ---------------------------------------------------------------------------

  private recomputeSymbiosisLinks(): void {
    const links: ActiveSymbiosisLink[] = [];
    const idMap = new Map<string, Set<SymbiosisId>>();

    for (const t of this.towers) {
      idMap.set(t.id, new Set());
    }

    for (let i = 0; i < this.towers.length; i++) {
      const a = this.towers[i];
      for (let j = i + 1; j < this.towers.length; j++) {
        const b = this.towers[j];
        const dist = Math.hypot(a.col - b.col, a.row - b.row);
        if (dist > SYMBIOSIS_RANGE) continue;

        const def = findSymbiosisForPair(a.type, b.type);
        if (!def) continue;

        links.push({
          id: def.id,
          towerAId: a.id,
          towerBId: b.id,
          color: def.color,
          name: def.name,
          shortEffect: def.shortEffect,
        });
        idMap.get(a.id)!.add(def.id);
        idMap.get(b.id)!.add(def.id);
      }
    }

    this.activeSymbiosisLinks = links;
    this.towerSymbiosisIds = idMap;
  }

  getActiveSymbiosisLinks(): ActiveSymbiosisLink[] {
    return this.activeSymbiosisLinks;
  }

  getTowerSymbiosis(towerId: string): ActiveSymbiosisLink[] {
    return this.activeSymbiosisLinks.filter(
      (link) => link.towerAId === towerId || link.towerBId === towerId,
    );
  }

  hasTowerSymbiosis(towerId: string, id: SymbiosisId): boolean {
    return this.towerSymbiosisIds.get(towerId)?.has(id) ?? false;
  }

  previewSymbiosisAt(
    type: TowerType,
    col: number,
    row: number,
  ): SymbiosisPreviewMatch[] {
    const matches: SymbiosisPreviewMatch[] = [];
    for (const other of this.towers) {
      if (other.col === col && other.row === row) continue;
      const dist = Math.hypot(other.col - col, other.row - row);
      if (dist > SYMBIOSIS_RANGE) continue;
      const def = findSymbiosisForPair(type, other.type);
      if (!def) continue;
      matches.push({
        def,
        partnerTowerId: other.id,
        partnerCol: other.col,
        partnerRow: other.row,
      });
    }
    return matches;
  }

  // ---------------------------------------------------------------------------
  // Query Helpers for UI & Strategy
  // ---------------------------------------------------------------------------

  getSpecialNode(col: number, row: number): SpecialNode | null {
    return (
      this.map.specialNodes.find((n) => n.col === col && n.row === row) ?? null
    );
  }

  getTowerAt(col: number, row: number): TowerInstance | null {
    return this.towers.find((t) => t.col === col && t.row === row) ?? null;
  }

  getTowerById(id: string): TowerInstance | null {
    return this.towers.find((t) => t.id === id) ?? null;
  }

  canBuild(col: number, row: number): boolean {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return false;
    if (this.map.tiles[row][col] !== 'grass') return false;
    return this.getTowerAt(col, row) === null;
  }

  getCostMultiplier(): number {
    return this.hasDecree('iron_bastion') ? 0.9 : 1.0;
  }

  getBuildCost(type: TowerType): number {
    return Math.round(TOWERS[type].lv1.cost * this.getCostMultiplier());
  }

  getSellRefund(towerId: string): number {
    const t = this.getTowerById(towerId);
    if (!t) return 0;
    return Math.round(t.totalInvestedGold * SELL_REFUND_RATE);
  }

  getUpgradeOptions(towerId: string): UpgradeOption[] {
    const t = this.getTowerById(towerId);
    if (!t || t.level >= 5) return [];
    const mult = this.getCostMultiplier();
    const currentStats = getTowerTierStats(t.type, t.level, t.branch);

    if (t.level === 1) {
      const stats = TOWERS[t.type].lv2;
      const cost = Math.round(stats.cost * mult);
      return [
        {
          targetLevel: 2,
          branch: null,
          cost,
          stats,
          canAfford: this.gold >= cost,
          statDeltas: computeStatDeltas(t.type, currentStats, stats),
        },
      ];
    }

    if (t.level === 2) {
      const stats = TOWERS[t.type].lv3;
      const cost = Math.round(stats.cost * mult);
      return [
        {
          targetLevel: 3,
          branch: null,
          cost,
          stats,
          canAfford: this.gold >= cost,
          statDeltas: computeStatDeltas(t.type, currentStats, stats),
        },
      ];
    }

    if (t.level === 3) {
      const statsA = TOWERS[t.type].lv4A;
      const statsB = TOWERS[t.type].lv4B;
      const costA = Math.round(statsA.cost * mult);
      const costB = Math.round(statsB.cost * mult);
      return [
        {
          targetLevel: 4,
          branch: 'A',
          cost: costA,
          stats: statsA,
          canAfford: this.gold >= costA,
          statDeltas: computeStatDeltas(t.type, currentStats, statsA),
        },
        {
          targetLevel: 4,
          branch: 'B',
          cost: costB,
          stats: statsB,
          canAfford: this.gold >= costB,
          statDeltas: computeStatDeltas(t.type, currentStats, statsB),
        },
      ];
    }

    // Lv4 -> Lv5 Mythic Ascension (automatically ascends current branch)
    const activeBranch: TowerBranch = t.branch === 'B' ? 'B' : 'A';
    const mythicStats = activeBranch === 'B' ? TOWERS[t.type].lv5B : TOWERS[t.type].lv5A;
    const cost = Math.round(mythicStats.cost * mult);
    return [
      {
        targetLevel: 5,
        branch: activeBranch,
        cost,
        stats: mythicStats,
        canAfford: this.gold >= cost,
        isMythic: true,
        statDeltas: computeStatDeltas(t.type, currentStats, mythicStats),
      },
    ];
  }

  getEffectiveSpellCost(spellId: SpellId): number {
    const base = SPELLS[spellId].manaCost;
    return this.hasDecree('spellweave') ? Math.round(base * 0.75) : base;
  }

  getEffectiveSpellCooldown(spellId: SpellId): number {
    const base = SPELLS[spellId].cooldown;
    return this.hasDecree('spellweave') ? base * 0.75 : base;
  }

  getEffectiveTowerStats(tower: TowerInstance): EffectiveTowerStats {
    const base = getTowerTierStats(tower.type, tower.level, tower.branch);
    const buffs: string[] = [];

    let dmgMult = 1.0;
    let speedMult = 1.0;
    let rangeMult = 1.0;
    let critAdd = 0;
    let splashMult = 1.0;
    let armorShredAdd = 0;
    let burnDps = base.burnDps;
    let burnDuration = base.burnDuration;
    let burnRadius = base.burnRadius;
    let chainTargets = base.chainTargets;
    let chainRange = base.chainRange;
    let slowDuration = base.slowDuration;
    let markDuration = base.markDuration;
    let markBonus = base.markBonus;
    let goldPerWave = base.goldPerWave;
    let auraMult = 1.0;

    const blessedMult = this.hasDecree('blessed_ground') ? 1.5 : 1.0;
    if (blessedMult > 1) auraMult = blessedMult;

    // 1. Power Node on this tile
    const node = this.getSpecialNode(tower.col, tower.row);
    if (node) {
      if (node.type === 'leyline') {
        rangeMult += 0.25 * blessedMult;
        speedMult += 0.2 * blessedMult;
        buffs.push('Arcane Leyline');
      } else if (node.type === 'watchrock') {
        dmgMult += 0.25 * blessedMult;
        critAdd += 0.15 * blessedMult;
        buffs.push('Watchrock');
      } else if (node.type === 'wellspring') {
        speedMult += 0.1 * blessedMult;
        buffs.push('Golden Wellspring');
      }
    }

    // 2. Adjacent Sun Forge Auras (8 neighbors; strongest gives 100%, extras give 35%)
    const adjForges: Array<{ spd: number; dmg: number; crit: number }> = [];
    for (const other of this.towers) {
      if (other.id === tower.id || other.type !== 'sunforge') continue;
      if (other.scorchedTimer > 0) continue;
      const dc = Math.abs(other.col - tower.col);
      const dr = Math.abs(other.row - tower.row);
      if (dc <= 1 && dr <= 1) {
        const os = getTowerTierStats(other.type, other.level, other.branch);
        adjForges.push({
          spd: os.auraAttackSpeedBonus * blessedMult,
          dmg: os.auraDamageBonus * blessedMult,
          crit: os.auraCritBonus * blessedMult,
        });
      }
    }
    if (adjForges.length > 0) {
      adjForges.sort((a, b) => b.spd + b.dmg - (a.spd + a.dmg));
      let totalSpd = 0;
      let totalDmg = 0;
      let totalCrit = 0;
      for (let i = 0; i < adjForges.length; i++) {
        const w = i === 0 ? 1.0 : 0.35;
        totalSpd += adjForges[i].spd * w;
        totalDmg += adjForges[i].dmg * w;
        totalCrit += adjForges[i].crit * w;
      }
      speedMult += totalSpd;
      dmgMult += totalDmg;
      critAdd += totalCrit;
      buffs.push('Sun Forge Aura');
    }

    // 3. Royal Decrees
    if (this.hasDecree('runic_overcharge')) {
      speedMult += 0.16;
    }
    if (this.hasDecree('glass_cannon_edict')) {
      dmgMult += 0.32;
    }
    if (this.hasDecree('eagle_eye')) {
      rangeMult += 0.15;
      critAdd += 0.1;
    }
    if (this.hasDecree('brimstone_oil') && tower.type === 'bombard') {
      dmgMult += 0.22;
      if (burnDps <= 0) {
        burnDps = 20;
        burnDuration = 2.5;
        burnRadius = Math.max(1.1, base.splashRadius * 0.9);
      } else {
        burnDps += 14;
      }
    }
    if (this.hasDecree('siege_engineering')) {
      if (tower.type === 'bombard' || tower.type === 'frost') {
        splashMult += 0.28;
      }
      if (tower.type === 'bombard') {
        armorShredAdd += 0.12;
      }
    }
    if (this.hasDecree('arcane_resonance') && markDuration > 0) {
      markBonus += 0.15;
      markDuration += 2.0;
    }
    if (this.hasDecree('frostbite') && slowDuration > 0) {
      slowDuration *= 1.35;
    }
    if (this.hasDecree('chain_reaction') && tower.type === 'arcane') {
      chainTargets = chainTargets > 0 ? chainTargets + 2 : 3;
      chainRange = Math.max(chainRange, 2.2);
    }
    if (this.hasDecree('golden_touch') && tower.type === 'sunforge') {
      goldPerWave += 12;
    }

    // 4. Tower Symbiosis Links
    const symIds = this.towerSymbiosisIds.get(tower.id);
    const symbiosisNames: string[] = [];
    if (symIds && symIds.size > 0) {
      for (const sid of symIds) {
        symbiosisNames.push(SYMBIOSIS_BY_ID[sid].name);
      }

      if (symIds.has('stormfrost')) {
        if (tower.type === 'arcane' && chainTargets > 0) {
          chainTargets += 2;
        }
        if (tower.type === 'frost' && slowDuration > 0) {
          slowDuration *= 1.15;
        }
      }
      if (symIds.has('venomfire') && tower.type === 'watchtower') {
        dmgMult += 0.2;
      }
      if (symIds.has('solar_marksmen') && tower.type === 'watchtower') {
        rangeMult += 0.18;
        critAdd += 0.15;
      }
      if (symIds.has('astral_prism') && tower.type === 'arcane' && markDuration > 0) {
        markBonus += 0.15;
      }
    }

    // 5. Knight stats scaling
    let knightHp = base.knightHp;
    let knightDamage = base.knightDamage;
    let knightRespawnTime = base.knightRespawnTime;
    let knightAttackRate = base.knightAttackRate;

    if (tower.type === 'barracks') {
      knightDamage = base.knightDamage * dmgMult;
      knightAttackRate = base.knightAttackRate * speedMult;
      if (this.hasDecree('vanguard_oath')) {
        knightHp *= 1.35;
        knightDamage *= 1.25;
        knightRespawnTime *= 0.75;
        buffs.push('Vanguard Oath');
      }
      if (symIds?.has('runic_aegis')) {
        knightHp *= 1.35;
      }
      if (symIds?.has('solar_inquisition')) {
        knightDamage *= 1.35;
      }
    }

    return {
      name: base.name,
      shortTag: base.shortTag,
      damage: base.damage * dmgMult,
      range: base.range * rangeMult,
      fireRate: base.fireRate * speedMult,
      damageType: base.damageType,
      splashRadius: base.splashRadius * splashMult,
      critChance: Math.min(0.88, base.critChance + critAdd),
      critMult: base.critMult,
      armorPierce: base.armorPierce,
      multiShot: base.multiShot,
      pierceCount: base.pierceCount,
      slowFactor: base.slowFactor,
      slowDuration,
      freezeDuration: base.freezeDuration,
      freezeCooldown:
        base.freezeCooldown > 0 ? base.freezeCooldown / Math.max(0.5, speedMult) : 0,
      frostZoneDuration: base.frostZoneDuration,
      markDuration,
      markBonus,
      poisonDps: base.poisonDps,
      poisonPctHp: base.poisonPctHp,
      poisonDuration: base.poisonDuration,
      burnDps,
      burnDuration,
      burnRadius: burnRadius * splashMult,
      stunDuration: base.stunDuration,
      armorShred: Math.min(0.65, base.armorShred + armorShredAdd),
      armorShredDuration:
        base.armorShredDuration > 0
          ? base.armorShredDuration
          : armorShredAdd > 0
            ? 4.0
            : 0,
      chainTargets,
      chainRange,
      warpChance: base.warpChance,
      warpDistance: base.warpDistance,
      magicResistStrip: base.magicResistStrip,
      rimeAmpBonus: base.rimeAmpBonus,
      frostbiteDps: base.frostbiteDps,
      knightCount: base.knightCount,
      knightHp: Math.round(knightHp),
      knightDamage,
      knightArmor: base.knightArmor,
      knightAttackRate,
      knightRespawnTime,
      knightDodge: base.knightDodge,
      knightHealRate: base.knightHealRate,
      knightAuraDps: base.knightAuraDps,
      knightMagicCleave: base.knightMagicCleave,
      auraAttackSpeedBonus: base.auraAttackSpeedBonus * auraMult,
      auraDamageBonus: base.auraDamageBonus * auraMult,
      auraCritBonus: base.auraCritBonus * auraMult,
      goldPerWave,
      killGoldBonus: base.killGoldBonus,
      buffs,
      symbiosisNames,
    };
  }

  getNextWavePreview(): WavePreview {
    return getWavePreview(this.wave + 1, this.seed);
  }

  getEarlyCallBonus(): { gold: number; mana: number } {
    if (this.phase !== 'prep' || this.wave === 0 || this.prepTimer <= 0.25) {
      return { gold: 0, mana: 0 };
    }
    const baseGold = Math.max(4, Math.round(this.prepTimer * 1.2) + 4);
    const mult = this.hasDecree('warhorn_bounty') ? 2 : 1;
    const mana = this.hasDecree('warhorn_bounty') ? 22 : 12;
    return { gold: baseGold * mult, mana };
  }

  getValidRallyTiles(towerId: string): GridCoord[] {
    const tower = this.getTowerById(towerId);
    if (!tower || tower.type !== 'barracks') return [];
    const stats = this.getEffectiveTowerStats(tower);
    const cx = tower.col + 0.5;
    const cy = tower.row + 0.5;
    const valid = this.map.pathTiles.filter(
      (pt) => Math.hypot(pt.col + 0.5 - cx, pt.row + 0.5 - cy) <= stats.range + 0.45,
    );
    if (valid.length > 0) return valid;

    let nearest = this.map.pathTiles[0];
    let bestD = Infinity;
    for (const pt of this.map.pathTiles) {
      const d = Math.hypot(pt.col + 0.5 - cx, pt.row + 0.5 - cy);
      if (d < bestD) {
        bestD = d;
        nearest = pt;
      }
    }
    return [nearest];
  }

  // ---------------------------------------------------------------------------
  // Player Actions
  // ---------------------------------------------------------------------------

  buildTower(type: TowerType, col: number, row: number): TowerInstance | null {
    if (this.phase === 'defeat' || this.phase === 'victory') return null;
    if (!this.canBuild(col, row)) return null;
    const cost = this.getBuildCost(type);
    if (this.gold < cost) return null;

    this.gold -= cost;
    const tower: TowerInstance = {
      id: this.allocId('twr'),
      type,
      col,
      row,
      level: 1,
      branch: null,
      targetPriority: 'first',
      totalInvestedGold: cost,
      cooldown: 0,
      specialCooldown: 0,
      aimAngle: 0,
      lastShotTime: -10,
      kills: 0,
      totalDamage: 0,
      scorchedTimer: 0,
      rallyPoint: null,
      rallyTile: null,
    };

    this.towers.push(tower);
    this.stats.towersBuilt++;
    this.recomputeSymbiosisLinks();

    if (type === 'barracks') {
      const valid = this.getValidRallyTiles(tower.id);
      const cx = col + 0.5;
      const cy = row + 0.5;
      let bestTile = valid[0];
      let bestDist = Infinity;
      for (const tile of valid) {
        const d = Math.hypot(tile.col + 0.5 - cx, tile.row + 0.5 - cy);
        if (d < bestDist) {
          bestDist = d;
          bestTile = tile;
        }
      }
      tower.rallyTile = { ...bestTile };
      tower.rallyPoint = { x: bestTile.col + 0.5, y: bestTile.row + 0.5 };
      this.syncBarracksKnights(tower);
    }

    // Resync barracks if a Sun Forge, Arcane, or Frost tower formed a symbiosis or aura
    if (type === 'sunforge' || type === 'arcane' || type === 'frost') {
      this.syncAllBarracksKnights();
    }

    this.emit({
      type: 'tower_build',
      x: col + 0.5,
      y: row + 0.5,
      towerType: type,
      value: cost,
    });
    return tower;
  }

  upgradeTower(towerId: string, branch?: TowerBranch): boolean {
    if (this.phase === 'defeat' || this.phase === 'victory') return false;
    const tower = this.getTowerById(towerId);
    if (!tower || tower.level >= 5) return false;

    const options = this.getUpgradeOptions(towerId);
    let chosen: UpgradeOption | undefined;
    if (tower.level === 3) {
      const targetBranch = branch ?? 'A';
      chosen = options.find((o) => o.branch === targetBranch);
    } else {
      chosen = options[0];
    }
    if (!chosen || !chosen.canAfford) return false;

    this.gold -= chosen.cost;
    tower.totalInvestedGold += chosen.cost;
    tower.level = chosen.targetLevel;
    tower.branch = chosen.branch;

    this.recomputeSymbiosisLinks();

    if (tower.type === 'barracks') {
      this.syncBarracksKnights(tower, true);
    } else if (tower.type === 'sunforge') {
      this.syncAllBarracksKnights();
    }

    this.emit({
      type: 'tower_upgrade',
      x: tower.col + 0.5,
      y: tower.row + 0.5,
      towerType: tower.type,
      value: tower.level,
    });
    return true;
  }

  sellTower(towerId: string): number {
    if (this.phase === 'defeat' || this.phase === 'victory') return 0;
    const idx = this.towers.findIndex((t) => t.id === towerId);
    if (idx === -1) return 0;

    const tower = this.towers[idx];
    const refund = this.getSellRefund(towerId);
    this.gold += refund;
    this.towers.splice(idx, 1);
    this.recomputeSymbiosisLinks();

    if (tower.type === 'barracks') {
      for (const k of this.knights) {
        if (k.towerId === tower.id && k.engagedEnemyId) {
          const enemy = this.enemies.find((e) => e.id === k.engagedEnemyId);
          if (enemy && enemy.engagedKnightId === k.id) {
            enemy.engagedKnightId = null;
          }
        }
      }
      this.knights = this.knights.filter((k) => k.towerId !== tower.id);
    } else if (
      tower.type === 'sunforge' ||
      tower.type === 'arcane' ||
      tower.type === 'frost'
    ) {
      this.syncAllBarracksKnights();
    }

    this.emit({
      type: 'tower_sell',
      x: tower.col + 0.5,
      y: tower.row + 0.5,
      towerType: tower.type,
      value: refund,
    });
    this.addFloatingText(tower.col + 0.5, tower.row + 0.3, `+${refund}g`, '#ffd54f');
    return refund;
  }

  setTargetPriority(towerId: string, priority: TargetPriority): boolean {
    const tower = this.getTowerById(towerId);
    if (!tower) return false;
    tower.targetPriority = priority;
    return true;
  }

  setRallyPoint(towerId: string, col: number, row: number): boolean {
    const tower = this.getTowerById(towerId);
    if (!tower || tower.type !== 'barracks') return false;
    const valid = this.getValidRallyTiles(towerId);
    const match = valid.find((t) => t.col === col && t.row === row);
    if (!match) return false;

    tower.rallyTile = { col, row };
    tower.rallyPoint = { x: col + 0.5, y: row + 0.5 };
    this.updateKnightHomes(tower);
    return true;
  }

  startNextWave(): boolean {
    if (this.phase !== 'prep') return false;

    const bonus = this.getEarlyCallBonus();
    if (bonus.gold > 0 || bonus.mana > 0) {
      this.gold += bonus.gold;
      this.stats.totalGoldEarned += bonus.gold;
      this.mana = Math.min(this.maxMana, this.mana + bonus.mana);
      this.stats.earlyCalls++;
      const px = this.map.portalTile.col + 0.5;
      const py = this.map.portalTile.row + 0.7;
      this.addFloatingText(px, py, `+${bonus.gold}g +${bonus.mana}⚡`, '#ffe082', 1.15, 1.1);
      this.emit({ type: 'gold', x: px, y: py, value: bonus.gold });
    }

    this.wave++;
    this.phase = 'wave';
    this.waveElapsed = 0;
    this.prepTimer = 0;

    const waveDef = getWaveDefinition(this.wave, this.seed);
    this.currentWaveReward = Math.round(
      waveDef.rewardGold * this.difficultyConfig.goldRewardMult,
    );
    this.spawnQueue = [];

    for (const g of waveDef.groups) {
      const elites = Math.min(g.count, g.eliteCount ?? 0);
      const eliteIndices = new Set<number>();
      if (elites > 0 && !ENEMIES[g.enemyType].isBoss) {
        // Deterministically promote squad leaders (spaced cleanly through the squad)
        for (let k = 0; k < elites; k++) {
          const idx = Math.floor((k * g.count) / elites);
          eliteIndices.add(idx);
        }
      }

      for (let i = 0; i < g.count; i++) {
        this.spawnQueue.push({
          enemyType: g.enemyType,
          spawnTime: g.delay + i * g.interval,
          hpScale: g.hpScale,
          speedScale: g.speedScale,
          isElite: eliteIndices.has(i),
        });
      }
    }
    this.spawnQueue.sort((a, b) => a.spawnTime - b.spawnTime);

    this.emit({
      type: 'wave_start',
      x: this.map.portalTile.col + 0.5,
      y: this.map.portalTile.row + 0.5,
      value: this.wave,
      text: waveDef.title,
    });

    return true;
  }

  castSpell(spellId: SpellId, worldX: number, worldY: number): boolean {
    if (this.phase !== 'wave' && this.phase !== 'prep') return false;
    const state = this.spells[spellId];
    const cost = this.getEffectiveSpellCost(spellId);
    if (state.cooldownRemaining > 0 || this.mana < cost) return false;

    const x = Math.max(0.2, Math.min(GRID_COLS - 0.2, worldX));
    const y = Math.max(0.2, Math.min(GRID_ROWS - 0.2, worldY));

    this.mana -= cost;
    const cd = this.getEffectiveSpellCooldown(spellId);
    state.cooldownRemaining = cd;
    state.maxCooldown = cd;
    state.manaCost = cost;
    this.stats.spellsCast++;

    const currentWave = Math.max(1, this.wave);

    if (spellId === 'meteor') {
      const mult = this.hasDecree('glacial_echo') ? 1.45 : 1.0;
      this.pendingMeteors.push({
        id: this.allocId('met'),
        x,
        y,
        radius: SPELLS.meteor.radius,
        delay: 0.45,
        maxDelay: 0.45,
        damage: getMeteorDamage(currentWave) * mult,
        burnDps: getMeteorBurnDps(currentWave),
        burnDuration: 4.0,
        stunDuration: 1.0,
      });
      this.emit({
        type: 'meteor_cast',
        x,
        y,
        radius: SPELLS.meteor.radius,
      });
      return true;
    }

    if (spellId === 'frostnova') {
      const radius = SPELLS.frostnova.radius;
      const freezeDur = 3.2 + (this.hasDecree('glacial_echo') ? 1.4 : 0);
      const dmg = getFrostNovaDamage(currentWave);

      for (const enemy of this.enemies) {
        if (enemy.dead || enemy.reachedGate) continue;
        if (Math.hypot(enemy.x - x, enemy.y - y) <= radius + enemy.radius) {
          const fDur = enemy.isBoss ? freezeDur * 0.5 : freezeDur;
          enemy.freezeTimer = Math.max(enemy.freezeTimer, fDur);
          enemy.slowFactor = Math.max(enemy.slowFactor, 0.42);
          enemy.slowTimer = Math.max(enemy.slowTimer, fDur + 2.5);
          this.applyDamage(enemy, dmg, 'magic', { isSpell: true });
          this.emit({ type: 'freeze', x: enemy.x, y: enemy.y, enemyType: enemy.type });
        }
      }
      this.emit({
        type: 'nova',
        x,
        y,
        radius,
        color: SPELLS.frostnova.color,
      });
      return true;
    }

    if (spellId === 'vanguard') {
      const snap = findNearestPathPoint(this.map, x, y);
      const vStats = getVanguardStats(currentWave);
      const oath = this.hasDecree('vanguard_oath');
      const hp = Math.round(vStats.hp * (oath ? 1.35 : 1));
      const damage = vStats.damage * (oath ? 1.25 : 1);

      const offsets: Vec2[] = [
        { x: -0.22, y: -0.1 },
        { x: 0.22, y: 0.1 },
      ];
      for (const off of offsets) {
        const hx = Math.max(0.25, Math.min(GRID_COLS - 0.25, snap.x + off.x));
        const hy = Math.max(0.25, Math.min(GRID_ROWS - 0.25, snap.y + off.y));
        this.knights.push({
          id: this.allocId('vng'),
          towerId: null,
          isVanguard: true,
          x: hx,
          y: hy,
          homeX: hx,
          homeY: hy,
          hp,
          maxHp: hp,
          damage,
          armor: vStats.armor,
          attackRate: 1.2,
          attackCooldown: 0,
          dodge: 0.12,
          healRate: 0,
          auraDps: 0,
          magicCleave: false,
          runicAegis: false,
          solarInquisition: false,
          frostguard: false,
          engagedEnemyId: null,
          alive: true,
          respawnTimer: 0,
          maxRespawnTime: 0,
          lifetime: vStats.duration,
          maxLifetime: vStats.duration,
          facing: 1,
          attackAnimTimer: 0,
          hitFlashTimer: 0,
        });
      }
      this.emit({
        type: 'spell_vanguard',
        x: snap.x,
        y: snap.y,
        radius: SPELLS.vanguard.radius,
      });
      return true;
    }

    return false;
  }

  chooseDecree(decreeId: string): boolean {
    if (this.phase !== 'decree_draft') return false;
    if (!this.pendingDecreeChoices.includes(decreeId)) return false;
    if (!DECREE_BY_ID[decreeId]) return false;

    this.decrees.push(decreeId);
    this.pendingDecreeChoices = [];

    if (decreeId === 'glass_cannon_edict') {
      this.lives = Math.max(1, this.lives - 4);
    } else if (decreeId === 'bloodstone_tithe') {
      this.gold += 120;
      this.stats.totalGoldEarned += 120;
      this.addFloatingText(4.5, 5.5, '+120g', '#ffd54f', 1.25, 1.2);
    } else if (decreeId === 'iron_bastion') {
      this.lives += 5;
      this.maxLives = Math.max(this.maxLives, this.lives);
      this.addFloatingText(4.5, 11.0, '+5 ❤', '#81c784', 1.25, 1.2);
    } else if (decreeId === 'vanguard_oath' || decreeId === 'blessed_ground') {
      this.syncAllBarracksKnights();
    } else if (decreeId === 'spellweave') {
      for (const id of ['meteor', 'frostnova', 'vanguard'] as SpellId[]) {
        const cd = this.getEffectiveSpellCooldown(id);
        this.spells[id].maxCooldown = cd;
        this.spells[id].manaCost = this.getEffectiveSpellCost(id);
        this.spells[id].cooldownRemaining = Math.min(this.spells[id].cooldownRemaining, cd);
      }
    }

    this.emit({
      type: 'decree_pick',
      x: GRID_COLS / 2,
      y: GRID_ROWS / 2,
      text: DECREE_BY_ID[decreeId].name,
    });

    this.phase = 'prep';
    this.prepTimer = DEFAULT_PREP_DURATION;
    return true;
  }

  continueEndless(): boolean {
    if (this.phase !== 'victory') return false;
    this.endlessMode = true;
    this.phase = 'prep';
    this.prepTimer = DEFAULT_PREP_DURATION;
    return true;
  }

  // ---------------------------------------------------------------------------
  // Simulation Loop
  // ---------------------------------------------------------------------------

  private isHaltedPhase(): boolean {
    return (
      this.phase === 'decree_draft' ||
      this.phase === 'victory' ||
      this.phase === 'defeat'
    );
  }

  update(dt: number): void {
    if (dt <= 0) return;
    if (this.isHaltedPhase()) {
      return;
    }

    let remaining = Math.min(dt, 0.5);
    while (remaining > 0) {
      const step = Math.min(remaining, 0.05);
      this.stepSimulation(step);
      remaining -= step;
      if (this.isHaltedPhase()) {
        break;
      }
    }
  }

  private stepSimulation(dt: number): void {
    this.totalTime += dt;

    for (const id of ['meteor', 'frostnova', 'vanguard'] as SpellId[]) {
      const sp = this.spells[id];
      if (sp.cooldownRemaining > 0) {
        sp.cooldownRemaining = Math.max(0, sp.cooldownRemaining - dt);
      }
      sp.manaCost = this.getEffectiveSpellCost(id);
    }

    for (const ft of this.floatingTexts) {
      ft.life -= dt;
      ft.y -= dt * 0.65;
    }
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);

    if (this.phase === 'prep') {
      this.updateKnights(dt);
      this.updatePendingMeteors(dt);
      this.updateHazards(dt);
      this.updateProjectiles(dt);

      if (this.wave > 0 && this.prepTimer > 0) {
        this.prepTimer -= dt;
        if (this.prepTimer <= 0) {
          this.prepTimer = 0;
          this.startNextWave();
        }
      }
      return;
    }

    this.waveElapsed += dt;

    const manaMult =
      this.biomeConfig.modifiers.manaRegenMult *
      (this.hasDecree('mana_well') ? 1.45 : 1.0);
    this.mana = Math.min(this.maxMana, this.mana + BASE_MANA_REGEN * manaMult * dt);

    // 1. Spawn scheduled enemies
    while (
      this.spawnQueue.length > 0 &&
      this.spawnQueue[0].spawnTime <= this.waveElapsed
    ) {
      const item = this.spawnQueue.shift()!;
      this.spawnEnemy(item.enemyType, item.hpScale, item.speedScale, 0, item.isElite);
    }

    // 2. Pending meteors
    this.updatePendingMeteors(dt);

    // 3. Hazard zones
    this.updateHazards(dt);

    // 4. Update towers
    this.updateTowers(dt);

    // 5. Update projectiles
    this.updateProjectiles(dt);

    // 6. Update knights
    this.updateKnights(dt);

    // 7. Update enemies
    this.updateEnemies(dt);

    // 8. Prune dead / leaked enemies
    this.enemies = this.enemies.filter((e) => !e.dead && !e.reachedGate);

    // 9. Check defeat
    if (this.lives <= 0) {
      this.lives = 0;
      this.phase = 'defeat';
      this.emit({
        type: 'defeat',
        x: this.map.gateTile.col + 0.5,
        y: this.map.gateTile.row + 0.5,
        value: this.wave,
      });
      return;
    }

    // 10. Check wave completion
    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.onWaveCleared();
    }
  }

  private onWaveCleared(): void {
    this.projectiles = [];
    for (const t of this.towers) {
      t.scorchedTimer = 0;
    }

    let waveIncome = this.currentWaveReward;

    for (const t of this.towers) {
      if (t.type === 'sunforge') {
        const eff = this.getEffectiveTowerStats(t);
        waveIncome += eff.goldPerWave;
      }
    }

    const blessedMult = this.hasDecree('blessed_ground') ? 1.5 : 1.0;
    for (const node of this.map.specialNodes) {
      if (node.type !== 'wellspring') continue;
      const active = this.towers.some(
        (t) => Math.abs(t.col - node.col) <= 1 && Math.abs(t.row - node.row) <= 1,
      );
      if (active) {
        const bonus = Math.round(15 * blessedMult);
        waveIncome += bonus;
        this.addFloatingText(node.col + 0.5, node.row + 0.2, `+${bonus}g`, '#ffd54f', 0.95);
      }
    }

    if (this.hasDecree('royal_mint')) {
      const interest = Math.min(75, Math.floor(this.gold * 0.1));
      if (interest > 0) {
        waveIncome += interest;
        this.addFloatingText(4.5, 2.0, `Mint +${interest}g`, '#ffca28', 1.05, 1.1);
      }
    }

    this.gold += waveIncome;
    this.stats.totalGoldEarned += waveIncome;
    this.score += Math.round((this.wave * 60 + this.lives * 5) * this.difficultyConfig.scoreMult);

    this.emit({
      type: 'wave_clear',
      x: GRID_COLS / 2,
      y: GRID_ROWS / 2,
      value: this.wave,
      text: `+${waveIncome}g`,
    });

    if (this.wave === CAMPAIGN_WAVES && !this.endlessMode) {
      this.campaignWon = true;
      this.phase = 'victory';
      this.score += Math.round((1500 + this.lives * 50) * this.difficultyConfig.scoreMult);
      this.emit({
        type: 'victory',
        x: GRID_COLS / 2,
        y: GRID_ROWS / 2,
        value: this.score,
      });
      return;
    }

    if (shouldTriggerDecreeDraft(this.wave)) {
      const choices = this.rollDecreeChoices(3);
      if (choices.length > 0) {
        this.pendingDecreeChoices = choices;
        this.phase = 'decree_draft';
        return;
      }
    }

    this.phase = 'prep';
    this.prepTimer = DEFAULT_PREP_DURATION;
  }

  private rollDecreeChoices(count: number): string[] {
    const owned = new Set(this.decrees);
    const available = DECREES.filter((d) => !owned.has(d.id));
    if (available.length === 0) return [];

    const picked: string[] = [];
    const pool = available.slice();

    for (let i = 0; i < count && pool.length > 0; i++) {
      let totalWeight = 0;
      for (const d of pool) {
        totalWeight += DECREE_RARITY_WEIGHT[d.rarity];
      }
      let roll = this.rng.range(0, totalWeight);
      let chosenIdx = pool.length - 1;
      for (let j = 0; j < pool.length; j++) {
        roll -= DECREE_RARITY_WEIGHT[pool[j].rarity];
        if (roll <= 0) {
          chosenIdx = j;
          break;
        }
      }
      picked.push(pool[chosenIdx].id);
      pool.splice(chosenIdx, 1);
    }

    return picked;
  }

  // ---------------------------------------------------------------------------
  // Spawning & Enemies
  // ---------------------------------------------------------------------------

  spawnEnemy(
    type: EnemyType,
    hpScale = 1,
    speedScale = 1,
    startDist = 0,
    isElite = false,
  ): EnemyInstance {
    const def = ENEMIES[type];
    const sample = samplePath(this.map, startDist);
    const laneOffset = def.isBoss ? 0 : this.rng.range(-0.16, 0.16);
    const nx = -Math.sin(sample.angle) * laneOffset;
    const ny = Math.cos(sample.angle) * laneOffset;

    const eliteChampion = isElite && !def.isBoss;
    const baseHp = def.hp * hpScale * this.difficultyConfig.enemyHpMult;
    const hp = Math.round(eliteChampion ? baseHp * 1.75 : baseHp);
    const armor = eliteChampion ? Math.min(0.75, def.armor + 0.1) : def.armor;
    const magicResist = eliteChampion ? Math.min(0.75, def.magicResist + 0.1) : def.magicResist;
    const goldReward = eliteChampion ? Math.round(def.goldReward * 2) : def.goldReward;
    const scoreValue = eliteChampion ? Math.round(def.scoreValue * 2) : def.scoreValue;
    const livesCost = eliteChampion ? Math.max(2, def.livesCost) : def.livesCost;
    const radius = eliteChampion ? def.radius * 1.12 : def.radius;

    const enemy: EnemyInstance = {
      id: this.allocId('enm'),
      type,
      hp,
      maxHp: hp,
      baseSpeed:
        def.speed *
        speedScale *
        this.biomeConfig.modifiers.enemySpeedMult *
        this.difficultyConfig.enemySpeedMult,
      armor,
      magicResist,
      evasion: def.evasion,
      goldReward,
      scoreValue,
      livesCost,
      isFlying: def.isFlying,
      isBoss: def.isBoss,
      isElite: eliteChampion,
      radius,
      dist: startDist,
      x: sample.x + nx,
      y: sample.y + ny,
      angle: sample.angle,
      laneOffset,
      slowFactor: 0,
      slowTimer: 0,
      freezeTimer: 0,
      markTimer: 0,
      markBonus: 0,
      markSpread: false,
      poisonTimer: 0,
      poisonDps: 0,
      poisonStacks: 0,
      burnTimer: 0,
      burnDps: 0,
      frostbiteTimer: 0,
      frostbiteDps: 0,
      rimeAmpTimer: 0,
      rimeAmpBonus: 0,
      frostguardTimer: 0,
      armorShred: 0,
      armorShredTimer: 0,
      armorBuffAmount: 0,
      armorBuffTimer: 0,
      mrStrip: 0,
      mrStripTimer: 0,
      stunTimer: 0,
      speedBuffTimer: 0,
      speedBuffFactor: 0,
      abilityTimer: def.abilityCooldown > 0 ? def.abilityCooldown * 0.65 : 0,
      hitFlashTimer: 0,
      engagedKnightId: null,
      meleeCooldown: 0,
      dead: false,
      reachedGate: false,
    };

    this.enemies.push(enemy);
    return enemy;
  }

  private updateEnemies(dt: number): void {
    const dotMult = this.hasDecree('alchemists_ledger') ? 1.45 : 1.0;
    const eternalFrostbite = this.hasDecree('frostbite');

    const currentEnemies = this.enemies.slice();

    for (const enemy of currentEnemies) {
      if (enemy.dead || enemy.reachedGate) continue;

      // Decay status timers
      if (enemy.hitFlashTimer > 0) enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
      if (enemy.freezeTimer > 0) enemy.freezeTimer = Math.max(0, enemy.freezeTimer - dt);
      if (enemy.stunTimer > 0) enemy.stunTimer = Math.max(0, enemy.stunTimer - dt);
      if (enemy.slowTimer > 0) {
        enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
        if (enemy.slowTimer <= 0) enemy.slowFactor = 0;
      }
      if (enemy.markTimer > 0) {
        enemy.markTimer = Math.max(0, enemy.markTimer - dt);
        if (enemy.markTimer <= 0) {
          enemy.markBonus = 0;
          enemy.markSpread = false;
        }
      }
      if (enemy.rimeAmpTimer > 0) {
        enemy.rimeAmpTimer = Math.max(0, enemy.rimeAmpTimer - dt);
        if (enemy.rimeAmpTimer <= 0) enemy.rimeAmpBonus = 0;
      }
      if (enemy.frostguardTimer > 0) {
        enemy.frostguardTimer = Math.max(0, enemy.frostguardTimer - dt);
      }
      if (enemy.armorShredTimer > 0) {
        enemy.armorShredTimer = Math.max(0, enemy.armorShredTimer - dt);
        if (enemy.armorShredTimer <= 0) enemy.armorShred = 0;
      }
      if (enemy.armorBuffTimer > 0) {
        enemy.armorBuffTimer = Math.max(0, enemy.armorBuffTimer - dt);
        if (enemy.armorBuffTimer <= 0) enemy.armorBuffAmount = 0;
      }
      if (enemy.mrStripTimer > 0) {
        enemy.mrStripTimer = Math.max(0, enemy.mrStripTimer - dt);
        if (enemy.mrStripTimer <= 0) enemy.mrStrip = 0;
      }
      if (enemy.speedBuffTimer > 0) {
        enemy.speedBuffTimer = Math.max(0, enemy.speedBuffTimer - dt);
        if (enemy.speedBuffTimer <= 0) enemy.speedBuffFactor = 0;
      }

      // Poison DoT (true damage)
      if (enemy.poisonTimer > 0) {
        enemy.poisonTimer = Math.max(0, enemy.poisonTimer - dt);
        this.applyDamage(enemy, enemy.poisonDps * dotMult * dt, 'true', { isDot: true });
        if (enemy.poisonTimer <= 0) {
          enemy.poisonDps = 0;
          enemy.poisonStacks = 0;
        }
        if (enemy.dead) continue;
      }

      // Burn DoT (Venomfire Watchtower ignite / Solar Inquisition burn)
      if (enemy.burnTimer > 0) {
        enemy.burnTimer = Math.max(0, enemy.burnTimer - dt);
        this.applyDamage(enemy, enemy.burnDps * dotMult * dt, 'magic', {
          isBurn: true,
          isDot: true,
        });
        if (enemy.burnTimer <= 0) {
          enemy.burnDps = 0;
        }
        if (enemy.dead) continue;
      }

      // Frostbite DoT
      let fbDps = 0;
      if (enemy.frostbiteTimer > 0) {
        enemy.frostbiteTimer = Math.max(0, enemy.frostbiteTimer - dt);
        fbDps += enemy.frostbiteDps;
        if (enemy.frostbiteTimer <= 0) enemy.frostbiteDps = 0;
      }
      if (eternalFrostbite && (enemy.slowTimer > 0 || enemy.freezeTimer > 0)) {
        fbDps += 16;
      }
      if (fbDps > 0) {
        this.applyDamage(enemy, fbDps * dotMult * dt, 'magic', { isDot: true });
        if (enemy.dead) continue;
      }

      // Special enemy & boss abilities
      const def = ENEMIES[enemy.type];
      if (def.abilityCooldown > 0 && enemy.freezeTimer <= 0 && enemy.stunTimer <= 0) {
        enemy.abilityTimer -= dt;
        if (enemy.abilityTimer <= 0) {
          enemy.abilityTimer = def.abilityCooldown;
          this.triggerEnemyAbility(enemy);
        }
      }

      // Verify engagement integrity
      let engagedKnight: KnightUnit | null = null;
      if (enemy.engagedKnightId) {
        engagedKnight =
          this.knights.find(
            (k) => k.id === enemy.engagedKnightId && k.alive && k.engagedEnemyId === enemy.id,
          ) ?? null;
        if (!engagedKnight) {
          enemy.engagedKnightId = null;
        }
      }

      if (engagedKnight) {
        if (enemy.freezeTimer <= 0 && enemy.stunTimer <= 0 && def.meleeDamage > 0) {
          enemy.meleeCooldown -= dt;
          if (enemy.meleeCooldown <= 0) {
            enemy.meleeCooldown = 1 / Math.max(0.2, def.meleeAttackRate);
            const dmg = enemy.isElite ? def.meleeDamage * 1.25 : def.meleeDamage;
            this.enemyStrikeKnight(enemy, engagedKnight, dmg);
          }
        }
        continue;
      }

      if (enemy.freezeTimer > 0 || enemy.stunTimer > 0) {
        continue;
      }

      const maxSlow = enemy.isBoss ? 0.32 : 0.75;
      const speedMult =
        (1 - Math.min(maxSlow, enemy.slowFactor)) * (1 + enemy.speedBuffFactor);
      const speed = Math.max(0.12, enemy.baseSpeed * speedMult);
      enemy.dist += speed * dt;

      if (enemy.dist >= this.map.totalPathLength) {
        enemy.reachedGate = true;
        this.lives = Math.max(0, this.lives - enemy.livesCost);
        this.emit({
          type: 'life_lost',
          x: this.map.gateTile.col + 0.5,
          y: this.map.gateTile.row + 0.5,
          value: enemy.livesCost,
          enemyType: enemy.type,
        });
        this.addFloatingText(
          this.map.gateTile.col + 0.5,
          this.map.gateTile.row + 0.2,
          `-${enemy.livesCost} ❤`,
          '#ff5252',
          1.2,
          1.1,
        );
        continue;
      }

      const sample = samplePath(this.map, enemy.dist);
      enemy.angle = sample.angle;
      const nx = -Math.sin(sample.angle) * enemy.laneOffset;
      const ny = Math.cos(sample.angle) * enemy.laneOffset;
      enemy.x = sample.x + nx;
      enemy.y = sample.y + ny;
    }
  }

  private triggerEnemyAbility(enemy: EnemyInstance): void {
    if (enemy.type === 'acolyte') {
      const injured = this.enemies
        .filter(
          (e) =>
            !e.dead &&
            !e.reachedGate &&
            e.hp < e.maxHp &&
            Math.hypot(e.x - enemy.x, e.y - enemy.y) <= 2.1,
        )
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
        .slice(0, 4);

      if (injured.length > 0) {
        for (const ally of injured) {
          const heal = Math.min(ally.isBoss ? 190 : ally.maxHp * 0.22, ally.maxHp - ally.hp);
          if (heal > 0) {
            ally.hp += heal;
            this.emit({ type: 'heal', x: ally.x, y: ally.y, value: Math.round(heal) });
          }
        }
      }
      return;
    }

    if (enemy.type === 'boss_gruk') {
      // Stronger Warcry: +42% speed & +15% armor buff for 3.5s
      for (const ally of this.enemies) {
        if (ally.dead || ally.reachedGate) continue;
        if (Math.hypot(ally.x - enemy.x, ally.y - enemy.y) <= 3.5) {
          ally.speedBuffFactor = Math.max(ally.speedBuffFactor, 0.42);
          ally.speedBuffTimer = Math.max(ally.speedBuffTimer, 3.5);
          ally.armorBuffAmount = Math.max(ally.armorBuffAmount, 0.15);
          ally.armorBuffTimer = Math.max(ally.armorBuffTimer, 3.5);
        }
      }
      this.emit({
        type: 'boss_roar',
        x: enemy.x,
        y: enemy.y,
        radius: 3.5,
        text: 'WARCRY!',
        enemyType: enemy.type,
      });
      return;
    }

    if (enemy.type === 'boss_malakor') {
      // Summon 3 tougher armored Skeleton minions faster
      const hpScale = Math.max(1.45, (enemy.maxHp / (ENEMIES.boss_malakor.hp * this.difficultyConfig.enemyHpMult)) * 1.45);
      const offsets = [-0.5, 0.1, 0.6];
      for (const off of offsets) {
        const d = Math.max(0.2, Math.min(this.map.totalPathLength - 1, enemy.dist + off));
        const skel = this.spawnEnemy('skeleton', hpScale, 1.05, d);
        skel.armor = Math.max(skel.armor, 0.25);
      }
      this.emit({
        type: 'boss_roar',
        x: enemy.x,
        y: enemy.y,
        radius: 2.6,
        text: 'ARISE!',
        enemyType: enemy.type,
      });
      return;
    }

    if (enemy.type === 'boss_ignis') {
      // Fire breath: scorch up to 2 nearest active towers within 4.0 tiles for 3.6s
      const candidates = this.towers
        .filter((t) => t.scorchedTimer <= 0)
        .map((t) => ({
          tower: t,
          dist: Math.hypot(t.col + 0.5 - enemy.x, t.row + 0.5 - enemy.y),
        }))
        .filter((item) => item.dist <= 4.0)
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 2);

      for (const { tower: targetTower } of candidates) {
        targetTower.scorchedTimer = 3.6;
        this.emit({
          type: 'scorch',
          x: enemy.x,
          y: enemy.y,
          targetX: targetTower.col + 0.5,
          targetY: targetTower.row + 0.5,
          enemyType: enemy.type,
        });
        this.addFloatingText(
          targetTower.col + 0.5,
          targetTower.row + 0.2,
          'SCORCHED!',
          '#ff7043',
          0.95,
          1.0,
        );
      }
      this.emit({
        type: 'boss_roar',
        x: enemy.x,
        y: enemy.y,
        radius: 3.4,
        text: 'INFERNO!',
        enemyType: enemy.type,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Combat & Damage Resolution
  // ---------------------------------------------------------------------------

  applyDamage(
    enemy: EnemyInstance,
    rawAmount: number,
    damageType: DamageType,
    opts: DamageOptions = {},
  ): number {
    if (enemy.dead || enemy.reachedGate || rawAmount <= 0) return 0;

    // Physical evasion check
    if (
      damageType === 'physical' &&
      !opts.isSpell &&
      !opts.isDot &&
      enemy.evasion > 0 &&
      enemy.freezeTimer <= 0 &&
      enemy.stunTimer <= 0
    ) {
      if (this.rng.chance(enemy.evasion)) {
        this.addFloatingText(enemy.x, enemy.y - 0.25, 'DODGE', '#b3e5fc', 0.8, 0.55);
        return 0;
      }
    }

    let amount = rawAmount;
    let isCrit = false;

    // Critical Hit
    if (!opts.isDot && opts.critChance && opts.critChance > 0) {
      if (this.rng.chance(opts.critChance)) {
        isCrit = true;
        amount *= opts.critMult ?? 1.75;
      }
    }

    // Armor & Magic Resist mitigation
    if (damageType === 'physical') {
      const armorBonus = 1 + this.biomeConfig.modifiers.armorEffectivenessBonus;
      const baseArmor =
        Math.max(0, enemy.armor + enemy.armorBuffAmount - enemy.armorShred) * armorBonus;
      const effArmor = Math.max(0, Math.min(0.85, baseArmor * (1 - (opts.armorPierce ?? 0))));
      amount *= 1 - effArmor;
    } else if (damageType === 'magic') {
      const effMR = Math.max(0, Math.min(0.85, enemy.magicResist - enemy.mrStrip));
      amount *= 1 - effMR;
    }

    // Synergy 1: Arcane Mark (+20%..+55% from all sources)
    if (enemy.markTimer > 0 && enemy.markBonus > 0) {
      amount *= 1 + enemy.markBonus;
    }

    // Symbiosis: Frostguard Wall (+20% extra damage from all towers while engaged by Frostguard knights)
    if (enemy.frostguardTimer > 0 && opts.sourceTowerId) {
      amount *= 1.2;
    }

    // Synergy 2: Shatter (+50% physical vs Frozen; +75% Shatterburst; +35% more with Shatterglass Arrows)
    let isShatter = false;
    if (damageType === 'physical' && !opts.isDot && enemy.freezeTimer > 0) {
      isShatter = true;
      const baseShatter = opts.hasShatterburst ? 1.75 : 1.5;
      const decreeBonus = this.hasDecree('shatterglass_arrows') ? 0.35 : 0;
      amount *= baseShatter + decreeBonus;
      this.stats.shattersTriggered++;
      this.emit({ type: 'shatter', x: enemy.x, y: enemy.y, value: Math.round(amount) });
    } else if (
      opts.isArrow &&
      this.hasDecree('shatterglass_arrows') &&
      enemy.slowTimer > 0
    ) {
      amount *= 1.25;
    }

    // Synergy 3: Superconduct & Stormfrost Conduit (+45% Cryo-Lightning on Chilled/Frozen)
    let isSuperconduct = false;
    const isChilledOrFrozen = enemy.slowTimer > 0 || enemy.freezeTimer > 0;
    if (isChilledOrFrozen && (opts.isLightning || opts.hasStormfrost)) {
      if (opts.isLightning) {
        isSuperconduct = true;
        const baseSuper = this.hasDecree('chain_reaction') ? 1.7 : 1.35;
        const stormBonus = opts.hasStormfrost ? 0.45 : 0;
        amount *= baseSuper + stormBonus;
        this.stats.superconductsTriggered++;
        this.emit({ type: 'superconduct', x: enemy.x, y: enemy.y, value: Math.round(amount) });
      } else if (opts.hasStormfrost) {
        amount *= 1.45;
      }
      if (opts.hasStormfrost) {
        this.emitSymbiosisTrigger('stormfrost', enemy.x, enemy.y, undefined, undefined, 'STORMFROST!');
      }
    }

    // Synergy 4: Rime Conduit (+26%..+40% magic/burn damage on chilled foes)
    if ((damageType === 'magic' || opts.isBurn) && enemy.rimeAmpTimer > 0) {
      amount *= 1 + enemy.rimeAmpBonus;
    }

    // Dragonbane Charter (+35% vs Bosses, Elites, Flying)
    if (
      this.hasDecree('dragonbane') &&
      (enemy.isBoss || enemy.isElite || ENEMIES[enemy.type].isElite || enemy.isFlying)
    ) {
      amount *= 1.35;
    }

    // Symbiosis: Solar Marksmen — Watchtower Crits forge +2 bonus gold (0.75s forge cadence per tower)
    if (
      isCrit &&
      !opts.isTwin &&
      opts.sourceTowerId &&
      this.hasTowerSymbiosis(opts.sourceTowerId, 'solar_marksmen')
    ) {
      const src = this.getTowerById(opts.sourceTowerId);
      if (src && src.type === 'watchtower' && this.totalTime >= (src.solarGoldReadyAt ?? -1)) {
        src.solarGoldReadyAt = this.totalTime + 0.75;
        this.gold += 2;
        this.stats.totalGoldEarned += 2;
        this.emitSymbiosisTrigger(
          'solar_marksmen',
          src.col + 0.5,
          src.row + 0.5,
          enemy.x,
          enemy.y,
          '+2g CRIT',
        );
        this.addFloatingText(enemy.x, enemy.y - 0.35, '+2g', '#fde047', 0.85, 0.65);
      }
    }

    const dealt = Math.min(enemy.hp, amount);
    enemy.hp -= dealt;
    this.stats.totalDamageDealt += dealt;

    if (!opts.isDot) {
      enemy.hitFlashTimer = 0.1;
      if (isCrit) {
        this.emit({ type: 'crit', x: enemy.x, y: enemy.y, value: Math.round(amount) });
      } else if (!isShatter && !isSuperconduct) {
        this.emit({ type: 'hit', x: enemy.x, y: enemy.y, value: Math.round(amount) });
      }
    }

    if (opts.sourceTowerId) {
      const tower = this.getTowerById(opts.sourceTowerId);
      if (tower) tower.totalDamage += dealt;
    }

    if (enemy.hp <= 0) {
      this.handleEnemyDeath(enemy, opts.sourceTowerId ?? null);
    }

    return dealt;
  }

  private handleEnemyDeath(enemy: EnemyInstance, killerTowerId: string | null): void {
    if (enemy.dead) return;
    enemy.dead = true;
    enemy.hp = 0;

    if (enemy.engagedKnightId) {
      const k = this.knights.find((kn) => kn.id === enemy.engagedKnightId);
      if (k && k.engagedEnemyId === enemy.id) {
        k.engagedEnemyId = null;
      }
      enemy.engagedKnightId = null;
    }

    this.stats.totalKills++;
    this.score += Math.round(enemy.scoreValue * this.difficultyConfig.scoreMult);

    if (killerTowerId) {
      const killer = this.getTowerById(killerTowerId);
      if (killer) killer.kills++;
    }

    // Symbiosis: Astral Prism — dying while Marked spreads Arcane Mark to 1 nearby foe!
    if (enemy.markTimer > 0 && enemy.markSpread) {
      let bestTarget: EnemyInstance | null = null;
      let bestScore = Infinity;
      for (const other of this.enemies) {
        if (other.dead || other.reachedGate || other.id === enemy.id) continue;
        const d = Math.hypot(other.x - enemy.x, other.y - enemy.y);
        if (d <= 2.6) {
          // Prefer unmarked enemies, then closest
          const score = d + (other.markTimer > 0 ? 5 : 0);
          if (score < bestScore) {
            bestScore = score;
            bestTarget = other;
          }
        }
      }
      if (bestTarget) {
        bestTarget.markTimer = Math.max(bestTarget.markTimer, 3.8);
        bestTarget.markBonus = Math.max(bestTarget.markBonus, enemy.markBonus);
        bestTarget.markSpread = true;
        this.emitSymbiosisTrigger(
          'astral_prism',
          enemy.x,
          enemy.y,
          bestTarget.x,
          bestTarget.y,
          'PRISM SPREAD',
        );
      }
    }

    // Symbiosis: Solar Inquisition — nearby Barracks knights heal 8% Max HP on enemy death!
    for (const k of this.knights) {
      if (!k.alive || !k.solarInquisition) continue;
      if (Math.hypot(k.x - enemy.x, k.y - enemy.y) <= 2.5) {
        const heal = k.maxHp * 0.08;
        if (k.hp < k.maxHp) {
          k.hp = Math.min(k.maxHp, k.hp + heal);
          this.emitSymbiosisTrigger('solar_inquisition', enemy.x, enemy.y, k.x, k.y, '+8% HEAL');
        }
      }
    }

    // Gold calculation (Royal Treasury / Imperial Mint + Golden Touch + Difficulty + Bloodstone Tithe)
    let goldMult = this.difficultyConfig.goldRewardMult;
    if (this.hasDecree('golden_touch')) {
      goldMult += 0.18;
    }
    let treasuryBonus = 0;
    for (const t of this.towers) {
      if (t.type === 'sunforge' && t.level >= 4 && t.branch === 'B') {
        const eff = this.getEffectiveTowerStats(t);
        if (Math.hypot(t.col + 0.5 - enemy.x, t.row + 0.5 - enemy.y) <= eff.range) {
          treasuryBonus = Math.max(treasuryBonus, eff.killGoldBonus);
        }
      }
    }
    goldMult += treasuryBonus;

    let reward = Math.max(1, Math.round(enemy.goldReward * goldMult));
    if (
      this.hasDecree('bloodstone_tithe') &&
      (enemy.isBoss || enemy.isElite || ENEMIES[enemy.type].isElite)
    ) {
      reward += 2;
    }

    this.gold += reward;
    this.stats.totalGoldEarned += reward;

    const killMana = BASE_KILL_MANA + (this.hasDecree('mana_well') ? 1.0 : 0);
    this.mana = Math.min(this.maxMana, this.mana + killMana);

    this.emit({
      type: 'kill',
      x: enemy.x,
      y: enemy.y,
      value: reward,
      enemyType: enemy.type,
    });
    if (reward >= 10 || enemy.isBoss || enemy.isElite) {
      this.addFloatingText(
        enemy.x,
        enemy.y - 0.2,
        `+${reward}g`,
        enemy.isElite ? '#ffecb3' : '#ffd54f',
        enemy.isBoss ? 1.3 : 0.92,
        0.75,
      );
    }

    // Death triggers: Plague Slime -> 3 Mini-Slimes; Siege Ram -> 4 Goblins
    if (enemy.type === 'slime') {
      const hpScale = Math.max(
        0.85,
        enemy.maxHp / (ENEMIES.slime.hp * this.difficultyConfig.enemyHpMult * (enemy.isElite ? 1.75 : 1)),
      );
      for (const off of [-0.35, 0, 0.35]) {
        const d = Math.max(0.1, Math.min(this.map.totalPathLength - 0.5, enemy.dist + off));
        this.spawnEnemy('minislime', hpScale, 1.0, d);
      }
    } else if (enemy.type === 'ram') {
      const hpScale = Math.max(
        1.0,
        enemy.maxHp / (ENEMIES.ram.hp * this.difficultyConfig.enemyHpMult * (enemy.isElite ? 1.75 : 1)),
      );
      for (const off of [-0.45, -0.15, 0.15, 0.45]) {
        const d = Math.max(0.1, Math.min(this.map.totalPathLength - 0.5, enemy.dist + off));
        this.spawnEnemy('goblin', hpScale, 1.05, d);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Towers, Projectiles & Chain Lightning
  // ---------------------------------------------------------------------------

  private updateTowers(dt: number): void {
    for (const tower of this.towers) {
      if (tower.scorchedTimer > 0) {
        tower.scorchedTimer = Math.max(0, tower.scorchedTimer - dt);
        continue;
      }

      const stats = this.getEffectiveTowerStats(tower);

      // Periodic Glacier Sanctum / Absolute Zero Monolith Deep-Freeze Nova (Frost Lv4A / Lv5A)
      if (stats.freezeDuration > 0 && stats.freezeCooldown > 0) {
        tower.specialCooldown = Math.max(0, tower.specialCooldown - dt);
        if (tower.specialCooldown <= 0) {
          const cx = tower.col + 0.5;
          const cy = tower.row + 0.5;
          const targets = this.enemies.filter(
            (e) => !e.dead && !e.reachedGate && Math.hypot(e.x - cx, e.y - cy) <= stats.range,
          );
          if (targets.length > 0) {
            tower.specialCooldown = stats.freezeCooldown;
            for (const target of targets) {
              const fDur = target.isBoss ? stats.freezeDuration * 0.45 : stats.freezeDuration;
              target.freezeTimer = Math.max(target.freezeTimer, fDur);
              target.slowFactor = Math.max(target.slowFactor, stats.slowFactor);
              target.slowTimer = Math.max(target.slowTimer, stats.slowDuration + fDur);
              this.applyDamage(target, stats.damage * 0.75, 'magic', {
                sourceTowerId: tower.id,
              });
              this.emit({ type: 'freeze', x: target.x, y: target.y, enemyType: target.type });
            }
            if (stats.frostZoneDuration > 0) {
              const first = targets[0];
              this.hazards.push({
                id: this.allocId('hzd'),
                kind: 'frost_zone',
                x: first.x,
                y: first.y,
                radius: 1.6,
                dps: 0,
                remaining: stats.frostZoneDuration,
                duration: stats.frostZoneDuration,
                sourceTowerId: tower.id,
                slowFactor: stats.slowFactor,
              });
              if (this.hazards.length > 26) this.hazards.shift();
            }
            this.emit({
              type: 'nova',
              x: cx,
              y: cy,
              radius: stats.range,
              color: '#80deea',
            });
          }
        }
      }

      if (stats.fireRate <= 0 || stats.damage <= 0) continue;

      tower.cooldown = Math.max(0, tower.cooldown - dt);
      if (tower.cooldown > 0) continue;

      const target = this.selectTarget(tower, stats.range);
      if (!target) continue;

      tower.cooldown = 1 / stats.fireRate;
      tower.lastShotTime = this.totalTime;
      const cx = tower.col + 0.5;
      const cy = tower.row + 0.5;
      tower.aimAngle = Math.atan2(target.y - cy, target.x - cx);

      this.fireTower(tower, stats, target, false);

      // Lv5 Mythic Multi-Shot (Sylvan Grandmasters twin arrows / Solstice Citadel twin sunbeams)
      if (stats.multiShot > 0) {
        const excludeIds = new Set<string>([target.id]);
        for (let m = 0; m < stats.multiShot; m++) {
          const extraTarget = this.selectTarget(tower, stats.range, excludeIds) ?? target;
          excludeIds.add(extraTarget.id);
          this.fireTower(tower, stats, extraTarget, false);
        }
      }

      // Twin Bolts decree: 35% chance for Watchtowers & Arcane Spires to fire a bonus 75% shot
      if (
        this.hasDecree('twin_bolts') &&
        (tower.type === 'watchtower' || tower.type === 'arcane') &&
        this.rng.chance(0.35)
      ) {
        const alt = this.selectTarget(tower, stats.range, new Set([target.id])) ?? target;
        this.fireTower(tower, stats, alt, true);
      }
    }
  }

  private selectTarget(
    tower: TowerInstance,
    range: number,
    excludeEnemyIds?: Set<string> | string,
  ): EnemyInstance | null {
    const cx = tower.col + 0.5;
    const cy = tower.row + 0.5;
    let best: EnemyInstance | null = null;
    let bestScore = -Infinity;

    for (const e of this.enemies) {
      if (e.dead || e.reachedGate) continue;
      if (typeof excludeEnemyIds === 'string' && e.id === excludeEnemyIds) continue;
      if (excludeEnemyIds instanceof Set && excludeEnemyIds.has(e.id)) continue;

      const dist = Math.hypot(e.x - cx, e.y - cy);
      if (dist > range + e.radius * 0.5) continue;

      let score: number;
      switch (tower.targetPriority) {
        case 'first':
          score = e.dist;
          break;
        case 'strong':
          score = e.hp + (e.isBoss ? 100000 : 0) + (e.isElite ? 15000 : 0);
          break;
        case 'close':
          score = -dist;
          break;
        case 'weak':
          score = -e.hp;
          break;
      }

      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }

    return best;
  }

  private fireTower(
    tower: TowerInstance,
    stats: EffectiveTowerStats,
    target: EnemyInstance,
    isTwinBolt: boolean,
  ): void {
    const cx = tower.col + 0.5;
    const cy = tower.row + 0.5;
    const dmgScale = isTwinBolt ? 0.75 : 1.0;

    const hasStormfrost =
      tower.type === 'arcane' && this.hasTowerSymbiosis(tower.id, 'stormfrost');
    const hasShatterburst =
      tower.type === 'bombard' && this.hasTowerSymbiosis(tower.id, 'shatterburst');
    const hasVenomfire =
      (tower.type === 'watchtower' || tower.type === 'bombard') &&
      this.hasTowerSymbiosis(tower.id, 'venomfire');
    const hasAstralPrism =
      tower.type === 'arcane' && this.hasTowerSymbiosis(tower.id, 'astral_prism');

    // Instant Chain Lightning for Stormcaller / Tempest Archon (or Arcane Spire with Chain Reaction)
    if (stats.chainTargets > 0) {
      this.fireChainLightning(tower, stats, target, dmgScale, hasStormfrost, hasAstralPrism);
      return;
    }

    let kind: ProjectileKind = 'arrow';
    let speed = 13.5;
    let arcHeight = 0;

    if (tower.type === 'watchtower') {
      kind =
        tower.level >= 4 && tower.branch === 'A'
          ? 'poison_arrow'
          : tower.level >= 4 && tower.branch === 'B'
            ? 'bolt'
            : 'arrow';
      speed = kind === 'bolt' ? 16 : 14;
    } else if (tower.type === 'arcane') {
      kind = tower.level >= 4 && tower.branch === 'B' ? 'hex_bolt' : 'arcane_orb';
      speed = 11.5;
    } else if (tower.type === 'bombard') {
      kind =
        tower.level >= 4 && tower.branch === 'A'
          ? 'fire_shell'
          : tower.level >= 4 && tower.branch === 'B'
            ? 'thunder_shell'
            : 'shell';
      speed = 6.2;
      arcHeight = 1.15;
    } else if (tower.type === 'frost') {
      kind = 'frost_shard';
      speed = 10.5;
    } else if (tower.type === 'sunforge') {
      kind = 'sunbeam';
      speed = 15.5;
    }

    const igniteBurnDps =
      tower.type === 'watchtower' && hasVenomfire ? Math.max(10, stats.damage * 0.35) : 0;
    const igniteBurnDuration = tower.type === 'watchtower' && hasVenomfire ? 3.0 : 0;

    this.projectiles.push({
      id: this.allocId('prj'),
      kind,
      sourceTowerId: tower.id,
      x: cx,
      y: cy,
      startX: cx,
      startY: cy,
      targetX: target.x,
      targetY: target.y,
      targetEnemyId: target.id,
      speed,
      progress: 0,
      arcHeight,
      damage: stats.damage * dmgScale,
      damageType: stats.damageType,
      splashRadius: stats.splashRadius,
      critChance: stats.critChance,
      critMult: stats.critMult,
      armorPierce: stats.armorPierce,
      pierceCount: stats.pierceCount,
      slowFactor: stats.slowFactor,
      slowDuration: stats.slowDuration,
      frostZoneDuration: stats.frostZoneDuration,
      markDuration: stats.markDuration,
      markBonus: stats.markBonus,
      markSpread: hasAstralPrism,
      poisonDps: stats.poisonDps,
      poisonPctHp: stats.poisonPctHp,
      poisonDuration: stats.poisonDuration,
      igniteBurnDps,
      igniteBurnDuration,
      burnDps: stats.burnDps,
      burnDuration: stats.burnDuration,
      burnRadius: stats.burnRadius,
      stunDuration: stats.stunDuration,
      armorShred: stats.armorShred,
      armorShredDuration: stats.armorShredDuration,
      warpChance: stats.warpChance,
      warpDistance: stats.warpDistance,
      magicResistStrip: stats.magicResistStrip,
      rimeAmpBonus: stats.rimeAmpBonus,
      frostbiteDps: stats.frostbiteDps,
      isTwinBolt,
      hasStormfrost,
      hasShatterburst,
      hasVenomfire,
    });
  }

  private fireChainLightning(
    tower: TowerInstance,
    stats: EffectiveTowerStats,
    firstTarget: EnemyInstance,
    dmgScale: number,
    hasStormfrost: boolean,
    hasAstralPrism: boolean,
  ): void {
    const hitIds = new Set<string>();
    const chainPoints: Vec2[] = [{ x: tower.col + 0.5, y: tower.row + 0.5 }];

    let cur: EnemyInstance | null = firstTarget;
    let jumpIdx = 0;

    while (cur && jumpIdx < stats.chainTargets) {
      hitIds.add(cur.id);
      chainPoints.push({ x: cur.x, y: cur.y });

      const jumpMult = jumpIdx === 0 ? 1.0 : Math.max(0.6, 1 - jumpIdx * 0.07);
      if (stats.markDuration > 0) {
        cur.markTimer = Math.max(cur.markTimer, stats.markDuration);
        cur.markBonus = Math.max(cur.markBonus, stats.markBonus);
        if (hasAstralPrism) cur.markSpread = true;
      }
      if (stats.magicResistStrip > 0) {
        cur.mrStrip = Math.max(cur.mrStrip, stats.magicResistStrip);
        cur.mrStripTimer = Math.max(cur.mrStripTimer, 4.0);
      }
      if (stats.stunDuration > 0) {
        const dur = cur.isBoss ? stats.stunDuration * 0.35 : stats.stunDuration;
        cur.stunTimer = Math.max(cur.stunTimer, dur);
      }

      this.applyDamage(cur, stats.damage * dmgScale * jumpMult, 'magic', {
        critChance: stats.critChance,
        critMult: stats.critMult,
        isLightning: true,
        hasStormfrost,
        sourceTowerId: tower.id,
      });

      let nextEnemy: EnemyInstance | null = null;
      let bestDist = Infinity;
      for (const cand of this.enemies) {
        if (cand.dead || cand.reachedGate || hitIds.has(cand.id)) continue;
        const d = Math.hypot(cand.x - cur.x, cand.y - cur.y);
        if (d <= stats.chainRange && d < bestDist) {
          bestDist = d;
          nextEnemy = cand;
        }
      }
      cur = nextEnemy;
      jumpIdx++;
    }

    this.emit({
      type: 'lightning',
      x: tower.col + 0.5,
      y: tower.row + 0.5,
      targetX: firstTarget.x,
      targetY: firstTarget.y,
      chainPoints,
      color: hasStormfrost ? '#38bdf8' : '#b388ff',
    });
  }

  private updateProjectiles(dt: number): void {
    const alive: Projectile[] = [];

    for (const p of this.projectiles) {
      if (p.arcHeight === 0 && p.targetEnemyId) {
        const target = this.enemies.find(
          (e) => e.id === p.targetEnemyId && !e.dead && !e.reachedGate,
        );
        if (target) {
          p.targetX = target.x;
          p.targetY = target.y;
        }
      }

      const totalDist = Math.max(0.1, Math.hypot(p.targetX - p.startX, p.targetY - p.startY));
      p.progress += (p.speed * dt) / totalDist;

      if (p.progress >= 1) {
        this.resolveProjectileImpact(p);
      } else {
        p.x = p.startX + (p.targetX - p.startX) * p.progress;
        p.y = p.startY + (p.targetY - p.startY) * p.progress;
        alive.push(p);
      }
    }

    this.projectiles = alive;
  }

  private resolveProjectileImpact(p: Projectile): void {
    const ix = p.targetX;
    const iy = p.targetY;
    const isArrow =
      p.kind === 'arrow' || p.kind === 'poison_arrow' || p.kind === 'bolt';
    const isBombardShell =
      p.kind === 'shell' || p.kind === 'fire_shell' || p.kind === 'thunder_shell';

    const applyEffectsTo = (target: EnemyInstance, dmgMult: number) => {
      if (target.dead || target.reachedGate) return;

      const wasFrozen = target.freezeTimer > 0;
      const wasChilledOrFrozen = target.slowTimer > 0 || wasFrozen;

      if (p.markDuration > 0) {
        target.markTimer = Math.max(target.markTimer, p.markDuration);
        target.markBonus = Math.max(target.markBonus, p.markBonus);
        if (p.markSpread) target.markSpread = true;
      }

      if (p.magicResistStrip > 0) {
        target.mrStrip = Math.max(target.mrStrip, p.magicResistStrip);
        target.mrStripTimer = Math.max(target.mrStripTimer, 4.0);
      }

      if (p.armorShred > 0) {
        target.armorShred = Math.max(target.armorShred, p.armorShred);
        target.armorShredTimer = Math.max(target.armorShredTimer, p.armorShredDuration);
      }

      if (p.slowFactor > 0 && p.slowDuration > 0) {
        target.slowFactor = Math.max(target.slowFactor, p.slowFactor);
        target.slowTimer = Math.max(target.slowTimer, p.slowDuration);
      }

      if (p.rimeAmpBonus > 0) {
        target.rimeAmpBonus = Math.max(target.rimeAmpBonus, p.rimeAmpBonus);
        target.rimeAmpTimer = Math.max(target.rimeAmpTimer, Math.max(3.0, p.slowDuration));
      }

      if (p.frostbiteDps > 0) {
        target.frostbiteDps = Math.max(target.frostbiteDps, p.frostbiteDps);
        target.frostbiteTimer = Math.max(target.frostbiteTimer, Math.max(3.0, p.slowDuration));
      }

      if (p.stunDuration > 0) {
        const dur = target.isBoss ? p.stunDuration * 0.45 : p.stunDuration;
        target.stunTimer = Math.max(target.stunTimer, dur);
      }

      if (p.poisonDuration > 0 && (p.poisonDps > 0 || p.poisonPctHp > 0)) {
        const stacks = Math.min(3, target.poisonStacks + 1);
        target.poisonStacks = stacks;
        const pctCap = p.poisonPctHp >= 0.02 ? (target.isBoss ? 115 : 85) : (target.isBoss ? 60 : 48);
        const pctDps = Math.min(pctCap, target.maxHp * p.poisonPctHp);
        target.poisonDps = (p.poisonDps + pctDps) * (1 + (stacks - 1) * 0.45);
        target.poisonTimer = Math.max(target.poisonTimer, p.poisonDuration);
      }

      // Symbiosis: Venomfire Watchtower ignites targets (3s burn)
      if (p.igniteBurnDuration > 0 && p.igniteBurnDps > 0) {
        target.burnDps = Math.max(target.burnDps, p.igniteBurnDps);
        target.burnTimer = Math.max(target.burnTimer, p.igniteBurnDuration);
      }

      if (p.warpChance > 0 && this.rng.chance(p.warpChance)) {
        const distBack = target.isBoss ? p.warpDistance * 0.45 : p.warpDistance;
        target.dist = Math.max(0.15, target.dist - distBack);
        const s = samplePath(this.map, target.dist);
        target.x = s.x - Math.sin(s.angle) * target.laneOffset;
        target.y = s.y + Math.cos(s.angle) * target.laneOffset;
        target.angle = s.angle;
        if (target.engagedKnightId) {
          const k = this.knights.find((kn) => kn.id === target.engagedKnightId);
          if (k) k.engagedEnemyId = null;
          target.engagedKnightId = null;
        }
        this.emit({ type: 'warp', x: target.x, y: target.y, enemyType: target.type });
      }

      this.applyDamage(target, p.damage * dmgMult, p.damageType, {
        armorPierce: p.armorPierce,
        critChance: p.critChance,
        critMult: p.critMult,
        isArrow,
        hasStormfrost: p.hasStormfrost,
        hasShatterburst: p.hasShatterburst,
        isTwin: p.isTwinBolt,
        sourceTowerId: p.sourceTowerId,
      });

      // Symbiosis: Stormfrost Conduit on non-chain Arcane bolts — arcs to +2 extra nearby foes!
      if (p.hasStormfrost && wasChilledOrFrozen) {
        const arcPoints: Vec2[] = [{ x: target.x, y: target.y }];
        let arcs = 0;
        for (const extra of this.enemies) {
          if (extra.dead || extra.reachedGate || extra.id === target.id) continue;
          if (Math.hypot(extra.x - target.x, extra.y - target.y) <= 2.2) {
            arcPoints.push({ x: extra.x, y: extra.y });
            this.applyDamage(extra, p.damage * 0.65, 'magic', {
              isLightning: true,
              hasStormfrost: true,
              sourceTowerId: p.sourceTowerId,
            });
            arcs++;
            if (arcs >= 2) break;
          }
        }
        if (arcs > 0) {
          this.emit({
            type: 'lightning',
            x: target.x,
            y: target.y,
            chainPoints: arcPoints,
            color: '#38bdf8',
          });
        }
      }
    };

    if (p.splashRadius > 0) {
      const hitList = this.enemies.filter(
        (e) =>
          !e.dead &&
          !e.reachedGate &&
          Math.hypot(e.x - ix, e.y - iy) <= p.splashRadius + e.radius,
      );

      // Snapshot pre-impact states for Bombard Symbiosis triggers
      let shatterburstOrigin: Vec2 | null = null;
      let blazeDetonationOrigin: Vec2 | null = null;
      for (const e of hitList) {
        if (isBombardShell && p.hasShatterburst && e.freezeTimer > 0 && !shatterburstOrigin) {
          shatterburstOrigin = { x: e.x, y: e.y };
        }
        if (
          isBombardShell &&
          p.hasVenomfire &&
          (e.poisonTimer > 0 || e.burnTimer > 0) &&
          !blazeDetonationOrigin
        ) {
          blazeDetonationOrigin = { x: e.x, y: e.y };
        }
      }

      for (const e of hitList) {
        const d = Math.hypot(e.x - ix, e.y - iy);
        const falloff = d <= p.splashRadius * 0.45 ? 1.0 : 0.78;
        applyEffectsTo(e, falloff);
      }

      // Symbiosis: Shatterburst Siege — launch 4 piercing ice splinters in 1.6-tile radius!
      if (shatterburstOrigin) {
        let splinters = 0;
        const nearby = this.enemies
          .filter(
            (e) =>
              !e.dead &&
              !e.reachedGate &&
              Math.hypot(e.x - shatterburstOrigin!.x, e.y - shatterburstOrigin!.y) <= 1.6 + e.radius,
          )
          .slice(0, 4);
        for (const victim of nearby) {
          victim.slowFactor = Math.max(victim.slowFactor, 0.38);
          victim.slowTimer = Math.max(victim.slowTimer, 1.8);
          this.applyDamage(victim, p.damage * 0.42, 'magic', {
            sourceTowerId: p.sourceTowerId,
          });
          splinters++;
        }
        this.emitSymbiosisTrigger(
          'shatterburst',
          shatterburstOrigin.x,
          shatterburstOrigin.y,
          ix,
          iy,
          splinters > 0 ? `SHATTER ×${splinters}` : 'SHATTERBURST!',
        );
      }

      // Symbiosis: Venomfire Volley — Bombard hitting Poisoned/Burning triggers Blaze Detonation!
      if (blazeDetonationOrigin) {
        const detTargets = this.enemies.filter(
          (e) =>
            !e.dead &&
            !e.reachedGate &&
            Math.hypot(e.x - blazeDetonationOrigin!.x, e.y - blazeDetonationOrigin!.y) <= 1.55 + e.radius,
        );
        for (const victim of detTargets) {
          this.applyDamage(victim, p.damage * 0.5, 'magic', {
            isBurn: true,
            sourceTowerId: p.sourceTowerId,
          });
        }
        this.emit({
          type: 'explosion',
          x: blazeDetonationOrigin.x,
          y: blazeDetonationOrigin.y,
          radius: 1.55,
          color: '#fb923c',
        });
        this.emitSymbiosisTrigger(
          'venomfire',
          blazeDetonationOrigin.x,
          blazeDetonationOrigin.y,
          undefined,
          undefined,
          'BLAZE DETONATION!',
        );
      }

      if (isBombardShell) {
        this.emit({
          type: 'explosion',
          x: ix,
          y: iy,
          radius: p.splashRadius,
          color: p.kind === 'thunder_shell' ? '#90caf9' : '#ff8a65',
        });
      }
    } else if (p.targetEnemyId) {
      const target = this.enemies.find(
        (e) => e.id === p.targetEnemyId && !e.dead && !e.reachedGate,
      );
      if (target) {
        applyEffectsTo(target, 1.0);
        // Lv5B Siege Ballista Pierce: skewer extra nearby enemies
        if (p.pierceCount > 0) {
          let pierced = 0;
          for (const extra of this.enemies) {
            if (extra.dead || extra.reachedGate || extra.id === target.id) continue;
            if (Math.hypot(extra.x - target.x, extra.y - target.y) <= 1.35 + extra.radius) {
              applyEffectsTo(extra, 0.85);
              pierced++;
              if (pierced >= p.pierceCount) break;
            }
          }
        }
      }
    }

    // Spawn burning pitch hazard zone if applicable
    if (p.burnDps > 0 && p.burnDuration > 0) {
      this.hazards.push({
        id: this.allocId('hzd'),
        kind: 'burn',
        x: ix,
        y: iy,
        radius: Math.max(0.95, p.burnRadius),
        dps: p.burnDps,
        remaining: p.burnDuration,
        duration: p.burnDuration,
        sourceTowerId: p.sourceTowerId,
        slowFactor: 0,
      });
      if (this.hazards.length > 26) {
        this.hazards.shift();
      }
    }

    // Spawn frost zone if applicable (Frost Lv5A Absolute Zero Monolith)
    if (p.frostZoneDuration > 0 && p.slowFactor > 0) {
      this.hazards.push({
        id: this.allocId('hzd'),
        kind: 'frost_zone',
        x: ix,
        y: iy,
        radius: Math.max(1.2, p.splashRadius),
        dps: 0,
        remaining: p.frostZoneDuration * 0.65,
        duration: p.frostZoneDuration * 0.65,
        sourceTowerId: p.sourceTowerId,
        slowFactor: p.slowFactor,
      });
      if (this.hazards.length > 26) {
        this.hazards.shift();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Pending Meteors & Hazard Zones
  // ---------------------------------------------------------------------------

  private updatePendingMeteors(dt: number): void {
    const remaining: PendingMeteor[] = [];
    for (const m of this.pendingMeteors) {
      m.delay -= dt;
      if (m.delay <= 0) {
        for (const e of this.enemies) {
          if (e.dead || e.reachedGate) continue;
          if (Math.hypot(e.x - m.x, e.y - m.y) <= m.radius + e.radius) {
            const stun = e.isBoss ? m.stunDuration * 0.5 : m.stunDuration;
            e.stunTimer = Math.max(e.stunTimer, stun);
            this.applyDamage(e, m.damage, 'magic', { isBurn: true, isSpell: true });
          }
        }
        this.hazards.push({
          id: this.allocId('hzd'),
          kind: 'burn',
          x: m.x,
          y: m.y,
          radius: m.radius * 0.9,
          dps: m.burnDps,
          remaining: m.burnDuration,
          duration: m.burnDuration,
          sourceTowerId: null,
          slowFactor: 0,
        });
        this.emit({
          type: 'meteor_impact',
          x: m.x,
          y: m.y,
          radius: m.radius,
        });
      } else {
        remaining.push(m);
      }
    }
    this.pendingMeteors = remaining;
  }

  private updateHazards(dt: number): void {
    const dotMult = this.hasDecree('alchemists_ledger') ? 1.45 : 1.0;
    const alive: HazardZone[] = [];

    for (const h of this.hazards) {
      h.remaining -= dt;
      if (h.remaining > 0) {
        alive.push(h);
      }
    }
    this.hazards = alive;

    if (this.hazards.length === 0) return;

    for (const e of this.enemies) {
      if (e.dead || e.reachedGate || e.isFlying) continue;

      let bestBurnDps = 0;
      let bestBurnSource: string | null = null;
      let bestFrostSlow = 0;

      for (const h of this.hazards) {
        if (Math.hypot(e.x - h.x, e.y - h.y) <= h.radius + e.radius) {
          if (h.kind === 'burn' && h.dps > bestBurnDps) {
            bestBurnDps = h.dps;
            bestBurnSource = h.sourceTowerId;
          } else if (h.kind === 'frost_zone' && h.slowFactor > bestFrostSlow) {
            bestFrostSlow = h.slowFactor;
          }
        }
      }

      if (bestBurnDps > 0) {
        this.applyDamage(e, bestBurnDps * dotMult * dt, 'magic', {
          isBurn: true,
          isDot: true,
          sourceTowerId: bestBurnSource,
        });
      }
      if (!e.dead && bestFrostSlow > 0) {
        e.slowFactor = Math.max(e.slowFactor, bestFrostSlow);
        e.slowTimer = Math.max(e.slowTimer, 0.45);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Knight Barracks & Summon Vanguard
  // ---------------------------------------------------------------------------

  private getFormationOffsets(count: number): Vec2[] {
    if (count <= 1) return [{ x: 0, y: 0 }];
    if (count === 2) {
      return [
        { x: -0.22, y: -0.1 },
        { x: 0.22, y: 0.1 },
      ];
    }
    return [
      { x: 0, y: -0.22 },
      { x: -0.24, y: 0.15 },
      { x: 0.24, y: 0.15 },
    ];
  }

  private syncAllBarracksKnights(): void {
    for (const t of this.towers) {
      if (t.type === 'barracks') {
        this.syncBarracksKnights(t, false);
      }
    }
  }

  private syncBarracksKnights(tower: TowerInstance, healFull = false): void {
    const stats = this.getEffectiveTowerStats(tower);
    const rally = tower.rallyPoint ?? { x: tower.col + 0.5, y: tower.row + 0.5 };
    const offsets = this.getFormationOffsets(stats.knightCount);

    const hasRunicAegis = this.hasTowerSymbiosis(tower.id, 'runic_aegis');
    const hasSolarInquisition = this.hasTowerSymbiosis(tower.id, 'solar_inquisition');
    const hasFrostguard = this.hasTowerSymbiosis(tower.id, 'frostguard');

    const existing = this.knights.filter((k) => k.towerId === tower.id);

    for (let i = 0; i < stats.knightCount; i++) {
      const off = offsets[i] ?? { x: 0, y: 0 };
      const hx = Math.max(0.25, Math.min(GRID_COLS - 0.25, rally.x + off.x));
      const hy = Math.max(0.25, Math.min(GRID_ROWS - 0.25, rally.y + off.y));

      if (i < existing.length) {
        const k = existing[i];
        const ratio = k.maxHp > 0 ? k.hp / k.maxHp : 1;
        k.maxHp = stats.knightHp;
        k.hp = healFull
          ? stats.knightHp
          : Math.min(stats.knightHp, Math.max(1, Math.round(stats.knightHp * ratio)));
        k.damage = stats.knightDamage;
        k.armor = stats.knightArmor;
        k.attackRate = stats.knightAttackRate;
        k.maxRespawnTime = stats.knightRespawnTime;
        k.dodge = stats.knightDodge;
        k.healRate = stats.knightHealRate;
        k.auraDps = stats.knightAuraDps;
        k.magicCleave = stats.knightMagicCleave;
        k.runicAegis = hasRunicAegis;
        k.solarInquisition = hasSolarInquisition;
        k.frostguard = hasFrostguard;
        k.homeX = hx;
        k.homeY = hy;
        if (healFull && !k.alive) {
          k.alive = true;
          k.respawnTimer = 0;
          k.x = hx;
          k.y = hy;
        }
      } else {
        this.knights.push({
          id: this.allocId('knt'),
          towerId: tower.id,
          isVanguard: false,
          x: hx,
          y: hy,
          homeX: hx,
          homeY: hy,
          hp: stats.knightHp,
          maxHp: stats.knightHp,
          damage: stats.knightDamage,
          armor: stats.knightArmor,
          attackRate: stats.knightAttackRate,
          attackCooldown: 0,
          dodge: stats.knightDodge,
          healRate: stats.knightHealRate,
          auraDps: stats.knightAuraDps,
          magicCleave: stats.knightMagicCleave,
          runicAegis: hasRunicAegis,
          solarInquisition: hasSolarInquisition,
          frostguard: hasFrostguard,
          engagedEnemyId: null,
          alive: true,
          respawnTimer: 0,
          maxRespawnTime: stats.knightRespawnTime,
          lifetime: null,
          maxLifetime: null,
          facing: 1,
          attackAnimTimer: 0,
          hitFlashTimer: 0,
        });
      }
    }
  }

  private updateKnightHomes(tower: TowerInstance): void {
    const rally = tower.rallyPoint ?? { x: tower.col + 0.5, y: tower.row + 0.5 };
    const existing = this.knights.filter((k) => k.towerId === tower.id);
    const offsets = this.getFormationOffsets(existing.length);

    for (let i = 0; i < existing.length; i++) {
      const k = existing[i];
      const off = offsets[i] ?? { x: 0, y: 0 };
      k.homeX = Math.max(0.25, Math.min(GRID_COLS - 0.25, rally.x + off.x));
      k.homeY = Math.max(0.25, Math.min(GRID_ROWS - 0.25, rally.y + off.y));
      if (k.engagedEnemyId) {
        const enemy = this.enemies.find((e) => e.id === k.engagedEnemyId);
        if (enemy && Math.hypot(enemy.x - k.homeX, enemy.y - k.homeY) > 1.6) {
          enemy.engagedKnightId = null;
          k.engagedEnemyId = null;
        }
      }
    }
  }

  private updateKnights(dt: number): void {
    const kept: KnightUnit[] = [];

    for (const k of this.knights) {
      if (k.attackAnimTimer > 0) k.attackAnimTimer = Math.max(0, k.attackAnimTimer - dt);
      if (k.hitFlashTimer > 0) k.hitFlashTimer = Math.max(0, k.hitFlashTimer - dt);

      if (k.isVanguard && k.lifetime !== null) {
        k.lifetime -= dt;
        if (k.lifetime <= 0 || !k.alive) {
          if (k.engagedEnemyId) {
            const e = this.enemies.find((en) => en.id === k.engagedEnemyId);
            if (e && e.engagedKnightId === k.id) e.engagedKnightId = null;
          }
          continue;
        }
      }

      if (!k.alive) {
        k.respawnTimer -= dt;
        if (k.respawnTimer <= 0) {
          k.alive = true;
          k.hp = k.maxHp;
          k.x = k.homeX;
          k.y = k.homeY;
          k.engagedEnemyId = null;
        }
        kept.push(k);
        continue;
      }

      if (k.auraDps > 0 && this.phase === 'wave') {
        for (const e of this.enemies) {
          if (e.dead || e.reachedGate || e.isFlying) continue;
          if (Math.hypot(e.x - k.x, e.y - k.y) <= 1.15) {
            this.applyDamage(e, k.auraDps * dt, 'magic', {
              isDot: true,
              sourceTowerId: k.towerId,
            });
          }
        }
      }

      let target: EnemyInstance | null = null;
      if (k.engagedEnemyId) {
        target =
          this.enemies.find(
            (e) => e.id === k.engagedEnemyId && !e.dead && !e.reachedGate && !e.isFlying,
          ) ?? null;
        if (!target) {
          k.engagedEnemyId = null;
        }
      }

      if (!target && this.phase === 'wave') {
        let bestDist = -Infinity;
        for (const e of this.enemies) {
          if (e.dead || e.reachedGate || e.isFlying || e.engagedKnightId) continue;
          if (Math.hypot(e.x - k.homeX, e.y - k.homeY) <= 1.35) {
            if (e.dist > bestDist) {
              bestDist = e.dist;
              target = e;
            }
          }
        }
        if (target) {
          k.engagedEnemyId = target.id;
          target.engagedKnightId = k.id;
        }
      }

      if (target) {
        // Symbiosis: Frostguard Wall continuously chills engaged foes (30%) & applies +20% damage vuln!
        if (k.frostguard) {
          target.slowFactor = Math.max(target.slowFactor, 0.3);
          target.slowTimer = Math.max(target.slowTimer, 0.75);
          target.frostguardTimer = Math.max(target.frostguardTimer, 0.75);
        }

        if (k.auraDps > 0 && k.healRate > 0 && k.hp < k.maxHp) {
          k.hp = Math.min(k.maxHp, k.hp + k.healRate * dt);
        }

        const dx = target.x - k.x;
        const dy = target.y - k.y;
        const d = Math.hypot(dx, dy);
        if (dx !== 0) k.facing = dx >= 0 ? 1 : -1;
        if (d > 0.34) {
          const move = Math.min(d - 0.3, 2.8 * dt);
          k.x += (dx / d) * move;
          k.y += (dy / d) * move;
        } else {
          k.attackCooldown -= dt;
          if (k.attackCooldown <= 0) {
            k.attackCooldown = 1 / Math.max(0.3, k.attackRate);
            k.attackAnimTimer = 0.22;
            const dmgType: DamageType = k.magicCleave ? 'magic' : 'physical';
            this.applyDamage(target, k.damage, dmgType, {
              sourceTowerId: k.towerId,
            });

            // Symbiosis: Runic Aegis bonus magic-cleave strike
            if (k.runicAegis) {
              this.applyDamage(target, k.damage * 0.25, 'magic', {
                sourceTowerId: k.towerId,
              });
              if (!k.magicCleave) {
                for (const extra of this.enemies) {
                  if (extra.id === target.id || extra.dead || extra.reachedGate || extra.isFlying) {
                    continue;
                  }
                  if (Math.hypot(extra.x - k.x, extra.y - k.y) <= 0.95) {
                    this.applyDamage(extra, k.damage * 0.5, 'magic', {
                      sourceTowerId: k.towerId,
                    });
                    break;
                  }
                }
              }
            }

            // Symbiosis: Solar Inquisition applies Solar Burn on hit
            if (k.solarInquisition && !target.dead) {
              target.burnDps = Math.max(target.burnDps, Math.max(14, k.damage * 0.45));
              target.burnTimer = Math.max(target.burnTimer, 3.0);
            }

            // Spellblades / Astral Blademasters magic-cleave up to 2 extra adjacent ground foes
            if (k.magicCleave) {
              let cleaved = 0;
              for (const extra of this.enemies) {
                if (
                  extra.id === target.id ||
                  extra.dead ||
                  extra.reachedGate ||
                  extra.isFlying
                ) {
                  continue;
                }
                if (Math.hypot(extra.x - k.x, extra.y - k.y) <= 0.95) {
                  this.applyDamage(extra, k.damage * 0.72, 'magic', {
                    sourceTowerId: k.towerId,
                  });
                  cleaved++;
                  if (cleaved >= 2) break;
                }
              }
            }
            this.emit({ type: 'knight_clash', x: (k.x + target.x) / 2, y: (k.y + target.y) / 2 });
          }
        }
      } else {
        const dx = k.homeX - k.x;
        const dy = k.homeY - k.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.03) {
          const move = Math.min(d, 2.5 * dt);
          k.x += (dx / d) * move;
          k.y += (dy / d) * move;
          if (dx !== 0) k.facing = dx >= 0 ? 1 : -1;
        }
        if (k.healRate > 0 && k.hp < k.maxHp) {
          k.hp = Math.min(k.maxHp, k.hp + k.healRate * dt);
        }
      }

      kept.push(k);
    }

    this.knights = kept;
  }

  private enemyStrikeKnight(
    enemy: EnemyInstance,
    knight: KnightUnit,
    rawDamage: number,
  ): void {
    if (knight.dodge > 0 && this.rng.chance(knight.dodge)) {
      return;
    }
    const dmg = rawDamage * (1 - Math.min(0.75, knight.armor));
    knight.hp -= dmg;
    knight.hitFlashTimer = 0.12;

    // Symbiosis: Runic Aegis reflects 30% magic damage back to attackers!
    if (knight.runicAegis && !enemy.dead) {
      const reflected = rawDamage * 0.3;
      this.applyDamage(enemy, reflected, 'magic', {
        sourceTowerId: knight.towerId,
      });
      this.emitSymbiosisTrigger('runic_aegis', knight.x, knight.y, enemy.x, enemy.y, 'AEGIS REFLECT');
    }

    if (knight.hp <= 0) {
      knight.hp = 0;
      knight.alive = false;
      knight.respawnTimer = knight.maxRespawnTime;
      knight.engagedEnemyId = null;
      if (enemy.engagedKnightId === knight.id) {
        enemy.engagedKnightId = null;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Serialization & Deserialization (Lossless Save / Resume v2)
  // ---------------------------------------------------------------------------

  serialize(): SerializedRunState {
    return {
      version: SAVE_STATE_VERSION,
      seed: this.seed,
      biome: this.biome,
      difficulty: this.difficulty,
      rngState: this.rng.getState(),
      nextEntityId: this.nextEntityId,
      phase: this.phase,
      endlessMode: this.endlessMode,
      campaignWon: this.campaignWon,
      wave: this.wave,
      waveElapsed: this.waveElapsed,
      prepTimer: this.prepTimer,
      totalTime: this.totalTime,
      gold: this.gold,
      lives: this.lives,
      maxLives: this.maxLives,
      mana: this.mana,
      maxMana: this.maxMana,
      score: this.score,
      towers: this.towers.map((t) => ({
        ...t,
        rallyPoint: t.rallyPoint ? { ...t.rallyPoint } : null,
        rallyTile: t.rallyTile ? { ...t.rallyTile } : null,
      })),
      knights: this.knights.map((k) => ({ ...k })),
      enemies: this.enemies.map((e) => ({ ...e })),
      projectiles: this.projectiles.map((p) => ({ ...p })),
      hazards: this.hazards.map((h) => ({ ...h })),
      pendingMeteors: this.pendingMeteors.map((m) => ({ ...m })),
      floatingTexts: this.floatingTexts.map((ft) => ({ ...ft })),
      spells: {
        meteor: { ...this.spells.meteor },
        frostnova: { ...this.spells.frostnova },
        vanguard: { ...this.spells.vanguard },
      },
      decrees: this.decrees.slice(),
      pendingDecreeChoices: this.pendingDecreeChoices.slice(),
      spawnQueue: this.spawnQueue.map((s) => ({ ...s })),
      currentWaveReward: this.currentWaveReward,
      stats: { ...this.stats },
    };
  }

  static deserialize(data: SerializedRunState): GameEngine {
    const engine = new GameEngine(data.seed, data.biome, data.difficulty ?? 'knight');
    engine.rng = SeededRNG.fromState(data.rngState);
    engine.nextEntityId = data.nextEntityId;
    engine.phase = data.phase;
    engine.endlessMode = data.endlessMode;
    engine.campaignWon = data.campaignWon;
    engine.wave = data.wave;
    engine.waveElapsed = data.waveElapsed;
    engine.prepTimer = data.prepTimer;
    engine.totalTime = data.totalTime;
    engine.gold = data.gold;
    engine.lives = data.lives;
    engine.maxLives = data.maxLives;
    engine.mana = data.mana;
    engine.maxMana = data.maxMana;
    engine.score = data.score;
    engine.towers = data.towers.map((t) => ({
      ...t,
      rallyPoint: t.rallyPoint ? { ...t.rallyPoint } : null,
      rallyTile: t.rallyTile ? { ...t.rallyTile } : null,
    }));
    engine.knights = data.knights.map((k) => ({ ...k }));
    engine.enemies = data.enemies.map((e) => ({ ...e }));
    engine.projectiles = data.projectiles.map((p) => ({ ...p }));
    engine.hazards = data.hazards.map((h) => ({ ...h }));
    engine.pendingMeteors = data.pendingMeteors.map((m) => ({ ...m }));
    engine.floatingTexts = data.floatingTexts.map((ft) => ({ ...ft }));
    engine.spells = {
      meteor: { ...data.spells.meteor },
      frostnova: { ...data.spells.frostnova },
      vanguard: { ...data.spells.vanguard },
    };
    engine.decrees = data.decrees.slice();
    engine.pendingDecreeChoices = data.pendingDecreeChoices.slice();
    engine.spawnQueue = data.spawnQueue.map((s) => ({ ...s }));
    engine.currentWaveReward = data.currentWaveReward;
    engine.stats = { ...data.stats };
    engine.recomputeSymbiosisLinks();
    return engine;
  }
}
