<script setup>
import { computed } from 'vue';
import { gears } from '../config.js';

const props = defineProps({
  side: { type: String, default: null },
  id: { type: String, default: null },
  flash: { type: Number, default: 0 },
  calm: Boolean,
});
const gear = computed(() => gears[props.id]);
</script>

<template>
  <div v-if="gear" class="jurus-cutin" :class="[side, { calm }]" :style="{ '--gear': gear.color }">
    <div class="speed-lines" aria-hidden="true"></div>
    <p class="jurus-name" role="status">
      <span>{{ side === 'player' ? 'Jurus ' + gear.name : 'Jurus lawan, ' + gear.name }}</span>
      <strong>{{ gear.jurus }}!</strong>
    </p>
  </div>
  <div v-if="flash" :key="flash" class="flash" aria-hidden="true"></div>
</template>
