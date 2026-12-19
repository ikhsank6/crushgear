import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource-variable/space-grotesk/wght.css';
import './style.css';

import { gears, gearIds, reasonLabels } from './config.js';
import { Graphics, applyGearTheme } from './renderer.js';
import { Duel, initPhysics } from './game.js';
import { clearData, defaults, listMatches, readSettings, saveMatch, saveSettings } from './storage.js';
import { Sound } from './audio.js';
import { prepareOffline } from './offline.js';

const byId = id => document.getElementById(id);
const text = (element, value) => {
  const label = String(value);
  if (element.textContent !== label) element.textContent = label;
};

const garage = byId('garage');
const hero = document.querySelector('.hero');
const topbar = document.querySelector('.topbar');
const battle = byId('battle');
const canvas = byId('scene');
const play = byId('play');
const loadStatus = byId('load-status');
const menu = byId('menu-dialog');
const pausePanel = byId('pause-panel');
const resultPanel = byId('result-panel');
const resume = byId('resume');
const pauseButton = byId('pause');
const timer = byId('timer');
const roundNumber = byId('round-number');
const scoreLine = byId('round-score');
const playerHp = byId('player-hp');
const rivalHp = byId('rival-hp');
const playerBar = byId('player-bar');
const rivalBar = byId('rival-bar');
const energyBar = byId('energy-bar');
const startGate = byId('round-banner');
const bannerTitle = document.createElement('strong');
const bannerSubtitle = document.createElement('span');
startGate.append(bannerTitle, bannerSubtitle);

const joystick = byId('joystick');
const stick = joystick.firstElementChild;
const boostButton = byId('touch-boost');
const portraitTouch = matchMedia('(pointer: coarse) and (orientation: portrait)');
const sound = new Sound();
const cards = new Map();
const keys = new Set();
const heldCodes = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
const touch = { pointer: null, boostPointer: null, x: 0, y: 0 };
const outcomes = { win: 'Menang', loss: 'Kalah', draw: 'Seri' };
const pendingMatches = new Map();
const dateFormat = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

let graphics;
let assetsReady = false;
let duel;
let pair;
let matchId;
let paused = false;
let settings = { ...defaults };
let currentRecord;
let latestWrite = Promise.resolve();
let selected = 'lincah';
let lastFrame = null;

function status(element, message, error = false) {
  text(element, message);
  element.classList.toggle('error', error);
}

function makeCards() {
  for (const id of gearIds) {
    const gear = gears[id];
    const card = document.createElement('button');
    const image = document.createElement('img');
    const label = document.createElement('span');
    const name = document.createElement('strong');
    const type = document.createElement('small');
    card.type = 'button';
    card.className = 'gear-card';
    image.alt = '';
    image.hidden = true;
    name.textContent = gear.name;
    type.textContent = gear.type;
    label.append(name, type);
    card.append(image, label);
    applyGearTheme(card, id);
    card.addEventListener('click', () => select(id));
    cards.set(id, { card, image });
    byId('gear-select').append(card);
  }
}

function select(id) {
  if (selected !== id && assetsReady) graphics.select(id);
  selected = id;
  applyGearTheme(hero, id);
  for (const [key, { card }] of cards) card.setAttribute('aria-pressed', String(key === id));
  ['speed', 'steering', 'boost'].forEach((key, index) => {
    const stat = byId('stat-' + key);
    const score = gears[id].stats[index];
    stat.replaceChildren(...Array.from({ length: 5 }, (_, dot) => {
      const pip = document.createElement('i');
      if (dot < score) pip.className = 'full';
      return pip;
    }));
    stat.setAttribute('role', 'img');
    stat.setAttribute('aria-label', score + ' dari 5');
  });
}

function applySettings() {
  sound.volume = settings.volume;
  graphics?.settings(settings);
}

function resetInput() {
  keys.clear();
  if (touch.pointer !== null && joystick.hasPointerCapture(touch.pointer)) joystick.releasePointerCapture(touch.pointer);
  if (touch.boostPointer !== null && boostButton.hasPointerCapture(touch.boostPointer)) boostButton.releasePointerCapture(touch.boostPointer);
  Object.assign(touch, { pointer: null, boostPointer: null, x: 0, y: 0 });
  stick.style.transform = '';
}

function activeGame() {
  return duel && !paused && duel.phase !== 'finished' && !battle.hidden;
}

