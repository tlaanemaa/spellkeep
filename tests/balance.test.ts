import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_WAVES,
  GRID_COLS,
  GRID_ROWS,
  GameEngine,
  type BiomeId,
  type TowerBranch,
  type TowerType,
} from '../src/game/index.ts';

interface BuildCandidate {
  col: number;
  row: number;
  coverage: number;
  nodeType: string | null;
}

function rankBuildableSpots(engine: GameEngine): BuildCandidate[] {
  const spots: BuildCandidate[] = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      if (!engine.canBuild(c, r)) continue;
      let coverage = 0;
      for (const pt of engine.map.pathTiles) {
        const d = Math.hypot(pt.col - c, pt.row - r);
        if (d <= 3.1) coverage += d <= 1.5 ? 1.5 : 1.0;
      }
      const node = engine.getSpecialNode(c, r);
      spots.push({ col: c, row: r, coverage, nodeType: node?.type ?? null });
    }
  }
  return spots.sort((a, b) => b.coverage - a.coverage);
}

const DECREE_PRIORITY = [
  'twin_bolts',
  'chain_reaction',
  'runic_overcharge',
  'dragonbane',
  'arcane_resonance',
  'eagle_eye',
  'shatterglass_arrows',
  'blessed_ground',
  'spellweave',
  'golden_touch',
  'royal_mint',
  'brimstone_oil',
  'siege_engineering',
  'frostbite',
  'alchemists_ledger',
  'glacial_echo',
  'mana_well',
  'iron_bastion',
  'vanguard_oath',
  'bloodstone_tithe',
  'warhorn_bounty',
  'glass_cannon_edict',
];

function runAutomatedStrategy(
  seed: string,
  biome: BiomeId,
  targetWaves = CAMPAIGN_WAVES,
): {
  won: boolean;
  reachedWave: number;
  lives: number;
  goldEarned: number;
  towersBuilt: number;
  spellsCast: number;
  shatters: number;
  superconducts: number;
} {
  const engine = new GameEngine(seed, biome);

  // Desired core build order for a strong mixed synergy defense
  const desiredPlan: Array<{ type: TowerType; branch: TowerBranch }> = [
    { type: 'watchtower', branch: 'B' }, // Crossbow
    { type: 'frost', branch: 'A' }, // Glacier Sanctum
    { type: 'arcane', branch: 'A' }, // Stormcaller
    { type: 'barracks', branch: 'A' }, // Paladin Order
    { type: 'bombard', branch: 'A' }, // Dragonfire Mortar
    { type: 'sunforge', branch: 'A' }, // Warbanner Sanctum
    { type: 'watchtower', branch: 'A' }, // Longbow Rangers (Boss/Ogre poison)
    { type: 'arcane', branch: 'B' }, // Eldritch Hexer
    { type: 'bombard', branch: 'B' }, // Thunderstone Siege
    { type: 'frost', branch: 'B' }, // Rime Conduit
    { type: 'watchtower', branch: 'B' }, // Extra anti-air Crossbow
    { type: 'arcane', branch: 'A' }, // Extra Stormcaller
    { type: 'barracks', branch: 'B' }, // Spellblades
    { type: 'sunforge', branch: 'B' }, // Royal Treasury
  ];

  const towerBranches = new Map<string, TowerBranch>();

  function spendGold(): void {
    // Alternate between building core roster and upgrading existing towers
    let safety = 20;
    while (safety-- > 0) {
      const targetTowerCount = Math.min(desiredPlan.length, 3 + Math.floor(engine.wave * 0.55));
      const needsMoreTowers = engine.towers.length < targetTowerCount;

      if (needsMoreTowers) {
        const nextSpec = desiredPlan[engine.towers.length];
        const cost = engine.getBuildCost(nextSpec.type);
        if (engine.gold >= cost) {
          const spots = rankBuildableSpots(engine);
          let chosen = spots[0];

          if (nextSpec.type === 'sunforge') {
            // Place Sun Forge adjacent to the most existing towers!
            chosen =
              spots
                .slice(0, 18)
                .sort((a, b) => {
                  const adjA = engine.towers.filter(
                    (t) => Math.abs(t.col - a.col) <= 1 && Math.abs(t.row - a.row) <= 1,
                  ).length;
                  const adjB = engine.towers.filter(
                    (t) => Math.abs(t.col - b.col) <= 1 && Math.abs(t.row - b.row) <= 1,
                  ).length;
                  const wellA = a.nodeType === 'wellspring' ? 1.5 : 0;
                  const wellB = b.nodeType === 'wellspring' ? 1.5 : 0;
                  return adjB + wellB - (adjA + wellA);
                })[0] ?? spots[0];
          } else if (nextSpec.type === 'watchtower' || nextSpec.type === 'bombard') {
            chosen =
              spots.find((s) => s.nodeType === 'watchrock' && s.coverage >= 5) ?? spots[0];
          } else if (nextSpec.type === 'arcane' || nextSpec.type === 'frost') {
            chosen =
              spots.find((s) => s.nodeType === 'leyline' && s.coverage >= 5) ?? spots[0];
          }

          if (chosen) {
            const built = engine.buildTower(nextSpec.type, chosen.col, chosen.row);
            if (built) {
              towerBranches.set(built.id, nextSpec.branch);
              if (nextSpec.type === 'watchtower' && nextSpec.branch === 'A') {
                engine.setTargetPriority(built.id, 'strong');
              }
              continue;
            }
          }
        }
      }

      // Upgrade lowest-level tower that we can afford
      const upgradable = engine.towers
        .filter((t) => t.level < 3)
        .sort((a, b) => a.level - b.level);

      let upgraded = false;
      for (const t of upgradable) {
        const opts = engine.getUpgradeOptions(t.id);
        const prefBranch = towerBranches.get(t.id) ?? 'A';
        const pick = t.level === 1 ? opts[0] : opts.find((o) => o.branch === prefBranch) ?? opts[0];
        if (pick && pick.canAfford) {
          engine.upgradeTower(t.id, pick.branch ?? undefined);
          upgraded = true;
          break;
        }
      }

      if (!upgraded) break;
    }
  }

  function castTacticalSpells(): void {
    if (engine.phase !== 'wave' || engine.enemies.length === 0) return;

    const lead = engine.enemies
      .slice()
      .sort((a, b) => (b.isBoss ? 100 : 0) + b.dist - ((a.isBoss ? 100 : 0) + a.dist))[0];
    if (!lead) return;

    const progress = lead.dist / engine.map.totalPathLength;

    // Cast Frost Nova on bosses or dense late packs
    if (
      engine.spells.frostnova.cooldownRemaining <= 0 &&
      engine.mana >= engine.getEffectiveSpellCost('frostnova') &&
      (lead.isBoss || (progress > 0.45 && engine.enemies.length >= 6))
    ) {
      engine.castSpell('frostnova', lead.x, lead.y);
    }

    // Cast Meteor on bosses or clusters pushing past 40%
    if (
      engine.spells.meteor.cooldownRemaining <= 0 &&
      engine.mana >= engine.getEffectiveSpellCost('meteor') &&
      (lead.isBoss || (progress > 0.4 && engine.enemies.length >= 5))
    ) {
      engine.castSpell('meteor', lead.x, lead.y);
    }

    // Cast Summon Vanguard to catch fast ground leaks past 60%
    const groundLead = engine.enemies
      .filter((e) => !e.isFlying)
      .sort((a, b) => b.dist - a.dist)[0];
    if (
      groundLead &&
      groundLead.dist / engine.map.totalPathLength > 0.6 &&
      engine.spells.vanguard.cooldownRemaining <= 0 &&
      engine.mana >= engine.getEffectiveSpellCost('vanguard')
    ) {
      engine.castSpell('vanguard', groundLead.x, groundLead.y);
    }
  }

  let tick = 0;
  const maxTicks = 80000;

  while (tick < maxTicks) {
    if (engine.phase === 'defeat') break;
    if (engine.phase === 'victory') {
      if (targetWaves <= CAMPAIGN_WAVES) break;
      engine.continueEndless();
    }
    if (engine.wave >= targetWaves && engine.phase === 'prep') {
      break;
    }

    if (engine.phase === 'decree_draft') {
      const best =
        DECREE_PRIORITY.find((id) => engine.pendingDecreeChoices.includes(id)) ??
        engine.pendingDecreeChoices[0];
      engine.chooseDecree(best);
      continue;
    }

    if (engine.phase === 'prep') {
      spendGold();
      engine.startNextWave();
      continue;
    }

    // Active wave step
    engine.update(0.1);
    tick++;
    if (tick % 10 === 0) {
      spendGold();
      castTacticalSpells();
    }
  }

  return {
    won: engine.campaignWon,
    reachedWave: engine.wave,
    lives: engine.lives,
    goldEarned: engine.stats.totalGoldEarned,
    towersBuilt: engine.stats.towersBuilt,
    spellsCast: engine.stats.spellsCast,
    shatters: engine.stats.shattersTriggered,
    superconducts: engine.stats.superconductsTriggered,
  };
}

