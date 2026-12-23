import type { DifficultyConfig, DifficultyId } from '../types.ts';

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  squire: {
    id: 'squire',
    name: 'Squire',
    subtitle: 'Relaxed',
    description:
      'Forgiving campaign with extra lives, higher starting gold, and gentler enemy waves. Great for learning Symbiosis combos.',
    startingLives: 25,
    startingGold: 250,
    enemyHpMult: 0.8,
    enemySpeedMult: 0.94,
    goldRewardMult: 1.15,
    scoreMult: 0.85,
    accentColor: '#66bb6a',
  },
  knight: {
    id: 'knight',
    name: 'Knight',
    subtitle: 'Standard · Challenging',
    description:
      'The true Spellkeep gauntlet. Demands smart Symbiosis links, Lv4–Lv5 ascensions, and timely spells to repel Ignis Rex.',
    startingLives: 18,
    startingGold: 200,
    enemyHpMult: 1.0,
    enemySpeedMult: 1.0,
    goldRewardMult: 1.0,
    scoreMult: 1.0,
    accentColor: '#f5b942',
  },
  archmage: {
    id: 'archmage',
    name: 'Archmage',
    subtitle: 'Brutal',
    description:
      'Relentless high-HP hordes, faster elites, tighter gold, and only 12 lives. Rewards mastery with 1.35× Score.',
    startingLives: 12,
    startingGold: 190,
    enemyHpMult: 1.28,
    enemySpeedMult: 1.08,
    goldRewardMult: 0.92,
    scoreMult: 1.35,
    accentColor: '#ef5350',
  },
};

export const DIFFICULTY_LIST: DifficultyConfig[] = [
  DIFFICULTIES.squire,
  DIFFICULTIES.knight,
  DIFFICULTIES.archmage,
];
