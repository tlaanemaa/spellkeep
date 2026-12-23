import { CanvasSource, Texture } from 'pixi.js';

export interface UtilityTextures {
  glow: Texture;
  shadow: Texture;
  cloud: Texture;
  ring: Texture;
  spark: Texture;
  smoke: Texture;
  slash: Texture;
  pillar: Texture;
  rune: Texture;
  crater: Texture;
  star: Texture;
  lightShaft: Texture;
  crown: Texture;
  updateAll(): void;
  destroy(): void;
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const source = new CanvasSource({
    resource: canvas,
    resolution: 1,
    scaleMode: 'linear',
    autoGarbageCollect: false,
  });
  return new Texture({ source });
}

export function createUtilityTextures(): UtilityTextures {
  // 1. 64x64 smooth radial white glow (for additive torchlight, blooms, fireflies, halos)
  const glow = makeCanvasTexture(64, 64, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cx);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.22, 'rgba(255, 255, 255, 0.72)');
    g.addColorStop(0.52, 'rgba(255, 255, 255, 0.24)');
    g.addColorStop(0.8, 'rgba(255, 255, 255, 0.05)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  // 2. 64x32 soft elliptical ground shadow
  const shadow = makeCanvasTexture(64, 32, (ctx, w, h) => {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(1, 0.5);
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, w / 2);
    g.addColorStop(0, 'rgba(8, 12, 14, 0.62)');
    g.addColorStop(0.55, 'rgba(8, 12, 14, 0.36)');
    g.addColorStop(0.85, 'rgba(8, 12, 14, 0.1)');
    g.addColorStop(1, 'rgba(8, 12, 14, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // 3. 128x64 organic multi-lobed drifting cloud shadow
  const cloud = makeCanvasTexture(128, 64, (ctx, w, h) => {
    const lobes = [
      { x: 0.32, y: 0.54, rx: 0.28, ry: 0.34, a: 0.55 },
      { x: 0.52, y: 0.44, rx: 0.34, ry: 0.42, a: 0.7 },
      { x: 0.72, y: 0.56, rx: 0.25, ry: 0.3, a: 0.5 },
      { x: 0.45, y: 0.62, rx: 0.36, ry: 0.28, a: 0.45 },
    ];
    for (const l of lobes) {
      ctx.save();
      ctx.translate(w * l.x, h * l.y);
      ctx.scale(1, l.ry / l.rx);
      const r = w * l.rx;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, `rgba(10, 18, 28, ${l.a})`);
      g.addColorStop(0.55, `rgba(10, 18, 28, ${l.a * 0.45})`);
      g.addColorStop(1, 'rgba(10, 18, 28, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });

  // 4. 128x128 crisp soft-edged glowing shockwave ring
  const ring = makeCanvasTexture(128, 128, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, cx * 0.48, cx, cy, cx);
    g.addColorStop(0, 'rgba(255, 255, 255, 0)');
    g.addColorStop(0.32, 'rgba(255, 255, 255, 0.08)');
    g.addColorStop(0.64, 'rgba(255, 255, 255, 0.78)');
    g.addColorStop(0.76, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.86, 'rgba(255, 255, 255, 0.55)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, cx, 0, Math.PI * 2);
    ctx.fill();
  });

  // 5. 32x12 elongated diamond spark streak (rotates along velocity)
  const spark = makeCanvasTexture(32, 12, (ctx, w, h) => {
    const cy = h / 2;
    // Soft outer halo
    ctx.save();
    ctx.translate(w / 2, cy);
    ctx.scale(1, h / w);
    const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, w / 2);
    halo.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    halo.addColorStop(0.45, 'rgba(255, 255, 255, 0.45)');
    halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp bright diamond core
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(w - 1, cy);
    ctx.lineTo(w * 0.54, cy - 3.2);
    ctx.lineTo(2, cy);
    ctx.lineTo(w * 0.54, cy + 3.2);
    ctx.closePath();
    ctx.fill();
  });

  // 6. 64x64 soft billowing smoke / road dust puff
  const smoke = makeCanvasTexture(64, 64, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const puffs = [
      { dx: -6, dy: 3, r: 19, a: 0.45 },
      { dx: 7, dy: 4, r: 18, a: 0.42 },
      { dx: 0, dy: -5, r: 21, a: 0.5 },
      { dx: 0, dy: 1, r: 24, a: 0.55 },
    ];
    for (const p of puffs) {
      const g = ctx.createRadialGradient(cx + p.dx, cy + p.dy, 2, cx + p.dx, cy + p.dy, p.r);
      g.addColorStop(0, `rgba(255, 255, 255, ${p.a})`);
      g.addColorStop(0.55, `rgba(255, 255, 255, ${p.a * 0.45})`);
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx + p.dx, cy + p.dy, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // 7. 96x96 luminous crescent sword-slash arc
  const slash = makeCanvasTexture(96, 96, (ctx, w, h) => {
    const cx = w * 0.42;
    const cy = h * 0.5;
    ctx.save();
    // Outer soft glow crescent
    ctx.beginPath();
    ctx.arc(cx, cy, 38, -Math.PI * 0.44, Math.PI * 0.44, false);
    ctx.arc(cx - 10, cy, 32, Math.PI * 0.36, -Math.PI * 0.36, true);
    ctx.closePath();
    ctx.shadowColor = 'rgba(255, 255, 255, 0.9)';
    ctx.shadowBlur = 10;
    const grad = ctx.createLinearGradient(cx, cy - 38, cx + 38, cy);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.15)');
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 1)');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  });

  // 8. 48x128 vertical celestial light pillar
  const pillar = makeCanvasTexture(48, 128, (ctx, w, h) => {
    const horiz = ctx.createLinearGradient(0, 0, w, 0);
    horiz.addColorStop(0, 'rgba(255, 255, 255, 0)');
    horiz.addColorStop(0.28, 'rgba(255, 255, 255, 0.32)');
    horiz.addColorStop(0.5, 'rgba(255, 255, 255, 1)');
    horiz.addColorStop(0.72, 'rgba(255, 255, 255, 0.32)');
    horiz.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = horiz;
    ctx.fillRect(0, 0, w, h);

    // Mask top & bottom fade
    ctx.globalCompositeOperation = 'destination-in';
    const vert = ctx.createLinearGradient(0, 0, 0, h);
    vert.addColorStop(0, 'rgba(255, 255, 255, 0)');
    vert.addColorStop(0.22, 'rgba(255, 255, 255, 0.85)');
    vert.addColorStop(0.84, 'rgba(255, 255, 255, 1)');
    vert.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = vert;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  });

  // 9. 128x128 rotating arcane rune circle
  const rune = makeCanvasTexture(128, 128, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, 54, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 43, 0, Math.PI * 2);
    ctx.stroke();

    // 8 diamond notches & rune spokes
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const ox = cx + Math.cos(a) * 54;
      const oy = cy + Math.sin(a) * 54;
      const ix = cx + Math.cos(a) * 43;
      const iy = cy + Math.sin(a) * 43;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ix, iy);
      ctx.lineTo(ox, oy);
      ctx.stroke();

      // Tiny diamond node on outer ring
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(a);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.beginPath();
      ctx.moveTo(4.5, 0);
      ctx.lineTo(0, 2.8);
      ctx.lineTo(-4.5, 0);
      ctx.lineTo(0, -2.8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Inner inscribed octagram lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1.2;
    for (let s = 0; s < 2; s++) {
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + s * (Math.PI / 4);
        const px = cx + Math.cos(a) * 42;
        const py = cy + Math.sin(a) * 42;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  });

  // 10. 96x96 scorched blast crater decal
  const crater = makeCanvasTexture(96, 96, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    // Outer soot halo
    const soot = ctx.createRadialGradient(cx, cy, 4, cx, cy, 46);
    soot.addColorStop(0, 'rgba(12, 8, 7, 0.82)');
    soot.addColorStop(0.45, 'rgba(26, 17, 13, 0.62)');
    soot.addColorStop(0.75, 'rgba(42, 26, 18, 0.25)');
    soot.addColorStop(1, 'rgba(42, 26, 18, 0)');
    ctx.fillStyle = soot;
    ctx.beginPath();
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.fill();

    // Radial scorch cracks
    ctx.strokeStyle = 'rgba(10, 6, 5, 0.65)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.2;
      const len = 24 + (i % 3) * 8;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7);
      ctx.lineTo(cx + Math.cos(a + 0.08) * (len * 0.55), cy + Math.sin(a + 0.08) * (len * 0.55));
      ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      ctx.stroke();
    }

    // Subtle warm ember core
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 16);
    core.addColorStop(0, 'rgba(255, 110, 35, 0.35)');
    core.addColorStop(0.6, 'rgba(160, 48, 14, 0.16)');
    core.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fill();
  });

  // 11. 32x32 crisp 4-point sparkle star
  const star = makeCanvasTexture(32, 32, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, 14);
    halo.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
    halo.addColorStop(0.45, 'rgba(255, 255, 255, 0.35)');
    halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx, 2);
    ctx.quadraticCurveTo(cx + 2, cy - 2, w - 2, cy);
    ctx.quadraticCurveTo(cx + 2, cy + 2, cx, h - 2);
    ctx.quadraticCurveTo(cx - 2, cy + 2, 2, cy);
    ctx.quadraticCurveTo(cx - 2, cy - 2, cx, 2);
    ctx.closePath();
    ctx.fill();
  });

  // 12. 160x256 soft volumetric light shaft (sunbeams, volcanic haze, aurora ribbons)
  const lightShaft = makeCanvasTexture(160, 256, (ctx, w, h) => {
    const horiz = ctx.createLinearGradient(0, 0, w, 0);
    horiz.addColorStop(0, 'rgba(255, 255, 255, 0)');
    horiz.addColorStop(0.25, 'rgba(255, 255, 255, 0.25)');
    horiz.addColorStop(0.5, 'rgba(255, 255, 255, 0.72)');
    horiz.addColorStop(0.75, 'rgba(255, 255, 255, 0.25)');
    horiz.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = horiz;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'destination-in';
    const vert = ctx.createLinearGradient(0, 0, 0, h);
    vert.addColorStop(0, 'rgba(255, 255, 255, 0)');
    vert.addColorStop(0.2, 'rgba(255, 255, 255, 0.85)');
    vert.addColorStop(0.75, 'rgba(255, 255, 255, 0.55)');
    vert.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = vert;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  });

  // 13. 36x28 gleaming golden medieval crown (Elite Champions & Lv5 Mythic Towers)
  const crown = makeCanvasTexture(36, 28, (ctx, w, h) => {
    ctx.save();
    // Subtle dark halo for contrast
    ctx.fillStyle = 'rgba(10, 12, 18, 0.85)';
    ctx.beginPath();
    ctx.moveTo(4, h - 4);
    ctx.lineTo(2, 8);
    ctx.lineTo(11, 14);
    ctx.lineTo(w / 2, 3);
    ctx.lineTo(w - 11, 14);
    ctx.lineTo(w - 2, 8);
    ctx.lineTo(w - 4, h - 4);
    ctx.closePath();
    ctx.fill();

    // Burnished gold body
    const g = ctx.createLinearGradient(0, 4, 0, h - 4);
    g.addColorStop(0, '#fff7cc');
    g.addColorStop(0.45, '#ffd54f');
    g.addColorStop(1, '#c98a18');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(6, h - 6);
    ctx.lineTo(4.5, 10.5);
    ctx.lineTo(12, 16);
    ctx.lineTo(w / 2, 5.5);
    ctx.lineTo(w - 12, 16);
    ctx.lineTo(w - 4.5, 10.5);
    ctx.lineTo(w - 6, h - 6);
    ctx.closePath();
    ctx.fill();

    // Crown jewels
    ctx.fillStyle = '#ff5252';
    ctx.beginPath();
    ctx.arc(w / 2, h - 9, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4fc3f7';
    ctx.beginPath();
    ctx.arc(10.5, h - 9, 1.6, 0, Math.PI * 2);
    ctx.arc(w - 10.5, h - 9, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  const all = [
    glow,
    shadow,
    cloud,
    ring,
    spark,
    smoke,
    slash,
    pillar,
    rune,
    crater,
    star,
    lightShaft,
    crown,
  ];

  return {
    glow,
    shadow,
    cloud,
    ring,
    spark,
    smoke,
    slash,
    pillar,
    rune,
    crater,
    star,
    lightShaft,
    crown,
    updateAll() {
      for (const t of all) {
        if (!t.destroyed && t.source) {
          t.source.update();
        }
      }
    },
    destroy() {
      for (const t of all) {
        t.destroy(true);
      }
    },
  };
}
