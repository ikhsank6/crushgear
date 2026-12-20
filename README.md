# Gear Bentur

Game duel gear 3D di browser: atur sudut luncur, bantu gearmu, dan lempar lawan keluar ring. Dokumen kebutuhan produk ada di [PRD.md](PRD.md).

## Jalankan

Gunakan Node.js 22.12 atau versi yang lebih baru.

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1
```

Buka [http://127.0.0.1:4173](http://127.0.0.1:4173). Pilih gear (panah kiri kanan juga bisa), lalu tekan **Mulai duel**. Layar VS bisa dilewati dengan klik atau Enter. Gear melaju sendiri. **A** **D** atau panah kiri kanan mengatur sudut luncur dan menyenggol, **Spasi** mendorong, **E** memanggil roh jurus saat meternya penuh (tahan **Spasi** saat lawan memanggil untuk bertahan), dan **Esc** menjeda. Di ponsel, gunakan joystick serta tombol **Dorong** dan **Jurus** dalam orientasi lanskap.

Mode offline siap setelah indikator **Siap dimainkan offline** muncul. Riwayat dan pengaturan menggunakan IndexedDB pada profil browser dan alamat situs tersebut.

## Gear

Garasi berisi delapan gear, yaitu Skyfang, [Black Skyfang](docs/black-skyfang.png), Vortex, Raijin, Phoenix, Tyrex, Mantis, dan Onyx. Di garasi dan arena, pedang dan tombak bergerak maju mundur, bor dan gergaji berputar, serta capit dan rahang membuka dan menutup. Dua rol depan Onyx berputar mengikuti gerakan tombak. Ukuran tabrakan tetap sama selama animasi. Kalau **kurangi gerak** aktif, senjata diam.

Untuk senjata baru, beri nama objek Blender dengan awalan `thrust_` (maju mundur), `drill_` (berputar di poros depan), atau `snap_` (membuka menutup di engselnya).

## Main di HP

Jalankan `npm run build`, lalu `npx vite preview --host 0.0.0.0 --port 4180`, dan buka `http://<IP-komputer>:4180` di HP yang satu jaringan Wi-Fi. Menekan **Mulai duel** meminta layar penuh mendatar; di iPhone, pakai **Bagikan > Tambah ke Layar Utama**. Mode offline butuh HTTPS (misalnya GitHub Pages).

## Pengembangan

- `npm run dev` menjalankan server pengembangan.
- `npm test` memeriksa aturan ronde, fisika duel, antarmuka, dan kesesuaian model GLB dengan collider.
- `npm run build` membuat situs statis di `dist/`. Sajikan direktori itu melalui HTTPS untuk mode offline di luar localhost.
- Berkas `.blend` ada di `blender/` dan GLB ada di `public/models/`. Untuk mengekspor ulang aset dari skrip Blender, jalankan `blender -b --python-exit-code 1 --python blender/build_assets.py` dari akar repo.
