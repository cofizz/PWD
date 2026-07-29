// app.js — Glavna logika aplikacije Papirologija.
import {
  addDoc, getDoc, getAllDocs, updateDoc, deleteDoc,
  getCategories, addCategory, deleteCategory,
} from './db.js';
import { buildPdf } from './pdf.js';

// ---------- Pomoćne funkcije ----------
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const MAX_DIM = 1600;      // maksimalna dimenzija slike (px)
const JPEG_QUALITY = 0.82; // kompresija

function fmtDate(ts) {
  return new Date(ts).toLocaleDateString('sr-RS', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  });
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (el.hidden = true), 2200);
}

// Uzima File (sliku), smanjuje je i vraća { jpegBytes, width, height, dataUrl }.
function processImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      const scale = Math.min(1, MAX_DIM / Math.max(width, height));
      width = Math.round(width * scale);
      height = Math.round(height * scale);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
      const bin = atob(dataUrl.split(',')[1]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      resolve({ jpegBytes: bytes, width, height, dataUrl });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Neuspešno učitavanje slike')); };
    img.src = url;
  });
}

// Mali thumbnail (za listu) — dataURL.
function makeThumb(dataUrl, size = 300) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = img.width / img.height;
      let w = size, h = size / ratio;
      if (ratio < 0.75) { h = size / 0.75; w = h * ratio; }
      const c = document.createElement('canvas');
      c.width = size; c.height = Math.round(size / 0.75);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      const dw = size, dh = dw / ratio;
      ctx.drawImage(img, 0, (c.height - dh) / 2, dw, dh);
      resolve(c.toDataURL('image/jpeg', 0.7));
    };
    img.src = dataUrl;
  });
}

// ---------- Stanje ----------
let categories = [];
let docs = [];
let activeFilter = 'Sve';
let searchTerm = '';
let draftPages = [];   // stranice u toku dodavanja: [{ jpegBytes, width, height, dataUrl }]
let draftCategory = null;

// ---------- Renderovanje liste ----------
function renderFilters() {
  const wrap = $('#catFilter');
  const used = new Set(docs.map((d) => d.category));
  const list = ['Sve', ...categories.map((c) => c.name).filter((n) => used.has(n))];
  wrap.innerHTML = '';
  list.forEach((name) => {
    const chip = document.createElement('button');
    chip.className = 'chip' + (activeFilter === name ? ' is-active' : '');
    chip.textContent = name;
    chip.onclick = () => { activeFilter = name; renderFilters(); renderGrid(); };
    wrap.appendChild(chip);
  });
}

