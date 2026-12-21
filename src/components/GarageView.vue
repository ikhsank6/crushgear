<script setup>
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue';
import { gearIds, gears, levels } from '../config.js';
import { stepGear } from '../hud.js';
import { spirits } from '../jurus.js';
import GameIcon from './GameIcon.vue';
import GameLogo from './GameLogo.vue';

const game = inject('game');
const commandNotes = {
  easy: 'Komando · Serangan ringan dan lawan lebih lambat saat adu kuat.',
  normal: 'Komando · Pilih serangan dan level sebelum waktu habis.',
  hard: 'Komando · Lawan sering membalas dan lebih cepat saat adu kuat.',
};
const { state } = game;
const slot = ref();
const roster = ref();
const cards = {};
const gear = computed(() => gears[state.selected]);
const spirit = computed(() => spirits[state.selected]);
const stats = computed(() => [
  ['speed', 'Kecepatan'], ['steering', 'Kendali'], ['boost', 'Daya dorong'],
].map(([key, label], index) => ({ key, label, score: gears[state.selected].stats[index] })));
const position = computed(() => gearIds.indexOf(state.selected));

// Posisi gear di roda: 0 di tengah, negatif di atasnya, positif di bawahnya.
function offset(id) {
  const half = Math.floor(gearIds.length / 2);
  return (gearIds.indexOf(id) - position.value + gearIds.length + half) % gearIds.length - half;
}

// Kiri dan kanan ditangani permainan; atas dan bawah ikut memutar roda saat fokus ada di sana.
function turnWheel(event) {
  const step = { ArrowUp: -1, ArrowDown: 1 }[event.code];
  if (!step) return;
  event.preventDefault();
  game.select(stepGear(gearIds, state.selected, step));
}

function revealSelectedCard() {
  const list = roster.value;
  const card = cards[state.selected];
  if (!list || !card || list.scrollWidth <= list.clientWidth) return;
  const cardBounds = card.getBoundingClientRect();
  const listBounds = list.getBoundingClientRect();
  const left = cardBounds.left - listBounds.left - 5;
  const right = cardBounds.right - listBounds.right + 5;
  if (left < 0) list.scrollLeft += left;
  else if (right > 0) list.scrollLeft += right;
}

onMounted(() => {
  game.attachSlot('garage', slot.value);
  revealSelectedCard();
});
watch(() => [state.selected, state.screen], revealSelectedCard, { flush: 'post' });
watch(() => state.selected, id => {
  if (roster.value?.contains(document.activeElement)) cards[id].focus({ preventScroll: true });
}, { flush: 'post' });
watch(() => state.garageSerial, async () => {
  await nextTick();
  cards[state.selected].focus();
});

// Rekor diambil dari riwayat di browser. Kalau tidak terbaca, papan rekor disembunyikan.
const record = ref(null);
async function loadRecord() {
  try {
    const matches = await game.history();
    const count = outcome => matches.filter(match => match.outcome === outcome).length;
    record.value = { total: matches.length, wins: count('win'), losses: count('loss') };
  } catch {
    record.value = null;
  }
}
onMounted(loadRecord);
watch(() => [state.garageSerial, state.settingsStatus], loadRecord);
</script>

