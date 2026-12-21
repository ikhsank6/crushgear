import { nextTick, reactive, shallowRef } from 'vue';
import { useLan } from './useLan.js';
import { CRUISE_RATE } from '../command-motion.js';
import { CommandDuel, commandKeys } from '../command-duel.js';
import { Sound } from '../audio.js';
import { gears, gearIds, levels, reasonLabels } from '../config.js';
import { enterLandscape } from '../fullscreen.js';
import { Duel, initPhysics } from '../game.js';
import { hudSnapshot, sameSnapshot, stepGear } from '../hud.js';
import { gamepadCommands, readInput } from '../input.js';
import { createLoop } from '../loop.js';
import { prepareOffline } from '../offline.js';
import { pickOpeningRival } from '../opening.js';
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
    openingStarted: false,
    openingPass: 0,
    musicMuted: false,
    musicPlaying: false,
    selected: gearIds.includes(requestedGear) ? requestedGear : gearIds[0],
    ready: false,
    paused: false,
    gamepad: false,
    portrait: false,
    // Naik setiap duel baru dan setiap kembali ke garasi, dipakai tampilan untuk memindah fokus.
    matchSerial: 0,
    garageSerial: 0,
    loadStatus: { message: 'Menyiapkan arena…', error: false },
    offline: { message: 'Menyiapkan mode offline', ready: false },
    thumbnails: {},
    pair: null,
    names: null,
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

  const lan = useLan(
    message => startMatch(false, message),
    receiveFrame,
    () => {
      if (state.result) return false;
      goGarage();
      return true;
    },
    () => sound.play('select'),
  );
  let matchEvent;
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
  let openingAudioAt = 0;
  let openingThemeStarted = false;
  let prevPlayerPos = null;
  let previousButtons = new Set();

  async function playIntroTheme(fromStart = false) {
    if (!state.opening || openingThemeStarted) return;
    await sound.preload(['intro_theme', 'intro_clash']);
    if (!state.opening || openingThemeStarted) return;
    const offset = fromStart || !openingAudioAt ? 0 : (performance.now() - openingAudioAt) / 1000;
    if (sound.playOffset('intro_theme', offset, 1)) openingThemeStarted = true;
  }

  function unlockIntroAudio() {
    if (!state.opening) return;
    sound.unlock();
    playIntroTheme(false);
  }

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

  async function ensureHomeBgm() {
    if (state.opening || state.screen !== 'garage' || state.musicMuted) return;
    await sound.preload(['home_bgm']);
    if (state.opening || state.screen !== 'garage' || state.musicMuted) return;
    if (sound.playLoop('home_bgm', 1)) state.musicPlaying = true;
  }

  function toggleMusic() {
    state.musicMuted = !state.musicMuted;
    if (state.musicMuted) {
      sound.stopLoop('home_bgm');
      state.musicPlaying = false;
      return;
    }
    sound.unlock();
    ensureHomeBgm();
  }

  function finishOpening() {
    if (!state.opening) return;
    state.opening = false;
    sound.stop('intro_theme');
    if (slots[state.screen]) slots[state.screen].append(canvas);
    graphics?.garageMode();
    buildThumbnails();
    refreshGarage();
    ensureHomeBgm();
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
    sound.shout(state.selected);
    graphics.previewJurus(gears[state.selected].color);
  }

  function select(id) {
    if (state.selected !== id) {
      if (state.ready) graphics.select(id);
      sound.unlock();
      sound.play('select');
      ensureHomeBgm();
    }
    state.selected = id;
  }

  function skipIntro() {
    introLeft = 0;
    state.intro = false;
  }

  function applySettings() {
    sound.volume = state.settings.volume;
    sound.syncVolume();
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
    if (lan.state.playing) {
      lan.send({ type: 'pause', value });
      return;
    }
    state.paused = value;
    if (value) sound.stopArenaLoops();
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
      mode: state.names ? 'lan' : duel instanceof CommandDuel ? 'command' : 'classic',
      ...(state.names ? { names: [...state.names] } : { level: state.settings.level }),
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

  function receiveFrame({ view, events, paused }) {
    if (!duel || !lan.state.playing) return;
    // Renderer mengenali satu pemanggilan roh dari identitas daftar pemanggilnya.
    if (view.cutin && duel.view.cutin && duel.view.command.turn === view.command.turn) {
      view.cutin.casters = duel.view.cutin.casters;
    }
    duel.view = view;
    if (state.paused !== paused) {
      state.paused = paused;
      if (paused) sound.stopArenaLoops();
      resetInput();
    }
    if (state.intro && view.command.progress > 0) skipIntro();
    for (const [kind, data] of events) {
      if (kind === 'impact' && data.jurus && lan.state.index) {
        data.jurus = data.jurus === 'player' ? 'rival' : 'player';
      }
      matchEvent(kind, data);
    }
  }

  function startMatch(repeat = false, network = null) {
    if (!state.ready) return;
    // Beri waktu layar berputar sebelum memutuskan perlu jeda atau tidak.
    if (network) {
      const { players, index } = lan.state;
      state.names = [players[index].name, players[1 - index].name];
      state.pair = [network.view.player.id, network.view.rival.id];
      setTimeout(orientation, 400);
    } else {
      state.names = null;
      enterLandscape().then(() => setTimeout(orientation, 400));
    }
    if (!network && (!repeat || !state.pair)) {
      const opponents = gearIds.filter(id => id !== state.selected);
      state.pair = [state.selected, opponents[Math.floor(Math.random() * opponents.length)]];
    }

    sound.stopLoop('home_bgm');
    state.musicPlaying = false;
    sound.unlock();
    sound.preloadMatch(...state.pair);
    resetInput();
    duel?.free?.();
    const [player, rival] = state.pair;
    const matchId = globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    currentRecord = undefined;
    const Match = state.settings.mode === 'classic' ? Duel : CommandDuel;
    matchEvent = (kind, data) => {
      if (kind === 'impact' || kind === 'wall') graphics.impact(data);
      if (kind === 'impact' && data.jurus && !data.guarded && !state.settings.reducedMotion) {
        state.flash++;
        if (!network) slow = duel instanceof CommandDuel ? 0.19 : 0.55;
      }
      if (kind === 'finish') {
        sound.stopShout();
        sound.stopArenaLoops();
        sound.play('finish');
        finish(matchId);
      } else if (kind === 'go') {
        sound.play('go');
        sound.play('gear_launch', 0.95);
      } else if (kind === 'jurus') {
        sound.play('jurus');
        const target = data.id === player ? rival : player;
        sound.shout(data.id, target);
      } else if (kind === 'impact' && data.jurus) sound.play(data.guarded ? 'guard' : 'burst');
      else sound.play(kind, kind === 'impact' ? 0.5 + data.strength * 0.5 : 1);
    };
    if (network) {
      duel = {
        view: network.view,
        get phase() { return this.view.phase; },
        get stageName() { return this.view.command.stage; },
        get score() { return this.view.score; },
        get rounds() { return this.view.rounds; },
        command(key) {
          if (!this.view.command.waiting) lan.send({ type: 'command', key, turn: this.view.command.turn });
        },
      };
      receiveFrame(network);
    } else {
      duel = new Match(player, rival, matchEvent, { level: state.settings.level, seed: Math.floor(Math.random() * 1e6) });
    }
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
    graphics.duelMode(player, rival, Boolean(duel.view.command));
    nextTick(() => graphics.updateSize());
  }

  function goGarage() {
    lan.leave();
    state.names = null;
    sound.stopShout();
    sound.stopArenaLoops();
    prevPlayerPos = null;
    resetInput();
    duel?.free?.();
    duel = undefined;
    skipIntro();
    state.paused = false;
    state.screen = 'garage';
    state.garageSerial++;
    slots.garage.append(canvas);
    graphics.garageMode();
    graphics.select(state.selected);
    nextTick(() => graphics.updateSize());
    ensureHomeBgm();
    refreshGarage();
  }

  function retryMatch() {
    if (currentRecord) persistResult(currentRecord);
  }

  async function retryPending() {
    await Promise.all([...saver.pending.values()].map(persistResult));
    refreshGarage();
  }

  function setLevel(level) {
    if (!levels[level]) return;
    sound.unlock();
    sound.play('select');
    ensureHomeBgm();
    storeSettings({ level });
  }

  // Nilai yang dikirim menimpa pengaturan lama; yang tidak dikirim tetap.
  async function storeSettings(values) {
    state.settings = { ...state.settings, ...values };
    applySettings();
    state.settingsStatus = { message: 'Menyimpan pengaturan…', error: false };
    try {
      const snapshot = { ...state.settings };
      await saver.enqueue(() => saveSettings(snapshot));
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
    if (duel.command && state.gamepad) {
      const pad = Array.from(navigator.getGamepads()).find(pad => pad?.mapping === 'standard');
      const current = gamepadCommands(pad);
      for (const button of current) {
        if (previousButtons.has(button)) continue;
        if (button === 'pause') setPause(!state.paused);
        else if (state.intro && !state.paused) skipIntro();
        else sendCommand(button);
      }
      previousButtons = current;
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
    if (step && !state.names) duel.tick(step, readInput(keys, touch));
    const view = duel.view;
    const liveArena = !state.paused && !state.intro && view.phase === 'live';
    if (liveArena) {
      const p = view.player;
      const r = view.rival;
      const speed = prevPlayerPos && step > 0
        ? Math.hypot(p.x - prevPlayerPos.x, p.z - prevPlayerPos.z) / step
        : (p.boostTime > 0 ? 8.5 : 5.8);
      prevPlayerPos = { x: p.x, z: p.z };
      sound.updateArenaLoops({
        active: true,
        music: !state.musicMuted,
        cutin: Boolean(view.cutin),
        speed: view.command ? speed / CRUISE_RATE : speed,
        boost: p.boostTime > 0 || r.boostTime > 0,
        grinding: view.inContact && p.fall === 0 && r.fall === 0,
      });
    } else {
      prevPlayerPos = null;
      sound.updateArenaLoops({ active: false });
    }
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

  function sendCommand(key) {
    if (!activeGame() || state.intro || !duel.command) return;
    if (key === 1 && duel.stageName === 'clash') key = 'press';
    if (duel.command(key)) state.hud = hudSnapshot(duel.view);
  }

  function wireWindow() {
    function detectGamepad() {
      try {
        state.gamepad = Boolean(navigator.getGamepads && Array.from(navigator.getGamepads()).some(pad => pad?.mapping === 'standard'));
      } catch {
        // Peramban dapat menonaktifkan akses stik saat game dimuat dalam iframe.
        state.gamepad = false;
      }
      previousButtons.clear();
    }
    detectGamepad();
    window.addEventListener('gamepadconnected', detectGamepad);
    window.addEventListener('gamepaddisconnected', detectGamepad);
    portraitTouch = matchMedia('(pointer: coarse) and (orientation: portrait)');
    window.addEventListener('keydown', event => {
      if (state.opening) return;
      // Di layar pilih gear, panah kiri dan kanan mengganti gear.
      // Panah di dalam pilihan level tetap milik tombol radionya.
      const side = event.target.closest?.('.levels') ? 0 : { ArrowLeft: -1, ArrowRight: 1 }[event.code];
      if (state.screen === 'garage' && side && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        select(stepGear(gearIds, state.selected, side));
        return;
      }
      if (state.screen !== 'duel' || !duel || duel.phase === 'finished') return;
      if (event.code === 'Escape') {
        event.preventDefault();
        if (!event.repeat) setPause(!state.paused);
      } else if (activeGame() && duel.command && commandKeys[event.code]) {
        event.preventDefault();
        if (!event.repeat) sendCommand(commandKeys[event.code]);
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
    window.addEventListener('pagehide', () => {
      if (lan.state.playing) goGarage();
      else lan.leave();
    });
    window.addEventListener('blur', () => {
      if (activeGame() && !lan.state.playing) setPause(true);
      else resetInput();
    });
    window.addEventListener('pointerdown', () => {
      if (!state.opening && state.screen === 'garage') {
        sound.unlock();
        ensureHomeBgm();
      }
    }, { passive: true });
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
      const openingRival = pickOpeningRival(state.selected);
      if (state.opening) {
        sound.unlock();
        sound.preload(['intro_theme', 'intro_clash']);
      }
      const startOpening = () => {
        if (!state.opening || state.settings.reducedMotion) return;
        if (slots.opening) slots.opening.append(canvas);
        openingAudioAt = performance.now();
        playIntroTheme(true);
        graphics.openingMode(state.selected, openingRival, () => {
          state.openingPass++;
          sound.unlock();
          sound.play('intro_clash', 1);
        });
        state.openingStarted = true;
        loop.start();
      };
      await Promise.all([graphics.load([state.selected, openingRival], startOpening), initPhysics()]);
      modelsLoaded = true;
      if (!state.opening) {
        buildThumbnails();
        ensureHomeBgm();
      }
      state.ready = true;
      state.loadStatus = { message: '', error: false };
      loop.start();
    } catch (error) {
      console.error('Arena 3D belum siap.', error);
      state.loadStatus = { message: 'Arena 3D gagal dimuat. Muat ulang halaman dan periksa dukungan WebGL 2.', error: true };
    }
  }

  return {
    state, gears, saver, lan, pointer, sendCommand, boot, finishOpening, unlockIntroAudio, toggleMusic, attachSlot, attachControls, select, previewJurus, setPause, skipIntro, startMatch, goGarage,
    retryMatch, retryPending, setLevel, storeSettings, removeData, history,
  };
}
