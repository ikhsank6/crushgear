export async function prepareOffline(report) {
  if (!import.meta.env.PROD) {
    report('Mode pengembangan', false);
    return;
  }
  if (!('serviceWorker' in navigator)) {
    report('Mode offline belum tersedia', false);
    return;
  }

  const check = async () => {
    const worker = navigator.serviceWorker.controller;
    if (!worker) return;
    const channel = new MessageChannel();
    channel.port1.onmessage = ({ data }) => {
      report(data.ready ? 'Siap dimainkan offline' : 'Mode offline belum siap', data.ready);
      channel.port1.close();
    };
    worker.postMessage('prepare-offline', [channel.port2]);
  };

  try {
    navigator.serviceWorker.addEventListener('controllerchange', check);
    const url = new URL('sw.js', new URL(import.meta.env.BASE_URL, document.baseURI));
    const registration = await navigator.serviceWorker.register(url);
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && !navigator.serviceWorker.controller) report('Mode offline belum siap', false);
    });
    await check();
  } catch (error) {
    console.warn('Aset offline belum berhasil disiapkan.', error);
    report('Mode offline belum siap', false);
  }
}
