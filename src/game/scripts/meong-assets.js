// ===== Meong - bagian TAMPILAN (menggambar di kanvas) =====
// Dimuat sebelum meong.js. Warna dan ukuran gambar tidak ditulis di sini: dibaca dari
// variabel CSS di meong.css (diawali --m-). Mau ganti warna/ukuran? Ubah di meong.css.
// Daftar nama file gambar (makanan, kucing, bom, ledakan) ada di file ini.
// Fallback untuk browser lama yang belum menyediakan CanvasRenderingContext2D.roundRect().
(function () {
  const proto = window.CanvasRenderingContext2D && window.CanvasRenderingContext2D.prototype;
  if (!proto || proto.roundRect) return;
  proto.roundRect = function (x, y, w, h, radius) {
    const r = Math.min(Math.max(0, Number(radius) || 0), Math.abs(w) / 2, Math.abs(h) / 2);
    this.moveTo(x + r, y);
    this.lineTo(x + w - r, y);
    this.quadraticCurveTo(x + w, y, x + w, y + r);
    this.lineTo(x + w, y + h - r);
    this.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    this.lineTo(x + r, y + h);
    this.quadraticCurveTo(x, y + h, x, y + h - r);
    this.lineTo(x, y + r);
    this.quadraticCurveTo(x, y, x + r, y);
    this.closePath();
  };
})();

