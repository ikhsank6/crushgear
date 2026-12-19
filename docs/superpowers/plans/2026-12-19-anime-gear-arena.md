# Gear Bentur Bergaya Anime Gear: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengubah Gear Bentur menjadi duel gear bergaya anime: antarmuka Vue 3, tiga gear berbilah, ring lonjong berdinding, gear melaju sendiri, jurus, dan terpental.

**Architecture:** Vue 3 hanya memegang antarmuka. Simulasi (Rapier), render (Three.js), penyimpanan, dan offline tetap modul JS biasa. Logika yang bisa diuji dipisah ke modul murni. Aset dibuat oleh `blender/build_assets.py`.

**Tech Stack:** Vue 3.5.48, @vitejs/plugin-vue 6.1.2, Vite 8.4.4, Three.js 0.187.0, Rapier 0.21.0, Blender 5.3.1, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-19-gear-arena-remake-design.md`

## Global Constraints

- Node.js 22.12 atau lebih baru. Versi dependensi ditulis persis, tanpa `^`.
- JavaScript biasa. Tanpa TypeScript, router, Pinia, atau TresJS.
- `game.js`, `rules.js`, `renderer.js`, `storage.js`, `audio.js`, `offline.js` tidak mengimpor Vue.
- ID gear tetap `lincah`, `genta`, `nadi`. Skema IndexedDB `gear-bentur` versi 1 tidak berubah.
- Aset inti maksimal 10 MB. Mode offline tetap berfungsi.
- Teks antarmuka berbahasa Indonesia. Nama, gear, corak, dan ring orisinal.
- ID dan class HTML yang ada dipertahankan supaya `style.css` tetap berlaku.
- Commit: Conventional Commits berbahasa Inggris, tanpa atribusi AI.
- Angka fisika di rencana ini adalah nilai awal. Boleh disetel saat dicoba di browser, lalu tes ikut diperbarui.

## Review Focus

- Tanpa input, gear berputar-putar atau menempel di dinding dan tidak pernah bertemu: semua pasangan gear harus berbenturan dalam 8 detik (Task 6).
- Tombol jurus ditahan melewati jeda atau ronde: satu tekanan hanya memicu satu kali (Task 7).
- Gear cepat menembus dinding atau posisinya menjadi tidak valid: gear yang belum terpental selalu di dalam ring (Task 6).
- Penyimpanan hasil gagal setelah pindah ke Vue: hasil tetap tertunda dan bisa dicoba lagi (Task 1).
- Klik ganda "Main lagi" atau pindah layar cepat: hanya ada satu loop animasi (Task 1).

---

### Task 0: Baseline

- [ ] **Step 1:** Jalankan `npm ci && npm test && npm run build`. Expected: semua lolos.
- [ ] **Step 2:** Commit kondisi awal (repo belum punya commit), lalu buat branch kerja.

```bash
git add -A
git commit -m "chore: add initial gear bentur game"
git switch -c feat/anime-gear-arena
```

### Task 1: Logika antarmuka sebagai modul murni

**Files:** Create `src/input.js`, `src/hud.js`, `src/results.js`, `src/loop.js`, `test/ui-logic.test.js`

**Interfaces (Produces):**
- `readInput(keys: Set<string>, touch: {pointer, boostPointer, x, y}) -> {steer, drive, boost}`: perilaku sama dengan `input()` di `main.js`.
- `hudSnapshot(view) -> {playerHp, rivalHp, energy, seconds, round, playerScore, rivalScore, phase, countdown, lastWinner, lastReason}` (HP, energi, detik dibulatkan ke atas).
- `sameSnapshot(a, b) -> boolean`
- `createResultSaver(save) -> {persist(record): Promise<boolean>, retryAll(): Promise<void>, enqueue(action): Promise, clear(): void, pending: Map}`: antrean berurutan, seperti `enqueueWrite` dan `pendingMatches` sekarang.
- `createLoop(callback(seconds), raf = requestAnimationFrame) -> {start(), reset()}`: `seconds` maksimal 0.1.

- [ ] **Step 1: Tulis tes**

```js
test('keyboard and touch map to the same input shape', () => {
  assert.deepEqual(readInput(new Set(['KeyW', 'KeyA']), { pointer: null, boostPointer: null, x: 0, y: 0 }),
    { drive: 1, steer: 1, boost: false });
  assert.deepEqual(readInput(new Set(), { pointer: 1, boostPointer: 2, x: 0.5, y: -1 }),
    { drive: 1, steer: -0.5, boost: true });
});

