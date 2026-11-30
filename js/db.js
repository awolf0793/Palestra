const VERSION = 1;

/** Trasforma una richiesta IndexedDB in una Promise. */
export function req(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function createSchema(db) {
  db.createObjectStore('groups', { keyPath: 'id' });
  db.createObjectStore('exercises', { keyPath: 'id' }).createIndex('groupId', 'groupId');
  const workouts = db.createObjectStore('workouts', { keyPath: 'id' });
  workouts.createIndex('exerciseId', 'exerciseId');
  workouts.createIndex('exerciseDate', ['exerciseId', 'date'], { unique: true });
  db.createObjectStore('drafts', { keyPath: ['exerciseId', 'date'] }).createIndex('exerciseId', 'exerciseId');
  db.createObjectStore('meta', { keyPath: 'key' });
}

export function openDb(name = 'palestra') {
  const request = indexedDB.open(name, VERSION);
  request.onupgradeneeded = () => createSchema(request.result);
  return req(request).then((db) => {
    db.onversionchange = () => db.close();
    return db;
  });
}

/**
 * Esegue `work` in una sola transazione: risolve quando è stata scritta,
 * e se `work` fallisce annulla tutto. Dentro `work` si attendono solo
 * richieste IndexedDB, altrimenti la transazione si chiude da sola.
 */
export function transact(db, storeNames, mode, work) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    const stores = Object.fromEntries(storeNames.map((name) => [name, tx.objectStore(name)]));
    let result;
    let failure;
    tx.oncomplete = () => resolve(result);
    // Se è il browser ad annullare, `tx.error` può essere vuoto.
    tx.onabort = () => reject(failure ?? tx.error ?? new DOMException('Transazione annullata.', 'AbortError'));
    const fail = (error) => {
      failure = error;
      try { tx.abort(); } catch { /* già annullata */ }
    };
    try {
      Promise.resolve(work(stores)).then((value) => { result = value; }, fail);
    } catch (error) {
      fail(error);
    }
  });
}
