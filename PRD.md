# PRD Gear Bentur

- **Status** — Draf MVP
- **Platform** — Browser desktop dan ponsel
- **Teknologi** — Blender, JavaScript, Three.js, Rapier, dan IndexedDB

## 1. Ringkasan produk

Gear Bentur adalah judul kerja untuk game arena 3D tentang duel kendaraan mini. Pemain memilih satu kendaraan, menghadapi lawan AI, lalu menggunakan momentum, manuver, dan dorongan singkat untuk merusak lawan atau mengeluarkannya dari arena. Satu pertandingan dirancang selesai dalam sekitar tiga menit.

Gambar referensi mengarahkan desain ke kendaraan mini dengan bentuk yang mudah dikenali, warna yang kuat, dan komponen depan yang menonjol. Nama, siluet, corak, dan model kendaraan dibuat orisinal. Pemain memulai dari tautan dan bisa langsung memilih kendaraan. Riwayat pertandingan dan pengaturan tersimpan di browser yang dipakai.

## 2. Ruang lingkup MVP

| Bagian | Cakupan |
| --- | --- |
| Mode | Duel solo 1 lawan 1 melawan AI dengan satu tingkat kesulitan awal. |
| Kendaraan | Tiga kendaraan orisinal dan semuanya langsung tersedia. |
| Arena | Satu arena bundar bergaya meja bengkel, dengan tepi terbuka dan garis batas yang jelas. |
| Antarmuka | Menu utama, pemilihan kendaraan dengan pratinjau 3D, petunjuk kontrol, layar duel, jeda, hasil, riwayat, dan pengaturan. |
| Kontrol | Keyboard di desktop dan kontrol sentuh di ponsel. Layar duel di ponsel menggunakan orientasi lanskap. |
| Penyimpanan | Pengaturan dan 30 hasil terakhir tersimpan di IndexedDB. |
| Akses | Gim disajikan lewat hosting statis HTTPS. Mode offline siap setelah unduhan aset inti selesai. |

## 3. Pengalaman bermain

1. Pemain menekan **Main**, memilih kendaraan, dan melihat perbedaan kecepatan, kendali, serta daya dorong.
2. Gim memilih secara acak satu dari dua kendaraan lainnya untuk lawan. Pemain melihat arena, petunjuk kontrol, dan hitung mundur tiga detik.
3. Pemain mengemudi untuk mencari sudut tabrakan, lalu memakai dorongan untuk menambah momentum. Kamera dari atas bersudut menampilkan kedua kendaraan dan batas arena.
4. Setelah pertandingan berakhir, layar hasil menampilkan skor ronde dan alasan ronde terakhir berakhir. Pemain bisa memilih **Main Lagi** dengan pasangan kendaraan yang sama, **Ganti Kendaraan**, atau **Menu Utama**.

### Aturan duel

- Pertandingan berlangsung maksimal tiga ronde, masing-masing 45 detik. Setiap ronde dimulai dengan 100 HP, energi dorongan penuh, dan posisi awal yang berseberangan.
- Kendaraan memenangkan ronde jika lawan mencapai 0 HP atau seluruh bodi lawan melewati batas arena. Kedua kondisi diperiksa pada langkah simulasi yang sama. Jika kedua kendaraan gugur pada langkah tersebut, ronde seri.
- Jika kedua kendaraan masih bertahan saat waktu habis, kendaraan dengan HP lebih tinggi memenangkan ronde. HP yang sama menghasilkan ronde seri. Ronde seri memberi nol poin. Pertandingan selesai saat satu pihak memenangkan dua ronde atau setelah ronde ketiga. Pihak dengan kemenangan ronde terbanyak menang. Skor ronde yang sama menghasilkan pertandingan seri.
- Kerusakan tabrakan dipengaruhi oleh laju benturan dan sisi bodi yang terkena. Benturan di bawah ambang laju memberi nol kerusakan. Saat kedua bodi tetap bersentuhan, jeda antarhit memberi waktu untuk bermanuver.
- Dorongan menghabiskan energi dan mempercepat kendaraan ke arah hadapnya. Energi terisi lagi setelah jeda singkat. AI mengikuti aturan HP, energi, dorongan, dan batas arena yang sama dengan pemain. AI mendekati lawan, memakai dorongan ketika arah serang terbuka, dan berusaha kembali ke tengah saat mendekati tepi.
- HUD menampilkan HP kedua kendaraan, energi pemain, timer, dan skor ronde. Saat tab berpindah atau pemain menjeda, timer serta simulasi berhenti dan input aktif dibersihkan. Pemain melanjutkan duel dari menu jeda.

