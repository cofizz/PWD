// pdf.js — Minimalni generator PDF-a bez spoljnih biblioteka.
// Prima listu JPEG slika (Uint8Array + dimenzije) i pravi višestraničan PDF,
// jedna slika po strani, uklopljena u A4 uz očuvanje proporcija.
// Koristi PDF /DCTDecode filter (ugrađuje sirov JPEG) — isti pristup kao jsPDF,
// ali bez ijedne zavisnosti, pa aplikacija radi potpuno offline.

const A4_W = 595.28; // tačke (72 dpi)
const A4_H = 841.89;

function strBytes(str) {
  // PDF strukturni tekst je Latin-1 / ASCII.
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

// Sastavlja PDF iz [{ data: Uint8Array(jpeg), width, height }, ...]
export function buildPdf(pages) {
  const chunks = [];
  let length = 0;
  const push = (bytes) => {
    chunks.push(bytes);
    length += bytes.length;
  };

  const objectOffsets = [];
  const addObjectOffset = () => objectOffsets.push(length);

  push(strBytes('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'));

  // Plan objekata:
  // 1: Catalog
  // 2: Pages
  // Za svaku stranu: Page objekat, Content stream, Image XObject
  const pageCount = pages.length;
  const pageObjIds = [];
  const objs = []; // { id, write(): serializuje telo objekta }

  let nextId = 3;
  const imageIds = [];
  const contentIds = [];

  for (let i = 0; i < pageCount; i++) {
    pageObjIds.push(nextId++);
    contentIds.push(nextId++);
    imageIds.push(nextId++);
  }

  // Objekat 1: Catalog
  objs.push({
    id: 1,
    body: `<< /Type /Catalog /Pages 2 0 R >>`,
  });

  // Objekat 2: Pages
  objs.push({
    id: 2,
    body: `<< /Type /Pages /Kids [${pageObjIds
      .map((id) => `${id} 0 R`)
      .join(' ')}] /Count ${pageCount} >>`,
  });

  for (let i = 0; i < pageCount; i++) {
    const img = pages[i];
    // Uklopi sliku u A4 uz očuvanje proporcija, centrirano.
    const scale = Math.min(A4_W / img.width, A4_H / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const x = (A4_W - drawW) / 2;
    const y = (A4_H - drawH) / 2;

    const content = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${x.toFixed(
      2
    )} ${y.toFixed(2)} cm\n/Im${i} Do\nQ\n`;

    // Page objekat
    objs.push({
      id: pageObjIds[i],
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_W.toFixed(
        2
      )} ${A4_H.toFixed(2)}] /Resources << /XObject << /Im${i} ${
        imageIds[i]
      } 0 R >> >> /Contents ${contentIds[i]} 0 R >>`,
    });

    // Content stream
    objs.push({
      id: contentIds[i],
      body: `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    });

    // Image XObject (binarni JPEG)
    objs.push({
      id: imageIds[i],
      binary: img.data,
      header: `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.data.length} >>\nstream\n`,
      footer: `\nendstream`,
    });
  }

  // Serijalizuj objekte redom po id-u.
  objs.sort((a, b) => a.id - b.id);
  const offsets = new Array(objs.length + 1).fill(0);

  for (const obj of objs) {
    offsets[obj.id] = length;
    push(strBytes(`${obj.id} 0 obj\n`));
    if (obj.binary) {
      push(strBytes(obj.header));
      push(obj.binary);
      push(strBytes(obj.footer + '\nendobj\n'));
    } else {
      push(strBytes(obj.body + '\nendobj\n'));
    }
  }

  // xref tabela
  const xrefStart = length;
  const total = objs.length + 1;
  let xref = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let id = 1; id < total; id++) {
    xref += String(offsets[id]).padStart(10, '0') + ' 00000 n \n';
  }
  push(strBytes(xref));
  push(
    strBytes(
      `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
    )
  );

  // Spoji sve delove u jedan Blob.
  const merged = new Uint8Array(length);
  let pos = 0;
  for (const c of chunks) {
    merged.set(c, pos);
    pos += c.length;
  }
  return new Blob([merged], { type: 'application/pdf' });
}
