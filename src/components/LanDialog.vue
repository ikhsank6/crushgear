<script setup>
import { inject, ref, watch } from 'vue';
import { playerName, validPin } from '../lan.js';

const { state, gears, lan } = inject('game');
const room = lan.state;
const dialog = ref();
const pin = ref('');
watch(() => room.open, open => {
  if (open) {
    pin.value = '';
    dialog.value.showModal();
  } else dialog.value.close();
}, { flush: 'post' });

function submit() {
  lan.connect(state.selected, pin.value);
}
</script>

<template>
  <dialog id="lan-dialog" ref="dialog" aria-labelledby="lan-title" @cancel.prevent="lan.leave">
    <div class="dialog-header">
      <h2 id="lan-title">{{ room.pin ? 'Ruang duel' : 'Multiplayer LAN' }}</h2>
      <button class="icon-button" type="button" aria-label="Tutup dan keluar" @click="lan.leave">×</button>
    </div>
    <template v-if="!room.pin">
      <p class="muted">Duel Komando untuk dua pemain di Wi-Fi atau LAN yang sama. Buka alamat game yang sama di kedua perangkat. Tanpa server lokal, keduanya butuh internet saat menyambung.</p>
      <form class="setup" @input="room.error = ''" @submit.prevent="submit">
        <label for="lan-name">Nama pemain</label>
        <input id="lan-name" v-model="room.name" maxlength="16" required autocomplete="nickname" placeholder="Nama kamu" autofocus :disabled="room.connecting">
        <div class="choice">
          <img :src="state.thumbnails[state.selected]" alt="">
          <span>Gear kamu<strong>{{ gears[state.selected].name }}</strong></span>
          <button class="text-button" type="button" @click="lan.leave">Ganti gear</button>
        </div>
        <button id="lan-create" class="plate primary" type="button" :disabled="room.connecting || !playerName(room.name)" @click="lan.connect(state.selected)">Buat ruang</button>
        <label class="separator" for="lan-pin">Atau masukkan PIN teman</label>
        <div class="join">
          <input id="lan-pin" :value="pin" inputmode="numeric" autocomplete="off" pattern="[0-9]{6}" required maxlength="6" placeholder="6 digit"
            :disabled="room.connecting" @input="pin = $event.target.value = $event.target.value.replace(/[^0-9]/g, '').slice(0, 6)">
          <button id="lan-join" class="plate accent" :disabled="room.connecting || !validPin(pin) || !playerName(room.name)">Gabung</button>
        </div>
      </form>
      <p v-if="room.connecting" class="status" role="status">Menghubungkan…</p>
      <p v-if="room.error" class="status error" role="alert">{{ room.error }}</p>
    </template>
    <template v-else>
      <div class="code">PIN ruang <strong id="room-pin">{{ room.pin }}</strong></div>
      <div v-if="room.players.length === 1" class="invite">
        <template v-if="room.hosts.length">
          Minta teman membuka alamat ini, pilih LAN, lalu masukkan PIN.
          <b v-for="host in room.hosts" :key="host">{{ host }}</b>
          Biarkan game tetap terbuka sampai teman masuk.
        </template>
        <template v-else>Untuk bermain dari perangkat lain, jalankan <code>npm run lan</code> di komputer dan buka alamat jaringan yang muncul.</template>
      </div>
      <div class="seats">
        <div v-for="(player, i) in [room.players[0], room.players[1]]" :key="i">
          <span class="badge">P{{ i + 1 }} {{ room.index === i ? '· Kamu' : '' }}</span>
          <template v-if="player">
            <img :src="state.thumbnails[player.gear]" alt="">
            <strong>{{ player.name }}</strong>
            <span>{{ gears[player.gear].name }}</span>
            <b v-if="player.ready">Siap</b>
          </template>
          <span v-else class="waiting">Menunggu teman…</span>
        </div>
      </div>
      <button id="lan-ready" class="plate primary" :disabled="room.players.length !== 2 || room.ready" @click="lan.ready">
        {{ room.ready ? 'Menunggu lawan siap' : 'Siap bertarung' }}
      </button>
      <button type="button" class="text-button" @click="lan.leave">Keluar ruang</button>
    </template>
  </dialog>
</template>

<style scoped>
dialog { text-align: center; }
.setup { display: grid; gap: 10px; text-align: left; padding: 6px 0; }
label, .code, .badge { font: 700 1.14rem/1.15 var(--headline); text-transform: uppercase; letter-spacing: .04em; }
input { width: 100%; min-width: 0; padding: 12px; border: 2px solid var(--edge); background: var(--well); border-radius: 9px; color: white; }
input::placeholder { color: var(--muted); }
.choice, .join, .code, .separator { display: flex; align-items: center; gap: 12px; }
.choice { font-size: .8rem; color: var(--muted); }
.choice img { width: 88px; }
.choice strong { display: block; color: var(--text); font: italic 900 1.4rem/1 var(--headline); text-transform: uppercase; }
.choice button { margin-left: auto; }
.separator { color: var(--muted); margin: 14px 0 2px; text-align: center; }
.separator::before, .separator::after { content: ''; height: 1px; background: var(--edge); flex: 1; }
#lan-pin { letter-spacing: .2em; font-weight: 700; text-align: center; }
.join button { flex: 0 0 38%; }
.status { margin-top: 14px; }
.code { justify-content: center; background: var(--well); padding: 12px; border-radius: 10px; }
.code strong { color: var(--gold); letter-spacing: .12em; font: 900 clamp(1.9rem, 8vw, 2.8rem)/1 var(--headline); }
.invite { margin-top: 12px; font-size: .9rem; color: var(--muted); }
.invite b { display: block; color: white; user-select: all; margin-top: 4px; }
.seats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 14px 0; }
.seats div { border-radius: 10px; background: var(--panel-2); padding: 12px 6px; display: grid; justify-items: center; gap: 4px; font-size: .87rem; }
.seats img { width: 100%; max-width: 145px; }
.seats strong { overflow-wrap: anywhere; font-size: 1rem; }
.seats b { color: var(--lime); }
.badge { color: var(--player); }
.seats div + div .badge { color: var(--rival); }
.waiting { color: var(--muted); }
#lan-ready { width: 100%; margin-bottom: 7px; }
</style>
