# Gear Bentur

Game duel gear 3D di browser. Dalam mode Komando, pilih serangan dan level, tangkis serangan lawan, lalu rebut momentum saat gear beradu. Dokumen kebutuhan produk ada di [PRD.md](PRD.md).

## Jalankan

Gunakan Node.js 22.12 atau versi yang lebih baru.

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1
```

Buka [http://127.0.0.1:4173](http://127.0.0.1:4173). Pilih gear (panah kiri kanan juga bisa), lalu tekan **Mulai duel**. Layar VS bisa dilewati dengan klik atau Enter. Mode utama adalah **Komando**. Gear bergerak otomatis di layar terbagi, dengan CPU di atas dan pemain di bawah. Kamera menyatu saat benturan. Di ponsel, ketuk tombol di arena dalam orientasi lanskap.

| Aksi | Keyboard | Stik standar |
| --- | --- | --- |
| Pilih Dash / Spin | ↑ / ↓ | Atas / bawah |
| Jalankan serangan Lv.1–4 | 1 / 2 / 3 / 4 | ○ / × / □ / △ |
| Tahan / Hindar | ← / → | Kiri / kanan |
| Adu kuat (tekan berulang secepat mungkin) | Spasi | ○ |
| Jurus ketika BT penuh | E | R1 |
| Jeda | Esc | Start |

Hindari Dash atau tahan Spin dan jurus. Untuk membalas serangan biasa, pilih gerakan dan level saat bertahan. TP pulih setiap pergantian aksi. Lv.1 selalu gratis. Menang dengan menghabiskan HP lawan atau unggul HP setelah waktu habis. [Panduan duel dan audio](docs/analisis-duel.md).

Pilih **Pengaturan → Mode duel → Klasik** untuk bermain dengan aturan keluar ring. A/D mengarahkan gear, Spasi mendorong dan menahan serangan jurus, E memanggil jurus.

Mode offline siap setelah indikator **Siap dimainkan offline** muncul. Riwayat dan pengaturan menggunakan IndexedDB pada profil browser dan alamat situs tersebut.

## Duel LAN dua pemain

Buka alamat game yang sama di dua perangkat yang satu Wi-Fi, misalnya versi GitHub Pages. Tekan **LAN**, isi nama pemain, lalu:

1. Pemain pertama menekan **Buat ruang** dan memberikan PIN 6 digit ke temannya.
2. Pemain kedua memasukkan PIN itu dan menekan **Gabung**.
3. Keduanya menekan **Siap bertarung**.

Duel memakai mode Komando. Pemain bergantian menyerang lebih dulu, jeda berlaku untuk kedua layar, dan ruang ditutup kalau salah satu pemain keluar.

Di situs statis, browser pemain pertama menjadi tuan rumah duel, jadi biarkan game-nya tetap terbuka. Kedua perangkat dipertemukan lewat server publik [PeerJS](https://peerjs.com) dan STUN Google, yang bisa melihat alamat IP pemain dan tidak menjamin selalu aktif. Setelah itu data duel lewat langsung antarperangkat (WebRTC). Internet dibutuhkan saat menyambung, dan Wi-Fi yang memisahkan antarperangkat (sering di kafe, hotel, atau jaringan tamu) bisa menggagalkan sambungan.

Tanpa internet, jalankan `npm run lan` di satu komputer, lalu buka alamat jaringan yang muncul (port 4180) di kedua perangkat. Game otomatis memakai server di komputer itu.

## Arena hanggar

[Lihat pratinjau duel Phoenix dan Tyrex](docs/arena-hangar.mp4). Di mode Komando, gear berakselerasi di lintasan lurus dan melambat saat menikung. Saat [adu kuat](docs/adu-kuat.jpg), tekan Spasi berulang atau ketuk bagian mana pun di bilah bawah. Biru milikmu, merah milik lawan. Tiap selisih satu level serangan memberi bonus tekanan 1,5 kepada gear dengan level lebih tinggi. Di mode Klasik, gear mulai dari dua marka panah. Aktifkan **Kurangi efek gerak** di pengaturan untuk mematikan jejak roda, kilat benturan, dan goyangan kamera.

## Gear

Garasi berisi sebelas gear, yaitu Skyfang, [Black Skyfang](docs/black-skyfang.png), Vortex, Raijin, Phoenix, Tyrex, Mantis, Onyx, [White Tiger](docs/whitetiger.png), [Mammoth](docs/mammoth.png), dan [Scorpion](docs/scorpion.png). Di garasi dan arena, pedang dan tombak bergerak maju mundur, kedua bor White Tiger berputar berlawanan arah, gergaji berputar, serta capit, rahang, dan gading Mammoth membuka dan menutup. Dua rol depan Onyx berputar mengikuti gerakan tombak. Ukuran tabrakan tetap sama selama animasi. Kalau **kurangi gerak** aktif, senjata diam.

Untuk senjata baru, beri nama objek Blender dengan awalan `thrust_` (maju mundur), `drill_` (berputar di poros depan), atau `snap_` (membuka menutup di engselnya).

## Main di HP

Jalankan `npm run build`, lalu `npx vite preview --host 0.0.0.0 --port 4180`, dan buka `http://<IP-komputer>:4180` di HP yang satu jaringan Wi-Fi. Menekan **Mulai duel** meminta layar penuh mendatar; di iPhone, pakai **Bagikan > Tambah ke Layar Utama**. Mode offline butuh HTTPS (misalnya GitHub Pages).

## Pengembangan

- `npm run dev` menjalankan server pengembangan.
- `npm test` memeriksa aturan ronde, fisika duel, antarmuka, dan kesesuaian model GLB dengan collider.
- `npm run build` membuat situs statis di `dist/`. Sajikan direktori itu melalui HTTPS untuk mode offline di luar localhost.
- Berkas `.blend` ada di `blender/` dan GLB ada di `public/models/`. Untuk mengekspor ulang aset dari skrip Blender, jalankan `blender -b --python-exit-code 1 --python blender/build_assets.py` dari akar repo. Mammoth dan roh jurusnya punya skrip sendiri, `build_mammoth.py` dan `build_mammoth_spirit.py`; White Tiger memakai `build_tiger.py`, dan Scorpion memakai `build_scorpion.py` serta `build_scorpion_spirit.py`.
