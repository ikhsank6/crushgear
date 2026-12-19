export const ARENA_RADIUS = 10.8;
export const ROUND_SECONDS = 45;
export const STEP = 1 / 60;

export const gears = {
  lincah: {
    name: 'Lincah', type: 'Manuver cepat', color: '#58a8ff',
    stats: [5, 5, 2], mass: 0.9, speed: 7.4, steering: 3.4, acceleration: 7.6, boost: 5.2,
    halfWidth: 1.05, rear: 1.35, front: 2.25,
  },
  genta: {
    name: 'Genta', type: 'Benturan berat', color: '#ff9262',
    stats: [3, 2, 5], mass: 1.5, speed: 6.4, steering: 2.55, acceleration: 6.6, boost: 5.9,
    halfWidth: 1.13, rear: 1.24, front: 1.65,
  },
  nadi: {
    name: 'Nadi', type: 'Kendali seimbang', color: '#d9f477',
    stats: [4, 4, 4], mass: 1.15, speed: 7, steering: 3, acceleration: 7.1, boost: 5.6,
    halfWidth: 1.02, rear: 1.24, front: 1.62,
  },
};

export const gearIds = Object.keys(gears);
export const reasonLabels = {
  knockout: 'KO',
  ringout: 'Keluar arena',
  timeout: 'Waktu habis',
  simultaneous: 'Gugur bersamaan',
};
