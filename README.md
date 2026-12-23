# SPELLKEEP

A 2D medieval-fantasy roguelike tower defense web game crafted for **iPhone 13 mini** (portrait & landscape, PWA-ready) and desktop browsers.

## Features
- **Seeded Procedural Realms:** 3 distinct medieval biomes (*Emerald Vale*, *Ashen Moor*, *Frostpeak Pass*) with shareable seeds, validated winding cobblestone paths, and procedural **Power Nodes** (*Arcane Leyline*, *Watchrock*, *Golden Wellspring*).
- **6 Medieval-Magic Towers → 12 Tier-3 Specializations:** *Watchtower*, *Arcane Spire*, *Bombard*, *Frost Obelisk*, *Knight Barracks* (with movable Rally Point), and *Sun Forge*, each branching into two unique endgame archetypes.
- **Multiplicative Synergies:** **Shatter** (+50% physical vs Frozen), **Superconduct** (+35% chain lightning vs Chilled/Frozen), **Arcane Mark** (+20% all damage), Knight blocking killboxes, and Sun Forge auras.
- **3 Active Royal Spells:** *Meteor Strike*, *Frost Nova*, and *Summon Vanguard*.
- **30-Wave Campaign + Endless Ascension:** 16 enemy types including 3 milestone bosses (*Gruk the Iron Warlord*, *Malakor the Lich Sovereign*, *Ignis Rex the Dread Wyrm*) and 22 run-defining **Royal Decree** relic drafts.
- **Mobile-First Polish:** Retina Canvas 2D storybook rendering, procedural Web Audio SFX, 1×/2×/3× speed toggle, auto-save/resume in `localStorage`, and full safe-area / PWA support.

## Local Development
```bash
npm install
npm run dev
```

## Verification
```bash
npm run typecheck
npm test
npm run build
```

## Container Deployment
Multi-arch (`linux/amd64`, `linux/arm64`) images are built automatically via GitHub Actions and published to GitHub Container Registry:
```bash
docker run -d --name spellkeep --restart unless-stopped -p 8088:80 ghcr.io/tlaanemaa/spellkeep:latest
```
