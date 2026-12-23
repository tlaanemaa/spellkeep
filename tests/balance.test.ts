import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_WAVES,
  GRID_COLS,
  GRID_ROWS,
  GameEngine,
  type BiomeId,
  type DifficultyId,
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
        if (d <= 3.2) coverage += d <= 1.5 ? 1.5 : 1.0;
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
  difficulty: DifficultyId = 'knight',
  targetWaves = CAMPAIGN_WAVES,
  options: { useSpells?: boolean; maxLevel?: number } = {},
): {
  won: boolean;
  reachedWave: number;
  lives: number;
  goldEarned: number;
  towersBuilt: number;
  mythicsBuilt: number;
  activeLinks: number;
  combosTriggered: number;
  spellsCast: number;
  shatters: number;
  superconducts: number;
} {
  const engine = new GameEngine(seed, biome, difficulty);

  // Combo-focused roster spanning all 6 towers & multiple Symbiosis links
  const desiredPlan: Array<{ type: TowerType; branch: TowerBranch }> = [
    { type: 'watchtower', branch: 'B' }, // Crossbow -> Siege Ballista
    { type: 'frost', branch: 'A' }, // Glacier Sanctum -> Absolute Zero
    { type: 'arcane', branch: 'A' }, // Stormcaller -> Tempest Archon (Stormfrost!)
    { type: 'barracks', branch: 'A' }, // Paladin Order -> Seraphim Templars (Frostguard + Runic Aegis!)
    { type: 'bombard', branch: 'A' }, // Dragonfire Mortar -> Hellfire Leviathan (Shatterburst + Venomfire!)
    { type: 'sunforge', branch: 'A' }, // Warbanner -> Solstice Citadel (Solar Marksmen + Astral Prism + Solar Inquisition!)
    { type: 'watchtower', branch: 'A' }, // Longbow -> Sylvan Grandmasters (Boss/Elite %HP poison!)
    { type: 'arcane', branch: 'B' }, // Eldritch Hexer -> Chronomancer (MR strip + Warp!)
    { type: 'bombard', branch: 'B' }, // Thunderstone -> Titan Earthshaker
    { type: 'frost', branch: 'B' }, // Rime Conduit -> Boreal Maelstrom
    { type: 'watchtower', branch: 'B' }, // Extra anti-air Ballista
    { type: 'arcane', branch: 'A' }, // Extra Tempest Archon
    { type: 'barracks', branch: 'B' }, // Spellblades -> Astral Blademasters
    { type: 'sunforge', branch: 'B' }, // Royal Treasury -> Imperial Mint
  ];

  const useSpells = options.useSpells ?? true;
  const maxUpgradeLevel = options.maxLevel ?? 5;
  const towerBranches = new Map<string, TowerBranch>();

  function scoreSpot(
    spot: BuildCandidate,
    type: TowerType,
  ): number {
    let score = spot.coverage * 1.1;
    // Strongly reward Symbiosis link formation!
    const symMatches = engine.previewSymbiosisAt(type, spot.col, spot.row);
    score += symMatches.length * 4.5;

    if (type === 'sunforge') {
      const adj = engine.towers.filter(
        (t) => Math.abs(t.col - spot.col) <= 1 && Math.abs(t.row - spot.row) <= 1,
      ).length;
      score = adj * 5.0 + symMatches.length * 4.0 + spot.coverage * 0.5;
      if (spot.nodeType === 'wellspring') score += 3.0;
    } else if (type === 'watchtower' || type === 'bombard') {
      if (spot.nodeType === 'watchrock') score += 5.0;
    } else if (type === 'arcane' || type === 'frost') {
      if (spot.nodeType === 'leyline') score += 5.0;
    } else if (type === 'barracks') {
      // Barracks prefers road-adjacent chokepoint spots
      const adjRoads = engine.map.pathTiles.filter(
        (pt) => Math.hypot(pt.col - spot.col, pt.row - spot.row) <= 1.5,
      ).length;
      score += adjRoads * 2.5;
    }
    return score;
  }

  function spendGold(): void {
    let safety = 24;
    while (safety-- > 0) {
      const targetTowerCount = Math.min(desiredPlan.length, 3 + Math.floor(engine.wave * 0.45));
      const needsMoreTowers = engine.towers.length < targetTowerCount;

      // Prioritize getting early core roster, then push Lv3 -> Lv4 -> Lv5 Mythic spikes!
      const lowestLevel = engine.towers.reduce((m, t) => Math.min(m, t.level), 5);
      const shouldUpgradeFirst =
        !needsMoreTowers ||
        (engine.wave >= 7 && lowestLevel < 2) ||
        (engine.wave >= 13 && engine.towers.filter((t) => t.level >= 4).length < Math.floor(engine.wave / 4)) ||
        (engine.wave >= 20 && engine.towers.filter((t) => t.level === 5).length < Math.floor((engine.wave - 17) / 3));

      if (!shouldUpgradeFirst && needsMoreTowers) {
        const nextSpec = desiredPlan[engine.towers.length];
        const cost = engine.getBuildCost(nextSpec.type);
        if (engine.gold >= cost) {
          const spots = rankBuildableSpots(engine);
          let chosen = spots[0];
          let bestScore = -Infinity;
          for (const s of spots.slice(0, 22)) {
            const sc = scoreSpot(s, nextSpec.type);
            if (sc > bestScore) {
              bestScore = sc;
              chosen = s;
            }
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

      // Decide which tower to upgrade next:
      // Push core DPS/combo towers to Lv4 and Lv5 Mythic in mid/late waves
      const upgradable = engine.towers
        .filter((t) => t.level < maxUpgradeLevel)
        .sort((a, b) => {
          // After wave 18, prioritize finishing a Lv4 into Lv5 Mythic!
          if (engine.wave >= 18) {
            const aReadyMythic = a.level === 4 ? 0 : 1;
            const bReadyMythic = b.level === 4 ? 0 : 1;
            if (aReadyMythic !== bReadyMythic) return aReadyMythic - bReadyMythic;
          }
          // After wave 11, prioritize pushing Lv3 into Lv4 Branch!
          if (engine.wave >= 11) {
            const aReadyBranch = a.level === 3 ? 0 : 1;
            const bReadyBranch = b.level === 3 ? 0 : 1;
            if (aReadyBranch !== bReadyBranch) return aReadyBranch - bReadyBranch;
          }
          return a.level - b.level;
        });

      let upgraded = false;
      for (const t of upgradable) {
        const opts = engine.getUpgradeOptions(t.id);
        const prefBranch = towerBranches.get(t.id) ?? 'A';
        const pick =
          t.level === 3
            ? opts.find((o) => o.branch === prefBranch) ?? opts[0]
            : opts[0];
        if (pick && pick.canAfford) {
          engine.upgradeTower(t.id, pick.branch ?? undefined);
          upgraded = true;
          break;
        }
      }

      if (!upgraded && needsMoreTowers) {
        const nextSpec = desiredPlan[engine.towers.length];
        const cost = engine.getBuildCost(nextSpec.type);
        if (engine.gold >= cost) {
          const spots = rankBuildableSpots(engine);
          let chosen = spots[0];
          let bestScore = -Infinity;
          for (const s of spots.slice(0, 22)) {
            const sc = scoreSpot(s, nextSpec.type);
            if (sc > bestScore) {
              bestScore = sc;
              chosen = s;
            }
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

      if (!upgraded) break;
    }
  }

  function castTacticalSpells(): void {
    if (engine.phase !== 'wave' || engine.enemies.length === 0) return;

    const lead = engine.enemies
      .slice()
      .sort(
        (a, b) =>
          (b.isBoss ? 100 : b.isElite ? 20 : 0) +
          b.dist -
          ((a.isBoss ? 100 : a.isElite ? 20 : 0) + a.dist),
      )[0];
    if (!lead) return;

    const progress = lead.dist / engine.map.totalPathLength;

    if (
      engine.spells.frostnova.cooldownRemaining <= 0 &&
      engine.mana >= engine.getEffectiveSpellCost('frostnova') &&
      (lead.isBoss || lead.isElite || (progress > 0.42 && engine.enemies.length >= 6))
    ) {
      engine.castSpell('frostnova', lead.x, lead.y);
    }

    if (
      engine.spells.meteor.cooldownRemaining <= 0 &&
      engine.mana >= engine.getEffectiveSpellCost('meteor') &&
      (lead.isBoss || lead.isElite || (progress > 0.38 && engine.enemies.length >= 5))
    ) {
      engine.castSpell('meteor', lead.x, lead.y);
    }

    const groundLead = engine.enemies
      .filter((e) => !e.isFlying)
      .sort((a, b) => b.dist - a.dist)[0];
    if (
      groundLead &&
      groundLead.dist / engine.map.totalPathLength > 0.58 &&
      engine.spells.vanguard.cooldownRemaining <= 0 &&
      engine.mana >= engine.getEffectiveSpellCost('vanguard')
    ) {
      engine.castSpell('vanguard', groundLead.x, groundLead.y);
    }
  }

  let tick = 0;
  const maxTicks = 90000;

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

    engine.update(0.1);
    tick++;
    if (tick % 10 === 0) {
      spendGold();
      if (useSpells) castTacticalSpells();
    }
  }

  return {
    won: engine.campaignWon,
    reachedWave: engine.wave,
    lives: engine.lives,
    goldEarned: engine.stats.totalGoldEarned,
    towersBuilt: engine.stats.towersBuilt,
    mythicsBuilt: engine.towers.filter((t) => t.level === 5).length,
    activeLinks: engine.getActiveSymbiosisLinks().length,
    combosTriggered: engine.stats.combosTriggered,
    spellsCast: engine.stats.spellsCast,
    shatters: engine.stats.shattersTriggered,
    superconducts: engine.stats.superconductsTriggered,
  };
}

describe('Balance & Economy Simulation (SPELLKEEP v2.0 Headless Campaigns)', () => {
  it('punishes a casual uncombo-ed 5-tower Lv1-Lv2 defense with defeat before Wave 15 on Knight', () => {
    const engine = new GameEngine('VALE-5001', 'emerald', 'knight');
    const spots = rankBuildableSpots(engine);
    // Spread 5 basic watchtowers/bombards without combos or deep upgrades
    const chosenSpots: BuildCandidate[] = [];
    for (const s of spots) {
      if (chosenSpots.every((p) => Math.hypot(p.col - s.col, p.row - s.row) > 2.5)) {
        chosenSpots.push(s);
        if (chosenSpots.length >= 5) break;
      }
    }

    let ticks = 0;
    let builtCount = 0;
    while (engine.phase !== 'defeat' && engine.wave < 16 && ticks < 35000) {
      if (engine.phase === 'prep') {
        while (builtCount < chosenSpots.length && engine.gold >= engine.getBuildCost('watchtower')) {
          const sp = chosenSpots[builtCount];
          engine.buildTower('watchtower', sp.col, sp.row);
          builtCount++;
        }
        // Upgrade up to Lv2 only
        for (const t of engine.towers) {
          if (t.level < 2) engine.upgradeTower(t.id);
        }
        engine.startNextWave();
      }
      if (engine.phase === 'decree_draft') {
        engine.chooseDecree(engine.pendingDecreeChoices[0]);
      }
      engine.update(0.1);
      ticks++;
    }

    expect(engine.phase).toBe('defeat');
    expect(engine.wave).toBeLessThan(15);
  });

  it('allows a smart Symbiosis + Lv4-Lv5 defense to clear all 30 waves on Knight across all 3 biomes', () => {
    const scenarios: Array<{ seed: string; biome: BiomeId }> = [
      { seed: 'VALE-4821', biome: 'emerald' },
      { seed: 'VALE-9012', biome: 'emerald' },
      { seed: 'MOOR-7392', biome: 'ashen' },
      { seed: 'PEAK-1054', biome: 'frostpeak' },
    ];

    for (const s of scenarios) {
      const res = runAutomatedStrategy(s.seed, s.biome, 'knight', CAMPAIGN_WAVES);
      expect(
        res.won,
        `Seed ${s.seed} (${s.biome}) failed at wave ${res.reachedWave}, lives=${res.lives}, goldEarned=${res.goldEarned}, mythics=${res.mythicsBuilt}, links=${res.activeLinks}`,
      ).toBe(true);
      expect(res.lives).toBeGreaterThan(0);
      expect(res.activeLinks).toBeGreaterThanOrEqual(3);
      expect(res.mythicsBuilt).toBeGreaterThanOrEqual(2);
      expect(res.combosTriggered).toBeGreaterThan(0);
    }
  }, 40000);

  it('makes Squire comfortably winnable and Archmage a punishing master challenge', () => {
    const squire = runAutomatedStrategy('VALE-4821', 'emerald', 'squire', CAMPAIGN_WAVES);
    const archmage = runAutomatedStrategy('VALE-4821', 'emerald', 'archmage', CAMPAIGN_WAVES);
    const archmageNoMythic = runAutomatedStrategy(
      'VALE-4821',
      'emerald',
      'archmage',
      CAMPAIGN_WAVES,
      { useSpells: false, maxLevel: 3 },
    );

    expect(squire.won).toBe(true);
    expect(squire.lives).toBeGreaterThanOrEqual(18);
    expect(archmage.lives).toBeLessThan(squire.lives);
    expect(archmage.mythicsBuilt).toBeLessThanOrEqual(squire.mythicsBuilt);
    // Without Lv4-Lv5 ascensions and spells, Archmage crushes the defense
    expect(archmageNoMythic.won).toBe(false);
  }, 35000);

  it('supports continuing past Wave 30 into Endless Ascension (Waves 31-33)', () => {
    const res = runAutomatedStrategy('VALE-4821', 'emerald', 'knight', 33);
    expect(res.won).toBe(true);
    expect(res.reachedWave).toBeGreaterThanOrEqual(31);
  }, 25000);
});
