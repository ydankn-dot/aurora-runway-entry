// Aurora Runway: shared constants for the flight model, the valley and the
// three sorties. Everything the other modules agree on lives here so the
// numbers can be tuned in one place.

export const WORLD = {
  size: 6400,          // metres, square; x east, z south, y up
  grid: 100,           // heightfield vertices per side
  waterLevel: 6,       // river and lake surface height
  runway: {
    x: 1050,           // centreline on the east bank, clear of the river
    z: 2150,           // centre of the strip, southern end of the valley
    length: 720,
    width: 46,
    heading: 0,        // strip runs north-south; land heading north (000)
    elevation: 14,
  },
};

export const PLANE = {
  maxSpeed: 78,        // m/s at full throttle, level
  stallSpeed: 23,      // m/s; below this the wing stops holding her up
  cruiseThrottle: 0.62,
  maxBank: 1.15,       // radians of roll the stick can ask for
  maxPitch: 0.62,      // radians of nose up/down the stick can ask for
  turnGain: 0.62,      // heading rate per radian of bank, scaled by speed
  climbGain: 26,       // vertical speed at full pitch and cruise, m/s
  fuelCapacity: 100,   // litres; a sortie is a fuel decision, not a timer
  fuelBurn: 0.16,      // litres per second at full throttle
  boostBurn: 0.55,     // extra litres per second while boosting
  boostThrust: 16,     // extra m/s of target speed while boosting
  hull: 100,
};

export const RING_RADIUS = 34;

// The three sorties. Ring gates are placed by hand over the valley so each
// mission teaches a different discipline: gentle turns, a low canyon run,
// then a dusk mail run in gusting wind with less fuel than you would like.
export const MISSIONS = [
  {
    id: 'ring-run',
    name: 'Ring Run',
    brief: 'Thread 6 gates over the river, then put her down on runway 36.',
    fuel: 100,
    wind: 0,
    parTime: 210,
    rings: [
      [620, 170, 1560], [-60, 200, 980], [-520, 240, 150],
      [-180, 210, -650], [320, 260, -1250], [700, 210, -380],
    ],
  },
  {
    id: 'canyon-dash',
    name: 'Canyon Dash',
    brief: '8 low gates through the narrows. Mind the walls, mind the clock.',
    fuel: 82,
    wind: 1.6,
    parTime: 240,
    rings: [
      [560, 110, 1620], [-40, 85, 1080], [-430, 110, 420],
      [-560, 150, -260], [-300, 120, -900], [80, 95, -1400],
      [520, 140, -950], [760, 185, -120],
    ],
  },
  {
    id: 'night-mail',
    name: 'Night Mail',
    brief: 'Deliver the mail through 7 gates in gusting dusk wind, then land.',
    fuel: 68,
    wind: 4.2,
    parTime: 260,
    rings: [
      [640, 230, 1460], [-40, 300, 720], [-620, 340, -100],
      [-420, 280, -950], [140, 330, -1600], [760, 300, -1100],
      [900, 235, -220],
    ],
  },
];

// Dusk palette: indigo zenith, magenta band, ember horizon, teal river.
export const PALETTE = {
  zenith: '#1b2450',
  midSky: '#5b3a7d',
  horizon: '#f2995c',
  sunCore: '#ffd9a0',
  fog: [226, 138, 105],
  water: [38, 110, 122],
  hudAmber: '#ffb454',
  hudGreen: '#7dffb0',
  hudRed: '#ff5d5d',
  panel: 'rgba(10, 16, 28, 0.72)',
  panelEdge: 'rgba(255, 180, 84, 0.55)',
};

export const STEP = 1 / 60;
export const KT = 1.94384;   // m/s to knots
export const FT = 3.28084;   // metres to feet