<template>
  <main id="garage" class="garage" :hidden="state.screen !== 'garage'" :style="{ '--gear': gear.color }">
    <div id="garage-slot" ref="slot" class="showcase" aria-hidden="true"></div>
    <!-- Menandai ruang panggung: di layar tegak gear 3D diletakkan tepat di sini. -->
    <div class="stage-mark" data-stage aria-hidden="true"></div>

    <header class="topbar">
      <GameLogo id="game-title" variant="garage" tabindex="-1" />
      <p v-if="record" class="chip record">
        <template v-if="record.total">
          <span class="record-win">Menang <b>{{ record.wins }}</b></span>
          <span class="record-loss">Kalah <b>{{ record.losses }}</b></span>
        </template>
        <span v-else>Belum ada duel</span>
      </p>
      <p id="offline-status" class="chip offline-status" :class="{ ready: state.offline.ready }" role="status"><i aria-hidden="true"></i><span>{{ state.offline.message }}</span></p>
      <button type="button" class="chip music-toggle" :aria-pressed="!state.musicMuted" @click="game.toggleMusic()">
        <span aria-hidden="true">{{ state.musicMuted ? '🔇' : '♪' }}</span>
        <span>{{ state.musicMuted ? 'Musik mati' : (state.musicPlaying ? 'Musik aktif' : 'Putar musik') }}</span>
      </button>
    </header>

    <section class="wheel" aria-labelledby="garage-title">
      <h2 id="garage-title" class="sr-only">Pilih gear</h2>
      <div id="gear-select" ref="roster" class="roster" @keydown="turnWheel">
        <button
          v-for="id in gearIds" :key="id" :ref="element => { cards[id] = element; }"
          type="button" class="gear-card" :style="{ '--gear': gears[id].color }" :data-at="offset(id)"
          :title="gears[id].name" :tabindex="state.selected === id ? 0 : -1"
          :aria-pressed="state.selected === id" @click="game.select(id)"
        >
          <img alt="" :src="state.thumbnails[id]" :hidden="!state.thumbnails[id]">
          <span class="card-element"><GameIcon :name="spirits[id].kind" /></span>
          <strong class="sr-only">{{ gears[id].name }}</strong>
        </button>
      </div>
    </section>

    <aside class="info">
      <div class="hero" aria-live="polite">
        <!-- Kunci per gear supaya teksnya meluncur masuk lagi setiap ganti gear. -->
        <div :key="state.selected" class="hero-in">
          <p class="gear-type">{{ gear.type }}</p>
          <h2 class="gear-name" :class="{ 'long-name': gear.name.length > 10 }">{{ gear.name }}</h2>
          <p class="element"><GameIcon :name="spirit.kind" />{{ spirit.element }}</p>
          <p class="gear-story"><strong>{{ gear.jurus }}.</strong> {{ spirit.name }}. {{ spirit.effect }}</p>
        </div>
      </div>

      <div :key="state.selected" class="gauges" aria-label="Statistik gear">
        <div v-for="stat in stats" :key="stat.key" class="gauge" :class="'gauge-' + stat.key" :style="{ '--v': stat.score / 5 }">
          <span class="gauge-label">{{ stat.label }}</span>
          <span :id="'stat-' + stat.key" class="gauge-score" role="img" :aria-label="stat.score + ' dari 5'">{{ stat.score }}<small>/5</small></span>
        </div>
      </div>

      <div class="level-box">
        <fieldset class="levels">
          <legend class="sr-only">Level permainan</legend>
          <label v-for="(level, id) in levels" :key="id" :title="level.note">
            <input type="radio" name="level" :value="id" :checked="state.settings.level === id" @change="game.setLevel(id)">
            <span>{{ level.name }}</span>
          </label>
        </fieldset>
        <p id="level-note" class="level-note">{{ state.settings.mode === 'classic' ? (levels[state.settings.level] ?? levels.normal).note : commandNotes[state.settings.level] }}</p>
      </div>

      <div class="extras">
        <p class="count" :aria-label="'Gear ' + (position + 1) + ' dari ' + gearIds.length">{{ position + 1 }}<small>/{{ gearIds.length }}</small></p>
        <button id="preview-jurus" type="button" class="jurus-preview" :disabled="!state.ready" @click="game.previewJurus()">
          <span class="jurus-badge"><GameIcon :name="spirit.kind" /></span>Lihat jurus
        </button>
      </div>
    </aside>

    <div class="launch">
      <p id="load-status" class="status" :class="{ error: state.loadStatus.error }" role="status">{{ state.loadStatus.message }}</p>
      <span class="launch-lip">
        <button id="play" class="plate primary play" type="button" :disabled="!state.ready" @click="game.startMatch()"><GameIcon name="boost" />Mulai duel</button>
      </span>
    </div>
  </main>
</template>
