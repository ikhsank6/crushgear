import { gears } from './config.js';

export const ARENA_SCALE = 1.6;
export const CRUISE_RATE = 2.68;
const width = 7.3 * ARENA_SCALE;
const depth = 4.25 * ARENA_SCALE;
const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
const turn = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const perpendicular = ({ x, z }) => ({ x: -z, z: x });
const reach = car => gears[car.id].front - 0.11;
const unit = (x, z) => {
  const length = Math.hypot(x, z) || 1;
  return { x: x / length, z: z / length };
};

// Kecepatan sudut mengikuti panjang lintasan, supaya gear tidak melambat di ujung oval.
export function orbitRate(angle, speed) {
  // Tambahan laju di kedua lintasan lurus, mengerem sebelum belokan.
  const throttle = 0.92 + 0.38 * Math.sin(angle) ** 4;
  return speed * throttle * CRUISE_RATE / Math.hypot(width * Math.sin(angle), depth * Math.cos(angle));
}

export function orbit(angle, index) {
  // Lawan mengambil sisi dalam tikungan pada waktu yang berbeda dari pemain.
  const phase = angle * 3 + index * 2.1;
  const lane = 0.72 * Math.sin(phase);
  const a = angle + index * Math.PI + 0.085 * Math.sin(phase);
  const sin = Math.sin(a);
  const cos = Math.cos(a);
  const dx = width + lane;
  const dz = depth + lane;
  const rate = 1 + 0.255 * Math.cos(phase);
  const shift = 2.16 * Math.cos(phase);
  const yaw = Math.atan2(shift * cos - dx * sin * rate, shift * sin + dz * cos * rate);
  return { x: dx * cos, z: dz * sin, yaw, heading: yaw, spinTrail: 0 };
}

// Titik temu mengikuti arah saat serangan dipilih. Penyerang tunggal masuk lebih dalam.
export function attackPath(player, rival, exchange) {
  const axis = unit(rival.x - player.x, rival.z - player.z);
  const side = perpendicular(axis);
  const bias = (Number(!!player.level) - Number(!!rival.level)) * 1.9;
  const drift = Math.sin(exchange * 2.4 + 0.75) * 1.65;
  const center = {
    x: (player.x + rival.x) / 2 + axis.x * bias + side.x * drift,
    z: (player.z + rival.z) / 2 + axis.z * bias + side.z * drift,
  };
  const normal = unit(axis.x + side.x * 0.44, axis.z + side.z * 0.44);
  const origins = [player, rival].map(({ x, z, yaw }) => ({ x, z, yaw }));
  return { center, normal, origins, contact: { ...center } };
}

export function approach(cars, path, t, duration, evaded) {
  const { center, normal, origins } = path;
  const lane = perpendicular(normal);
  const u = 1 - t;
  cars.forEach((car, i) => {
    const sign = i ? -1 : 1;
    const start = origins[i];
    const forward = reach(car);
    const offset = evaded ? 2.1 : 0;
    const endX = center.x - sign * (normal.x * forward + lane.x * offset);
    const endZ = center.z - sign * (normal.z * forward + lane.z * offset);
    // Kurva Bézier masuk searah laju terakhir, lalu luruskan hidung saat kontak.
    const run = gears[car.id].speed * CRUISE_RATE * duration / 3;
    const sweep = car.spinning ? 3.65 : 0.48;
    const back = Math.hypot(endX - start.x, endZ - start.z) * 0.45;
    const point = (from, to, velocity, n, l) =>
      mix(from, to, ease(t)) + 3 * t * u * (u * velocity * run - t * sign * (back * n + sweep * l));
    car.x = point(start.x, endX, Math.sin(start.yaw), normal.x, lane.x);
    car.z = point(start.z, endZ, Math.cos(start.yaw), normal.z, lane.z);
    car.heading = turn(start.yaw, Math.atan2(sign * normal.x, sign * normal.z), ease(t));
    const turns = car.level >= 3 ? 3 : 2;
    car.yaw = car.heading + (car.spinning ? sign * TAU * turns * t * t * (1.9 - 0.9 * t) : 0);
    car.spinTrail = car.spinning ? Math.min(1, t * 5) : 0;
    car.lift = Math.sin(Math.PI * t) * (car.spinning ? 0.23 : 0.06);
  });
}

export function grind(cars, path, t, dt, power = 0) {
  // Sumbu tekanan terpisah dari orientasi badan. Spin tidak memindahkan pusat gear.
  const { center, normal, contact } = path;
  // Tekanan mengikuti selisih ketukan tanpa meloncat saat tombol ditekan.
  const push = Math.tanh(power / 6) * 1.7 * Math.min(1, t * 6);
  path.push = mix(path.push ?? 0, push, 1 - Math.exp(-dt * 12));
  const sway = path.push + (Math.sin(t * 24) * 0.48 + Math.sin(t * 62) * 0.095) * Math.sin(t * Math.PI);
  const slip = Math.sin(t * Math.PI) * 0.8;
  contact.x = center.x + normal.x * sway - normal.z * slip;
  contact.z = center.z + normal.z * sway + normal.x * slip;
  cars.forEach((car, i) => {
    const sign = i ? -1 : 1;
    const radius = car.spinning ? mix(reach(car), 1.58, Math.min(1, t * 10)) : reach(car);
    car.x = contact.x - sign * normal.x * radius;
    car.z = contact.z - sign * normal.z * radius;
    if (car.spinning) car.yaw += sign * TAU * dt * (2.5 + car.level * 0.42);
  });
}

export function rebound(cars, origins, angle, t, evaded, victim, damage) {
  const u = Math.max(0, (t - 0.035) / 0.965);
  const next = angle + (evaded ? Math.PI : 0) + 0.71 * u * u;
  cars.forEach((car, i) => {
    const sign = i ? -1 : 1;
    const start = origins[i];
    const end = orbit(next, i);
    const hit = car === victim && damage > 0;
    const blend = evaded ? u : hit ? 1 - (1 - u) ** 2.2 : ease(u);
    const sweep = Math.sin(Math.PI * u) * (evaded ? 2.8 : hit ? -0.8 : 1.9);
    car.x = mix(start.x, end.x, blend) + Math.cos(start.heading) * sweep;
    car.z = mix(start.z, end.z, blend) - Math.sin(start.heading) * sweep;
    const air = hit ? 4 * u * (1 - u) * Math.min(1, damage / 21) : 0;
    car.lift = air * 2.04 + (car.hp === 0 ? ease(u) * 1.1 : 0);
    car.roll = car.hp === 0 ? Math.PI * ease(u) : air * 0.68;
    // Tentukan arah belok sekali terhadap titik mendarat. Saat sudut melewati ±π,
    // pertahankan arah yang sama agar bodi tidak berbalik seketika.
    const landing = orbit(angle + (evaded ? Math.PI : 0) + 0.71, i).yaw;
    const bend = turn(landing, end.yaw, 1) - landing;
    const align = yaw => turn(yaw, landing, ease(u)) + bend * ease(u);
    car.heading = align(start.heading);
    // Redam sisa putaran secara bertahap sampai roda kembali searah lintasan.
    const unwind = 1 - (1 - u) ** 3;
    const twist = start.spinTrail ? sign * TAU : hit && damage > 12 ? TAU : 0;
    car.yaw = align(start.yaw) + twist * unwind;
    car.spinTrail = start.spinTrail * Math.max(0, 1 - u * 2.1);
    car.spinning = car.spinTrail > 0 || air > 0.25;
    car.boostTime = 0;
  });
  return next;
}
