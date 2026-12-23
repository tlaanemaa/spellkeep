import { describe, expect, it } from 'vitest';
import {
  BIOMES,
  DECREES,
  ENEMIES,
  GRID_COLS,
  GRID_ROWS,
  GameEngine,
  TOWERS,
  countPathTurns,
  generateMap,
  getWaveDefinition,
  getWavePreview,
  isValidNonAdjacentPath,
  loadActiveRun,
  loadHighScores,
  loadSettings,
  samplePath,
  saveActiveRun,
} from '../src/game/index.ts';
import type { BiomeId, TowerType } from '../src/game/types.ts';

function findAdjacentGrass(engine: GameEngine, minOrthoRoads = 1): { col: number; row: number } {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let r = 1; r < GRID_ROWS - 1; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      if (!engine.canBuild(c, r)) continue;
      let count = 0;
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        if (
          nc >= 0 &&
          nc < GRID_COLS &&
          nr >= 0 &&
          nr < GRID_ROWS &&
          engine.map.tiles[nr][nc] === 'road'
        ) {
          count++;
        }
      }
      if (count >= minOrthoRoads) return { col: c, row: r };
    }
  }
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      if (engine.canBuild(c, r)) return { col: c, row: r };
    }
  }
  throw new Error('No buildable grass found');
}

describe('Procedural Map Generator Invariants', () => {
  it('satisfies all path, node, and tile invariants across 100 seeds × 3 biomes', () => {
    const biomes: BiomeId[] = ['emerald', 'ashen', 'frostpeak'];

    for (const biome of biomes) {
      const minLen = BIOMES[biome].modifiers.minPathLength;
      for (let i = 0; i < 100; i++) {
        const seed = `TEST-${biome.toUpperCase()}-${1000 + i}`;
        const map = generateMap(seed, biome);

        expect(map.cols).toBe(GRID_COLS);
        expect(map.rows).toBe(GRID_ROWS);
        expect(map.portalTile.row).toBe(0);
        expect(map.gateTile.row).toBe(GRID_ROWS - 1);
        expect(map.pathTiles.length).toBeGreaterThanOrEqual(minLen);
        expect(map.pathTiles.length).toBeLessThanOrEqual(40);
        expect(countPathTurns(map.pathTiles)).toBeGreaterThanOrEqual(4);
        expect(isValidNonAdjacentPath(map.pathTiles, minLen, 40, 4)).toBe(true);

        // Special nodes: 3-4, all on grass, distinct
        expect(map.specialNodes.length).toBeGreaterThanOrEqual(3);
        expect(map.specialNodes.length).toBeLessThanOrEqual(4);
        const nodeKeys = new Set<string>();
        for (const n of map.specialNodes) {
          expect(map.tiles[n.row][n.col]).toBe('grass');
          const key = `${n.col},${n.row}`;
          expect(nodeKeys.has(key)).toBe(false);
          nodeKeys.add(key);
        }

        // Blocked tiles: 4-7
        let blockedCount = 0;
        for (let r = 0; r < GRID_ROWS; r++) {
          for (let c = 0; c < GRID_COLS; c++) {
            if (map.tiles[r][c] === 'blocked') blockedCount++;
          }
        }
        expect(blockedCount).toBeGreaterThanOrEqual(4);
        expect(blockedCount).toBeLessThanOrEqual(7);

        // Smooth polyline monotonic distances & valid sampling
        expect(map.totalPathLength).toBeGreaterThan(minLen - 2);
        for (let j = 1; j < map.polyline.length; j++) {
          expect(map.polyline[j].dist).toBeGreaterThan(map.polyline[j - 1].dist);
        }
        const mid = samplePath(map, map.totalPathLength * 0.5);
        expect(mid.x).toBeGreaterThanOrEqual(0);
        expect(mid.x).toBeLessThanOrEqual(GRID_COLS);
        expect(mid.y).toBeGreaterThanOrEqual(0);
        expect(mid.y).toBeLessThanOrEqual(GRID_ROWS);
      }
    }
  });

  it('is strictly deterministic for identical seeds', () => {
    const a = generateMap('VALE-4821', 'emerald');
    const b = generateMap('VALE-4821', 'emerald');
    expect(a.pathTiles).toEqual(b.pathTiles);
    expect(a.specialNodes).toEqual(b.specialNodes);
    expect(a.tiles).toEqual(b.tiles);
  });
});

