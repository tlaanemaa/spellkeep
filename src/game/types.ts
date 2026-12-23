export const GRID_COLS = 9;
export const GRID_ROWS = 12;
export const CAMPAIGN_WAVES = 30;
export const MAX_MANA = 100;
export const STARTING_LIVES = 18;
export const STARTING_GOLD = 200;
export const SELL_REFUND_RATE = 0.75;
export const SAVE_STATE_VERSION = 2;

export type BiomeId = 'emerald' | 'ashen' | 'frostpeak';
export type DifficultyId = 'squire' | 'knight' | 'archmage';

export interface DifficultyConfig {
  id: DifficultyId;
  name: string;
  subtitle: string;
  description: string;
  startingLives: number;
  startingGold: number;
  enemyHpMult: number;
  enemySpeedMult: number;
  goldRewardMult: number;
  scoreMult: number;
  accentColor: string;
}

export interface BiomePalette {
  grassA: string;
  grassB: string;
  grassHighlight: string;
  roadFill: string;
  roadBorder: string;
  roadStone: string;
  accent: string;
  water: string;
  rock: string;
  foliageA: string;
  foliageB: string;
  ambient: string;
  skyGlow: string;
}

export interface BiomeModifiers {
  manaRegenMult: number;
  enemySpeedMult: number;
  armorEffectivenessBonus: number;
  minPathLength: number;
}

export interface BiomeConfig {
  id: BiomeId;
  name: string;
  subtitle: string;
  description: string;
  modifierSummary: string;
  palette: BiomePalette;
  modifiers: BiomeModifiers;
}

export type TileType = 'grass' | 'road' | 'blocked';
export type SpecialNodeType = 'leyline' | 'watchrock' | 'wellspring';
export type PropKind =
  | 'tree'
  | 'pine'
  | 'dead_tree'
  | 'boulder'
  | 'ruins'
  | 'pond'
  | 'flower'
  | 'tuft'
  | 'crystal'
  | 'snowdrift'
  | 'ember_vent';

