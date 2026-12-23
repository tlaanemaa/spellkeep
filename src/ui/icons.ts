import type { SpellId, TowerType } from '../game/types.ts';

export type IconName =
  | TowerType
  | SpellId
  | 'heart'
  | 'coin'
  | 'mana'
  | 'wave'
  | 'speed'
  | 'sound_on'
  | 'sound_off'
  | 'pause'
  | 'menu'
  | 'dice'
  | 'shield'
  | 'magic_ward'
  | 'wings'
  | 'skull'
  | 'crown'
  | 'target'
  | 'flag'
  | 'check'
  | 'close'
  | 'trash'
  | 'play'
  | 'book'
  | 'copy'
  | 'upgrade'
  | 'sparkle'
  | 'evasion'
  | 'restart';

function svg(body: string, cls = 'icon-svg'): string {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

const ICONS: Record<IconName, string> = {
  // 6 Towers
  watchtower: svg(`
    <path d="M7 21h10" />
    <path d="M8.5 21l1-9h5l1 9" fill="currentColor" fill-opacity="0.18" />
    <path d="M7 12h10V8h-2v2h-2V8h-2v2H9V8H7v4z" fill="currentColor" fill-opacity="0.28" />
    <path d="M12 3v5" />
    <path d="M12 3l4.5 1.8L12 6.6" fill="currentColor" />
  `),
  arcane: svg(`
    <path d="M12 2.5l4.2 6.5L12 16.5 7.8 9 12 2.5z" fill="currentColor" fill-opacity="0.24" />
    <path d="M12 2.5v14" />
    <path d="M7.5 19.5h9l-1.2-3h-6.6l-1.2 3z" fill="currentColor" fill-opacity="0.22" />
    <circle cx="5" cy="7" r="1" fill="currentColor" stroke="none" />
    <circle cx="19" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="18.5" cy="13.5" r="0.9" fill="currentColor" stroke="none" />
  `),
  bombard: svg(`
    <path d="M4.5 13.5l8.8-5.8a3.2 3.2 0 0 1 4.2 1.2l.4.7a3.2 3.2 0 0 1-1.1 4.3l-8.5 4.8" fill="currentColor" fill-opacity="0.24" />
    <circle cx="8" cy="17.5" r="3.2" fill="currentColor" fill-opacity="0.2" />
    <circle cx="8" cy="17.5" r="1" fill="currentColor" stroke="none" />
    <path d="M16.5 6.5l1.5-2" />
    <path d="M19.5 3.5l1.2-.5M20 6l1.5.5M18 2.2l.2-1.2" stroke-width="1.7" />
    <path d="M12.5 19.5h7" />
  `),
  frost: svg(`
    <path d="M12 2.5v19" />
    <path d="M3.8 7.2l16.4 9.6" />
    <path d="M20.2 7.2L3.8 16.8" />
    <path d="M9.5 4.5L12 7l2.5-2.5" />
    <path d="M9.5 19.5L12 17l2.5 2.5" />
    <path d="M4.5 10.2l3.2-.8-.8-3.1" />
    <path d="M19.5 13.8l-3.2.8.8 3.1" />
    <circle cx="12" cy="12" r="2.2" fill="currentColor" fill-opacity="0.3" />
  `),
  barracks: svg(`
    <path d="M12 3l7 3v5.5c0 4.6-2.9 7.8-7 9.5-4.1-1.7-7-4.9-7-9.5V6l7-3z" fill="currentColor" fill-opacity="0.22" />
    <path d="M12 7.5v8.5" />
    <path d="M9 11h6" />
  `),
  sunforge: svg(`
    <circle cx="12" cy="12" r="4.2" fill="currentColor" fill-opacity="0.3" />
    <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    <path d="M5.3 5.3l2.2 2.2M16.5 16.5l2.2 2.2M18.7 5.3l-2.2 2.2M7.5 16.5l-2.2 2.2" />
  `),

  // 3 Royal Spells
  meteor: svg(`
    <path d="M19.5 4.5l-6.5 6.5" />
    <path d="M15.5 3.5l-4 4" stroke-opacity="0.7" />
    <path d="M20.5 8.5l-4 4" stroke-opacity="0.7" />
    <circle cx="9.2" cy="14.8" r="5" fill="currentColor" fill-opacity="0.3" />
    <circle cx="8.2" cy="15.8" r="1.6" fill="currentColor" stroke="none" />
  `),
  frostnova: svg(`
    <circle cx="12" cy="12" r="8.5" stroke-dasharray="3 2.5" />
    <path d="M12 5.5v13M5.5 12h13M7.4 7.4l9.2 9.2M16.6 7.4l-9.2 9.2" />
    <circle cx="12" cy="12" r="2.6" fill="currentColor" fill-opacity="0.35" />
  `),
  vanguard: svg(`
    <path d="M5 19L17 7" />
    <path d="M14 5l5 5" />
    <path d="M19 19L7 7" />
    <path d="M10 5L5 10" />
    <path d="M12 3l2.5 2.5L12 8 9.5 5.5 12 3z" fill="currentColor" fill-opacity="0.35" />
  `),

  // HUD & Utility Icons
  heart: svg(`
    <path d="M12 20.4C12 20.4 4 15.2 4 9.2a4.6 4.6 0 0 1 8-3.1 4.6 4.6 0 0 1 8 3.1c0 6-8 11.2-8 11.2z" fill="currentColor" fill-opacity="0.35" />
  `),
  coin: svg(`
    <circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.25" />
    <circle cx="12" cy="12" r="5.5" stroke-opacity="0.65" />
    <path d="M12 8.5v7M10.2 10.3h2.8a1.4 1.4 0 0 1 0 2.8h-2a1.4 1.4 0 0 0 0 2.8h2.8" stroke-width="1.6" />
  `),
  mana: svg(`
    <path d="M12 2.5L18.5 10 12 21.5 5.5 10 12 2.5z" fill="currentColor" fill-opacity="0.32" />
    <path d="M12 2.5v19M5.5 10h13" stroke-opacity="0.65" />
  `),
  wave: svg(`
    <path d="M6 3v18" />
    <path d="M6 4h11l-2.6 4.5L17 13H6" fill="currentColor" fill-opacity="0.28" />
  `),
  speed: svg(`
    <path d="M4.5 6.5l6.5 5.5-6.5 5.5V6.5z" fill="currentColor" fill-opacity="0.3" />
    <path d="M12.5 6.5l6.5 5.5-6.5 5.5V6.5z" fill="currentColor" fill-opacity="0.3" />
  `),
  sound_on: svg(`
    <path d="M4.5 9.5H8l5-4v13l-5-4H4.5v-5z" fill="currentColor" fill-opacity="0.28" />
    <path d="M16.2 8.8a4.8 4.8 0 0 1 0 6.4" />
    <path d="M18.8 6.4a8.2 8.2 0 0 1 0 11.2" />
  `),
  sound_off: svg(`
    <path d="M4.5 9.5H8l5-4v13l-5-4H4.5v-5z" fill="currentColor" fill-opacity="0.22" />
    <path d="M16.5 9.5l5 5M21.5 9.5l-5 5" />
  `),
  pause: svg(`
    <rect x="6" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor" fill-opacity="0.3" />
    <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor" fill-opacity="0.3" />
  `),
  menu: svg(`
    <path d="M4.5 6.5h15M4.5 12h15M4.5 17.5h15" />
  `),
  dice: svg(`
    <rect x="3.5" y="3.5" width="17" height="17" rx="3.2" fill="currentColor" fill-opacity="0.18" />
    <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
  `),
  shield: svg(`
    <path d="M12 3l7.5 3v5.5c0 4.8-3.1 8-7.5 9.5-4.4-1.5-7.5-4.7-7.5-9.5V6L12 3z" fill="currentColor" fill-opacity="0.25" />
  `),
  magic_ward: svg(`
    <polygon points="12 2.5 19.5 7 19.5 17 12 21.5 4.5 17 4.5 7" fill="currentColor" fill-opacity="0.22" />
    <circle cx="12" cy="12" r="2.8" />
  `),
  wings: svg(`
    <path d="M2.5 10c3.5-3.5 7.5-3.2 9.5 2 2-5.2 6-5.5 9.5-2-2.2 2.5-3 6-6.5 7.2-1.5.5-2.5-.2-3-1.2-.5 1-1.5 1.7-3 1.2C5.5 16 4.7 12.5 2.5 10z" fill="currentColor" fill-opacity="0.25" />
  `),
  skull: svg(`
    <path d="M12 3.5c-4.4 0-7.5 3.1-7.5 7 0 2.5 1.3 4.5 3 5.7V19a1.5 1.5 0 0 0 1.5 1.5h6a1.5 1.5 0 0 0 1.5-1.5v-2.8c1.7-1.2 3-3.2 3-5.7 0-3.9-3.1-7-7.5-7z" fill="currentColor" fill-opacity="0.22" />
    <circle cx="9.2" cy="11.2" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="14.8" cy="11.2" r="1.4" fill="currentColor" stroke="none" />
    <path d="M10 17.5v3M14 17.5v3" />
  `),
  crown: svg(`
    <path d="M3.5 17.5L5 7.5l4.5 4L12 5.5l2.5 6 4.5-4 1.5 10H3.5z" fill="currentColor" fill-opacity="0.3" />
    <path d="M4.5 20h15" />
  `),
  target: svg(`
    <circle cx="12" cy="12" r="7.5" />
    <circle cx="12" cy="12" r="3.2" />
    <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
  `),
  flag: svg(`
    <path d="M6 21V4" />
    <path d="M6 4.5h11.5l-2.8 4.2 2.8 4.3H6" fill="currentColor" fill-opacity="0.3" />
  `),
  check: svg(`
    <path d="M4.5 12.5l5 5 10-11" stroke-width="2.4" />
  `),
  close: svg(`
    <path d="M6 6l12 12M18 6L6 18" stroke-width="2.2" />
  `),
  trash: svg(`
    <path d="M4.5 7h15" />
    <path d="M9.5 7V4.5h5V7" />
    <path d="M6.5 7l1 13h9l1-13" fill="currentColor" fill-opacity="0.2" />
    <path d="M10 11v6M14 11v6" />
  `),
  play: svg(`
    <path d="M6.5 4.8l12.5 7.2-12.5 7.2V4.8z" fill="currentColor" fill-opacity="0.35" />
  `),
  book: svg(`
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22V5.5z" fill="currentColor" fill-opacity="0.2" />
    <path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5a2.5 2.5 0 0 1 2.5 2V5.5z" fill="currentColor" fill-opacity="0.2" />
  `),
  copy: svg(`
    <rect x="9" y="9" width="11" height="11" rx="2" fill="currentColor" fill-opacity="0.18" />
    <path d="M5 15H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 3h9a1.5 1.5 0 0 1 1.5 1.5V6" />
  `),
  upgrade: svg(`
    <path d="M12 19V5" stroke-width="2.2" />
    <path d="M6.5 10.5L12 5l5.5 5.5" stroke-width="2.2" />
  `),
  sparkle: svg(`
    <path d="M12 2.5l2.2 6.8L21 12l-6.8 2.2L12 21.5l-2.2-7.3L3 12l6.8-2.7L12 2.5z" fill="currentColor" fill-opacity="0.3" />
  `),
  evasion: svg(`
    <path d="M3.5 12c2.8-4.5 6.8-6 10.5-4.5 2.5 1 4.8 3 6.5 4.5-1.7 1.5-4 3.5-6.5 4.5-3.7 1.5-7.7 0-10.5-4.5z" fill="currentColor" fill-opacity="0.18" />
    <path d="M8.5 12h7M12.5 8.5L16 12l-3.5 3.5" />
  `),
  restart: svg(`
    <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" />
    <path d="M4.5 4.5V9H9" />
  `),
};

export function getIcon(name: IconName): string {
  return ICONS[name];
}

export function getTowerIcon(type: TowerType): string {
  return ICONS[type];
}

export function getSpellIcon(id: SpellId): string {
  return ICONS[id];
}
