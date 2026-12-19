<script setup>
import { nextTick, onMounted, provide, ref } from 'vue';
import BattleView from './components/BattleView.vue';
import GarageView from './components/GarageView.vue';
import GameIcon from './components/GameIcon.vue';
import MenuDialog from './components/MenuDialog.vue';
import OpeningScreen from './components/OpeningScreen.vue';
import { useGame } from './composables/useGame.js';

const openingKey = 'gear-bentur:opening-seen';

function shouldShowOpening() {
  try {
    return sessionStorage.getItem(openingKey) !== '1';
  } catch {
    return true;
  }
}

const game = useGame(shouldShowOpening());
const menu = ref();
provide('game', game);
onMounted(game.boot);

async function openGarage() {
  try {
    sessionStorage.setItem(openingKey, '1');
  } catch {
    // Intro tetap bisa dilewati jika penyimpanan sesi dibatasi.
  }
  game.finishOpening();
  await nextTick();
  document.getElementById('game-title')?.focus({ preventScroll: true });
}
</script>

<template>
  <OpeningScreen v-if="game.state.opening" @finish="openGarage" />
  <div :inert="game.state.opening" :style="{ visibility: game.state.opening ? 'hidden' : undefined }">
    <nav class="system-menu" aria-label="Menu utama" :hidden="game.state.screen !== 'garage'">
      <button type="button" @click="menu.open('help')"><GameIcon name="help" /><span>Kontrol</span></button>
      <button type="button" @click="menu.open('history')"><GameIcon name="history" /><span>Riwayat</span></button>
      <button type="button" @click="menu.open('settings')"><GameIcon name="settings" /><span>Pengaturan</span></button>
    </nav>
    <GarageView />
    <BattleView />
    <MenuDialog ref="menu" />
  </div>
</template>
