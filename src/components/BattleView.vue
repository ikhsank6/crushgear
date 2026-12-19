<script setup>
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue';
import { gears, reasonLabels } from '../config.js';
import JurusCutin from './JurusCutin.vue';

const game = inject('game');
const { state, pointer } = game;
const slot = ref();
const joystick = ref();
const stick = ref();
const boost = ref();
const jurus = ref();
const pauseButton = ref();
const resume = ref();
const quit = ref();
const rematch = ref();

const hud = computed(() => state.hud);
const names = computed(() => (state.pair ?? []).map(id => gears[id].name));
const time = computed(() => '0:' + String(hud.value?.seconds ?? 45).padStart(2, '0'));
const banner = computed(() => {
  if (state.result || !hud.value) return null;
  if (hud.value.phase === 'countdown') return { title: hud.value.countdown, subtitle: 'Atur sudut luncur' };
  if (hud.value.phase !== 'break') return null;
  return {
    title: { draw: 'Ronde seri', player: 'Ronde menang', rival: 'Ronde kalah' }[hud.value.lastWinner],
    subtitle: reasonLabels[hud.value.lastReason],
  };
});
const scale = value => ({ transform: 'scaleX(' + (value ?? 100) / 100 + ')' });

onMounted(() => {
  game.attachSlot('battle', slot.value);
  game.attachControls({ joystick: joystick.value, stick: stick.value, boost: boost.value, jurus: jurus.value });
});

async function focus(element) {
  await nextTick();
  element()?.focus({ preventScroll: true });
}

watch(() => state.matchSerial, () => focus(() => (state.paused ? null : pauseButton.value)));
watch(() => state.paused, paused => {
  if (state.screen !== 'duel') return;
  focus(() => (paused ? (resume.value.disabled ? quit.value : resume.value) : pauseButton.value));
});
watch(() => state.result, result => { if (result) focus(() => rematch.value); });
</script>

<template>
  <main id="battle" class="battle" :hidden="state.screen !== 'duel'" aria-label="Arena duel">
    <div id="battle-slot" ref="slot" class="battle-canvas" aria-hidden="true"></div>
    <header class="hud">
      <section class="fighter fighter-player" aria-label="Gear pemain">
        <div><span class="identity">KAMU</span><strong id="hud-player-name">{{ names[0] }}</strong></div>
        <div class="energy"><span>Dorongan</span><div class="meter"><span id="energy-bar" :style="scale(hud?.energy)"></span></div></div>
        <div class="energy jurus-meter" :class="{ ready: hud?.jurusReady }"><span>{{ hud?.jurusReady ? 'Jurus siap' : 'Jurus' }}</span><div class="meter"><span id="jurus-bar" :style="scale(hud?.meter ?? 0)"></span></div></div>
      </section>
      <div class="scoreboard">
        <span id="round-number" class="round-label">RONDE {{ hud?.round ?? 1 }}</span>
        <time id="timer">{{ time }}</time>
        <strong id="round-score">{{ hud?.playerScore ?? 0 }} : {{ hud?.rivalScore ?? 0 }}</strong>
        <span id="wall-warning" class="wall-warning" role="status">{{ hud?.weakWall ? 'Dinding melemah' : '' }}</span>
      </div>
      <section class="fighter fighter-rival" aria-label="Gear lawan">
        <div><span class="identity">LAWAN</span><strong id="hud-rival-name">{{ names[1] }}</strong></div>
        <div class="energy jurus-meter" :class="{ ready: hud?.rivalMeter >= 100 }"><span>Jurus</span><div class="meter"><span id="rival-jurus-bar" :style="scale(hud?.rivalMeter ?? 0)"></span></div></div>
      </section>
      <button id="pause" ref="pauseButton" class="icon-button pause" type="button" aria-label="Jeda" title="Jeda (Esc)" :disabled="state.paused || Boolean(state.result)" @click="game.setPause(true)">Ⅱ</button>
    </header>
    <JurusCutin :side="hud?.cutinSide" :id="hud?.cutinId" :flash="state.flash" :calm="state.settings.reducedMotion" />
    <div id="round-banner" class="round-banner" role="status" :hidden="!banner">
      <strong>{{ banner?.title }}</strong><span>{{ banner?.subtitle }}</span>
    </div>
    <div class="keyboard-hint" aria-hidden="true"><span><kbd>A D</kbd> Sudut dan senggol</span><span><kbd>SPASI</kbd> Dorong</span><span><kbd>E</kbd> Jurus</span><span><kbd>ESC</kbd> Jeda</span></div>
    <div class="touch-controls">
      <div
        id="joystick" ref="joystick" class="joystick" aria-label="Joystick sudut luncur dan senggol"
        @pointerdown="pointer.stickDown" @pointermove="pointer.stickMove" @lostpointercapture="pointer.stickLost"
      ><span ref="stick"></span></div>
      <div class="touch-actions">
        <button
          id="touch-jurus" ref="jurus" class="secondary touch-jurus" type="button" :aria-disabled="!hud?.jurusReady"
          @pointerdown="pointer.jurusDown" @lostpointercapture="pointer.jurusLost"
        >Jurus</button>
        <button id="touch-boost" ref="boost" class="primary touch-boost" type="button" @pointerdown="pointer.boostDown" @lostpointercapture="pointer.boostLost">Dorong</button>
      </div>
    </div>
    <section id="pause-panel" class="screen-overlay" :hidden="!state.paused" aria-label="Permainan dijeda">
      <div class="overlay-card">
        <h2>Duel dijeda</h2>
        <p id="pause-tip">{{ state.portrait ? 'Putar perangkat ke posisi lanskap untuk melanjutkan duel.' : 'Lanjutkan saat kamu siap.' }}</p>
        <div class="overlay-actions">
          <button id="resume" ref="resume" class="primary" type="button" :disabled="state.portrait" @click="game.setPause(false)">Lanjutkan</button>
          <button id="quit" ref="quit" class="secondary" type="button" @click="game.goGarage()">Kembali ke garasi</button>
        </div>
      </div>
    </section>
    <section id="result-panel" class="screen-overlay" :hidden="!state.result" aria-label="Hasil pertandingan">
      <div class="overlay-card result-card">
        <p class="eyebrow"><span></span> HASIL DUEL</p>
        <h2 id="outcome">{{ state.result?.outcome }}</h2>
        <strong id="final-score" class="final-score">{{ state.result?.score }}</strong>
        <p id="final-reason">{{ state.result?.reason }}</p>
        <p id="save-status" class="status" :class="{ error: state.save.error }" role="status">{{ state.save.message }}</p>
        <button id="retry-match" class="text-button" type="button" :hidden="!state.save.retry" @click="game.retryMatch()">Coba simpan lagi</button>
        <div class="overlay-actions">
          <button id="rematch" ref="rematch" class="primary" type="button" @click="game.startMatch(true)">Main lagi</button>
          <button id="change-gear" class="secondary" type="button" @click="game.goGarage(true)">Ganti kendaraan</button>
          <button id="go-home" class="text-button" type="button" @click="game.goGarage()">Menu utama</button>
        </div>
      </div>
    </section>
  </main>
</template>
