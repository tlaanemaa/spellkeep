import { ENEMIES } from './enemies.ts';
import { SeededRNG } from '../rng.ts';
import type {
  EnemyType,
  WaveDefinition,
  WavePreview,
  WavePreviewEntry,
  WaveSpawnGroup,
} from '../types.ts';

function grp(
  enemyType: EnemyType,
  count: number,
  interval: number,
  delay = 0,
  hpScale = 1,
  speedScale = 1,
): WaveSpawnGroup {
  return { enemyType, count, interval, delay, hpScale, speedScale };
}

interface BaseCampaignWave {
  title: string;
  isBossWave?: boolean;
  rewardGold: number;
  groups: WaveSpawnGroup[];
  altSquads?: WaveSpawnGroup[][];
}

const CAMPAIGN_TEMPLATES: BaseCampaignWave[] = [
  // W1: Goblin intro
  {
    title: 'Scouting Party',
    rewardGold: 26,
    groups: [grp('goblin', 8, 1.05, 0.4, 0.92)],
  },
  // W2: Orc intro
  {
    title: 'Orc Vanguard',
    rewardGold: 30,
    groups: [
      grp('goblin', 6, 0.95, 0.3, 0.95),
      grp('orc', 4, 1.45, 4.5, 0.95),
    ],
  },
  // W3: Mixed horde
  {
    title: 'Raider Skirmish',
    rewardGold: 34,
    groups: [
      grp('orc', 5, 1.35, 0.4, 1.0),
      grp('goblin', 10, 0.75, 5.2, 1.0),
    ],
    altSquads: [
      [grp('goblin', 4, 0.8, 11.5, 1.0)],
      [grp('orc', 2, 1.3, 11.5, 1.0)],
    ],
  },
  // W4: Shadow Wolf intro (First Decree after!)
  {
    title: 'Pack of Shadows',
    rewardGold: 38,
    groups: [
      grp('wolf', 7, 0.85, 0.4, 1.0),
      grp('orc', 5, 1.25, 5.5, 1.04),
      grp('wolf', 5, 0.75, 11.0, 1.02),
    ],
  },
  // W5: Ironclad Knight intro (Armor check)
  {
    title: 'Ironclad March',
    rewardGold: 42,
    groups: [
      grp('ironclad', 4, 2.0, 0.5, 1.0),
      grp('goblin', 10, 0.72, 4.5, 1.08),
      grp('ironclad', 3, 1.9, 10.5, 1.05),
    ],
  },
  // W6: Swift & sturdy pressure
  {
    title: 'Pincer Assault',
    rewardGold: 46,
    groups: [
      grp('orc', 8, 1.1, 0.4, 1.12),
      grp('wolf', 9, 0.68, 6.0, 1.1),
      grp('ironclad', 4, 1.8, 11.0, 1.08),
    ],
  },
  // W7: Runic Cultist intro (Magic resist check)
  {
    title: 'Hexed Procession',
    rewardGold: 50,
    groups: [
      grp('cultist', 7, 1.2, 0.4, 1.08),
      grp('orc', 7, 1.05, 6.2, 1.18),
      grp('cultist', 5, 1.15, 12.2, 1.12),
    ],
  },
  // W8: Plague Slime intro (Splash check, Decree after!)
  {
    title: 'Creeping Blight',
    rewardGold: 54,
    groups: [
      grp('slime', 6, 1.6, 0.5, 1.12),
      grp('goblin', 12, 0.6, 6.5, 1.22),
      grp('slime', 5, 1.5, 12.0, 1.16),
    ],
  },
  // W9: Gargoyle intro (Anti-air check)
  {
    title: 'Wings of Stone',
    rewardGold: 58,
    groups: [
      grp('gargoyle', 7, 1.35, 0.5, 1.12),
      grp('ironclad', 5, 1.7, 5.5, 1.22),
      grp('gargoyle', 6, 1.2, 12.0, 1.18),
    ],
  },
  // W10: BOSS Gruk
  {
    title: 'Gruk the Iron Warlord',
    isBossWave: true,
    rewardGold: 75,
    groups: [
      grp('orc', 6, 1.1, 0.4, 1.28),
      grp('boss_gruk', 1, 1.0, 4.5, 1.0),
      grp('wolf', 8, 0.7, 8.5, 1.24),
      grp('ironclad', 4, 1.8, 12.0, 1.25),
    ],
  },
  // W11: Necro Acolyte intro
  {
    title: 'Coven of Menders',
    rewardGold: 62,
    groups: [
      grp('ironclad', 6, 1.55, 0.4, 1.35),
      grp('acolyte', 4, 2.2, 1.8, 1.22),
      grp('cultist', 8, 1.0, 9.5, 1.3),
    ],
  },
  // W12: Mixed air & splitters (Decree after!)
  {
    title: 'Ooze & Wing',
    rewardGold: 66,
    groups: [
      grp('slime', 8, 1.3, 0.4, 1.32),
      grp('gargoyle', 9, 1.1, 6.0, 1.32),
      grp('wolf', 12, 0.55, 13.0, 1.32),
    ],
  },
  // W13: Bone Ogre intro
  {
    title: 'March of the Giants',
    rewardGold: 70,
    groups: [
      grp('ogre', 4, 2.6, 0.5, 1.15),
      grp('goblin', 16, 0.52, 4.5, 1.42),
      grp('acolyte', 3, 2.5, 7.0, 1.32),
      grp('ogre', 3, 2.4, 13.5, 1.22),
    ],
  },
  // W14: Armored & Warded split test
  {
    title: 'Steel & Sigil',
    rewardGold: 74,
    groups: [
      grp('ironclad', 8, 1.35, 0.4, 1.48),
      grp('cultist', 10, 0.95, 5.5, 1.45),
      grp('gargoyle', 8, 1.05, 11.5, 1.44),
    ],
  },
  // W15: Heavy mid-campaign push
  {
    title: 'Relentless Siege',
    rewardGold: 78,
    groups: [
      grp('ogre', 5, 2.2, 0.4, 1.34),
      grp('slime', 8, 1.2, 5.5, 1.48),
      grp('acolyte', 5, 1.9, 8.5, 1.42),
      grp('wolf', 14, 0.5, 14.0, 1.48),
    ],
  },
  // W16: Wraith intro (Magic check, Decree after!)
  {
    title: 'Spectral Drift',
    rewardGold: 82,
    groups: [
      grp('wraith', 9, 1.1, 0.4, 1.25),
      grp('orc', 10, 0.9, 6.5, 1.62),
      grp('wraith', 8, 0.95, 12.0, 1.34),
    ],
  },
  // W17: Sky & Spirit
  {
    title: 'Phantom Skies',
    rewardGold: 86,
    groups: [
      grp('gargoyle', 11, 0.95, 0.4, 1.58),
      grp('wraith', 10, 0.95, 6.0, 1.42),
      grp('cultist', 10, 0.85, 12.0, 1.6),
    ],
  },
  // W18: Brutal tank wall
  {
    title: 'Crushing Phalanx',
    rewardGold: 90,
    groups: [
      grp('ogre', 6, 2.0, 0.4, 1.52),
      grp('ironclad', 10, 1.2, 4.0, 1.68),
      grp('acolyte', 6, 1.8, 6.5, 1.56),
    ],
  },
  // W19: Siege Ram intro
  {
    title: 'Gatebreakers',
    rewardGold: 94,
    groups: [
      grp('ram', 4, 2.6, 0.5, 1.22),
      grp('wraith', 10, 0.9, 6.0, 1.54),
      grp('ram', 4, 2.4, 12.0, 1.32),
    ],
  },
  // W20: BOSS Malakor (Decree after!)
  {
    title: 'Malakor the Lich Sovereign',
    isBossWave: true,
    rewardGold: 115,
    groups: [
      grp('cultist', 10, 0.85, 0.4, 1.72),
      grp('boss_malakor', 1, 1.0, 4.5, 1.0),
      grp('acolyte', 5, 2.0, 7.0, 1.68),
      grp('wraith', 10, 0.9, 12.0, 1.6),
    ],
  },
  // W21: Endgame ramp
  {
    title: 'Blighted Stampede',
    rewardGold: 85,
    groups: [
      grp('slime', 11, 1.0, 0.4, 2.2),
      grp('wolf', 18, 0.42, 6.0, 2.25),
      grp('ogre', 7, 1.85, 11.5, 2.15),
    ],
  },
  // W22: Heavy Siege + Air
  {
    title: 'Iron Skyfall',
    rewardGold: 88,
    groups: [
      grp('ram', 6, 2.2, 0.4, 1.85),
      grp('gargoyle', 14, 0.8, 5.0, 2.3),
      grp('ironclad', 12, 1.05, 12.0, 2.35),
    ],
  },
  // W23: Arcane & Evasion stress test
  {
    title: 'Veil of Malice',
    rewardGold: 92,
    groups: [
      grp('wraith', 14, 0.78, 0.4, 2.2),
      grp('cultist', 14, 0.75, 6.5, 2.4),
      grp('acolyte', 6, 1.65, 9.0, 2.3),
    ],
  },
  // W24: Giant horde (Decree after!)
  {
    title: 'Titans of Bone',
    rewardGold: 96,
    groups: [
      grp('ogre', 9, 1.65, 0.4, 2.35),
      grp('acolyte', 7, 1.6, 3.0, 2.4),
      grp('ram', 5, 2.2, 11.0, 2.1),
    ],
  },
  // W25: Twin sub-boss throwback!
  {
    title: 'Warlord Echoes',
    rewardGold: 102,
    groups: [
      grp('ironclad', 12, 1.0, 0.4, 2.6),
      grp('boss_gruk', 1, 1.0, 4.0, 2.0),
      grp('gargoyle', 14, 0.75, 8.5, 2.55),
      grp('wraith', 12, 0.75, 14.0, 2.4),
    ],
  },
  // W26: High-speed chaos
  {
    title: 'Nightmare Rush',
    rewardGold: 105,
    groups: [
      grp('wolf', 22, 0.36, 0.4, 2.7),
      grp('wraith', 15, 0.7, 6.0, 2.55),
      grp('gargoyle', 16, 0.68, 12.0, 2.7),
    ],
  },
  // W27: Swarm & Siege
  {
    title: 'Battering Swarm',
    rewardGold: 110,
    groups: [
      grp('ram', 8, 1.85, 0.4, 2.35),
      grp('slime', 14, 0.85, 6.5, 2.75),
      grp('acolyte', 7, 1.5, 9.5, 2.7),
    ],
  },
  // W28: Final Decree prelude
  {
    title: 'Dread Vanguard',
    rewardGold: 115,
    groups: [
      grp('ogre', 10, 1.55, 0.4, 2.8),
      grp('cultist', 16, 0.68, 5.5, 2.85),
      grp('ironclad', 14, 0.9, 11.5, 2.9),
      grp('gargoyle', 14, 0.72, 15.0, 2.85),
    ],
  },
  // W29: Calm-before-the-dragon gauntlet
  {
    title: 'Heralds of the Wyrm',
    rewardGold: 122,
    groups: [
      grp('ram', 7, 1.9, 0.4, 2.65),
      grp('wraith', 16, 0.68, 5.0, 2.8),
      grp('ogre', 9, 1.5, 10.0, 3.0),
      grp('acolyte', 8, 1.4, 12.5, 2.95),
      grp('gargoyle', 16, 0.65, 16.5, 3.0),
    ],
  },
  // W30: FINAL BOSS Ignis Rex
  {
    title: 'Ignis Rex, Dread Wyrm',
    isBossWave: true,
    rewardGold: 150,
    groups: [
      grp('gargoyle', 10, 0.85, 0.4, 3.0),
      grp('boss_ignis', 1, 1.0, 4.5, 1.0),
      grp('ironclad', 10, 1.1, 8.0, 3.05),
      grp('wraith', 12, 0.8, 12.0, 2.9),
      grp('ogre', 6, 1.8, 15.0, 3.05),
    ],
  },
];

