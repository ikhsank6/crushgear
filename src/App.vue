<script setup>
import { nextTick, onMounted, provide, ref } from 'vue';
import BattleView from './components/BattleView.vue';
import GarageView from './components/GarageView.vue';
import GameIcon from './components/GameIcon.vue';
import LanDialog from './components/LanDialog.vue';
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
      <button id="lan" type="button" :disabled="!game.state.ready" aria-label="Multiplayer LAN" @click="game.lan.state.open = true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
          <path d="M2 8q10-9 20 0M5 12q7-6 14 0M8 16q4-3 8 0"/><circle cx="12" cy="20" r="1"/>
        </svg>LAN
      </button>
      <button type="button" @click="menu.open('help')"><GameIcon name="help" /><span>Kontrol</span></button>
      <button type="button" @click="menu.open('history')"><GameIcon name="history" /><span>Riwayat</span></button>
      <button type="button" @click="menu.open('settings')"><GameIcon name="settings" /><span>Pengaturan</span></button>
    </nav>
    <GarageView />
    <BattleView />
    <MenuDialog ref="menu" />
    <LanDialog />
  </div>
</template>
