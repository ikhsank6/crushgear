// Jurus memanggil roh penjaga gear. Duel berhenti selama roh muncul dan menyerang, lalu lawan
// terlontar sesuai jenis serangannya.
import { RING } from './config.js';

// Lama roh muncul, lama ia menyerang, laju lontaran, dan lama lawan melayang setelah terkena.
export const SUMMON = { rise: 1.3, strike: 0.9, speed: 14, window: 0.32 };
// Menekan Dorong saat serangan mendarat: energi terpakai, lontaran dan lama melayang berkurang.
export const GUARD = { cost: 38, scale: 0.55, window: 0.12 };

export const spirits = {
  lincah: { kind: 'sword', name: 'Ksatria Angin', element: 'Angin', effect: 'Menahan dengan perisai, lalu pedangnya menebas lawan ke samping.' },
  genta: { kind: 'dragon', name: 'Naga Bumi', element: 'Tanah', effect: 'Melilit naik, menerkam, lalu melontarkan lawan menjauh.' },
  nadi: { kind: 'thunder', name: 'Banteng Petir', element: 'Petir', effect: 'Menyeruduk di tengah badai petir dan melempar lawan ke arah dinding.' },
  phoenix: { kind: 'phoenix', name: 'Burung Phoenix', element: 'Api', effect: 'Menukik dan menyapu lawan serong ke arah dinding.' },
  mantis: { kind: 'mantis', name: 'Belalang Zamrud', element: 'Daun', effect: 'Melempar dua gergaji bersilang dan menyabet lawan ke ujung arena.' },
  tyrex: { kind: 'wolf', name: 'Serigala Badai', element: 'Petir dan Angin', effect: 'Menerkam lawan dan menghempasnya ke sisi arena.' },
};

function unit(x, z, fallbackX = 0, fallbackZ = 1) {
  const length = Math.hypot(x, z);
  return length < 0.001 ? [fallbackX, fallbackZ] : [x / length, z / length];
}

export function strikeVelocity(kind, caster, victim, guarded) {
  const [awayX, awayZ] = unit(victim.x - caster.x, victim.z - caster.z);
  // Arah keluar ring: menjauhi ruas tengah arena.
  const [wallX, wallZ] = unit(
    victim.x - Math.max(-RING.halfStraight, Math.min(RING.halfStraight, victim.x)),
    victim.z, 0, victim.z < 0 ? -1 : 1,
  );
  let [x, z] = [awayX, awayZ];
  if (kind === 'thunder') [x, z] = [wallX, wallZ];
  if (kind === 'mantis') {
    // Sabetan silang mendorong sepanjang lintasan, ke ujung arena yang lebih dekat.
    [x, z] = unit(Math.sign(victim.x || awayX) || 1, awayZ * 0.35);
  }
  if (kind === 'wolf') {
    // Arahkan ke salah satu sisi panjang ring sesuai posisi lawan.
    [x, z] = unit(awayX * 0.35, Math.sign(victim.z || awayZ) || 1);
  }
  if (kind === 'phoenix') {
    // Kombinasi arah terjangan dan arah dinding, dengan komponen maju lebih kuat.
    [x, z] = unit(awayX + 0.7 * wallX, awayZ + 0.7 * wallZ);
  }
  if (kind === 'sword') {
    // Menyamping dari garis serang, memilih sisi yang lebih dekat ke dinding.
    const turn = -awayZ * wallX + awayX * wallZ < 0 ? -1 : 1;
    [x, z] = unit(-awayZ * turn + wallX * 0.6, awayX * turn + wallZ * 0.6);
  }
  const speed = SUMMON.speed * (guarded ? GUARD.scale : 1);
  return { x: x * speed, z: z * speed };
}
