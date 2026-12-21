<script setup>
import { inject, nextTick, reactive, ref } from 'vue';
import { gears, levels } from '../config.js';
import { outcomes } from '../composables/useGame.js';

const game = inject('game');
const { state } = game;
const titles = { help: 'Kontrol', history: 'Riwayat duel', settings: 'Pengaturan' };
const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

const dialog = ref();
const resetButton = ref();
const confirmButton = ref();
const panel = ref('help');
const confirming = ref(false);
const form = reactive({ volume: 55, quality: 'auto', reducedMotion: false });
const history = reactive({ rows: [], message: '', error: false, pending: 0, retrying: false });

function syncForm() {
  form.volume = Math.round(state.settings.volume * 100);
  form.mode = state.settings.mode;
  form.quality = state.settings.quality;
  form.reducedMotion = state.settings.reducedMotion;
}

async function loadHistory() {
  Object.assign(history, { rows: [], message: 'Memuat riwayat…', error: false, pending: 0, retrying: false });
  try {
    const matches = await game.history();
    history.message = matches.length ? '' : 'Belum ada duel yang tersimpan.';
    history.rows = matches.map(match => ({
      id: match.matchId,
      matchup: match.mode === 'lan' ? match.names.join(' vs ') : (gears[match.playerId]?.name ?? 'Pemain') + ' vs ' + (gears[match.rivalId]?.name ?? 'Lawan'),
      time: dateFormat.format(match.finishedAt) + (match.mode === 'lan' ? ' · LAN' : match.mode === 'command' ? ' · Komando' : ' · Klasik') + (levels[match.level] ? ', level ' + levels[match.level].name : ''),
      result: (outcomes[match.outcome] ?? 'Selesai') + ' ' + match.playerScore + ':' + match.rivalScore,
    }));
  } catch (error) {
    console.warn('Riwayat belum bisa dibaca.', error);
    history.message = 'Riwayat belum bisa dibaca dari browser.';
    history.error = true;
  } finally {
    history.pending = game.saver.pending.size;
  }
}

async function retryPending() {
  history.retrying = true;
  await game.retryPending();
  loadHistory();
}

function open(name) {
  panel.value = name;
  if (name === 'history') loadHistory();
  if (name === 'settings') {
    syncForm();
    confirming.value = false;
  }
  dialog.value.showModal();
}

async function askReset() {
  confirming.value = true;
  await nextTick();
  confirmButton.value.focus();
}

async function cancelReset() {
  confirming.value = false;
  await nextTick();
  resetButton.value.focus();
}

async function confirmReset() {
  if (!await game.removeData()) return;
  syncForm();
  cancelReset();
}

function save() {
  game.storeSettings({ mode: form.mode, volume: Number(form.volume) / 100, quality: form.quality, reducedMotion: form.reducedMotion });
}

defineExpose({ open });
</script>