function input() {
  const down = (...codes) => Number(codes.some(code => keys.has(code)));
  return {
    drive: touch.pointer === null ? down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown') : -touch.y,
    steer: touch.pointer === null ? down('KeyA', 'ArrowLeft') - down('KeyD', 'ArrowRight') : -touch.x,
    boost: keys.has('Space') || touch.boostPointer !== null,
  };
}

function setPause(value) {
  if (!duel || duel.phase === 'finished' || (!value && portraitTouch.matches)) return;
  paused = value;
  pausePanel.hidden = !paused;
  pauseButton.disabled = paused;
  resetInput();
  if (paused) (resume.disabled ? byId('quit') : resume).focus();
  else pauseButton.focus({ preventScroll: true });
}

function orientation() {
  const portrait = portraitTouch.matches;
  resume.disabled = portrait;
  text(byId('pause-tip'), portrait
    ? 'Putar perangkat ke posisi lanskap untuk melanjutkan duel.'
    : 'Lanjutkan saat kamu siap.');
  if (portrait && activeGame()) setPause(true);
}

function onDuelEvent(kind, data) {
  if (kind === 'impact') graphics.impact(data);
  if (kind === 'finish') finish();
  else sound.play(kind, kind === 'impact' ? 0.5 + data.strength * 0.5 : 1);
}

function startMatch(repeat = false) {
  if (!assetsReady) return;
  if (!repeat || !pair) {
    const opponents = gearIds.filter(id => id !== selected);
    pair = [selected, opponents[Math.floor(Math.random() * opponents.length)]];
  }

  sound.unlock();
  resetInput();
  duel?.free();
  const [player, rival] = pair;
  matchId = globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  currentRecord = undefined;
  duel = new Duel(player, rival, onDuelEvent);
  paused = false;
  lastFrame = null;
  garage.hidden = true;
  topbar.hidden = true;
  battle.hidden = false;
  pausePanel.hidden = true;
  resultPanel.hidden = true;
  pauseButton.disabled = false;
  byId('battle-slot').append(canvas);
  graphics.duelMode(player, rival);
  text(byId('hud-player-name'), gears[player].name);
  text(byId('hud-rival-name'), gears[rival].name);
  updateHUD(duel.view);
  orientation();
  if (!paused) pauseButton.focus({ preventScroll: true });
}

function goGarage(focusGear = false) {
  resetInput();
  duel?.free();
  duel = undefined;
  paused = false;
  battle.hidden = true;
  topbar.hidden = false;
  garage.hidden = false;
  byId('garage-slot').append(canvas);
  graphics.garageMode();
  graphics.select(selected);
  if (focusGear) cards.get(selected).card.focus();
  else play.focus();
}

function updateHUD(view) {
  text(playerHp, Math.ceil(view.player.hp));
  text(rivalHp, Math.ceil(view.rival.hp));
  playerBar.style.transform = 'scaleX(' + view.player.hp / 100 + ')';
  rivalBar.style.transform = 'scaleX(' + view.rival.hp / 100 + ')';
  energyBar.style.transform = 'scaleX(' + view.player.energy / 100 + ')';
  const seconds = Math.ceil(view.remaining);
  text(timer, '0:' + String(seconds).padStart(2, '0'));
  text(roundNumber, 'RONDE ' + view.round);
  text(scoreLine, view.score.player + ' : ' + view.score.rival);
  startGate.hidden = view.phase !== 'countdown' && view.phase !== 'break';
  if (view.phase === 'countdown') {
    text(bannerTitle, view.countdown);
    text(bannerSubtitle, 'Bersiap');
  }
  if (view.phase === 'break') {
    const round = view.rounds.at(-1);
    text(bannerTitle, { draw: 'Ronde seri', player: 'Ronde menang', rival: 'Ronde kalah' }[round.winner]);
    text(bannerSubtitle, reasonLabels[round.reason]);
  }
}

function enqueueWrite(action) {
  const operation = latestWrite.then(action);
  latestWrite = operation.catch(() => {});
  return operation;
}

async function persistResult(record) {
  const statusLabel = byId('save-status');
  const retry = byId('retry-match');
  if (record === currentRecord) {
    status(statusLabel, 'Menyimpan hasil…');
    retry.hidden = true;
  }
  pendingMatches.set(record.matchId, record);
  try {
    await enqueueWrite(() => saveMatch(record));
    pendingMatches.delete(record.matchId);
    if (record === currentRecord) status(statusLabel, 'Hasil tersimpan di browser.');
  } catch (error) {
    console.warn('Penyimpanan hasil belum berhasil.', error);
    if (record === currentRecord) {
      status(statusLabel, 'Hasil belum tersimpan.', true);
      retry.hidden = false;
    }
  }
}

