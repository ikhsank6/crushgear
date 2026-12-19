<script setup>
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue';
import { gearIds, gears } from '../config.js';

const game = inject('game');
const { state } = game;
const slot = ref();
const play = ref();
const cards = {};
const stats = computed(() => [
  ['speed', 'Kecepatan'], ['steering', 'Kendali'], ['boost', 'Daya dorong'],
].map(([key, label], index) => ({ key, label, score: gears[state.selected].stats[index] })));

onMounted(() => game.attachSlot('garage', slot.value));
watch(() => state.garageSerial, async () => {
  await nextTick();
  if (state.focusGear) cards[state.selected].focus();
  else play.value.focus();
});
</script>

<template>
  <main id="garage" class="garage" :hidden="state.screen !== 'garage'">
    <section class="hero" aria-labelledby="game-title" :style="{ '--gear': gears[state.selected].color }">
      <div class="intro">
        <p class="eyebrow"><span></span> DUEL ARENA 3D</p>
        <h1 id="game-title">GEAR<br><span>BENTUR</span></h1>
        <p class="intro-copy">Pilih kendaraanmu. Gunakan momentum untuk menjatuhkan lawan dari arena.</p>
        <button id="play" ref="play" class="primary play" type="button" :disabled="!state.ready" @click="game.startMatch()">Mulai duel <span aria-hidden="true">↗</span></button>
        <p id="load-status" class="status" :class="{ error: state.loadStatus.error }" role="status">{{ state.loadStatus.message }}</p>
      </div>
      <div id="garage-slot" ref="slot" class="showcase" aria-hidden="true">
        <div class="showcase-grid"></div>
        <div class="showcase-axis"></div>
      </div>
      <div class="telemetry" aria-label="Statistik kendaraan">
        <div v-for="stat in stats" :key="stat.key">
          <span>{{ stat.label }}</span>
          <span :id="'stat-' + stat.key" class="pips" role="img" :aria-label="stat.score + ' dari 5'">
            <i v-for="dot in 5" :key="dot" :class="{ full: dot <= stat.score }"></i>
          </span>
        </div>
      </div>
    </section>

    <section class="garage-list" aria-labelledby="garage-title">
      <div class="section-heading">
        <h2 id="garage-title">Pilih kendaraan</h2>
        <p id="offline-status" class="offline-status" :class="{ ready: state.offline.ready }" role="status"><i aria-hidden="true"></i><span>{{ state.offline.message }}</span></p>
      </div>
      <div id="gear-select" class="gear-grid" aria-label="Kendaraan">
        <button
          v-for="id in gearIds" :key="id" :ref="element => { cards[id] = element; }"
          type="button" class="gear-card" :style="{ '--gear': gears[id].color }"
          :aria-pressed="state.selected === id" @click="game.select(id)"
        >
          <img alt="" :src="state.thumbnails[id]" :hidden="!state.thumbnails[id]">
          <span><strong>{{ gears[id].name }}</strong><small>{{ gears[id].type }}</small></span>
        </button>
      </div>
    </section>
  </main>
</template>
