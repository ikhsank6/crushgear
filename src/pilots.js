import lincah from './assets/pilots/lincah.webp';
import genta from './assets/pilots/genta.webp';
import nadi from './assets/pilots/nadi.webp';
import phoenix from './assets/pilots/phoenix.webp';
import tyrex from './assets/pilots/tyrex.webp';
import mantis from './assets/pilots/mantis.webp';
import onyx from './assets/pilots/onyx.webp';
import rei from './assets/pilots/rei.webp';
import whitetiger from './assets/pilots/whitetiger.webp';
import mammoth from './assets/pilots/mammoth.webp';
import scorpion from './assets/pilots/scorpion.webp';

// Profil pilot anime pemilik setiap gear: potret transparan, dialog cut-in, dan setelan suara teriakan.
export const pilots = {
  lincah: {
    name: 'Sora',
    line: 'Maju, Skyfang! Tebasan Angin!',
    callout: 'Tebasan Angin!',
    portrait: lincah,
    voice: { pitch: 1.25, rate: 1.18, female: false },
  },
  'black-skyfang': {
    name: 'Rei',
    line: 'Black Skyfang, belah kegelapan!',
    callout: 'Tebasan Gerhana!',
    portrait: rei,
    voice: { pitch: 1.04, rate: 1.12, female: false },
  },
  genta: {
    name: 'Genta',
    line: 'Tak bisa lolos. Naga Pusaran!',
    callout: 'Naga Pusaran!',
    portrait: genta,
    voice: { pitch: 0.88, rate: 1.05, female: false },
  },
  nadi: {
    name: 'Raiden',
    line: 'Sambar mereka! Seruduk Halilintar!',
    callout: 'Seruduk Halilintar!',
    portrait: nadi,
    voice: { pitch: 1.28, rate: 1.24, female: false },
  },
  phoenix: {
    name: 'Akira',
    line: 'Terbang tinggi! Cakar Surya!',
    callout: 'Cakar Surya!',
    portrait: phoenix,
    voice: { pitch: 1.38, rate: 1.2, female: true },
  },
  tyrex: {
    name: 'Riku',
    line: 'Hancurkan semua! Rahang Baja!',
    callout: 'Rahang Baja!',
    portrait: tyrex,
    voice: { pitch: 0.82, rate: 1.22, female: false },
  },
  mantis: {
    name: 'Hana',
    line: 'Terbelah dua! Gergaji Kembar!',
    callout: 'Gergaji Kembar!',
    portrait: mantis,
    voice: { pitch: 1.32, rate: 1.15, female: true },
  },
  onyx: {
    name: 'Kuro',
    line: 'Lenyap dalam gelap. Lubang Hitam!',
    callout: 'Lubang Hitam!',
    portrait: onyx,
    voice: { pitch: 0.78, rate: 1.02, female: false },
  },
  whitetiger: {
    name: 'Ren',
    line: 'Terjang, White Tiger! Taring Kembar!',
    callout: 'Taring Kembar!',
    portrait: whitetiger,
    voice: { pitch: 1.09, rate: 1.19, female: false },
  },
  mammoth: {
    name: 'Bima',
    line: 'Guncang arena, Mammoth! Gading Gempa!',
    callout: 'Gading Gempa!',
    portrait: mammoth,
    voice: { pitch: 0.84, rate: 1.08, female: false },
  },
  scorpion: {
    name: 'Laras',
    line: 'Tak ada jalan lari. Sengat Racun!',
    callout: 'Sengat Racun!',
    portrait: scorpion,
    voice: { pitch: 1.22, rate: 1.1, female: true },
  },
};