describe('Towers, Upgrades, Selling & Auras', () => {
  it('builds, upgrades through Lv2 and Tier-3 A/B, and refunds 75% on sell for all 6 towers', () => {
    const types: TowerType[] = ['watchtower', 'arcane', 'bombard', 'frost', 'barracks', 'sunforge'];

    for (const type of types) {
      for (const branch of ['A', 'B'] as const) {
        const engine = new GameEngine('VALE-1234', 'emerald');
        engine.gold = 2000;
        const pos = findAdjacentGrass(engine);
        const tower = engine.buildTower(type, pos.col, pos.row);
        expect(tower).not.toBeNull();
        expect(tower!.level).toBe(1);

        expect(engine.upgradeTower(tower!.id)).toBe(true);
        expect(tower!.level).toBe(2);

        expect(engine.upgradeTower(tower!.id, branch)).toBe(true);
        expect(tower!.level).toBe(3);
        expect(tower!.branch).toBe(branch);

        const expectedInvested =
          TOWERS[type].lv1.cost +
          TOWERS[type].lv2.cost +
          (branch === 'A' ? TOWERS[type].lv3A.cost : TOWERS[type].lv3B.cost);
        expect(tower!.totalInvestedGold).toBe(expectedInvested);

        const goldBeforeSell = engine.gold;
        const refund = engine.sellTower(tower!.id);
        expect(refund).toBe(Math.round(expectedInvested * 0.75));
        expect(engine.gold).toBe(goldBeforeSell + refund);
        expect(engine.towers.length).toBe(0);
      }
    }
  });

  it('applies Sun Forge aura and Power Node buffs to effective tower stats', () => {
    const engine = new GameEngine('VALE-2025', 'emerald');
    engine.gold = 2000;

    // Find two adjacent buildable grass tiles
    let spotA: { col: number; row: number } | null = null;
    let spotB: { col: number; row: number } | null = null;
    outer: for (let r = 1; r < GRID_ROWS - 1; r++) {
      for (let c = 0; c < GRID_COLS - 1; c++) {
        if (
          engine.canBuild(c, r) &&
          engine.canBuild(c + 1, r) &&
          !engine.getSpecialNode(c, r) &&
          !engine.getSpecialNode(c + 1, r)
        ) {
          spotA = { col: c, row: r };
          spotB = { col: c + 1, row: r };
          break outer;
        }
      }
    }
    expect(spotA).not.toBeNull();
    expect(spotB).not.toBeNull();

    const watch = engine.buildTower('watchtower', spotA!.col, spotA!.row)!;
    const baseStats = engine.getEffectiveTowerStats(watch);

    const forge = engine.buildTower('sunforge', spotB!.col, spotB!.row)!;
    const buffedStats = engine.getEffectiveTowerStats(watch);

    expect(buffedStats.damage).toBeGreaterThan(baseStats.damage);
    expect(buffedStats.fireRate).toBeGreaterThan(baseStats.fireRate);
    expect(buffedStats.buffs).toContain('Sun Forge Aura');

    // Upgrade Sun Forge to Lv3A Warbanner Sanctum for even stronger aura
    engine.upgradeTower(forge.id);
    engine.upgradeTower(forge.id, 'A');
    const maxBuffed = engine.getEffectiveTowerStats(watch);
    expect(maxBuffed.damage).toBeGreaterThan(buffedStats.damage);
    expect(maxBuffed.critChance).toBeGreaterThan(baseStats.critChance);
  });
});

