import { describe, expect, it } from 'vitest';
import {
  BIOMES,
  DECREES,
  DIFFICULTIES,
  ENEMIES,
  GRID_COLS,
  GRID_ROWS,
  GameEngine,
  SAVE_STATE_VERSION,
  SYMBIOSIS_LIST,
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

function findAdjacentGrassPair(
  engine: GameEngine,
  avoidNodes = true,
): [{ col: number; row: number }, { col: number; row: number }] {
  for (let r = 1; r < GRID_ROWS - 1; r++) {
    for (let c = 0; c < GRID_COLS - 1; c++) {
      if (
        engine.canBuild(c, r) &&
        engine.canBuild(c + 1, r) &&
        (!avoidNodes || (!engine.getSpecialNode(c, r) && !engine.getSpecialNode(c + 1, r)))
      ) {
        return [
          { col: c, row: r },
          { col: c + 1, row: r },
        ];
      }
    }
  }
  for (let r = 1; r < GRID_ROWS - 1; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      if (engine.canBuild(c, r) && engine.canBuild(c, r + 1)) {
        return [
          { col: c, row: r },
          { col: c, row: r + 1 },
        ];
      }
    }
  }
  throw new Error('No adjacent grass pair found');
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

        expect(map.specialNodes.length).toBeGreaterThanOrEqual(3);
        expect(map.specialNodes.length).toBeLessThanOrEqual(4);
        const nodeKeys = new Set<string>();
        for (const n of map.specialNodes) {
          expect(map.tiles[n.row][n.col]).toBe('grass');
          const key = `${n.col},${n.row}`;
          expect(nodeKeys.has(key)).toBe(false);
          nodeKeys.add(key);
        }

        let blockedCount = 0;
        for (let r = 0; r < GRID_ROWS; r++) {
          for (let c = 0; c < GRID_COLS; c++) {
            if (map.tiles[r][c] === 'blocked') blockedCount++;
          }
        }
        expect(blockedCount).toBeGreaterThanOrEqual(4);
        expect(blockedCount).toBeLessThanOrEqual(7);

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

describe('5-Tier Tower Progression, Upgrades, Stat Deltas & Auras', () => {
  it('builds and upgrades through Lv1 → Lv2 → Lv3 → Lv4A/B → Lv5A/B (Mythic) and refunds 75% on sell for all 6 towers', () => {
    const types: TowerType[] = ['watchtower', 'arcane', 'bombard', 'frost', 'barracks', 'sunforge'];

    for (const type of types) {
      const def = TOWERS[type];
      expect(def.damageSummary.length).toBeGreaterThan(4);
      expect(def.strengths.length).toBeGreaterThanOrEqual(2);
      expect(def.comboHint.length).toBeGreaterThan(5);

      for (const branch of ['A', 'B'] as const) {
        const engine = new GameEngine('VALE-1234', 'emerald');
        engine.gold = 5000;
        const pos = findAdjacentGrass(engine);
        const tower = engine.buildTower(type, pos.col, pos.row)!;
        expect(tower.level).toBe(1);

        // Lv1 -> Lv2
        const opts2 = engine.getUpgradeOptions(tower.id);
        expect(opts2.length).toBe(1);
        expect(opts2[0].targetLevel).toBe(2);
        expect(opts2[0].statDeltas.length).toBeGreaterThan(0);
        expect(engine.upgradeTower(tower.id)).toBe(true);
        expect(tower.level).toBe(2);
        expect(tower.branch).toBeNull();

        // Lv2 -> Lv3
        const opts3 = engine.getUpgradeOptions(tower.id);
        expect(opts3.length).toBe(1);
        expect(opts3[0].targetLevel).toBe(3);
        expect(opts3[0].statDeltas.length).toBeGreaterThan(0);
        expect(engine.upgradeTower(tower.id)).toBe(true);
        expect(tower.level).toBe(3);
        expect(tower.branch).toBeNull();

        // Lv3 -> Lv4 (Branch A/B)
        const opts4 = engine.getUpgradeOptions(tower.id);
        expect(opts4.length).toBe(2);
        expect(opts4[0].targetLevel).toBe(4);
        expect(opts4[0].branch).toBe('A');
        expect(opts4[1].branch).toBe('B');
        expect(opts4[0].statDeltas.length).toBeGreaterThan(0);
        expect(opts4[1].statDeltas.length).toBeGreaterThan(0);
        expect(engine.upgradeTower(tower.id, branch)).toBe(true);
        expect(tower.level).toBe(4);
        expect(tower.branch).toBe(branch);

        // Lv4 -> Lv5 (Mythic Ascension automatically ascends current branch)
        const opts5 = engine.getUpgradeOptions(tower.id);
        expect(opts5.length).toBe(1);
        expect(opts5[0].targetLevel).toBe(5);
        expect(opts5[0].branch).toBe(branch);
        expect(opts5[0].isMythic).toBe(true);
        expect(opts5[0].statDeltas.length).toBeGreaterThan(0);
        expect(engine.upgradeTower(tower.id)).toBe(true);
        expect(tower.level).toBe(5);
        expect(tower.branch).toBe(branch);

        // Maxed out
        expect(engine.getUpgradeOptions(tower.id)).toEqual([]);
        expect(engine.upgradeTower(tower.id)).toBe(false);

        const expectedInvested =
          def.lv1.cost +
          def.lv2.cost +
          def.lv3.cost +
          (branch === 'A' ? def.lv4A.cost + def.lv5A.cost : def.lv4B.cost + def.lv5B.cost);
        expect(tower.totalInvestedGold).toBe(expectedInvested);

        const goldBeforeSell = engine.gold;
        const refund = engine.sellTower(tower.id);
        expect(refund).toBe(Math.round(expectedInvested * 0.75));
        expect(engine.gold).toBe(goldBeforeSell + refund);
        expect(engine.towers.length).toBe(0);
      }
    }
  });

  it('applies Sun Forge aura and upgrades up to Lv5A Solstice Citadel', () => {
    const engine = new GameEngine('VALE-2025', 'emerald');
    engine.gold = 3000;
    const [spotA, spotB] = findAdjacentGrassPair(engine, true);

    const watch = engine.buildTower('watchtower', spotA.col, spotA.row)!;
    const baseStats = engine.getEffectiveTowerStats(watch);

    const forge = engine.buildTower('sunforge', spotB.col, spotB.row)!;
    const buffedStats = engine.getEffectiveTowerStats(watch);

    expect(buffedStats.damage).toBeGreaterThan(baseStats.damage);
    expect(buffedStats.fireRate).toBeGreaterThan(baseStats.fireRate);
    expect(buffedStats.buffs).toContain('Sun Forge Aura');
    expect(buffedStats.symbiosisNames).toContain('Solar Marksmen');

    engine.upgradeTower(forge.id); // Lv2
    engine.upgradeTower(forge.id); // Lv3
    engine.upgradeTower(forge.id, 'A'); // Lv4A Warbanner
    engine.upgradeTower(forge.id); // Lv5A Solstice Citadel
    const maxBuffed = engine.getEffectiveTowerStats(watch);
    expect(maxBuffed.damage).toBeGreaterThan(buffedStats.damage);
    expect(maxBuffed.critChance).toBeGreaterThan(buffedStats.critChance);
  });
});

describe('8 Tower Symbiosis Combos (Proximity, Preview & Live Combat)', () => {
  it('defines all 8 unique Symbiosis combos and previews/activates by proximity', () => {
    expect(SYMBIOSIS_LIST.length).toBe(8);
    const engine = new GameEngine('VALE-4100', 'emerald');
    engine.gold = 2000;
    const [spotA, spotB] = findAdjacentGrassPair(engine, true);

    const arcane = engine.buildTower('arcane', spotA.col, spotA.row)!;
    const preview = engine.previewSymbiosisAt('frost', spotB.col, spotB.row);
    expect(preview.length).toBe(1);
    expect(preview[0].def.id).toBe('stormfrost');
    expect(preview[0].partnerTowerId).toBe(arcane.id);

    const frost = engine.buildTower('frost', spotB.col, spotB.row)!;
    expect(engine.getActiveSymbiosisLinks().length).toBe(1);
    expect(engine.getActiveSymbiosisLinks()[0].id).toBe('stormfrost');
    expect(engine.getTowerSymbiosis(arcane.id).length).toBe(1);
    expect(engine.getEffectiveTowerStats(arcane).symbiosisNames).toContain('Stormfrost Conduit');
    expect(engine.getEffectiveTowerStats(frost).slowDuration).toBeCloseTo(
      TOWERS.frost.lv1.slowDuration * 1.15,
      2,
    );

    // Selling removes link
    engine.sellTower(frost.id);
    expect(engine.getActiveSymbiosisLinks().length).toBe(0);
    expect(engine.getEffectiveTowerStats(arcane).symbiosisNames).toEqual([]);
  });

  it('procs Stormfrost Conduit (+45% Cryo-Lightning & +2 arcs) and Shatterburst Siege (+75% & splinters)', () => {
    // 1. Stormfrost Conduit
    const eng1 = new GameEngine('VALE-4101', 'emerald');
    eng1.gold = 3000;
    const [a1, b1] = findAdjacentGrassPair(eng1, true);
    const arc = eng1.buildTower('arcane', a1.col, a1.row)!;
    eng1.buildTower('frost', b1.col, b1.row)!;
    eng1.upgradeTower(arc.id); // Lv2
    eng1.upgradeTower(arc.id); // Lv3
    eng1.upgradeTower(arc.id, 'A'); // Lv4A Stormcaller (base 5 chains + 2 Stormfrost = 7!)
    expect(eng1.getEffectiveTowerStats(arc).chainTargets).toBe(7);

    // Non-chain Arcane bolt +45% Cryo-Lightning on Chilled enemy
    const chilled = eng1.spawnEnemy('goblin', 10, 1, 5);
    chilled.slowTimer = 3.0;
    const dmg = eng1.applyDamage(chilled, 100, 'magic', { hasStormfrost: true });
    expect(dmg).toBeCloseTo(145, 1);
    expect(eng1.stats.combosTriggered).toBeGreaterThan(0);

    // 2. Shatterburst Siege
    const eng2 = new GameEngine('VALE-4102', 'emerald');
    eng2.gold = 2000;
    eng2.phase = 'wave';
    const [a2, b2] = findAdjacentGrassPair(eng2, true);
    const bomb = eng2.buildTower('bombard', a2.col, a2.row)!;
    eng2.buildTower('frost', b2.col, b2.row)!;
    expect(eng2.hasTowerSymbiosis(bomb.id, 'shatterburst')).toBe(true);

    const frozenTarget = eng2.spawnEnemy('ogre', 2, 1, 8);
    frozenTarget.freezeTimer = 2.5;
    const shatterDmg = eng2.applyDamage(frozenTarget, 100, 'physical', {
      hasShatterburst: true,
      sourceTowerId: bomb.id,
    });
    // ogre armor 0.24 => 76 * 1.75 = 133
    expect(shatterDmg).toBeCloseTo(100 * (1 - frozenTarget.armor) * 1.75, 1);

    // Test piercing ice splinters on Bombard projectile impact
    const bystander = eng2.spawnEnemy('goblin', 5, 1, 8.2);
    bystander.x = frozenTarget.x + 1.3;
    bystander.y = frozenTarget.y;
    const hpBefore = bystander.hp;
    eng2.projectiles.push({
      id: 'test_shell',
      kind: 'shell',
      sourceTowerId: bomb.id,
      x: frozenTarget.x,
      y: frozenTarget.y,
      startX: bomb.col + 0.5,
      startY: bomb.row + 0.5,
      targetX: frozenTarget.x,
      targetY: frozenTarget.y,
      targetEnemyId: frozenTarget.id,
      speed: 20,
      progress: 0.99,
      arcHeight: 1.0,
      damage: 80,
      damageType: 'physical',
      splashRadius: 0.6, // narrow splash so bystander is ONLY hit by 1.6-tile ice splinters!
      critChance: 0,
      critMult: 1.75,
      armorPierce: 0,
      pierceCount: 0,
      slowFactor: 0,
      slowDuration: 0,
      frostZoneDuration: 0,
      markDuration: 0,
      markBonus: 0,
      markSpread: false,
      poisonDps: 0,
      poisonPctHp: 0,
      poisonDuration: 0,
      igniteBurnDps: 0,
      igniteBurnDuration: 0,
      burnDps: 0,
      burnDuration: 0,
      burnRadius: 0,
      stunDuration: 0,
      armorShred: 0,
      armorShredDuration: 0,
      warpChance: 0,
      warpDistance: 0,
      magicResistStrip: 0,
      rimeAmpBonus: 0,
      frostbiteDps: 0,
      isTwinBolt: false,
      hasStormfrost: false,
      hasShatterburst: true,
      hasVenomfire: false,
    });
    eng2.update(0.05);
    expect(bystander.hp).toBeLessThan(hpBefore);
    expect(bystander.slowTimer).toBeGreaterThan(0);
    expect(eng2.stats.combosTriggered).toBeGreaterThan(0);
  });

  it('procs Venomfire Volley, Solar Marksmen (+2g on crit), and Astral Prism (Mark +15% & spread on death)', () => {
    // Venomfire Volley
    const eng = new GameEngine('VALE-4103', 'emerald');
    eng.gold = 3000;
    eng.phase = 'wave';
    const [a, b] = findAdjacentGrassPair(eng, true);
    const watch = eng.buildTower('watchtower', a.col, a.row)!;
    const baseWatchDmg = eng.getEffectiveTowerStats(watch).damage;
    const bomb = eng.buildTower('bombard', b.col, b.row)!;
    expect(eng.hasTowerSymbiosis(watch.id, 'venomfire')).toBe(true);
    expect(eng.getEffectiveTowerStats(watch).damage).toBeCloseTo(baseWatchDmg * 1.2, 1);

    // Blaze Detonation on burning enemy
    const burningFoe = eng.spawnEnemy('ogre', 2, 1, 7);
    burningFoe.burnTimer = 3.0;
    burningFoe.burnDps = 15;
    const hpStart = burningFoe.hp;
    eng.projectiles.push({
      id: 'test_vf_shell',
      kind: 'shell',
      sourceTowerId: bomb.id,
      x: burningFoe.x,
      y: burningFoe.y,
      startX: bomb.col + 0.5,
      startY: bomb.row + 0.5,
      targetX: burningFoe.x,
      targetY: burningFoe.y,
      targetEnemyId: burningFoe.id,
      speed: 20,
      progress: 0.99,
      arcHeight: 1.0,
      damage: 100,
      damageType: 'physical',
      splashRadius: 1.2,
      critChance: 0,
      critMult: 1.75,
      armorPierce: 0,
      pierceCount: 0,
      slowFactor: 0,
      slowDuration: 0,
      frostZoneDuration: 0,
      markDuration: 0,
      markBonus: 0,
      markSpread: false,
      poisonDps: 0,
      poisonPctHp: 0,
      poisonDuration: 0,
      igniteBurnDps: 0,
      igniteBurnDuration: 0,
      burnDps: 0,
      burnDuration: 0,
      burnRadius: 0,
      stunDuration: 0,
      armorShred: 0,
      armorShredDuration: 0,
      warpChance: 0,
      warpDistance: 0,
      magicResistStrip: 0,
      rimeAmpBonus: 0,
      frostbiteDps: 0,
      isTwinBolt: false,
      hasStormfrost: false,
      hasShatterburst: false,
      hasVenomfire: true,
    });
    eng.update(0.05);
    // Physical shell + Blaze Detonation bonus AoE burst
    expect(hpStart - burningFoe.hp).toBeGreaterThan(100);
    expect(eng.stats.combosTriggered).toBeGreaterThan(0);

    // Solar Marksmen: +18% range, +15% crit, +2g per crit
    const eng2 = new GameEngine('VALE-4104', 'emerald');
    eng2.gold = 2000;
    const [a2, b2] = findAdjacentGrassPair(eng2, true);
    const w2 = eng2.buildTower('watchtower', a2.col, a2.row)!;
    const baseRng = eng2.getEffectiveTowerStats(w2).range;
    eng2.buildTower('sunforge', b2.col, b2.row)!;
    const smStats = eng2.getEffectiveTowerStats(w2);
    expect(smStats.range).toBeCloseTo(baseRng * 1.18, 2);
    expect(smStats.critChance).toBeCloseTo(TOWERS.watchtower.lv1.critChance + 0.15, 2);

    const goldBefore = eng2.gold;
    const dummy = eng2.spawnEnemy('ogre', 2, 1, 6);
    eng2.applyDamage(dummy, 50, 'physical', {
      critChance: 1.0,
      critMult: 2.0,
      sourceTowerId: w2.id,
    });
    expect(eng2.gold).toBe(goldBefore + 2);

    // Astral Prism: +15% Mark bonus (0.2 -> 0.35) & spreads on death
    const eng3 = new GameEngine('VALE-4105', 'emerald');
    eng3.gold = 2000;
    const [a3, b3] = findAdjacentGrassPair(eng3, true);
    const arc3 = eng3.buildTower('arcane', a3.col, a3.row)!;
    eng3.buildTower('sunforge', b3.col, b3.row)!;
    expect(eng3.getEffectiveTowerStats(arc3).markBonus).toBeCloseTo(0.35, 2);

    const dying = eng3.spawnEnemy('goblin', 1, 1, 6);
    const neighbor = eng3.spawnEnemy('orc', 2, 1, 6.5);
    dying.markTimer = 3.5;
    dying.markBonus = 0.35;
    dying.markSpread = true;
    eng3.applyDamage(dying, 999, 'true');
    expect(neighbor.markTimer).toBeGreaterThan(3.0);
    expect(neighbor.markBonus).toBeCloseTo(0.35, 2);
  });

  it('procs Runic Aegis, Solar Inquisition, and Frostguard Wall on Barracks knights', () => {
    // Runic Aegis: +35% HP + 30% magic reflect
    const eng1 = new GameEngine('VALE-4106', 'emerald');
    eng1.gold = 2000;
    const [a1, b1] = findAdjacentGrassPair(eng1, true);
    const bar1 = eng1.buildTower('barracks', a1.col, a1.row)!;
    const baseHp = eng1.getEffectiveTowerStats(bar1).knightHp;
    eng1.buildTower('arcane', b1.col, b1.row)!;
    expect(eng1.getEffectiveTowerStats(bar1).knightHp).toBe(Math.round(baseHp * 1.35));
    const knight1 = eng1.knights.find((k) => k.towerId === bar1.id)!;
    expect(knight1.runicAegis).toBe(true);

    // Trigger enemy strike -> reflects 30% magic damage
    const attacker = eng1.spawnEnemy('orc', 2, 1, 5);
    attacker.engagedKnightId = knight1.id;
    knight1.engagedEnemyId = attacker.id;
    const attHpBefore = attacker.hp;
    eng1['enemyStrikeKnight'](attacker, knight1, 40);
    expect(attacker.hp).toBeCloseTo(attHpBefore - 12, 1);

    // Solar Inquisition: +35% melee dmg + heal 8% Max HP on nearby enemy death
    const eng2 = new GameEngine('VALE-4107', 'emerald');
    eng2.gold = 2000;
    const [a2, b2] = findAdjacentGrassPair(eng2, true);
    const bar2 = eng2.buildTower('barracks', a2.col, a2.row)!;
    const baseDmg2 = eng2.getEffectiveTowerStats(bar2).knightDamage;
    eng2.buildTower('sunforge', b2.col, b2.row)!;
    // Includes both Sun Forge aura (+12%) and Solar Inquisition (+35%)
    expect(eng2.getEffectiveTowerStats(bar2).knightDamage).toBeGreaterThan(baseDmg2 * 1.35);
    const knight2 = eng2.knights.find((k) => k.towerId === bar2.id)!;
    expect(knight2.solarInquisition).toBe(true);
    knight2.hp = knight2.maxHp * 0.5;
    const nearbyGob = eng2.spawnEnemy('goblin', 1, 1, 5);
    nearbyGob.x = knight2.x + 0.5;
    nearbyGob.y = knight2.y;
    const hpBeforeHeal = knight2.hp;
    eng2.applyDamage(nearbyGob, 999, 'true');
    expect(knight2.hp).toBeCloseTo(hpBeforeHeal + knight2.maxHp * 0.08, 1);

    // Frostguard Wall: engaged enemy takes +20% extra damage from towers
    const eng3 = new GameEngine('VALE-4108', 'emerald');
    eng3.gold = 2000;
    const [a3, b3] = findAdjacentGrassPair(eng3, true);
    const bar3 = eng3.buildTower('barracks', a3.col, a3.row)!;
    eng3.buildTower('frost', b3.col, b3.row)!;
    const knight3 = eng3.knights.find((k) => k.towerId === bar3.id)!;
    expect(knight3.frostguard).toBe(true);

    const target3 = eng3.spawnEnemy('goblin', 10, 1, 5);
    target3.frostguardTimer = 1.0;
    const dmgWithFrostguard = eng3.applyDamage(target3, 100, 'magic', {
      sourceTowerId: bar3.id,
    });
    expect(dmgWithFrostguard).toBeCloseTo(120, 1);
  });
});

describe('Difficulty Modes & Elite Champions', () => {
  it('applies Squire, Knight, and Archmage modifiers cleanly', () => {
    const sq = new GameEngine('VALE-5100', 'emerald', 'squire');
    const kn = new GameEngine('VALE-5100', 'emerald', 'knight');
    const ar = new GameEngine('VALE-5100', 'emerald', 'archmage');

    expect(sq.lives).toBe(25);
    expect(sq.gold).toBe(250);
    expect(kn.lives).toBe(18);
    expect(kn.gold).toBe(200);
    expect(ar.lives).toBe(12);
    expect(ar.gold).toBe(190);
    expect(DIFFICULTIES.archmage.scoreMult).toBe(1.35);

    const eSq = sq.spawnEnemy('orc', 1, 1, 2);
    const eKn = kn.spawnEnemy('orc', 1, 1, 2);
    const eAr = ar.spawnEnemy('orc', 1, 1, 2);
    expect(eSq.maxHp).toBeLessThan(eKn.maxHp);
    expect(eAr.maxHp).toBeGreaterThan(eKn.maxHp);
    expect(eAr.baseSpeed).toBeGreaterThan(eKn.baseSpeed);
  });

  it('spawns golden-crowned Elite Champions (+75% HP, +10% Armor/MR, 2× Gold, 2 Lives) starting Wave 11+', () => {
    const engine = new GameEngine('VALE-5101', 'emerald', 'knight');
    const normal = engine.spawnEnemy('orc', 1, 1, 2, false);
    const elite = engine.spawnEnemy('orc', 1, 1, 2, true);

    expect(normal.isElite).toBe(false);
    expect(elite.isElite).toBe(true);
    expect(elite.maxHp).toBe(Math.round(normal.maxHp * 1.75));
    expect(elite.armor).toBeCloseTo(normal.armor + 0.1, 3);
    expect(elite.magicResist).toBeCloseTo(normal.magicResist + 0.1, 3);
    expect(elite.goldReward).toBe(normal.goldReward * 2);
    expect(elite.livesCost).toBe(2);

    const prev10 = getWavePreview(10, 'VALE-5101');
    const prev11 = getWavePreview(11, 'VALE-5101');
    expect(prev10.threatTags).not.toContain('Elite');
    expect(prev11.threatTags).toContain('Elite');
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

    const validRally = engine.getValidRallyTiles(barracks.id);
    expect(validRally.length).toBeGreaterThan(0);
    expect(engine.setRallyPoint(barracks.id, validRally[0].col, validRally[0].row)).toBe(true);

    engine.phase = 'wave';
    const rallyPt = barracks.rallyPoint!;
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

    expect(engine.castSpell('frostnova', e.x, e.y)).toBe(true);
    expect(e.freezeTimer).toBeGreaterThan(2.5);
    expect(engine.spells.frostnova.cooldownRemaining).toBeGreaterThan(0);

    const hpBeforeMeteor = e.hp;
    expect(engine.castSpell('meteor', e.x, e.y)).toBe(true);
    expect(engine.pendingMeteors.length).toBe(1);
    for (let i = 0; i < 12; i++) engine.update(0.05);
    expect(engine.pendingMeteors.length).toBe(0);
    expect(e.hp).toBeLessThan(hpBeforeMeteor);
    expect(engine.hazards.some((h) => h.kind === 'burn')).toBe(true);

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

  it('triggers Necro Acolyte heal, Gruk speed+armor warcry, Malakor armored summon, and Ignis Rex 3.6s scorch', () => {
    const engine = new GameEngine('VALE-9999', 'emerald');
    engine.phase = 'wave';
    engine.gold = 500;

    const orc = engine.spawnEnemy('orc', 2, 1, 6);
    orc.hp = orc.maxHp * 0.5;
    const acolyte = engine.spawnEnemy('acolyte', 1, 1, 6.2);
    acolyte.abilityTimer = 0.05;
    engine.update(0.1);
    expect(orc.hp).toBeGreaterThan(orc.maxHp * 0.5);

    const gruk = engine.spawnEnemy('boss_gruk', 1, 1, 10);
    expect(gruk.maxHp).toBe(4800);
    gruk.abilityTimer = 0.05;
    engine.update(0.1);
    expect(gruk.speedBuffTimer).toBeGreaterThan(3.0);
    expect(gruk.speedBuffFactor).toBeGreaterThanOrEqual(0.4);
    expect(gruk.armorBuffAmount).toBeCloseTo(0.15, 2);

    const malakor = engine.spawnEnemy('boss_malakor', 1, 1, 12);
    expect(malakor.maxHp).toBe(13500);
    malakor.abilityTimer = 0.05;
    engine.update(0.1);
    const skeletons = engine.enemies.filter((e) => e.type === 'skeleton');
    expect(skeletons.length).toBe(3);
    expect(skeletons[0].armor).toBeGreaterThanOrEqual(0.25);

    const spot = findAdjacentGrass(engine, 1);
    const tower = engine.buildTower('watchtower', spot.col, spot.row)!;
    const ignis = engine.spawnEnemy('boss_ignis', 1, 1, 0);
    expect(ignis.maxHp).toBe(34000);
    ignis.x = tower.col + 0.5;
    ignis.y = tower.row + 0.5;
    ignis.abilityTimer = 0.05;
    engine.update(0.1);
    expect(tower.scorchedTimer).toBeGreaterThan(3.2);
  });
});

describe('Royal Decrees, Waves & Lossless v2 Serialization', () => {
  it('contains 22 unique decrees and drafts cleanly after Wave 4', () => {
    expect(DECREES.length).toBeGreaterThanOrEqual(22);
    const ids = new Set(DECREES.map((d) => d.id));
    expect(ids.size).toBe(DECREES.length);

    const engine = new GameEngine('VALE-4040', 'emerald');
    engine.wave = 3;
    engine.startNextWave();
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

  it('roundtrips v2 serialize() / deserialize() losslessly including difficulty, Lv5 towers & symbiosis links', () => {
    const engine = new GameEngine('PEAK-7741', 'frostpeak', 'archmage');
    engine.gold = 3000;
    const [spotA, spotB] = findAdjacentGrassPair(engine, false);
    const arc = engine.buildTower('arcane', spotA.col, spotA.row)!;
    engine.buildTower('frost', spotB.col, spotB.row);
    engine.upgradeTower(arc.id);
    engine.upgradeTower(arc.id);
    engine.upgradeTower(arc.id, 'A');
    engine.upgradeTower(arc.id); // Lv5A Tempest Archon
    engine.startNextWave();

    for (let i = 0; i < 45; i++) {
      engine.update(0.05);
    }

    const snapshot = JSON.parse(JSON.stringify(engine.serialize()));
    expect(snapshot.version).toBe(SAVE_STATE_VERSION);
    expect(snapshot.difficulty).toBe('archmage');

    const restored = GameEngine.deserialize(snapshot);
    expect(restored.seed).toBe(engine.seed);
    expect(restored.biome).toBe(engine.biome);
    expect(restored.difficulty).toBe('archmage');
    expect(restored.gold).toBe(engine.gold);
    expect(restored.wave).toBe(engine.wave);
    expect(restored.towers[0].level).toBe(5);
    expect(restored.getActiveSymbiosisLinks().length).toBe(
      engine.getActiveSymbiosisLinks().length,
    );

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
    expect(loadSettings().difficulty).toBe('knight');
  });
});