const ENDLESS_POOL: EnemyType[] = [
  'ironclad',
  'cultist',
  'slime',
  'gargoyle',
  'acolyte',
  'ogre',
  'wraith',
  'ram',
  'wolf',
];

const ENDLESS_BOSSES: EnemyType[] = ['boss_gruk', 'boss_malakor', 'boss_ignis'];

/**
 * Generates a deterministic WaveDefinition for any wave number (1..30 campaign, 31+ Endless).
 */
export function getWaveDefinition(waveNum: number, seed: string): WaveDefinition {
  const rng = new SeededRNG(`${seed}:wave:${waveNum}`);

  if (waveNum >= 1 && waveNum <= CAMPAIGN_TEMPLATES.length) {
    const tpl = CAMPAIGN_TEMPLATES[waveNum - 1];
    const groups: WaveSpawnGroup[] = tpl.groups.map((g) => ({ ...g }));

    // Subtle seeded variation on non-boss waves >= 3 so runs feel fresh without breaking pacing.
    if (tpl.altSquads && tpl.altSquads.length > 0) {
      const picked = rng.pick(tpl.altSquads);
      for (const g of picked) {
        groups.push({ ...g });
      }
    } else if (!tpl.isBossWave && waveNum >= 6) {
      const bonusChoices: EnemyType[] =
        waveNum < 10
          ? ['goblin', 'wolf', 'orc']
          : waveNum < 18
            ? ['wolf', 'slime', 'gargoyle', 'cultist']
            : ['wraith', 'gargoyle', 'ironclad', 'cultist'];
      const extraType = rng.pick(bonusChoices);
      const count = extraType === 'goblin' || extraType === 'wolf' ? 4 : 3;
      const hpScale = 1 + (waveNum - 1) * 0.04;
      groups.push(grp(extraType, count, 0.85, 14.5 + rng.range(0, 2.5), hpScale));
    }

    return {
      waveNumber: waveNum,
      title: tpl.title,
      isBossWave: Boolean(tpl.isBossWave),
      groups,
      rewardGold: tpl.rewardGold,
    };
  }

  // Endless Ascension (Wave 31+)
  const endlessDepth = Math.max(1, waveNum - 30);
  const hpMult = 3.05 * Math.pow(1.14, endlessDepth);
  const speedMult = Math.min(1.35, 1 + endlessDepth * 0.015);
  const isBossWave = endlessDepth % 5 === 0;
  const groups: WaveSpawnGroup[] = [];

  const shuffled = rng.shuffle(ENDLESS_POOL);
  const squadCount = isBossWave ? 3 : 4;

  for (let i = 0; i < squadCount; i++) {
    const type = shuffled[i];
    const baseCount =
      type === 'ogre' || type === 'ram'
        ? 7 + Math.min(8, Math.floor(endlessDepth / 2))
        : type === 'acolyte'
          ? 6 + Math.min(6, Math.floor(endlessDepth / 3))
          : 12 + Math.min(16, endlessDepth);
    const interval = type === 'ogre' || type === 'ram' ? 1.45 : 0.65;
    groups.push(grp(type, baseCount, interval, 0.4 + i * 4.8, hpMult, speedMult));
  }

  if (isBossWave) {
    const bossIndex = Math.floor(endlessDepth / 5 - 1) % ENDLESS_BOSSES.length;
    const bossType = ENDLESS_BOSSES[bossIndex];
    const bossScale =
      bossType === 'boss_ignis'
        ? Math.pow(1.14, endlessDepth)
        : bossType === 'boss_malakor'
          ? 2.1 * Math.pow(1.14, endlessDepth)
          : 4.0 * Math.pow(1.14, endlessDepth);
    groups.push(grp(bossType, 1, 1.0, 5.0, bossScale, Math.min(1.2, 1 + endlessDepth * 0.01)));
  }

  return {
    waveNumber: waveNum,
    title: isBossWave
      ? `Ascension Boss · Wave ${waveNum}`
      : `Endless Onslaught ${endlessDepth}`,
    isBossWave,
    groups,
    rewardGold: 210 + endlessDepth * 14,
  };
}

