<script setup>
import { computed } from 'vue';
import { COST } from '../command-duel.js';

const props = defineProps({ gamepad: Boolean, hud: { type: Object, required: true } });
const emit = defineEmits(['command']);
function pressClash(event) {
  // Sentuhan dan mouse dihitung saat pointerdown; click susulannya jangan dihitung lagi.
  if (event.type === 'click' && event.detail) return;
  event.preventDefault();
  emit('command', 'press');
}
const clashTone = computed(() => {
  const power = props.hud.clashPower ?? 0;
  return power > 0 ? 'lead' : power < 0 ? 'behind' : 'even';
});
const clashLabel = computed(() => {
  const power = props.hud.clashPower ?? 0;
  return power > 0 ? 'Unggul!' : power < 0 ? 'Terdesak!' : 'Imbang!';
});
const names = { dash: 'Dash', spin: 'Spin', guard: 'Tahan', evade: 'Hindar', special: 'Jurus' };
const moveLabel = (action, level) => level ? names[action] + ' Lv.' + level : names[action];
const threat = computed(() => {
  const { rivalAction, rivalLevel, defending } = props.hud;
  if (props.hud.waiting) return defending ? 'Lawan memilih serangan' : 'Menunggu balasan lawan';
  if (!defending) return props.hud.selected === 'spin' ? 'Spin • Pilih level' : 'Pilih gerakan & level';
  if (rivalAction === 'special') return 'Jurus lawan • Tahan!';
  return names[rivalAction] + ' Lv.' + rivalLevel + (rivalAction === 'dash' ? ' • Hindar atau balas!' : ' • Tahan atau balas!');
});
</script>

<template>
  <template v-if="hud.stage === 'choose'">
    <div class="duel-divider" :class="{ threat: hud.defending }">
      <span class="cue" role="status">{{ threat }}</span>
      <b :key="hud.countdown">{{ hud.countdown }}</b>
      <i :style="{ transform: 'scaleX(' + (1 - hud.progress / 100) + ')' }"></i>
    </div>
    <div v-if="!hud.waiting" class="command-deck" :class="{ defending: hud.defending }">
      <div v-if="hud.defending" class="defenses">
        <button @click="$emit('command', 'guard')"><kbd>←</kbd>Tahan</button>
        <button :disabled="hud.rivalAction === 'special'" @click="$emit('command', 'evade')"><kbd>→</kbd>Hindar</button>
      </div>
      <template v-if="hud.rivalAction !== 'special'">
        <div class="moves">
          <button v-for="action in ['dash','spin']" :key="action" :aria-pressed="hud.selected === action" @click="$emit('command', action)">
            <kbd>{{ action === 'dash' ? '↑' : '↓' }}</kbd>{{ names[action] }}
          </button>
        </div>
        <div class="powers">
          <button v-for="(cost,i) in COST" :key="cost" :disabled="cost > hud.energy" @click="$emit('command', i+1)">
            <span><b v-if="gamepad">{{ ['○','×','□','△'][i] }}</b> Lv.{{ i+1 }}</span><small>{{ cost ? cost + ' TP' : 'Gratis' }}</small>
          </button>
        </div>
      </template>
      <button class="burst" :disabled="!hud.jurusReady || (hud.turn != null && hud.rivalAction === 'special')" @click="$emit('command', 'special')">
        <kbd>{{ gamepad ? 'R1' : 'E' }}</kbd>Jurus<small>{{ hud.jurusReady ? 'Siap!' : hud.meter + '%' }}</small>
      </button>
    </div>
  </template>
  <div v-else-if="hud.stage === 'clash'" class="clash-panel" :class="clashTone">
    <div class="clash-score" role="status">
      <span class="clash-you">Kamu <b>{{ hud.playerTaps ?? 0 }}</b></span>
      <strong>{{ clashLabel }}</strong>
      <span class="clash-foe"><b>{{ hud.rivalTaps ?? 0 }}</b> Lawan</span>
    </div>
    <button
      type="button" class="clash-action"
      :aria-label="gamepad ? 'Tekan O terus-menerus untuk adu kuat' : 'Tekan terus untuk adu kuat'"
      @pointerdown="pressClash" @click="pressClash"
    >
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
        <path d="M9 11V5a2 2 0 1 1 4 0v5h1.2a2 2 0 0 1 2 1.8l.4 4.2a4 4 0 0 1-4 4.4H10a4 4 0 0 1-3.3-1.8L4 14.5a1.5 1.5 0 0 1 2.4-1.8L9 15v-4z" fill="currentColor" />
      </svg>
      <span>Tekan Terus!</span>
      <kbd>{{ gamepad ? '○' : 'Spasi' }}</kbd>
    </button>
    <p class="clash-hint">Adu kuat! Ketuk secepat mungkin sampai lawan kalah</p>
  </div>
  <div v-else-if="hud.stage === 'rush' || hud.stage === 'recover'" class="strike-caption" :class="{ hurt: hud.stage === 'recover' && hud.loser === 'player' && hud.damage }">
    <template v-if="hud.stage === 'rush'">
      {{ [moveLabel(hud.playerAction, hud.playerLevel), moveLabel(hud.rivalAction, hud.rivalLevel)].filter(Boolean).join(' × ') }}
    </template>
    <template v-else>{{ hud.result }} <span v-if="hud.damage">−{{ hud.damage }} HP</span></template>
  </div>