describe('Combat Synergies: Shatter, Superconduct, Arcane Mark & Rime', () => {
  it('triggers +50% Shatter physical bonus on Frozen enemies and +85% with Shatterglass Arrows', () => {
    const engine = new GameEngine('VALE-3333', 'emerald');
    const e1 = engine.spawnEnemy('goblin', 10, 1, 5);
    const e2 = engine.spawnEnemy('goblin', 10, 1, 5);
    e2.freezeTimer = 2.0;

    const normalDmg = engine.applyDamage(e1, 100, 'physical');
    const shatterDmg = engine.applyDamage(e2, 100, 'physical');
    expect(normalDmg).toBeCloseTo(100, 1);
    expect(shatterDmg).toBeCloseTo(150, 1);
    expect(engine.stats.shattersTriggered).toBe(1);

    // With Shatterglass Arrows decree
    engine.decrees.push('shatterglass_arrows');
    const e3 = engine.spawnEnemy('goblin', 10, 1, 5);
    e3.freezeTimer = 2.0;
    const upgradedShatter = engine.applyDamage(e3, 100, 'physical');
    expect(upgradedShatter).toBeCloseTo(185, 1);
  });

  it('triggers +35% Superconduct lightning bonus on Chilled foes and +70% with Chain Reaction', () => {
    const engine = new GameEngine('VALE-4444', 'emerald');
    const dry = engine.spawnEnemy('goblin', 10, 1, 5);
    const chilled = engine.spawnEnemy('goblin', 10, 1, 5);
    chilled.slowTimer = 3.0;
    chilled.slowFactor = 0.4;

    const dryDmg = engine.applyDamage(dry, 100, 'magic', { isLightning: true });
    const superDmg = engine.applyDamage(chilled, 100, 'magic', { isLightning: true });
    expect(dryDmg).toBeCloseTo(100, 1);
    expect(superDmg).toBeCloseTo(135, 1);
    expect(engine.stats.superconductsTriggered).toBe(1);

    engine.decrees.push('chain_reaction');
    const chilled2 = engine.spawnEnemy('goblin', 10, 1, 5);
    chilled2.slowTimer = 3.0;
    const boosted = engine.applyDamage(chilled2, 100, 'magic', { isLightning: true });
    expect(boosted).toBeCloseTo(170, 1);
  });

  it('stacks Arcane Mark and Rime Conduit amplification cleanly', () => {
    const engine = new GameEngine('VALE-5555', 'emerald');
    const target = engine.spawnEnemy('orc', 10, 1, 5);
    target.markTimer = 3.5;
    target.markBonus = 0.2;
    target.rimeAmpTimer = 3.0;
    target.rimeAmpBonus = 0.25;

    // 100 * 1.2 (Mark) * 1.25 (Rime) = 150 magic dmg (orc has 0 MR)
    const dealt = engine.applyDamage(target, 100, 'magic');
    expect(dealt).toBeCloseTo(150, 1);
  });
});

describe('Barracks Blocking, Rally Point & Flying Bypass', () => {
  it('blocks ground enemies with knights while flying Gargoyles fly past unblocked', () => {
    const engine = new GameEngine('VALE-6666', 'emerald');
    engine.gold = 500;
    const spot = findAdjacentGrass(engine, 1);
    const barracks = engine.buildTower('barracks', spot.col, spot.row)!;
    expect(engine.knights.length).toBe(2);

    // Relocate rally point to a valid road tile
    const validRally = engine.getValidRallyTiles(barracks.id);
    expect(validRally.length).toBeGreaterThan(0);
    expect(engine.setRallyPoint(barracks.id, validRally[0].col, validRally[0].row)).toBe(true);

    // Put engine in wave phase and spawn a ground orc and a flying gargoyle near rally point
    engine.phase = 'wave';
    const rallyPt = barracks.rallyPoint!;
    // Find approximate path dist of rally tile
    const idx = engine.map.pathTiles.findIndex(
      (pt) => pt.col === validRally[0].col && pt.row === validRally[0].row,
    );
    const startDist = Math.max(0.5, idx - 0.5);

    const orc = engine.spawnEnemy('orc', 2, 1, startDist);
    const gargoyle = engine.spawnEnemy('gargoyle', 2, 1, startDist);
    const initialGargDist = gargoyle.dist;

    for (let i = 0; i < 60; i++) {
      engine.update(0.05);
    }

    // Orc should have been intercepted near rally point (or slain), while Gargoyle flew past!
    const orcBlockedOrDead =
      orc.dead || orc.engagedKnightId !== null || Math.hypot(orc.x - rallyPt.x, orc.y - rallyPt.y) < 1.8;
    expect(orcBlockedOrDead).toBe(true);
    expect(gargoyle.engagedKnightId).toBeNull();
    expect(gargoyle.dist).toBeGreaterThan(initialGargDist + 2.0);
  });
});