test('a failed save stays pending and succeeds on retry', async () => {
  let fail = true;
  const saver = createResultSaver(async () => { if (fail) throw new Error('blocked'); });
  assert.equal(await saver.persist({ matchId: 'a' }), false);
  assert.equal(saver.pending.size, 1);
  fail = false;
  await saver.retryAll();
  assert.equal(saver.pending.size, 0);
});

test('starting the loop twice schedules one frame chain', () => {
  const queued = [];
  const loop = createLoop(() => {}, next => queued.push(next));
  loop.start();
  loop.start();
  assert.equal(queued.length, 1);
});
```

- [ ] **Step 2:** `npm test`. Expected: FAIL, modul belum ada.
- [ ] **Step 3:** Implementasikan keempat modul.
- [ ] **Step 4:** `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `refactor(ui): extract input, hud, result and loop logic`.

### Task 2: Pindah antarmuka ke Vue 3

**Files:** Create `vite.config.js`, `src/App.vue`, `src/components/{GarageView,BattleView,MenuDialog}.vue`, `src/composables/useGame.js`. Modify `package.json`, `index.html`, `src/main.js`.

**Interfaces:**
- Consumes: Task 1.
- Produces: `useGame() -> {state, select(id), startMatch(repeat), setPause(value), goGarage(focusGear), attachCanvas(slotElement), input: {keys, touch}}`. `state` berisi `screen: 'garage'|'duel'`, `selected`, `ready`, `paused`, `hud` (`shallowRef`), `result`, `saveStatus`, `offline`.

- [ ] **Step 1:** `npm install --save-exact vue@3.5.48 && npm install --save-exact -D @vitejs/plugin-vue@6.1.2`. Buat `vite.config.js` dengan `plugins: [vue()]`.
- [ ] **Step 2:** Pindahkan isi `<div id="app">` ke komponen dengan markup, ID, dan teks yang sama. `index.html` tinggal `#app`, `<noscript>`, dan skrip.
- [ ] **Step 3:** Pindahkan logika `main.js` ke `useGame` dan komponen. `main.js` hanya `createApp(App).mount('#app')` plus impor font dan CSS. Satu canvas dipindah antarslot. `Graphics` dan `Duel` disimpan di variabel biasa, bukan `ref`.
- [ ] **Step 4:** `npm test && npm run build`. Expected: lolos.
- [ ] **Step 5:** `npm run preview -- --host 127.0.0.1`, periksa di browser: pilih gear, duel sampai selesai, jeda (Esc dan pindah tab), main lagi (klik ganda), ganti kendaraan, riwayat, simpan dan hapus data, orientasi potret ponsel, indikator offline. Expected: sama seperti sebelumnya, tanpa error di console.
- [ ] **Step 6:** Commit `refactor(ui): move interface to vue 3`.

### Task 3: Jalur model baru dan gear Lincah

**Files:** Modify `blender/build_assets.py`, `src/config.js`, `src/renderer.js`, `src/game.js`, `test/duel.test.js`. Create `test/models.test.js`. Regenerate `blender/lincah.blend`, `public/models/lincah.glb`.

**Interfaces (Produces):**
- Python: `spin_pod(name, position, radius, length, surfaces)`: menggabungkan bagian satu pod menjadi satu objek `spin_<name>` dengan origin di sumbu pod (sumbu Y Blender). `export()` tidak menggabungkan objek berawalan `spin_` dengan yang lain.
- JS: `spinNodes(model) -> Object3D[]`; di `render`, `node.rotation.z += dt * 18` saat duel, `dt * 4` di garasi, diam saat jeda atau pengurangan gerak.
- `config.js` lincah: `halfWidth: 1.05, rear: 1.35, front: 2.25`.