</template>

<style>
.komando .nameplate { position: relative; gap: 4px; }
.komando .wins { position: absolute; right: 22px; top: 10px; }
.komando .fighter-rival .wins { right: auto; left: 22px; }
.komando .nameplate strong { font-size: clamp(1rem, 2.3vw, 1.8rem); }
.komando .nameplate p { padding-right: 32px; }
.komando .fighter-rival .nameplate p { padding: 0 0 0 32px; }
.komando .portrait { width: clamp(54px, 7vw, 92px); }
.duel-gauges { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 8px; font: 700 clamp(11px,1.2vw,15px)/1 var(--headline); font-variant-numeric: tabular-nums; }
.duel-gauges span { display: flex; align-items: center; gap: 4px; }
.duel-gauges .HP { grid-column: 1/-1; --bar: #88f464; }
.duel-gauges .TP { --bar: #ffc353; }
.duel-gauges .BT { --bar: #68ddff; }
.duel-gauges b { color: var(--bar); }
.duel-gauges i { flex: 1; height: 7px; background: var(--well); transform: skew(-14deg); overflow: hidden; }
.duel-gauges .HP i { height: 12px; }
.duel-gauges em { background: var(--bar); display: block; height: 100%; transform-origin: left; transition: transform .25s; }
.duel-gauges strong { font: inherit !important; min-width: 1.45em; text-align: right; }
.fighter-rival .duel-gauges em { transform-origin: right; }
.fighter-rival .duel-gauges span { flex-direction: row-reverse; }
.duel-divider { --accent: var(--player); position: absolute; top: 50%; width: 100%; height: 3px; background: linear-gradient(90deg, var(--player), white, var(--rival)); box-shadow: 0 0 10px #65c5ff; text-align: center; pointer-events: none; }
.duel-divider.threat { --accent: var(--rival); }
.duel-divider .cue, .strike-caption, .clash-panel strong {
  font: italic 900 clamp(20px, 2.5vw, 34px)/1 var(--headline); text-transform: uppercase;
}
.duel-divider .cue, .duel-divider b { position: relative; z-index: 1; }
.duel-divider .cue, .strike-caption {
  display: inline-block; color: white; background: linear-gradient(110deg,#111636,#222b65);
  transform: translateY(-50%); border-block: 2px solid var(--accent);
  padding: .28em 1.35em .35em; clip-path: polygon(4% 0,100% 0,96% 100%,0 100%);
}
.duel-divider b { position: absolute; right: 6%; top: 0; transform: translateY(-53%); font: italic 900 clamp(48px,8vw,88px)/1 var(--headline); text-shadow: 4px 4px var(--accent), 8px 8px var(--ink); }
.duel-divider i { position: absolute; left: 0; right: 0; top: 4px; height: 4px; background: var(--accent); transform-origin: left; }
.command-deck, .clash-panel, .strike-caption { position: absolute; left: 50%; bottom: max(2.5vh, env(safe-area-inset-bottom)); translate: -50% 0; }
.command-deck, .command-deck > div { display: flex; justify-content: center; gap: clamp(4px,.65vw,10px); }
.command-deck { width: 96%; align-items: stretch; }
.command-deck button {
  background: linear-gradient(150deg,#33407b,#131936); border: 2px solid #647abd; border-radius: 8px; box-shadow: 0 4px 0 #080c26;
  font: italic 900 clamp(17px,2vw,27px)/1 var(--headline); text-transform: uppercase; white-space: nowrap;
  min-height: clamp(46px,8.4vh,70px); display: flex; align-items: center; justify-content: center; gap: 5px; padding: 4px clamp(8px,1.2vw,24px);
}
.command-deck button[aria-pressed=true], .command-deck .burst:enabled { background: var(--lime); color: var(--lime-ink); border-color: #e5ff9c; box-shadow: 0 4px 0 #5e8c20; }
.command-deck button:active { transform: translateY(2px); }
.command-deck .powers button { flex-direction: column; border-color: var(--player); min-width: 5.5vw; }
.command-deck .defenses button { background: #742c50; border-color: var(--rival); }
.command-deck small { font: 700 clamp(10px,1vw,13px)/1 "Space Grotesk Variable",sans-serif; }
.command-deck button:disabled { cursor: default; opacity: .64; }
.clash-panel {
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: min(92vw, 420px);
}
.clash-score {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 6px 16px;
  border-radius: 999px;
  border: 2px solid rgba(255, 255, 255, .25);
  background: rgba(11, 13, 38, .86);
  font: 700 clamp(12px, 1.5vw, 15px)/1 "Space Grotesk Variable", sans-serif;
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
}
.clash-score strong {
  font: italic 900 clamp(18px, 2.2vw, 24px)/1 var(--headline);
  color: var(--gold);
}
.clash-panel.lead .clash-score strong { color: var(--lime); }
.clash-panel.behind .clash-score strong { color: var(--rival); }
.clash-you b { color: var(--lime); font-size: 1.2em; margin-left: 4px; }
.clash-foe b { color: var(--rival); font-size: 1.2em; margin-right: 4px; }
.clash-hint {
  margin: 0;
  font: 700 clamp(11px, 1.3vw, 13px)/1.1 "Space Grotesk Variable", sans-serif;
  color: rgba(255, 255, 255, .92);
  text-shadow: 0 2px 6px rgba(0, 0, 0, .85);
}
.clash-action {
  --btn: var(--gold);
  --lip: #9d750e;
  width: clamp(112px, 29vh, 160px);
  aspect-ratio: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 8px;
  border-radius: 50%;
  border: 4px solid #fff3c0;
  background: var(--btn);
  color: var(--ink);
  box-shadow: 0 6px 0 var(--lip), 0 0 26px color-mix(in srgb, var(--btn) 60%, transparent);
  font: italic 900 clamp(20px, 2.6vw, 28px)/.95 var(--headline);
  text-transform: uppercase;
  text-align: center;
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  animation: clash-pulse .42s ease-in-out infinite alternate;
}
.clash-panel.lead .clash-action { --btn: var(--lime); --lip: #5e8c20; border-color: #e5ff9c; }
.clash-panel.behind .clash-action { --btn: var(--rival); --lip: #8a231c; border-color: #ffb3ad; color: white; }
.clash-action:active { transform: translateY(4px) scale(.98); box-shadow: 0 2px 0 var(--lip); }
.clash-action kbd {
  font: 700 12px/1 "Space Grotesk Variable", sans-serif;
  padding: 3px 7px;
  background: rgba(11, 13, 38, .22);
  color: inherit;
  border-radius: 5px;
}
@keyframes clash-pulse {
  from { transform: scale(1); }
  to { transform: scale(1.035); }
}
@media (hover: none) and (pointer: coarse) {
  .clash-action kbd { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .clash-action { animation: none; }
}
.strike-caption { --accent: var(--lime); bottom: 6%; white-space: nowrap; pointer-events: none; }
.strike-caption.hurt { --accent: var(--rival); }
.strike-caption span { margin-left: .3em; color: var(--accent); }
@media (max-width: 980px), (max-height: 510px) {
  .komando .portrait { width: 50px; }
  .komando .pause { width: 33px; height: 34px; min-height: 0; padding: 3px; }
  .komando .fighter-player .nameplate { padding-right: 20px; }
  .komando .fighter-rival .nameplate { padding-left: 20px; }
  .komando .hud { top: 5px; gap: 4px; grid-template-columns: 34px 1fr auto 1fr; }
  .komando .scoreboard { min-width: 65px; padding: 4px 12px; }
  .komando .scoreboard time { font-size: 24px; }
  .komando .wins, .komando .fighter-element { display: none; }
  .komando .nameplate { padding: 3px 13px; gap: 1px; }
  .komando .nameplate p, .komando .fighter-rival .nameplate p { padding: 0; }
  .komando .nameplate strong { font-size: 16px; }
  .komando .duel-gauges { font-size: 11px; }
  .duel-gauges .HP i { height: 8px; }
  .command-deck button { padding: 4px 8px; font-size: 17px; gap: 3px; min-height: 43px; }
  .command-deck .powers button { min-width: 48px; }
  .command-deck .burst { flex-direction: column; }
  .command-deck .burst kbd { display: none; }
  .duel-divider .cue { font-size: 19px; }
}
@media (max-width: 740px) {
  .command-deck button { flex-direction: column; font-size: 15px; padding: 3px 6px; }
  .command-deck kbd { font-size: 9px; padding: 0 3px; }
  .komando .portrait { display: none; }
  .komando .nameplate { margin: 0; }
}
@media (max-width: 530px) {
  .command-deck { flex-wrap: wrap; }
  .komando .identity, .komando .duel-gauges strong { display: none; }
  .duel-divider .cue { font-size: 15px; }
  .duel-divider b { right: 2%; }
}
</style>
