<script setup>
import { computed } from 'vue';
import { gears } from '../config.js';
import { spirits } from '../jurus.js';
import GameIcon from './GameIcon.vue';

const props = defineProps({
  side: { type: String, default: null },
  id: { type: String, default: null },
  phase: { type: String, default: null },
  flash: { type: Number, default: 0 },
  calm: Boolean,
});
const gear = computed(() => gears[props.id]);
const spirit = computed(() => spirits[props.id]);
</script>

<template>
  <div v-if="gear" class="jurus-cutin" :class="[side, phase, { calm }]" :style="{ '--gear': gear.color }">
    <div class="speed-lines" aria-hidden="true"></div>
    <div class="letterbox" aria-hidden="true"></div>
    <p class="jurus-name" role="status">
      <span class="jurus-badge"><GameIcon :name="spirit.kind" /></span>
      <span class="jurus-text">
        <span>{{ side === 'player' ? '' : 'Lawan memanggil ' }}{{ spirit.name }}</span>
        <strong>{{ gear.jurus }}!</strong>
      </span>
    </p>
    <p v-if="side === 'rival'" class="guard-hint">Tahan Dorong untuk bertahan!</p>
  </div>
  <div v-if="flash" :key="flash" class="flash" aria-hidden="true"></div>
</template>