- [ ] **Step 1: Tulis tes.** `glbInfo(path) -> {names, min, max}` di dalam tes: baca chunk JSON GLB, terapkan transform node pada `min/max` accessor `POSITION` (pakai `Matrix4` dari `three`).

```js
for (const id of ['lincah']) {
  test(id + ' model matches its collider and has spinning pods', async () => {
    const { names, min, max } = await glbInfo('public/models/' + id + '.glb');
    const spec = gears[id];
    assert.ok(names.filter(name => name.startsWith('spin_')).length >= 4);
    assert.ok(Math.abs(max.z - spec.front) <= 0.15);
    assert.ok(Math.abs(-min.z - spec.rear) <= 0.15);
    assert.ok(Math.abs(Math.max(max.x, -min.x) - spec.halfWidth) <= 0.15);
  });
}
```

Di `duel.test.js`, tes ring-out memakai spec literal `{ halfWidth: 0.98, rear: 1.24, front: 1.72 }` supaya tidak bergantung pada ukuran gear.

- [ ] **Step 2:** `npm test`. Expected: FAIL pada tes model.
- [ ] **Step 3:** Tulis ulang geometri `lincah`: bilah pedang depan, pelat pipi perisai, inti kuning, rangka terbuka, dua sayap biru menyapu ke atas dengan bidang kuning, dua pod runcing per sisi, roda kecil tersembunyi. Depan model menghadap `-Y` Blender.
- [ ] **Step 4:** Di `game.js`, ganti ambang jarak `3.9` dengan `this.player.spec.front + this.rival.spec.front + 0.4`. Tambahkan putaran pod di `renderer.js`.
- [ ] **Step 5:** `blender -b --python-exit-code 1 --python blender/build_assets.py && npm test`. Expected: PASS.
- [ ] **Step 6:** Periksa di garasi: bentuk terbaca sebagai gear petarung, pod berputar. Sesuaikan thumbnail bila terpotong.
- [ ] **Step 7:** Commit `feat(assets): add blade-style lincah gear`.

### Task 4: Gear Genta dan Nadi

**Files:** Modify `blender/build_assets.py`, `src/config.js`, `test/models.test.js`. Regenerate `.blend` dan `.glb` keduanya.

**Interfaces:** Consumes `spin_pod`. `config.js`: genta `halfWidth: 1.3, rear: 1.3, front: 1.95`; nadi `halfWidth: 1.15, rear: 1.3, front: 2.05`.

- [ ] **Step 1:** Ubah daftar tes model menjadi `['lincah', 'genta', 'nadi']`. `npm test`. Expected: FAIL pada genta dan nadi.
- [ ] **Step 2:** Genta: jingga, tanduk ganda tebal, pod besar, lebar. Nadi: hijau, tombak bercabang U, sayap sedang.
- [ ] **Step 3:** Ekspor ulang, `npm test`. Expected: PASS. Periksa ketiganya di garasi dan duel.
- [ ] **Step 4:** Commit `feat(assets): add blade-style genta and nadi gears`.

### Task 5: Ring lonjong berdinding

**Files:** Modify `src/config.js`, `src/rules.js`, `src/game.js`, `src/renderer.js`, `blender/build_assets.py`, `test/duel.test.js`, `test/models.test.js`.

**Interfaces (Produces):**
- `RING = { halfStraight: 4.5, radius: 6.8 }` menggantikan `ARENA_RADIUS`. Ring adalah semua titik berjarak `radius` dari ruas `(-4.5,0)`–`(4.5,0)`.
- `ringWall({x, z}, yaw, {halfWidth, rear, front}) -> null | {depth, nx, nz}`: titik terdalam dari empat sudut dan moncong; `(nx, nz)` normal ke luar. Menggantikan `outsideArena`.
- `bounceOffWall({x, z}, {nx, nz}, restitution = 0.55) -> {x, z}`
- Event `'wall'` dengan `{x, z, strength}`.

- [ ] **Step 1: Ganti tes ring-out**

