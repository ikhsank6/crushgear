<script setup>
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue';
import { gearIds, gears } from '../config.js';
import { spirits } from '../jurus.js';
import GameIcon from './GameIcon.vue';

const game = inject('game');
const { state } = game;
const slot = ref();
const play = ref();
const cards = {};
const gear = computed(() => gears[state.selected]);
const spirit = computed(() => spirits[state.selected]);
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
  <main id="garage" class="garage" :hidden="state.screen !== 'garage'" :style="{ '--gear': gear.color }">
    <div id="garage-slot" ref="slot" class="showcase" aria-hidden="true"></div>
    <h1 id="game-title" class="logo" tabindex="-1"><span>Gear</span> <span>Bentur</span></h1>

    <section class="gear-info" aria-live="polite">
      <p class="element"><GameIcon :name="spirit.kind" />{{ spirit.element }}</p>
      <h2 class="gear-name">{{ gear.name }}</h2>
      <p class="gear-type">{{ gear.type }}</p>
      <div class="telemetry" aria-label="Statistik gear">
        <div v-for="stat in stats" :key="stat.key">
          <span>{{ stat.label }}</span>
          <span :id="'stat-' + stat.key" class="segments" role="img" :aria-label="stat.score + ' dari 5'">
            <i v-for="dot in 5" :key="dot" :class="{ full: dot <= stat.score }"></i>
          </span>
        </div>
      </div>
      <div class="jurus-card">
        <span class="jurus-badge"><GameIcon :name="spirit.kind" /></span>
        <p><strong>{{ gear.jurus }}</strong><small>{{ spirit.name }}. {{ spirit.effect }}</small></p>
        <button id="preview-jurus" type="button" class="plate secondary" :disabled="!state.ready" @click="game.previewJurus()">Lihat jurus</button>
      </div>
    </section>

    <section class="select-bar" aria-labelledby="garage-title">
      <div class="roster-block">
        <h2 id="garage-title">Pilih gear <span class="keys" aria-hidden="true"><kbd>←</kbd><kbd>→</kbd></span></h2>
        <div id="gear-select" class="roster">
          <button
            v-for="id in gearIds" :key="id" :ref="element => { cards[id] = element; }"
            type="button" class="gear-card" :style="{ '--gear': gears[id].color }"
            :aria-pressed="state.selected === id" @click="game.select(id)"
          >
            <span class="card-element"><GameIcon :name="spirits[id].kind" /></span>
            <img alt="" :src="state.thumbnails[id]" :hidden="!state.thumbnails[id]">
            <strong>{{ gears[id].name }}</strong>
          </button>
        </div>
      </div>
      <div class="start">
        <button id="play" ref="play" class="plate primary play" type="button" :disabled="!state.ready" @click="game.startMatch()">Mulai duel</button>
        <p id="load-status" class="status" :class="{ error: state.loadStatus.error }" role="status">{{ state.loadStatus.message }}</p>
      </div>
    </section>
    <p id="offline-status" class="offline-status" :class="{ ready: state.offline.ready }" role="status"><i aria-hidden="true"></i><span>{{ state.offline.message }}</span></p>
  </main>
</template>