/**
 * Summarizes incoming enemy counts and threat tags for UI Wave Preview badges.
 */
export function getWavePreview(waveNum: number, seed: string): WavePreview {
  const def = getWaveDefinition(waveNum, seed);
  const countMap = new Map<EnemyType, number>();
  for (const g of def.groups) {
    countMap.set(g.enemyType, (countMap.get(g.enemyType) ?? 0) + g.count);
  }

  const entries: WavePreviewEntry[] = Array.from(countMap.entries())
    .map(([enemyType, count]) => ({ enemyType, count }))
    .sort((a, b) => {
      const da = ENEMIES[a.enemyType];
      const db = ENEMIES[b.enemyType];
      if (da.isBoss !== db.isBoss) return da.isBoss ? -1 : 1;
      return db.hp - da.hp;
    });

  const tags = new Set<string>();
  for (const { enemyType } of entries) {
    const e = ENEMIES[enemyType];
    if (e.isBoss) tags.add('Boss');
    if (e.isFlying) tags.add('Flying');
    if (e.armor >= 0.4) tags.add('Armored');
    if (e.magicResist >= 0.4) tags.add('Magic Resist');
    if (e.evasion >= 0.3) tags.add('Evasive');
    if (e.speed >= 1.45) tags.add('Fast');
    if (enemyType === 'slime') tags.add('Splits');
    if (enemyType === 'acolyte') tags.add('Healer');
    if (enemyType === 'ram') tags.add('Troop Carrier');
  }

  return {
    waveNumber: def.waveNumber,
    title: def.title,
    isBossWave: def.isBossWave,
    entries,
    threatTags: Array.from(tags),
    rewardGold: def.rewardGold,
  };
}
