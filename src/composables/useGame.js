import { nextTick, reactive, shallowRef } from 'vue';
import { Sound } from '../audio.js';
import { gears, gearIds, reasonLabels } from '../config.js';
import { enterLandscape } from '../fullscreen.js';
import { Duel, initPhysics } from '../game.js';
import { hudSnapshot, sameSnapshot, stepGear } from '../hud.js';
import { readInput } from '../input.js';
import { createLoop } from '../loop.js';
import { prepareOffline } from '../offline.js';
import { Graphics } from '../renderer.js';
import { createResultSaver } from '../results.js';
import { clearData, defaults, listMatches, readSettings, saveMatch, saveSettings } from '../storage.js';

export const outcomes = { win: 'Menang', loss: 'Kalah', draw: 'Seri' };
const heldCodes = new Set(['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE']);

export function useGame(showOpening = false) {
  const requestedGear = new URLSearchParams(location.search).get('gear');
  const state = reactive({
    screen: 'garage',
    opening: showOpening,
    openingPass: 0,
    selected: gearIds.includes(requestedGear) ? requestedGear : gearIds[0],
    ready: false,
    paused: false,
    portrait: false,
    // Naik setiap duel baru dan setiap kembali ke garasi, dipakai tampilan untuk memindah fokus.
    matchSerial: 0,
    garageSerial: 0,
    focusGear: false,
    loadStatus: { message: 'Menyiapkan arena…', error: false },
    offline: { message: 'Menyiapkan mode offline', ready: false },
    thumbnails: {},
    pair: null,
    hud: shallowRef(null),
    result: null,
    // Layar VS sebelum hitung mundur.
    intro: false,
    // Naik setiap hantaman jurus, dipakai tampilan untuk memutar kilatan.
    flash: 0,
    save: { message: '', error: false, retry: false },
    settings: { ...defaults },
    settingsStatus: { message: '', error: false },
  });

  const sound = new Sound();
  const keys = new Set();
  const touch = { pointer: null, boostPointer: null, specialPointer: null, x: 0 };
  const saver = createResultSaver(saveMatch, error => console.warn('Penyimpanan hasil belum berhasil.', error));
  const slots = {};
  const controls = {};
  const canvas = document.createElement('canvas');
  canvas.id = 'scene';
  const loop = createLoop(frame);

  let graphics;
  let duel;
  let currentRecord;
  let portraitTouch;
  // Sisa waktu gerak lambat setelah hantaman jurus.
  let slow = 0;
  let introLeft = 0;
  let updateReady = false;
  let modelsLoaded = false;
  let thumbsBuilt = false;

  function buildThumbnails() {
    if (!modelsLoaded || thumbsBuilt || !graphics) return;
    thumbsBuilt = true;
    for (const id of gearIds) state.thumbnails[id] = graphics.thumbnail(id);
    graphics.select(state.selected);
  }

  async function refreshGarage() {
    if (!updateReady || state.opening || state.screen !== 'garage') return;
    await saver.settled();
    if (!updateReady || state.opening || state.screen !== 'garage' || saver.pending.size || document.querySelector('dialog[open]')) return;
    updateReady = false;
    location.reload();
  }

  function finishOpening() {
    if (!state.opening) return;
    state.opening = false;
    if (slots[state.screen]) slots[state.screen].append(canvas);
    graphics?.garageMode();
    buildThumbnails();
    refreshGarage();
  }

  function attachSlot(name, element) {
    slots[name] = element;
    if (state.opening) {
      if (name === 'opening') element.append(canvas);
      return;
    }
    if (name === state.screen) element.append(canvas);
  }

  function attachControls(elements) {
    Object.assign(controls, elements);
  }

  function previewJurus() {
    if (!state.ready) return;
    sound.unlock();
    sound.play('jurus');
    graphics.previewJurus(gears[state.selected].color);
  }

  function select(id) {
    if (state.selected !== id && state.ready) graphics.select(id);
    state.selected = id;
  }

  function skipIntro() {
    introLeft = 0;
    state.intro = false;
  }

  function applySettings() {
    sound.volume = state.settings.volume;
    document.documentElement.classList.toggle('calm', state.settings.reducedMotion);
    graphics?.settings(state.settings);
    if (state.opening && state.settings.reducedMotion && graphics?.mode === 'opening') graphics.garageMode();
  }

  function resetInput() {
    keys.clear();
    const { joystick, boost, jurus } = controls;
    if (touch.pointer !== null && joystick.hasPointerCapture(touch.pointer)) joystick.releasePointerCapture(touch.pointer);
    if (touch.boostPointer !== null && boost.hasPointerCapture(touch.boostPointer)) boost.releasePointerCapture(touch.boostPointer);
    if (touch.specialPointer !== null && jurus.hasPointerCapture(touch.specialPointer)) jurus.releasePointerCapture(touch.specialPointer);
    Object.assign(touch, { pointer: null, boostPointer: null, specialPointer: null, x: 0 });
    if (controls.stick) controls.stick.style.transform = '';
  }

  function activeGame() {
    return duel && !state.paused && duel.phase !== 'finished' && state.screen === 'duel';
  }

  function setPause(value) {
    if (!duel || duel.phase === 'finished' || (!value && portraitTouch.matches)) return;
    state.paused = value;
    resetInput();
  }

  function orientation() {
    state.portrait = portraitTouch.matches;
    if (state.portrait && activeGame()) setPause(true);
  }

  async function persistResult(record) {
    if (record === currentRecord) state.save = { message: 'Menyimpan hasil…', error: false, retry: false };
    const saved = await saver.persist(record);
    if (record !== currentRecord) return;
    state.save = saved
      ? { message: 'Hasil tersimpan di browser.', error: false, retry: false }
      : { message: 'Hasil belum tersimpan.', error: true, retry: true };
  }

  function finish(matchId) {
    const { rounds, score } = duel;
    resetInput();
    currentRecord = {
      matchId,
      finishedAt: Date.now(),
      playerId: state.pair[0],
      rivalId: state.pair[1],
      outcome: score.outcome,
      playerScore: score.player,
      rivalScore: score.rival,
      rounds: [...rounds],
    };
    state.result = {
      outcome: outcomes[score.outcome],
      tone: score.outcome,
      score: score.player + ' : ' + score.rival,
      reason: 'Ronde terakhir: ' + reasonLabels[rounds.at(-1).reason],
    };
    persistResult(currentRecord);
  }

  function startMatch(repeat = false) {
    if (!state.ready) return;
    // Beri waktu layar berputar sebelum memutuskan perlu jeda atau tidak.
    enterLandscape().then(() => setTimeout(orientation, 400));
    if (!repeat || !state.pair) {
      const opponents = gearIds.filter(id => id !== state.selected);
      state.pair = [state.selected, opponents[Math.floor(Math.random() * opponents.length)]];
    }

    sound.unlock();
    resetInput();
    duel?.free();
    const [player, rival] = state.pair;
    const matchId = globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    currentRecord = undefined;
    duel = new Duel(player, rival, (kind, data) => {
      if (kind === 'impact' || kind === 'wall') graphics.impact(data);
      if (kind === 'impact' && data.jurus && !data.guarded && !state.settings.reducedMotion) {
        state.flash++;
        slow = 0.55;
      }
      if (kind === 'finish') finish(matchId);
      else if (kind === 'impact' && data.jurus) sound.play('burst');
      else sound.play(kind, kind === 'impact' ? 0.5 + data.strength * 0.5 : 1);
    });
    loop.reset();
    slow = 0;
    introLeft = 1.8;
    state.intro = true;
    state.flash = 0;
    state.paused = false;
    state.result = null;
    state.save = { message: '', error: false, retry: false };
    state.hud = hudSnapshot(duel.view);
    state.screen = 'duel';
    state.matchSerial++;
    slots.battle.append(canvas);
    graphics.duelMode(player, rival);
    nextTick(() => graphics.updateSize());
  }

  function goGarage(focusGear = false) {
    resetInput();
    duel?.free();
    duel = undefined;
    skipIntro();
    state.paused = false;
    state.screen = 'garage';
    state.focusGear = focusGear;
    state.garageSerial++;
    slots.garage.append(canvas);
    graphics.garageMode();
    graphics.select(state.selected);
    nextTick(() => graphics.updateSize());
    refreshGarage();
  }

  function retryMatch() {
    if (currentRecord) persistResult(currentRecord);
  }

  async function retryPending() {
    await Promise.all([...saver.pending.values()].map(persistResult));
    refreshGarage();
  }

  async function storeSettings(values) {
    state.settings = values;
    applySettings();
    state.settingsStatus = { message: 'Menyimpan pengaturan…', error: false };
    try {
      await saver.enqueue(() => saveSettings({ ...values }));
      state.settingsStatus = { message: 'Pengaturan tersimpan di browser.', error: false };
    } catch (error) {
      console.warn('Pengaturan belum berhasil disimpan.', error);
      state.settingsStatus = { message: 'Pengaturan belum tersimpan. Tekan Simpan pengaturan untuk mencoba lagi.', error: true };
    }
  }

  async function removeData() {
    try {
      await saver.enqueue(clearData);
      saver.clear();
      state.settings = { ...defaults };
      applySettings();
      state.settingsStatus = { message: 'Data lokal dihapus.', error: false };
      return true;
    } catch (error) {
      console.warn('Data lokal belum berhasil dihapus.', error);
      state.settingsStatus = { message: 'Data lokal belum berhasil dihapus. Coba lagi.', error: true };
      return false;
    }
  }

  async function history() {
    await saver.settled();
    return listMatches();
  }

  function frame(seconds) {
    if (state.opening) {
      if (graphics?.mode === 'opening') graphics.render(seconds);
      return;
    }
    if (!duel) {
      graphics.render(seconds);
      return;
    }
    let step = state.paused ? 0 : seconds;
    if (step && introLeft > 0) {
      introLeft -= step;
      if (introLeft <= 0) skipIntro();
      step = 0;
    }
    if (step && slow > 0) {
      slow -= step;
      step *= 0.35;
    }
    if (step) duel.tick(step, readInput(keys, touch));
    const view = duel.view;
    const snapshot = hudSnapshot(view);
    if (!sameSnapshot(state.hud, snapshot)) state.hud = snapshot;
    graphics.render(step, view);
  }

  function moveStick(event) {
    const rect = controls.joystick.getBoundingClientRect();
    const radius = rect.width * 0.36;
    const rawX = (event.clientX - rect.left - rect.width / 2) / radius;
    touch.x = Math.max(-1, Math.min(1, rawX));
    controls.stick.style.transform = 'translateX(' + (touch.x * radius) + 'px)';
  }

  const pointer = {
    stickDown(event) {
      if (!activeGame() || touch.pointer !== null) return;
      touch.pointer = event.pointerId;
      controls.joystick.setPointerCapture(event.pointerId);
      moveStick(event);
    },
    stickMove(event) {
      if (event.pointerId === touch.pointer) moveStick(event);
    },
    stickLost(event) {
      if (event.pointerId !== touch.pointer) return;
      touch.pointer = null;
      touch.x = 0;
      controls.stick.style.transform = '';
    },
    boostDown(event) {
      if (!activeGame() || touch.boostPointer !== null) return;
      touch.boostPointer = event.pointerId;
      controls.boost.setPointerCapture(event.pointerId);
    },
    boostLost(event) {
      if (event.pointerId === touch.boostPointer) touch.boostPointer = null;
    },
    jurusDown(event) {
      if (!activeGame() || touch.specialPointer !== null) return;
      touch.specialPointer = event.pointerId;
      controls.jurus.setPointerCapture(event.pointerId);
    },
    jurusLost(event) {
      if (event.pointerId === touch.specialPointer) touch.specialPointer = null;
    },
  };

  function wireWindow() {
    portraitTouch = matchMedia('(pointer: coarse) and (orientation: portrait)');
    window.addEventListener('keydown', event => {
      if (state.opening) return;
      // Di layar pilih gear, panah kiri dan kanan mengganti gear.
      const side = { ArrowLeft: -1, ArrowRight: 1 }[event.code];
      if (state.screen === 'garage' && side && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        select(stepGear(gearIds, state.selected, side));
        return;
      }
      if (state.screen !== 'duel' || !duel || duel.phase === 'finished') return;
      if (event.code === 'Escape') {
        event.preventDefault();
        if (!event.repeat) setPause(!state.paused);
      } else if (activeGame() && heldCodes.has(event.code)) {
        event.preventDefault();
        keys.add(event.code);
      }
    });
    window.addEventListener('keyup', event => keys.delete(event.code));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && activeGame()) setPause(true);
    });
    document.addEventListener('close', refreshGarage, true);
    window.addEventListener('blur', () => {
      if (activeGame()) setPause(true);
      else resetInput();
    });
    portraitTouch.addEventListener('change', orientation);
  }

  async function boot() {
    wireWindow();
    readSettings().then(values => {
      state.settings = values;
      applySettings();
    }).catch(error => {
      console.warn('Penyimpanan lokal belum tersedia.', error);
      state.settingsStatus = { message: 'Penyimpanan lokal belum tersedia.', error: true };
    });

    prepareOffline(
      (message, ready) => { state.offline = { message, ready }; },
      () => {
        updateReady = true;
        refreshGarage();
      },
    );

    try {
      graphics = new Graphics(canvas);
      applySettings();
      const startOpening = () => {
        if (!state.opening || state.settings.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        if (slots.opening) slots.opening.append(canvas);
        graphics.openingMode(state.selected, () => { state.openingPass++; });
        loop.start();
      };
      await Promise.all([graphics.load(state.selected, startOpening), initPhysics()]);
      modelsLoaded = true;
      if (!state.opening) buildThumbnails();
      state.ready = true;
      state.loadStatus = { message: '', error: false };
      loop.start();
    } catch (error) {
      console.error('Arena 3D belum siap.', error);
      state.loadStatus = { message: 'Arena 3D gagal dimuat. Muat ulang halaman dan periksa dukungan WebGL 2.', error: true };
    }
  }

  return {
    state, gears, saver, pointer, boot, finishOpening, attachSlot, attachControls, select, previewJurus, setPause, skipIntro, startMatch, goGarage,
    retryMatch, retryPending, storeSettings, removeData, history,
  };
}