function renderGrid() {
  const grid = $('#grid');
  const term = searchTerm.trim().toLowerCase();
  const list = docs.filter((d) => {
    const okCat = activeFilter === 'Sve' || d.category === activeFilter;
    const okTerm = !term || d.name.toLowerCase().includes(term);
    return okCat && okTerm;
  });

  $('#empty').hidden = docs.length !== 0;
  grid.innerHTML = '';

  if (docs.length && list.length === 0) {
    grid.innerHTML = `<p style="color:var(--muted);grid-column:1/-1;text-align:center;padding:24px">Nema rezultata.</p>`;
    return;
  }

  list.forEach((d) => {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="card__thumb" style="background-image:url('${d.thumb}')"></div>
      <div class="card__body">
        <p class="card__name">${escapeHtml(d.name)}</p>
        <div class="card__meta">
          <span class="card__cat">${escapeHtml(d.category)}</span>
          <span>${fmtDate(d.createdAt)}</span>
        </div>
      </div>`;
    card.onclick = () => openDetail(d.id);
    grid.appendChild(card);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- Sheet helpers ----------
function openSheet(id) { $(id).hidden = false; document.body.style.overflow = 'hidden'; }
function closeSheet(id) { $(id).hidden = true; document.body.style.overflow = ''; }

document.addEventListener('click', (e) => {
  if (e.target.matches('[data-close]')) {
    const sheet = e.target.closest('.sheet');
    if (sheet) closeSheet('#' + sheet.id);
  }
});

// ---------- Dodavanje dokumenta ----------
function openAddSheet() {
  draftPages = [];
  draftCategory = categories[0]?.name || null;
  $('#docName').value = '';
  renderAddCatChips();
  renderDraftPages();
  updateSaveState();
  openSheet('#addSheet');
}

function renderAddCatChips() {
  const wrap = $('#addCatChips');
  wrap.innerHTML = '';
  categories.forEach((c) => {
    const chip = document.createElement('button');
    chip.className = 'chip' + (draftCategory === c.name ? ' is-active' : '');
    chip.textContent = c.name;
    chip.onclick = () => { draftCategory = c.name; renderAddCatChips(); updateSaveState(); };
    wrap.appendChild(chip);
  });
}

function renderDraftPages() {
  const wrap = $('#pages');
  wrap.innerHTML = '';
  draftPages.forEach((p, i) => {
    const el = document.createElement('div');
    el.className = 'page';
    el.style.backgroundImage = `url('${p.dataUrl}')`;
    el.innerHTML = `<span class="page__num">${i + 1}</span>
      <button class="page__del" aria-label="Ukloni">✕</button>`;
    el.querySelector('.page__del').onclick = () => {
      draftPages.splice(i, 1);
      renderDraftPages();
      updateSaveState();
    };
    wrap.appendChild(el);
  });
}

function updateSaveState() {
  $('#saveDocBtn').disabled = draftPages.length === 0 || !draftCategory;
}

async function onFilesPicked(e) {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  if (!files.length) return;
  toast('Obrada slika…');
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    try {
      const p = await processImage(f);
      draftPages.push(p);
    } catch (err) { console.error(err); toast('Greška pri obradi slike'); }
  }
  renderDraftPages();
  updateSaveState();
}

async function saveDoc() {
  if (!draftPages.length || !draftCategory) return;
  const btn = $('#saveDocBtn');
  btn.disabled = true;
  btn.textContent = 'Čuvam…';
  try {
    const pdf = buildPdf(
      draftPages.map((p) => ({ data: p.jpegBytes, width: p.width, height: p.height }))
    );
    const thumb = await makeThumb(draftPages[0].dataUrl);
    const name = $('#docName').value.trim() ||
      `${draftCategory} — ${fmtDate(Date.now())}`;
    const doc = {
      id: uid(),
      name,
      category: draftCategory,
      createdAt: Date.now(),
      pageCount: draftPages.length,
      pdf,
      thumb,
    };
    await addDoc(doc);
    docs = await getAllDocs();
    renderFilters();
    renderGrid();
    closeSheet('#addSheet');
    toast('Sačuvano ✓');
  } catch (err) {
    console.error(err);
    toast('Greška pri čuvanju');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sačuvaj PDF';
  }
}

// ---------- Detalji dokumenta ----------
let currentDetailId = null;

async function openDetail(id) {
  const d = await getDoc(id);
  if (!d) return;
  currentDetailId = id;
  const body = $('#detailBody');
  body.innerHTML = `
    <img class="detail__thumb" src="${d.thumb}" alt="" />
    <h2 class="detail__name" id="dName">${escapeHtml(d.name)}</h2>
    <p class="detail__meta">${escapeHtml(d.category)} · ${d.pageCount} ${
      d.pageCount === 1 ? 'strana' : 'strane/strana'} · ${fmtDate(d.createdAt)}</p>
    <div class="detail__grid">
      <button class="btn btn--primary" id="openPdf">📖 Otvori PDF</button>
      <button class="btn btn--ghost" id="sharePdf">📤 Deli / sačuvaj</button>
      <button class="btn btn--ghost" id="renameDoc">✏️ Preimenuj</button>
      <button class="btn btn--ghost" id="recatDoc">🏷️ Kategorija</button>
    </div>
    <button class="btn btn--danger btn--block" id="delDoc" style="margin-top:12px">🗑️ Obriši</button>
  `;
  $('#openPdf').onclick = () => openPdf(d);
  $('#sharePdf').onclick = () => sharePdf(d);
  $('#renameDoc').onclick = () => renameDoc(d);
  $('#recatDoc').onclick = () => recatDoc(d);
  $('#delDoc').onclick = () => removeDoc(d);
  openSheet('#detailSheet');
}

function openPdf(d) {
  const url = URL.createObjectURL(d.pdf);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function sharePdf(d) {
  const file = new File([d.pdf], `${sanitize(d.name)}.pdf`, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: d.name });
      return;
    } catch { /* korisnik otkazao */ return; }
  }
  // Fallback: preuzimanje
  const url = URL.createObjectURL(d.pdf);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitize(d.name)}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function sanitize(name) {
  return name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'dokument';
}

async function renameDoc(d) {
  const name = prompt('Novo ime dokumenta:', d.name);
  if (name == null) return;
  const clean = name.trim();
  if (!clean) return;
  await updateDoc(d.id, { name: clean });
  docs = await getAllDocs();
  renderGrid();
  openDetail(d.id);
  toast('Preimenovano ✓');
}

async function recatDoc(d) {
  const names = categories.map((c) => c.name);
  const list = names.map((n, i) => `${i + 1}. ${n}`).join('\n');
  const ans = prompt(`Izaberi broj kategorije:\n${list}`, String(names.indexOf(d.category) + 1));
  if (ans == null) return;
  const idx = parseInt(ans, 10) - 1;
  if (idx < 0 || idx >= names.length) return;
  await updateDoc(d.id, { category: names[idx] });
  docs = await getAllDocs();
  renderFilters();
  renderGrid();
  openDetail(d.id);
  toast('Kategorija promenjena ✓');
}

async function removeDoc(d) {
  if (!confirm(`Obrisati „${d.name}"? Ova radnja je nepovratna.`)) return;
  await deleteDoc(d.id);
  docs = await getAllDocs();
  renderFilters();
  renderGrid();
  closeSheet('#detailSheet');
  toast('Obrisano');
}

// ---------- Kategorije (upravljanje) ----------
async function openCatsSheet() {
  await renderCatsList();
  openSheet('#catsSheet');
}

async function renderCatsList() {
  const ul = $('#catsList');
  ul.innerHTML = '';
  categories.forEach((c) => {
    const li = document.createElement('li');
    const count = docs.filter((d) => d.category === c.name).length;
    li.innerHTML = `<span>${escapeHtml(c.name)} ${
      count ? `<span class="builtin">(${count})</span>` : ''}</span>`;
    if (!c.builtin && count === 0) {
      const del = document.createElement('button');
      del.textContent = 'Obriši';
      del.onclick = async () => {
        await deleteCategory(c.name);
        categories = await getCategories();
        renderCatsList();
      };
      li.appendChild(del);
    } else if (c.builtin) {
      li.insertAdjacentHTML('beforeend', '<span class="builtin">ugrađena</span>');
    }
    ul.appendChild(li);
  });
}

async function addNewCategory() {
  const input = $('#newCatInput');
  const name = input.value.trim();
  if (!name) return;
  await addCategory(name);
  categories = await getCategories();
  input.value = '';
  renderCatsList();
  renderFilters();
  toast('Kategorija dodata ✓');
}

// ---------- Inicijalizacija ----------
async function init() {
  categories = await getCategories();
  docs = await getAllDocs();
  renderFilters();
  renderGrid();

  $('#fab').onclick = openAddSheet;
  $('#addPageBtn').onclick = () => $('#fileInput').click();
  $('#fileInput').onchange = onFilesPicked;
  $('#saveDocBtn').onclick = saveDoc;
  $('#manageCatsBtn').onclick = openCatsSheet;
  $('#newCatBtn').onclick = addNewCategory;
  $('#newCatInput').onkeydown = (e) => { if (e.key === 'Enter') addNewCategory(); };
  $('#search').oninput = (e) => { searchTerm = e.target.value; renderGrid(); };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW:', e));
  }
}

init();
