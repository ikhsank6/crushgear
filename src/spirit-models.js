// Bentuk roh penjaga dibuat di Blender (blender/build_spirits.py). Tiap mesh bernama
// `<kelompok>__<peran>`: kelompok = satu poros gerak, peran = bahan yang dipakai.
import * as THREE from 'three';

const groups = new Map();

export function useSpiritModels(scene) {
  groups.clear();
  scene.traverse(child => {
    if (!child.isMesh) return;
    const [group, role] = child.name.split('__');
    child.geometry.userData.shared = true;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push({ role, geometry: child.geometry });
  });
}

export function modelGeometry(name) {
  const found = groups.get(name);
  if (!found) throw new Error('Model roh belum dimuat: ' + name);
  return found[0].geometry;
}

// Pasang satu kelompok mesh ke `parent`. `materials` memetakan peran ke bahan.
export function model(parent, name, materials) {
  const found = groups.get(name);
  if (!found) throw new Error('Model roh belum dimuat: ' + name);
  const holder = new THREE.Group();
  holder.name = name;
  for (const { role, geometry } of found) {
    const mesh = new THREE.Mesh(geometry, materials[role]);
    mesh.frustumCulled = false;
    holder.add(mesh);
  }
  parent.add(holder);
  return holder;
}
