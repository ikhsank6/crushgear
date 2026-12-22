import assert from 'node:assert/strict';
import test from 'node:test';
import { Graphics } from '../src/renderer.js';

// Intro bisa selesai (atau dilewati) sebelum load() rampung. Satu frame yang melempar galat
// menghentikan createLoop untuk seterusnya, jadi garasi harus bisa digambar lebih dulu.
test('the garage renders before the models and lamps have loaded', () => {
  let drawn = 0;
  const graphics = Object.assign(Object.create(Graphics.prototype), {
    mode: 'garage', reducedMotion: false, previewTime: null, previewDelay: 0,
    spinners: [], saws: [], weapons: [], stroke: 0,
    stageFx: { pose() {} }, showcase: { rotation: { y: 0 } }, garage: {}, garageCamera: {},
    renderer: { render() { drawn++; } },
  });
  graphics.render(1 / 60);
  assert.equal(drawn, 1);
});
