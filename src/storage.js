export const defaults = {
  volume: 0.55,
  mode: 'command',
  reducedMotion: false,
  quality: 'auto',
  level: 'normal',
};

const databaseName = 'gear-bentur';
let connection;

function open() {
  if (connection) return connection;

  connection = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error('IndexedDB tidak tersedia.'));
      return;
    }
    const request = indexedDB.open(databaseName, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
      if (!db.objectStoreNames.contains('matches')) {
        db.createObjectStore('matches', { keyPath: 'matchId' }).createIndex('finishedAt', 'finishedAt');
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) {
        db.close();
        return;
      }
      const release = () => {
        db.close();
        connection = undefined;
      };
      db.onversionchange = release;
      db.onclose = release;
      resolve(db);
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Penyimpanan sedang digunakan tab lain.'));
    };
    request.onerror = () => reject(request.error);
  }).catch(error => {
    connection = undefined;
    throw error;
  });

  return connection;
}

async function transact(stores, mode, run) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(stores, mode);
    let value;
    transaction.oncomplete = () => resolve(value);
    transaction.onabort = () => reject(transaction.error ?? new Error('Transaksi dibatalkan.'));
    try {
      run(transaction, result => { value = result; });
    } catch (error) {
      transaction.abort();
      reject(error);
    }
  });
}

export async function readSettings() {
  const saved = await transact('settings', 'readonly', (tx, done) => {
    const request = tx.objectStore('settings').get('player');
    request.onsuccess = () => done(request.result);
  });
  return { ...defaults, ...saved };
}

export function saveSettings(settings) {
  return transact('settings', 'readwrite', tx => tx.objectStore('settings').put(settings, 'player'));
}

export function listMatches() {
  return transact('matches', 'readonly', (tx, done) => {
    const matches = [];
    const request = tx.objectStore('matches').index('finishedAt').openCursor(null, 'prev');
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        done(matches);
        return;
      }
      matches.push(cursor.value);
      cursor.continue();
    };
  });
}

export function saveMatch(match) {
  return transact('matches', 'readwrite', tx => {
    const store = tx.objectStore('matches');
    store.put(match);
    const request = store.index('finishedAt').openKeyCursor(null, 'prev');
    let count = 0;
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      count++;
      if (count > 30) store.delete(cursor.primaryKey);
      cursor.continue();
    };
  });
}

export function clearData() {
  return transact(['settings', 'matches'], 'readwrite', tx => {
    tx.objectStore('settings').clear();
    tx.objectStore('matches').clear();
  });
}
