// Drawing only: the sector and the current screen in, pixels out. The 1280x720
// logical view is scaled to fit the window and centred; the camera follows the
// ship with a little lookahead. Everything the game shows is drawn here:
// parallax starfield, nebula haze, planets with their own faces, the ship and
// its exhaust, the HUD (fuel, hull, crystals, time, score, survey), the
// discovery log, the minimap, and the title, paused and end panels.

import { FIELD, FONT, PALETTE, SHIP, WORLD } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TAU = Math.PI * 2;

function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function wrapText(context, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line === '' ? word : `${line} ${word}`;
    if (context.measureText(next).width > maxWidth && line !== '') {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, ratio: 1 };
  const camera = { x: 0, y: 0 };
  const fonts = new Map();

  // The starfield lives on a tile the camera slides over: three layers, each
  // slower than the one before, so the sector feels deep.
  const starLayers = [];
  {
    const layerSeeds = [11, 23, 47];
    const counts = [90, 70, 50];
    const factors = [0.25, 0.5, 1];
    for (let layer = 0; layer < 3; layer += 1) {
      const random = mulberry(layerSeeds[layer]);
      const stars = [];
      for (let i = 0; i < counts[layer]; i += 1) {
        stars.push({
          x: random() * FIELD.width, y: random() * FIELD.height,
          r: 0.6 + random() * (layer === 2 ? 1.6 : 1.1),
          a: 0.35 + random() * 0.6, tw: random() * TAU,
        });
      }
      starLayers.push({ factor: factors[layer], stars });
    }
  }

  // The nebula haze is painted once to an offscreen tile and slid slowly
  // under the stars, so no frame pays for its gradients.
  const nebula = document.createElement('canvas');
  nebula.width = 1024;
  nebula.height = 1024;
  {
    const nctx = nebula.getContext('2d');
    nctx.clearRect(0, 0, 1024, 1024);
    const blobs = [
      { x: 200, y: 260, r: 340, color: PALETTE.nebulaA },
      { x: 820, y: 180, r: 300, color: PALETTE.nebulaB },
      { x: 620, y: 760, r: 380, color: PALETTE.nebulaC },
      { x: 150, y: 820, r: 260, color: PALETTE.nebulaB },
    ];
    for (const blob of blobs) {
      const g = nctx.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, blob.r);
      g.addColorStop(0, blob.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      nctx.globalAlpha = 0.62;
      nctx.fillStyle = g;
      nctx.fillRect(blob.x - blob.r, blob.y - blob.r, blob.r * 2, blob.r * 2);
    }
    nctx.globalAlpha = 1;
  }

  // Each planet's face is dealt once from its name, so the same planet always
  // wears the same craters, bands and streaks.
  const faces = new Map();
  function faceFor(site) {
    if (faces.has(site.id)) return faces.get(site.id);
    const random = mulberry(hashSeed(site.id));
    const face = { craters: [], bands: [], streaks: [] };
    const n = site.kind === 'planet' ? 9 : 0;
    for (let i = 0; i < n; i += 1) {
      const a = random() * TAU;
      const d = Math.sqrt(random()) * site.radius * 0.62;
      face.craters.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: 2 + random() * site.radius * 0.16 });
    }
    for (let i = 0; i < 5; i += 1) {
      face.bands.push({ y: (random() - 0.5) * site.radius * 1.4, h: 3 + random() * 7, a: 0.1 + random() * 0.22 });
    }
    for (let i = 0; i < 4; i += 1) {
      face.streaks.push({ a: random() * TAU, len: site.radius * (0.5 + random() * 0.7), w: 2 + random() * 3 });
    }
    faces.set(site.id, face);
    return face;
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
    view.ratio = ratio;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight ?? ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ?? ''} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function updateCamera(ship) {
    const look = 90;
    const speed = Math.hypot(ship.vx, ship.vy);
    const tx = ship.x + (speed > 10 ? (ship.vx / speed) * look : 0) - FIELD.width / 2;
    const ty = ship.y + (speed > 10 ? (ship.vy / speed) * look : 0) - FIELD.height / 2;
    camera.x += (clamp(tx, 0, WORLD.width - FIELD.width) - camera.x) * 0.08;
    camera.y += (clamp(ty, 0, WORLD.height - FIELD.height) - camera.y) * 0.08;
  }

  /** Put the camera on the ship at once (staged screenshots, which paint only twice). */
  function snapCamera(ship) {
    camera.x = clamp(ship.x - FIELD.width / 2, 0, WORLD.width - FIELD.width);
    camera.y = clamp(ship.y - FIELD.height / 2, 0, WORLD.height - FIELD.height);
  }

  /** Canvas CSS pixels to world coordinates, through the view and the camera. */
  function screenToWorld(sx, sy) {
    const lx = (sx * view.ratio - view.x) / view.scale;
    const ly = (sy * view.ratio - view.y) / view.scale;
    return { x: lx + camera.x, y: ly + camera.y };
  }

  function drawBackground(elapsed) {
    context.fillStyle = PALETTE.skyTop;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const nx = ((-camera.x * 0.12) % 1024 + 1024) % 1024;
    const ny = ((-camera.y * 0.12) % 1024 + 1024) % 1024;
    context.globalAlpha = 0.85;
    context.drawImage(nebula, nx - 1024, ny - 1024);
    context.drawImage(nebula, nx, ny - 1024);
    context.drawImage(nebula, nx - 1024, ny);
    context.drawImage(nebula, nx, ny);
    context.globalAlpha = 1;
    for (const layer of starLayers) {
      for (const star of layer.stars) {
        const sx = (((star.x - camera.x * layer.factor) % FIELD.width) + FIELD.width) % FIELD.width;
        const sy = (((star.y - camera.y * layer.factor) % FIELD.height) + FIELD.height) % FIELD.height;
        const twinkle = 0.75 + 0.25 * Math.sin(elapsed * 1.4 + star.tw);
        context.globalAlpha = star.a * twinkle;
        context.fillStyle = '#dfe9ff';
        context.beginPath();
        context.arc(sx, sy, star.r, 0, TAU);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }

  function drawPlanet(site, elapsed) {
    const face = faceFor(site);
    const pulse = site.pulse;
    if (pulse > 0) {
      context.globalAlpha = pulse * 0.5;
      context.strokeStyle = site.glow;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(site.x, site.y, site.radius + (1 - pulse) * 90, 0, TAU);
      context.stroke();
      context.globalAlpha = 1;
    }
    // Atmosphere halo.
    const halo = context.createRadialGradient(site.x, site.y, site.radius * 0.7, site.x, site.y, site.radius * 1.7);
    halo.addColorStop(0, site.glow);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    context.globalAlpha = 0.28;
    context.fillStyle = halo;
    context.beginPath();
    context.arc(site.x, site.y, site.radius * 1.7, 0, TAU);
    context.fill();
    context.globalAlpha = 1;

    if (site.ringed) {
      context.save();
      context.translate(site.x, site.y);
      context.rotate(-0.35);
      context.strokeStyle = 'rgba(230, 200, 130, 0.55)';
      context.lineWidth = 7;
      context.beginPath();
      context.ellipse(0, 0, site.radius * 1.7, site.radius * 0.42, 0, Math.PI, TAU);
      context.stroke();
      context.restore();
    }

    // Body with light from the top-left.
    const body = context.createRadialGradient(site.x - site.radius * 0.4, site.y - site.radius * 0.45, site.radius * 0.1, site.x, site.y, site.radius);
    body.addColorStop(0, site.color);
    body.addColorStop(0.75, site.color);
    body.addColorStop(1, site.dark);
    context.fillStyle = body;
    context.beginPath();
    context.arc(site.x, site.y, site.radius, 0, TAU);
    context.fill();
    // Clip the face details to the disc.
    context.save();
    context.beginPath();
    context.arc(site.x, site.y, site.radius, 0, TAU);
    context.clip();
    if (site.ringed) {
      for (const band of face.bands) {
        context.globalAlpha = band.a;
        context.fillStyle = '#f5d9a0';
        context.fillRect(site.x - site.radius, site.y + band.y, site.radius * 2, band.h);
      }
      context.globalAlpha = 1;
    }
    context.fillStyle = 'rgba(0,0,0,0.22)';
    for (const crater of face.craters) {
      context.beginPath();
      context.arc(site.x + crater.x, site.y + crater.y, crater.r, 0, TAU);
      context.fill();
    }
    context.strokeStyle = 'rgba(255,255,255,0.28)';
    for (const streak of face.streaks) {
      context.lineWidth = streak.w;
      context.beginPath();
      context.moveTo(site.x + Math.cos(streak.a) * site.radius * 0.2, site.y + Math.sin(streak.a) * site.radius * 0.2);
      context.lineTo(site.x + Math.cos(streak.a) * streak.len, site.y + Math.sin(streak.a) * streak.len);
      context.stroke();
    }
    // Night side.
    const night = context.createRadialGradient(site.x + site.radius * 0.55, site.y + site.radius * 0.5, site.radius * 0.2, site.x + site.radius * 0.3, site.y + site.radius * 0.3, site.radius * 1.15);
    night.addColorStop(0, 'rgba(2,4,12,0.55)');
    night.addColorStop(1, 'rgba(2,4,12,0)');
    context.fillStyle = night;
    context.fillRect(site.x - site.radius, site.y - site.radius, site.radius * 2, site.radius * 2);
    context.restore();

    if (site.ringed) {
      context.save();
      context.translate(site.x, site.y);
      context.rotate(-0.35);
      context.strokeStyle = 'rgba(240, 214, 150, 0.8)';
      context.lineWidth = 7;
      context.beginPath();
      context.ellipse(0, 0, site.radius * 1.7, site.radius * 0.42, 0, 0, Math.PI);
      context.stroke();
      context.restore();
    }
  }

  function drawStation(site, elapsed) {
    const blink = 0.5 + 0.5 * Math.sin(elapsed * 3);
    // Solar wings, deep blue with panel seams.
    context.fillStyle = '#1d4e89';
    context.fillRect(site.x - 58, site.y - 7, 44, 14);
    context.fillRect(site.x + 14, site.y - 7, 44, 14);
    context.strokeStyle = 'rgba(160, 200, 255, 0.5)';
    context.lineWidth = 1;
    for (let i = 1; i < 4; i += 1) {
      context.beginPath();
      context.moveTo(site.x - 58 + i * 11, site.y - 7);
      context.lineTo(site.x - 58 + i * 11, site.y + 7);
      context.stroke();
      context.beginPath();
      context.moveTo(site.x + 14 + i * 11, site.y - 7);
      context.lineTo(site.x + 14 + i * 11, site.y + 7);
      context.stroke();
    }
    // Spine and hub.
    context.fillStyle = '#8b98ac';
    context.fillRect(site.x - 16, site.y - 4, 32, 8);
    context.fillStyle = '#3d4a61';
    context.fillRect(site.x - 12, site.y - 12, 24, 24);
    // Antenna dish.
    context.strokeStyle = '#9aa7b8';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(site.x, site.y - 12);
    context.lineTo(site.x + 8, site.y - 24);
    context.stroke();
    context.fillStyle = site.glow;
    context.globalAlpha = 0.4 + 0.6 * blink;
    context.beginPath();
    context.arc(site.x + 8, site.y - 25, 3.5, 0, TAU);
    context.fill();
    context.globalAlpha = 1;
    context.strokeStyle = 'rgba(255, 209, 102, 0.5)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(site.x, site.y, site.radius + 8 + blink * 4, 0, TAU);
    context.stroke();
  }

  function drawCrystalField(site, elapsed) {
    for (let i = 0; i < 9; i += 1) {
      const a = (i / 9) * TAU + 0.3;
      const d = site.radius * (0.35 + ((i * 37) % 10) / 22);
      const x = site.x + Math.cos(a) * d;
      const y = site.y + Math.sin(a) * d;
      const s = 7 + ((i * 13) % 5) * 2.4;
      const shimmer = 0.65 + 0.35 * Math.sin(elapsed * 2 + i * 1.7);
      context.globalAlpha = shimmer;
      context.fillStyle = site.glow;
      context.beginPath();
      context.moveTo(x, y - s);
      context.lineTo(x + s * 0.55, y);
      context.lineTo(x, y + s);
      context.lineTo(x - s * 0.55, y);
      context.closePath();
      context.fill();
    }
    context.globalAlpha = 1;
    context.strokeStyle = 'rgba(126, 240, 212, 0.4)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(site.x, site.y, site.radius, 0, TAU);
    context.stroke();
  }

  function drawDepot(depot, state, elapsed) {
    const near = Math.hypot(state.ship.x - depot.x, state.ship.y - depot.y) <= depot.radius + 50;
    context.strokeStyle = near ? '#59d67e' : 'rgba(140,170,220,0.7)';
    context.lineWidth = 2.5;
    context.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU - Math.PI / 2;
      const x = depot.x + Math.cos(a) * depot.radius;
      const y = depot.y + Math.sin(a) * depot.radius;
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
    context.stroke();
    context.fillStyle = '#22314f';
    context.fill();
    context.fillStyle = near ? '#59d67e' : '#6fc3ff';
    context.beginPath();
    context.arc(depot.x, depot.y, 7, 0, TAU);
    context.fill();
    const blink = 0.5 + 0.5 * Math.sin(elapsed * 2.4);
    context.globalAlpha = 0.35 + 0.4 * blink;
    context.fillStyle = '#59d67e';
    context.beginPath();
    context.arc(depot.x, depot.y, depot.radius + 6 + blink * 5, 0, TAU);
    context.globalAlpha = 0.14;
    context.fill();
    context.globalAlpha = 1;
    text(depot.name, depot.x, depot.y + depot.radius + 20, 13, PALETTE.muted, 'center');
  }

  function drawAsteroids(state) {
    for (const rock of state.asteroids) {
      context.save();
      context.translate(rock.x, rock.y);
      context.rotate(rock.angle);
      context.fillStyle = '#5a6274';
      context.beginPath();
      const points = 8;
      for (let i = 0; i < points; i += 1) {
        const a = (i / points) * TAU;
        const wobble = 1 + 0.22 * Math.sin(rock.seed * 91 + i * 2.4);
        const x = Math.cos(a) * rock.radius * wobble;
        const y = Math.sin(a) * rock.radius * wobble;
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(0,0,0,0.3)';
      context.beginPath();
      context.arc(-rock.radius * 0.25, -rock.radius * 0.2, rock.radius * 0.3, 0, TAU);
      context.fill();
      context.restore();
    }
  }

  function drawCrystals(state, elapsed) {
    for (const crystal of state.crystals) {
      if (crystal.taken) continue;
      const bob = Math.sin(elapsed * 2 + crystal.phase) * 3;
      const s = 8;
      context.save();
      context.translate(crystal.x, crystal.y + bob);
      context.rotate(Math.PI / 4);
      context.fillStyle = '#7ef0d4';
      context.globalAlpha = 0.9;
      context.fillRect(-s / 2, -s / 2, s, s);
      context.restore();
      context.globalAlpha = 1;
    }
  }

  function drawShip(state, elapsed) {
    const ship = state.ship;
    const blink = ship.invulnerable > 0 && Math.floor(ship.invulnerable * 10) % 2 === 0;
    if (blink) return;
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    if (ship.thrusting) {
      const flicker = 0.75 + 0.5 * Math.sin(elapsed * 42) * Math.random();
      const len = 30 * flicker;
      const flame = context.createLinearGradient(-14, 0, -14 - len, 0);
      flame.addColorStop(0, '#fff3c4');
      flame.addColorStop(0.5, '#ffb454');
      flame.addColorStop(1, 'rgba(255, 122, 61, 0)');
      context.fillStyle = flame;
      context.beginPath();
      context.moveTo(-14, -6);
      context.lineTo(-14 - len, 0);
      context.lineTo(-14, 6);
      context.closePath();
      context.fill();
    }
    context.fillStyle = PALETTE.ship;
    context.beginPath();
    context.moveTo(22, 0);
    context.lineTo(-12, -11);
    context.lineTo(-6, 0);
    context.lineTo(-12, 11);
    context.closePath();
    context.fill();
    context.fillStyle = '#1b2a4a';
    context.beginPath();
    context.arc(6, 0, 4.5, 0, TAU);
    context.fill();
    context.fillStyle = '#6fc3ff';
    context.beginPath();
    context.arc(7, 0, 2.5, 0, TAU);
    context.fill();
    context.restore();
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      if (!p.active) continue;
      context.globalAlpha = Math.max(0, p.life / p.maxLife);
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawSiteLabels(state) {
    for (const site of state.sites) {
      const label = site.scanned ? `✓ ${site.name}` : `◇ ${site.name}`;
      text(label, site.x, site.y + site.radius + 20, 13, site.scanned ? PALETTE.gold : PALETTE.muted, 'center');
    }
  }

  function drawNavTarget(state) {
    const target = state.navTarget;
    if (target === null) return;
    const ship = state.ship;
    context.strokeStyle = 'rgba(238, 243, 251, 0.45)';
    context.setLineDash([6, 8]);
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(ship.x, ship.y);
    context.lineTo(target.x, target.y);
    context.stroke();
    context.setLineDash([]);
    const spin = state.elapsed * 1.2;
    context.save();
    context.translate(target.x, target.y);
    context.rotate(spin);
    context.strokeStyle = '#ffd166';
    context.lineWidth = 2;
    context.strokeRect(-9, -9, 18, 18);
    context.restore();
    const d = Math.round(Math.hypot(target.x - ship.x, target.y - ship.y));
    text(`${target.name ?? 'TARGET'} — ${d}u`, target.x, target.y - 22, 13, PALETTE.banner, 'center');
  }

  function drawScan(state) {
    if (!state.scanning || state.scanTarget === null) return;
    const target = state.scanTarget;
    const ship = state.ship;
    context.strokeStyle = PALETTE.scan;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(target.x, target.y, target.radius + 14, -Math.PI / 2, -Math.PI / 2 + TAU * state.scanProgress);
    context.stroke();
    context.strokeStyle = 'rgba(126, 240, 212, 0.4)';
    context.beginPath();
    context.moveTo(ship.x, ship.y);
    context.lineTo(target.x, target.y);
    context.stroke();
    const pulse = (state.elapsed * 2) % 1;
    context.globalAlpha = 0.5 * (1 - pulse);
    context.strokeStyle = PALETTE.scan;
    context.beginPath();
    context.arc(ship.x, ship.y, 20 + pulse * 60, 0, TAU);
    context.stroke();
    context.globalAlpha = 1;
  }

  function bar(x, y, w, h, frac, color, bg) {
    context.fillStyle = bg;
    context.fillRect(x, y, w, h);
    context.fillStyle = color;
    context.fillRect(x, y, w * clamp(frac, 0, 1), h);
  }

  function drawHud(state, best) {
    const ship = state.ship;
    context.fillStyle = PALETTE.panel;
    context.fillRect(0, 0, FIELD.width, 46);
    context.fillStyle = 'rgba(140, 170, 220, 0.25)';
    context.fillRect(0, 46, FIELD.width, 1);
    text('FUEL', 18, 17, 12, PALETTE.muted, 'left');
    bar(62, 12, 130, 12, ship.fuel / SHIP.startFuel, ship.fuel <= 20 ? PALETTE.fuelLow : PALETTE.fuel, 'rgba(255,255,255,0.12)');
    text(`${Math.round(ship.fuel)}`, 200, 17, 12, PALETTE.text, 'left');
    text('HULL', 240, 17, 12, PALETTE.muted, 'left');
    bar(284, 12, 90, 12, ship.hull / SHIP.startHull, PALETTE.hull, 'rgba(255,255,255,0.12)');
    text(`${Math.round(ship.hull)}`, 382, 17, 12, PALETTE.text, 'left');
    text(`◆ ${state.crystalCount}`, 430, 17, 13, PALETTE.crystal, 'left');
    text(`SCORE ${state.score.toLocaleString('en-US')}`, FIELD.width / 2 - 130, 17, 14, PALETTE.text, 'left', '600');
    text(`SURVEY ${state.scannedCount}/7`, FIELD.width / 2 + 60, 17, 14, PALETTE.gold, 'left', '600');
    text(`TIME ${formatTime(state.elapsed)}`, FIELD.width - 180, 17, 13, PALETTE.text, 'right');
    text(`BEST ${best.toLocaleString('en-US')}`, FIELD.width - 18, 17, 12, PALETTE.muted, 'right');
    if (state.refueling) text('REFUELING…', FIELD.width / 2, 66, 14, '#59d67e', 'center', '600');
    else if (ship.fuel <= 20 && !state.won && !state.lost) text('LOW FUEL — FIND A DEPOT', FIELD.width / 2, 66, 14, PALETTE.danger, 'center', '600');
  }

  function drawLog(state) {
    const x = 1006;
    const y = 60;
    const w = 256;
    const entries = state.log.slice(-5);
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, w, 34 + entries.length * 32, 8);
    context.fill();
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 1;
    context.stroke();
    text('DISCOVERY LOG', x + 14, y + 21, 12, PALETTE.gold, 'left', '600');
    context.font = `12px ${FONT}`;
    let line = y + 40;
    for (const entry of entries) {
      const wrapped = wrapText(context, entry.message, w - 28);
      const shown = wrapped.slice(0, 2);
      for (let i = 0; i < shown.length; i += 1) {
        text(shown[i], x + 14, line, 12, i === 0 ? PALETTE.text : PALETTE.muted, 'left');
        line += 15;
      }
      line += 2;
    }
  }

  function drawMinimap(state) {
    const w = 230;
    const h = 152;
    const x = FIELD.width - w - 18;
    const y = FIELD.height - h - 18;
    const sx = w / WORLD.width;
    const sy = h / WORLD.height;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 8);
    context.fill();
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 1;
    context.stroke();
    text('VELA REACH', x + 10, y + 16, 10, PALETTE.muted, 'left', '600');
    for (const site of state.sites) {
      context.fillStyle = site.scanned ? PALETTE.gold : 'rgba(238,243,251,0.75)';
      context.beginPath();
      context.arc(x + site.x * sx, y + site.y * sy, site.scanned ? 4 : 3, 0, TAU);
      context.fill();
      if (!site.scanned) {
        context.strokeStyle = 'rgba(238,243,251,0.75)';
        context.beginPath();
        context.arc(x + site.x * sx, y + site.y * sy, 5.5, 0, TAU);
        context.stroke();
      }
    }
    for (const depot of state.depots) {
      context.fillStyle = '#59d67e';
      context.fillRect(x + depot.x * sx - 3, y + depot.y * sy - 3, 6, 6);
    }
    const ship = state.ship;
    context.fillStyle = '#ffffff';
    context.save();
    context.translate(x + ship.x * sx, y + ship.y * sy);
    context.rotate(ship.angle);
    context.beginPath();
    context.moveTo(7, 0);
    context.lineTo(-5, -4);
    context.lineTo(-5, 4);
    context.closePath();
    context.fill();
    context.restore();
    context.strokeStyle = 'rgba(238,243,251,0.5)';
    context.strokeRect(x + camera.x * sx, y + camera.y * sy, FIELD.width * sx, FIELD.height * sy);
  }

  function drawPrompt(state) {
    const ship = state.ship;
    let prompt = '';
    let color = PALETTE.text;
    if (state.scanning && state.scanTarget) {
      prompt = `SCANNING ${state.scanTarget.name}… ${Math.round(state.scanProgress * 100)}%`;
      color = PALETTE.scan;
    } else {
      for (const site of state.sites) {
        if (!site.scanned && Math.hypot(ship.x - site.x, ship.y - site.y) <= 240 + site.radius) {
          prompt = `SPACE — SCAN ${site.name}`;
          color = PALETTE.scan;
          break;
        }
      }
    }
    if (prompt === '' && state.navTarget) {
      const d = Math.round(Math.hypot(state.navTarget.x - ship.x, state.navTarget.y - ship.y));
      prompt = `TARGET ${state.navTarget.name ?? ''} — ${d}u`;
      color = PALETTE.muted;
    }
    if (prompt !== '') text(prompt, FIELD.width / 2, FIELD.height - 24, 15, color, 'center', '600');
  }

  function drawBanner(state) {
    if (state.banner === '') return;
    const age = state.elapsed - state.bannerAt;
    if (age >= state.bannerLife) return;
    const alpha = age < 0.4 ? age / 0.4 : age > state.bannerLife - 0.8 ? (state.bannerLife - age) / 0.8 : 1;
    context.globalAlpha = clamp(alpha, 0, 1);
    text(state.banner, FIELD.width / 2, 120, 34, PALETTE.banner, 'center', '700');
    context.globalAlpha = 1;
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const height = 150 + lines.length * 30;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, width, height, 12);
    context.fill();
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 1;
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 64, 40, PALETTE.text, 'center', '700');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 108 + index * 30, 17, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 17, PALETTE.gold, 'center', '600');
  }

  /** Paint one frame: the sector, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 10 : 0;
    const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 10 : 0;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    updateCamera(state.ship);
    context.setTransform(view.scale, 0, 0, view.scale, view.x + shakeX * view.scale, view.y + shakeY * view.scale);
    context.save();
    context.beginPath();
    context.rect(0, 0, FIELD.width, FIELD.height);
    context.clip();
    context.translate(-camera.x, -camera.y);
    drawBackground(state.elapsed);
    for (const depot of state.depots) drawDepot(depot, state, state.elapsed);
    for (const site of state.sites) {
      if (site.kind === 'planet') drawPlanet(site, state.elapsed);
      else if (site.kind === 'station') drawStation(site, state.elapsed);
      else drawCrystalField(site, state.elapsed);
    }
    drawAsteroids(state);
    drawCrystals(state, state.elapsed);
    drawNavTarget(state);
    drawScan(state);
    drawShip(state, state.elapsed);
    drawParticles(state);
    drawSiteLabels(state);
    context.restore();
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawHud(state, best);
    drawLog(state);
    drawMinimap(state);
    drawPrompt(state);
    drawBanner(state);
    if (screen === SCREEN_TITLE) {
      drawPanel('ASTRAL SURVEY', [
        'Chart the unmapped Vela Reach — survey vessel Kestrel.',
        'Thrust W · Steer A D · Brake S · Scan Space · Click a site to set a course',
        'Fuel is precious. Depots refill it. Chart all 7 sites.',
      ], 'Press Space or click to launch');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The Reach will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      if (state.won) {
        drawPanel('SECTOR CHARTED', [
          `Score ${state.score.toLocaleString('en-US')}  ·  Time ${formatTime(state.elapsed)}  ·  Crystals ${state.crystalCount}`,
          `All 7 sites charted. Best ${best.toLocaleString('en-US')}.`,
        ], 'Press Space or click to fly again');
      } else {
        drawPanel(state.loseReason || 'MISSION FAILED', [
          `Score ${state.score.toLocaleString('en-US')}  ·  Survey ${state.scannedCount}/7  ·  Time ${formatTime(state.elapsed)}`,
          'The Reach keeps its secrets — this time.',
        ], 'Press Space or click to try again');
      }
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, screenToWorld, snapCamera };
}
