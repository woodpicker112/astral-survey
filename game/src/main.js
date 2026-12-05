// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play,
// paused and game over. A click on the starfield sets a navigation target;
// Space scans a site in range.
//
// ?seed=N fixes the sector's dealing. ?shot=start|play|discovery|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.
import { BEST_KEY, SHOT_SEED, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld, EVENT_CRYSTAL, EVENT_HIT, EVENT_LOSE, EVENT_LOW_FUEL,
  EVENT_REFUEL, EVENT_SCAN_DONE, EVENT_SCAN_START, EVENT_WIN,
} from './world.js';
import {
  ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_SCAN, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(shot ? SHOT_SEED : seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  // Staged scenes paint only twice, so the camera would still be travelling
  // from the sector's corner: put it on the ship at once. The title keeps
  // its slow drift from the corner, which frames the opening planet nicely.
  if (name !== 'start') renderer.snapCamera(world.state.ship);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each discovery.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Chart all 7 sites. Watch your fuel.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(world.state.won
      ? `Sector charted. Score ${world.state.score}. Best ${best}.`
      : `${world.state.loseReason}. Score ${world.state.score}. Best ${best}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_SCAN_START) audio.scan();
    if (events & EVENT_SCAN_DONE) {
      audio.discovery();
      const last = world.state.log[world.state.log.length - 1];
      if (last) announce(last.message);
    }
    if (events & EVENT_CRYSTAL) audio.crystal();
    if (events & EVENT_HIT) {
      audio.hit();
      announce(`Asteroid strike. Hull ${Math.round(world.state.ship.hull)}.`);
    }
    if (events & EVENT_REFUEL) audio.refuel();
    if (events & EVENT_LOW_FUEL) announce('Low fuel. Find a depot.');
    if (events & EVENT_WIN || events & EVENT_LOSE) endGame();
  }

  function handleActions(actions) {
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    const actions = input.takeActions();
    if (actions & (ACTION_CONFIRM | ACTION_SCAN | ACTION_MUTE | ACTION_PAUSE)) audio.unlock();
    handleActions(actions);
    if (screen === SCREEN_TITLE) {
      // The title's backdrop lives: asteroids drift, the sector breathes.
      world.step(STEP, { thrust: false, brake: false, turn: 0, scanPressed: false, navClick: null });
      return;
    }
    const click = input.takeClick();
    const controls = {
      thrust: input.thrusting(),
      brake: input.braking(),
      turn: input.turn(),
      scanPressed: Boolean(actions & ACTION_SCAN),
      navClick: null,
    };
    if (click !== null && screen === SCREEN_PLAY) {
      controls.navClick = renderer.screenToWorld(click.x, click.y);
    }
    const events = world.step(STEP, controls);
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
      // Paused and over screens still read their keys (resume, restart, mute).
      const actions = input.takeActions();
      if (actions & ACTION_MUTE) audio.toggleMute();
      handleActions(actions);
      input.takeClick();
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the ship drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A read-only handle for play-testing in a browser console. It exposes the
  // live state and screen only; it cannot change the game from outside.
  window.__astral = {
    get state() { return world.state; },
    get screen() { return screen; },
  };

  announce('Astral Survey. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
