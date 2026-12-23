import type { EnemyType, TowerLevel, TowerType } from '../game/types.ts';

interface SpriteFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ATLAS_SIZE = 960;

const FRAMES: Record<string, SpriteFrame> = {
  tower_watchtower_base: { x: 0, y: 0, w: 160, h: 160 },
  tower_arcane_base: { x: 160, y: 0, w: 160, h: 160 },
  tower_bombard_base: { x: 320, y: 0, w: 160, h: 160 },
  tower_frost_base: { x: 480, y: 0, w: 160, h: 160 },
  tower_barracks_base: { x: 640, y: 0, w: 160, h: 160 },
  tower_sunforge_base: { x: 800, y: 0, w: 160, h: 160 },

  tower_watchtower_t3: { x: 0, y: 160, w: 160, h: 160 },
  tower_arcane_t3: { x: 160, y: 160, w: 160, h: 160 },
  tower_bombard_t3: { x: 320, y: 160, w: 160, h: 160 },
  tower_frost_t3: { x: 480, y: 160, w: 160, h: 160 },
  tower_barracks_t3: { x: 640, y: 160, w: 160, h: 160 },
  tower_sunforge_t3: { x: 800, y: 160, w: 160, h: 160 },

  enemy_goblin: { x: 16, y: 336, w: 128, h: 128 },
  enemy_orc: { x: 176, y: 336, w: 128, h: 128 },
  enemy_wolf: { x: 336, y: 336, w: 128, h: 128 },
  enemy_ironclad: { x: 496, y: 336, w: 128, h: 128 },
  enemy_cultist: { x: 656, y: 336, w: 128, h: 128 },
  enemy_slime: { x: 816, y: 336, w: 128, h: 128 },

  enemy_gargoyle: { x: 8, y: 488, w: 144, h: 144 },
  enemy_acolyte: { x: 176, y: 496, w: 128, h: 128 },
  enemy_ogre: { x: 328, y: 488, w: 144, h: 144 },
  enemy_wraith: { x: 488, y: 488, w: 144, h: 144 },
  enemy_ram: { x: 648, y: 488, w: 144, h: 144 },
  enemy_skeleton: { x: 816, y: 496, w: 128, h: 128 },

  enemy_boss_gruk: { x: 0, y: 640, w: 160, h: 160 },
  enemy_boss_malakor: { x: 160, y: 640, w: 160, h: 160 },
  enemy_boss_ignis: { x: 320, y: 640, w: 160, h: 160 },
};

const ENEMY_TO_FRAME: Record<EnemyType, string> = {
  goblin: 'enemy_goblin',
  orc: 'enemy_orc',
  wolf: 'enemy_wolf',
  ironclad: 'enemy_ironclad',
  cultist: 'enemy_cultist',
  slime: 'enemy_slime',
  minislime: 'enemy_slime',
  gargoyle: 'enemy_gargoyle',
  acolyte: 'enemy_acolyte',
  ogre: 'enemy_ogre',
  wraith: 'enemy_wraith',
  ram: 'enemy_ram',
  skeleton: 'enemy_skeleton',
  boss_gruk: 'enemy_boss_gruk',
  boss_malakor: 'enemy_boss_malakor',
  boss_ignis: 'enemy_boss_ignis',
};

export function renderAtlasSprite(
  frameName: string,
  sizePx: number,
  extraClass = '',
): string {
  const f = FRAMES[frameName];
  if (!f) return '';
  const scale = sizePx / f.w;
  const bgSize = (ATLAS_SIZE * scale).toFixed(2);
  const bx = -(f.x * scale);
  const by = -(f.y * scale);
  return `<span class="atlas-sprite ${extraClass}" style="width:${sizePx}px;height:${sizePx}px;background-size:${bgSize}px ${bgSize}px;background-position:${bx.toFixed(2)}px ${by.toFixed(2)}px" aria-hidden="true"></span>`;
}

export function renderTowerSprite(
  type: TowerType,
  level: TowerLevel = 1,
  sizePx = 36,
  extraClass = '',
): string {
  const frame = level >= 4 ? `tower_${type}_t3` : `tower_${type}_base`;
  return renderAtlasSprite(frame, sizePx, extraClass);
}

export function renderEnemySprite(
  type: EnemyType,
  sizePx = 32,
  extraClass = '',
): string {
  const frame = ENEMY_TO_FRAME[type] ?? 'enemy_goblin';
  return renderAtlasSprite(frame, sizePx, extraClass);
}
