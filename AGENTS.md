# Peta Proyek: Projek Game1 PKD (Game Meong)

## Struktur Utama
- `public/web-assets/`: Logo & gambar halaman profil (`bananaadjoe-logo.png`, `bananaadjoe.jpg`, `mawm-logo.png`). **Jangan pindai folder ini.**
- `public/game-assets/`: Seluruh sprite (`sprites/makanan`, `meong`, `duarr`, `hadiah`, `background`) dan efek suara (`audio/*.wav`, `*.ogg`). **Jangan pindai folder ini.**
- `src/web/`: Kode halaman utama dan profil (`pages/index.html`, `styles/profil.css`, `scripts/profil.js`).
- `src/game/`: Kode inti game Meong (`index.html`, `styles/meong.css`, `scripts/meong-assets.js`, `scripts/meong-core.js`).
- `src/shared/`: Komunikasi data (skor tertinggi) antara game dan profil (`storageBridge.js`).
- `index.html` (root): Pengalihan otomatis ke `src/web/pages/index.html`.
