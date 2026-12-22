// Ring lonjong: semua titik berjarak `radius` dari ruas (-halfStraight, 0)–(halfStraight, 0).
export const RING = { halfStraight: 4.5, radius: 6.8 };
export const ROUND_SECONDS = 45;
export const STEP = 1 / 60;

// Gear melaju sendiri: tarikan ke lawan (rad/dtk), bagian kemudi yang boleh disenggol pemain,
// dan busur serta kecepatan putar sudut luncur selama hitung mundur.
export const AUTO = { homing: 0.9, nudge: 0.45, launchArc: 0.61, launchRate: 1 };
// Benturan: pengaruh selisih massa (0 = tidak ada, 1 = penuh), kekuatan pentalan, dan isi dasar
// meter jurus per hantaman.
export const CLASH = { massPower: 0.25, knock: 0.85, meter: 8 };
// Jurus: lama duel berhenti untuk cut-in, lama menerjang, laju terjangan, pengali pentalan, dan
// lama lawan melayang setelah terkena.
export const JURUS = { cutin: 1.1, seconds: 1.5, dash: 13, knock: 1.4, window: 0.4 };
// Terpental: laju ke arah dinding minimal (di awal dan saat dinding sudah lemah), selama gear
// masih melayang akibat hantaman.
export const EJECT = { speed: 12.5, lateSpeed: 6, window: 0.35 };
// Dinding melemah antara detik `start` dan `full`: pentalan dikalikan sampai `knock` dan gear
// melayang lebih lama sampai `window`.
export const PRESSURE = { start: 8, full: 32, knock: 1.8, window: 0.7 };
export const RIVAL_LAUNCH = [0.25, -0.3, 0.12];
// Menabrak pembatas cukup kencang (`speed` ke arah dinding) membuat gear berputar penuh selama
// `seconds`; di atas `hard` putarannya dua kali.
export const SPIN = { speed: 3.2, hard: 7.5, seconds: 0.85 };
// Level hanya mengubah sisi CPU. `eager` dan `guard` adalah ambang mendorong dan menahan jurus
// (makin rendah makin sering), `power` kekuatan hantamannya, `weight` ketahanannya terhadap
// pentalan, `meter` laju isi jurusnya, dan `reach` jarak ia mulai mendorong. Sedang = permainan biasa.
export const levels = {
  easy: { name: 'Mudah', note: 'Lawan jarang mendorong dan hantamannya ringan.',
    eager: 0.75, reach: 2.4, guard: 0.85, power: 0.9, weight: 0.92, meter: 0.7 },
  normal: { name: 'Sedang', note: 'Lawan seimbang dengan gearmu.',
    eager: 0.15, reach: 3.5, guard: 0.35, power: 1, weight: 1, meter: 1 },
  hard: { name: 'Sulit', note: 'Lawan agresif, kokoh, dan sering menahan jurus.',
    eager: -0.5, reach: 4.6, guard: -0.4, power: 1.18, weight: 1.18, meter: 1.35 },
};

// ID aset juga menjadi kunci riwayat duel di IndexedDB, terpisah dari nama tampilan.
export const gears = {
  lincah: {
    name: 'Skyfang', type: 'Manuver cepat', jurus: 'Tebasan Angin', color: '#61b5ff',
    stats: [5, 5, 2], mass: 1.05, speed: 7.4, steering: 3.4, acceleration: 7.6, boost: 5.2,
    halfWidth: 1.26, rear: 1.35, front: 2.3,
  },
  'black-skyfang': {
    name: 'Black Skyfang', type: 'Penebas bayangan', jurus: 'Tebasan Gerhana', color: '#ff4658',
    stats: [5, 4, 3], mass: 1.09, speed: 7.36, steering: 3.09, acceleration: 7.46, boost: 5.43,
    halfWidth: 1.27, rear: 1.38, front: 2.39,
  },
  genta: {
    name: 'Vortex', type: 'Benturan berat', jurus: 'Naga Pusaran', color: '#c99bff',
    stats: [3, 2, 5], mass: 1.4, speed: 6.4, steering: 2.55, acceleration: 6.6, boost: 5.9,
    halfWidth: 1.46, rear: 1.3, front: 2.07,
  },
  nadi: {
    name: 'Raijin', type: 'Kendali seimbang', jurus: 'Seruduk Halilintar', color: '#ffc93c',
    stats: [4, 4, 4], mass: 1.15, speed: 7, steering: 3, acceleration: 7.1, boost: 5.6,
    halfWidth: 1.31, rear: 1.3, front: 2.1,
  },
  phoenix: {
    name: 'Phoenix', type: 'Serbuan cepat', jurus: 'Cakar Surya', color: '#4672f5',
    stats: [5, 3, 4], mass: 1.1, speed: 7.35, steering: 2.76, acceleration: 7.45, boost: 5.65,
    halfWidth: 1.42, rear: 1.35, front: 2.39,
  },
  tyrex: {
    name: 'Tyrex', type: 'Penghancur baja', jurus: 'Rahang Baja', color: '#ff596b',
    stats: [3, 3, 5], mass: 1.34, speed: 6.52, steering: 2.74, acceleration: 6.35, boost: 5.96,
    halfWidth: 1.40, rear: 1.34, front: 1.97,
  },
  mantis: {
    name: 'Mantis', type: 'Pemotong lincah', jurus: 'Gergaji Kembar', color: '#4fe06b',
    stats: [4, 5, 3], mass: 1.12, speed: 7.15, steering: 3.2, acceleration: 7.3, boost: 5.5,
    halfWidth: 1.27, rear: 1.32, front: 2.17,
  },
  onyx: {
    name: 'Onyx', type: 'Pendobrak berat', jurus: 'Lubang Hitam', color: '#e8ad72',
    stats: [4, 2, 5], mass: 1.37, speed: 6.8, steering: 2.52, acceleration: 6.7, boost: 6,
    halfWidth: 1.14, rear: 1.35, front: 2.08,
  },
  whitetiger: {
    name: 'White Tiger', type: 'Bor kembar', jurus: 'Taring Kembar', color: '#c3ecff',
    stats: [4, 3, 5], mass: 1.28, speed: 6.92, steering: 2.75, acceleration: 7.05, boost: 5.92,
    halfWidth: 1.15, rear: 1.45, front: 2.40,
  },
  mammoth: {
    name: 'Mammoth', type: 'Penggempur gading', jurus: 'Gading Gempa', color: '#ff8a2a',
    stats: [3, 2, 5], mass: 1.42, speed: 6.45, steering: 2.55, acceleration: 6.55, boost: 5.95,
    halfWidth: 1.40, rear: 1.41, front: 2.35,
  },
  scorpion: {
    name: 'Scorpion', type: 'Penjepit berbisa', jurus: 'Sengat Racun', color: '#b8e62e',
    stats: [4, 3, 4], mass: 1.22, speed: 6.95, steering: 2.85, acceleration: 7, boost: 5.75,
    halfWidth: 1.42, rear: 1.51, front: 2.31,
  },
};

export const gearIds = Object.keys(gears);
export const reasonLabels = {
  ko: 'HP habis',
  hp: 'Unggul HP',
  ringout: 'Keluar arena',
  timeout: 'Waktu habis',
  simultaneous: 'Gugur bersamaan',
};
