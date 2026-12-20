// Serangan pembuka jurus: gear mundur mengambil ancang-ancang, menerjang lawan, lalu memantul
// kembali ke tempatnya. Hanya tampilan; posisi fisika tidak berubah.
// Semua titik waktu adalah bagian dari lamanya serangan (0 sampai 1).
export const RUSH = { windup: 0.36, contact: 0.6, back: 0.9 };

const clamp = value => Math.min(1, Math.max(0, value));
const smooth = value => value * value * (3 - 2 * value);

// `along` jarak maju ke arah lawan, `lift` tinggi loncatan, `pitch` anggukan moncong,
// `aim` seberapa jauh gear sudah berpaling menghadap lawan.
export function rushPose(progress, reach) {
  const p = clamp(progress);
  if (p < RUSH.windup) {
    const k = p / RUSH.windup;
    return { along: -RUSH.back * (1 - (1 - k) ** 3), lift: 0, pitch: -0.12 * k, aim: clamp(k * 2) };
  }
  if (p < RUSH.contact) {
    const k = (p - RUSH.windup) / (RUSH.contact - RUSH.windup);
    return { along: -RUSH.back + (reach + RUSH.back) * k * k, lift: 0, pitch: -0.12 + 0.2 * k, aim: 1 };
  }
  const k = (p - RUSH.contact) / (1 - RUSH.contact);
  return {
    along: reach * (1 - smooth(k)),
    lift: Math.sin(Math.PI * k) * 0.8,
    pitch: 0.08 * (1 - k),
    aim: 1 - smooth(clamp((k - 0.6) / 0.4)),
  };
}

// Lawan hanya tersentak setelah hantaman mendarat. `along` menjauhi penyerang.
export function joltPose(progress) {
  const k = clamp((progress - RUSH.contact) / (1 - RUSH.contact));
  return { along: Math.sin(Math.PI * k) * 0.9, lift: Math.sin(Math.PI * clamp(k * 2)) * 0.35 };
}

// Lebar kolom pemilik gear di layar lebar. Kamera menggeser aksi sejauh setengahnya, jadi
// keduanya tidak pernah bertumpuk. Harus sama dengan --cast di JurusCutin.vue.
export const castWidth = (width, height) => (width > height ? Math.min(380, Math.max(170, width * 0.28)) : 0);
