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
  eliteCount = 0,
): WaveSpawnGroup {
  return { enemyType, count, interval, delay, hpScale, speedScale, eliteCount };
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
    rewardGold: 22,
    groups: [grp('goblin', 9, 0.96, 0.4, 1.0)],
  },
  // W2: Orc intro
  {
    title: 'Orc Vanguard',
    rewardGold: 24,
    groups: [
      grp('goblin', 7, 0.88, 0.3, 1.05),
      grp('orc', 5, 1.32, 4.0, 1.1),
    ],
  },
  // W3: Mixed horde
  {
    title: 'Raider Skirmish',
    rewardGold: 26,
    groups: [
      grp('orc', 6, 1.2, 0.4, 1.18),
      grp('goblin', 12, 0.68, 4.8, 1.18),
    ],
    altSquads: [
      [grp('goblin', 5, 0.72, 10.8, 1.2)],
      [grp('orc', 3, 1.2, 10.8, 1.2)],
    ],
  },
  // W4: Shadow Wolf intro (First Decree after!)
  {
    title: 'Pack of Shadows',
    rewardGold: 28,
    groups: [
      grp('wolf', 9, 0.75, 0.4, 1.25),
      grp('orc', 6, 1.15, 5.0, 1.3),
      grp('wolf', 6, 0.66, 10.0, 1.28),
    ],
  },
  // W5: Ironclad Knight intro (Armor check)
  {
    title: 'Ironclad March',
    rewardGold: 30,
    groups: [
      grp('ironclad', 5, 1.75, 0.5, 1.44),
      grp('goblin', 12, 0.65, 4.0, 1.44),
      grp('ironclad', 4, 1.65, 9.6, 1.48),
    ],
  },
  // W6: Swift & sturdy pressure
  {
    title: 'Pincer Assault',
    rewardGold: 32,
    groups: [
      grp('orc', 10, 0.98, 0.4, 1.58),
      grp('wolf', 11, 0.58, 5.4, 1.56),
      grp('ironclad', 5, 1.58, 10.0, 1.58),
    ],
  },
  // W7: Runic Cultist intro (Magic resist check)
  {
    title: 'Hexed Procession',
    rewardGold: 34,
    groups: [
      grp('cultist', 9, 1.04, 0.4, 1.65),
      grp('orc', 8, 0.95, 5.6, 1.72),
      grp('cultist', 7, 1.0, 11.2, 1.72),
    ],
  },
  // W8: Plague Slime intro (Splash check, Decree after!)
  {
    title: 'Creeping Blight',
    rewardGold: 36,
    groups: [
      grp('slime', 7, 1.4, 0.5, 1.8),
      grp('goblin', 15, 0.5, 5.8, 1.84),
      grp('slime', 6, 1.32, 11.0, 1.85),
    ],
  },
  // W9: Gargoyle intro (Anti-air check)
  {
    title: 'Wings of Stone',
    rewardGold: 38,
    groups: [
      grp('gargoyle', 9, 1.15, 0.5, 1.82),
      grp('ironclad', 6, 1.5, 4.8, 1.96),
      grp('gargoyle', 8, 1.02, 10.8, 1.9),
    ],
  },
  // W10: BOSS Gruk
  {
    title: 'Gruk the Iron Warlord',
    isBossWave: true,
    rewardGold: 48,
    groups: [
      grp('orc', 8, 0.92, 0.4, 2.08),
      grp('boss_gruk', 1, 1.0, 4.0, 1.0),
      grp('wolf', 11, 0.58, 7.8, 2.0),
      grp('ironclad', 6, 1.5, 11.2, 2.08),
    ],
  },
  // W11: Necro Acolyte + Elite Champions intro!
  {
    title: 'Coven of Menders',
    rewardGold: 40,
    groups: [
      grp('ironclad', 7, 1.38, 0.4, 2.35, 1.0, 1),
      grp('acolyte', 4, 1.95, 1.8, 2.2),
      grp('cultist', 10, 0.88, 8.6, 2.3, 1.0, 1),
    ],
  },
  // W12: Mixed air & splitters (Decree after!)
  {
    title: 'Ooze & Wing',
    rewardGold: 42,
    groups: [
      grp('slime', 9, 1.18, 0.4, 2.45, 1.0, 1),
      grp('gargoyle', 11, 0.94, 5.4, 2.42, 1.0, 1),
      grp('wolf', 15, 0.46, 11.8, 2.4),
    ],
  },
  // W13: Bone Ogre intro
  {
    title: 'March of the Giants',
    rewardGold: 44,
    groups: [
      grp('ogre', 5, 2.3, 0.5, 2.18, 1.0, 1),
      grp('goblin', 18, 0.45, 4.0, 2.55),
      grp('acolyte', 4, 2.15, 6.4, 2.48),
      grp('ogre', 4, 2.15, 12.2, 2.3, 1.0, 1),
    ],
  },
  // W14: Armored & Warded split test
  {
    title: 'Steel & Sigil',
    rewardGold: 46,
    groups: [
      grp('ironclad', 10, 1.18, 0.4, 2.8, 1.0, 2),
      grp('cultist', 12, 0.82, 4.8, 2.75, 1.0, 1),
      grp('gargoyle', 10, 0.9, 10.5, 2.72, 1.0, 1),
    ],
  },
  // W15: Heavy mid-campaign push
  {
    title: 'Relentless Siege',
    rewardGold: 48,
    groups: [
      grp('ogre', 6, 1.95, 0.4, 2.68, 1.0, 2),
      grp('slime', 10, 1.08, 4.8, 2.9, 1.0, 1),
      grp('acolyte', 5, 1.75, 7.6, 2.82),
      grp('wolf', 18, 0.4, 12.8, 2.9, 1.04, 1),
    ],
  },
  // W16: Wraith intro (Magic check, Decree after!)
  {
    title: 'Spectral Drift',
    rewardGold: 50,
    groups: [
      grp('wraith', 11, 0.95, 0.4, 3.0, 1.04, 1),
      grp('orc', 12, 0.8, 5.6, 3.7, 1.0, 1),
      grp('wraith', 10, 0.84, 10.8, 3.2, 1.04, 2),
    ],
  },
  // W17: Sky & Spirit
  {
    title: 'Phantom Skies',
    rewardGold: 52,
    groups: [
      grp('gargoyle', 13, 0.82, 0.4, 3.75, 1.04, 2),
      grp('wraith', 12, 0.82, 5.4, 3.5, 1.04, 1),
      grp('cultist', 12, 0.76, 10.8, 3.8, 1.02, 1),
    ],
  },
  // W18: Brutal tank wall
  {
    title: 'Crushing Phalanx',
    rewardGold: 54,
    groups: [
      grp('ogre', 8, 1.8, 0.4, 3.85, 1.02, 2),
      grp('ironclad', 12, 1.04, 3.5, 4.15, 1.02, 2),
      grp('acolyte', 6, 1.6, 5.8, 3.9, 1.0),
    ],
  },
  // W19: Siege Ram intro
  {
    title: 'Gatebreakers',
    rewardGold: 56,
    groups: [
      grp('ram', 5, 2.3, 0.5, 3.35, 1.02, 1),
      grp('wraith', 12, 0.8, 5.2, 4.0, 1.05, 2),
      grp('ram', 5, 2.15, 10.8, 3.55, 1.02, 2),
    ],
  },
  // W20: BOSS Malakor (Decree after!)
  {
    title: 'Malakor the Lich Sovereign',
    isBossWave: true,
    rewardGold: 68,
    groups: [
      grp('cultist', 12, 0.76, 0.4, 4.35, 1.03, 2),
      grp('boss_malakor', 1, 1.0, 4.0, 1.0),
      grp('acolyte', 6, 1.75, 6.2, 4.2, 1.0),
      grp('wraith', 12, 0.78, 10.8, 4.2, 1.05, 2),
    ],
  },
  // W21: Endgame ramp (Lv4–Lv5 + Symbiosis exam!)
  {
    title: 'Blighted Stampede',
    rewardGold: 56,
    groups: [
      grp('slime', 13, 0.88, 0.4, 6.0, 1.04, 2),
      grp('wolf', 22, 0.34, 5.2, 6.2, 1.08, 2),
      grp('ogre', 9, 1.62, 10.2, 5.9, 1.02, 2),
    ],
  },
  // W22: Heavy Siege + Air
  {
    title: 'Iron Skyfall',
    rewardGold: 58,
    groups: [
      grp('ram', 7, 1.92, 0.4, 5.5, 1.04, 2),
      grp('gargoyle', 16, 0.7, 4.4, 6.5, 1.07, 2),
      grp('ironclad', 14, 0.9, 10.6, 6.6, 1.04, 2),
    ],
  },
  // W23: Arcane & Evasion stress test
  {
    title: 'Veil of Malice',
    rewardGold: 60,
    groups: [
      grp('wraith', 16, 0.68, 0.4, 6.5, 1.08, 2),
      grp('cultist', 16, 0.66, 5.6, 6.9, 1.05, 2),
      grp('acolyte', 7, 1.44, 8.2, 6.6, 1.02, 1),
    ],
  },
  // W24: Giant horde (Decree after!)
  {
    title: 'Titans of Bone',
    rewardGold: 64,
    groups: [
      grp('ogre', 11, 1.44, 0.4, 7.2, 1.04, 3),
      grp('acolyte', 8, 1.38, 2.5, 7.0, 1.02, 1),
      grp('ram', 7, 1.9, 9.8, 6.5, 1.04, 2),
    ],
  },
  // W25: Sub-boss throwback!
  {
    title: 'Warlord Echoes',
    rewardGold: 68,
    groups: [
      grp('ironclad', 14, 0.85, 0.4, 7.9, 1.04, 2),
      grp('boss_gruk', 1, 1.0, 3.6, 4.1),
      grp('gargoyle', 16, 0.66, 7.6, 7.8, 1.08, 2),
      grp('wraith', 14, 0.66, 12.6, 7.5, 1.08, 2),
    ],
  },
  // W26: High-speed chaos
  {
    title: 'Nightmare Rush',
    rewardGold: 70,
    groups: [
      grp('wolf', 26, 0.3, 0.4, 8.4, 1.12, 3),
      grp('wraith', 18, 0.6, 5.2, 8.0, 1.1, 2),
      grp('gargoyle', 18, 0.58, 10.6, 8.4, 1.1, 3),
    ],
  },
  // W27: Swarm & Siege
  {
    title: 'Battering Swarm',
    rewardGold: 74,
    groups: [
      grp('ram', 9, 1.66, 0.4, 7.7, 1.04, 3),
      grp('slime', 16, 0.76, 5.6, 8.8, 1.05, 2),
      grp('acolyte', 8, 1.3, 8.6, 8.5, 1.02, 1),
    ],
  },
  // W28: Final Decree prelude
  {
    title: 'Dread Vanguard',
    rewardGold: 78,
    groups: [
      grp('ogre', 12, 1.36, 0.4, 9.2, 1.06, 3),
      grp('cultist', 18, 0.6, 4.8, 9.4, 1.07, 2),
      grp('ironclad', 16, 0.78, 10.2, 9.4, 1.06, 2),
      grp('gargoyle', 16, 0.62, 13.6, 9.3, 1.08, 2),
    ],
  },
  // W29: Calm-before-the-dragon gauntlet
  {
    title: 'Heralds of the Wyrm',
    rewardGold: 84,
    groups: [
      grp('ram', 9, 1.65, 0.4, 8.9, 1.06, 3),
      grp('wraith', 18, 0.58, 4.4, 9.4, 1.1, 2),
      grp('ogre', 11, 1.34, 8.8, 9.8, 1.06, 3),
      grp('acolyte', 8, 1.28, 11.2, 9.6, 1.02, 1),
      grp('gargoyle', 18, 0.56, 14.8, 9.8, 1.1, 3),
    ],
  },
  // W30: FINAL BOSS Ignis Rex
  {
    title: 'Ignis Rex, Dread Wyrm',
    isBossWave: true,
    rewardGold: 100,
    groups: [
      grp('gargoyle', 14, 0.72, 0.4, 9.9, 1.08, 2),
      grp('boss_ignis', 1, 1.0, 4.0, 1.0),
      grp('ironclad', 12, 0.94, 7.2, 10.0, 1.06, 2),
      grp('wraith', 14, 0.7, 11.0, 9.6, 1.08, 2),
      grp('ogre', 8, 1.56, 13.8, 10.2, 1.06, 2),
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
      const count = extraType === 'goblin' || extraType === 'wolf' ? 5 : 4;
      const hpScale = 1.6 + (waveNum - 5) * 0.22;
      const eliteCount = waveNum >= 14 ? 1 : 0;
      groups.push(grp(extraType, count, 0.78, 14.0 + rng.range(0, 2.0), hpScale, 1.0, eliteCount));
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
  const hpMult = 8.0 * Math.pow(1.16, endlessDepth);
  const speedMult = Math.min(1.42, 1.06 + endlessDepth * 0.015);
  const isBossWave = endlessDepth % 5 === 0;
  const groups: WaveSpawnGroup[] = [];

  const shuffled = rng.shuffle(ENDLESS_POOL);
  const squadCount = isBossWave ? 3 : 4;

  for (let i = 0; i < squadCount; i++) {
    const type = shuffled[i];
    const baseCount =
      type === 'ogre' || type === 'ram'
        ? 8 + Math.min(8, Math.floor(endlessDepth / 2))
        : type === 'acolyte'
          ? 6 + Math.min(6, Math.floor(endlessDepth / 3))
          : 13 + Math.min(16, endlessDepth);
    const interval = type === 'ogre' || type === 'ram' ? 1.38 : 0.58;
    const eliteCount = Math.min(3, 1 + Math.floor(endlessDepth / 3));
    groups.push(grp(type, baseCount, interval, 0.4 + i * 4.4, hpMult, speedMult, eliteCount));
  }

  if (isBossWave) {
    const bossIndex = Math.floor(endlessDepth / 5 - 1) % ENDLESS_BOSSES.length;
    const bossType = ENDLESS_BOSSES[bossIndex];
    const bossScale =
      bossType === 'boss_ignis'
        ? Math.pow(1.16, endlessDepth)
        : bossType === 'boss_malakor'
          ? 2.4 * Math.pow(1.16, endlessDepth)
          : 5.0 * Math.pow(1.16, endlessDepth);
    groups.push(grp(bossType, 1, 1.0, 5.0, bossScale, Math.min(1.26, 1.04 + endlessDepth * 0.01)));
  }

  return {
    waveNumber: waveNum,
    title: isBossWave
      ? `Ascension Boss · Wave ${waveNum}`
      : `Endless Onslaught ${endlessDepth}`,
    isBossWave,
    groups,
    rewardGold: 115 + endlessDepth * 10,
  };
}

/**
 * Summarizes incoming enemy counts and threat tags for UI Wave Preview badges.
 */
export function getWavePreview(waveNum: number, seed: string): WavePreview {
  const def = getWaveDefinition(waveNum, seed);
  const countMap = new Map<EnemyType, { count: number; eliteCount: number }>();
  let hasEliteChampions = false;
  for (const g of def.groups) {
    const cur = countMap.get(g.enemyType) ?? { count: 0, eliteCount: 0 };
    cur.count += g.count;
    if (g.eliteCount && g.eliteCount > 0) {
      cur.eliteCount += g.eliteCount;
      hasEliteChampions = true;
    }
    countMap.set(g.enemyType, cur);
  }

  const entries: WavePreviewEntry[] = Array.from(countMap.entries())
    .map(([enemyType, info]) => ({
      enemyType,
      count: info.count,
      eliteCount: info.eliteCount > 0 ? info.eliteCount : undefined,
    }))
    .sort((a, b) => {
      const da = ENEMIES[a.enemyType];
      const db = ENEMIES[b.enemyType];
      if (da.isBoss !== db.isBoss) return da.isBoss ? -1 : 1;
      return db.hp - da.hp;
    });

  const tags = new Set<string>();
  if (hasEliteChampions) tags.add('Elite');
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
