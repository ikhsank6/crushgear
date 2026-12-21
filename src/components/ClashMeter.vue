<script setup>
import { computed } from 'vue';

const props = defineProps({ gamepad: Boolean, hud: { type: Object, required: true } });
const emit = defineEmits(['press']);
// Gunakan tekanan dari simulasi, termasuk bonus level. Di LAN, kiri selalu pemain lokal.
const power = computed(() => props.hud.clashPower ?? 0);
const split = computed(() => 50 + Math.max(-46, Math.min(46, power.value * 4.6)) + '%');
const bonus = computed(() => Math.round((power.value - props.hud.playerTaps + props.hud.rivalTaps) * 10) / 10);
const extra = computed(() => '+' + Math.abs(bonus.value).toLocaleString('id-ID'));
const status = computed(() => power.value > 0 ? 'Unggul' : power.value < 0 ? 'Terdesak' : 'Imbang');

function tap(event) {
  // Pointer dihitung saat jari turun. Klik dari keyboard dan pembaca layar tetap diterima.
  if (event.button !== 0 || (event.type === 'click' && event.detail !== 0)) return;
  event.preventDefault();
  emit('press');
}
</script>

<template>
  <button
    type="button" class="clash-panel clash-action" aria-describedby="clash-state"
    :aria-label="gamepad ? 'Adu kuat, tekan lingkaran berulang kali' : 'Adu kuat, ketuk atau tekan Spasi berulang kali'"
    @pointerdown="tap" @click="tap"
  >
    <span class="clash-board">
      <span class="clash-score">
        <span class="clash-you">
          Kamu <b :key="hud.playerTaps">{{ hud.playerTaps }}</b>
          <small v-if="bonus > 0" title="Bonus level serangan">{{ extra }}</small>
        </span>
        <strong>Ketuk cepat! <kbd :class="{ pad: gamepad }">{{ gamepad ? '○' : 'Spasi' }}</kbd></strong>
        <span class="clash-foe">
          <small v-if="bonus < 0" title="Bonus level serangan">{{ extra }}</small>
          <b :key="hud.rivalTaps">{{ hud.rivalTaps }}</b> Lawan
        </span>
      </span>
      <span class="duel-bar" aria-hidden="true">
        <span class="fill" :style="{ width: split }"></span>
        <span class="shine"></span>
        <span class="flare" :style="{ left: split }"><i :key="hud.playerTaps"></i></span>
      </span>
      <span class="clash-clock" aria-hidden="true">
        <i :style="{ transform: 'scaleX(' + (1 - hud.progress / 100) + ')' }"></i>
      </span>
      <span id="clash-state" role="status" :class="{ lead: power > 0, behind: power < 0 }">{{ status }}</span>
    </span>
    <span v-for="end in ['left', 'right']" :key="end" :class="['clash-pad', end]" aria-hidden="true">
      <span class="pad-face">
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round">
          <path d="M12 18a9 9 0 1 1 16 0M5 12l-3-1m8-8L8 1m23 3 2-2m2 11 5-1"/>
          <path d="M15 25V13a4 4 0 0 1 8 0v7l12 2c5 1 7 4 6 10l-3 12H19L7 30c-3-4 1-8 5-6l3 1Z" fill="currentColor" stroke-linejoin="round"/>
        </svg>
      </span>
      <i v-if="hud.playerTaps" :key="hud.playerTaps"></i>
    </span>
  </button>
</template>

