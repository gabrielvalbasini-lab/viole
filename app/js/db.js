// Almacenamiento local en IndexedDB. Prendas (con sus fotos como Blob) y un registro de estado.

const DB_NAME = 'quemepongo';
const DB_VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function run(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const st = tx.objectStore(store);
    let out;
    const r = fn(st);
    if (r) r.onsuccess = () => { out = r.result; };
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export const db = {
  allItems: () => run('items', 'readonly', st => st.getAll()).then(a => a || []),
  putItem: item => run('items', 'readwrite', st => st.put(item)),
  deleteItem: id => run('items', 'readwrite', st => st.delete(id)),
  putItems: items => run('items', 'readwrite', st => { items.forEach(i => st.put(i)); }),
  clearItems: () => run('items', 'readwrite', st => st.clear()),
  // Borra y escribe en una sola transacción: si algo falla, no cambia nada.
  replaceItems: items => run('items', 'readwrite', st => { st.clear(); items.forEach(i => st.put(i)); }),
  get: key => run('kv', 'readonly', st => st.get(key)),
  set: (key, val) => run('kv', 'readwrite', st => st.put(val, key)),
};

// Pide al navegador que no borre los datos si falta espacio. No todos lo conceden.
export function askPersist() {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
