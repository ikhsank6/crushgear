import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import { attachLan } from './server/lan-server.js';
import { defineConfig } from 'vite';

// Buat versi otomatis dari isi folder public/audio supaya browser langsung mengambil audio terbaru.
function computeAudioVersion() {
  const dir = resolve('public/audio');
  if (!existsSync(dir)) return Date.now().toString(36);
  const hash = createHash('sha256');
  for (const name of readdirSync(dir).sort()) {
    hash.update(name);
    hash.update(readFileSync(resolve(dir, name)));
  }
  return hash.digest('hex').slice(0, 10);
}

export default defineConfig({
  plugins: [vue(), {
    name: 'gear-lan',
    configureServer({ httpServer }) { if (httpServer) attachLan(httpServer); },
    configurePreviewServer({ httpServer }) { attachLan(httpServer); },
  }],
  define: {
    __AUDIO_VERSION__: JSON.stringify(computeAudioVersion()),
  },
});
