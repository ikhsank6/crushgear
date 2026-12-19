# Gear Bentur

Game duel gear 3D di browser: atur sudut luncur, bantu gearmu, dan lempar lawan keluar ring. Dokumen kebutuhan produk ada di [PRD.md](PRD.md).

## Jalankan

Gunakan Node.js 22.12 atau versi yang lebih baru.

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1
```

Buka [http://127.0.0.1:4173](http://127.0.0.1:4173). Pilih gear (panah kiri kanan juga bisa), lalu tekan **Mulai duel**. Layar VS bisa dilewati dengan klik atau Enter. Gear melaju sendiri. **A** **D** atau panah kiri kanan mengatur sudut luncur dan menyenggol, **Spasi** mendorong, **E** memicu jurus saat meternya penuh, dan **Esc** menjeda. Di ponsel, gunakan joystick serta tombol **Dorong** dan **Jurus** dalam orientasi lanskap.

Mode offline siap setelah indikator **Siap dimainkan offline** muncul. Riwayat dan pengaturan menggunakan IndexedDB pada profil browser dan alamat situs tersebut.

## Pengembangan

- `npm run dev` menjalankan server pengembangan.
- `npm test` memeriksa aturan ronde, fisika duel, antarmuka, dan kesesuaian model GLB dengan collider.
- `npm run build` membuat situs statis di `dist/`. Sajikan direktori itu melalui HTTPS untuk mode offline di luar localhost.
- Berkas `.blend` ada di `blender/` dan GLB ada di `public/models/`. Untuk mengekspor ulang aset dari skrip Blender, jalankan `blender -b --python-exit-code 1 --python blender/build_assets.py` dari akar repo.