describe('Royal Spells', () => {
  it('casts Meteor Strike, Frost Nova, and Summon Vanguard accurately', () => {
    const engine = new GameEngine('VALE-7777', 'emerald');
    engine.phase = 'wave';
    engine.wave = 5;
    engine.mana = 100;

    const e = engine.spawnEnemy('ogre', 2, 1, 8);

    // Frost Nova freezes immediately
    expect(engine.castSpell('frostnova', e.x, e.y)).toBe(true);
    expect(e.freezeTimer).toBeGreaterThan(2.5);
    expect(engine.spells.frostnova.cooldownRemaining).toBeGreaterThan(0);

    // Meteor Strike telegraphs for 0.45s then impacts and leaves a burn zone
    const hpBeforeMeteor = e.hp;
    expect(engine.castSpell('meteor', e.x, e.y)).toBe(true);
    expect(engine.pendingMeteors.length).toBe(1);
    for (let i = 0; i < 12; i++) engine.update(0.05);
    expect(engine.pendingMeteors.length).toBe(0);
    expect(e.hp).toBeLessThan(hpBeforeMeteor);
    expect(engine.hazards.some((h) => h.kind === 'burn')).toBe(true);

    // Summon Vanguard spawns 2 spectral knights on the road
    engine.mana = 100;
    expect(engine.castSpell('vanguard', e.x, e.y)).toBe(true);
    const vanguards = engine.knights.filter((k) => k.isVanguard);
    expect(vanguards.length).toBe(2);
    expect(vanguards[0].lifetime).toBeCloseTo(16, 1);
  });
});

describe('Enemy & Boss Special Abilities', () => {
  it('splits Plague Slime into 3 Mini-Slimes and Siege Ram into 4 Goblins on death', () => {
    const engine = new GameEngine('VALE-8888', 'emerald');
    engine.phase = 'wave';

    const slime = engine.spawnEnemy('slime', 1, 1, 6);
    engine.applyDamage(slime, 9999, 'true');
    const minis = engine.enemies.filter((e) => e.type === 'minislime');
    expect(minis.length).toBe(3);

    const ram = engine.spawnEnemy('ram', 1, 1, 8);
    engine.applyDamage(ram, 9999, 'true');
    const gobs = engine.enemies.filter((e) => e.type === 'goblin');
    expect(gobs.length).toBe(4);
  });

  it('triggers Necro Acolyte heal, Gruk warcry, Malakor summon, and Ignis Rex tower scorch', () => {
    const engine = new GameEngine('VALE-9999', 'emerald');
    engine.phase = 'wave';
    engine.gold = 500;

    // Acolyte heals nearby wounded orc
    const orc = engine.spawnEnemy('orc', 2, 1, 6);
    orc.hp = orc.maxHp * 0.5;
    const acolyte = engine.spawnEnemy('acolyte', 1, 1, 6.2);
    acolyte.abilityTimer = 0.05;
    engine.update(0.1);
    expect(orc.hp).toBeGreaterThan(orc.maxHp * 0.5);

    // Gruk warcry buffs speed
    const gruk = engine.spawnEnemy('boss_gruk', 1, 1, 10);
    gruk.abilityTimer = 0.05;
    engine.update(0.1);
    expect(gruk.speedBuffTimer).toBeGreaterThan(2.0);
    expect(gruk.speedBuffFactor).toBeGreaterThan(0.2);

    // Malakor summons 3 skeletons
    const malakor = engine.spawnEnemy('boss_malakor', 1, 1, 12);
    malakor.abilityTimer = 0.05;
    engine.update(0.1);
    expect(engine.enemies.filter((e) => e.type === 'skeleton').length).toBe(3);

    // Ignis Rex scorches nearest tower for 3s
    const spot = findAdjacentGrass(engine, 1);
    const tower = engine.buildTower('watchtower', spot.col, spot.row)!;
    const ignis = engine.spawnEnemy('boss_ignis', 1, 1, 0);
    ignis.x = tower.col + 0.5;
    ignis.y = tower.row + 0.5;
    ignis.abilityTimer = 0.05;
    engine.update(0.1);
    expect(tower.scorchedTimer).toBeGreaterThan(2.5);
  });
});

