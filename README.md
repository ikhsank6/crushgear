# Gear Bentur

Game duel kendaraan mini 3D di browser. Dokumen kebutuhan produk ada di [PRD.md](PRD.md).

## Jalankan

Gunakan Node.js 22.12 atau versi yang lebih baru.

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1
```

Buka [http://127.0.0.1:4173](http://127.0.0.1:4173). Pilih kendaraan, lalu tekan **Mulai duel**. Gunakan **WASD** atau tombol panah untuk berkendara, **Spasi** untuk dorongan, dan **Esc** untuk jeda. Di ponsel, gunakan joystick serta tombol **Dorong** dalam orientasi lanskap.

Mode offline siap setelah indikator **Siap dimainkan offline** muncul. Riwayat dan pengaturan menggunakan IndexedDB pada profil browser dan alamat situs tersebut.

## Pengembangan

- `npm run dev` menjalankan server pengembangan.
- `npm test` memeriksa aturan ronde, skor, dorongan, dan tabrakan Rapier.
- `npm run build` membuat situs statis di `dist/`. Sajikan direktori itu melalui HTTPS untuk mode offline di luar localhost.
- Berkas `.blend` ada di `blender/` dan GLB ada di `public/models/`. Untuk mengekspor ulang aset dari skrip Blender, jalankan `blender -b --python-exit-code 1 --python blender/build_assets.py` dari akar repo.
