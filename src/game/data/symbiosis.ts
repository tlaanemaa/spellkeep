import type { SymbiosisDefinition, SymbiosisId, TowerType } from '../types.ts';

export const SYMBIOSIS_RANGE = 2.35;

export const SYMBIOSIS_LIST: SymbiosisDefinition[] = [
  {
    id: 'stormfrost',
    name: 'Stormfrost Conduit',
    towerA: 'arcane',
    towerB: 'frost',
    color: '#38bdf8',
    accentColor: '#bae6fd',
    shortEffect: 'Arcane +45% vs Chill/Freeze & +2 arcs · Frost +15% slow dur',
    description:
      'Arcane Spire strikes against Chilled or Frozen foes unleash +45% Cryo-Lightning damage and arc to +2 extra nearby enemies; Frost Obelisk slow lasts 15% longer.',
  },
  {
    id: 'shatterburst',
    name: 'Shatterburst Siege',
    towerA: 'bombard',
    towerB: 'frost',
    color: '#67e8f9',
    accentColor: '#cffafe',
    shortEffect: 'Bombard +75% Shatterburst & 4 piercing ice splinters',
    description:
      'Bombard shells hitting Frozen enemies detonate for +75% Shatterburst damage and hurl 4 piercing ice splinters across a 1.6-tile radius.',
  },
  {
    id: 'venomfire',
    name: 'Venomfire Volley',
    towerA: 'watchtower',
    towerB: 'bombard',
    color: '#fb923c',
    accentColor: '#fed7aa',
    shortEffect: 'Watchtower +20% dmg & 3s burn · Bombard Blaze Detonation',
    description:
      'Watchtower gains +20% damage and ignites targets for 3s; Bombard shells hitting Poisoned or Burning foes trigger an explosive Blaze Detonation.',
  },
  {
    id: 'runic_aegis',
    name: 'Runic Aegis',
    towerA: 'barracks',
    towerB: 'arcane',
    color: '#c084fc',
    accentColor: '#f3e8ff',
    shortEffect: 'Knights +35% HP, 30% magic reflect & magic-cleave bonus',
    description:
      'Barracks knights gain +35% Max HP, reflect 30% of melee damage back as magic, and lash nearby foes with bonus magic-cleave strikes.',
  },
  {
    id: 'solar_inquisition',
    name: 'Solar Inquisition',
    towerA: 'barracks',
    towerB: 'sunforge',
    color: '#fbbf24',
    accentColor: '#fef08a',
    shortEffect: 'Knights +35% dmg, Solar Burn & heal 8% HP on nearby kill',
    description:
      'Barracks knights gain +35% melee damage, sear enemies with Solar Burn on hit, and restore 8% Max HP whenever a nearby enemy falls.',
  },
  {
    id: 'frostguard',
    name: 'Frostguard Wall',
    towerA: 'barracks',
    towerB: 'frost',
    color: '#7dd3fc',
    accentColor: '#e0f2fe',
    shortEffect: 'Engaged foes continuously Chilled (30%) & take +20% all dmg',
    description:
      'Enemies locked in melee with Barracks knights are continuously Chilled (30% slow) and suffer +20% extra damage from all towers.',
  },
  {
    id: 'solar_marksmen',
    name: 'Solar Marksmen',
    towerA: 'watchtower',
    towerB: 'sunforge',
    color: '#fde047',
    accentColor: '#fef9c3',
    shortEffect: 'Watchtower +18% range, +15% crit & +2g per Crit',
    description:
      'Watchtower gains +18% range and +15% critical hit chance, and every critical strike forges +2 bonus gold.',
  },
  {
    id: 'astral_prism',
    name: 'Astral Prism',
    towerA: 'arcane',
    towerB: 'sunforge',
    color: '#e879f9',
    accentColor: '#fae8ff',
    shortEffect: 'Arcane Mark +15% bonus & spreads on death',
    description:
      'Arcane Mark damage amplification increases by +15% (to +35%+ from all sources), and enemies dying while Marked spread the Mark to 1 nearby foe.',
  },
];

export const SYMBIOSIS_BY_ID: Record<SymbiosisId, SymbiosisDefinition> = Object.fromEntries(
  SYMBIOSIS_LIST.map((s) => [s.id, s]),
) as Record<SymbiosisId, SymbiosisDefinition>;

export function findSymbiosisForPair(
  typeA: TowerType,
  typeB: TowerType,
): SymbiosisDefinition | null {
  if (typeA === typeB) return null;
  for (const s of SYMBIOSIS_LIST) {
    if (
      (s.towerA === typeA && s.towerB === typeB) ||
      (s.towerA === typeB && s.towerB === typeA)
    ) {
      return s;
    }
  }
  return null;
}

export function getSymbiosisDefinitionsForTower(type: TowerType): SymbiosisDefinition[] {
  return SYMBIOSIS_LIST.filter((s) => s.towerA === type || s.towerB === type);
}
