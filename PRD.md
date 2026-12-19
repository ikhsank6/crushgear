# PRD Gear Bentur

- **Status** — Draf MVP
- **Platform** — Browser desktop dan ponsel
- **Teknologi** — Blender, glTF/GLB, Three.js, Rapier, Vue 3, dan IndexedDB

## 1. Ringkasan produk

Gear Bentur adalah judul kerja untuk game arena 3D tentang duel gear, kendaraan mini yang melaju sendiri di dalam ring berdinding, seperti adu mainan di anime. Pemain memilih satu gear, mengatur sudut luncurnya, lalu membantunya dengan senggolan, dorongan singkat, dan jurus untuk menghabiskan HP lawan atau melemparnya keluar ring. Satu pertandingan dirancang selesai dalam sekitar tiga menit.

Gambar referensi mengarahkan bentuk gear: mainan bermotor dengan roda drum, cangkang berlapis, dan senjata depan yang menonjol. Nama, siluet, corak, model, dan arena dibuat orisinal. Pemain memulai dari tautan dan bisa langsung memilih gear. Riwayat pertandingan dan pengaturan tersimpan di browser yang dipakai.

## 2. Ruang lingkup MVP

| Bagian | Cakupan |
| --- | --- |
| Mode | Duel solo 1 lawan 1 melawan AI dengan satu tingkat kesulitan awal. |
| Kendaraan | Tiga gear orisinal dan semuanya langsung tersedia. |
| Arena | Satu ring lonjong berdinding bergaya stadion. Gear memantul di dinding dan bisa terlempar keluar setelah hantaman keras. |
| Antarmuka | Menu utama, pemilihan kendaraan dengan pratinjau 3D, petunjuk kontrol, layar duel, jeda, hasil, riwayat, dan pengaturan. |
| Kontrol | Keyboard di desktop dan kontrol sentuh di ponsel. Layar duel di ponsel menggunakan orientasi lanskap. |
| Penyimpanan | Pengaturan dan 30 hasil terakhir tersimpan di IndexedDB. |
| Akses | Gim disajikan lewat hosting statis HTTPS. Mode offline siap setelah unduhan aset inti selesai. |

## 3. Pengalaman bermain

1. Pemain memilih gear, melihat perbedaan kecepatan, kendali, dan daya dorong, lalu menekan **Mulai duel**.
2. Gim memilih secara acak satu dari dua gear lainnya untuk lawan. Selama hitung mundur tiga detik, pemain mengatur sudut luncur.
3. Kedua gear dilepas dan melaju sendiri ke arah lawan. Pemain menyenggol arahnya, memakai dorongan untuk menambah momentum, dan memicu jurus saat meternya penuh. Kamera dari atas bersudut menampilkan seluruh ring.
4. Setelah pertandingan berakhir, layar hasil menampilkan skor ronde dan alasan ronde terakhir berakhir. Pemain bisa memilih **Main Lagi** dengan pasangan kendaraan yang sama, **Ganti Kendaraan**, atau **Menu Utama**.

### Aturan duel

- Pertandingan berlangsung maksimal tiga ronde, masing-masing 45 detik. Setiap ronde dimulai dengan 100 HP, energi dorongan penuh, dan posisi awal yang berseberangan.
- Gear memenangkan ronde jika HP lawan habis atau lawan terlempar keluar ring. Lawan terlempar kalau ia masih melayang akibat hantaman dan menabrak dinding dengan laju yang tinggi. Menabrak dinding karena berjalan sendiri hanya memantul. Jika kedua gear gugur pada langkah simulasi yang sama, ronde seri.
- Jika kedua gear masih bertahan saat waktu habis, gear dengan HP lebih tinggi memenangkan ronde. HP yang sama menghasilkan ronde seri. Ronde seri memberi nol poin. Pertandingan selesai saat satu pihak memenangkan dua ronde atau setelah ronde ketiga. Pihak dengan kemenangan ronde terbanyak menang. Skor ronde yang sama menghasilkan pertandingan seri.
- Kerusakan tabrakan dipengaruhi oleh laju benturan, sisi bodi yang terkena, selisih massa, dan siapa yang lebih kencang menyeruduk. Benturan di bawah ambang laju memberi nol kerusakan. Setiap benturan memisahkan kedua gear, dan jeda antarhit memberi waktu untuk berancang-ancang.
- Setiap benturan mengisi meter jurus. Saat penuh, jurus bisa dipicu sekali untuk memperbesar kerusakan dan pentalan hantaman berikutnya. Jurus habis setelah mengenai lawan atau setelah 1,5 detik.
- Dorongan menghabiskan energi dan mempercepat gear ke arah hadapnya. Energi terisi lagi setelah jeda singkat. AI mengikuti aturan HP, energi, dorongan, jurus, dan dinding yang sama dengan pemain. AI memakai sudut luncur yang berbeda tiap ronde, mendorong saat arah serang terbuka, dan memicu jurus saat penuh dan dekat.
- HUD menampilkan HP kedua gear, energi dan meter jurus pemain, timer, dan skor ronde. Saat tab berpindah atau pemain menjeda, timer serta simulasi berhenti dan input aktif dibersihkan. Pemain melanjutkan duel dari menu jeda.

