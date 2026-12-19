<script setup>
import { inject, onMounted, onUnmounted, ref, watch } from 'vue';
import arena from '../assets/opening-arena.webp';
import { OPENING } from '../opening.js';

const emit = defineEmits(['finish']);
const game = inject('game', null);
const stage = ref();
const slashed = ref(false);
const duration = OPENING.duration;
let timer;

const embers = Array.from({ length: 24 }, (_, index) => ({
  '--x': `${(index * 37 + 7) % 100}%`,
  '--y': `${51 + (index * 13) % 49}%`,
  '--drift': `${(index * 29) % 138 - 50}px`,
  '--delay': `${-(index % 7) * 300}ms`,
  '--travel': `${1800 + (index * 241) % 2400}ms`,
  '--size': `${2 + index % 3}px`,
}));

const streaks = Array.from({ length: 8 }, (_, index) => ({
  '--top': `${16 + index * 9}%`,
  '--delay': `${index * 35}ms`,
  '--width': `${18 + (index * 13) % 24}%`,
}));

function finish() {
  clearTimeout(timer);
  emit('finish');
}

function onKey(event) {
  if (event.repeat || (event.key !== 'Enter' && event.key !== 'Escape')) return;
  event.preventDefault();
  finish();
}

if (game) {
  watch(() => game.state.openingPass, value => {
    if (value > 0) slashed.value = true;
  });
}

onMounted(() => {
  if (game && stage.value) game.attachSlot('opening', stage.value);
  timer = setTimeout(finish, duration);
  window.addEventListener('keydown', onKey);
});

onUnmounted(() => {
  clearTimeout(timer);
  window.removeEventListener('keydown', onKey);
});
</script>

<template>
  <main class="opening" :class="{ 'is-slashed': slashed }" aria-labelledby="opening-title" :style="{ '--opening-duration': duration + 'ms' }">
    <img class="opening-arena" :src="arena" alt="" fetchpriority="high">
    <div class="opening-embers" aria-hidden="true">
      <i v-for="(ember, index) in embers" :key="index" :style="ember"></i>
    </div>
    <div class="opening-streaks" aria-hidden="true">
      <i v-for="(streak, index) in streaks" :key="index" :style="streak"></i>
    </div>
    <div class="opening-flash" aria-hidden="true"></div>
    <h1 id="opening-title" class="opening-title">
      <span>Gear</span>
      <span>Bentur</span>
    </h1>
    <div ref="stage" class="opening-stage" aria-hidden="true"></div>
    <button class="opening-skip" type="button" @click="finish">
      Lewati intro <span aria-hidden="true">→</span>
    </button>
  </main>
</template>