describe('Balance & Economy Simulation (Headless 30-Wave Campaigns)', () => {
  it('punishes a weak 2-tower no-upgrade defense with an early defeat', () => {
    const engine = new GameEngine('VALE-5001', 'emerald');
    const spots = rankBuildableSpots(engine);
    engine.buildTower('watchtower', spots[0].col, spots[0].row);
    engine.buildTower('watchtower', spots[1].col, spots[1].row);

    let ticks = 0;
    while (engine.phase !== 'defeat' && engine.wave < 15 && ticks < 25000) {
      if (engine.phase === 'prep') engine.startNextWave();
      if (engine.phase === 'decree_draft') {
        engine.chooseDecree(engine.pendingDecreeChoices[0]);
      }
      engine.update(0.1);
      ticks++;
    }

    expect(engine.phase).toBe('defeat');
    expect(engine.wave).toBeLessThan(12);
  });

  it('allows a smart mixed-synergy strategy to clear all 30 campaign waves across biomes & seeds', () => {
    const scenarios: Array<{ seed: string; biome: BiomeId }> = [
      { seed: 'VALE-4821', biome: 'emerald' },
      { seed: 'VALE-9012', biome: 'emerald' },
      { seed: 'MOOR-7392', biome: 'ashen' },
      { seed: 'PEAK-1054', biome: 'frostpeak' },
    ];

    for (const s of scenarios) {
      const res = runAutomatedStrategy(s.seed, s.biome, CAMPAIGN_WAVES);
      expect(
        res.won,
        `Seed ${s.seed} (${s.biome}) failed at wave ${res.reachedWave}, lives=${res.lives}, goldEarned=${res.goldEarned}`,
      ).toBe(true);
      expect(res.lives).toBeGreaterThan(0);
      expect(res.goldEarned).toBeGreaterThan(5000);
      expect(res.shatters + res.superconducts).toBeGreaterThan(0);
    }
  }, 30000);

  it('supports continuing past Wave 30 into Endless Ascension (Waves 31-33)', () => {
    const res = runAutomatedStrategy('VALE-4821', 'emerald', 33);
    expect(res.won).toBe(true);
    expect(res.reachedWave).toBeGreaterThanOrEqual(31);
  }, 20000);
});