<style scoped>
.clash-panel {
  --size: clamp(72px, min(11.6vw, 17dvh), 122px);
  --blue: #56e9ff;
  --red: #ff7563;
  --rail: clamp(16px, 3.1dvh, 28px);
  position: absolute;
  bottom: max(3.2dvh, env(safe-area-inset-bottom), 12px);
  left: 50%;
  translate: -50% 0;
  width: min(1080px, 94% - 2 * max(env(safe-area-inset-left), env(safe-area-inset-right)));
  min-height: var(--size);
  padding: 0 calc(var(--size) * .64);
  border: 0;
  background: none;
  z-index: 2;
  isolation: isolate;
  text-transform: uppercase;
  color: white;
  font: italic 900 clamp(17px, 2.1vw, 28px)/1 var(--headline);
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
  filter: drop-shadow(0 4px 2px #040719a8);
}
.clash-panel * { pointer-events: none; }
.clash-board {
  position: relative;
  display: block;
  padding: .27em 0 .4em;
  border-block: 2px solid #ffe3a0;
  background: linear-gradient(90deg,#063778 0%, #0b1231 33% 67%,#781a30 100%);
  box-shadow: inset 0 0 12px #050615, 0 0 0 3px #12121e;
}
.clash-score {
  display: grid;
  align-items: center;
  grid-template-columns: 1fr auto 1fr;
  margin: 0 calc(var(--size) * .5) .26em;
  gap: 6px;
  text-shadow: 1px 2px 0 #030723;
  white-space: nowrap;
}
.clash-score strong { font: inherit; letter-spacing: .025em; }
.clash-score kbd { vertical-align: .2em; font-size: .54em; background: #ffe488; color: #241401; text-shadow: none; border-color: #e0a333; }
.clash-score kbd.pad { font-size: .83em; line-height: .94; vertical-align: .05em; }
.clash-you, .clash-foe { display: flex; align-items: center; gap: .38em; font-size: .77em; color: var(--blue); }
.clash-foe { justify-content: flex-end; color: #ff9587; }
.clash-score small { color: #ffdb74; font-size: .94em; }
.clash-score b { font: italic 900 1.5em/.93 var(--headline); color: #fff; animation: pop .15s ease-out; }
.duel-bar {
  position: relative;
  display: block;
  height: var(--rail);
  border-block: 2px solid #fff6d7;
  background: linear-gradient(#fb7159,#ff3722 42%,#c40e35 65%,#ff5d48);
  box-shadow: 0 0 0 2px #090c1e, 0 0 0 4px #db9344;
}
.fill, .shine, .flare, .flare::before, .flare i { position: absolute; inset: 0; }
.fill {
  background: linear-gradient(#6bffff,#00caff 42%,#0073ed 65%,#26cdff);
  transition: width 65ms linear;
}
.shine { background: repeating-linear-gradient(105deg,transparent 0 18px,#140b3436 18px 21px); }
.shine::after { content: ''; position: absolute; left: 50%; top: -5px; bottom: -5px; width: 2px; background: #fff9; }
.flare {
  right: auto; top: 50%; translate: -50% -50%;
  width: min(23%, 138px); height: calc(var(--rail) * 1.83);
  transition: left 65ms linear;
  background: radial-gradient(ellipse, white 12%, #faffffc7 30%, transparent 70%);
  filter: drop-shadow(-6px 0 5px #13edff) drop-shadow(6px 0 4px #ff6a24);
}
.flare::before, .flare i {
  content: ''; background: white;
  clip-path: polygon(0 52%,39% 43%,28% 21%,46% 38%,51% 1%,54% 40%,80% 17%,61% 43%,100% 48%,60% 57%,79% 78%,54% 63%,49% 98%,45% 63%,25% 83%,39% 56%);
}
.flare i { animation: burst .19s ease-out both; }
.clash-clock { display: block; margin: .37em 6% 0; height: 4px; background: #040820; }
.clash-clock i { display: block; height: 100%; background: #ffcf58; }
#clash-state {
  position: absolute; top: 100%; left: 50%; translate: -50% 0;
  font-size: .63em; padding: .18em 1.5em .35em; background: #0b1231; color: #ffe488;
  clip-path: polygon(0 0,100% 0,88% 100%,12% 100%); letter-spacing: .05em;
}
#clash-state.lead { color: var(--blue); }
#clash-state.behind { color: #ffa998; }
.clash-pad {
  position: absolute; top: 50%; translate: 0 -50%;
  width: var(--size); aspect-ratio: 1; display: grid; place-items: center;
  border-radius: 50%;
  background: linear-gradient(140deg,#fffada,#af7b36 34%,#fff8c7 47%,#754219 83%);
  box-shadow: 0 0 0 3px #080d25, 0 0 15px var(--color), 0 4px 0 #061537;
}
.left { left: 0; --color: var(--blue); }
.right { right: 0; --color: var(--red); }
.pad-face {
  display: grid; place-items: center;
  width: 88%; aspect-ratio: 1;
  background: radial-gradient(circle at 45% 33%, #fff4b9, #ffc845 46%, #f37a0b 75%);
  border: 4px solid #14192b; border-radius: 50%; color: #261508;
  box-shadow: inset 0 3px 0 #fffaba, inset 0 -5px 0 #a83b09;
}
.pad-face svg { width: 62%; translate: 2% -5%; }
.left svg { scale: -1 1; translate: -2% -5%; }
.clash-panel:active .pad-face { transform: scale(.91); }
.clash-pad i { position: absolute; inset: 4%; border: 3px solid white; border-radius: 50%; animation: burst .18s ease-out both; }
@keyframes burst { from { scale: .9; opacity: 1; } to { scale: 1.4; opacity: 0; } }
@keyframes pop { from { scale: 1.32; } to { scale: 1; } }
@media (pointer: coarse) { kbd:not(.pad) { display: none; } }
@media (max-height: 480px) {
  .clash-panel { bottom: max(16px, env(safe-area-inset-bottom)); }
}
@media (max-width: 530px) {
  .clash-panel { --size: 60px; --rail: 15px; font-size: 15px; }
  .clash-score { margin-inline: 26px; gap: 2px; }
  .clash-score kbd { display: none; }
  .clash-you, .clash-foe { gap: .2em; }
}
@media (max-width: 375px) {
  .clash-panel { --size: 52px; font-size: 13px; }
  .clash-score { margin-inline: 22px; }
}
@media (prefers-reduced-motion: reduce) {
  .clash-panel * { animation: none; transition: none; }
  .clash-pad i { display: none; }
}
</style>
