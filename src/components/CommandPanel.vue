<script setup>
import { computed } from 'vue';
import { COST } from '../command-duel.js';

const props = defineProps({ gamepad: Boolean, hud: { type: Object, required: true } });
defineEmits(['command']);
const names = { dash: 'Dash', spin: 'Spin', guard: 'Tahan', evade: 'Hindar', special: 'Jurus' };
const moveLabel = (action, level) => level ? names[action] + ' Lv.' + level : names[action];
const threat = computed(() => {
  const { rivalAction, rivalLevel, defending } = props.hud;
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
    <div class="command-deck" :class="{ defending: hud.defending }">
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
      <button class="burst" :disabled="!hud.jurusReady" @click="$emit('command', 'special')">
        <kbd>{{ gamepad ? 'R1' : 'E' }}</kbd>Jurus<small>{{ hud.jurusReady ? 'Siap!' : hud.meter + '%' }}</small>
      </button>
    </div>
  </template>
  <div v-else-if="hud.stage === 'clash'" class="clash-panel">
    <button :disabled="hud.pressed" @click="$emit('command', 'press')">
      <strong>{{ !hud.pressed ? 'Adu kuat!' : hud.accuracy >= 0.8 ? 'Sempurna!' : hud.accuracy >= 0.45 ? 'Bagus!' : 'Meleset!' }}</strong>
      <span class="timing" :style="{ '--zone': hud.zone + '%' }"><i :style="{ left: (hud.pressed ? hud.pressAt : hud.progress) + '%' }"></i></span>
      <span v-if="!hud.pressed">Ketuk atau tekan <kbd>{{ gamepad ? '○' : 'Spasi' }}</kbd> di zona hijau</span>
    </button>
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
.command-deck button, .clash-panel button {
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
.clash-panel button { flex-direction: column; padding: 10px 26px; gap: 9px; font-size: clamp(16px,1.5vw,22px); border-color: var(--gold); }
.clash-panel button:disabled { opacity: 1; }
.timing { width: 100%; height: 16px; position: relative; background: linear-gradient(90deg,#111632 calc(70% - var(--zone)),#a6e63a calc(70% - var(--zone)) min(100%,70% + var(--zone)),#111632 min(100%,70% + var(--zone))); }
.timing i { position: absolute; top: -4px; bottom: -4px; width: 5px; background: white; box-shadow: 0 0 5px black; }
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
