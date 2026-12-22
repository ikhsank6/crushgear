import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Box3, Group, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { gearIds, gears } from '../src/config.js';
import { sawNodes, spinNodes } from '../src/renderer.js';

const modelPath = id => new URL('../public/models/' + id + '.glb', import.meta.url);

// Nama node dan kotak batas dunia, dibaca langsung dari chunk JSON berkas GLB.
async function glbInfo(path) {
  const file = await readFile(path);
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
  const names = [];
  const box = new Box3();
  const pods = [];
  const rollers = [];
  const places = {};
  const walk = (index, parent, parentName) => {
    const node = json.nodes[index];
    names.push(node.name);
    const local = node.matrix
      ? new Matrix4().fromArray(node.matrix)
      : new Matrix4().compose(
        new Vector3(...node.translation ?? [0, 0, 0]),
        new Quaternion(...node.rotation ?? [0, 0, 0, 1]),
        new Vector3(...node.scale ?? [1, 1, 1]),
      );
    const world = parent.clone().multiply(local);
    places[node.name] = new Vector3().setFromMatrixPosition(world);
    const own = new Box3();
    for (const primitive of json.meshes[node.mesh]?.primitives ?? []) {
      const { min, max } = json.accessors[primitive.attributes.POSITION];
      own.union(new Box3(new Vector3(...min), new Vector3(...max)).applyMatrix4(world));
    }
    box.union(own);
    if (node.name.startsWith('spin_roller_')) {
      rollers.push({ name: node.name, parentName, size: own.getSize(new Vector3()) });
    } else if (node.name.startsWith('spin_')) {
      pods.push(own.getSize(new Vector3()));
    }
    for (const child of node.children ?? []) walk(child, world, node.name);
  };
  for (const index of json.scenes[json.scene ?? 0].nodes) walk(index, new Matrix4());
  return { names, pods, rollers, places, min: box.min, max: box.max };
}

for (const id of gearIds) {
  test(id + ' model matches its collider and has spinning pods', async () => {
    const { names, min, max } = await glbInfo(modelPath(id));
    const spec = gears[id];
    assert.ok(names.filter(name => name.startsWith('spin_')).length >= 4, 'pods: ' + names.join(', '));
    assert.ok(Math.abs(max.z - spec.front) <= 0.15, 'front ' + max.z);
    assert.ok(Math.abs(-min.z - spec.rear) <= 0.15, 'rear ' + -min.z);
    assert.ok(Math.abs(Math.max(max.x, -min.x) - spec.halfWidth) <= 0.15, 'half width ' + max.x);
  });

  test(id + ' side drums turn around the sideways axis', async () => {
    const { pods } = await glbInfo(modelPath(id));
    assert.ok(pods.length >= 4);
    for (const size of pods) {
      assert.ok(Math.abs(size.y - size.z) < 0.12, 'not round seen from the side: ' + size.y + ' x ' + size.z);
      assert.ok(size.y >= 0.45, 'drum too small: ' + size.y);
    }
  });
}

test('Onyx carries two smaller rotating rollers on its sliding ram', async () => {
  const { rollers, places } = await glbInfo(modelPath('onyx'));
  assert.deepEqual(rollers.map(roller => roller.name).sort(), ['spin_roller_left', 'spin_roller_right']);
  for (const { name, parentName, size } of rollers) {
    assert.equal(parentName, 'thrust_ram');
    assert.ok(Math.abs(size.y - size.z) < 0.03 && size.y > 0.3 && size.y < 0.45);
    assert.ok(places[name].z > 1.3 && places[name].z < gears.onyx.front);
  }
  assert.ok(places.spin_roller_left.x < -0.4 && places.spin_roller_right.x > 0.4);
});

test('the mantis carries two flat saws that turn around the upright axis', async () => {
  const { names } = await glbInfo(modelPath('mantis'));
  assert.deepEqual(names.filter(name => name.startsWith('saw_')).sort(), ['saw_left', 'saw_right']);
  const model = new Group();
  for (const name of ['spin_left', 'saw_left', 'Molded armor']) {
    const node = new Object3D();
    node.name = name;
    model.add(node);
  }
  assert.deepEqual(sawNodes(model).map(node => node.name), ['saw_left']);
});

const weapons = {
  lincah: ['thrust_sword'],
  'black-skyfang': ['thrust_sword'],
  genta: ['drill_left', 'drill_main', 'drill_right'],
  nadi: ['snap_left', 'snap_right', 'thrust_lance'],
  phoenix: ['snap_left', 'snap_right', 'thrust_lance'],
  tyrex: ['snap_left', 'snap_right'],
  mantis: ['snap_left', 'snap_right'],
  onyx: ['thrust_ram'],
  whitetiger: ['drill_left', 'drill_right'],
  mammoth: ['snap_left', 'snap_right'],
  scorpion: ['snap_left', 'snap_right'],
};

for (const id of gearIds) {
  test(id + ' model keeps its weapons as separate movable parts', async () => {
    const { names, places } = await glbInfo(modelPath(id));
    assert.deepEqual(names.filter(name => /^(thrust|drill|snap)_/.test(name)).sort(), weapons[id]);
    // Engsel capit dan sumbu bor harus berada di tempatnya, bukan di tengah badan gear.
    for (const name of weapons[id]) {
      if (name.startsWith('thrust_')) continue;
      const { x, z } = places[name];
      if (name.endsWith('left')) assert.ok(x < -0.15, name + ' x ' + x);
      else if (name.endsWith('right')) assert.ok(x > 0.15, name + ' x ' + x);
      else assert.ok(Math.abs(x) < 0.01, name + ' x ' + x);
      assert.ok(z > 0.7, name + ' pivot z ' + z);
    }
  });
}

test('the arena model is an oval that fits the simulated ring', async () => {
  const { min, max } = await glbInfo(modelPath('arena'));
  for (const x of [max.x, -min.x]) assert.ok(x >= 11.3 && x <= 12.5, 'half length ' + x);
  for (const z of [max.z, -min.z]) assert.ok(z >= 6.8 && z <= 8, 'half depth ' + z);
});

test('core models stay well under the download budget', async () => {
  const sizes = await Promise.all([...gearIds, 'arena'].map(async id => (await readFile(modelPath(id))).length));
  assert.ok(sizes.reduce((sum, size) => sum + size) < 8 * 1024 * 1024);
});

test('only pod nodes are picked up for spinning', () => {
  const model = new Group();
  for (const name of ['spin_left', 'Molded armor', 'spin_right']) {
    const node = new Object3D();
    node.name = name;
    model.add(node);
  }
  assert.deepEqual(spinNodes(model).map(node => node.name), ['spin_left', 'spin_right']);
});

test('the spirit meshes cover every moving part and stay within budget', async () => {
  const file = await readFile(modelPath('spirits'));
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
  const groups = new Set(json.nodes.map(node => node.name.split('__')[0]));
  for (const group of ['knight_body', 'knight_sword', 'knight_shield', 'dragon_head', 'dragon_segment',
    'bull_head', 'phoenix_wing_inner', 'wolf_jaw', 'mantis_saw', 'onyx_head', 'onyx_jaw', 'onyx_segment',
    'onyx_claw', 'onyx_tail', 'debris_rock']) assert.ok(groups.has(group), group);
  assert.ok(file.length < 3 * 1024 * 1024, 'spirits.glb ' + file.length);
});
