<script setup>
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue';
import { gears } from '../config.js';
import { announcement } from '../hud.js';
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

const versus = ref();

const hud = computed(() => state.hud);
const names = computed(() => (state.pair ?? []).map(id => gears[id].name));
const fighters = computed(() => (state.pair ?? []).map((id, index) => ({
  ...gears[id],
  side: index ? 'rival' : 'player',
  tag: index ? 'CPU' : 'P1',
  image: state.thumbnails[id],
  wins: (index ? hud.value?.rivalScore : hud.value?.playerScore) ?? 0,
  nameId: index ? 'hud-rival-name' : 'hud-player-name',
})));

// Aba-aba "Mulai!" hanya tampil sebentar setelah hitung mundur habis.
const started = ref(false);
let startTimer;
watch(() => hud.value?.phase, (phase, previous) => {
  clearTimeout(startTimer);
  started.value = phase === 'live' && previous === 'countdown';
  if (started.value) startTimer = setTimeout(() => { started.value = false; }, 800);
});
const banner = computed(() => (state.result || state.intro ? null : announcement(hud.value, started.value)));
const winner = computed(() => fighters.value[state.result?.tone === 'loss' ? 1 : 0]);
const scale = value => ({ transform: 'scaleX(' + (value ?? 100) / 100 + ')' });

onMounted(() => {
  game.attachSlot('battle', slot.value);
  game.attachControls({ joystick: joystick.value, stick: stick.value, boost: boost.value, jurus: jurus.value });
});

async function focus(element) {
  await nextTick();
  element()?.focus({ preventScroll: true });
}

