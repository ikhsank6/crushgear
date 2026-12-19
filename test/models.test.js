import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Box3, Group, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { gears } from '../src/config.js';
import { spinNodes } from '../src/renderer.js';

const modelPath = id => new URL('../public/models/' + id + '.glb', import.meta.url);

// Nama node dan kotak batas dunia, dibaca langsung dari chunk JSON berkas GLB.
async function glbInfo(path) {
  const file = await readFile(path);
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
  const names = [];
  const box = new Box3();
  const pods = [];
  const walk = (index, parent) => {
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
    const own = new Box3();
    for (const primitive of json.meshes[node.mesh]?.primitives ?? []) {
      const { min, max } = json.accessors[primitive.attributes.POSITION];
      own.union(new Box3(new Vector3(...min), new Vector3(...max)).applyMatrix4(world));
    }
    box.union(own);
    if (node.name.startsWith('spin_')) pods.push(own.getSize(new Vector3()));
    for (const child of node.children ?? []) walk(child, world);
  };
  for (const index of json.scenes[json.scene ?? 0].nodes) walk(index, new Matrix4());
  return { names, pods, min: box.min, max: box.max };
}

for (const id of ['lincah', 'genta', 'nadi']) {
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

test('the arena model is an oval that fits the simulated ring', async () => {
  const { min, max } = await glbInfo(modelPath('arena'));
  for (const x of [max.x, -min.x]) assert.ok(x >= 11.3 && x <= 12.5, 'half length ' + x);
  for (const z of [max.z, -min.z]) assert.ok(z >= 6.8 && z <= 8, 'half depth ' + z);
});

test('core models stay well under the download budget', async () => {
  const sizes = await Promise.all(['lincah', 'genta', 'nadi', 'arena'].map(async id => (await readFile(modelPath(id))).length));
  assert.ok(sizes.reduce((sum, size) => sum + size) < 6 * 1024 * 1024);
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
