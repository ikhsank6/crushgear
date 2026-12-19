// Senjata digerakkan dari namanya di berkas model: thrust_ menusuk maju mundur,
// drill_ berputar di porosnya, snap_ membuka lalu menutup. Gerak ini hanya tampilan,
// collider tidak ikut berubah.
export const REACH = { thrust: 0.14, snap: 0.18 };

export function weaponNodes(model) {
  return model.children.flatMap(child => (/^(thrust|drill|snap)_/.test(child.name) ? [child] : weaponNodes(child)));
}

export function moveWeapons(nodes, stroke) {
  for (const node of nodes) {
    const rest = node.userData.restZ ??= node.position.z;
    const side = node.name.endsWith('left') ? -1 : 1;
    if (node.name.startsWith('thrust_')) node.position.z = rest + Math.sin(stroke * 0.6) * REACH.thrust;
    else if (node.name.startsWith('drill_')) node.rotation.z = stroke * 0.7 * side;
    else node.rotation.y = side * REACH.snap * (0.5 - 0.5 * Math.cos(stroke * 0.5));
  }
}
