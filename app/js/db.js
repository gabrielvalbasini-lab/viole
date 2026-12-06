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

// Las fotos se guardan como ArrayBuffer y no como Blob: Safari en modo privado y algunas
// versiones de WebKit no aceptan Blob en IndexedDB.
const PHOTO_FIELDS = ['photo', 'thumb'];

async function pack(item) {
  const out = { ...item };
  for (const k of PHOTO_FIELDS) {
    const b = item[k];
    if (b && typeof b.arrayBuffer === 'function') out[k] = { type: b.type || 'image/jpeg', data: await b.arrayBuffer() };
  }
  return out;
}

function unpack(rec) {
  const out = { ...rec };
  for (const k of PHOTO_FIELDS) {
    const v = rec[k];
    if (v && v.data instanceof ArrayBuffer) out[k] = new Blob([v.data], { type: v.type });
  }
  return out;
}

export const db = {
  allItems: () => run('items', 'readonly', st => st.getAll()).then(a => (a || []).map(unpack)),
  putItem: async item => { const r = await pack(item); return run('items', 'readwrite', st => st.put(r)); },
  deleteItem: id => run('items', 'readwrite', st => st.delete(id)),
  putItems: async items => { const rs = await Promise.all(items.map(pack)); return run('items', 'readwrite', st => { rs.forEach(i => st.put(i)); }); },
  // Borra y escribe en una sola transacción: si algo falla, no cambia nada.
  replaceItems: async items => { const rs = await Promise.all(items.map(pack)); return run('items', 'readwrite', st => { st.clear(); rs.forEach(i => st.put(i)); }); },
  get: key => run('kv', 'readonly', st => st.get(key)),
  set: (key, val) => run('kv', 'readwrite', st => st.put(val, key)),
};

// Pide al navegador que no borre los datos si falta espacio. No todos lo conceden.
export function askPersist() {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