function finish() {
  const { rounds, score } = duel;
  resetInput();
  pauseButton.disabled = true;
  resultPanel.hidden = false;
  startGate.hidden = true;
  currentRecord = {
    matchId,
    finishedAt: Date.now(),
    playerId: pair[0],
    rivalId: pair[1],
    outcome: score.outcome,
    playerScore: score.player,
    rivalScore: score.rival,
    rounds: [...rounds],
  };
  text(byId('outcome'), outcomes[score.outcome]);
  text(byId('final-score'), score.player + ' : ' + score.rival);
  text(byId('final-reason'), 'Ronde terakhir · ' + reasonLabels[rounds.at(-1).reason]);
  persistResult(currentRecord);
  byId('rematch').focus({ preventScroll: true });
}

function normalizeStick(event) {
  const rect = joystick.getBoundingClientRect();
  const radius = rect.width * 0.36;
  const rawX = (event.clientX - rect.left - rect.width / 2) / radius;
  const rawY = (event.clientY - rect.top - rect.height / 2) / radius;
  const divisor = Math.max(1, Math.hypot(rawX, rawY));
  touch.x = rawX / divisor;
  touch.y = rawY / divisor;
  stick.style.transform = 'translate(' + (touch.x * radius) + 'px,' + (touch.y * radius) + 'px)';
}

function wireControls() {
  window.addEventListener('keydown', event => {
    if (battle.hidden || !duel || duel.phase === 'finished') return;
    if (event.code === 'Escape') {
      event.preventDefault();
      if (!event.repeat) setPause(!paused);
    } else if (activeGame() && heldCodes.has(event.code)) {
      event.preventDefault();
      keys.add(event.code);
    }
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && activeGame()) setPause(true);
  });
  window.addEventListener('blur', () => {
    if (activeGame()) setPause(true);
    else resetInput();
  });
  portraitTouch.addEventListener('change', orientation);

  joystick.addEventListener('pointerdown', event => {
    if (!activeGame() || touch.pointer !== null) return;
    touch.pointer = event.pointerId;
    joystick.setPointerCapture(event.pointerId);
    normalizeStick(event);
  });
  joystick.addEventListener('pointermove', event => {
    if (event.pointerId === touch.pointer) normalizeStick(event);
  });
  joystick.addEventListener('lostpointercapture', event => {
    if (event.pointerId !== touch.pointer) return;
    touch.pointer = null;
    touch.x = 0;
    touch.y = 0;
    stick.style.transform = '';
  });
  boostButton.addEventListener('pointerdown', event => {
    if (!activeGame() || touch.boostPointer !== null) return;
    touch.boostPointer = event.pointerId;
    boostButton.setPointerCapture(event.pointerId);
  });
  boostButton.addEventListener('lostpointercapture', event => {
    if (event.pointerId === touch.boostPointer) touch.boostPointer = null;
  });
}

function syncSettings() {
  byId('volume').value = Math.round(settings.volume * 100);
  text(byId('volume-value'), byId('volume').value + '%');
  byId('motion').checked = settings.reducedMotion;
  byId('quality').value = settings.quality;
}

async function showHistory() {
  const list = byId('history-list');
  const label = byId('history-message');
  list.replaceChildren();
  status(label, 'Memuat riwayat…');
  try {
    await latestWrite;
    const matches = await listMatches();
    status(label, matches.length ? '' : 'Belum ada duel yang tersimpan.');
    for (const match of matches) {
      const row = document.createElement('li');
      const heading = document.createElement('div');
      const matchup = document.createElement('strong');
      const time = document.createElement('small');
      const result = document.createElement('span');
      matchup.textContent = (gears[match.playerId]?.name ?? 'Pemain') + ' vs ' + (gears[match.rivalId]?.name ?? 'Lawan');
      time.textContent = dateFormat.format(match.finishedAt);
      result.textContent = (outcomes[match.outcome] ?? 'Selesai') + ' · ' + match.playerScore + ':' + match.rivalScore;
      result.className = 'history-result';
      heading.append(matchup, time);
      row.append(heading, result);
      list.append(row);
    }
  } catch (error) {
    console.warn('Riwayat belum bisa dibaca.', error);
    status(label, 'Riwayat belum bisa dibaca dari browser.', true);
  } finally {
    if (pendingMatches.size) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'text-button danger';
      retry.textContent = 'Coba simpan hasil yang tertunda';
      retry.addEventListener('click', async () => {
        retry.disabled = true;
        await Promise.all([...pendingMatches.values()].map(persistResult));
        showHistory();
      });
      label.append(document.createElement('br'), retry);
    }
  }
}