### Kendaraan

| Nama kerja | Gaya bermain | Arahan aset Blender |
| --- | --- | --- |
| Lincah | Cepat berbelok untuk menyerang dari samping, dengan daya dorong lebih rendah. | Bodi rendah berwarna biru muda, roda terbuka, dan pelindung depan melengkung. |
| Genta | Berat dan kuat saat bertabrakan dari depan, dengan akselerasi lebih lambat. | Bodi lebar berwarna jingga, roda besar, dan bumper persegi bertingkat. |
| Nadi | Seimbang untuk pemula, dengan akselerasi dan kemampuan belok menengah. | Bodi kompak berwarna hijau, panel atas membulat, dan pelindung depan berbentuk U. |

### Kontrol

| Aksi | Keyboard | Sentuh |
| --- | --- | --- |
| Maju dan mundur | W/S atau panah atas/bawah | Joystick virtual atas/bawah |
| Belok | A/D atau panah kiri/kanan | Joystick virtual kiri/kanan |
| Dorongan | Spasi | Tombol **Dorong** |
| Jeda | Esc | Tombol **Jeda** |

Joystick dan tombol dorongan dapat digunakan bersamaan. Pengaturan menyediakan volume, pengurangan efek gerak, dan kualitas grafis. Penanda pemain dan lawan memakai label atau bentuk yang tetap bisa dibedakan saat warna terlihat serupa.

## 4. Arsitektur web dan alur aset

- Seluruh logika pertandingan, simulasi fisika, AI, antarmuka, dan penyimpanan berjalan di browser. Host HTTPS hanya menyajikan berkas statis. IndexedDB menjadi satu-satunya basis data permainan.
- JavaScript mengelola input, aturan pertandingan, dan antarmuka HTML/CSS. Three.js merender kendaraan, arena, kamera, dan efek. Rapier menjalankan gerak dan tabrakan dengan langkah simulasi tetap. Model visual dan collider sederhana dipisah supaya tabrakan bisa disetel tanpa mengubah mesh.
- Kendaraan dan arena dibuat di Blender, dengan skala yang konsisten, titik asal yang sesuai untuk gerakan bodi dan roda, serta arah depan yang disepakati. Simpan sumber sebagai `.blend` dan ekspor aset runtime sebagai glTF biner `.glb`. Periksa orientasi, ukuran, material, dan posisi collider di browser sebelum aset diterima.
- Service worker menyimpan berkas aplikasi, model, dan audio inti di Cache Storage. Status **Siap dimainkan offline** tampil setelah seluruh aset inti dapat dimuat dari cache. Versi aset dikelola per rilis agar pembaruan dapat dipasang sebagai satu paket tanpa memutus duel aktif.
- Target awal frame rate median selama satu pertandingan penuh adalah 60 FPS pada laptop referensi dan 30 FPS pada ponsel kelas menengah dengan kualitas rendah. Tetapkan perangkat uji pada tahap prototipe. Target unduhan aset inti maksimal 10 MB pada kunjungan pertama.

## 5. Penyimpanan di browser

Gunakan basis data IndexedDB `gear-bentur` dengan skema awal versi 1.

| Object store | Kunci | Data |
| --- | --- | --- |
| `settings` | `player` | Volume, pengurangan efek gerak, dan kualitas grafis. |
| `matches` | `matchId` | Waktu selesai, ID kendaraan pemain dan lawan, hasil menang/kalah/seri, skor ronde, serta alasan akhir tiap ronde. Gunakan indeks `finishedAt` untuk menampilkan hasil terbaru. |