describe('Royal Decrees, Waves & Lossless Serialization', () => {
  it('contains 22 unique decrees and drafts cleanly after Wave 4', () => {
    expect(DECREES.length).toBeGreaterThanOrEqual(22);
    const ids = new Set(DECREES.map((d) => d.id));
    expect(ids.size).toBe(DECREES.length);

    const engine = new GameEngine('VALE-4040', 'emerald');
    engine.wave = 3;
    engine.startNextWave(); // Wave 4
    // Instantly clear wave 4
    engine['spawnQueue'] = [];
    engine.enemies = [];
    engine.update(0.05);

    expect(engine.phase).toBe('decree_draft');
    expect(engine.pendingDecreeChoices.length).toBe(3);
    const chosenId = engine.pendingDecreeChoices[0];
    expect(engine.chooseDecree(chosenId)).toBe(true);
    expect(engine.hasDecree(chosenId)).toBe(true);
    expect(engine.phase).toBe('prep');
  });

  it('generates all 30 campaign waves + endless waves and previews cleanly', () => {
    expect(Object.keys(ENEMIES).length).toBe(16);
    for (let w = 1; w <= 35; w++) {
      const def = getWaveDefinition(w, 'VALE-1010');
      const prev = getWavePreview(w, 'VALE-1010');
      expect(def.groups.length).toBeGreaterThan(0);
      expect(prev.entries.length).toBeGreaterThan(0);
      if (w === 10 || w === 20 || w === 30 || w === 35) {
        expect(def.isBossWave).toBe(true);
        expect(prev.threatTags).toContain('Boss');
      }
    }
  });

  it('roundtrips serialize() / deserialize() losslessly and continues deterministically', () => {
    const engine = new GameEngine('PEAK-7741', 'frostpeak');
    engine.gold = 600;
    const spot = findAdjacentGrass(engine, 1);
    engine.buildTower('watchtower', spot.col, spot.row);
    const spot2 = findAdjacentGrass(engine, 1);
    engine.buildTower('frost', spot2.col, spot2.row);
    engine.startNextWave();

    for (let i = 0; i < 45; i++) {
      engine.update(0.05);
    }

    const snapshot = JSON.parse(JSON.stringify(engine.serialize()));
    const restored = GameEngine.deserialize(snapshot);

    expect(restored.seed).toBe(engine.seed);
    expect(restored.biome).toBe(engine.biome);
    expect(restored.gold).toBe(engine.gold);
    expect(restored.wave).toBe(engine.wave);
    expect(restored.towers.length).toBe(engine.towers.length);
    expect(restored.enemies.length).toBe(engine.enemies.length);

    // Step both engines identically and verify identical deterministic outcomes
    for (let i = 0; i < 60; i++) {
      engine.update(0.05);
      restored.update(0.05);
    }

    expect(restored.gold).toBe(engine.gold);
    expect(restored.lives).toBe(engine.lives);
    expect(restored.score).toBe(engine.score);
    expect(restored.stats).toEqual(engine.stats);
    expect(restored.enemies.length).toBe(engine.enemies.length);
  });

  it('handles storage helpers safely in non-browser Node environments', () => {
    const engine = new GameEngine('MOOR-1111', 'ashen');
    expect(saveActiveRun(engine.serialize())).toBe(false);
    expect(loadActiveRun()).toBeNull();
    expect(loadHighScores().emerald.bestWave).toBe(0);
    expect(loadSettings().speed).toBe(1);
  });
});