function wireMenu() {
  const titles = { help: 'Kontrol', history: 'Riwayat duel', settings: 'Pengaturan' };
  for (const button of document.querySelectorAll('[data-open]')) {
    button.addEventListener('click', () => {
      const panel = button.dataset.open;
      for (const name of Object.keys(titles)) byId('dialog-' + name).hidden = name !== panel;
      text(byId('dialog-title'), titles[panel]);
      if (panel === 'history') showHistory();
      if (panel === 'settings') {
        syncSettings();
        byId('reset-confirm').hidden = true;
      }
      menu.showModal();
    });
  }
  byId('volume').addEventListener('input', event => text(byId('volume-value'), event.target.value + '%'));
  byId('settings-form').addEventListener('submit', async event => {
    event.preventDefault();
    const label = byId('settings-status');
    settings = {
      volume: Number(byId('volume').value) / 100,
      quality: byId('quality').value,
      reducedMotion: byId('motion').checked,
    };
    applySettings();
    status(label, 'Menyimpan pengaturan…');
    try {
      const values = settings;
      await enqueueWrite(() => saveSettings(values));
      status(label, 'Pengaturan tersimpan di browser.');
    } catch (error) {
      console.warn('Pengaturan belum berhasil disimpan.', error);
      status(label, 'Pengaturan belum tersimpan. Tekan Simpan pengaturan untuk mencoba lagi.', true);
    }
  });
  byId('reset-data').addEventListener('click', () => {
    byId('reset-confirm').hidden = false;
    byId('confirm-reset').focus();
  });
  byId('cancel-reset').addEventListener('click', () => {
    byId('reset-confirm').hidden = true;
    byId('reset-data').focus();
  });
  byId('confirm-reset').addEventListener('click', async () => {
    const label = byId('settings-status');
    try {
      await enqueueWrite(clearData);
      pendingMatches.clear();
      settings = { ...defaults };
      applySettings();
      syncSettings();
      byId('reset-confirm').hidden = true;
      status(label, 'Data lokal dihapus.');
      byId('reset-data').focus();
    } catch (error) {
      console.warn('Data lokal belum berhasil dihapus.', error);
      status(label, 'Data lokal belum berhasil dihapus. Coba lagi.', true);
    }
  });
}

function frame(now) {
  const seconds = lastFrame === null ? 0 : Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (duel) {
    if (!paused) duel.tick(seconds, input());
    const view = duel.view;
    updateHUD(view);
    graphics.render(paused ? 0 : seconds, view);
  } else {
    graphics.render(seconds);
  }
  requestAnimationFrame(frame);
}

async function boot() {
  makeCards();
  select(selected);
  wireControls();
  wireMenu();
  play.addEventListener('click', () => startMatch());
  pauseButton.addEventListener('click', () => setPause(true));
  resume.addEventListener('click', () => setPause(false));
  byId('quit').addEventListener('click', () => goGarage());
  byId('go-home').addEventListener('click', () => goGarage());
  byId('change-gear').addEventListener('click', () => goGarage(true));
  byId('rematch').addEventListener('click', () => startMatch(true));
  byId('retry-match').addEventListener('click', () => {
    if (currentRecord) persistResult(currentRecord);
  });

  readSettings().then(values => {
    settings = values;
    applySettings();
  }).catch(error => {
    console.warn('Penyimpanan lokal belum tersedia.', error);
    status(byId('settings-status'), 'Penyimpanan lokal belum tersedia.', true);
  });

  prepareOffline((message, ready) => {
    const element = byId('offline-status');
    text(element.lastElementChild, message);
    element.classList.toggle('ready', ready);
  });

  try {
    graphics = new Graphics(canvas);
    applySettings();
    await Promise.all([graphics.load(), initPhysics()]);
    for (const [id, { image }] of cards) {
      image.src = graphics.thumbnail(id);
      image.hidden = false;
    }
    graphics.select(selected);
    assetsReady = true;
    play.disabled = false;
    status(loadStatus, '');
    requestAnimationFrame(frame);
  } catch (error) {
    console.error('Arena 3D belum siap.', error);
    status(loadStatus, 'Arena 3D gagal dimuat. Muat ulang halaman dan periksa dukungan WebGL 2.', true);
  }
}

boot();
