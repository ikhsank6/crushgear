<script setup>
import { onMounted, provide, ref } from 'vue';
import BattleView from './components/BattleView.vue';
import GarageView from './components/GarageView.vue';
import MenuDialog from './components/MenuDialog.vue';
import { useGame } from './composables/useGame.js';

const game = useGame();
const menu = ref();
provide('game', game);
onMounted(game.boot);
</script>

<template>
  <nav class="system-menu" aria-label="Menu utama" :hidden="game.state.screen !== 'garage'">
    <button type="button" @click="menu.open('help')">Kontrol</button>
    <button type="button" @click="menu.open('history')">Riwayat</button>
    <button type="button" @click="menu.open('settings')">Pengaturan</button>
  </nav>
  <GarageView />
  <BattleView />
  <MenuDialog ref="menu" />
</template>
