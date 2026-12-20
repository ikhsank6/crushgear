// Memuat model roh untuk tes, sama seperti yang dilakukan renderer.
import { readFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { useSpiritModels } from '../src/spirit-models.js';

const file = await readFile(new URL('../public/models/spirits.glb', import.meta.url));
const data = file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
useSpiritModels((await new GLTFLoader().parseAsync(data, '')).scene);
