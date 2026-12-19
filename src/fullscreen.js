// Di HP, duel dimainkan layar penuh dan mendatar. iPhone tidak menyediakan layar penuh untuk
// halaman biasa; di sana pemain bisa memasang game ke layar utama.
export async function enterLandscape(page = document, display = screen, touch = matchMedia('(pointer: coarse)').matches) {
  if (!touch) return;
  try {
    // Harus dipanggil langsung dari ketukan, sebelum menunggu apa pun.
    if (!page.fullscreenElement) await page.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await display.orientation?.lock?.('landscape');
  } catch {
    // Browser menolak: permainan tetap jalan, dan layar tegak memunculkan ajakan memutar HP.
  }
}
