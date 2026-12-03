/* World layout — every number here is authored, nothing is loaded. */
export const WORLD = {
  half: 4000,
  seaLevel: 0,
  fogDensity: 0.000062,
  sunAzimuth: 246,
  sunElevation: 10.5,
};

/* x/z in metres, r = radius to the underwater shelf edge, peak = summit height */
export const ISLANDS = [
  { x: -650, z: 450, r: 1480, peak: 430, seed: 11 },
  { x: 1780, z: -1480, r: 820, peak: 300, seed: 23 },
  { x: -2520, z: -980, r: 600, peak: 190, seed: 37 },
  { x: 820, z: 2080, r: 840, peak: 235, seed: 41 },
  { x: 2500, z: 1720, r: 390, peak: 95, seed: 53 },
  { x: -220, z: -2440, r: 540, peak: 175, seed: 67 },
  { x: 1380, z: 980, r: 130, peak: 42, seed: 71 },   // lighthouse islet
];

/* Race course: rings threaded around the main massif and out to the north-east. */
export const COURSE = [
  [0, 1760, 185],
  [520, 1080, 125],
  [1180, 430, 115],
  [1120, -420, 170],
  [420, -980, 250],
  [-520, -880, 320],
  [-1420, -260, 300],
  [-1820, 620, 240],
  [-1180, 1340, 175],
  [120, 1560, 150],
  [1450, 220, 175],
  [2180, -520, 210],
  [2520, -1360, 190],
  [1820, -2080, 160],
];

export const START = { x: 40, y: 205, z: 2520, heading: Math.PI };