<template>
  <dialog id="menu-dialog" ref="dialog" aria-labelledby="dialog-title">
    <div class="dialog-header">
      <h2 id="dialog-title">{{ titles[panel] }}</h2>
      <form method="dialog"><button type="submit" class="icon-button" aria-label="Tutup">×</button></form>
    </div>
    <section id="dialog-help" :hidden="panel !== 'help'">
      <template v-if="state.settings.mode !== 'classic'">
        <dl class="control-list">
          <div><dt>Dash / Spin</dt><dd><kbd>↑</kbd> <kbd>↓</kbd></dd></div>
          <div><dt>Level serangan</dt><dd><kbd>1</kbd> – <kbd>4</kbd></dd></div>
          <div><dt>Tahan / Hindar</dt><dd><kbd>←</kbd> <kbd>→</kbd></dd></div>
          <div><dt>Adu kuat</dt><dd><kbd>Spasi</kbd></dd></div>
          <div><dt>Jurus saat BT penuh</dt><dd><kbd>E</kbd></dd></div>
          <div><dt>Jeda</dt><dd><kbd>Esc</kbd></dd></div>
        </dl>
        <p class="muted">Gear melaju otomatis. Pilih gerakan lalu level sebelum waktu habis. TP membayar serangan dan pulih setiap giliran. Level 1 gratis. Di ponsel ketuk tombol di arena.</p>
        <p class="muted">Hindari Dash, tahan Spin atau jurus, atau balas serangan biasa dengan memilih level. Saat adu kuat, ketuk cepat di bagian mana pun pada bilah bawah atau tekan Spasi berulang. Biru milikmu. Angka emas menunjukkan bonus level serangan.</p>
        <p class="muted">Stik standar memakai tombol arah, ○ × □ △ untuk Lv.1–4, ○ saat adu kuat, R1 untuk jurus, dan Start untuk jeda.</p>
        <p class="muted">Habiskan HP lawan atau ungguli HP-nya saat waktu habis. Menangkan dua ronde. Mode Klasik tersedia di Pengaturan.</p>
      </template>
      <template v-else>
      <dl class="control-list">
        <div><dt>Sudut luncur (saat hitung mundur)</dt><dd><kbd>A</kbd> <kbd>D</kbd> atau <kbd>←</kbd> <kbd>→</kbd></dd></div>
        <div><dt>Senggol gear yang melaju</dt><dd><kbd>A</kbd> <kbd>D</kbd> atau <kbd>←</kbd> <kbd>→</kbd></dd></div>
        <div><dt>Dorongan</dt><dd><kbd>Spasi</kbd></dd></div>
        <div><dt>Jurus (saat meter penuh)</dt><dd><kbd>E</kbd></dd></div>
        <div><dt>Jeda</dt><dd><kbd>Esc</kbd></dd></div>
      </dl>
      <p class="muted">Jurus memanggil roh penjaga yang menyerang lawan. Saat lawan memanggil, tahan Dorong ketika serangannya mendarat untuk bertahan.</p>
      <p class="muted">Gearmu melaju sendiri. Gear kalah kalau terlempar keluar ring. Makin lama ronde berjalan, dinding makin lemah. Kalau waktu habis tanpa ada yang keluar, ronde seri.</p>
      <p class="muted">Di ponsel, putar layar ke lanskap. Geser joystick ke kiri atau kanan, tahan Dorong, dan ketuk Jurus saat meternya penuh.</p>
      </template>
    </section>
    <section id="dialog-history" :hidden="panel !== 'history'">
      <p id="history-message" class="muted" :class="{ error: history.error }" role="status">
        {{ history.message }}
        <template v-if="history.pending">
          <br>
          <button type="button" class="text-button danger" :disabled="history.retrying" @click="retryPending">Coba simpan hasil yang tertunda</button>
        </template>
      </p>
      <ol id="history-list" class="history-list">
        <li v-for="row in history.rows" :key="row.id">
          <div><strong>{{ row.matchup }}</strong><small>{{ row.time }}</small></div>
          <span class="history-result">{{ row.result }}</span>
        </li>
      </ol>
    </section>
    <section id="dialog-settings" :hidden="panel !== 'settings'">
      <form id="settings-form" class="settings-form" @submit.prevent="save">
        <label class="setting-row" for="mode">Mode duel <select id="mode" v-model="form.mode">
          <option value="command">Komando</option><option value="classic">Klasik</option>
        </select></label>
        <label for="volume">Volume <output id="volume-value" for="volume">{{ form.volume }}%</output></label>
        <input id="volume" v-model="form.volume" type="range" min="0" max="100">
        <label class="setting-row" for="quality">Kualitas grafis <select id="quality" v-model="form.quality">
          <option value="auto">Otomatis</option><option value="low">Rendah</option><option value="high">Tinggi</option>
        </select></label>
        <label class="setting-row" for="motion">Kurangi efek gerak <input id="motion" v-model="form.reducedMotion" type="checkbox"></label>
        <button id="save-settings" class="plate primary" type="submit">Simpan pengaturan</button>
      </form>
      <p id="settings-status" class="status" :class="{ error: state.settingsStatus.error }" role="status">{{ state.settingsStatus.message }}</p>
      <div class="data-actions">
        <button id="reset-data" ref="resetButton" class="text-button danger" type="button" @click="askReset">Hapus data lokal</button>
        <div id="reset-confirm" :hidden="!confirming">
          <p>Hapus riwayat duel dan kembalikan pengaturan ke awal?</p>
          <button id="confirm-reset" ref="confirmButton" class="plate secondary danger" type="button" @click="confirmReset">Hapus data</button>
          <button id="cancel-reset" class="text-button" type="button" @click="cancelReset">Batal</button>
        </div>
      </div>
    </section>
  </dialog>
</template>
