<script setup>
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue';
import { ROUND_SECONDS, gears } from '../config.js';
import { spirits } from '../jurus.js';
import { pilots } from '../pilots.js';
import GameIcon from './GameIcon.vue';
import { announcement } from '../hud.js';
import CommandPanel from './CommandPanel.vue';
import { COMMAND_SECONDS } from '../command-duel.js';
import JurusCutin from './JurusCutin.vue';

const game = inject('game');
const { state, pointer, lan } = game;
const waiting = computed(() => state.names && state.paused && !lan.state.mine);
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
  kind: spirits[id].kind,
  hp: index ? hud.value?.rivalHp : hud.value?.playerHp,
  tp: index ? hud.value?.rivalEnergy : hud.value?.energy,
  meter: (index ? hud.value?.rivalMeter : hud.value?.meter) ?? 0,
  side: index ? 'rival' : 'player',
  tag: state.names ? 'P' + (index ? 2 - lan.state.index : 1 + lan.state.index) : index ? 'CPU' : 'P1',
  playerName: state.names?.[index],
  image: state.thumbnails[id],
  pilotName: pilots[id]?.name ?? '',
  pilotPortrait: pilots[id]?.portrait ?? state.thumbnails[id],
  wins: (index ? hud.value?.rivalScore : hud.value?.playerScore) ?? 0,
  nameId: index ? 'hud-rival-name' : 'hud-player-name',
})));

