<script setup>
import { computed } from 'vue';
import { gears } from '../config.js';
import { spirits } from '../jurus.js';
import { pilots } from '../pilots.js';
import GameIcon from './GameIcon.vue';

const props = defineProps({
  side: { type: String, default: null },
  id: { type: String, default: null },
  rivalId: { type: String, default: null },
  phase: { type: String, default: null },
  flash: { type: Number, default: 0 },
  calm: Boolean,
  command: Boolean,
});
const gear = computed(() => gears[props.id]);
const rival = computed(() => gears[props.rivalId]);
const spirit = computed(() => spirits[props.id]);
const pilot = computed(() => pilots[props.id]);
const shoutLine = computed(() => (gear.value
  ? `Ayo ${gear.value.name}! Kalahkan ${rival.value ? rival.value.name : 'lawanmu'}!`
  : ''));
</script>

<template>
  <div v-if="gear && pilot" class="jurus-cutin" :class="[side, phase, { calm }]" :style="{ '--gear': gear.color }">
    <div class="speed-lines" aria-hidden="true"></div>
    <div class="letterbox" aria-hidden="true"></div>

    <!-- Potret anime pemilik gear + dialog komik bergerigi ala Persona 5 -->
    <div class="cutin-cast" :class="'from-' + side" role="status">
      <div class="cutin-pilot-wrap" aria-hidden="true">
        <img class="cutin-pilot" :src="pilot.portrait" :alt="pilot.name">
      </div>
      <div class="cutin-bubble-wrap">
        <span class="cutin-nametag">
          <GameIcon :name="spirit.kind" />
          <b>{{ pilot.name }}</b>
          <small>{{ gear.name }}</small>
        </span>
        <div class="cutin-bubble">
          <span class="cutin-line">{{ shoutLine }}</span>
          <strong class="cutin-jurus">{{ gear.jurus }}!</strong>
        </div>
      </div>
    </div>

    <p v-if="side === 'rival' && !command" class="guard-hint">Tahan Dorong untuk bertahan!</p>
  </div>
  <div v-if="flash" :key="flash" class="flash" aria-hidden="true"></div>
</template>

