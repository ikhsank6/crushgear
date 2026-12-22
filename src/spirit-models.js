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

// Roh berkas tersendiri (harimau, mammoth, kalajengking): geometrinya dipakai ulang antar pemanggilan.
export function shareGeometry(root) {
  root.traverse(node => {
    if (node.isMesh) node.geometry.userData.shared = true;
  });
  return root;
}

// Tiap pemanggilan punya pose dan transparansi sendiri, termasuk saat kedua pemain memakai gear sama.
export function cloneSpirit(template, colors, prefix) {
  const root = template.clone();
  const materials = new Map();
  root.traverse(node => {
    if (!node.isMesh) return;
    const source = node.material;
    if (!materials.has(source)) {
      const surface = source.clone();
      surface.transparent = true;
      surface.toneMapped = false;
      materials.set(source, surface);
      colors.skin[prefix + source.name] = surface;
    }
    node.material = materials.get(source);
  });
  return root;
}
