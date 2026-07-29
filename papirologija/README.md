# 📄 Papirologija

PWA (progresivna web aplikacija) za skladištenje dokumenata/papirologije po
kategorijama. **Slikaš papir telefonom → aplikacija ga pretvori u PDF i sačuva
po kategoriji** (npr. Gastroenterologija, Fizijatrija, Kardiologija…). Kasnije ga
možeš preimenovati, pretraživati, otvarati i deliti.

Sve se čuva **lokalno na tvom uređaju** (IndexedDB u browseru) — nema servera,
nema naloga, radi i **offline**.

## Mogućnosti

- 📷 Slikanje dokumenta kamerom (ili izbor slike iz galerije), više stranica po dokumentu
- 📑 Automatsko sklapanje slika u jedan **PDF** (bez ijedne spoljne biblioteke)
- 🗂️ Organizacija po **kategorijama** (ugrađene medicinske + dodavanje svojih)
- 🔤 Preimenovanje dokumenta i promena kategorije bilo kad
- 🔍 Pretraga po imenu, filtriranje po kategoriji
- 📤 Deljenje / preuzimanje PDF-a (Web Share API na telefonu)
- 📱 Instalacija na Home screen (PWA) i **offline** rad
- 🌙 Automatski svetli/tamni režim

## Pokretanje lokalno

Aplikacija koristi ES module i Service Worker, pa je treba servirati preko HTTP
(ne otvarati `index.html` duplim klikom). Bilo koji statički server radi:

```bash
# Python
python3 -m http.server 8000
# ili Node
npx serve
```

Zatim otvori `http://localhost:8000`.

## Objava (GitHub Pages)

1. U repozitorijumu: **Settings → Pages → Build and deployment → Deploy from a branch**
2. Izaberi granu (npr. `main`) i folder `/ (root)` ako su fajlovi u korenu repoa,
   ili premesti sadržaj foldera `papirologija/` u koren.
3. Aplikacija će biti dostupna na `https://<korisnik>.github.io/<repo>/`.

> PWA (kamera, instalacija, offline) zahteva **HTTPS** — GitHub Pages to
> obezbeđuje automatski.

## Struktura

| Fajl | Uloga |
|------|-------|
| `index.html` | Struktura ekrana |
| `styles.css` | Stilizacija (mobile-first, tamni režim) |
| `app.js` | Glavna logika (UI, kamera, kategorije) |
| `db.js` | Lokalno skladište (IndexedDB) |
| `pdf.js` | Minimalni generator PDF-a (JPEG → PDF) |
| `sw.js` | Service Worker (offline keš) |
| `manifest.webmanifest` | PWA manifest |
| `icon.svg` | Ikonica aplikacije |

## Privatnost

Nijedan podatak ne napušta uređaj. Dokumenti se čuvaju u browseru (IndexedDB).
Brisanjem podataka sajta / aplikacije brišu se i dokumenti — po potrebi ih izvezi
(Deli / sačuvaj) kao PDF.
