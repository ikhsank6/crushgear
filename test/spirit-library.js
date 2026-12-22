// Memuat model roh untuk tes, sama seperti yang dilakukan renderer.
import { readFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { useSpiritModels } from '../src/spirit-models.js';
import { useTigerModel } from '../src/tiger.js';
import { useMammothModel } from '../src/mammoth.js';
import { useScorpionModel } from '../src/scorpion.js';

async function readModel(id) {
  const file = await readFile(new URL('../public/models/' + id + '.glb', import.meta.url));
  const data = file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
  return (await new GLTFLoader().parseAsync(data, '')).scene;
}

useSpiritModels(await readModel('spirits'));
useTigerModel(await readModel('tiger'));
useMammothModel(await readModel('mammoth-spirit'));
useScorpionModel(await readModel('scorpion-spirit'));