<style scoped>
.cutin-cast {
  position: absolute;
  inset: auto 0 6vh;
  z-index: 3;
  display: flex;
  align-items: flex-end;
  gap: 0;
  padding-inline: max(10px, env(safe-area-inset-left)) max(10px, env(safe-area-inset-right));
  pointer-events: none;
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.cutin-cast.from-rival {
  flex-direction: row-reverse;
}

.strike .cutin-cast {
  opacity: 0;
  transform: translateY(20px);
}

/* Karakter anime besar masuk cepat dari bawah-samping. */
.cutin-pilot-wrap {
  position: relative;
  z-index: 2;
  flex: 0 0 auto;
  width: clamp(185px, 31vw, 390px);
  height: clamp(185px, 44vh, 390px);
  margin-bottom: -6vh;
  filter: drop-shadow(0 0 18px color-mix(in srgb, var(--gear) 58%, transparent)) drop-shadow(8px 6px 0 #050712);
  animation: pilot-slam 0.28s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.from-rival .cutin-pilot-wrap {
  filter: drop-shadow(0 0 18px color-mix(in srgb, var(--gear) 58%, transparent)) drop-shadow(-8px 6px 0 #050712);
  animation-name: pilot-slam-rival;
}

.cutin-pilot {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: 50% 100%;
}

.from-rival .cutin-pilot {
  transform: scaleX(-1);
}

/* Bubble komik hitam bergaris putih tajam ala Persona 5. */
.cutin-bubble-wrap {
  position: relative;
  z-index: 1;
  flex: 1;
  max-width: min(640px, 64vw);
  margin: 0 0 clamp(24px, 7vh, 66px) clamp(-42px, -3.5vw, -18px);
  animation: bubble-pop 0.24s 0.08s cubic-bezier(0.18, 1.35, 0.35, 1) both;
}

.from-rival .cutin-bubble-wrap {
  margin: 0 clamp(-42px, -3.5vw, -18px) clamp(24px, 7vh, 66px) 0;
  text-align: right;
}

.cutin-nametag {
  position: relative;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 -10px 26px;
  padding: 5px 18px 6px 14px;
  background: #ffffff;
  color: #090d1f;
  border: 3px solid #090d1f;
  box-shadow: 4px 4px 0 #090d1f;
  transform: skewX(-16deg) rotate(-2deg);
  font-family: var(--headline);
  text-transform: uppercase;
}

.from-rival .cutin-nametag {
  margin: 0 26px -10px 0;
  transform: skewX(16deg) rotate(2deg);
}

.cutin-nametag b {
  font: italic 900 clamp(1.15rem, 2.6vw, 1.7rem) / 1 var(--headline);
  letter-spacing: 0.04em;
}

.cutin-nametag small {
  padding-left: 8px;
  border-left: 2px solid #090d1f33;
  color: #2c355c;
  font: 800 clamp(0.76rem, 1.4vw, 0.95rem) / 1 var(--headline);
  letter-spacing: 0.08em;
}

.cutin-nametag .game-icon {
  color: color-mix(in srgb, var(--gear) 82%, #000);
}

.cutin-bubble {
  position: relative;
  padding: clamp(16px, 2.5vw, 24px) clamp(24px, 4vw, 44px) clamp(14px, 2.2vw, 20px) clamp(32px, 4.4vw, 56px);
  background: #070a14;
  border: 4px solid #ffffff;
  box-shadow: 0 0 0 4px #070a14, 10px 10px 0 color-mix(in srgb, var(--gear) 85%, #000);
  transform: skewX(-12deg) rotate(-1.2deg);
}

.from-rival .cutin-bubble {
  padding: clamp(16px, 2.5vw, 24px) clamp(32px, 4.4vw, 56px) clamp(14px, 2.2vw, 20px) clamp(24px, 4vw, 44px);
  box-shadow: 0 0 0 4px #070a14, -10px 10px 0 color-mix(in srgb, var(--gear) 85%, #000);
  transform: skewX(12deg) rotate(1.2deg);
}

/* Ekor segitiga runcing putih-hitam mengarah ke mulut karakter. */
.cutin-bubble::before {
  content: "";
  position: absolute;
  left: -26px;
  top: 42%;
  width: 30px;
  height: 28px;
  background: #ffffff;
  clip-path: polygon(100% 0, 0 56%, 100% 100%);
}

.cutin-bubble::after {
  content: "";
  position: absolute;
  left: -17px;
  top: calc(42% + 5px);
  width: 22px;
  height: 18px;
  background: #070a14;
  clip-path: polygon(100% 0, 0 56%, 100% 100%);
}

.from-rival .cutin-bubble::before {
  left: auto;
  right: -26px;
  clip-path: polygon(0 0, 100% 56%, 0 100%);
}

.from-rival .cutin-bubble::after {
  left: auto;
  right: -17px;
  clip-path: polygon(0 0, 100% 56%, 0 100%);
}

.cutin-line {
  display: block;
  color: #f4f7ff;
  font: 700 clamp(0.88rem, 1.8vw, 1.18rem) / 1.25 "Space Grotesk Variable", sans-serif;
  transform: skewX(12deg);
}

.from-rival .cutin-line {
  transform: skewX(-12deg);
}

.cutin-jurus {
  display: block;
  margin-top: 2px;
  color: var(--gear);
  font: italic 900 clamp(1.7rem, 4.8vw, 3.6rem) / 0.96 var(--headline);
  letter-spacing: 0.02em;
  text-transform: uppercase;
  text-shadow: 0 3px 16px color-mix(in srgb, var(--gear) 58%, transparent);
  transform: skewX(12deg);
  white-space: nowrap;
}

.from-rival .cutin-jurus {
  transform: skewX(-12deg);
}

@keyframes pilot-slam {
  from { transform: translate(-45%, 24%) scale(0.9); }
  to { transform: translate(0, 0) scale(1); }
}

@keyframes pilot-slam-rival {
  from { transform: translate(45%, 24%) scale(0.9); }
  to { transform: translate(0, 0) scale(1); }
}

@keyframes bubble-pop {
  from { transform: scale(0.76) translateX(-18px); }
  to { transform: scale(1) translateX(0); }
}

@media (max-height: 520px) and (orientation: landscape) {
  .cutin-pilot-wrap { width: 170px; height: 210px; margin-bottom: -5vh; }
  .cutin-bubble-wrap { margin-bottom: 18px; }
  .cutin-jurus { font-size: 1.9rem; }
  .cutin-line { font-size: 0.8rem; }
}

@media (max-aspect-ratio: 1/1) {
  .cutin-cast { flex-direction: column; align-items: center; gap: 0; inset: auto 0 12vh; }
  .cutin-cast.from-rival { flex-direction: column; }
  .cutin-pilot-wrap { width: 220px; height: 220px; margin: 0 0 -18px; }
  .cutin-bubble-wrap, .from-rival .cutin-bubble-wrap { margin: 0; max-width: 92vw; text-align: center; }
  .cutin-bubble::before, .cutin-bubble::after { display: none; }
  .cutin-nametag, .from-rival .cutin-nametag { margin: 0 0 -8px; }
  .cutin-jurus { font-size: 2rem; white-space: normal; }
}

.calm .cutin-pilot-wrap,
.calm .cutin-bubble-wrap {
  animation: none;
}

@media (prefers-reduced-motion: reduce) {
  .cutin-pilot-wrap,
  .cutin-bubble-wrap {
    animation: none;
  }
}

/* Layar lebar: pemilik gear berdiri di kolom kiri, tidak menimpa terjangan atau rohnya. Kamera
   menggeser aksi ke kanan (castWidth di rush.js). Sisi kanan dibiarkan untuk tombol Dorong. */
@media (min-aspect-ratio: 101/100) {
  .cutin-cast, .cutin-cast.from-rival {
    inset: 7vh auto 7vh 0;
    width: var(--cast);
    flex-direction: column;
    justify-content: flex-end;
    align-items: stretch;
    padding: 0 0 0 max(8px, env(safe-area-inset-left));
  }
  .cutin-bubble-wrap, .from-rival .cutin-bubble-wrap { order: 1; flex: 0 0 auto; max-width: none; margin: 0 8px 6px 0; text-align: left; }
  .cutin-pilot-wrap { order: 2; flex: 0 1 auto; width: 100%; height: min(46vh, 390px); min-height: 0; margin: 0; }
  .from-rival .cutin-pilot-wrap { animation-name: pilot-slam; }
  .from-rival .cutin-pilot { transform: none; }
  .cutin-bubble, .from-rival .cutin-bubble {
    padding: clamp(8px, 1.3vw, 16px) clamp(10px, 1.5vw, 20px);
    box-shadow: 0 0 0 3px #070a14, 6px 6px 0 color-mix(in srgb, var(--gear) 85%, #000);
    transform: skewX(-5deg) rotate(-1deg);
  }
  .cutin-bubble::before, .cutin-bubble::after { display: none; }
  .cutin-nametag, .from-rival .cutin-nametag { margin: 0 0 -6px 8px; transform: skewX(-12deg) rotate(-2deg); }
  .cutin-line, .from-rival .cutin-line { font-size: clamp(0.72rem, 1.3vw, 1rem); transform: skewX(5deg); }
  .cutin-jurus, .from-rival .cutin-jurus { font-size: clamp(1.2rem, 2.8vw, 2.6rem); white-space: normal; transform: skewX(5deg); }
  /* Animasi dikurangi: kamera tidak digeser, jadi cukup dialognya di pojok atas. */
  .calm .cutin-pilot-wrap { display: none; }
  .calm .cutin-cast { justify-content: flex-start; }
}
</style>
