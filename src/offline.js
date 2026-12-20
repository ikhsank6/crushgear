export async function prepareOffline(report, onUpdate) {
  if (!import.meta.env.PROD) {
    report('Mode pengembangan', false);
    return;
  }
  if (!('serviceWorker' in navigator)) {
    report('Mode offline belum tersedia', false);
    return;
  }

  const serviceWorker = navigator.serviceWorker;
  let controller = serviceWorker.controller;

  const check = worker => {
    if (!worker) return;
    const channel = new MessageChannel();
    channel.port1.onmessage = ({ data }) => {
      report(data.ready ? 'Siap dimainkan offline' : 'Mode offline belum siap', data.ready);
      channel.port1.close();
    };
    worker.postMessage('prepare-offline', [channel.port2]);
  };

  try {
    serviceWorker.addEventListener('controllerchange', () => {
      const previous = controller;
      controller = serviceWorker.controller;
      check(controller);
      if (previous && controller && previous !== controller) onUpdate();
    });
    const url = new URL('sw.js', new URL(import.meta.env.BASE_URL, document.baseURI));
    const registration = await serviceWorker.register(url, { updateViaCache: 'none' });
    // Cek pembaruan segera saat halaman dibuka atau pengguna kembali ke tab ini.
    registration.update().catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) registration.update().catch(() => {});
    });
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && !navigator.serviceWorker.controller) report('Mode offline belum siap', false);
    });
    check(controller);
  } catch (error) {
    console.warn('Aset offline belum berhasil disiapkan.', error);
    report('Mode offline belum siap', false);
  }
}