```js
const spec = { halfWidth: 1, rear: 1, front: 2 };

test('the oval wall reports how deep a gear pushes into it', () => {
  assert.equal(ringWall({ x: 0, z: 0 }, 0, spec), null);
  const side = ringWall({ x: 0, z: 6 }, 0, spec);
  assert.ok(Math.abs(side.depth - 1.2) < 0.001);
  assert.ok(Math.abs(side.nz - 1) < 0.001);
  const end = ringWall({ x: 10, z: 0 }, Math.PI / 2, spec);
  assert.ok(Math.abs(end.depth - 0.766) < 0.01);
  assert.ok(end.nx > 0.98);
});

test('walls reflect outward velocity only', () => {
  assert.deepEqual(bounceOffWall({ x: 0, z: 10 }, { nx: 0, nz: 1 }), { x: 0, z: -5.5 });
  assert.deepEqual(bounceOffWall({ x: 0, z: -3 }, { nx: 0, nz: 1 }), { x: 0, z: -3 });
});
```

Tambahkan di `models.test.js`: `arena.glb` punya `max.x` antara 11.3 dan 12.5, `max.z` antara 6.8 dan 8.

- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implementasikan. Setelah `world.step()`, gear yang menembus digeser masuk sejauh `depth`, kecepatannya dipantulkan, dan `yaw` mengikuti arah pantulan. Hapus logika "kembali ke tengah" pada AI.
- [ ] **Step 4:** Tulis ulang `arena()`: lantai lonjong, dinding setinggi 0.45, garis lintasan kuning, lambang tengah orisinal, dua palang tinggi (hiasan). Kamera duel: `viewHeight = Math.max(17, 25.5 / aspect)`.
- [ ] **Step 5:** Ekspor, `npm test && npm run build`. Expected: PASS. Periksa dinding dan kamera di desktop dan lanskap ponsel.
- [ ] **Step 6:** Commit `feat(arena): add walled oval ring`.

Catatan: sampai Task 7, ronde hanya berakhir karena KO atau waktu habis.

### Task 6: Gear melaju sendiri dan sudut luncur

**Files:** Modify `src/config.js`, `src/game.js`, `src/input.js`, `src/composables/useGame.js`, `test/duel.test.js`, `test/ui-logic.test.js`.

**Interfaces (Produces):**
- `AUTO = { homing: 0.9, nudge: 0.45, launchArc: 0.61, launchRate: 1 }`
- `readInput(...) -> {steer, boost}` (tanpa `drive`; joystick hanya sumbu x).
- Gear punya `baseYaw`. Saat hitung mundur, `steer` memutar `yaw` di dalam `baseYaw ± launchArc`. Sudut luncur AI per ronde: `[0.25, -0.3, 0.12]`.
- Saat duel: gas selalu penuh; `yaw` = senggolan pemain (`steer * spec.steering * nudge`) + tarikan ke lawan (maksimal `homing` rad/s). Saat `go`, laju awal `spec.speed * 0.8`.

- [ ] **Step 1: Tulis tes.** `run(duel, frames, input)` adalah helper tes yang memanggil `tick(STEP, input)`.

```js
test('the launch angle stays inside the arc', t => {
  const duel = new Duel('lincah', 'genta', () => {});
  t.after(() => duel.free());
  run(duel, 170, { steer: 1, boost: false });
  assert.ok(Math.abs(duel.player.yaw - duel.player.baseYaw - 0.61) < 0.001);
});

test('a nudge changes where the gear goes', t => {
  const straight = new Duel('lincah', 'genta', () => {});
  const nudged = new Duel('lincah', 'genta', () => {});
  t.after(() => { straight.free(); nudged.free(); });
  run(straight, 180); run(nudged, 180);
  run(straight, 40, { steer: 0, boost: false });
  run(nudged, 40, { steer: 1, boost: false });
  const a = straight.view.player, b = nudged.view.player;
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.3);
});

for (const player of gearIds) for (const rival of gearIds.filter(id => id !== player)) {
  test(player + ' and ' + rival + ' clash without any input', t => {
    const events = [];
    const duel = new Duel(player, rival, kind => events.push(kind));
    t.after(() => duel.free());
    run(duel, 660);
    assert.ok(events.includes('impact'));
  });
}

test('gears stay inside the ring for a whole match', t => {
  const duel = new Duel('genta', 'lincah', () => {});
  t.after(() => duel.free());
  for (let frame = 0; frame < 9250; frame++) {
    duel.tick(STEP, { steer: 1, boost: frame % 120 === 0 });
    if (duel.view.phase !== 'live') continue;
    for (const car of [duel.player, duel.rival]) {
      if (car.out) continue;
      const position = car.body.translation();
      assert.ok(Number.isFinite(position.x) && Number.isFinite(position.z));
      assert.ok((ringWall(position, car.yaw, car.spec)?.depth ?? 0) < 0.5);
    }
  }
});
```