<style scoped>
.opening {
  position: fixed;
  z-index: 5;
  inset: 0;
  display: grid;
  place-items: center;
  overflow: hidden;
  isolation: isolate;
  background: radial-gradient(ellipse at 50% 80%, #6a1e11, #140508 65%, #090507);
}

.opening-arena {
  position: absolute;
  z-index: -3;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 63%;
  animation: arena-reveal var(--opening-duration) ease-out both;
}

.opening::before {
  position: absolute;
  z-index: -2;
  inset: 0;
  background: linear-gradient(180deg, #09050822, transparent 45%, #09050810 72%, #090508d9 100%);
  content: "";
}

.opening-embers {
  position: absolute;
  z-index: -1;
  inset: 0;
  pointer-events: none;
}

.opening-embers i {
  position: absolute;
  left: var(--x);
  top: var(--y);
  width: var(--size);
  height: calc(var(--size) * 2);
  border-radius: 50%;
  background: #ffc76f;
  box-shadow: 0 0 9px 2px #ff5803;
  animation: ember-rise var(--travel) var(--delay) linear infinite;
}

.opening-stage {
  position: fixed;
  z-index: 2;
  inset: 0;
  pointer-events: none;
}

.opening-streaks {
  position: absolute;
  z-index: 0;
  inset: 0;
  pointer-events: none;
  opacity: 0;
}

.opening-streaks i {
  position: absolute;
  top: var(--top);
  left: -30%;
  width: var(--width);
  height: 2px;
  background: linear-gradient(90deg, transparent, #ffd58a99 55%, #fff7e0);
  transform: rotate(-8deg);
}

.is-slashed .opening-streaks { opacity: 1; }
.is-slashed .opening-streaks i { animation: streak-whip .42s var(--delay) cubic-bezier(.15, .8, .25, 1) both; }

.opening-flash {
  position: absolute;
  z-index: 0;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(ellipse at 50% 42%, #ffdf9a66, #ff6d1f26 38%, transparent 72%);
}

.is-slashed .opening-flash { animation: slash-flash .58s ease-out both; }

.opening-title {
  position: relative;
  z-index: 1;
  margin-bottom: clamp(28px, 15vh, 160px);
  padding: .04em .38em .08em;
  color: #fff4dc;
  font: italic 900 clamp(5rem, min(16vw, 24vh), 14rem) / .78 var(--headline);
  text-align: center;
  text-transform: uppercase;
  filter: drop-shadow(0 1px 27px #fe521e52);
}

.is-slashed .opening-title {
  animation: title-impact .46s cubic-bezier(.22, 1, .36, 1) both;
}

.opening-title::before {
  position: absolute;
  inset: -6% -8%;
  z-index: 2;
  pointer-events: none;
  background: linear-gradient(112deg, transparent 36%, #fff5cc99 48%, #ffab3a88 53%, transparent 64%);
  opacity: 0;
  transform: translateX(-85%) skewX(-16deg);
  content: "";
}

.is-slashed .opening-title::before {
  animation: title-sheen .52s ease-out both;
}

.opening-title span {
  display: block;
  text-shadow: 0 .025em #964322, -.032em .074em #290707, -.044em .096em #10070b;
  animation: title-arrive .65s cubic-bezier(.19, 1, .22, 1) both;
}

.opening-title span:first-child {
  --entry: -.46em;
  margin-right: .68em;
}

.opening-title span:last-child {
  --entry: .56em;
  margin-top: .01em;
  color: #ffd15a;
  animation-delay: .18s;
}

.opening-title::after {
  display: block;
  width: 73%;
  height: clamp(3px, .035em, 8px);
  margin: .21em auto 0;
  background: linear-gradient(90deg, transparent, #ff7320 17%, #ffe0a0 50%, #ff7320 83%, transparent);
  animation: underline-reveal .55s .33s ease-out both;
  content: "";
}

.opening-skip {
  position: absolute;
  z-index: 3;
  bottom: max(clamp(16px, 5vh, 48px), env(safe-area-inset-bottom));
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 48px;
  padding: 8px 19px;
  overflow: hidden;
  border: 1px solid #ffb26888;
  border-radius: 6px;
  background: #200d0eec;
  color: #fff2df;
  font-weight: 700;
}

.opening-skip span { color: #ffb364; }
.opening-skip:hover { background: #502619; }

.opening-skip::after {
  position: absolute;
  inset: auto 0 0;
  height: 2px;
  background: #ffc66a;
  transform-origin: left;
  animation: opening-time var(--opening-duration) linear both;
  content: "";
}

@keyframes arena-reveal {
  from { transform: scale(1.09); }
  to { transform: scale(1); }
}

@keyframes title-arrive {
  from { opacity: 0; transform: translateX(var(--entry)) scale(1.08); }
  to { opacity: 1; transform: translateX(0) scale(1); }
}

@keyframes underline-reveal {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}

@keyframes opening-time {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}

@keyframes ember-rise {
  0% { opacity: 0; transform: translate(0, 0) rotate(15deg); }
  22% { opacity: .9; }
  100% { opacity: 0; transform: translate(var(--drift), -48vh) rotate(50deg); }
}

@keyframes title-impact {
  0% { transform: scale(1); filter: drop-shadow(0 1px 27px #fe521e52); }
  18% { transform: translate(5px, -3px) scale(1.045); filter: drop-shadow(0 0 42px #ffb84bcc); }
  38% { transform: translate(-4px, 2px) scale(1.02); }
  62% { transform: translate(2px, -1px) scale(1.008); }
  100% { transform: translate(0, 0) scale(1); filter: drop-shadow(0 1px 32px #ff6e2480); }
}

@keyframes title-sheen {
  0% { opacity: 0; transform: translateX(-85%) skewX(-16deg); }
  22% { opacity: .95; }
  100% { opacity: 0; transform: translateX(95%) skewX(-16deg); }
}

@keyframes slash-flash {
  0% { opacity: 0; }
  20% { opacity: .95; }
  100% { opacity: 0; }
}

@keyframes streak-whip {
  0% { opacity: 0; transform: translateX(0) rotate(-8deg); }
  25% { opacity: .85; }
  100% { opacity: 0; transform: translateX(160vw) rotate(-8deg); }
}

@media (orientation: portrait) {
  .opening-title { font-size: clamp(4.35rem, 25vw, 8rem); }
}

@media (prefers-reduced-motion: reduce) {
  .opening-embers, .opening-stage, .opening-streaks, .opening-flash { display: none; }
  .opening-arena, .opening-title, .opening-title::before, .opening-title span, .opening-title::after, .opening-skip::after { animation: none; }
}

:global(.calm .opening-embers),
:global(.calm .opening-stage),
:global(.calm .opening-streaks),
:global(.calm .opening-flash) { display: none; }
</style>
