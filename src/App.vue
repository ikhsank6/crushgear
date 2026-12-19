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
  <header class="topbar" :hidden="game.state.screen !== 'garage'">
    <div class="topbar-inner">
      <a class="brand" href="./" aria-label="Gear Bentur, garasi">
        <span class="brand-mark" aria-hidden="true"></span><span>GEAR<span class="accent">BENTUR</span></span>
      </a>
      <nav aria-label="Menu utama">
        <button class="nav-button" type="button" @click="menu.open('help')">Kontrol</button>
        <button class="nav-button" type="button" @click="menu.open('history')">Riwayat</button>
        <button class="nav-button" type="button" @click="menu.open('settings')">Pengaturan</button>
      </nav>
    </div>
  </header>
  <GarageView />
  <BattleView />
  <MenuDialog ref="menu" />
</template>
