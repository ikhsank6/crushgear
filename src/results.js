// Antrean tulis berurutan, plus daftar hasil yang belum berhasil disimpan.
export function createResultSaver(save, onError = () => {}) {
  const pending = new Map();
  let latest = Promise.resolve();

  function enqueue(action) {
    const operation = latest.then(action);
    latest = operation.catch(() => {});
    return operation;
  }

  async function persist(record) {
    pending.set(record.matchId, record);
    try {
      await enqueue(() => save(record));
      pending.delete(record.matchId);
      return true;
    } catch (error) {
      onError(error);
      return false;
    }
  }

  return {
    pending,
    enqueue,
    persist,
    retryAll: async () => { await Promise.all([...pending.values()].map(persist)); },
    settled: () => latest,
    clear: () => pending.clear(),
  };
}