Sesuaikan tes dorongan lama ke bentuk input baru, dan hapus `drive` dari tes `readInput`.

- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implementasikan.
- [ ] **Step 4:** `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(duel): make gears self-driving with launch angle`.

### Task 7: Jurus dan terpental

**Files:** Modify `src/config.js`, `src/rules.js`, `src/game.js`, `src/input.js`, `src/composables/useGame.js`, tes.

**Interfaces (Produces):**
- `JURUS = { seconds: 1.5, damage: 1.8, knock: 1.6 }`, `EJECT = { speed: 8, window: 0.35 }`
- `meterGain(impact) = min(40, 14 + impact)`
- `knockbackSpeed(approach, massRatio, jurus) = clamp((approach - 2.6) * 1.1 * massRatio * (jurus ? 1.6 : 1), 0, 16)`
- `isEjected(outwardSpeed, launched) = launched > 0 && outwardSpeed >= 8`
- `readInput(...) -> {steer, boost, special}` (`KeyE` atau `touch.specialPointer`).
- Gear: `meter` (0..100), `jurusTime`, `launched`, `flingX`, `flingZ`; `view` memuat `meter`, `jurusTime`, `flingX`, `flingZ`. Event `'jurus'`.

- [ ] **Step 1: Tulis tes**

```js
test('knockback and ejection thresholds', () => {
  assert.ok(Math.abs(knockbackSpeed(14, 1, false) - 12.54) < 0.001);
  assert.equal(knockbackSpeed(2.6, 1, false), 0);
  assert.equal(knockbackSpeed(30, 1, true), 16);
  assert.equal(isEjected(8, 0.1), true);
  assert.equal(isEjected(7.9, 0.1), false);
  assert.equal(isEjected(12, 0), false);
});

test('holding the jurus button fires it once', t => {
  const events = [];
  const duel = new Duel('lincah', 'genta', kind => events.push(kind));
  t.after(() => duel.free());
  run(duel, 180);
  duel.player.meter = 100;
  run(duel, 3, { steer: 0, boost: false, special: true });
  assert.equal(events.filter(kind => kind === 'jurus').length, 1);
  assert.equal(duel.player.meter, 0);
});

test('a hard hit into the wall throws the gear out of the ring', t => {
  const duel = new Duel('lincah', 'genta', () => {});
  t.after(() => duel.free());
  run(duel, 180);
  duel.player.body.setTranslation({ x: -8, y: 0.35, z: 0 }, true);
  duel.rival.body.setTranslation({ x: 0, y: 0.35, z: 4.8 }, true);
  duel.rival.yaw = 0;
  duel.rival.body.setLinvel({ x: 0, y: 0, z: 12 }, true);
  duel.rival.launched = 0.35;
  run(duel, 1);
  assert.deepEqual(duel.rounds[0], { winner: 'player', reason: 'ringout' });
});
```

- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implementasikan. Jurus aktif saat tekanan baru dan meter penuh. Kerusakan dan pentalan dari gear berjurus dikalikan, lalu jurus habis. Selama `launched > 0`, kemudi otomatis dan redaman samping tidak berlaku. AI memicu jurus saat meter penuh dan jarak < 5.
- [ ] **Step 4:** `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(duel): add special move and ring ejection`.

