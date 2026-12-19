# Rancangan: Gear Bentur bergaya anime gear

Status: **disetujui** (19 Desember 2026), termasuk cara main campuran
Ukuran: proyek (tiga tahap)

## Maksud

Gim sekarang terasa seperti mobil kotak yang disetir di meja bundar. Yang diinginkan: rasa duel gear seperti di anime, dengan gear tajam berbilah, ring lonjong berdinding, hantaman yang memercik, dan gear yang terpental keluar.

Referensi: foto mainan, render gear biru bermoncong pedang, dan *Crush Gear Turbo* episode 1. Referensi dipakai untuk gaya. Nama, gear, corak, dan ring dibuat orisinal.

## Tujuan

- Tiga gear yang langsung terbaca sebagai gear petarung, dari kamera duel maupun garasi.
- Duel di ring lonjong: gear melaju sendiri, pemain ikut menentukan hasil.
- Antarmuka memakai Vue 3. Aset dibuat di Blender, diekspor ke GLB, dirender Three.js.

## Di luar cakupan

- Multiplayer, cerita, karakter, suara karakter.
- Meniru gear, logo, atau nama dari serialnya.
- TypeScript, router, Pinia.

## Yang membuatnya gagal

- Gear masih terlihat seperti mobil yang diberi sayap.
- Pemain hanya menonton tanpa bisa memengaruhi duel.
- Offline, riwayat, atau kontrol sentuh yang sekarang sudah jalan menjadi rusak.

## Pendekatan

### Cara main (dipilih: campuran)

| Pilihan | Untung | Rugi |
|---|---|---|
| Seperti anime: luncurkan lalu tonton, picu jurus | Paling mirip | Peran pemain kecil |
| Tetap disetir WASD | Perubahan paling sedikit | Kurang terasa anime gear |
| **Campuran (dipilih)**: gear melaju sendiri, pemain menyenggol arah, mendorong, memicu jurus | Rasa anime, pemain tetap berpengaruh | Fisika, AI, dan kontrol harus disetel ulang |

### Cara membangun

| Pilihan | Untung | Rugi |
|---|---|---|
| **Vue 3 untuk antarmuka, mesin gim tetap modul JS (dipilih)** | Aturan, penyimpanan, offline, dan tes dipakai ulang | Perlu jembatan antara loop gim dan state Vue |
| Vue + TresJS (Three.js deklaratif) | Scene ditulis sebagai komponen | Renderer ditulis ulang, tambah dependensi |
| Tulis ulang dari nol | Struktur bersih | Membuang kode yang sudah teruji |

## Rancangan

### Tahap 1: pindah ke Vue 3

Perilaku gim tidak berubah di tahap ini.

- Tambah `vue` dan `@vitejs/plugin-vue`. Komponen: garasi, HUD duel, overlay jeda dan hasil, dialog menu.
- `game.js`, `rules.js`, `renderer.js`, `storage.js`, `audio.js`, `offline.js` tidak mengimpor Vue.
- Satu composable memegang loop `requestAnimationFrame` dan menyalin ringkasan duel ke `shallowRef`. Objek Three.js dan Rapier tidak dibuat reaktif.
- Satu canvas dipakai bergantian oleh garasi dan duel, seperti sekarang.
- `style.css` dipertahankan.

### Tahap 2: tiga gear baru

Bahasa bentuk bersama: moncong senjata panjang, pelat pipi berbentuk perisai, inti berwarna di tengah, rangka terbuka, sayap belakang menyapu ke atas, pod runcing di sisi, roda tersembunyi di bawah.

| ID | Warna | Ciri | Sifat (tetap) |
|---|---|---|---|
| `lincah` | biru | satu bilah pedang, sayap tinggi, ramping | cepat |
| `genta` | jingga | tanduk ganda tebal, pod besar, lebar | berat |
| `nadi` | hijau | tombak bercabang U, sayap sedang | seimbang |

- Dibuat lewat `blender/build_assets.py`, diekspor ke `public/models/`.
- Pod sisi berputar saat duel. Node bernama `spin_*` tidak digabung saat ekspor (sekarang semua mesh digabung per material).
- `halfWidth`, `front`, `rear` di `config.js` mengikuti model. Jarak tabrakan yang sekarang tetap 3.9 di `game.js` dihitung dari ukuran gear.
- ID dipertahankan supaya riwayat lama tetap terbaca.

### Tahap 3: ring dan cara main baru

- Ring lonjong berdinding rendah, garis lintasan, lambang tengah orisinal, dua palang di atas lintasan (hiasan, tanpa tabrakan).
- Hitung mundur: pemain mengatur sudut luncur dengan A/D.
- Saat duel: gear melaju sendiri dan perlahan mencari lawan. A/D membelokkan lemah, Spasi mendorong.
- **Jurus**: meter terisi dari benturan. Saat penuh, tombol E (atau tombol sentuh) membuat hantaman berikutnya jauh lebih keras dalam waktu singkat. Lawan AI memakai aturan yang sama.
- **Terpental**: hantaman di atas ambang yang mendorong gear ke dinding melemparnya keluar. Simulasi tetap dua dimensi; lengkung terbangnya animasi.
- Percikan diperbanyak saat benturan dan gesekan dinding.
- Tetap sama: tiga ronde, 45 detik, HP, KO, waktu habis, seri, riwayat.
- `outsideArena`, AI, kontrol sentuh, teks bantuan, tes, dan `PRD.md` diperbarui mengikuti aturan ini.

## Batasan

- Unduhan aset inti maksimal 10 MB. Target 60 FPS laptop, 30 FPS ponsel.
- Offline dan IndexedDB tetap berfungsi, skema data tidak berubah.
- **Blender tidak saya temukan di komputer ini.** Tahap 2 dan 3 butuh Blender terpasang.

## Cara memastikan selesai

- Tahap 1: `npm test` dan `npm run build` lolos; alur garasi, duel, jeda, hasil, riwayat, pengaturan sama seperti sebelumnya di browser.
- Tahap 2: tiga gear diperiksa di garasi dan duel (arah, skala, pod berputar, collider).
- Tahap 3: tes baru untuk laju otomatis, jurus, dan terpental; satu pertandingan penuh bisa diselesaikan dengan keyboard dan sentuh.

## Diserahkan ke pengerja

Angka fisika (laju, kuat belok, ambang terpental, isi meter jurus), detail geometri, dan susunan komponen Vue. Disetel dengan mencoba di browser.

## Perubahan atas permintaan pengguna (2026-12-19)

Bagian ini menggantikan aturan HP di atas.

- Tidak ada nyawa atau HP. Gear kalah hanya kalau terlempar keluar ring.
- Benturan mendorong gear, mengisi meter jurus, dan bisa melemparnya ke luar.
- Supaya ronde pasti selesai, dinding melemah seiring waktu: pentalan makin kuat dan makin mudah keluar. Kalau waktu habis tanpa ada yang keluar, ronde seri.
- Efek jurus mengikuti gaya video acuan (game Crush Gear Turbo di PS1): duel berhenti sesaat, kamera mendekat ke penyerang, nama jurus tampil, garis kecepatan, semburan energi, lalu gear menerjang dengan kubah energi dan petir. Hantamannya memberi kilatan, ledakan cahaya, gelombang kejut, dan gerak lambat sesaat. Nama dan bentuk efek orisinal.
- "Kurangi efek gerak" mematikan gerak kamera, kilatan, guncangan, dan gerak lambat.
