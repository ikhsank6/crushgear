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

export const gears = {
  lincah: {
    name: 'Lincah', type: 'Manuver cepat', jurus: 'Tebasan Angin Biru', color: '#58a8ff',
    stats: [5, 5, 2], mass: 1.05, speed: 7.4, steering: 3.4, acceleration: 7.6, boost: 5.2,
    halfWidth: 1.26, rear: 1.35, front: 2.3,
  },
  genta: {
    name: 'Genta', type: 'Benturan berat', jurus: 'Capit Gempa', color: '#c99bff',
    stats: [3, 2, 5], mass: 1.4, speed: 6.4, steering: 2.55, acceleration: 6.6, boost: 5.9,
    halfWidth: 1.46, rear: 1.3, front: 2.07,
  },
  nadi: {
    name: 'Nadi', type: 'Kendali seimbang', jurus: 'Sabit Halilintar', color: '#ffc93c',
    stats: [4, 4, 4], mass: 1.15, speed: 7, steering: 3, acceleration: 7.1, boost: 5.6,
    halfWidth: 1.31, rear: 1.3, front: 2.1,
  },
};

export const gearIds = Object.keys(gears);
export const reasonLabels = {
  ringout: 'Keluar arena',
  timeout: 'Waktu habis',
  simultaneous: 'Gugur bersamaan',
};
