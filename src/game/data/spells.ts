import type { SpellDefinition, SpellId } from '../types.ts';

export const SPELLS: Record<SpellId, SpellDefinition> = {
  meteor: {
    id: 'meteor',
    name: 'Meteor Strike',
    shortDesc: 'Fiery AoE blast, burn & stun',
    description:
      'Calls down a blazing meteor (0.45s telegraph) dealing heavy magic fire damage, 1.0s stun, and leaving burning earth for 4s.',
    manaCost: 40,
    cooldown: 14,
    radius: 1.75,
    color: '#ff6d2e',
    accentColor: '#ffe082',
  },
  frostnova: {
    id: 'frostnova',
    name: 'Frost Nova',
    shortDesc: 'Wide 3.2s Freeze for Shatter',
    description:
      'Unleashes a crystalline blast freezing all enemies in radius solid for 3.2s (sets up Shatter & Superconduct) plus light magic damage.',
    manaCost: 30,
    cooldown: 12,
    radius: 2.35,
    color: '#4fc3f7',
    accentColor: '#e1f5fe',
  },
  vanguard: {
    id: 'vanguard',
    name: 'Summon Vanguard',
    shortDesc: '2 spectral knights on road (16s)',
    description:
      'Manifests 2 spectral halberdiers anywhere on the road for 16s to intercept leaks, stall bosses, and hold choke points.',
    manaCost: 25,
    cooldown: 10,
    radius: 1.1,
    color: '#7986cb',
    accentColor: '#e8eaf6',
  },
};

export const SPELL_LIST: SpellDefinition[] = [
  SPELLS.meteor,
  SPELLS.frostnova,
  SPELLS.vanguard,
];

export function getMeteorDamage(wave: number): number {
  return 160 + 18 * Math.max(1, wave);
}

export function getMeteorBurnDps(wave: number): number {
  return 26 + 3 * Math.max(1, wave);
}

export function getFrostNovaDamage(wave: number): number {
  return 38 + 5 * Math.max(1, wave);
}

export function getVanguardStats(wave: number): {
  hp: number;
  damage: number;
  armor: number;
  duration: number;
} {
  const w = Math.max(1, wave);
  return {
    hp: 190 + w * 14,
    damage: 22 + w * 2.2,
    armor: 0.35,
    duration: 16,
  };
}
