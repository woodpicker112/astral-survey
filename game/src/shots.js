// The screenshot scenes behind ?shot=start|play|discovery|end. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by a simple autopilot (turn toward the target, thrust when lined up,
// brake when closing fast, scan in range, detour to a depot when the tanks run
// low), so the frame is what a real game looks like and the same seed always
// gives the same frame.

import { STEP } from './config.js';
import { EVENT_WIN } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 13;
const END_LIMIT_SECONDS = 600;

function distance(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Steer the ship toward `target` (a site, depot or point). Returns the
 * controls for one step. `refuel` is a latch the caller owns: while it is set
 * the pilot heads for the nearest depot until the tanks are nearly full.
 */
function autopilot(state, world, target, refuel) {
  const ship = state.ship;
  let goal = target;
  if (refuel) {
    let best = null;
    let bestD = Infinity;
    for (const depot of state.depots) {
      const d = distance(ship.x, ship.y, depot.x, depot.y);
      if (d < bestD) { bestD = d; best = depot; }
    }
    goal = best;
  }
  if (goal === null || goal === undefined) return { thrust: false, brake: false, turn: 0, scanPressed: false, navClick: null };
  const dist = distance(ship.x, ship.y, goal.x, goal.y);
  const desired = Math.atan2(goal.y - ship.y, goal.x - ship.x);
  const diff = angleDiff(ship.angle, desired);
  const turn = diff > 0.08 ? 1 : diff < -0.08 ? -1 : 0;
  const speed = Math.hypot(ship.vx, ship.vy);
  const closing = dist > 1 ? (ship.vx * (goal.x - ship.x) + ship.vy * (goal.y - ship.y)) / dist : 0;
  let thrust = false;
  let brake = false;
  if (dist > 150 && Math.abs(diff) < 0.6 && closing < 380) thrust = true;
  if (dist < 340 && closing > 130) brake = true;
  const inRange = world.scanRangeSite();
  return { thrust, brake, turn, scanPressed: inRange !== null, navClick: null };
}

/** Run the world forward with the pilot until `done(state)` or the step cap. */
function runPilot(world, steps, pickTarget, done) {
  let refuel = false;
  for (let index = 0; index < steps; index += 1) {
    const state = world.state;
    if (state.ship.fuel < 45) refuel = true;
    if (state.ship.fuel > 92) refuel = false;
    const target = pickTarget(state, world, refuel);
    const events = world.step(STEP, autopilot(state, world, target, refuel));
    if (done !== undefined && done(state, events)) return events;
    if (events & EVENT_WIN) return events;
    if (state.lost) return events;
  }
  return 0;
}

function nearestSite(state, world) {
  const next = world.nearestUnscanned();
  return next === null ? null : next.site;
}

/**
 * Set `world` to the named scene (start, play, discovery or end; any other
 * name is start) and return the screen to draw over it and the best score to
 * show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'discovery' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, { thrust: false, brake: false, turn: 0, scanPressed: false, navClick: null });
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    runPilot(world, PLAY_SECONDS / STEP, nearestSite);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'discovery') {
    const aurelia = world.state.sites.find((site) => site.id === 'aurelia');
    runPilot(world, END_LIMIT_SECONDS / STEP, () => aurelia, (state) => aurelia.scanned);
    // A few more frames so the banner and the scan pulse are at their brightest.
    for (let index = 0; index < 0.5 / STEP; index += 1) {
      world.step(STEP, { thrust: false, brake: false, turn: 0, scanPressed: false, navClick: null });
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  // end: fly the whole survey until the sector is charted or the pilot is lost.
  runPilot(world, END_LIMIT_SECONDS / STEP, nearestSite);
  const over = world.state.won || world.state.lost;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