window.MeongGambar = function (S) {
  const canvas = S.canvas, ctx = S.ctx, W = S.W, H = S.H;
  const pauseButtons = S.pauseButtons, EXPLOSION_FRAMES = S.EXPLOSION_FRAMES;

  /* data permainan yang diambil dari meong.js tiap kali menggambar */
  let state, score, highScore, lives, items, player, chewTimer, explosion;
  let skorLama = 0, pop = 0; // efek "pop" pada skor
  function sync() {
    state = S.state; score = S.score; highScore = S.highScore; lives = S.lives;
    items = S.items; player = S.player; chewTimer = S.chewTimer; explosion = S.explosion;
  }

  /* ---------- warna & ukuran dari CSS ---------- */
  const css = getComputedStyle(document.documentElement);
  const v = (nama) => css.getPropertyValue(nama).trim();
  const C = {
    teks: v("--m-teks"), hijau: v("--m-hijau"), judul: v("--m-judul"), kuning: v("--m-kuning"),
    merah: v("--m-merah"), garisTeks: v("--m-garis-teks"), redup: v("--m-redup"), tombol: v("--m-tombol"),
    hatiGaris: v("--m-hati-garis"), hatiMerah: v("--m-hati-merah"), hatiTua: v("--m-hati-tua"), hatiPutih: v("--m-hati-putih"),
  };
  const U = {
    makanan: parseFloat(v("--m-ukuran-makanan")), kucing: parseFloat(v("--m-lebar-kucing")),
    ketawa: parseFloat(v("--m-lebar-ketawa")), ledakan: parseFloat(v("--m-ukuran-ledakan")),
    skalaBom: parseFloat(v("--m-skala-bom")),
    teks: parseFloat(v("--m-skala-teks")),
  };
  const FONT = v("--m-font");
  // kecepatan awan (opsional di meong.css, ada nilai bawaan): --m-awan-kecepatan = satuan kanvas (lebar 480)
  // per detik, 0 = awan diam. Bentuk, ukuran dan tinggi awan diatur di LAPISAN_AWAN (bagian "Awan bergerak ke kiri").
  const angkaCss = (nama, awal) => { const n = parseFloat(v(nama)); return Number.isFinite(n) ? n : awal; };
  const AWAN_KECEPATAN = angkaCss("--m-awan-kecepatan", 14);
  if (document.fonts) document.fonts.load("16px " + FONT).catch(() => {});

  // Jumlah piksel kanvas disesuaikan dengan ukuran tampilannya x skala layar (HD)
  function aturResolusi() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.imageSmoothingQuality = "high";
  }
  window.addEventListener("resize", aturResolusi);

  // ---------- Tombol pause: sorot, tekan, dan suara ----------
  const WARNA_TOMBOL_GELAP = v("--m-tombol-gelap") || "#0f6b34"; // sisi bawah tombol (opsional di CSS)
  let tombolHover = null, tombolTekan = null;

  // Mode terang / gelap (dipilih lewat tombol "Mode" di menu, pilihan diingat di browser)
  let gelap = false;
  try { gelap = localStorage.getItem("meongMode") === "gelap"; } catch (e) { /* tanpa penyimpanan, tetap jalan */ }
  const tombolAnim = {};               // nilai animasi 0..1 tiap tombol (sorot & tekan)

  let keadaanTekan = null;             // state game saat pointer ditekan (untuk bunyi saat dilepas)

  const TEKS_ULANG = "Play Again";
  const TEKS_MULAI = "Play";
  const MENU_KUCING_GESER = 3;         // kucing menu: makin besar makin turun ke arah tulisan "Meong" (minus = naik)
  const MENU_KUCING_KECEPATAN = 320;   // kucing menu: mulutnya buka-tutup tiap sekian milidetik (makin kecil makin cepat)
  const MENU_JUDUL_TEKS = "Mawm";      // tulisan judul di menu: ganti sesukamu di sini (ukuran kucing TIDAK ikut berubah)
  const MENU_KUCING_ACUAN = "Meong";   // lebar kucing mengikuti lebar tulisan ini pada ukuran 32; sebaiknya jangan diubah
  const MENU_JUDUL_UKURAN = 40;        // ukuran huruf tulisan "Meong" di menu (ukuran kucing tidak ikut berubah)
  const MENU_JUDUL_TURUN = 8;           // tulisan "Meong" turun sekian satuan dari kucing, supaya menutupi garis bawah kucing
  const MENU_JUDUL_Y = H / 2 - 20;     // garis dasar tulisan "Meong" di menu (kucing dan tombol mengikuti)

  // tombol "mulai" (menu) dan "main lagi" (game over): lebarnya mengikuti panjang tulisan
  function tombolMulaiRect(teks, ukuran, atas) {
    const px = ukuran * U.teks;
    ctx.font = `${px}px ${FONT}`;
    const w = Math.min(Math.max(ctx.measureText(teks).width + 44, 180), W - 24); // minimal 180 supaya tombol pendek tidak terlalu kecil
    return { x: W / 2 - w / 2, y: atas, w, h: 48, label: teks, ukuran };
  }
  const tombolMenu = () => tombolMulaiRect(TEKS_MULAI, 20, MENU_JUDUL_Y + 36);
  // tombol "Option" di bawah tombol Play; isinya (layar pengaturan) ada di drawOpsi di bawah
  const JARAK_TOMBOL = 14;
  const tombolOpsi = () => {
    const a = tombolMenu();
    return { ...a, y: a.y + a.h + JARAK_TOMBOL, label: "Option" };
  };
  const tombolExitMenu = () => {
    const a = tombolOpsi();
    return { ...a, y: a.y + a.h + JARAK_TOMBOL, label: "Exit" };
  };
  let opsiBuka = false;                                       // true = layar Option sedang dibuka (hanya di menu)
  const OPSI = { x: W / 2 - 170, y: 190, w: 340, h: 270 };    // kotak layar Option
  const OPSI_BARIS = [                                        // baris pengaturan: nama tombol, tulisan, nilai sekarang
    { nama: "mode",  label: "Night Mode", nilai: () => gelap },
    { nama: "musik", label: "Music",     nilai: () => !S.musikMati },
  ];
  const barisOpsi = (i) => ({ x: OPSI.x + 20, y: OPSI.y + 78 + i * 62, w: OPSI.w - 40, h: 48 });
  const tombolTutup = () => tombolMulaiRect("Back", 18, OPSI.y + 78 + OPSI_BARIS.length * 62 + 4);
  const tombolGameOver = () => tombolMulaiRect(TEKS_ULANG, 18, H / 2 + 34);
  const tombolKeluar = () => {                         // "Exit" di bawah "Play Again", lebarnya sama
    const a = tombolGameOver();
    return { ...a, y: a.y + a.h + 16, label: "Quit" };
  };

  // posisi pointer -> koordinat kanvas (480 x 640), memperhitungkan border dan skala layar
  function tombolDi(e, keadaan = S.state) {
    const r = canvas.getBoundingClientRect();
    const px = (e.clientX - r.left - canvas.clientLeft) * W / canvas.clientWidth;
    const py = (e.clientY - r.top - canvas.clientTop) * H / canvas.clientHeight;
    const dalam = (a) => px >= a.x && px <= a.x + a.w && py >= a.y && py <= a.y + a.h;
    if (keadaan === "menu" && opsiBuka) {                     // layar Option: hanya baris pengaturan dan tombol Back yang aktif
      if (dalam(tombolTutup())) return "tutup";
      for (let i = 0; i < OPSI_BARIS.length; i++) if (dalam(barisOpsi(i))) return OPSI_BARIS[i].nama;
      return null;
    }
    if (keadaan === "gameover" || keadaan === "menu") {
      const di = (a) => px >= a.x && px <= a.x + a.w && py >= a.y && py <= a.y + a.h;
      if (keadaan === "gameover" && di(tombolKeluar())) return "keluar";
      if (keadaan === "menu" && di(tombolExitMenu())) return "exit";
      if (keadaan === "menu" && di(tombolOpsi())) return "opsi";
      return di(keadaan === "menu" ? tombolMenu() : tombolGameOver()) ? "ulang" : null;
    }
    if (keadaan !== "paused") return null;
    for (const [nama, b] of Object.entries(pauseButtons)) {
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return nama;
    }
    return null;
  }

  // suara dibuat langsung dengan WebAudio (tanpa file), gaya bunyi "bip" game retro
  let audioCtx = null;
  function ambilAudio() {              // dibuat saat pertama dibutuhkan, dipakai bersama oleh bunyi tombol dan musik
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch (e) { /* tidak ada dukungan audio */ }
    return audioCtx;
  }
  const SUARA_TOMBOL = 3;              // pengali keras bunyi tombol (1 = aslinya, 3 = 3x lebih keras; jaga di bawah 5 supaya tidak pecah)
  function bunyi(freqAwal, freqAkhir, durasi, volume) {
    volume = Math.min(volume * SUARA_TOMBOL, 0.5);
    try {
      if (!ambilAudio()) return;
      const t = audioCtx.currentTime;
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = "square";
      o.frequency.setValueAtTime(freqAwal, t);
      o.frequency.exponentialRampToValueAtTime(freqAkhir, t + durasi);
      g.gain.setValueAtTime(volume, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + durasi);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(t);
      o.stop(t + durasi);
    } catch (e) { /* suara gagal, abaikan saja */ }
  }

  canvas.addEventListener("pointermove", (e) => {
    if (S.state !== "paused" && S.state !== "gameover" && S.state !== "menu") return;
    const n = tombolDi(e);
    if (n && n !== tombolHover) bunyi(660, 880, 0.04, 0.03);   // tik halus saat disorot (semua tombol: pause, start, play again)
    tombolHover = n;
  });
  // fase capture: jalan lebih dulu daripada pengendali klik di meong.js
  canvas.addEventListener("pointerdown", (e) => {
    if (S.state !== "paused" && S.state !== "gameover" && S.state !== "menu") return;
    const n = tombolDi(e);
    tombolHover = n;
    tombolTekan = n;
    keadaanTekan = S.state;
    if (n) bunyi(260, 120, 0.07, 0.08);                         // "klik" saat ditekan
  }, true);
  window.addEventListener("pointerup", (e) => {
    if (tombolTekan && tombolDi(e, keadaanTekan) === tombolTekan) bunyi(440, 780, 0.09, 0.07); // "klik" saat dilepas
    tombolTekan = null;
  });
  canvas.addEventListener("pointerleave", () => { tombolHover = null; });

  // ---------- Gambar ----------
  const imgBom = new Image();
  imgBom.src = "../../../public/game-assets/sprites/duarr/bom.png";

  const imgHadiah = new Image();
  imgHadiah.src = "../../../public/game-assets/sprites/hadiah/hadiah-1.png";

  const imgPohonNatal = new Image();
  imgPohonNatal.src = "../../../public/game-assets/sprites/background/pohon-natal.png";

  function drawHadiah(x, y, r) {
    const img = imgHadiah;
    if (!img.complete || img.naturalWidth === 0) {
      drawBlindBox(x, y, r);
      return;
    }
    const w = r * 3.0, h = w * img.naturalHeight / img.naturalWidth;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, Math.round(x - w / 2), Math.round(y - h / 2), w, h);
  }

  function drawBlindBox(x, y, r) {
    const s = r * 1.55;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(Math.sin(performance.now() / 180 + x) * 0.06);
    ctx.fillStyle = "#563568"; ctx.fillRect(-s / 2 - 2, -s / 2 - 2, s + 4, s + 4);
    ctx.fillStyle = "#bd77e8"; ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.fillStyle = "#8f4fca"; ctx.fillRect(-s / 2, 2, s, s / 2 - 2);
    ctx.fillStyle = "#ffd66b"; ctx.fillRect(-s / 2, -s / 2 + 3, s, 4); ctx.fillRect(-3, -s / 2, 6, s);
    ctx.fillStyle = "#fff1a8"; ctx.fillRect(-s / 2 + 4, -s / 2 + 6, 3, 3);
    ctx.fillStyle = "#ffe987"; ctx.fillRect(-s / 2 - 7, -s / 2 - 7, 4, 4); ctx.fillRect(s / 2 + 3, s / 2 + 3, 4, 4);
    ctx.fillRect(-s / 2 + 5, s / 2 + 4, 3, 3); ctx.fillRect(s / 2 - 8, -s / 2 + 6, 3, 3);
    ctx.restore();
  }

  function drawGachaSymbol(type, x, y, fruit) {
    if (type === "heart") {
      drawHeart(x - 19.5, y - 16.5, 3);
    } else if (type === "bomb") {
      drawBomb(x, y, 25);
    } else {
      drawFood(x, y, fruit);
    }
  }

  function drawGacha() {
    const cx = W / 2, cy = H / 2 - 28;
    ctx.fillStyle = "rgba(9, 14, 36, 0.78)";
    ctx.fillRect(0, 0, W, H);

    // Satu gulungan vertikal berisi ikon hati, bom, dan makanan.
    const kartu = { x: cx - 92, y: cy - 77, w: 184, h: 154 };
    ctx.fillStyle = "#4a315a";
    ctx.beginPath(); ctx.roundRect(kartu.x, kartu.y, kartu.w, kartu.h, 14); ctx.fill();
    ctx.strokeStyle = "#ffd66b"; ctx.lineWidth = 4; ctx.stroke();

    const jendela = { x: cx - 64, y: cy - 52, w: 128, h: 104 };
    ctx.save();
    ctx.beginPath(); ctx.roundRect(jendela.x, jendela.y, jendela.w, jendela.h, 8); ctx.clip();
    ctx.fillStyle = "#201b35"; ctx.fillRect(jendela.x, jendela.y, jendela.w, jendela.h);
    if (!S.gachaRevealed) {
      const position = S.gachaPosition, symbols = S.gachaSymbols;
      const tengah = Math.floor(position);
      for (let i = tengah - 1; i <= tengah + 2; i++) {
        const type = symbols[i] || "food";
        const y = cy + (i - position) * 60;
        ctx.save(); ctx.translate(cx, y); ctx.scale(1.12, 1.12);
        drawGachaSymbol(type, 0, 0, S.gachaFruit); ctx.restore();
      }
      ctx.fillStyle = "rgba(255, 214, 107, 0.28)";
      ctx.fillRect(jendela.x, cy - 29, jendela.w, 58);
      ctx.strokeStyle = "#ffe18b"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(jendela.x, cy - 29); ctx.lineTo(jendela.x + jendela.w, cy - 29); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(jendela.x, cy + 29); ctx.lineTo(jendela.x + jendela.w, cy + 29); ctx.stroke();
    } else if (S.gachaType === "heart") {
      drawHeart(cx - 32.5, cy - 27.5, 5);
    } else if (S.gachaType === "bomb") {
      drawBomb(cx, cy, 32);
    } else {
      drawGachaSymbol("food", cx, cy, S.gachaFruit);
    }
    ctx.restore();

    const gachaMemberiSkor = S.gachaType === "food" || (S.gachaType === "heart" && S.gachaBonus > 0);
    if (S.gachaRevealed && gachaMemberiSkor) {
      const label = { x: cx - 76, y: cy + 89, w: 152, h: 38 };
      ctx.fillStyle = "rgba(32, 27, 53, 0.94)";
      ctx.beginPath(); ctx.roundRect(label.x, label.y, label.w, label.h, 10); ctx.fill();
      ctx.strokeStyle = "#ffd66b"; ctx.lineWidth = 2; ctx.stroke();
      drawText("Skor +" + S.gachaBonus, cx, cy + 114, 20, C.teks, "center", C.garisTeks, { bayangan: "#000a" });
    }
  }

  function drawHadiahKembangApi() {
    const aktif = S.rewardFireworkFrames > 0;
    if (aktif && !hadiahKembangApiAktif) {
      buatLedakanHadiah(W * 0.38, H * 0.42);
      buatLedakanHadiah(W * 0.62, H * 0.34);
    }
    hadiahKembangApiAktif = aktif;
    const now = performance.now(), dt = Math.min(0.08, (now - hadiahKembangApiTerakhir) / 1000);
    hadiahKembangApiTerakhir = now;
    if (state !== "paused") {
      for (const p of partikelHadiah) {
        p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 28 * dt; p.umur += dt;
      }
      for (let i = partikelHadiah.length - 1; i >= 0; i--) {
        if (partikelHadiah[i].umur >= partikelHadiah[i].hidup) partikelHadiah.splice(i, 1);
      }
    }
    for (const p of partikelHadiah) {
      ctx.globalAlpha = Math.max(0, 1 - p.umur / p.hidup);
      ctx.fillStyle = p.warna;
      ctx.fillRect(Math.round(p.x / 4) * 4, Math.round(p.y / 4) * 4, 4, 4);
    }
    ctx.globalAlpha = 1;
  }

  function drawBomb(x, y, r) {
    if (!imgBom.complete || imgBom.naturalWidth === 0) return;
    const size = r * U.skalaBom; // sisi terpanjang bom di layar (px)
    const k = size / Math.max(imgBom.naturalWidth, imgBom.naturalHeight);
    const w = imgBom.naturalWidth * k;
    const h = imgBom.naturalHeight * k;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(imgBom, x - w / 2, y - h / 2, w, h);
  }

  // Hati pixel art (13x11 piksel)
  // K = hitam, R = merah, D = merah tua, W = putih, . = kosong
  const HEART_MAP = [
    "..KKK...KKK..",
    ".KRRRK.KRRRK.",
    "KDRRRRKRRWWRK",
    "KDDRRRRRRRWRK",
    "KDDRRRRRRRRRK",
    ".KDDRRRRRRRK.",
    "..KDDRRRRRK..",
    "...KDDRRRK...",
    "....KDDRK....",
    ".....KDK.....",
    "......K......",
  ];
  const HEART_COLORS = { K: C.hatiGaris, R: C.hatiMerah, D: C.hatiTua, W: C.hatiPutih };

  // hati disiapkan sekali di kanvas kecil 13x11 piksel, lalu diperbesar dengan tajam
  const heartCanvas = document.createElement("canvas");
  heartCanvas.width = 13;
  heartCanvas.height = 11;
  (function () {
    const c = heartCanvas.getContext("2d");
    for (let row = 0; row < HEART_MAP.length; row++) {
      for (let col = 0; col < HEART_MAP[row].length; col++) {
        const k = HEART_MAP[row][col];
        if (k === ".") continue;
        c.fillStyle = HEART_COLORS[k];
        c.fillRect(col, row, 1, 1);
      }
    }
  })();

  function drawHeart(x, y, u = 2) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(heartCanvas, x, y, 13 * u, 11 * u);
  }

  function drawLives() {
    const u = 2, heartW = 13 * u, heartH = 11 * u, gap = 4;
    const hit = S.lifeHitFrames;
    const progress = hit > 0 ? 1 - hit / 26 : 0;
    const pop = hit > 0 ? 1 + Math.sin(progress * Math.PI) * 0.35 : 1;
    const gain = S.lifeGainFrames;
    const gainProgress = gain > 0 ? 1 - gain / 34 : 0;

    for (let i = 0; i < lives; i++) {
      const x = W - 16 - heartW - i * (heartW + gap);
      const wobble = hit > 0 ? Math.sin(performance.now() / 18 + i) * Math.min(5, hit * 0.2) : 0;
      const turun = hit > 0 ? Math.cos(performance.now() / 15 + i) * 1.5 : 0;
      const hatiBaru = gain > 0 && i === S.gainedLifeIndex;
      let popTambah = 1, lompat = 0;
      if (hatiBaru) {
        popTambah = gainProgress < 0.35
          ? 0.25 + 1.25 * Math.sin((gainProgress / 0.35) * Math.PI / 2)
          : 1.5 - 0.5 * ((gainProgress - 0.35) / 0.65);
        lompat = -Math.sin(gainProgress * Math.PI) * 7;
        const cx = x + heartW / 2, cy = 14 + heartH / 2 + lompat;
        ctx.save();
        ctx.globalAlpha = 0.55 * (1 - gainProgress);
        const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 25);
        glow.addColorStop(0, "#ffe68a");
        glow.addColorStop(1, "rgba(255, 230, 138, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(cx - 25, cy - 25, 50, 50);
        ctx.restore();
      }
      ctx.save();
      if (hatiBaru) ctx.globalAlpha = 0.65 + gainProgress * 0.35;
      ctx.translate(x + heartW / 2 + wobble, 14 + heartH / 2 + turun + lompat);
      ctx.scale(pop * popTambah, pop * popTambah);
      drawHeart(-heartW / 2, -heartH / 2, u);
      ctx.restore();
    }
    if (hit > 0) {
      const i = S.lostLifeIndex, x = W - 16 - heartW - i * (heartW + gap);
      ctx.save();
      ctx.globalAlpha = Math.max(0.12, hit / 26);
      ctx.translate(x + heartW / 2 + Math.sin(performance.now() / 16) * 5, 14 + heartH / 2);
      const scale = 0.72 + progress * 0.58 + Math.sin(performance.now() / 25) * 0.08;
      ctx.scale(scale, scale);
      drawHeart(-heartW / 2, -heartH / 2, u);
      ctx.restore();
    }
  }

  // ---------- Ikon suara (pojok kiri bawah layar menu): nyalakan / matikan musik ----------
  // K = hitam, W = putih. Gelombang suara (hidup) atau tanda X merah (mati) ditambahkan di bawah.
  const IKON_SUARA = [
    ".......KK......",
    "......KWK......",
    ".....KWWK......",
    "KKKKKKWWK......",
    "KWWWWKWWK......",
    "KWWWWKWWK......",
    "KWWWWKWWK......",
    "KKKKKKWWK......",
    ".....KWWK......",
    "......KWK......",
    ".......KK......",
  ];
  const TITIK_GELOMBANG = [[10, 3], [11, 4], [11, 5], [11, 6], [10, 7],
    [12, 1], [13, 2], [13, 3], [13, 4], [13, 5], [13, 6], [13, 7], [13, 8], [12, 9]];
  const TITIK_X = [[10, 3], [14, 3], [11, 4], [13, 4], [12, 5], [11, 6], [13, 6], [10, 7], [14, 7]];
  const IKON_RECT = { x: 14, y: H - 14 - 44, w: 52, h: 44 };   // area ikon (dan area yang bisa diklik)

  function buatIkon(titik, warna) {
    const cv = document.createElement("canvas");
    cv.width = 15;
    cv.height = 11;
    const c = cv.getContext("2d");
    IKON_SUARA.forEach((baris, y) => [...baris].forEach((k, x) => {
      if (k === ".") return;
      c.fillStyle = k === "K" ? "#000" : "#fff";
      c.fillRect(x, y, 1, 1);
    }));
    c.fillStyle = warna;
    titik.forEach(([x, y]) => c.fillRect(x, y, 1, 1));
    return cv;
  }
  const ikonHidup = buatIkon(TITIK_GELOMBANG, "#000");
  const ikonMati = buatIkon(TITIK_X, "#ef4444");

  function drawIkonSuara(a) {
    const u = 3, w = 15 * u, h = 11 * u;               // u = ukuran 1 piksel ikon (naikkan untuk ikon lebih besar)
    ctx.save();
    ctx.translate(IKON_RECT.x + IKON_RECT.w / 2, IKON_RECT.y + IKON_RECT.h / 2 + 2 * a.tekan);
    const s = 1 + 0.12 * a.sorot - 0.06 * a.tekan;     // membesar saat disorot, mengecil saat ditekan
    ctx.scale(s, s);
    ctx.fillStyle = `rgba(0,0,0,${0.28 + 0.12 * a.sorot})`;
    ctx.beginPath();
    ctx.roundRect(-IKON_RECT.w / 2, -IKON_RECT.h / 2, IKON_RECT.w, IKON_RECT.h, 10);
    ctx.fill();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(S.musikMati ? ikonMati : ikonHidup, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  // ---------- Awan bergerak ke kiri ----------
  // Latar (background.jpg) sudah tanpa awan. Awan digambar di sini dari awan.png (satu gambar berisi beberapa
  // bentuk awan, latar transparan). Awan bergeser terus ke kiri; setelah keluar layar, ia muncul lagi dari kanan
  // dengan bentuk yang diacak (dan kadang dibalik kiri-kanan), jadi langit tidak terlihat berulang.
  const imgAwan = new Image();
  imgAwan.src = "../../../public/game-assets/sprites/background/awan.png";

  // Kotak tiap bentuk awan di dalam awan.png (x, y, lebar, tinggi dalam piksel file; 1 piksel awan = 8 piksel file).
  // Kalau awan.png diganti, sesuaikan daftar ini.
  const PX_AWAN = 8;
  const BENTUK_AWAN = [
    { x: 16, y: 16, w: 48, h: 24 },   // 0: 6 x 3 piksel
    { x: 80, y: 16, w: 80, h: 32 },   // 1: 10 x 4 piksel
    { x: 176, y: 16, w: 80, h: 40 },   // 2: 10 x 5 piksel
    { x: 272, y: 16, w: 136, h: 48 },   // 3: 17 x 6 piksel
    { x: 424, y: 16, w: 184, h: 64 },   // 4: 23 x 8 piksel
    { x: 16, y: 96, w: 208, h: 56 },   // 5: 26 x 7 piksel
    { x: 240, y: 96, w: 232, h: 80 },   // 6: 29 x 10 piksel
    { x: 488, y: 96, w: 256, h: 120 },   // 7: 32 x 15 piksel
    { x: 16, y: 232, w: 280, h: 64 },   // 8: 35 x 8 piksel
    { x: 312, y: 232, w: 328, h: 64 },   // 9: 41 x 8 piksel
  ];

  // Awan dibagi 4 lapisan: jauh (kecil, pelan), tengah, dekat (besar, lebih cepat). Lapisan sengaja saling
  // tumpang tindih tingginya, dan awan boleh sedikit menimpa awan lain, jadi tampak bertumpuk tapi tidak penuh.
  //   dasar  = tinggi rata-rata dasar awan (y, satuan kanvas 480 x 640)
  //   sebar  = tiap awan diberi tinggi acak dalam rentang dasar +/- sebar
  //   v      = kecepatan relatif terhadap --m-awan-kecepatan
  //   skala  = ukuran 1 piksel awan di layar (satuan kanvas); tiap awan dibuat 12% lebih besar / kecil secara acak
  //   bentuk = nomor bentuk di BENTUK_AWAN yang boleh dipakai lapisan ini
  //   jarak  = jarak antar-awan dalam satu lapisan [terkecil, terbesar]; angka negatif = boleh saling menimpa
  const TUMPUK_MALAM = 0.12;   // malam hari: awan jarang dan hampir tidak bertumpuk
  const TUMPUK = 0.70;   // sasaran: kira-kira 70% badan awan tertutup awan lain (0 = tidak ada yang menumpuk)
  // Awan terbesar (bentuk 6-9) hanya di lapisan atas dan tengah; lapisan bawah hanya awan kecil / sedang.
  const LAPISAN_AWAN = [
    { dasar: 52,  sebar: 30, v: 0.42, skala: 3.6, bentuk: [3, 4, 5, 6],  jarak: [-40, 60] },    // paling atas
    { dasar: 100, sebar: 36, v: 0.50, skala: 3.9, bentuk: [5, 6, 7, 8],  jarak: [-50, 50] },    // atas (awan besar)
    { dasar: 150, sebar: 34, v: 0.55, skala: 4.0, bentuk: [6, 7, 8, 9],  jarak: [-50, 60] },    // tengah (awan besar)
    { dasar: 200, sebar: 36, v: 0.68, skala: 4.0, bentuk: [3, 4, 5, 8],  jarak: [-40, 70] },    // tengah bawah (sedang)
  ];
  // Malam hari (mode gelap): awannya sedikit saja, jaraknya lebar
  const LAPISAN_MALAM = [
    { dasar: 95,  sebar: 40, v: 0.45, skala: 3.6, bentuk: [3, 4, 5],  jarak: [170, 320] },
    { dasar: 195, sebar: 50, v: 0.60, skala: 3.8, bentuk: [4, 5, 6],  jarak: [150, 300] },
  ];
  const acak = (a, b) => a + Math.random() * (b - a);
  const lebarAwan = (a) => BENTUK_AWAN[a.bentuk].w / PX_AWAN * a.skala;
  const tinggiAwan = (a) => BENTUK_AWAN[a.bentuk].h / PX_AWAN * a.skala;

  // pilih bentuk acak untuk lapisan, usahakan tidak sama dengan bentuk lain yang sedang ada di lapisan itu
  function pilihBentuk(lap, dipakai) {
    const bebas = lap.bentuk.filter((b) => !dipakai.includes(b));
    const pool = bebas.length ? bebas : lap.bentuk;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // pilih tinggi dasar awan a: dari beberapa percobaan dipilih yang tumpang tindihnya paling dekat dengan
  // TUMPUK (sedikit menimpa awan lain, tidak terlalu banyak, tidak juga sejajar lurus)
  function pilihTinggi(a, lain) {
    const w = lebarAwan(a), h = tinggiAwan(a);
    let terbaik = a.lap.dasar, selisihMin = Infinity;
    for (let i = 0; i < 14; i++) {
      const dasar = a.lap.dasar + acak(-a.lap.sebar, a.lap.sebar);
      let tutup = 0;
      for (const c of lain) {
        const lx = Math.min(a.x + w, c.x + lebarAwan(c)) - Math.max(a.x, c.x);
        const ly = Math.min(dasar, c.dasar) - Math.max(dasar - h, c.dasar - tinggiAwan(c));
        if (lx > 0 && ly > 0) tutup += lx * ly;
      }
      const selisih = Math.abs(tutup / (w * h) - (gelap ? TUMPUK_MALAM : TUMPUK)) + (dasar - h < 4 ? 1 : 0);   // jangan sampai terpotong di tepi atas layar
      if (selisih < selisihMin) { selisihMin = selisih; terbaik = dasar; }
    }
    return terbaik;
  }

  // susun awan awal: tiap lapisan diisi dari titik awal acak sampai melewati sisi kanan layar
  const awan = [];
  function susunAwan() {
    awan.length = 0;
    for (const lap of (gelap ? LAPISAN_MALAM : LAPISAN_AWAN)) {
      let x = acak(-140, 100);
      while (x < W + 40) {
        const a = { lap, skala: lap.skala * acak(0.88, 1.12), x,
                    bentuk: pilihBentuk(lap, awan.filter((c) => c.lap === lap).map((c) => c.bentuk)),
                    cermin: Math.random() < 0.5, dasar: lap.dasar };
        a.dasar = pilihTinggi(a, awan);
        awan.push(a);
        x += lebarAwan(a) + acak(lap.jarak[0], lap.jarak[1]);
      }
    }
  }
  susunAwan();

  // awan malam: salinan awan.png yang diberi warna biru gelap (dibuat sekali)
  let kanvasAwanMalam = null;
  function awanMalam() {
    if (kanvasAwanMalam) return kanvasAwanMalam;
    const c = document.createElement("canvas");
    c.width = imgAwan.naturalWidth; c.height = imgAwan.naturalHeight;
    const g = c.getContext("2d");
    g.drawImage(imgAwan, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = "rgba(38,52,120,0.55)";
    g.fillRect(0, 0, c.width, c.height);
    return (kanvasAwanMalam = c);
  }
  let awanTerakhir = performance.now();

  function drawAwan() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - awanTerakhir) / 1000);      // dibatasi supaya tidak loncat setelah tab disembunyikan
    awanTerakhir = now;
    if (!imgAwan.complete || imgAwan.naturalWidth === 0) return;
    const sumberAwan = gelap ? awanMalam() : imgAwan;

    if (state !== "paused") {                                  // saat pause awan ikut berhenti
      for (const a of awan) a.x -= AWAN_KECEPATAN * a.lap.v * dt;
      for (const a of awan) {
        if (a.x + lebarAwan(a) >= 0) continue;                  // sudah keluar dari kiri -> pindah ke kanan, bentuk baru
        const lain = awan.filter((c) => c.lap === a.lap && c !== a);
        const ujung = Math.max(W, ...lain.map((c) => c.x + lebarAwan(c)));
        a.bentuk = pilihBentuk(a.lap, lain.map((c) => c.bentuk));
        a.cermin = Math.random() < 0.5;
        a.skala = a.lap.skala * acak(0.88, 1.12);
        a.x = ujung + acak(a.lap.jarak[0], a.lap.jarak[1]);
        a.dasar = pilihTinggi(a, awan.filter((c) => c !== a));
      }
    }

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    // yang dasarnya lebih rendah (lebih dekat) digambar belakangan, jadi menimpa yang di belakangnya
    for (const a of [...awan].sort((p, q) => p.dasar - q.dasar)) {
      const s = BENTUK_AWAN[a.bentuk];
      const w = s.w / PX_AWAN * a.skala, h = s.h / PX_AWAN * a.skala;
      const y = a.dasar - h;
      if (a.x >= W || a.x + w <= 0) continue;                   // di luar layar, tidak digambar
      if (a.cermin) {
        ctx.save();
        ctx.translate(a.x + w, y);
        ctx.scale(-1, 1);
        ctx.drawImage(sumberAwan, s.x, s.y, s.w, s.h, 0, 0, w, h);
        ctx.restore();
      } else {
        ctx.drawImage(sumberAwan, s.x, s.y, s.w, s.h, a.x, y, w, h);
      }
    }
    ctx.restore();
  }

  // ---------- Matahari ----------
  // Digambar di belakang awan (awan lewat di depannya), dengan cahaya berdenyut pelan dan naik turun sedikit.
  // Gambar: matahari.png (taruh di folder yang sama dengan background.jpg dan awan.png).
  const imgMatahari = new Image(); imgMatahari.src = "../../../public/game-assets/sprites/background/matahari.png";
  const MATAHARI = { x: W - 118, y: 40, skala: 5 };   // posisi sama dengan bulan di mode gelap   // x, y = pojok kiri atas; skala = ukuran 1 piksel gambar

  function drawMatahari() {
    if (!imgMatahari.complete || imgMatahari.naturalWidth === 0) return;
    const w = imgMatahari.naturalWidth * MATAHARI.skala, h = imgMatahari.naturalHeight * MATAHARI.skala;
    const t = lautWaktu;                                   // waktu animasi (ikut berhenti saat pause)
    const naik = Math.round(Math.sin(t * 0.9) * 2);
    const cx = MATAHARI.x + w / 2, cy = MATAHARI.y + h / 2 + naik;
    ctx.save();
    const r = w * (0.95 + 0.08 * Math.sin(t * 1.3));
    const g = ctx.createRadialGradient(cx, cy, w * 0.15, cx, cy, r);
    g.addColorStop(0, "rgba(255,226,140,0.55)");
    g.addColorStop(1, "rgba(255,226,140,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.imageSmoothingEnabled = false;                     // pixel art tetap tajam
    ctx.drawImage(imgMatahari, Math.round(MATAHARI.x), Math.round(cy - h / 2), w, h);
    ctx.restore();
  }

  // ---------- Malam hari (mode gelap) ----------
  // Langit malam bergradasi berundak (gaya piksel) menutupi langit siang pada latar, lengkap dengan bulan, bintang
  // berkedip, dan bintang jatuh. Laut dan daratan diberi lapisan biru gelap. Gambar bulan: bulan.png (folder
  // yang sama dengan background.jpg).
  const LANGIT_BATAS = 376;                                   // tinggi langit sampai cakrawala (satuan kanvas)
  const WARNA_LANGIT = [[7, 11, 36], [16, 28, 74], [44, 66, 126]];   // atas, tengah, dekat cakrawala
  const warnaLangit = (f) => {
    const i = f < 0.5 ? 0 : 1, k = f < 0.5 ? f / 0.5 : (f - 0.5) / 0.5, p = WARNA_LANGIT[i], q = WARNA_LANGIT[i + 1];
    return `rgb(${[0, 1, 2].map((n) => Math.round(p[n] + (q[n] - p[n]) * k)).join(",")})`;
  };
  const imgBulan = new Image(); imgBulan.src = "../../../public/game-assets/sprites/background/bulan.png";
  const BULAN = { x: W - 118, y: 46, lebar: 84 };              // pojok kiri atas dan lebar bulan
  const bintang = (function () {
    let seed = 7919;                                          // pengacak tetap supaya letak bintang tidak berubah-ubah
    const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const warna = ["#ffffff", "#fff3c4", "#cfe0ff"], daftar = [];
    for (let i = 0; i < 70; i++) {
      daftar.push({ x: Math.round(r() * W / 3) * 3, y: Math.round(Math.pow(r(), 1.3) * 340 / 3) * 3,
                    plus: r() < 0.14, u: r() < 0.5 ? 3 : 2, fase: r() * 6.28, laju: 1 + r() * 2.5, warna: warna[Math.floor(r() * 3)] });
    }
    return daftar;
  })();
  const bintangJatuh = [];
  let bintangJatuhWaktu = 1.5, malamTerakhir = performance.now();

  function drawLangitMalam() {
    const t = lautWaktu;
    const pita = 16, tinggi = LANGIT_BATAS / pita;
    for (let i = 0; i < pita; i++) {
      ctx.fillStyle = warnaLangit(i / (pita - 1));
      ctx.fillRect(0, Math.floor(i * tinggi), W, Math.ceil(tinggi) + 1);
    }
    for (const b of bintang) {                                // bintang berkedip pelan
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * b.laju + b.fase);
      ctx.fillStyle = b.warna;
      if (b.plus) { ctx.fillRect(b.x - 3, b.y, 9, 3); ctx.fillRect(b.x, b.y - 3, 3, 9); }
      else ctx.fillRect(b.x, b.y, b.u, b.u);
    }
    ctx.globalAlpha = 1;
    if (imgBulan.complete && imgBulan.naturalWidth > 0) {
      const w = BULAN.lebar, h = w * imgBulan.naturalHeight / imgBulan.naturalWidth;
      const naik = Math.sin(t * 0.7) * 1.5;
      const cx = BULAN.x + w / 2, cy = BULAN.y + h / 2 + naik, r = w * (0.95 + 0.05 * Math.sin(t * 1.1));
      const g = ctx.createRadialGradient(cx, cy, w * 0.3, cx, cy, r);   // cahaya lembut di sekitar bulan
      g.addColorStop(0, "rgba(190,210,255,0.30)"); g.addColorStop(1, "rgba(190,210,255,0)");
      ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      ctx.save();
      ctx.imageSmoothingEnabled = false;                      // pixel art tetap tajam
      ctx.drawImage(imgBulan, Math.round(BULAN.x), Math.round(BULAN.y + naik), w, h);
      ctx.restore();
    }
  }

  const musimDingin = (new Date().getMonth() === 11 || new Date().getMonth() === 0);
  const salju = [];
  for (let i = 0; i < 34; i++) salju.push({ x: Math.random() * W, y: Math.random() * H,
    ukuran: Math.random() < 0.7 ? 2 : 3, laju: 20 + Math.random() * 42, goyang: Math.random() * 6.28 });
  const kembangApi = [];
  const partikelHadiah = [];
  let hadiahKembangApiAktif = false, hadiahKembangApiTerakhir = performance.now();
  function buatLedakanHadiah(x, y) {
    const warna = ["#ffd66b", "#ff8bbd", "#91e8ff", "#d7a5ff", "#fff4c7"];
    for (let i = 0; i < 28; i++) {
      const a = i * Math.PI * 2 / 28, laju = 68 + Math.random() * 82;
      partikelHadiah.push({ x, y, vx: Math.cos(a) * laju, vy: Math.sin(a) * laju,
        umur: 0, hidup: 0.75 + Math.random() * 0.45, warna: warna[Math.floor(Math.random() * warna.length)] });
    }
  }
  let kembangApiBerikutnya = 2.5, musimTerakhir = performance.now();

  function drawEfekMusimDingin() {
    if (!musimDingin) return;
    const now = performance.now(), dt = Math.min(0.08, (now - musimTerakhir) / 1000);
    musimTerakhir = now;
    if (state !== "paused") {
      for (const f of salju) {
        f.y += f.laju * dt; f.x += Math.sin(lautWaktu * 1.4 + f.goyang) * 11 * dt;
        if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; }
        if (f.x < -3) f.x = W + 3; if (f.x > W + 3) f.x = -3;
      }
      kembangApiBerikutnya -= dt;
      if (kembangApiBerikutnya <= 0) {
        const warna = ["#ffd66b", "#ff8bbd", "#91e8ff", "#d7a5ff"];
        const x = 35 + Math.random() * (W - 70), y = 55 + Math.random() * 170;
        for (let i = 0; i < 18; i++) {
          const a = i * Math.PI * 2 / 18, laju = 35 + Math.random() * 55;
          kembangApi.push({ x, y, vx: Math.cos(a) * laju, vy: Math.sin(a) * laju, umur: 0,
            hidup: 0.65 + Math.random() * 0.45, warna: warna[Math.floor(Math.random() * warna.length)] });
        }
        kembangApiBerikutnya = 3.5 + Math.random() * 3.5;
      }
      for (const p of kembangApi) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 20 * dt; p.umur += dt; }
      for (let i = kembangApi.length - 1; i >= 0; i--) if (kembangApi[i].umur >= kembangApi[i].hidup) kembangApi.splice(i, 1);
    }
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, LANGIT_BATAS); ctx.clip();
    for (const p of kembangApi) {
      ctx.globalAlpha = Math.max(0, 1 - p.umur / p.hidup); ctx.fillStyle = p.warna;
      ctx.fillRect(Math.round(p.x / 3) * 3, Math.round(p.y / 3) * 3, 3, 3);
    }
    ctx.restore();
  }

  function drawSaljuJatuh() {
    if (!musimDingin) return;
    ctx.globalAlpha = 0.82; ctx.fillStyle = "#f5fbff";
    for (const f of salju) ctx.fillRect(Math.round(f.x), Math.round(f.y), f.ukuran, f.ukuran);
    ctx.globalAlpha = 1;
  }

  function drawBintangJatuh() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - malamTerakhir) / 1000);
    malamTerakhir = now;
    if (state !== "paused") {
      bintangJatuhWaktu -= dt;
      if (bintangJatuhWaktu <= 0 && bintangJatuh.length < 2) {   // sesekali muncul, arah miring ke bawah
        const kiri = Math.random() < 0.7;
        bintangJatuh.push({ x: kiri ? acak(W * 0.35, W + 30) : acak(-30, W * 0.6), y: acak(8, 170),
                            vx: (kiri ? -1 : 1) * acak(230, 320), vy: acak(110, 170), umur: 0, hidup: acak(0.7, 1.1) });
        bintangJatuhWaktu = acak(3, 8);
      }
      for (const s of bintangJatuh) { s.x += s.vx * dt; s.y += s.vy * dt; s.umur += dt; }
      for (let i = bintangJatuh.length - 1; i >= 0; i--) if (bintangJatuh[i].umur > bintangJatuh[i].hidup) bintangJatuh.splice(i, 1);
    }
    for (const s of bintangJatuh) {
      const pudar = Math.max(0, Math.min(1, s.umur / 0.1, (s.hidup - s.umur) / 0.3));
      const len = Math.hypot(s.vx, s.vy), ux = s.vx / len, uy = s.vy / len;
      for (let k = 0; k < 10; k++) {                          // kepala terang di depan, ekor memudar ke belakang
        ctx.globalAlpha = pudar * (1 - k / 10);
        ctx.fillStyle = k < 2 ? "#ffffff" : "#bcd0ff";
        const u = k < 3 ? 3 : 2;
        ctx.fillRect(Math.round((s.x - ux * k * 6) / 3) * 3, Math.round((s.y - uy * k * 6) / 3) * 3, u, u);
      }
    }
    ctx.globalAlpha = 1;
  }

  // laut dan daratan malam hari: lapisan biru gelap
  function drawGelapDarat() {
    ctx.fillStyle = "rgba(10,18,60,0.58)";
    ctx.fillRect(0, LANGIT_BATAS, W, H - LANGIT_BATAS);
  }

  // ---------- Laut hidup ----------
  // Gelombang kecil (garis putus-putus ala piksel) di atas laut pada latar: bergeser pelan ke kiri, naik turun
  // sedikit dan berkilau. Latar tetap dari gambar CSS, ini hanya hiasan tambahan di atasnya.
  const LAUT_Y1 = 382, LAUT_Y2 = 438;    // batas atas dan bawah laut pada latar (satuan kanvas)
  const PX_LAUT = 3;                      // ukuran 1 "piksel" gelombang
  const gelombang = [];
  for (let y = LAUT_Y1; y < LAUT_Y2; y += 5) {
    const dekat = (y - LAUT_Y1) / (LAUT_Y2 - LAUT_Y1);     // 0 = jauh (dekat cakrawala), 1 = dekat
    const n = 3 + Math.round(dekat * 2);
    for (let i = 0; i < n; i++) {
      gelombang.push({
        y, x: Math.random() * W,
        len: Math.round((3 + Math.random() * 5 + dekat * 4)) * PX_LAUT,
        v: 3 + dekat * 9 + Math.random() * 4,               // makin dekat makin cepat
        fase: Math.random() * 6.28, dekat,
      });
    }
  }
  let lautWaktu = 0, lautTerakhir = performance.now();

  // Bayangan awan di laut: bercak gelap transparan yang melayang pelan ke kiri (bentuknya berundak seperti piksel).
  const bayangan = [];
  for (let i = 0; i < 5; i++) {
    bayangan.push({ x: (i / 5) * (W + 200) - 100 + Math.random() * 40, w: 70 + Math.random() * 90,
                    y: LAUT_Y1 + 10 + Math.random() * (LAUT_Y2 - LAUT_Y1 - 26), v: 5 + Math.random() * 6 });
  }
  function drawBayanganAwan(t) {
    ctx.fillStyle = "rgba(25,55,130,0.16)";
    for (const b of bayangan) {
      const total = W + b.w + 200;
      const x = ((b.x - b.v * t) % total + total) % total - b.w - 100;
      const baris = 4, tinggi = PX_LAUT * 2;
      for (let r = 0; r < baris; r++) {
        const k = (r - (baris - 1) / 2) / (baris / 2);                 // -1 .. 1
        const lebar = Math.round(b.w * Math.sqrt(1 - k * k * 0.85) / PX_LAUT) * PX_LAUT;
        ctx.fillRect(Math.round((x + (b.w - lebar) / 2) / PX_LAUT) * PX_LAUT,
                     Math.round((b.y + r * tinggi) / PX_LAUT) * PX_LAUT, lebar, tinggi);
      }
    }
  }

  function drawLaut() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lautTerakhir) / 1000);
    lautTerakhir = now;
    if (state !== "paused") lautWaktu += dt;               // saat pause laut ikut berhenti
    const t = lautWaktu;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, LAUT_Y1, W, LAUT_Y2 - LAUT_Y1); ctx.clip();
    if (!gelap) drawBayanganAwan(t);                       // bayangan awan hanya siang hari
    for (const g of gelombang) {
      const lebar = g.len + 2 * PX_LAUT;
      let x = ((g.x - g.v * t) % (W + lebar) + (W + lebar)) % (W + lebar) - lebar;
      const naik = Math.round(Math.sin(t * 1.6 + g.fase) * 1.2) * PX_LAUT / 3;   // naik turun pelan
      const kilau = 0.5 + 0.5 * Math.sin(t * 2.2 + g.fase * 2);
      ctx.fillStyle = `rgba(255,255,255,${(0.28 + 0.4 * kilau) * (0.55 + 0.45 * g.dekat)})`;
      ctx.fillRect(Math.round(x / PX_LAUT) * PX_LAUT, Math.round(g.y + naik), g.len, PX_LAUT);
      if (kilau > 0.75) {                                   // kilau terang kecil di tengah gelombang
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.fillRect(Math.round((x + g.len / 2) / PX_LAUT) * PX_LAUT, Math.round(g.y + naik), PX_LAUT * 2, PX_LAUT);
      }
    }
    ctx.restore();
  }

  // ---------- Burung terbang ----------
  // Sesekali ada burung kecil melintas di langit (arah acak), sayapnya mengepak. Berhenti saat pause.
  const PX_BURUNG = 3;
  const BURUNG_SAYAP = [                       // 2 bingkai: sayap naik / turun (x = piksel terisi)
    ["x.....x", "xx...xx", ".xxxxx.", "..xxx.."],
    ["..xxx..", ".xxxxx.", "xx...xx", "x.....x"],
  ];
  const burung = [];
  let burungWaktu = 2, burungTerakhir = performance.now();

  function drawBurung() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - burungTerakhir) / 1000);
    burungTerakhir = now;
    if (state !== "paused") {
      burungWaktu -= dt;
      if (burungWaktu <= 0 && burung.length < 3) {
        const kiri = Math.random() < 0.5, kawanan = Math.random() < 0.4 ? 2 + Math.floor(Math.random() * 2) : 1;
        const y = 50 + Math.random() * 200, v = 45 + Math.random() * 30;
        for (let i = 0; i < kawanan; i++) {            // kawanan kecil terbang berurutan
          burung.push({ x: kiri ? W + 20 + i * 34 : -40 - i * 34, y: y + i * 12 - (i % 2) * 24,
                        arah: kiri ? -1 : 1, v, fase: Math.random() * 6.28 });
        }
        burungWaktu = gelap ? 20 + Math.random() * 14 : 7 + Math.random() * 10;   // malam hari lebih jarang lewat
      }
      for (const b of burung) { b.x += b.arah * b.v * dt; b.fase += dt * 9; }
      for (let i = burung.length - 1; i >= 0; i--) {
        if (burung[i].x < -80 || burung[i].x > W + 80 + 120) burung.splice(i, 1);
      }
    }
    ctx.fillStyle = gelap ? "#b4bfe6" : "#2f3d5c";            // malam: warna terang supaya terlihat
    for (const b of burung) {
      const bingkai = BURUNG_SAYAP[Math.sin(b.fase) > 0 ? 0 : 1];
      const bx = Math.round(b.x / PX_BURUNG) * PX_BURUNG, by = Math.round((b.y + Math.sin(b.fase / 2) * 2) / PX_BURUNG) * PX_BURUNG;
      bingkai.forEach((baris, r) => {
        for (let c = 0; c < baris.length; c++) {
          if (baris[c] === "x") ctx.fillRect(bx + c * PX_BURUNG, by + r * PX_BURUNG, PX_BURUNG, PX_BURUNG);
        }
      });
    }
  }

  // ---------- Rumput bergoyang ----------
  // Pita rumput hijau muda pada latar digambar ulang dari gambar latar yang sama, dipotong per baris tipis lalu
  // digeser kiri-kanan sedikit: ujung rumput di atas paling banyak bergoyang, makin ke bawah makin diam,
  // jadi tetap menyatu dengan latar. Kalau gambar latar gagal dimuat, yang tampil tetap latar biasa (diam).
  const imgRumput = new Image();
  (function () {
    const m = /url\(["']?(.*?)["']?\)/.exec(getComputedStyle(canvas).backgroundImage || "");
    imgRumput.src = m ? m[1] : "../../../public/game-assets/sprites/background/background.jpg";
  })();
  const RUMPUT_Y1 = 430, RUMPUT_Y2 = 484;     // pita rumput yang bergoyang (satuan kanvas)
  const RUMPUT_AMPLITUDO = 3.2;               // geseran terbesar di ujung rumput (satuan kanvas)

  function drawRumput() {
    if (!imgRumput.complete || imgRumput.naturalWidth === 0) return;
    const iw = imgRumput.naturalWidth, ih = imgRumput.naturalHeight;
    const k = Math.max(W / iw, H / ih), dh = ih * k, dy = H - dh, dx = (W - iw * k) / 2;   // sama seperti CSS "cover"
    const t = lautWaktu, sc = canvas.width / W, baris = 4;                                 // baris = tinggi irisan (piksel gambar)
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    for (let sy = Math.floor((RUMPUT_Y1 - dy) / k); sy < (RUMPUT_Y2 - dy) / k; sy += baris) {
      const y = dy + sy * k, tinggi = baris * k;
      if (y >= RUMPUT_Y2) break;
      const naik = Math.min(1, Math.max(0, (y - RUMPUT_Y1) / 8));                           // 0 di atas pita, lalu naik
      const turun = Math.max(0, 1 - Math.max(0, y - 440) / (RUMPUT_Y2 - 440));              // makin bawah makin kecil
      const amp = RUMPUT_AMPLITUDO * naik * turun;
      const geser = amp * (Math.sin(t * 1.7 - y * 0.16) * 0.7 + Math.sin(t * 0.9 + y * 0.05) * 0.5);
      const gx = Math.round(geser * sc / 2) / sc * 2;                                       // pas ke piksel layar
      const y0 = Math.round(y * sc) / sc, y1 = Math.round((y + tinggi) * sc) / sc;
      ctx.drawImage(imgRumput, 0, sy, iw, baris, dx + gx, y0, iw * k, y1 - y0 + 0.5 / sc);
    }
    ctx.restore();
  }

  // ---------- Tanaman di daratan ----------
  // Bunga, rumput, dan semak kecil yang tersebar tetap di tempatnya (posisi acak tapi sama tiap game dibuka),
  // bergoyang pelan. Digambar di belakang kucing dan makanan.
  const PX_TANAMAN = 3;
  const DARAT_Y1 = 450, DARAT_Y2 = 628;
  const tanaman = (function () {
    let seed = 20241129;                                       // pengacak tetap supaya tata letak tidak berubah-ubah
    const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const daftar = [];
    const warnaBunga = ["#ff5d6c", "#ffd23f", "#ffffff", "#ff8fd0", "#8fc2ff"];
    const taruh = (jenis, n, yMin, yMax) => {
      for (let i = 0; i < n; i++) {
        const x = Math.round(r() * (W - 20) / PX_TANAMAN) * PX_TANAMAN + 6;
        const y = Math.round((yMin + r() * (yMax - yMin)) / PX_TANAMAN) * PX_TANAMAN;
        if (x < 90 && y > 560) continue;                         // jangan menutupi ikon suara di kiri bawah
        daftar.push({ jenis, x, y, fase: r() * 6.28, warna: warnaBunga[Math.floor(r() * warnaBunga.length)] });
      }
    };
    taruh("semak", 4, DARAT_Y1 + 4, DARAT_Y1 + 22);
    taruh("rumput", 22, DARAT_Y1 + 10, DARAT_Y2);
    taruh("bunga", 20, DARAT_Y1 + 14, DARAT_Y2);
    return daftar.sort((a, b) => a.y - b.y);                      // yang lebih bawah digambar belakangan
  })();

  function drawTanaman() {
    const t = lautWaktu, P = PX_TANAMAN;
    const k = (x, y, w, h, warna) => { ctx.fillStyle = warna; ctx.fillRect(x, y, w * P, h * P); };
    for (const o of tanaman) {
      const goyang = Math.sin(t * 1.4 + o.fase);
      const g = goyang > 0.55 ? P : goyang < -0.55 ? -P : 0;      // kepala tanaman bergeser 1 piksel ke kiri / kanan
      if (o.jenis === "bunga") {
        k(o.x, o.y + 2 * P, 1, 2, "#3f8a2e");                       // batang
        k(o.x - P, o.y + 3 * P, 1, 1, "#4e9a35"); k(o.x + P, o.y + 3 * P, 1, 1, "#4e9a35");   // daun
        k(o.x + g, o.y - P, 1, 1, o.warna); k(o.x - P + g, o.y, 3, 1, o.warna);
        k(o.x + g, o.y + P, 1, 1, o.warna);
        k(o.x + g, o.y, 1, 1, o.warna === "#ffd23f" ? "#e8892b" : "#ffd23f");                 // putik
      } else if (o.jenis === "rumput") {
        k(o.x, o.y + 2 * P, 3, 1, "#4e9a35");
        k(o.x, o.y + P, 1, 1, "#4e9a35"); k(o.x + 2 * P, o.y + P, 1, 1, "#4e9a35");
        k(o.x + g, o.y, 1, 2, "#6dbb3f"); k(o.x + P, o.y + P, 1, 1, "#6dbb3f");
        if (g) k(o.x + g, o.y - P, 1, 1, "#6dbb3f");
      } else {                                                   // semak
        const baris = [[3, "#4e9a35"], [7, "#4e9a35"], [9, "#3f8a2e"], [9, "#3f8a2e"]];
        baris.forEach(([lebar, warna], i) => k(o.x - Math.floor(lebar / 2) * P, o.y + i * P, lebar, 1, warna));
        k(o.x - 2 * P, o.y + P, 2, 1, "#8fd65a"); k(o.x - P, o.y, 1, 1, "#8fd65a");          // sorot cahaya
        k(o.x + 2 * P, o.y + 2 * P, 1, 1, "#ff5d6c"); k(o.x - 3 * P, o.y + 3 * P, 1, 1, "#ff5d6c");   // buah merah
      }
    }
  }


  // ---------- Pohon natal + hadiah (pojok kiri atas rumput, siang dan malam) ----------
  // Semua ukuran dalam satuan kanvas (lebar 480). Gambar dipotong otomatis ke bagian yang terisi, jadi tepi
  // transparan di file PNG tidak memengaruhi posisi. Kalau pohon sampai terpotong di pinggir kiri, seluruhnya
  // digeser ke kanan sampai terlihat penuh.
  const POHON = {
    tinggi: 350,        // tinggi pohon (lebarnya mengikuti gambar)
    kiri: -15,          // jarak pohon dari pinggir kiri kanvas
    dasar: 484,         // garis tanah pangkal pohon (angka lebih besar = pohon lebih turun)
    margin: -15,        // jarak aman dari pinggir kiri; kalau ada yang kurang dari ini, digeser ke kanan
  };
  const HADIAH_POHON = [];  // kosong = tanpa hadiah. Mau menambah lagi: { dx: geser dari batang, w: lebar, turun: alas di bawah pangkal pohon }
  const WARNA_BAYANGAN_POHON = "rgba(18,46,22,0.36)";       // bayangan di rumput (siang)
  const WARNA_MALAM_POHON = "rgba(10,18,60,0.50)";          // lapisan biru malam, rata di seluruh pohon

  // kotak bagian gambar yang tidak transparan (dihitung sekali per gambar)
  const kotakCache = new Map();
  function kotakIsi(img) {
    if (kotakCache.has(img)) return kotakCache.get(img);
    let k = { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight };
    try {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        if (d[(y * c.width + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 >= x0 && y1 >= y0) k = { sx: x0, sy: y0, sw: x1 - x0 + 1, sh: y1 - y0 + 1 };
    } catch (e) { /* gambar tidak boleh dibaca (mis. dibuka lewat file://): pakai gambar utuh */ }
    kotakCache.set(img, k);
    return k;
  }

  // bayangan bulat pipih berundak (gaya piksel), pusat (cx, y) dan setengah lebar hw
  function bayanganPiksel(g, cx, y, hw, baris) {
    const P = 3;
    for (let r = 0; r < baris; r++) {
      const k = (r - (baris - 1) / 2) / (baris / 2);
      const lebar = Math.max(P, Math.round(2 * hw * Math.sqrt(1 - k * k * 1.05) / P) * P);
      g.fillRect(Math.round((cx - lebar / 2) / P) * P, Math.round(y / P) * P + r * P, lebar, P);
    }
  }

  // pohon + hadiah + bayangan digambar sekali ke kanvas kecil (resolusi layar), lalu ditempel tiap frame
  let lapisPohon = null;
  function bangunPohon() {
    const sc = canvas.width / W;
    if (!imgPohonNatal.complete || imgPohonNatal.naturalWidth === 0) return null;
    const adaHadiah = imgHadiah.complete && imgHadiah.naturalWidth > 0;
    if (lapisPohon && lapisPohon.sc === sc && lapisPohon.gelap === gelap && lapisPohon.adaHadiah === adaHadiah) return lapisPohon;

    const kp = kotakIsi(imgPohonNatal);
    const lebar = POHON.tinggi * kp.sw / kp.sh;
    const hadiah = adaHadiah ? HADIAH_POHON.map((h) => {
      const kh = kotakIsi(imgHadiah);
      return { ...h, tinggi: h.w * kh.sh / kh.sw, kh };
    }) : [];

    // posisi horizontal: batang ada di tengah pohon; geser kanan kalau ada bagian yang keluar dari kiri
    let cx = POHON.kiri + lebar / 2;
    let kiriMin = cx - lebar / 2;
    for (const h of hadiah) kiriMin = Math.min(kiriMin, cx + h.dx - h.w / 2);
    if (kiriMin < POHON.margin) cx += POHON.margin - kiriMin;
    const atas = POHON.dasar - POHON.tinggi;

    // kotak area gambar
    let x0 = cx - lebar / 2, x1 = cx + lebar / 2, y1 = POHON.dasar + 10;
    for (const h of hadiah) { x0 = Math.min(x0, cx + h.dx - h.w / 2); x1 = Math.max(x1, cx + h.dx + h.w / 2); y1 = Math.max(y1, POHON.dasar + h.turun + 6); }
    x0 = Math.floor(x0) - 4; x1 = Math.ceil(x1) + 4; const y0 = Math.floor(atas) - 2; y1 = Math.ceil(y1);

    const kanvas = document.createElement("canvas");
    kanvas.width = Math.ceil((x1 - x0) * sc); kanvas.height = Math.ceil((y1 - y0) * sc);
    const g = kanvas.getContext("2d");
    g.setTransform(sc, 0, 0, sc, -x0 * sc, -y0 * sc);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";

    // bayangan: di bawah pohon, dan kecil di bawah tiap hadiah (digambar paling belakang)
    g.fillStyle = WARNA_BAYANGAN_POHON;
    bayanganPiksel(g, cx, POHON.dasar - 4, lebar * 0.32, 3);
    for (const h of hadiah) bayanganPiksel(g, cx + h.dx + 2, POHON.dasar + h.turun - 5, h.w * 0.62, 3);

    g.drawImage(imgPohonNatal, kp.sx, kp.sy, kp.sw, kp.sh, cx - lebar / 2, atas, lebar, POHON.tinggi);
    for (const h of hadiah.slice().sort((a, b) => a.turun - b.turun)) {   // yang paling depan (paling bawah) digambar terakhir
      g.drawImage(imgHadiah, h.kh.sx, h.kh.sy, h.kh.sw, h.kh.sh, cx + h.dx - h.w / 2, POHON.dasar + h.turun - h.tinggi, h.w, h.tinggi);
    }
    if (gelap) {                                              // malam: seluruh pohon diberi warna biru yang sama rata
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = WARNA_MALAM_POHON;
      g.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
    lapisPohon = { sc, gelap, adaHadiah, kanvas, x: x0, y: y0, w: kanvas.width / sc, h: kanvas.height / sc };
    return lapisPohon;
  }

  function drawPohonNatal() {
    const p = bangunPohon();
    if (!p) return;
    ctx.save();
    ctx.imageSmoothingEnabled = false;                        // sudah pas dengan piksel layar, tidak perlu dihaluskan lagi
    ctx.drawImage(p.kanvas, p.x, p.y, p.w, p.h);
    ctx.restore();
  }

  const saljuRumput = (function () {
    let seed = 20261204;
    const acakTetap = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const daftar = [];
    for (let i = 0; i < 72; i++) {
      daftar.push({
        x: Math.round(acakTetap() * (W - 12) / 3) * 3 + 3,
        y: Math.round((DARAT_Y1 + 4 + acakTetap() * (DARAT_Y2 - DARAT_Y1 - 8)) / 3) * 3,
        w: (1 + Math.floor(acakTetap() * 4)) * 3,
      });
    }
    for (const o of tanaman) {
      if (acakTetap() < 0.68) {
        daftar.push({ x: o.x - 3, y: o.y - 3, w: (2 + Math.floor(acakTetap() * 3)) * 3 });
      }
    }
    return daftar;
  })();

  function drawSaljuRumput() {
    ctx.save();
    for (const p of saljuRumput) {
      ctx.fillStyle = "#cfe4f5";
      ctx.fillRect(p.x, p.y + 2, p.w, 3);
      ctx.fillStyle = "#f5fbff";
      ctx.fillRect(p.x + 3, p.y, Math.max(3, p.w - 3), 3);
    }
    ctx.restore();
  }

  // ---------- Makanan ----------
  const FOOD_FILES = [
    "ayam", "ikan-lele", "ikan-badut", "ikan-matang", "ikan-merah",
    "ikan-mentah", "paha-ayam", "steak", "daging-kambing", "daging-babi", "daging-panggang"
  ];
  const FOOD_SIZE = U.makanan; // sisi terpanjang makanan di layar (px)

  const foodImgs = FOOD_FILES.map((name) => {
    const img = new Image();
    img.src = `../../../public/game-assets/sprites/makanan/${name}.png`;
    return img;
  });

  function drawFood(x, y, idx) {
    const img = foodImgs[idx];
    if (!img.complete || img.naturalWidth === 0) return;
    const k = FOOD_SIZE * (S.skalaKucing || 1) / Math.max(img.naturalWidth, img.naturalHeight);
    const w = img.naturalWidth * k;
    const h = img.naturalHeight * k;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  }

  // ---------- Ledakan ----------
  const imgLedakan = new Image();
  imgLedakan.src = "../../../public/game-assets/sprites/duarr/ledakan.png";

  function drawExplosion() {
    if (!explosion || !imgLedakan.complete || imgLedakan.naturalWidth === 0) return;
    const p = explosion.t / EXPLOSION_FRAMES;          // 0 -> 1
    const size = U.ledakan * (S.skalaKucing || 1);
    const k = size / Math.max(imgLedakan.naturalWidth, imgLedakan.naturalHeight);
    const w = imgLedakan.naturalWidth * k;
    const h = imgLedakan.naturalHeight * k;
    ctx.save();
    ctx.globalAlpha = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4; // memudar di akhir
    ctx.drawImage(imgLedakan, explosion.x - w / 2, explosion.y - h / 2, w, h);
    ctx.restore();
  }

  // ===== BAGIAN KARAKTER =====
  // Ganti isi fungsi ini kalau mau karakter sendiri.
  // Area tabrakan tetap pakai player.x, player.y, player.w, player.h
  // (diatur di resetGame), jadi gambar bebas, hitbox tidak ikut berubah.
  const imgMangap = new Image();
  imgMangap.src = "../../../public/game-assets/sprites/meong/kucing-mangap.png";
  const imgKunyah = new Image();
  imgKunyah.src = "../../../public/game-assets/sprites/meong/kucing-kunyah.png";
  const imgKetawa = new Image();
  imgKetawa.src = "../../../public/game-assets/sprites/meong/kucing-ketawa.png";
  const imgMenuKucing = [1, 2, 3].map((n) => {
    const img = new Image();
    img.src = `../../../public/game-assets/sprites/meong/kucing-menu-${n}.png`;
    return img;
  });

  function drawPlayer() {
    const img = chewTimer > 0 ? imgKunyah : imgMangap;
    if (!img.complete || img.naturalWidth === 0) return;

    const sk = S.skalaKucing || 1;                       // perbesaran kucing (diatur di meong.js: SKALA_KUCING)
    const rasio = img.naturalHeight / img.naturalWidth;
    const drawW = U.kucing * sk;
    const drawH = drawW * rasio;
    const cx = player.x + player.w / 2;
    const yAtas = player.y + player.h - 65 + U.kucing * rasio - drawH;   // garis kaki kucing tetap di tempat semula
    const getar = S.shakeAmount;
    const goyangX = getar > 0 ? Math.sin(performance.now() / 22) * getar * 1.5 : 0;
    const goyangY = getar > 0 ? Math.cos(performance.now() / 18) * getar * 0.35 : 0;
    const putar = getar > 0 ? Math.sin(performance.now() / 24) * Math.min(0.14, getar * 0.022) : 0;
    ctx.imageSmoothingEnabled = false; // biar pixel art tetap tajam
    ctx.save();
    ctx.translate(cx + goyangX, yAtas + drawH / 2 + goyangY);
    ctx.rotate(putar);
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  // ---------- Tulisan ----------
  // efek (semua opsional):
  //   gelombang: n   huruf naik-turun satu per satu (n = tinggi gelombang)
  //   pelangi: true  warna huruf berganti-ganti
  //   denyut: n      tulisan membesar-mengecil pelan
  //   kedip: true    tulisan memudar-menyala
  //   melayang: n    seluruh tulisan naik-turun
  //   skala: n       ukuran tetap (dipakai untuk efek pop skor)
  //   bayangan: warna  bayangan timbul di bawah huruf
  //   bayanganJarak: n jarak bayangan (px), turun: n huruf turun ke arah bayangan (efek ditekan)
  // Tulisan judul "Meong": isi dua tingkat (krem terang di atas, hijau muda di bawah), garis pinggir cokelat tua
  // tebal, dan sisi 3D ke kanan-bawah. Warna dan tebal sisi diatur di JUDUL_GAYA.
  const JUDUL_GAYA = { atas: "#f1f4dc", bawah: "#c3d3ae", garis: "#5a3b3b", tebal: 0.14 };   // tebal = tebal sisi 3D (x ukuran huruf)
  function drawJudul(teks, x, y, size) {
    const px = size * U.teks, g = JUDUL_GAYA;
    ctx.save();
    ctx.font = `${px}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = px / 3.4;
    ctx.strokeStyle = g.garis;
    const dalam = Math.max(2, Math.round(px * g.tebal));
    for (let i = dalam; i >= 0; i--) ctx.strokeText(teks, x + i, y + i);   // sisi 3D: garis digeser berlapis
    const gr = ctx.createLinearGradient(0, y - px * 0.8, 0, y);            // isi huruf: bagian atas terang, bawah sedikit hijau
    gr.addColorStop(0, g.atas); gr.addColorStop(0.5, g.atas);
    gr.addColorStop(0.5, g.bawah); gr.addColorStop(1, g.bawah);
    ctx.fillStyle = gr;
    ctx.fillText(teks, x, y);
    ctx.restore();
  }

  function drawText(text, x, y, size, color = C.teks, align = "center", garis = null, efek = {}) {
    let px = size * U.teks;                            // ukuran huruf (skala tulisan diatur di CSS)
    ctx.font = `${px}px ${FONT}`;
    const lebar0 = ctx.measureText(text).width, maks = W - 24;
    if (align === "center" && lebar0 > maks) {         // kalau kelebaran, kecilkan otomatis
      px *= maks / lebar0;
      ctx.font = `${px}px ${FONT}`;
    }
    const t = performance.now() / 1000;
    const total = ctx.measureText(text).width;

    ctx.save();
    ctx.translate(x, y + (efek.melayang ? Math.sin(t * 2.5) * efek.melayang : 0));
    const s = (efek.skala || 1) * (efek.denyut ? 1 + Math.sin(t * 5) * efek.denyut : 1);
    ctx.scale(s, s);
    if (efek.kedip) ctx.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(t * 3));

    ctx.font = `${px}px ${FONT}`;
    ctx.textAlign = "left";
    ctx.lineJoin = "round";
    const awal = align === "center" ? -total / 2 : align === "right" ? -total : 0;
    const perHuruf = efek.gelombang || efek.pelangi;

    // hitung posisi tiap potongan teks (satu huruf, atau seluruh teks kalau tanpa efek per huruf)
    const bagian = (perHuruf ? [...text] : [text]).map((ch, i) => ({
      ch,
      i,
      cx: awal + (perHuruf ? ctx.measureText(text.slice(0, i)).width : 0),
      cy: efek.gelombang ? Math.sin(t * 6 + i * 0.5) * efek.gelombang : 0,
    }));

    const jb = efek.bayanganJarak != null ? efek.bayanganJarak : px / 8;           // jarak bayangan
    const dy = efek.turun || 0;                        // huruf turun, bayangan tetap di tempat

    // 1) bayangan
    if (efek.bayangan) {
      ctx.fillStyle = efek.bayangan;
      bagian.forEach((b) => ctx.fillText(b.ch, b.cx + jb, b.cy + jb));
    }
    // 2) garis pinggir (digambar semua dulu supaya tidak menimpa isi huruf di sebelahnya)
    if (garis) {
      ctx.lineWidth = px / 4;
      ctx.strokeStyle = garis;
      bagian.forEach((b) => ctx.strokeText(b.ch, b.cx, b.cy + dy));
    }
    // 3) isi huruf
    bagian.forEach((b) => {
      ctx.fillStyle = efek.pelangi ? `hsl(${(t * 120 + b.i * 25) % 360} 90% 65%)` : color;
      ctx.fillText(b.ch, b.cx, b.cy + dy);
    });
    ctx.restore();
  }

  // warna tombol (cokelat keemasan): permukaan, sisi bawah, garis pinggir, kilap. Ubah di sini kalau mau ganti warna.
  const WARNA_TOMBOL_COKELAT = { muka: "#cc9028", sisi: "#8c5c18", garis: "#2c2430", kilap: "rgba(255,216,112,0.75)" };
  // tombol 3D: sisi bawah tetap, permukaan turun saat ditekan, terang saat disorot
  function drawTombol(b, a) {
    const tebal = 6;                                   // tebal sisi tombol
    const turun = tebal * a.tekan;                     // permukaan turun saat ditekan
    const skala = 1 + 0.04 * a.sorot - 0.02 * a.tekan + DENYUT_UKURAN * (a.denyut || 0); // membesar saat disorot / berdenyut
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(skala, skala);
    ctx.translate(-cx, -cy);
    ctx.lineWidth = 2;
    ctx.strokeStyle = WARNA_TOMBOL_COKELAT.garis;

    // sisi bawah
    ctx.fillStyle = WARNA_TOMBOL_COKELAT.sisi;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y + tebal, b.w, b.h, 10);
    ctx.fill();
    ctx.stroke();

    // permukaan
    ctx.beginPath();
    ctx.roundRect(b.x, b.y + turun, b.w, b.h, 10);
    ctx.fillStyle = WARNA_TOMBOL_COKELAT.muka;
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.18 * a.sorot})`;  // lebih terang saat disorot
    ctx.fill();
    ctx.fillStyle = `rgba(0,0,0,${0.12 * a.tekan})`;        // lebih gelap saat ditekan
    ctx.fill();
    ctx.stroke();

    // kilap di atas tombol
    ctx.fillStyle = WARNA_TOMBOL_COKELAT.kilap;
    ctx.beginPath();
    ctx.roundRect(b.x + 8, b.y + turun + 5, b.w - 16, 4, 2);
    ctx.fill();

    drawText(b.label, W / 2, b.y + 29 + turun, b.ukuran || 20, C.teks, "center", null, { bayangan: "#0006" });
    ctx.restore();
  }

  // tombol mulai / main lagi (dipakai di layar menu dan game over), gayanya sama dengan tombol pause
  // denyut = true: tombol berdenyut membesar-mengecil terus (dipakai tombol Play di menu)
  const DENYUT_KECEPATAN = 4;          // makin besar makin cepat berdenyut
  const DENYUT_UKURAN = 0.07;          // seberapa besar tombol membesar saat berdenyut (0.07 = 7%)
  function drawTombolMulai(b, denyut = false) {
    const a = tombolAnim.ulang || (tombolAnim.ulang = { sorot: 0, tekan: 0 });
    a.sorot += ((tombolHover === "ulang" ? 1 : 0) - a.sorot) * 0.25;
    a.tekan += ((tombolTekan === "ulang" ? 1 : 0) - a.tekan) * 0.45;
    const t = performance.now() / 1000;
    const bump = 0.5 + 0.5 * Math.sin(t * DENYUT_KECEPATAN);                   // naik-turun halus tanpa jeda
    a.denyut = denyut ? bump * (1 - a.tekan) : 0;      // berhenti berdenyut saat ditekan
    drawTombol(b, a);
  }

  // Saklar 8-bit (gaya piksel): kotak-kotak 4 x 4, tanpa tulisan. Hidup = berwarna dan kenop di kanan,
  // mati = gelap dan kenop di kiri. Kenopnya bergeser halus.
  const PX_SAKLAR = 4, WARNA_SAKLAR_HIDUP = "#3db4ff", WARNA_SAKLAR_HIDUP_GELAP = "#1f7fc4";
  function drawSaklar(x, y, geser, hidup) {                    // x, y = pojok kiri atas; lebar 16 x tinggi 8 kotak
    const P = PX_SAKLAR;
    const kotak = (cx, cy, cw, ch, warna) => { ctx.fillStyle = warna; ctx.fillRect(x + cx * P, y + cy * P, cw * P, ch * P); };
    const bentuk = (ox, oy, w, h, warna) => {                  // persegi panjang dengan sudut terpotong 1 kotak
      kotak(ox + 1, oy, w - 2, 1, warna); kotak(ox, oy + 1, w, h - 2, warna); kotak(ox + 1, oy + h - 1, w - 2, 1, warna);
    };
    bentuk(0, 0, 16, 8, "#0b0b10");                            // garis pinggir
    bentuk(1, 1, 14, 6, hidup ? WARNA_SAKLAR_HIDUP : "#3a3a46");
    kotak(2, 1, 12, 1, hidup ? "#8fd6ff" : "#4a4a58");         // kilap di bagian atas jalur
    kotak(2, 6, 12, 1, hidup ? WARNA_SAKLAR_HIDUP_GELAP : "#2a2a34");   // bayangan di bagian bawah jalur
    const kx = 1 + Math.round(geser * 9);                      // posisi kenop (kotak): 1 (mati) .. 10 (hidup)
    bentuk(kx, 1, 5, 6, "#0b0b10");                            // garis kenop
    kotak(kx + 1, 2, 3, 4, hidup ? "#ffffff" : "#c9c9d3");     // badan kenop
    kotak(kx + 1, 5, 3, 1, hidup ? "#b9c8dd" : "#8d8d99");     // sisi bawah kenop
    kotak(kx + 1, 2, 1, 1, "#ffffff");                         // kilap kecil
  }

  // layar Option: kotak gelap berisi baris Night Mode dan Music (masing-masing satu saklar) dan tombol Back
  function drawOpsi() {
    ctx.fillStyle = C.redup;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(OPSI.x, OPSI.y, OPSI.w, OPSI.h, 14);
    ctx.fillStyle = "rgba(58,38,22,0.96)"; ctx.fill();        // cokelat tua, lebih gelap dari tombol supaya tombol Back tetap menonjol
    ctx.lineWidth = 3; ctx.strokeStyle = WARNA_TOMBOL_COKELAT.garis; ctx.stroke();
    ctx.beginPath(); ctx.roundRect(OPSI.x + 4, OPSI.y + 4, OPSI.w - 8, OPSI.h - 8, 11);
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(204,144,40,0.35)"; ctx.stroke();   // garis dalam keemasan tipis
    ctx.restore();
    drawText("Option", W / 2, OPSI.y + 44, 26, C.teks, "center", C.garisTeks, { bayangan: "#0008" });
    OPSI_BARIS.forEach((r, i) => {
      const b = barisOpsi(i), a = tombolAnim[r.nama] || (tombolAnim[r.nama] = { sorot: 0, tekan: 0, geser: r.nilai() ? 1 : 0 });
      a.sorot += ((tombolHover === r.nama ? 1 : 0) - a.sorot) * 0.25;
      a.tekan += ((tombolTekan === r.nama ? 1 : 0) - a.tekan) * 0.45;
      const hidup = r.nilai();
      const geserSaatIni = a.geser != null ? a.geser : 0;
      const geserAwal = a.geser != null ? a.geser : (hidup ? 1 : 0);
      a.geser = geserAwal + ((hidup ? 1 : 0) - geserSaatIni) * 0.35;
      ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 10);
      ctx.fillStyle = `rgba(255,200,120,${0.10 + 0.10 * a.sorot})`; ctx.fill();   // baris: cokelat muda transparan
      drawText(r.label, b.x + 16, b.y + b.h / 2 + 6, 16, C.teks, "left", null, { bayangan: "#0006" });
      drawSaklar(b.x + b.w - 16 - 16 * PX_SAKLAR, b.y + (b.h - 8 * PX_SAKLAR) / 2, a.geser, hidup);
    });
    const tb = tombolTutup(), at = tombolAnim.tutup || (tombolAnim.tutup = { sorot: 0, tekan: 0 });
    at.sorot += ((tombolHover === "tutup" ? 1 : 0) - at.sorot) * 0.25;
    at.tekan += ((tombolTekan === "tutup" ? 1 : 0) - at.tekan) * 0.45;
    drawTombol(tb, at);
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const shake = S.shakeAmount;
    if (shake > 0 && state !== "paused") { ctx.save(); ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); }
    if (gelap) drawLangitMalam(); else drawMatahari();      // malam: langit, bintang, bulan; siang: matahari
    drawAwan();                                             // awan bergerak ke kiri di atas latar
    if (gelap) drawBintangJatuh();
    drawLaut();                                             // gelombang laut bergerak
    drawRumput();                                           // pita rumput bergoyang
    drawTanaman();                                          // bunga, rumput, semak di daratan
    if (gelap && musimDingin) drawSaljuRumput();             // salju di rumput digambar lebih dulu (paling bawah)
    if (gelap) drawGelapDarat();                            // malam: laut dan daratan diberi lapisan biru gelap
    drawPohonNatal();                                       // pohon + hadiah menimpa salju di rumput (siang & malam)
    drawBurung();                                           // burung melintas di langit
    if (gelap) drawEfekMusimDingin();                       // kembang api musim dingin
    if (gelap && musimDingin) drawSaljuJatuh();              // serpihan salju tetap melintas di depan
    if (score !== skorLama) { skorLama = score; pop = 1; }  // skor berubah -> membesar sebentar
    pop *= 0.88;

    items.forEach((it) => {
      if (it.type === "star") drawFood(it.x, it.y, it.fruit);
      else if (it.type === "blindbox") drawHadiah(it.x, it.y, it.r);
      else drawBomb(it.x, it.y, it.r);
    });
    if (state === "exploding") drawExplosion();
    else if (state !== "gameover" && state !== "menu") drawPlayer();

    // Kilatan merah saat kucing terkena bom; HUD hati digambar setelahnya tetap jelas.
    if (S.shakeAmount > 0 && (state === "playing" || state === "exploding" ||
        (state === "gacha" && S.gachaRevealed && S.gachaType === "bomb"))) {
      const merah = Math.min(0.16, S.shakeAmount * 0.018);
      ctx.fillStyle = "rgba(245, 45, 58, " + merah + ")";
      ctx.fillRect(0, 0, W, H);
    }

    // HUD (skor dan nyawa): disembunyikan di menu, muncul setelah pemain menekan Start
    if (state !== "menu") {
      drawText(`Score: ${score}`, 16, 32, 22, C.teks, "left", C.garisTeks,
        { skala: 1 + pop * 0.35, bayangan: "#0006" });
      drawText(`Highest Score: ${highScore}`, 16, 58, 16, C.hijau, "left", C.garisTeks,
        { bayangan: "#0006" });
      drawLives();
    }
    if (state === "gacha") drawGacha();
    drawHadiahKembangApi();

    if (state !== "menu") opsiBuka = false;                   // keluar dari menu -> layar Option tertutup
    if (state === "menu" && opsiBuka) {
      drawOpsi();
    } else if (state === "menu") {
      const km = Math.floor(performance.now() / MENU_KUCING_KECEPATAN) % 2 ? imgKunyah : imgMangap;   // mulut buka-tutup
      if (km.complete && km.naturalWidth > 0) {
        ctx.font = `${32 * U.teks}px ${FONT}`;                   // ukuran kucing tetap (tidak ikut membesar bersama tulisan)
        const w = ctx.measureText(MENU_KUCING_ACUAN).width;       // lebar kucing = lebar kata "Meong"
        const h = w * (km.naturalHeight / km.naturalWidth);
        ctx.imageSmoothingEnabled = false;              // biar pixel art tetap tajam
        ctx.drawImage(km, W / 2 - w / 2, MENU_JUDUL_Y + MENU_KUCING_GESER - h, w, h);
      }
      drawJudul(MENU_JUDUL_TEKS, W / 2, MENU_JUDUL_Y + MENU_JUDUL_TURUN, MENU_JUDUL_UKURAN);   // diam, tanpa gerak
      drawTombolMulai(tombolMenu(), true);   // tombol Play berdenyut
      const ao = tombolAnim.opsi || (tombolAnim.opsi = { sorot: 0, tekan: 0 });
      ao.sorot += ((tombolHover === "opsi" ? 1 : 0) - ao.sorot) * 0.25;
      ao.tekan += ((tombolTekan === "opsi" ? 1 : 0) - ao.tekan) * 0.45;
      drawTombol(tombolOpsi(), ao);
      const ae = tombolAnim.exit || (tombolAnim.exit = { sorot: 0, tekan: 0 });
      ae.sorot += ((tombolHover === "exit" ? 1 : 0) - ae.sorot) * 0.25;
      ae.tekan += ((tombolTekan === "exit" ? 1 : 0) - ae.tekan) * 0.45;
      drawTombol(tombolExitMenu(), ae);
    }

    if (state === "gameover") {
      ctx.fillStyle = C.redup;
      ctx.fillRect(0, 0, W, H);
      if (imgKetawa.complete && imgKetawa.naturalWidth > 0) {
        const w = U.ketawa; // lebar gambar (diatur di CSS)
        const h = w * (imgKetawa.naturalHeight / imgKetawa.naturalWidth);
        ctx.imageSmoothingEnabled = false; // biar pixel art tetap tajam
        ctx.drawImage(imgKetawa, W / 2 - w / 2, H / 2 - 70 - h, w, h);
      }
      drawText("GAME OVER", W / 2, H / 2 - 30, 40, C.merah, "center", C.garisTeks,
        { bayangan: "#000a" });                       // diam, tanpa gerak
      drawText(`Your Score: ${score}`, W / 2, H / 2 + 10, 24, C.teks, "center", C.garisTeks);

      drawTombolMulai(tombolGameOver());
      const ak = tombolAnim.keluar || (tombolAnim.keluar = { sorot: 0, tekan: 0 });
      ak.sorot += ((tombolHover === "keluar" ? 1 : 0) - ak.sorot) * 0.25;
      ak.tekan += ((tombolTekan === "keluar" ? 1 : 0) - ak.tekan) * 0.45;
      drawTombol(tombolKeluar(), ak);
    }

    if (state === "paused") {
      ctx.fillStyle = C.redup;
      ctx.fillRect(0, 0, W, H);
      drawText("PAUSE", W / 2, H / 2 - 50, 40, C.kuning, "center", C.garisTeks,
        { bayangan: "#000a" });                       // diam, tanpa gerak

      for (const [nama, b] of Object.entries(pauseButtons)) {
        const a = tombolAnim[nama] || (tombolAnim[nama] = { sorot: 0, tekan: 0 });
        a.sorot += ((tombolHover === nama ? 1 : 0) - a.sorot) * 0.25;  // dihaluskan tiap frame
        a.tekan += ((tombolTekan === nama ? 1 : 0) - a.tekan) * 0.45;
        drawTombol(b, a);
      }
    } else if (state !== "gameover" && state !== "menu") {
      tombolHover = tombolTekan = null;               // keluar dari pause / game over -> reset
      for (const a of Object.values(tombolAnim)) { a.sorot = 0; a.tekan = 0; }
    }

    const kursor = state === "playing" ? "none" : (tombolHover ? "pointer" : "default");
    canvas.style.cursor = kursor;
    document.documentElement.style.cursor = kursor; // ikut hilang di luar kotak game
    if (shake > 0 && state !== "paused") ctx.restore();
  }

  return {
    draw() { sync(); draw(); },
    aturResolusi,
    tombolDi,                          // apakah posisi pointer / sentuhan ada di atas tombol (dipakai meong.js)
    get opsiBuka() { return opsiBuka; },   // layar Option sedang dibuka? (meong.js: Space / Enter tidak memulai game saat terbuka)
    bukaOpsi() { opsiBuka = true; },
    tutupOpsi() { opsiBuka = false; },
    ubahMode() {                       // ganti mode terang <-> gelap (dipanggil meong.js saat tombol Mode ditekan)
      gelap = !gelap;
      try { localStorage.setItem("meongMode", gelap ? "gelap" : "terang"); } catch (e) { /* abaikan */ }
      susunAwan();
      bintangJatuh.length = 0;
    },
    jumlahMakanan: FOOD_FILES.length,
  };
};