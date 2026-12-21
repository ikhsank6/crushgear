# Duel berbasis perintah untuk Gear Bentur

Referensi yang dianalisis adalah [Gekitou! Crush Gear Turbo (PS1) — Gameplay, haicool](https://www.youtube.com/watch?v=TlvQlmQA-uQ). Bagian yang paling menentukan cara bermain adalah jeda singkat sebelum dua gear bertemu. Saat kendaraan bergerak sendiri, pemain membaca tindakan lawan dan memilih respons. Kamera lalu memperlihatkan akibat dari keputusan itu.

**Status proyek** — Duel Komando menjadi mode utama. Aturan di versi web merupakan adaptasi orisinal. Waktu memilih, biaya TP, meter BT, perhitungan kerusakan, dan jendela adu kuat ditentukan untuk game ini. Mode Klasik dengan aturan keluar ring tetap tersedia di Pengaturan.

## Membaca satu pertukaran serangan

| Waktu video | Yang terlihat atau terdengar | Keputusan pemain |
| --- | --- | --- |
| [00:40](https://www.youtube.com/watch?v=TlvQlmQA-uQ&t=40s) dan [01:30](https://www.youtube.com/watch?v=TlvQlmQA-uQ&t=90s) | Pilihan pilot dan gear muncul pada tahap terpisah. | Pilih pilot, kemudian kendaraan. |
| [03:18](https://www.youtube.com/watch?v=TlvQlmQA-uQ&t=198s) | Layar terbagi atas dan bawah. Ada indikator HP, TP, BT. Teks meminta tombol arah untuk memilih perintah. Panel bawah sudah menampilkan Spin. | Pilih aksi, lalu pilih level serangan. |
| [03:20–03:29](https://www.youtube.com/watch?v=TlvQlmQA-uQ&t=200s) | Hitung mundur diikuti peralihan ke satu kamera, seruan pilot, percikan, hantaman, dan perubahan HP. | Pihak yang diserang perlu merespons sebelum waktu habis. |
| [03:45](https://www.youtube.com/watch?v=TlvQlmQA-uQ&t=225s) | Saat gear saling menekan, simbol ○ muncul di kedua sisi. Deru dan gesekan bertahan lebih lama dibandingkan bunyi tabrakan biasa. | Ada perintah tambahan saat beradu. Rekaman tidak memperlihatkan apakah tombol perlu ditekan berkali-kali atau dengan timing tertentu. |
| [04:00](https://www.youtube.com/watch?v=TlvQlmQA-uQ&t=240s) | Panel pertahanan menampilkan × untuk menghindar dan ○ untuk menahan. | Pilih salah satu sebelum hitung mundur berakhir. |
| [04:40](https://www.youtube.com/watch?v=TlvQlmQA-uQ&t=280s) | Dash memiliki pilihan level yang sama dengan Spin. | ○ memilih Lv1, × Lv2, □ Lv3, △ Lv4. Arti tombol mengikuti fase. |
| [05:09–05:36](https://www.youtube.com/watch?v=TlvQlmQA-uQ&t=309s) | Nada mesin naik, terdengar rentetan ketukan, desing, lalu hantaman panjang. Musik kembali menonjol di sela efek. | Urutan bunyi membantu pemain mengikuti jurus saat kamera berganti. |
| [13:58–14:00](https://www.youtube.com/watch?v=TlvQlmQA-uQ&t=838s) | Petunjuk bawah menyebut arah kiri untuk membuka pilihan bertahan atau menghindar. Petunjuk berikutnya menyebut perintah serangan untuk membalas. | Pemain dapat mencoba serangan balik. |

Video tidak memperlihatkan input fisik pemain. Arah pasti untuk setiap serangan, biaya TP, fungsi rinci BT, rumus kerusakan, dan syarat kemenangan lengkap belum dapat dipastikan.

## Cara memainkan Duel Komando

Arena Komando 60% lebih panjang dan lebar daripada arena Klasik. Kedua gear mengambil jalur yang berbeda di tikungan. Waktu memilih serangan dan merespons lawan sama-sama tiga detik.

1. **Pilih serangan.** Pemain berada di bawah, CPU di atas. Pilih Dash dengan ↑ atau Spin dengan ↓. Pilih level dengan 1–4 untuk langsung meluncur. Ketuk tombol yang sama di layar sentuh. Jika kesempatan terlewat, lawan mendapat serangan bebas.
2. **Kelola TP dan BT.** Level 1, 2, 3, dan 4 membutuhkan 0, 18, 36, dan 56 TP. Pemulihan tiap pertukaran adalah 21 TP. Saat BT mencapai 100, tekan E untuk memanggil roh gear.
3. **Respons dalam tiga detik.** Tekan → untuk menghindari Dash atau ← untuk menahan Spin dan jurus. Spin menyapu lawan yang mencoba menghindar. Gear berputar dua kali pada Lv.1–2 atau tiga kali pada Lv.3–4 saat mendekat. Putaran berlanjut saat beradu. Untuk membalas serangan biasa, pilih gerakan dan level.
4. **Menangkan adu kuat.** Saat kedua gear menyerang bersamaan, tekan Spasi atau tombol **Tekan Terus!** berulang kali selama 2,4 detik. Level serangan yang lebih tinggi memberi keunggulan awal. Melawan CPU, tingkat kesulitan menentukan kecepatan tekan lawan.
5. **Menangkan dua ronde.** Kosongkan HP lawan atau ungguli HP-nya setelah waktu 60 detik habis. Serangan yang sudah dimulai tetap diselesaikan. Jika HP sama, ronde seri. Pertandingan berlangsung paling banyak tiga ronde.

Stik dengan pemetaan standar mendukung tombol arah, ○ × □ △ untuk level 1–4, ○ untuk adu kuat, R1 untuk jurus, dan Start untuk jeda. Riwayat beserta nama mode tersimpan di IndexedDB browser.

## Audio yang sudah terpasang

[Dengarkan simulasi Skyfang melawan Vortex, sekitar 11 detik](./contoh-audio-duel.mp3). Contoh ini menyusun pemicu suara di mesin audio web untuk memperdengarkan peluncuran, tabrakan, pertahanan, jurus, dan akhir duel dalam waktu singkat.

- Musik orisinal *Lintasan Baja* mulai saat gear dilepas. Musik tetap berjalan selama animasi jurus dan merendah ketika pilot berbicara. Tombol musik di garasi juga mengatur musik pertarungan.
- Nada motor mengikuti kecepatan. Dorong menaikkan nada motor dan mempercepat suara gesekan ketika gear bersentuhan.
- Fase adu kuat memicu gesekan dalam mode Komando. Dalam mode Klasik, kontak fisik dari Rapier memicunya. Hantaman menambahkan denting baja sesuai kekuatan benturannya. Ketika gear terpisah, suara gesekan mereda.
- Suara pilot, peluncuran, perisai, dan ledakan memakai aset proyek. Musik arena dan denting baja dibuat khusus untuk versi web. Tidak ada rekaman dari video yang dimasukkan ke game.
