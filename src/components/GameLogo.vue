<script setup>
import logo from '../assets/gear-bentur-logo.webp';

defineProps({
  id: { type: String, required: true },
  variant: { type: String, default: 'garage' },
  tabindex: { type: [Number, String], default: undefined },
});
</script>

<template>
  <h1 :id="id" class="game-logo" :class="'logo-' + variant" :tabindex="tabindex">
    <img :src="logo" alt="Gear Bentur" width="890" height="604" decoding="async" fetchpriority="high">
  </h1>
</template>

<style scoped>
.game-logo {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin: 0;
  line-height: 0;
  user-select: none;
  outline: none;
}

.game-logo:focus,
.game-logo:focus-visible {
  outline: none;
  box-shadow: none;
}

.game-logo img {
  display: block;
  width: auto;
  height: auto;
  object-fit: contain;
  pointer-events: none;
}

/* Garasi / Homepage: emblem yang sama persis, proporsional di bar atas. */
.logo-garage {
  flex: 0 0 auto;
  margin-right: 6px;
}

.logo-garage img {
  height: clamp(50px, 6.2vh, 66px);
  width: auto;
  filter: drop-shadow(0 3px 10px rgba(4, 9, 28, 0.72));
}

/* Intro: emblem yang sama persis, tampil besar dan heroik di tengah arena. */
.logo-opening img {
  width: clamp(290px, min(68vw, 68vh), 580px);
  max-width: 90vw;
  height: auto;
  filter: drop-shadow(0 14px 40px rgba(255, 96, 22, 0.42)) drop-shadow(0 4px 12px rgba(0, 0, 0, 0.65));
  animation: logo-enter 0.65s cubic-bezier(0.19, 1, 0.22, 1) both;
}

@keyframes logo-enter {
  from { transform: scale(1.14); }
  to { transform: scale(1); }
}

@media (max-width: 720px) and (orientation: landscape) {
  .logo-garage { margin-right: 2px; }
  .logo-garage img { height: 42px; }
}

@media (max-aspect-ratio: 1/1) {
  .logo-garage { margin: 0; }
  .logo-garage img { height: 52px; }
  .logo-opening img { width: clamp(260px, 84vw, 440px); }
}

@media (prefers-reduced-motion: reduce) {
  .logo-opening img { animation: none; }
}

:global(.calm .logo-opening img) { animation: none; }
</style>
