import type { BiomeConfig, BiomeId } from '../types.ts';

export const BIOMES: Record<BiomeId, BiomeConfig> = {
  emerald: {
    id: 'emerald',
    name: 'Emerald Vale',
    subtitle: 'Sunlit Meadowland',
    description:
      'Rolling green fields, mossy boulders, and old cobblestone roads winding toward the royal citadel.',
    modifierSummary: 'Balanced terrain & standard rules',
    palette: {
      grassA: '#5f8f47',
      grassB: '#54823e',
      grassHighlight: '#74a957',
      roadFill: '#cbb894',
      roadBorder: '#8d7a5a',
      roadStone: '#dfd0b2',
      accent: '#e7be58',
      water: '#4c94b0',
      rock: '#7c8287',
      foliageA: '#35662b',
      foliageB: '#487f36',
      ambient: '#d8f09c',
      skyGlow: 'rgba(255, 238, 175, 0.14)',
    },
    modifiers: {
      manaRegenMult: 1.0,
      enemySpeedMult: 1.0,
      armorEffectivenessBonus: 0,
      minPathLength: 28,
    },
  },
  ashen: {
    id: 'ashen',
    name: 'Ashen Moor',
    subtitle: 'Twilight Volcanic Heath',
    description:
      'Charred heather and cracked basalt trails lit by drifting embers and ruined arcane arches.',
    modifierSummary: '+15% Mana Regen · +6% Enemy Speed',
    palette: {
      grassA: '#4a424c',
      grassB: '#403843',
      grassHighlight: '#5d525f',
      roadFill: '#6e6469',
      roadBorder: '#3b333a',
      roadStone: '#867a80',
      accent: '#f07c3e',
      water: '#c8502c',
      rock: '#3a343d',
      foliageA: '#5c3c36',
      foliageB: '#7a4835',
      ambient: '#ff944d',
      skyGlow: 'rgba(255, 118, 56, 0.14)',
    },
    modifiers: {
      manaRegenMult: 1.15,
      enemySpeedMult: 1.06,
      armorEffectivenessBonus: 0,
      minPathLength: 28,
    },
  },
  frostpeak: {
    id: 'frostpeak',
    name: 'Frostpeak Pass',
    subtitle: 'Snowbound Highland Crags',
    description:
      'Wind-carved alpine ridges and frozen slate switchbacks where long killboxes reward frost & shatter tactics.',
    modifierSummary: 'Longer Winding Paths · +12% Armor Effectiveness',
    palette: {
      grassA: '#b8cddb',
      grassB: '#a8bfd0',
      grassHighlight: '#d4e5f0',
      roadFill: '#6e7e91',
      roadBorder: '#475567',
      roadStone: '#8697ab',
      accent: '#6fd5ff',
      water: '#4f97bd',
      rock: '#637184',
      foliageA: '#2d5354',
      foliageB: '#3e6e6c',
      ambient: '#e8f7ff',
      skyGlow: 'rgba(130, 210, 255, 0.14)',
    },
    modifiers: {
      manaRegenMult: 1.0,
      enemySpeedMult: 1.0,
      armorEffectivenessBonus: 0.12,
      minPathLength: 30,
    },
  },
};

export const BIOME_LIST: BiomeConfig[] = [
  BIOMES.emerald,
  BIOMES.ashen,
  BIOMES.frostpeak,
];
