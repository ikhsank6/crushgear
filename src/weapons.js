import { AnimationMixer } from 'three';

// Senjata digerakkan dari namanya di berkas model: thrust_ menusuk maju mundur,
// drill_ berputar di porosnya, snap_ membuka lalu menutup. Gerak ini hanya tampilan,
// collider tidak ikut berubah.
export const REACH = { thrust: 0.14, snap: 0.18 };
export const GARAGE_SPIN_RATE = 8; // radian per detik, kecepatan asli klip Blender

export function weaponNodes(model) {
  const nodes = model.children.flatMap(child => (/^(thrust|drill|snap)_/.test(child.name) ? [child] : weaponNodes(child)));
  const chain = model.animations.find(clip => clip.name === 'chain_jaw');
  if (chain) {
    // Satu mixer per salinan Tyrex agar gerak rantai kedua pemain tetap terpisah.
    const mixer = new AnimationMixer(model);
    mixer.clipAction(chain).play();
    nodes.push(mixer);
  }
  return nodes;
}

export function moveWeapons(nodes, stroke) {
  for (const node of nodes) {
    if (node instanceof AnimationMixer) {
      node.setTime(stroke / GARAGE_SPIN_RATE);
      continue;
    }
    const rest = node.userData.restZ ??= node.position.z;
    const side = node.name.endsWith('left') ? -1 : 1;
    if (node.name.startsWith('thrust_')) node.position.z = rest + Math.sin(stroke * 0.6) * REACH.thrust;
    else if (node.name.startsWith('drill_')) node.rotation.z = stroke * 0.7 * side;
    else node.rotation.y = side * REACH.snap * (0.5 - 0.5 * Math.cos(stroke * 0.5));
  }
}