// Aba-aba "Mulai!" hanya tampil sebentar setelah hitung mundur habis.
const started = ref(false);
let startTimer;
watch(() => hud.value?.phase, (phase, previous) => {
  clearTimeout(startTimer);
  started.value = !hud.value?.stage && phase === 'live' && previous === 'countdown';
  if (started.value) startTimer = setTimeout(() => { started.value = false; }, 800);
});
const banner = computed(() => (state.result || state.intro ? null : announcement(hud.value, started.value)));
const mine = computed(() => spirits[state.pair?.[0]] ?? spirits.lincah);
const winner = computed(() => fighters.value[state.result?.tone === 'loss' ? 1 : 0]);
// Serpihan kertas saat menang. Posisi dan temponya tetap, jadi tidak perlu acak ulang.
const confetti = Array.from({ length: 36 }, (_, i) => ({
  '--x': (i * 37) % 100,
  '--d': -((i * 0.41) % 3.2) + 's',
  '--t': 2.6 + (i % 5) * 0.35 + 's',
  '--c': ['var(--lime)', 'var(--gold)', 'var(--player)', '#fff'][i % 4],
}));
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
  <main id="battle" class="battle" :class="{ komando: hud?.stage }" :style="{ '--p1': fighters[0]?.color, '--p2': fighters[1]?.color }" @contextmenu.prevent :hidden="state.screen !== 'duel'" aria-label="Arena duel">
    <div id="battle-slot" ref="slot" class="battle-canvas" aria-hidden="true"></div>
    <header class="hud" :class="{ cinema: hud?.cutinSide }">
      <section v-for="fighter in fighters" :key="fighter.side" class="fighter" :class="'fighter-' + fighter.side" :style="{ '--gear': fighter.color }" :aria-label="'Gear ' + fighter.tag">
        <span class="portrait" :class="{ ready: fighter.meter >= 100 }"><img class="pilot-avatar" :src="fighter.pilotPortrait" :alt="fighter.pilotName"></span>
        <div class="nameplate">
          <p>
            <span class="identity">{{ fighter.tag }}</span><strong :id="fighter.nameId">{{ fighter.playerName || fighter.name }}</strong>
            <GameIcon class="fighter-element" :name="fighter.kind" />
          </p>
          <span class="wins" role="img" :aria-label="'Menang ' + fighter.wins + ' dari 2 ronde'">
            <i v-for="round in 2" :key="round" :class="{ won: round <= fighter.wins }"></i>
          </span>
          <div v-if="hud?.stage" class="duel-gauges">
            <span v-for="(value, stat) in { HP: fighter.hp, TP: fighter.tp, BT: fighter.meter }" :key="stat" :class="stat">
              <b>{{ stat }}</b><i><em :style="scale(value)"></em></i><strong>{{ value }}</strong>
            </span>
          </div>
          <span v-else class="jurus-line">
            <span
              class="jurus-meter" :class="{ ready: fighter.meter >= 100 }"
              :aria-label="fighter.side === 'rival' ? 'Meter jurus lawan' : 'Meter jurusmu'"
            >
              <span :id="fighter.side === 'rival' ? 'rival-jurus-bar' : 'player-jurus-bar'" :style="scale(fighter.meter)"></span>
            </span>
            <b class="jurus-value" :class="{ ready: fighter.meter >= 100 }" aria-hidden="true">{{ fighter.meter >= 100 ? 'Siap' : Math.floor(fighter.meter) + '%' }}</b>
          </span>
        </div>
      </section>
      <div class="scoreboard">
        <span id="round-number" class="round-label">Ronde {{ hud?.round ?? 1 }}</span>
        <time id="timer">{{ hud?.seconds ?? ROUND_SECONDS }}</time>
        <span class="timebar" :class="{ low: (hud?.seconds ?? ROUND_SECONDS) <= 10 }" aria-hidden="true">
          <span :style="scale((hud?.seconds ?? ROUND_SECONDS) / (hud?.stage ? COMMAND_SECONDS : ROUND_SECONDS) * 100)"></span>
        </span>
        <strong id="round-score" class="sr-only">{{ hud?.playerScore ?? 0 }} : {{ hud?.rivalScore ?? 0 }}</strong>
        <span id="wall-warning" class="wall-warning" role="status">{{ hud?.weakWall ? 'Dinding melemah' : '' }}</span>
      </div>
      <button id="pause" ref="pauseButton" class="icon-button pause" type="button" aria-label="Jeda" title="Jeda (Esc)" :disabled="state.paused || Boolean(state.result)" @click="game.setPause(true)">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 4h3l-2 16H6zM16 4h3l-2 16h-3z" fill="currentColor" /></svg>
      </button>
    </header>

    <JurusCutin :command="Boolean(hud?.stage)" :side="hud?.cutinSide" :id="hud?.cutinId" :rival-id="hud?.cutinSide === 'rival' ? state.pair?.[0] : state.pair?.[1]" :phase="hud?.cutinPhase" :flash="state.flash" :calm="state.settings.reducedMotion" />

    <CommandPanel :gamepad="state.gamepad" v-if="hud?.stage && hud.phase === 'live' && !state.result" :hud="hud" @command="game.sendCommand" />
    <div :hidden="!!hud?.stage" class="controls" :class="hud?.cutinSide ? 'cinema-' + hud.cutinSide : null">
      <div
        id="joystick" ref="joystick" class="joystick" aria-label="Joystick sudut luncur dan senggol"
        @pointerdown="pointer.stickDown" @pointermove="pointer.stickMove" @lostpointercapture="pointer.stickLost"
      ><span ref="stick"></span></div>
      <div class="actions">
        <button
          id="touch-boost" ref="boost" class="action boost" type="button" tabindex="-1" aria-keyshortcuts="Space"
          :style="{ '--charge': hud?.energy ?? 100 }"
          @pointerdown="pointer.boostDown" @lostpointercapture="pointer.boostLost"
        ><GameIcon name="boost" /><span>Dorong</span><kbd>Spasi</kbd></button>
        <button
          id="touch-jurus" ref="jurus" class="action ultimate" :class="{ ready: hud?.jurusReady }" type="button" tabindex="-1"
          aria-keyshortcuts="E" :aria-disabled="!hud?.jurusReady" :style="{ '--charge': hud?.meter ?? 0 }"
          @pointerdown="pointer.jurusDown" @lostpointercapture="pointer.jurusLost"
        ><GameIcon :name="mine.kind" /><span>{{ hud?.jurusReady ? 'Jurus!' : (hud?.meter ?? 0) + '%' }}</span><kbd>E</kbd></button>
      </div>
    </div>

    <div id="round-banner" class="announce" :class="banner?.tone" role="status" :hidden="!banner">
      <div :key="banner?.key" class="announce-band">
        <strong>{{ banner?.title }}</strong>
        <span v-if="banner?.subtitle">{{ banner.subtitle }} <span v-if="banner.tone === 'count' && !hud?.stage" class="keys"><kbd>A</kbd><kbd>D</kbd></span></span>
      </div>
    </div>

    <button :key="state.matchSerial" ref="versus" type="button" class="versus" :hidden="!state.intro" aria-label="Lewati perkenalan duel" @click="game.skipIntro()">
      <span v-for="fighter in fighters" :key="fighter.side" class="versus-side" :class="'versus-' + fighter.side" :style="{ '--gear': fighter.color }">
        <span class="identity">{{ fighter.tag }}</span>
        <img :src="fighter.image" alt="">
        <strong>{{ fighter.name }}</strong>
        <small v-if="fighter.playerName">{{ fighter.playerName }}</small>
        <small>{{ fighter.jurus }}</small>
      </span>
      <span class="versus-mark">VS</span>
    </button>

    <section id="pause-panel" class="screen-overlay" :hidden="!state.paused" aria-label="Permainan dijeda">
      <div class="overlay-card">
        <h2>Jeda</h2>
        <p id="pause-tip">{{ state.portrait ? 'Putar perangkat ke posisi lanskap untuk melanjutkan duel.' : waiting ? 'Lawan menjeda duel. Menunggu lawan melanjutkan.' : 'Lanjutkan saat kamu siap.' }}</p>
        <div class="overlay-actions stacked">
          <button id="resume" ref="resume" class="plate primary" type="button" :disabled="state.portrait || Boolean(waiting)" @click="game.setPause(false)">Lanjutkan</button>
          <button id="quit" ref="quit" class="plate secondary" type="button" @click="game.goGarage()">Ganti gear</button>
        </div>
      </div>
    </section>

    <section id="result-panel" class="screen-overlay result" :class="state.result?.tone" :hidden="!state.result" aria-label="Hasil pertandingan">
      <div class="result-rays" aria-hidden="true"></div>
      <div v-if="state.result?.tone === 'win' && !state.settings.reducedMotion" class="confetti" aria-hidden="true">
        <i v-for="(piece, index) in confetti" :key="index" :style="piece"></i>
      </div>
      <div class="result-screen">
        <div v-if="winner" class="result-hero" :style="{ '--gear': winner.color }">
          <img class="result-gear" :src="winner.image" alt="">
          <p class="result-owner"><span class="identity" :class="winner.side">{{ winner.tag }}</span>{{ winner.playerName || winner.name }}</p>
        </div>
        <div class="result-body">
          <h2 id="outcome">{{ state.result?.outcome }}</h2>
          <div class="result-line">
            <template v-for="(fighter, index) in fighters" :key="fighter.side">
              <strong v-if="index" id="final-score" class="final-score">{{ state.result?.score }}</strong>
              <p class="result-side" :class="'side-' + fighter.side" :style="{ '--gear': fighter.color }">
                <img :src="fighter.image" alt=""><span>{{ fighter.playerName || names[index] }}</span>
              </p>
            </template>
          </div>
          <p v-if="state.names && lan.state.error" role="status">{{ lan.state.error }}</p>
          <p id="final-reason">{{ state.result?.reason }}</p>
          <p id="save-status" class="status" :class="{ error: state.save.error }" role="status">{{ state.save.message }}</p>
          <button id="retry-match" class="text-button" type="button" :hidden="!state.save.retry" @click="game.retryMatch()">Coba simpan lagi</button>
          <div class="overlay-actions">
            <button id="rematch" ref="rematch" class="plate primary play" type="button" :disabled="lan.state.ready || Boolean(state.names && !lan.state.playing)" @click="state.names ? lan.ready() : game.startMatch(true)">{{ lan.state.ready ? 'Menunggu lawan' : 'Main lagi' }}</button>
            <button id="change-gear" class="plate secondary" type="button" @click="game.goGarage()">Ganti gear</button>
          </div>
        </div>
      </div>
    </section>
  </main>
</template>
