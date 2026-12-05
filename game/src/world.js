// The game's rules and state, with no drawing and no browser in it: the ship's
// Newtonian flight, the sector's sites and depots, scanning, fuel and hull,
// crystals, drifting asteroids, the discovery log, and the win and lose
// conditions. step() advances one fixed step and returns what happened as bit
// flags, so the caller can react without the world knowing about screens or
// sound. Nothing here allocates after createWorld returns.

import {
  ASTEROIDS, CRYSTAL_COUNT, CRYSTAL_FUEL, CRYSTAL_SCORE, DEPOTS, SCAN, SHIP,
  SITES, START, WORLD,
} from './config.js';

export const EVENT_SCAN_DONE = 1;
export const EVENT_SCAN_START = 2;
export const EVENT_HIT = 4;
export const EVENT_CRYSTAL = 8;
export const EVENT_REFUEL = 16;
export const EVENT_WIN = 32;
export const EVENT_LOSE = 64;
export const EVENT_LOW_FUEL = 128;

const TAU = Math.PI * 2;

function angleTo(ax, ay, bx, by) {
  return Math.atan2(by - ay, bx - ax);
}

function distance(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function angleDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export function createWorld(random) {
  const ship = {
    x: START.x, y: START.y, vx: 0, vy: 0, angle: START.angle,
    fuel: SHIP.startFuel, hull: SHIP.startHull, invulnerable: 0,
    thrusting: false, braking: false,
  };
  const sites = SITES.map((site) => ({ ...site, scanned: false, scannedAt: 0, pulse: 0 }));
  const depots = DEPOTS.map((depot) => ({ ...depot }));
  const crystals = [];
  for (let i = 0; i < CRYSTAL_COUNT; i += 1) {
    crystals.push({
      x: 500 + random() * (WORLD.width - 1000),
      y: 350 + random() * (WORLD.height - 700),
      taken: false, phase: random() * TAU,
    });
  }
  const asteroids = [];
  for (const belt of ASTEROIDS.belts) {
    for (let i = 0; i < belt.n; i += 1) {
      const a = random() * TAU;
      const r = Math.sqrt(random()) * belt.r;
      asteroids.push({
        x: belt.x + Math.cos(a) * r, y: belt.y + Math.sin(a) * r,
        radius: ASTEROIDS.minR + random() * (ASTEROIDS.maxR - ASTEROIDS.minR),
        vx: (random() - 0.5) * 14, vy: (random() - 0.5) * 14,
        spin: (random() - 0.5) * 0.6, angle: random() * TAU,
        seed: random(),
      });
    }
  }
  const particles = [];
  for (let i = 0; i < 256; i += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#ffffff' });
  }
  const state = {
    ship, sites, depots, crystals, asteroids, particles,
    score: 0, elapsed: 0, scannedCount: 0, crystalCount: 0,
    log: [], banner: '', bannerAt: 0, bannerLife: 0,
    scanTarget: null, scanProgress: 0, scanning: false,
    navTarget: null, shake: 0, won: false, lost: false, loseReason: '',
    lowFuelWarned: false, refueling: false, drift: 0,
  };

  function log(message) {
    state.log.push({ at: state.elapsed, message });
    if (state.log.length > 40) state.log.shift();
  }

  function showBanner(text, life) {
    state.banner = text;
    state.bannerAt = state.elapsed;
    state.bannerLife = life;
  }

  function spawnParticle(x, y, vx, vy, life, size, color) {
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      if (p.active) continue;
      p.active = true;
      p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      p.life = life; p.maxLife = life; p.size = size; p.color = color;
      return;
    }
  }

  function exhaust() {
    const back = ship.angle + Math.PI;
    const bx = ship.x + Math.cos(back) * 18;
    const by = ship.y + Math.sin(back) * 18;
    const spread = 0.5;
    const a = back + (random() - 0.5) * spread;
    const speed = 120 + random() * 90;
    spawnParticle(bx, by, Math.cos(a) * speed + ship.vx * 0.4, Math.sin(a) * speed + ship.vy * 0.4, 0.35 + random() * 0.3, 2 + random() * 2.5, random() < 0.5 ? '#ffb454' : '#ff7a3d');
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const a = random() * TAU;
      const s = speed * (0.4 + random() * 0.8);
      spawnParticle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.5 + random() * 0.5, 2 + random() * 3, color);
    }
  }

  function nearestUnscanned() {
    let best = null;
    let bestD = Infinity;
    for (const site of sites) {
      if (site.scanned) continue;
      const d = distance(ship.x, ship.y, site.x, site.y);
      if (d < bestD) { bestD = d; best = site; }
    }
    return best === null ? null : { site: best, distance: bestD };
  }

  function bearingTo(target) {
    const deg = ((angleTo(ship.x, ship.y, target.x, target.y) * 180) / Math.PI + 360) % 360;
    const points = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE'];
    return points[Math.round(deg / 45) % 8];
  }

  function scanRangeSite() {
    for (const site of sites) {
      if (site.scanned) continue;
      if (distance(ship.x, ship.y, site.x, site.y) <= SCAN.range + site.radius) return site;
    }
    return null;
  }

  function reset() {
    ship.x = START.x; ship.y = START.y; ship.vx = 0; ship.vy = 0; ship.angle = START.angle;
    ship.fuel = SHIP.startFuel; ship.hull = SHIP.startHull; ship.invulnerable = 0;
    ship.thrusting = false; ship.braking = false;
    for (const site of sites) { site.scanned = false; site.scannedAt = 0; site.pulse = 0; }
    for (const crystal of crystals) crystal.taken = false;
    for (const p of particles) p.active = false;
    state.score = 0; state.elapsed = 0; state.scannedCount = 0; state.crystalCount = 0;
    state.log = []; state.banner = ''; state.bannerAt = 0; state.bannerLife = 0;
    state.scanTarget = null; state.scanProgress = 0; state.scanning = false;
    state.navTarget = null; state.shake = 0; state.won = false; state.lost = false;
    state.loseReason = ''; state.lowFuelWarned = false; state.refueling = false; state.drift = 0;
    log('Launch from Haven Depot. Chart all 7 sites of the Vela Reach.');
    log('Fuel is precious: thrust burns it, depots refill it.');
  }

  /**
   * One fixed step. `controls` is { thrust, brake, turn (-1..1), scanPressed,
   * navClick: {x, y} | null }. Returns event bit flags.
   */
  function step(dt, controls) {
    let events = 0;
    if (state.won || state.lost) return events;
    state.elapsed += dt;

    if (controls.navClick) {
      state.navTarget = { x: controls.navClick.x, y: controls.navClick.y };
      for (const site of sites) {
        if (distance(controls.navClick.x, controls.navClick.y, site.x, site.y) <= site.radius + 30) {
          state.navTarget = { x: site.x, y: site.y, name: site.name, site };
          break;
        }
      }
      for (const depot of depots) {
        if (distance(controls.navClick.x, controls.navClick.y, depot.x, depot.y) <= depot.radius + 30) {
          state.navTarget = { x: depot.x, y: depot.y, name: depot.name, depot };
          break;
        }
      }
    }

    // Steering and thrust.
    ship.angle += controls.turn * SHIP.turnSpeed * dt;
    ship.thrusting = controls.thrust && ship.fuel > 0;
    ship.braking = controls.brake && ship.fuel > 0;
    if (ship.thrusting) {
      ship.vx += Math.cos(ship.angle) * SHIP.thrustAccel * dt;
      ship.vy += Math.sin(ship.angle) * SHIP.thrustAccel * dt;
      ship.fuel = Math.max(0, ship.fuel - SHIP.fuelBurn * dt);
      exhaust();
    } else if (ship.braking) {
      const speed = Math.hypot(ship.vx, ship.vy);
      if (speed > 1) {
        ship.vx -= (ship.vx / speed) * SHIP.brakeAccel * dt;
        ship.vy -= (ship.vy / speed) * SHIP.brakeAccel * dt;
      }
      ship.fuel = Math.max(0, ship.fuel - SHIP.brakeBurn * dt);
    }
    const drag = 1 - SHIP.drag * dt;
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x = Math.min(WORLD.width - 20, Math.max(20, ship.x + ship.vx * dt));
    ship.y = Math.min(WORLD.height - 20, Math.max(20, ship.y + ship.vy * dt));
    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2.2);

    // Low fuel warning, once per crossing.
    if (ship.fuel <= 20 && !state.lowFuelWarned) {
      state.lowFuelWarned = true;
      events |= EVENT_LOW_FUEL;
      showBanner('LOW FUEL — find a depot', 2.5);
      log('Fuel low. Reach a depot before the tanks run dry.');
    } else if (ship.fuel > 30) state.lowFuelWarned = false;

    // Out of fuel: six seconds of dead-stick drift, then the mission is lost.
    // Drifting into a depot still saves the ship.
    if (ship.fuel <= 0) {
      state.drift += dt;
      if (state.drift > 6) {
        state.lost = true;
        state.loseReason = 'OUT OF FUEL';
        log('Tanks dry. The Kestrel drifts, dark, among the stars.');
        return events | EVENT_LOSE;
      }
    } else {
      state.drift = 0;
    }

    // Refuel at a depot: slow and close.
    state.refueling = false;
    for (const depot of depots) {
      if (distance(ship.x, ship.y, depot.x, depot.y) <= depot.radius + 50 && speed < 80 && ship.fuel < SHIP.startFuel) {
        ship.fuel = Math.min(SHIP.startFuel, ship.fuel + 30 * dt);
        state.refueling = true;
        if (ship.fuel >= SHIP.startFuel) {
          events |= EVENT_REFUEL;
          log(`Tanks full at ${depot.name}.`);
        }
        break;
      }
    }

    // Crystals: small pickups that pay a little score and a little fuel.
    for (const crystal of crystals) {
      if (crystal.taken) continue;
      if (distance(ship.x, ship.y, crystal.x, crystal.y) <= SHIP.radius + 16) {
        crystal.taken = true;
        state.crystalCount += 1;
        state.score += CRYSTAL_SCORE;
        ship.fuel = Math.min(SHIP.startFuel, ship.fuel + CRYSTAL_FUEL);
        events |= EVENT_CRYSTAL;
        burst(crystal.x, crystal.y, '#7ef0d4', 10, 120);
      }
    }

    // Asteroids drift and hurt.
    for (const rock of asteroids) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.angle += rock.spin * dt;
      if (rock.x < 0) rock.x += WORLD.width;
      if (rock.x > WORLD.width) rock.x -= WORLD.width;
      if (rock.y < 0) rock.y += WORLD.height;
      if (rock.y > WORLD.height) rock.y -= WORLD.height;
      if (ship.invulnerable === 0 && distance(ship.x, ship.y, rock.x, rock.y) <= SHIP.radius + rock.radius * 0.8) {
        ship.hull -= SHIP.hullHit;
        ship.invulnerable = SHIP.invulnerable;
        state.shake = 1;
        events |= EVENT_HIT;
        burst(ship.x, ship.y, '#ff8a5c', 16, 200);
        // Shove the ship clear of the rock.
        const push = angleTo(rock.x, rock.y, ship.x, ship.y);
        ship.vx += Math.cos(push) * 160;
        ship.vy += Math.sin(push) * 160;
        if (ship.hull <= 0) {
          ship.hull = 0;
          state.lost = true;
          state.loseReason = 'HULL DESTROYED';
          log('Hull breached. The Kestrel is lost to the Reach.');
          return events | EVENT_LOSE;
        }
        log('Asteroid strike! Hull down. Fly clear of the belt.');
      }
    }

    // Scanning: press Space in range to chart a site.
    const inRange = scanRangeSite();
    if (controls.scanPressed && inRange && !state.scanning) {
      state.scanning = true;
      state.scanTarget = inRange;
      state.scanProgress = 0;
      events |= EVENT_SCAN_START;
    }
    if (state.scanning) {
      const target = state.scanTarget;
      if (target === null || target.scanned || distance(ship.x, ship.y, target.x, target.y) > SCAN.range + target.radius) {
        state.scanning = false;
        state.scanTarget = null;
        state.scanProgress = 0;
      } else {
        state.scanProgress += dt / SCAN.seconds;
        if (state.scanProgress >= 1) {
          state.scanning = false;
          state.scanTarget = null;
          state.scanProgress = 0;
          target.scanned = true;
          target.scannedAt = state.elapsed;
          target.pulse = 1;
          state.scannedCount += 1;
          if (state.navTarget && state.navTarget.site === target) state.navTarget = null;
          state.score += target.value;
          events |= EVENT_SCAN_DONE;
          burst(target.x, target.y, target.glow, 26, 260);
          showBanner(`NEW DISCOVERY — ${target.name}`, 3);
          log(`Charted ${target.name}. ${target.blurb}`);
          const next = nearestUnscanned();
          if (next) {
            log(`Signal triangulates: nearest uncharted site bears ${bearingTo(next.site)}, ${Math.round(next.distance)}u away.`);
          }
          if (state.scannedCount >= sites.length) {
            state.won = true;
            showBanner('SECTOR CHARTED', 5);
            log('All 7 sites charted. The Vela Reach is mapped — mission complete.');
            return events | EVENT_WIN;
          }
        }
      }
    }

    // Site scan pulses fade.
    for (const site of sites) {
      if (site.pulse > 0) site.pulse = Math.max(0, site.pulse - dt * 0.5);
    }

    // Particles age.
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 1.6 * dt;
      p.vy *= 1 - 1.6 * dt;
    }

    return events;
  }

  reset();
  return { state, reset, step, nearestUnscanned, scanRangeSite, bearingTo };
}