export interface GridCoord {
  col: number;
  row: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface PathSample {
  x: number;
  y: number;
  angle: number;
}

export interface PathPolylinePoint {
  x: number;
  y: number;
  dist: number;
}

export interface SpecialNode {
  col: number;
  row: number;
  type: SpecialNodeType;
}

export interface MapProp {
  x: number;
  y: number;
  col: number;
  row: number;
  kind: PropKind;
  scale: number;
  variant: number;
  blocking: boolean;
}

export interface MapData {
  seed: string;
  biome: BiomeId;
  cols: number;
  rows: number;
  tiles: TileType[][];
  pathTiles: GridCoord[];
  polyline: PathPolylinePoint[];
  totalPathLength: number;
  portalTile: GridCoord;
  gateTile: GridCoord;
  specialNodes: SpecialNode[];
  props: MapProp[];
}

export type TowerType =
  | 'watchtower'
  | 'arcane'
  | 'bombard'
  | 'frost'
  | 'barracks'
  | 'sunforge';

export type TowerLevel = 1 | 2 | 3 | 4 | 5;
export type TowerBranch = 'A' | 'B';
export type TargetPriority = 'first' | 'strong' | 'close' | 'weak';
export type DamageType = 'physical' | 'magic' | 'true';

export type SymbiosisId =
  | 'stormfrost'
  | 'shatterburst'
  | 'venomfire'
  | 'runic_aegis'
  | 'solar_inquisition'
  | 'frostguard'
  | 'solar_marksmen'
  | 'astral_prism';

export interface SymbiosisDefinition {
  id: SymbiosisId;
  name: string;
  towerA: TowerType;
  towerB: TowerType;
  color: string;
  accentColor: string;
  shortEffect: string;
  description: string;
}

export interface ActiveSymbiosisLink {
  id: SymbiosisId;
  towerAId: string;
  towerBId: string;
  color: string;
  name: string;
  shortEffect: string;
}

export interface SymbiosisPreviewMatch {
  def: SymbiosisDefinition;
  partnerTowerId: string;
  partnerCol: number;
  partnerRow: number;
}

export interface TowerTierStats {
  cost: number;
  name: string;
  shortTag: string;
  description: string;
  damage: number;
  range: number;
  fireRate: number;
  damageType: DamageType;
  splashRadius: number;
  critChance: number;
  critMult: number;
  armorPierce: number;
  multiShot: number;
  pierceCount: number;
  slowFactor: number;
  slowDuration: number;
  freezeDuration: number;
  freezeCooldown: number;
  frostZoneDuration: number;
  markDuration: number;
  markBonus: number;
  poisonDps: number;
  poisonPctHp: number;
  poisonDuration: number;
  burnDps: number;
  burnDuration: number;
  burnRadius: number;
  stunDuration: number;
  armorShred: number;
  armorShredDuration: number;
  chainTargets: number;
  chainRange: number;
  warpChance: number;
  warpDistance: number;
  magicResistStrip: number;
  rimeAmpBonus: number;
  frostbiteDps: number;
  knightCount: number;
  knightHp: number;
  knightDamage: number;
  knightArmor: number;
  knightAttackRate: number;
  knightRespawnTime: number;
  knightDodge: number;
  knightHealRate: number;
  knightAuraDps: number;
  knightMagicCleave: boolean;
  auraAttackSpeedBonus: number;
  auraDamageBonus: number;
  auraCritBonus: number;
  goldPerWave: number;
  killGoldBonus: number;
}

export interface TowerDefinition {
  type: TowerType;
  name: string;
  role: string;
  color: string;
  accentColor: string;
  description: string;
  damageSummary: string;
  strengths: string[];
  comboHint: string;
  lv1: TowerTierStats;
  lv2: TowerTierStats;
  lv3: TowerTierStats;
  lv4A: TowerTierStats;
  lv4B: TowerTierStats;
  lv5A: TowerTierStats;
  lv5B: TowerTierStats;
}

export interface TowerInstance {
  id: string;
  type: TowerType;
  col: number;
  row: number;
  level: TowerLevel;
  branch: TowerBranch | null;
  targetPriority: TargetPriority;
  totalInvestedGold: number;
  cooldown: number;
  specialCooldown: number;
  aimAngle: number;
  lastShotTime: number;
  solarGoldReadyAt?: number;
  kills: number;
  totalDamage: number;
  scorchedTimer: number;
  rallyPoint: Vec2 | null;
  rallyTile: GridCoord | null;
}

export interface EffectiveTowerStats {
  name: string;
  shortTag: string;
  damage: number;
  range: number;
  fireRate: number;
  damageType: DamageType;
  splashRadius: number;
  critChance: number;
  critMult: number;
  armorPierce: number;
  multiShot: number;
  pierceCount: number;
  slowFactor: number;
  slowDuration: number;
  freezeDuration: number;
  freezeCooldown: number;
  frostZoneDuration: number;
  markDuration: number;
  markBonus: number;
  poisonDps: number;
  poisonPctHp: number;
  poisonDuration: number;
  burnDps: number;
  burnDuration: number;
  burnRadius: number;
  stunDuration: number;
  armorShred: number;
  armorShredDuration: number;
  chainTargets: number;
  chainRange: number;
  warpChance: number;
  warpDistance: number;
  magicResistStrip: number;
  rimeAmpBonus: number;
  frostbiteDps: number;
  knightCount: number;
  knightHp: number;
  knightDamage: number;
  knightArmor: number;
  knightAttackRate: number;
  knightRespawnTime: number;
  knightDodge: number;
  knightHealRate: number;
  knightAuraDps: number;
  knightMagicCleave: boolean;
  auraAttackSpeedBonus: number;
  auraDamageBonus: number;
  auraCritBonus: number;
  goldPerWave: number;
  killGoldBonus: number;
  buffs: string[];
  symbiosisNames: string[];
}

export interface UpgradeOption {
  targetLevel: 2 | 3 | 4 | 5;
  branch: TowerBranch | null;
  cost: number;
  stats: TowerTierStats;
  canAfford: boolean;
  isMythic?: boolean;
  statDeltas: string[];
}

export interface KnightUnit {
  id: string;
  towerId: string | null;
  isVanguard: boolean;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  hp: number;
  maxHp: number;
  damage: number;
  armor: number;
  attackRate: number;
  attackCooldown: number;
  dodge: number;
  healRate: number;
  auraDps: number;
  magicCleave: boolean;
  runicAegis: boolean;
  solarInquisition: boolean;
  frostguard: boolean;
  engagedEnemyId: string | null;
  alive: boolean;
  respawnTimer: number;
  maxRespawnTime: number;
  lifetime: number | null;
  maxLifetime: number | null;
  facing: 1 | -1;
  attackAnimTimer: number;
  hitFlashTimer: number;
}

export type EnemyType =
  | 'goblin'
  | 'orc'
  | 'wolf'
  | 'ironclad'
  | 'cultist'
  | 'slime'
  | 'minislime'
  | 'gargoyle'
  | 'acolyte'
  | 'ogre'
  | 'wraith'
  | 'ram'
  | 'skeleton'
  | 'boss_gruk'
  | 'boss_malakor'
  | 'boss_ignis';

export interface EnemyDefinition {
  type: EnemyType;
  name: string;
  title: string;
  isBoss: boolean;
  isElite: boolean;
  isFlying: boolean;
  hp: number;
  speed: number;
  armor: number;
  magicResist: number;
  evasion: number;
  goldReward: number;
  scoreValue: number;
  livesCost: number;
  radius: number;
  meleeDamage: number;
  meleeAttackRate: number;
  color: string;
  accentColor: string;
  firstWave: number;
  description: string;
  counterplay: string;
  abilityCooldown: number;
}

export interface EnemyInstance {
  id: string;
  type: EnemyType;
  hp: number;
  maxHp: number;
  baseSpeed: number;
  armor: number;
  magicResist: number;
  evasion: number;
  goldReward: number;
  scoreValue: number;
  livesCost: number;
  isFlying: boolean;
  isBoss: boolean;
  isElite: boolean;
  radius: number;
  dist: number;
  x: number;
  y: number;
  angle: number;
  laneOffset: number;
  slowFactor: number;
  slowTimer: number;
  freezeTimer: number;
  markTimer: number;
  markBonus: number;
  markSpread: boolean;
  poisonTimer: number;
  poisonDps: number;
  poisonStacks: number;
  burnTimer: number;
  burnDps: number;
  frostbiteTimer: number;
  frostbiteDps: number;
  rimeAmpTimer: number;
  rimeAmpBonus: number;
  frostguardTimer: number;
  armorShred: number;
  armorShredTimer: number;
  armorBuffAmount: number;
  armorBuffTimer: number;
  mrStrip: number;
  mrStripTimer: number;
  stunTimer: number;
  speedBuffTimer: number;
  speedBuffFactor: number;
  abilityTimer: number;
  hitFlashTimer: number;
  engagedKnightId: string | null;
  meleeCooldown: number;
  dead: boolean;
  reachedGate: boolean;
}

export type ProjectileKind =
  | 'arrow'
  | 'poison_arrow'
  | 'bolt'
  | 'arcane_orb'
  | 'hex_bolt'
  | 'shell'
  | 'fire_shell'
  | 'thunder_shell'
  | 'frost_shard'
  | 'sunbeam'
  | 'chain_lightning';

export interface Projectile {
  id: string;
  kind: ProjectileKind;
  sourceTowerId: string;
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  targetEnemyId: string | null;
  speed: number;
  progress: number;
  arcHeight: number;
  damage: number;
  damageType: DamageType;
  splashRadius: number;
  critChance: number;
  critMult: number;
  armorPierce: number;
  pierceCount: number;
  slowFactor: number;
  slowDuration: number;
  frostZoneDuration: number;
  markDuration: number;
  markBonus: number;
  markSpread: boolean;
  poisonDps: number;
  poisonPctHp: number;
  poisonDuration: number;
  igniteBurnDps: number;
  igniteBurnDuration: number;
  burnDps: number;
  burnDuration: number;
  burnRadius: number;
  stunDuration: number;
  armorShred: number;
  armorShredDuration: number;
  warpChance: number;
  warpDistance: number;
  magicResistStrip: number;
  rimeAmpBonus: number;
  frostbiteDps: number;
  isTwinBolt: boolean;
  hasStormfrost: boolean;
  hasShatterburst: boolean;
  hasVenomfire: boolean;
}

export type HazardKind = 'burn' | 'frost_zone';

export interface HazardZone {
  id: string;
  kind: HazardKind;
  x: number;
  y: number;
  radius: number;
  dps: number;
  remaining: number;
  duration: number;
  sourceTowerId: string | null;
  slowFactor: number;
}

export interface PendingMeteor {
  id: string;
  x: number;
  y: number;
  radius: number;
  delay: number;
  maxDelay: number;
  damage: number;
  burnDps: number;
  burnDuration: number;
  stunDuration: number;
}

export type SpellId = 'meteor' | 'frostnova' | 'vanguard';

export interface SpellDefinition {
  id: SpellId;
  name: string;
  description: string;
  shortDesc: string;
  manaCost: number;
  cooldown: number;
  radius: number;
  color: string;
  accentColor: string;
}

export interface SpellRuntimeState {
  id: SpellId;
  cooldownRemaining: number;
  maxCooldown: number;
  manaCost: number;
}

export type DecreeRarity = 'common' | 'rare' | 'legendary';
export type DecreeCategory = 'tower' | 'synergy' | 'economy' | 'spell' | 'combat';

export interface DecreeDefinition {
  id: string;
  name: string;
  rarity: DecreeRarity;
  category: DecreeCategory;
  description: string;
  shortEffect: string;
  iconColor: string;
}

export interface WaveSpawnGroup {
  enemyType: EnemyType;
  count: number;
  interval: number;
  delay: number;
  hpScale: number;
  speedScale: number;
  eliteCount?: number;
}

export interface WaveDefinition {
  waveNumber: number;
  title: string;
  isBossWave: boolean;
  groups: WaveSpawnGroup[];
  rewardGold: number;
}

export interface WavePreviewEntry {
  enemyType: EnemyType;
  count: number;
  eliteCount?: number;
}

export interface WavePreview {
  waveNumber: number;
  title: string;
  isBossWave: boolean;
  entries: WavePreviewEntry[];
  threatTags: string[];
  rewardGold: number;
}

export type VisualEventType =
  | 'hit'
  | 'crit'
  | 'shatter'
  | 'superconduct'
  | 'symbiosis_trigger'
  | 'kill'
  | 'gold'
  | 'explosion'
  | 'lightning'
  | 'freeze'
  | 'nova'
  | 'meteor_cast'
  | 'meteor_impact'
  | 'heal'
  | 'boss_roar'
  | 'tower_build'
  | 'tower_upgrade'
  | 'tower_sell'
  | 'wave_start'
  | 'wave_clear'
  | 'life_lost'
  | 'scorch'
  | 'spell_vanguard'
  | 'knight_clash'
  | 'warp'
  | 'decree_pick'
  | 'victory'
  | 'defeat';

export interface VisualEvent {
  type: VisualEventType;
  x: number;
  y: number;
  targetX?: number;
  targetY?: number;
  radius?: number;
  value?: number;
  text?: string;
  color?: string;
  chainPoints?: Vec2[];
  towerType?: TowerType;
  enemyType?: EnemyType;
}

export interface FloatingText {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export type GamePhase = 'prep' | 'wave' | 'decree_draft' | 'victory' | 'defeat';

export interface ScheduledSpawn {
  enemyType: EnemyType;
  spawnTime: number;
  hpScale: number;
  speedScale: number;
  isElite: boolean;
}

export interface RunStats {
  totalKills: number;
  totalGoldEarned: number;
  totalDamageDealt: number;
  spellsCast: number;
  earlyCalls: number;
  shattersTriggered: number;
  superconductsTriggered: number;
  combosTriggered: number;
  towersBuilt: number;
}

export interface SerializedRunState {
  version: number;
  seed: string;
  biome: BiomeId;
  difficulty: DifficultyId;
  rngState: number;
  nextEntityId: number;
  phase: GamePhase;
  endlessMode: boolean;
  campaignWon: boolean;
  wave: number;
  waveElapsed: number;
  prepTimer: number;
  totalTime: number;
  gold: number;
  lives: number;
  maxLives: number;
  mana: number;
  maxMana: number;
  score: number;
  towers: TowerInstance[];
  knights: KnightUnit[];
  enemies: EnemyInstance[];
  projectiles: Projectile[];
  hazards: HazardZone[];
  pendingMeteors: PendingMeteor[];
  floatingTexts: FloatingText[];
  spells: Record<SpellId, SpellRuntimeState>;
  decrees: string[];
  pendingDecreeChoices: string[];
  spawnQueue: ScheduledSpawn[];
  currentWaveReward: number;
  stats: RunStats;
}