### Kendaraan

| Nama kerja | Gaya bermain | Arahan aset Blender |
| --- | --- | --- |
| Lincah | Paling lincah disenggol dan paling cepat, dengan daya dorong lebih rendah. | Bodi biru dengan pedang depan, kanopi, pelindung samping, dan sayap belakang bercorak api. |
| Genta | Paling berat, dengan akselerasi lebih lambat dan dorongan paling kuat. | Bodi merah dengan sepasang capit, garis peringatan kuning, dan sirip tengah. |
| Nadi | Seimbang untuk pemula. | Bodi hitam dan kuning dengan tanduk sabit, tombak depan, dan sayap rel kuning. |

### Kontrol

| Aksi | Keyboard | Sentuh |
| --- | --- | --- |
| Sudut luncur (hitung mundur) | A/D atau panah kiri/kanan | Joystick kiri/kanan |
| Senggol gear yang melaju | A/D atau panah kiri/kanan | Joystick kiri/kanan |
| Dorongan | Spasi | Tombol **Dorong** |
| Jurus | E | Tombol **Jurus** |
| Jeda | Esc | Tombol **Jeda** |

Joystick, Dorong, dan Jurus dapat digunakan bersamaan. Pengaturan menyediakan volume, pengurangan efek gerak, dan kualitas grafis. Penanda pemain dan lawan memakai label atau bentuk yang tetap bisa dibedakan saat warna terlihat serupa.

## 4. Arsitektur web dan alur aset

- Seluruh logika pertandingan, simulasi fisika, AI, antarmuka, dan penyimpanan berjalan di browser. Host HTTPS hanya menyajikan berkas statis. IndexedDB menjadi satu-satunya basis data permainan.
- Antarmuka ditulis dengan Vue 3. Modul permainan (aturan, fisika, render, penyimpanan, audio, offline) adalah JavaScript biasa tanpa ketergantungan pada Vue. Three.js merender gear, arena, kamera, dan efek. Rapier menjalankan gerak dan tabrakan antargear dengan langkah simulasi tetap. Dinding ring dihitung sendiri supaya gear cepat tidak menembusnya. Model visual dan collider sederhana dipisah supaya tabrakan bisa disetel tanpa mengubah mesh.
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
| AC-02 | Tabrakan mengurangi HP dan mengisi meter jurus, dorongan menguras energi, dan ring-out, KO, batas waktu, serta gugur bersamaan memberi hasil ronde sesuai aturan. Adu skor pertandingan dan hasil seri diverifikasi. |
| AC-03 | Duel dapat diselesaikan dengan keyboard dan dengan sentuhan. Pemain sentuh bisa menyenggol sambil mendorong dan memicu jurus. Pergantian tab menjeda duel dan input lama terlepas saat permainan dilanjutkan. |
| AC-04 | Setelah pemuatan ulang halaman, riwayat dan pengaturan tetap tersedia di browser yang sama. Penyimpanan ulang untuk ID yang sama menghasilkan satu entri. Saat hasil ke-31 masuk, riwayat menyisakan 30 hasil terbaru. |
| AC-05 | Dengan penyimpanan diblokir atau penulisan disimulasikan gagal, duel tetap berakhir dan hasil tampil. Antarmuka melaporkan status penyimpanan dengan benar. Jika akses kembali tersedia dalam sesi, percobaan ulang berhasil. |
| AC-06 | Setelah status offline siap, putus koneksi dan buka ulang aplikasi. Pemain dapat memilih kendaraan, menyelesaikan duel, dan menyimpan hasil lokal. |
| AC-07 | Penghapusan data yang dikonfirmasi mengosongkan riwayat dan memulihkan pengaturan bawaan setelah pemuatan ulang. Peningkatan versi skema dengan data lama mempertahankan riwayat serta pengaturan. |
| AC-08 | Uji alur utama pada Chrome, Firefox, dan Safari desktop, Chrome Android, serta Safari iOS dengan WebGL 2. Ukur FPS serta ukuran unduhan sesuai target. Tampilkan pesan yang dapat dibaca jika perangkat gagal menyiapkan rendering 3D. |

## 7. Tahapan pengerjaan

1. **Prototipe duel.** Gunakan bentuk sederhana untuk menguji input, kamera, tabrakan, AI, dan aturan ronde. Sesuaikan laju, kendali, dan dorongan sampai ketiga kendaraan terasa berbeda.
2. **Konten dan alur permainan.** Buat tiga kendaraan dan satu arena di Blender, integrasikan GLB serta audio, lalu selesaikan menu, kontrol sentuh, HUD, jeda, dan layar hasil.
3. **Penyimpanan dan rilis.** Tambahkan IndexedDB, cache offline, dan status kegagalan. Jalankan kriteria penerimaan pada perangkat target sebelum menerbitkan build statis.
