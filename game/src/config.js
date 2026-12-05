// Astral Survey — every tuning number, colour and place name in one place.
// The sector is a fixed 3600x2400 chart; the camera follows the ship and the
// renderer scales a 1280x720 logical view to the window, so no rule below
// depends on the screen size.

export const WORLD = { width: 3600, height: 2400 };

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const SHIP = {
  radius: 16,
  thrustAccel: 300,
  brakeAccel: 210,
  turnSpeed: 3.4,
  maxSpeed: 470,
  drag: 0.1,
  fuelBurn: 2.0,
  brakeBurn: 1.2,
  startFuel: 100,
  startHull: 100,
  hullHit: 14,
  invulnerable: 1.2,
};

export const SCAN = { range: 240, seconds: 1.2 };

export const SITES = [
  {
    id: 'ember', name: 'EMBER', kind: 'planet', x: 900, y: 700, radius: 64,
    color: '#e8632c', dark: '#7a2a10', glow: '#ff9a3d',
    blurb: 'A lava world. Rivers of molten rock; the drone logged thermal vents.',
    value: 400,
  },
  {
    id: 'tide', name: 'TIDE', kind: 'planet', x: 1500, y: 1650, radius: 72,
    color: '#2f7fd0', dark: '#123a63', glow: '#6fc3ff',
    blurb: 'An ocean world. One continent, endless shallows, and something moving below.',
    value: 500,
  },
  {
    id: 'derelict', name: 'KESTREL-9', kind: 'station', x: 1850, y: 320, radius: 46,
    color: '#9aa7b8', dark: '#4a5568', glow: '#ffd166',
    blurb: 'A derelict survey station, sister ship of our own Kestrel. Her log is intact.',
    value: 600,
  },
  {
    id: 'pale', name: 'PALE', kind: 'planet', x: 2250, y: 620, radius: 58,
    color: '#cfe8f5', dark: '#5f8296', glow: '#eaf7ff',
    blurb: 'An ice world. Geysers of frozen nitrogen paint the plains white.',
    value: 600,
  },
  {
    id: 'aurelia', name: 'AURELIA', kind: 'planet', x: 2850, y: 1500, radius: 96,
    color: '#d9a441', dark: '#6e4a17', glow: '#ffd98a', ringed: true,
    blurb: 'A ringed giant. Its bands hold shepherd moons no chart has ever named.',
    value: 800,
  },
  {
    id: 'rust', name: 'RUST', kind: 'planet', x: 3300, y: 900, radius: 62,
    color: '#b5542f', dark: '#5e2413', glow: '#ff8a5c',
    blurb: 'A desert world. Dunes of iron oxide hide the ruins of a river delta.',
    value: 700,
  },
  {
    id: 'crystals', name: 'CRYSTAL FIELD', kind: 'field', x: 3100, y: 2100, radius: 70,
    color: '#7ef0d4', dark: '#1d7a68', glow: '#a5ffe9',
    blurb: 'A field of singing crystals. They hum in key with the ship’s reactor.',
    value: 900,
  },
];

export const DEPOTS = [
  { id: 'haven', name: 'HAVEN DEPOT', x: 430, y: 1200, radius: 40 },
  { id: 'farlight', name: 'FARLIGHT DEPOT', x: 2650, y: 2100, radius: 40 },
];

export const START = { x: 300, y: 1200, angle: 0 };

export const CRYSTAL_COUNT = 14;
export const CRYSTAL_SCORE = 50;
export const CRYSTAL_FUEL = 4;

export const ASTEROIDS = { belts: [{ x: 1250, y: 1150, r: 260, n: 26 }, { x: 2500, y: 1050, r: 300, n: 30 }], minR: 12, maxR: 30 };

export const PALETTE = {
  backdrop: '#04060f',
  skyTop: '#070b1d',
  skyBottom: '#04060f',
  nebulaA: '#1b2a5e',
  nebulaB: '#4b2358',
  nebulaC: '#0e3a4a',
  ship: '#e8f1ff',
  shipAccent: '#ffb454',
  thrust: '#ffb454',
  thrustCore: '#fff3c4',
  text: '#eef3fb',
  muted: '#9aa8c0',
  dim: '#5d6b84',
  panel: 'rgba(8, 13, 28, 0.78)',
  panelBorder: 'rgba(140, 170, 220, 0.35)',
  fuel: '#59d67e',
  fuelLow: '#ff5d5d',
  hull: '#6fc3ff',
  crystal: '#7ef0d4',
  gold: '#f2c94c',
  banner: '#ffd166',
  scan: '#7ef0d4',
  danger: '#ff5d5d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'astral-survey.best';

/** Fixed seed for staged screenshots; normal play rolls its own seed. */
export const SHOT_SEED = 7;