- Simpan hasil saat pertandingan selesai. Gunakan ID pertandingan yang stabil dan satu transaksi untuk menyimpan hasil serta membuang riwayat yang melebihi 30 entri. Percobaan ulang menggunakan ID yang sama.
- Baca pengaturan ketika aplikasi dibuka. Sediakan nilai bawaan untuk profil baru dan pertahankan data yang ada lewat migrasi skema saat versi berubah.
- Jika IndexedDB gagal dibuka atau penulisan gagal, sesi tetap dapat dimainkan. Tampilkan status bahwa perubahan belum tersimpan dan sediakan percobaan ulang untuk penyimpanan yang gagal selama sesi masih terbuka. Tampilkan status tersimpan setelah transaksi berhasil.
- Sediakan **Hapus Data Lokal** dengan konfirmasi. Jika penghapusan berhasil, riwayat menjadi kosong dan pengaturan kembali ke nilai bawaan. Progres bergantung pada data situs di browser dan profil perangkat yang digunakan.

## 6. Kriteria penerimaan MVP

| ID | Skenario dan hasil yang harus terlihat |
| --- | --- |
| AC-01 | Dari kunjungan pertama, pemain bisa memilih satu dari tiga kendaraan, memulai duel, menyelesaikannya, melihat hasil, dan memulai ulang dari layar hasil. |
| AC-02 | Tabrakan mengurangi HP, dorongan menguras energi, dan ring-out, KO, batas waktu, serta gugur bersamaan memberi hasil ronde sesuai aturan. Adu skor pertandingan dan hasil seri diverifikasi. |
| AC-03 | Duel dapat diselesaikan dengan keyboard dan dengan sentuhan. Pemain sentuh bisa mengemudi sambil mendorong. Pergantian tab menjeda duel dan input lama terlepas saat permainan dilanjutkan. |
| AC-04 | Setelah pemuatan ulang halaman, riwayat dan pengaturan tetap tersedia di browser yang sama. Penyimpanan ulang untuk ID yang sama menghasilkan satu entri. Saat hasil ke-31 masuk, riwayat menyisakan 30 hasil terbaru. |
| AC-05 | Dengan penyimpanan diblokir atau penulisan disimulasikan gagal, duel tetap berakhir dan hasil tampil. Antarmuka melaporkan status penyimpanan dengan benar. Jika akses kembali tersedia dalam sesi, percobaan ulang berhasil. |
| AC-06 | Setelah status offline siap, putus koneksi dan buka ulang aplikasi. Pemain dapat memilih kendaraan, menyelesaikan duel, dan menyimpan hasil lokal. |
| AC-07 | Penghapusan data yang dikonfirmasi mengosongkan riwayat dan memulihkan pengaturan bawaan setelah pemuatan ulang. Peningkatan versi skema dengan data lama mempertahankan riwayat serta pengaturan. |
| AC-08 | Uji alur utama pada Chrome, Firefox, dan Safari desktop, Chrome Android, serta Safari iOS dengan WebGL 2. Ukur FPS serta ukuran unduhan sesuai target. Tampilkan pesan yang dapat dibaca jika perangkat gagal menyiapkan rendering 3D. |

## 7. Tahapan pengerjaan

1. **Prototipe duel.** Gunakan bentuk sederhana untuk menguji input, kamera, tabrakan, AI, dan aturan ronde. Sesuaikan laju, kendali, dan dorongan sampai ketiga kendaraan terasa berbeda.
2. **Konten dan alur permainan.** Buat tiga kendaraan dan satu arena di Blender, integrasikan GLB serta audio, lalu selesaikan menu, kontrol sentuh, HUD, jeda, dan layar hasil.
3. **Penyimpanan dan rilis.** Tambahkan IndexedDB, cache offline, dan status kegagalan. Jalankan kriteria penerimaan pada perangkat target sebelum menerbitkan build statis.