watch(() => state.matchSerial, () => focus(() => (state.paused ? null : versus.value)));
watch(() => state.intro, intro => {
  if (!intro && state.screen === 'duel' && !state.paused) focus(() => pauseButton.value);
});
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
      <section v-for="fighter in fighters" :key="fighter.side" class="fighter" :class="'fighter-' + fighter.side" :aria-label="'Gear ' + fighter.tag">
        <span class="portrait"><img :src="fighter.image" alt=""></span>
        <div class="nameplate">
          <p><span class="identity">{{ fighter.tag }}</span><strong :id="fighter.nameId">{{ fighter.name }}</strong></p>
          <span class="wins" role="img" :aria-label="'Menang ' + fighter.wins + ' dari 2 ronde'">
            <i v-for="round in 2" :key="round" :class="{ won: round <= fighter.wins }"></i>
          </span>
        </div>
      </section>
      <div class="scoreboard">
        <span id="round-number" class="round-label">Ronde {{ hud?.round ?? 1 }}</span>
        <time id="timer">{{ hud?.seconds ?? 45 }}</time>
        <strong id="round-score" class="sr-only">{{ hud?.playerScore ?? 0 }} : {{ hud?.rivalScore ?? 0 }}</strong>
        <span id="wall-warning" class="wall-warning" role="status">{{ hud?.weakWall ? 'Dinding melemah' : '' }}</span>
      </div>
      <button id="pause" ref="pauseButton" class="icon-button pause" type="button" aria-label="Jeda" title="Jeda (Esc)" :disabled="state.paused || Boolean(state.result)" @click="game.setPause(true)">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 4h3l-2 16H6zM16 4h3l-2 16h-3z" fill="currentColor" /></svg>
      </button>
    </header>

    <div class="gauges">
      <div class="gauge gauge-player">
        <div class="energy jurus-meter" :class="{ ready: hud?.jurusReady }">
          <span>{{ hud?.jurusReady ? 'Jurus siap!' : 'Jurus' }}</span><kbd>E</kbd>
          <div class="meter"><span id="jurus-bar" :style="scale(hud?.meter ?? 0)"></span></div>
        </div>
        <div class="energy boost-meter">
          <span>Dorong</span><kbd>Spasi</kbd>
          <div class="meter"><span id="energy-bar" :style="scale(hud?.energy)"></span></div>
        </div>
      </div>
      <div class="gauge gauge-rival">
        <div class="energy jurus-meter" :class="{ ready: hud?.rivalMeter >= 100 }">
          <span>Jurus lawan</span>
          <div class="meter"><span id="rival-jurus-bar" :style="scale(hud?.rivalMeter ?? 0)"></span></div>
        </div>
      </div>
    </div>

    <JurusCutin :side="hud?.cutinSide" :id="hud?.cutinId" :flash="state.flash" :calm="state.settings.reducedMotion" />
    <div id="round-banner" class="announce" :class="banner?.tone" role="status" :hidden="!banner">
      <div :key="banner?.key" class="announce-band">
        <strong>{{ banner?.title }}</strong>
        <span v-if="banner?.subtitle">{{ banner.subtitle }} <span v-if="banner.tone === 'count'" class="keys"><kbd>A</kbd><kbd>D</kbd></span></span>
      </div>
    </div>

    <button :key="state.matchSerial" ref="versus" type="button" class="versus" :hidden="!state.intro" aria-label="Lewati perkenalan duel" @click="game.skipIntro()">
      <span v-for="fighter in fighters" :key="fighter.side" class="versus-side" :class="'versus-' + fighter.side" :style="{ '--gear': fighter.color }">
        <span class="identity">{{ fighter.tag }}</span>
        <img :src="fighter.image" alt="">
        <strong>{{ fighter.name }}</strong>
        <small>{{ fighter.jurus }}</small>
      </span>
      <span class="versus-mark">VS</span>
    </button>

    <div class="touch-controls">
      <div
        id="joystick" ref="joystick" class="joystick" aria-label="Joystick sudut luncur dan senggol"
        @pointerdown="pointer.stickDown" @pointermove="pointer.stickMove" @lostpointercapture="pointer.stickLost"
      ><span ref="stick"></span></div>
      <div class="touch-actions">
        <button
          id="touch-jurus" ref="jurus" class="touch-jurus" type="button" :aria-disabled="!hud?.jurusReady"
          @pointerdown="pointer.jurusDown" @lostpointercapture="pointer.jurusLost"
        >Jurus</button>
        <button id="touch-boost" ref="boost" class="touch-boost" type="button" @pointerdown="pointer.boostDown" @lostpointercapture="pointer.boostLost">Dorong</button>
      </div>
    </div>

    <section id="pause-panel" class="screen-overlay" :hidden="!state.paused" aria-label="Permainan dijeda">
      <div class="overlay-card">
        <h2>Jeda</h2>
        <p id="pause-tip">{{ state.portrait ? 'Putar perangkat ke posisi lanskap untuk melanjutkan duel.' : 'Lanjutkan saat kamu siap.' }}</p>
        <div class="overlay-actions stacked">
          <button id="resume" ref="resume" class="plate primary" type="button" :disabled="state.portrait" @click="game.setPause(false)">Lanjutkan</button>
          <button id="quit" ref="quit" class="plate secondary" type="button" @click="game.goGarage()">Kembali ke garasi</button>
        </div>
      </div>
    </section>

    <section id="result-panel" class="screen-overlay result" :class="state.result?.tone" :hidden="!state.result" aria-label="Hasil pertandingan">
      <div class="result-screen">
        <h2 id="outcome">{{ state.result?.outcome }}</h2>
        <img v-if="winner" class="result-gear" :src="winner.image" alt="">
        <p class="result-line">
          <span>{{ names[0] }}</span><strong id="final-score" class="final-score">{{ state.result?.score }}</strong><span>{{ names[1] }}</span>
        </p>
        <p id="final-reason">{{ state.result?.reason }}</p>
        <p id="save-status" class="status" :class="{ error: state.save.error }" role="status">{{ state.save.message }}</p>
        <button id="retry-match" class="text-button" type="button" :hidden="!state.save.retry" @click="game.retryMatch()">Coba simpan lagi</button>
        <div class="overlay-actions">
          <button id="rematch" ref="rematch" class="plate primary" type="button" @click="game.startMatch(true)">Main lagi</button>
          <button id="change-gear" class="plate secondary" type="button" @click="game.goGarage(true)">Ganti gear</button>
          <button id="go-home" class="plate secondary" type="button" @click="game.goGarage()">Menu utama</button>
        </div>
      </div>
    </section>
  </main>
</template>