### Task 8: Kontrol, efek, teks, dan dokumen

**Files:** Modify `src/hud.js`, `src/components/*.vue`, `src/composables/useGame.js`, `src/renderer.js`, `src/audio.js`, `src/style.css`, `README.md`, `PRD.md`, `test/ui-logic.test.js`.

**Interfaces:** `hudSnapshot` menambah `meter` dan `jurusReady`. HUD: `#jurus-bar`. Sentuh: `#touch-jurus` (`aria-disabled` saat belum penuh).

- [ ] **Step 1: Tulis tes**

```js
test('the hud says when the jurus is ready', () => {
  const car = meter => ({ hp: 100, energy: 100, meter });
  const view = meter => ({ player: car(meter), rival: car(0), remaining: 45, round: 1,
    score: { player: 0, rival: 0 }, rounds: [], phase: 'live', countdown: 1 });
  assert.equal(hudSnapshot(view(99.2)).jurusReady, false);
  assert.equal(hudSnapshot(view(100)).jurusReady, true);
});
```

- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Tambahkan meter dan tombol jurus. Ganti teks petunjuk (A/D atur sudut dan senggol, Spasi dorong, E jurus). Teks pembuka: "Atur sudut luncur, bantu gearmu, dan lempar lawan keluar ring."
- [ ] **Step 4:** Efek: percikan pada event `'wall'`, kilau dan suara saat `'jurus'`, gear terpental terbang melengkung ke arah `(flingX, flingZ)` sambil berputar. Hormati pengaturan kurangi gerak.
- [ ] **Step 5:** Perbarui `PRD.md` (ringkasan, ruang lingkup, aturan duel, kendali) dan `README.md`.
- [ ] **Step 6:** `npm test && npm run build && du -sk dist`. Expected: lolos, total di bawah 10240 KB.
- [ ] **Step 7:** Di browser: satu pertandingan penuh dengan keyboard, satu dengan emulasi sentuh, lalu muat ulang dalam keadaan offline. Cek FPS (target 60 di laptop, 30 di ponsel). Setel angka fisika bila terpental terlalu sering atau tidak pernah terjadi.
- [ ] **Step 8:** Commit `feat(ui): add jurus controls, effects and updated docs`.

---

### Task 10: Tanpa HP, hanya terlempar keluar ring

**Files:** Modify `src/config.js`, `src/rules.js`, `src/game.js`, `src/hud.js`, `src/components/*.vue`, `test/duel.test.js`, `test/ui-logic.test.js`, `README.md`, `PRD.md`.

**Interfaces:** `roundResult(player, rival, remaining)` hanya memakai `out`. `ringPressure(seconds)` mengembalikan 0..1. `isEjected(outward, launched, pressure)`. Mobil tidak lagi punya `hp`; HUD tidak lagi punya `playerHp` dan `rivalHp`.

- [ ] Tes dulu: hasil ronde tanpa HP, tekanan ring, ambang keluar yang turun, duel tanpa input selalu berakhir.
- [ ] Implementasi, lalu setel angka lewat simulasi: median ronde 12 sampai 25 detik, seri karena waktu di bawah 5%.
- [ ] Commit `feat(duel)!: decide rounds by ring-out only`.

### Task 11: Jurus ala video acuan

**Files:** Create `src/effects.js`, `src/components/JurusCutin.vue`. Modify `src/config.js`, `src/game.js`, `src/renderer.js`, `src/composables/useGame.js`, `src/components/BattleView.vue`, `src/style.css`, `test/duel.test.js`, `test/ui-logic.test.js`.

**Interfaces:** jurus membekukan simulasi selama `JURUS.cutin` detik lalu menerjang ke arah lawan. `view.cutin` berisi `{ side, id }` atau `null`. Event `jurus` membawa `{ side, id }`, event `impact` membawa `jurus`.

- [ ] Tes dulu: simulasi diam selama cut-in, lalu penyerang melaju ke lawan.
- [ ] Efek 3D dan overlay, hormati kurangi gerak.
- [ ] Commit `feat(duel): add anime style special move effects`.
