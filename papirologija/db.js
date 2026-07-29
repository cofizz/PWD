// db.js — Lokalno skladištenje dokumenata pomoću IndexedDB.
// Svi podaci ostaju na uređaju korisnika; nema servera.

const DB_NAME = 'papirologija';
const DB_VERSION = 1;
const STORE_DOCS = 'docs';
const STORE_CATS = 'categories';

// Podrazumevane medicinske kategorije (mogu se dodavati nove u aplikaciji).
const DEFAULT_CATEGORIES = [
  'Gastroenterologija',
  'Fizijatrija',
  'Kardiologija',
  'Neurologija',
  'Ortopedija',
  'Oftalmologija',
  'Dermatologija',
  'Interna medicina',
  'Laboratorija',
  'Radiologija',
  'Stomatologija',
  'Ostalo',
];

let _dbPromise = null;

function openDB() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        const docs = db.createObjectStore(STORE_DOCS, { keyPath: 'id' });
        docs.createIndex('category', 'category', { unique: false });
        docs.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CATS)) {
        const cats = db.createObjectStore(STORE_CATS, { keyPath: 'name' });
        // Zasej podrazumevane kategorije pri prvom pokretanju.
        DEFAULT_CATEGORIES.forEach((name, i) =>
          cats.put({ name, order: i, builtin: true })
        );
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return _dbPromise;
}

function tx(store, mode = 'readonly') {
  return openDB().then((db) => db.transaction(store, mode).objectStore(store));
}

function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// ---------- Dokumenti ----------

export async function addDoc(doc) {
  const store = await tx(STORE_DOCS, 'readwrite');
  await reqToPromise(store.put(doc));
  return doc;
}

export async function getDoc(id) {
  const store = await tx(STORE_DOCS);
  return reqToPromise(store.get(id));
}

export async function getAllDocs() {
  const store = await tx(STORE_DOCS);
  const all = await reqToPromise(store.getAll());
  // Najnoviji prvo.
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function updateDoc(id, patch) {
  const store = await tx(STORE_DOCS, 'readwrite');
  const existing = await reqToPromise(store.get(id));
  if (!existing) return null;
  const updated = { ...existing, ...patch };
  await reqToPromise(store.put(updated));
  return updated;
}

export async function deleteDoc(id) {
  const store = await tx(STORE_DOCS, 'readwrite');
  return reqToPromise(store.delete(id));
}

// ---------- Kategorije ----------

export async function getCategories() {
  const store = await tx(STORE_CATS);
  const all = await reqToPromise(store.getAll());
  return all.sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

export async function addCategory(name) {
  const clean = name.trim();
  if (!clean) return null;
  const store = await tx(STORE_CATS, 'readwrite');
  const existing = await reqToPromise(store.get(clean));
  if (existing) return existing;
  const cat = { name: clean, order: Date.now(), builtin: false };
  await reqToPromise(store.put(cat));
  return cat;
}

export async function deleteCategory(name) {
  const store = await tx(STORE_CATS, 'readwrite');
  return reqToPromise(store.delete(name));
}
