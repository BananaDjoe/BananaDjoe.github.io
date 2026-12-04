// ===== Meong - bagian LOGIKA (aturan main, input, suara) =====
// Gambar/tampilan ada di meong-gambar.js, warna dan ukuran di meong.css.
// Kontrol: panah kiri/kanan atau A/D. Di HP: sentuh & geser.
// Spasi / Enter / klik untuk mulai & main lagi. Esc untuk pause.
//
// Game dibungkus dalam fungsi supaya variabelnya tidak bentrok dengan game lain.
// Menu memakai Meong.open() dan Meong.close().

(function () {
  function perangkatSentuh() {
    return (navigator.maxTouchPoints || 0) > 0 || "ontouchstart" in window;
  }
  function perbaruiKelasPerangkat() {
    const akar = document.documentElement;
    akar.classList.toggle("perangkat-sentuh", perangkatSentuh());
    akar.classList.toggle("landscape", window.innerWidth > window.innerHeight);
  }
  perbaruiKelasPerangkat();
  window.addEventListener("resize", perbaruiKelasPerangkat);
  window.addEventListener("orientationchange", perbaruiKelasPerangkat);

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const pauseButton = document.getElementById("tombol-pause");

  const W = 480;   // ukuran "dunia" game (koordinat), bukan jumlah piksel di layar
  const H = 640;

  // Perbesaran kucing saat bermain. Makanan, bom, ledakan, dan area tabrakan ikut dibesarkan sama persis
  // (1 = ukuran asli, 1.25 = 25% lebih besar). Cukup ubah angka ini kalau mau lebih besar / kecil.
  const SKALA_KUCING = 1.25;

  // ---------- State ----------
  let player, items, score, lives, spawnTimer, speedBonus, state, highScore;
  function jarakBlindBoxBerikutnya() { return 50 + Math.floor(Math.random() * 51); }
  let nextBlindBoxScore = jarakBlindBoxBerikutnya(), shakeFrames = 0;
  let lifeHitFrames = 0, lostLifeIndex = 0, lifeGainFrames = 0, gainedLifeIndex = -1;
  let gacha = null, rewardFireworkFrames = 0;
  const keys = {};
  function clearMovementInput() {
    keys.arrowleft = keys.arrowright = keys.a = keys.d = false;
  }

  let active = false;   // true kalau game ini sedang ditampilkan
  let looping = false;  // true kalau loop animasi sedang jalan

  // ---------- Suara ----------
  const SFX_DIR = "../../../public/game-assets/audio/";
  const sfx = {
    makan:    new Audio(SFX_DIR + "makan.wav"),
    ledakan:  new Audio(SFX_DIR + "ledakan.ogg"),
    ledakanCadangan: new Audio(SFX_DIR + "ledakan.wav"),
    gameover: new Audio(SFX_DIR + "gameover.wav"),
  };
  sfx.makan.volume = 1;
  sfx.ledakan.volume = 1;
  sfx.gameover.volume = 1;
  const sfxMediaNodes = new WeakMap();
  const sfxDurasi = { makan: 0.4 }; // detik: suara "makan" hanya diputar sepanjang ini

  // tampilkan pesan di Console kalau suara gagal dimuat atau diputar
  for (const [nama, a] of Object.entries(sfx)) {
    a.addEventListener("error", () =>
      console.error(`Suara "${nama}" gagal dimuat:`, a.src));
  }

  // Suara game over 8-bit, dibuat dengan kode (tanpa file): tiga nada turun lalu meluncur ke nada rendah.
  // Kalau audio browser tidak tersedia, dipakai file gameover.wav seperti sebelumnya.
  const GAMEOVER_VOLUME = 0.48;        // volume bunyi game over buatan Web Audio
  function suaraGameOver() {
    if (typeof siapkanMusik === "function") siapkanMusik();     // pastikan audio sudah dibuat dan tidak tertidur
    if (!audioCtx) return false;
    try {
      const t0 = audioCtx.currentTime + 0.02;
      const bunyi = (tipe, f1, f2, mulai, dur, vol) => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = tipe;
        o.frequency.setValueAtTime(f1, t0 + mulai);
        if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, t0 + mulai + dur);
        g.gain.setValueAtTime(0.0001, t0 + mulai);
        g.gain.exponentialRampToValueAtTime(vol, t0 + mulai + 0.01);
        g.gain.setValueAtTime(vol, t0 + mulai + dur * 0.7);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + mulai + dur);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t0 + mulai); o.stop(t0 + mulai + dur + 0.02);
      };
      [[523.25, 0], [392.0, 0.17], [329.63, 0.34]].forEach(([f, m]) => {   // C5, G4, E4
        bunyi("square", f, f, m, 0.16, GAMEOVER_VOLUME);
        bunyi("triangle", f / 2, f / 2, m, 0.16, GAMEOVER_VOLUME * 0.8);
      });
      bunyi("square", 261.63, 98, 0.52, 0.75, GAMEOVER_VOLUME);               // meluncur turun dari C4
      bunyi("triangle", 130.81, 49, 0.52, 0.75, GAMEOVER_VOLUME * 0.8);
      bunyi("square", 196, 196, 1.3, 0.02, 0.0001);                           // penutup senyap
      return true;
    } catch (e) { return false; }
  }

  function playSfx(name) {
    if (name === "gameover" && suaraGameOver()) return;
    const a = sfx[name];
    if (!a) return;
    if (name === "ledakan") {
      // Ledakan WAV diputar lewat Web Audio seperti game over agar levelnya konsisten
      // di Chrome dan browser dalam aplikasi seperti Instagram.
      siapkanMusik();
      siapkanLedakanBuffer().then((buffer) => {
        if (buffer && audioCtx && audioCtx.state !== "closed") {
          try {
            const sumber = audioCtx.createBufferSource();
            const gain = audioCtx.createGain();
            sumber.buffer = buffer;
            gain.gain.value = 1.2; // WAV sudah dinormalkan sebelumnya
            sumber.connect(gain);
            gain.connect(audioCtx.destination);
            sumber.start(audioCtx.currentTime + 0.01);
          } catch (err) {
            console.warn('Ledakan Web Audio gagal, memakai pemutar cadangan:', err);
            playLedakanCadangan();
          }
        } else {
          playLedakanCadangan();
        }
      });
      return;
    }
    kuatkanAudioSfx(a, name === "makan" ? 1.3 : 1.35);
    a.currentTime = 0;
    const pemutaran = a.play();
    if (pemutaran && typeof pemutaran.catch === "function") {
      pemutaran.catch((err) => console.error(`Suara "${name}" gagal diputar:`, err));
    }
    if (sfxDurasi[name]) {
      clearTimeout(a._stop);
      a._stop = setTimeout(() => a.pause(), sfxDurasi[name] * 1000);
    }
  }

  function playLedakanCadangan() {
    const audio = sfx.ledakanCadangan;
    audio.currentTime = 0;
    kuatkanAudioSfx(audio, 1.2); // WAV dinormalkan; pengali ini menyamai gain OGG 2.2x
    try {
      const pemutaran = audio.play();
      if (pemutaran && typeof pemutaran.catch === "function") {
        pemutaran.catch(() => suaraLedakan());
      }
    } catch (e) { suaraLedakan(); }
  }
  // Buka kunci Web Audio dan muat suara ledakan dari gestur pemain.
  // Ini juga memberi waktu buffer siap sebelum ledakan pertama terjadi.
  function bukaKunciAudioDariGestur() {
    if (!active) return;
    siapkanMusik();
    siapkanLedakanBuffer();
    if (audioCtx && audioCtx.state !== "running" && audioCtx.state !== "closed") {
      const lanjut = audioCtx.resume();
      if (lanjut && typeof lanjut.then === "function") {
        lanjut.then(() => { if (active && state === "playing") perbaruiMusik(); }).catch(() => {});
      } else if (active && state === "playing") {
        perbaruiMusik();
      }
    }
  }

  function suaraLedakan() {
    if (typeof siapkanMusik === "function") siapkanMusik();
    if (!audioCtx || !ruisBuf) return false;
    try {
      const t = audioCtx.currentTime + 0.01;
      const sumber = audioCtx.createBufferSource();
      const saring = audioCtx.createBiquadFilter();
      const derau = audioCtx.createGain();
      sumber.buffer = ruisBuf;
      saring.type = "lowpass";
      saring.frequency.setValueAtTime(1800, t);
      saring.frequency.exponentialRampToValueAtTime(150, t + 0.24);
      derau.gain.setValueAtTime(0.58, t);
      derau.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      sumber.connect(saring);
      saring.connect(derau);
      derau.connect(audioCtx.destination);
      sumber.start(t, Math.random() * 0.4);
      sumber.stop(t + 0.3);

      const bass = audioCtx.createOscillator();
      const volumeBass = audioCtx.createGain();
      bass.type = "sine";
      bass.frequency.setValueAtTime(110, t);
      bass.frequency.exponentialRampToValueAtTime(38, t + 0.22);
      volumeBass.gain.setValueAtTime(0.5, t);
      volumeBass.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      bass.connect(volumeBass);
      volumeBass.connect(audioCtx.destination);
      bass.start(t);
      bass.stop(t + 0.28);
      return true;
    } catch (e) { return false; }
  }

  // ---------- Musik latar (chiptune 8-bit, dibuat dengan kode, tanpa file) ----------
  // - mulai setelah pemain pertama kali klik / menekan tombol (aturan browser)
  // - saat pause musik meredam, saat ledakan musik dikecilkan, saat game over musik berhenti
  // - tekan M untuk mematikan / menghidupkan musik (pilihan diingat di browser)
  const MUSIK_VOLUME = 0.7;            // volume musik 0..1 (kecilkan kalau menutupi efek bunyi)
  const MUSIK_BPM = 128;               // tempo (naikkan = makin ngebut)
  const LANGKAH = 60 / MUSIK_BPM / 4;  // lama satu langkah (nada 1/16), dalam detik

  const NAMA_NADA = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const midi = (n) => (parseInt(n[1], 10) + 1) * 12 + NAMA_NADA[n[0]];   // "C5" -> 72
  const nadaKeFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // melodi: tiap tanda = 1/8 nada, "-" = tahan nada sebelumnya. Satu baris = satu birama (8 tanda)
  const MELODI = [
    "E5 G5 C6 - G5 E5 G5 -",   // C
    "A5 - E5 A5 C6 - A5 E5",   // Am
    "F5 A5 C6 - A5 F5 A5 -",   // F
    "D5 G5 B5 - G5 B5 D6 -",   // G
    "C6 - G5 E5 G5 - C6 -",    // C
    "A5 - C6 A5 E5 - A5 C6",   // Am
    "F5 - A5 C6 A5 - F5 A5",   // F
    "G5 - B5 D6 - B5 G5 D5",   // G
  ];
  // akor tiap birama: nada bass dan nada untuk arpeggio
  const AKOR_C = { bas: 48, nada: [60, 64, 67] }, AKOR_AM = { bas: 45, nada: [57, 60, 64] };
  const AKOR_F = { bas: 41, nada: [53, 57, 60] }, AKOR_G = { bas: 43, nada: [55, 59, 62] };
  const PROGRESI = [AKOR_C, AKOR_AM, AKOR_F, AKOR_G, AKOR_C, AKOR_AM, AKOR_F, AKOR_G];
  const JUMLAH_LANGKAH = 16 * MELODI.length;

  // ubah tulisan melodi jadi daftar nada per langkah (sekali saja)
  const lagu = { lead: new Array(JUMLAH_LANGKAH).fill(null), bas: new Array(JUMLAH_LANGKAH).fill(null) };
  MELODI.forEach((bar, b) => {
    let terakhir = null;
    bar.split(" ").forEach((tanda, i) => {
      if (tanda === "-") { if (terakhir) terakhir.panjang += 2; return; }
      terakhir = { nada: midi(tanda), panjang: 2 };
      lagu.lead[b * 16 + i * 2] = terakhir;
    });
    // pola bass: akar, akar, oktaf, akar, akar, oktaf, kelima, akar
    [0, 0, 12, 0, 0, 12, 7, 0].forEach((geser, i) => { lagu.bas[b * 16 + i * 2] = PROGRESI[b].bas + geser; });
  });

  let audioCtx = null, musikGain = null, musikFilter = null, ruisBuf = null;
  let ledakanBufferPromise = null;

  function siapkanLedakanBuffer() {
    if (ledakanBufferPromise) return ledakanBufferPromise;
    if (!audioCtx || typeof fetch !== "function") return Promise.resolve(null);
    const url = new URL(SFX_DIR + "ledakan.wav", document.baseURI);
    ledakanBufferPromise = fetch(url)
      .then((respons) => {
        if (!respons.ok) throw new Error(`HTTP ${respons.status}`);
        return respons.arrayBuffer();
      })
      .then((data) => new Promise((resolve, reject) => {
        let selesai = false;
        const berhasil = (buffer) => { if (!selesai) { selesai = true; resolve(buffer); } };
        const gagal = (err) => { if (!selesai) { selesai = true; reject(err); } };
        try {
          const hasil = audioCtx.decodeAudioData(data, berhasil, gagal);
          if (hasil && typeof hasil.then === "function") hasil.then(berhasil, gagal);
        } catch (err) { gagal(err); }
      }))
      .catch((err) => {
        console.warn("WAV ledakan tidak bisa dimuat untuk Web Audio:", err);
        ledakanBufferPromise = null;
        return null;
      });
    return ledakanBufferPromise;
  }
  let musikMati = false;
  try { musikMati = localStorage.getItem("meongMusikMati") === "1"; } catch (e) { /* abaikan */ }

  // dibuat saat pertama dibutuhkan (setelah pemain klik / menekan tombol)
  function siapkanMusik() {
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        musikFilter = audioCtx.createBiquadFilter();
        musikFilter.type = "lowpass";
        musikFilter.frequency.value = 20000;
        musikGain = audioCtx.createGain();
        musikGain.gain.value = 0;
        musikGain.connect(musikFilter);
        musikFilter.connect(audioCtx.destination);
        const len = audioCtx.sampleRate;               // 1 detik derau untuk drum
        ruisBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
        const d = ruisBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (audioCtx.state !== "running" && audioCtx.state !== "closed") {
        const lanjut = audioCtx.resume();
        if (lanjut && typeof lanjut.catch === "function") lanjut.catch(() => {});
      }
    } catch (e) { audioCtx = null; /* tidak ada dukungan audio */ }
  }

  // Gain Web Audio dapat menguatkan efek yang file audionya sudah bervolume 1.
  // Jika browser tidak mendukung rute ini, audio tetap diputar langsung seperti biasa.
  function kuatkanAudioSfx(audio, pengali) {
    try {
      siapkanMusik();
      if (!audioCtx) return false;
      let rute = sfxMediaNodes.get(audio);
      if (!rute) {
        const sumber = audioCtx.createMediaElementSource(audio);
        const gain = audioCtx.createGain();
        sumber.connect(gain);
        gain.connect(audioCtx.destination);
        rute = { gain: gain };
        sfxMediaNodes.set(audio, rute);
      }
      audio.volume = 1;
      rute.gain.gain.setTargetAtTime(pengali, audioCtx.currentTime, 0.01);
      return true;
    } catch (e) { return false; }
  }

  function nadaGacha(freq, jeda, durasi, volume, bentuk, akhir) {
    try {
      siapkanMusik();
      if (!audioCtx || audioCtx.state === "closed") return;
      const mulai = audioCtx.currentTime + jeda;
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = bentuk;
      o.frequency.setValueAtTime(freq, mulai);
      if (akhir) o.frequency.exponentialRampToValueAtTime(akhir, mulai + durasi);
      g.gain.setValueAtTime(0.0001, mulai);
      g.gain.exponentialRampToValueAtTime(volume, mulai + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, mulai + durasi);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(mulai);
      o.stop(mulai + durasi + 0.02);
    } catch (e) { /* jika Web Audio tidak didukung, game tetap berjalan */ }
  }

  function suaraGachaMulai() {
    nadaGacha(440, 0, 0.12, 0.12, "triangle", 660);
    nadaGacha(660, 0.1, 0.16, 0.10, "triangle", 880);
  }

  function suaraGachaGulung(frame) {
    const nada = [330, 392, 494, 587, 494, 659][Math.floor(frame / 12) % 6];
    nadaGacha(nada, 0, 0.13, 0.10, "triangle", nada * 1.04);
    nadaGacha(nada * 2, 0, 0.055, 0.04, "square");
  }

  function suaraBom8Bit() {
    nadaGacha(520, 0, 0.085, 0.15, "square", 245);
    nadaGacha(185, 0.015, 0.12, 0.11, "triangle", 82);
  }

  function suaraHadiahGacha(type) {
    if (type === "bomb") {
      suaraBom8Bit();
    } else {
      [784, 988, 1175].forEach((f, i) => nadaGacha(f, i * 0.09, 0.18, 0.14, "triangle", f * 1.02));
      nadaGacha(1568, 0.2, 0.22, 0.07, "sine");
    }
  }

  // satu nada: muncul cepat lalu meluruh, bunyinya khas chiptune
  function nada(freq, t, dur, tipe, vol) {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = tipe;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(vol * 0.6, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(musikGain);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  function tendang(t) {                                // drum bass
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g);
    g.connect(musikGain);
    o.start(t);
    o.stop(t + 0.18);
  }
  function ruis(t, dur, vol, hp) {                     // snare dan hi-hat
    const s = audioCtx.createBufferSource(), f = audioCtx.createBiquadFilter(), g = audioCtx.createGain();
    s.buffer = ruisBuf;
    f.type = "highpass";
    f.frequency.value = hp;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(musikGain);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  function mainkanLangkah(i, t) {
    const s = i % 16, bar = Math.floor(i / 16);
    const lead = lagu.lead[i];
    if (lead) nada(nadaKeFreq(lead.nada), t, lead.panjang * LANGKAH * 0.95, "square", 0.085);
    const bas = lagu.bas[i];
    if (bas != null) nada(nadaKeFreq(bas), t, LANGKAH * 1.9, "triangle", 0.34);
    const akor = PROGRESI[bar].nada;                   // arpeggio halus di belakang melodi
    nada(nadaKeFreq(akor[[0, 1, 2, 1][s % 4]]), t, LANGKAH * 0.85, "square", 0.028);
    if (s === 0 || s === 8) tendang(t);
    if (s === 4 || s === 12) ruis(t, 0.13, 0.2, 1500);
    if (s % 2 === 0) ruis(t, 0.035, s % 4 === 0 ? 0.07 : 0.045, 7000);
  }

  // penjadwal: menyiapkan nada sedikit di depan supaya ritmenya rapi
  let langkahMusik = 0, waktuMusik = 0, pewaktuMusik = null;
  function jadwalkanMusik() {
    while (waktuMusik < audioCtx.currentTime + 0.25) {
      mainkanLangkah(langkahMusik, waktuMusik);
      waktuMusik += LANGKAH;
      langkahMusik = (langkahMusik + 1) % JUMLAH_LANGKAH;
    }
  }
  function mulaiMusik() {
    if (pewaktuMusik) return;
    langkahMusik = 0;
    waktuMusik = audioCtx.currentTime + 0.05;
    pewaktuMusik = setInterval(jadwalkanMusik, 50);
  }
  function hentikanMusik() {
    clearInterval(pewaktuMusik);
    pewaktuMusik = null;
    if (musikGain) musikGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05);
  }

  // dipanggil tiap frame dari loop(): musik mengikuti state game
  function perbaruiMusik() {
    if (!audioCtx || audioCtx.state !== "running") return;
    if (state === "gameover") { hentikanMusik(); return; }     // suara game over diputar oleh playSfx
    mulaiMusik();
    const now = audioCtx.currentTime;
    const jeda = state === "paused", meledak = state === "exploding";
    const vol = musikMati ? 0 : MUSIK_VOLUME * (jeda ? 0.45 : meledak ? 0.15 : 1);
    musikGain.gain.setTargetAtTime(vol, now, 0.1);
    musikFilter.frequency.setTargetAtTime(jeda ? 700 : 20000, now, 0.08);   // saat pause suaranya "teredam"
  }

  // nyalakan / matikan musik (dipakai ikon suara di menu dan tombol M); pilihan diingat di browser
  function toggleMusik() {
    musikMati = !musikMati;
    try { localStorage.setItem("meongMusikMati", musikMati ? "1" : "0"); } catch (err) { /* abaikan */ }
    siapkanMusik();
  }

  // Browser memblokir suara sampai pemain berinteraksi (klik, sentuh, atau tekan tombol).
  // Jadi musik dicoba dari awal, dan dicoba lagi di setiap interaksi sampai browser mengizinkan.
  // (mouse "pointerdown" belum dihitung sebagai interaksi oleh Chrome, makanya dicoba di beberapa event)
  for (const ev of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "touchend"]) {
    window.addEventListener(ev, bukaKunciAudioDariGestur, true);
  }
  window.addEventListener("keydown", (e) => {
    if (!active) return;
    siapkanMusik();
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "m" || e.key === "M") toggleMusik();
  }, true);
  document.addEventListener("visibilitychange", () => {   // tab disembunyikan -> musik ikut berhenti
    if (!audioCtx) return;
    const perubahan = document.hidden ? audioCtx.suspend() : audioCtx.resume();
    if (perubahan && typeof perubahan.catch === "function") perubahan.catch(() => {});
  });

  highScore = Number(localStorage.getItem("highScoreBintang")) || 0;

  let chewTimer = 0;

  let explosion = null; // data ledakan: { t, x, y }

  function resetGame() {
    const pw = 80 * SKALA_KUCING, ph = 35 * SKALA_KUCING;      // area tabrakan kucing; bagian bawahnya tetap di tempat semula
    player = { x: W / 2 - pw / 2, y: H - 60 - ph, w: pw, h: ph, speed: 6 };
    items = [];
    score = 0;
    lives = 5;
    spawnTimer = 0;
    speedBonus = 0;
    nextBlindBoxScore = jarakBlindBoxBerikutnya();
    shakeFrames = 0;
    lifeHitFrames = 0;
    lostLifeIndex = 0;
    lifeGainFrames = 0;
    gainedLifeIndex = -1;
    gacha = null;
    rewardFireworkFrames = 0;
    chewTimer = 0;
    explosion = null;
  }

  state = "menu"; // menu | playing | paused | exploding | gameover
  resetGame();

  // ---------- Input ----------
  window.addEventListener("keydown", (e) => {
    if (!active) return;
    if (state === "playing") keys[e.key.toLowerCase()] = true;
    if ((e.key === " " || e.key === "Enter") && !G.opsiBuka) startIfNeeded();
    if (e.key === "Escape") { if (G.opsiBuka) G.tutupOpsi(); else togglePause(); }
  });
  window.addEventListener("keyup", (e) => (keys[e.key.toLowerCase()] = false));

  // Tombol panah untuk ponsel dalam orientasi landscape.
  document.querySelectorAll(".tombol-arah").forEach((tombol) => {
    const arah = tombol.dataset.arah === "left" ? "arrowleft" : "arrowright";
    const lepas = (e) => {
      if (e) e.preventDefault();
      keys[arah] = false;
      if (e && typeof tombol.hasPointerCapture === "function" && tombol.hasPointerCapture(e.pointerId) &&
          typeof tombol.releasePointerCapture === "function") tombol.releasePointerCapture(e.pointerId);
    };
    const tekan = (e) => {
      e.preventDefault();
      siapkanMusik();
      keys[arah] = state === "playing";
      if (e.pointerId != null && typeof tombol.setPointerCapture === "function") {
        try { tombol.setPointerCapture(e.pointerId); } catch (err) { /* capture tidak didukung */ }
      }
    };
    if ("PointerEvent" in window) {
      tombol.addEventListener("pointerdown", tekan);
      tombol.addEventListener("pointerup", lepas);
      tombol.addEventListener("pointercancel", lepas);
      tombol.addEventListener("lostpointercapture", () => { keys[arah] = false; });
    } else {
      tombol.addEventListener("touchstart", tekan, { passive: false });
      tombol.addEventListener("touchend", lepas, { passive: false });
      tombol.addEventListener("touchcancel", lepas, { passive: false });
    }
    tombol.addEventListener("contextmenu", (e) => e.preventDefault());
  });
  window.addEventListener("blur", clearMovementInput);

  // Di menu dan game over, game hanya jalan kalau yang diklik / disentuh adalah tombolnya
  // (posisi tombol dihitung di meong-gambar.js). Spasi / Enter di keyboard tetap bisa dipakai.
  function keluarKeBeranda() {
    const beranda = new URL("../../web/pages/index.html", window.location.href).href;
    try { sessionStorage.setItem("meongExitBackSkip", `landing:${Date.now()}`); } catch (e) {}
    try {
      const halamanSebelumnya = document.referrer ? new URL(document.referrer) : null;
      if (halamanSebelumnya && halamanSebelumnya.origin === window.location.origin && history.length > 1) {
        window.history.back();
        return;
      }
    } catch (e) { /* jika referrer tidak bisa dibaca, buka beranda langsung */ }
    window.location.replace(beranda);
  }

  function klikDiTombol(pos) {
    const tombol = G.tombolDi(pos);                    // "ulang" (Start / Play Again), "keluar" (Exit), "suara" (ikon musik), atau null
    if (tombol === "suara") toggleMusik();
    else if (tombol === "opsi") G.bukaOpsi();         // tombol "Option" di menu
    else if (tombol === "tutup") G.tutupOpsi();       // tombol "Back" di layar Option
    else if (tombol === "musik") toggleMusik();       // saklar Music di layar Option (sama dengan ikon suara)
    else if (tombol === "mode") G.ubahMode();         // saklar Dark Mode di layar Option
    else if (tombol === "keluar") goToMenu();
    else if (tombol === "exit") keluarKeBeranda();
    else if (tombol) startIfNeeded();
  }

  canvas.addEventListener("click", (e) => {
    if (state === "paused") handlePauseClick(e.clientX, e.clientY);
    else if (state === "menu" || state === "gameover") klikDiTombol(e);
  });

  function movePlayerTo(clientX) {
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * W;
    player.x = x - player.w / 2;
  }
  const modePanahLandscape = () => perangkatSentuh() && window.innerWidth > window.innerHeight;
  let touchCanMovePlayer = false;
  canvas.addEventListener("touchstart", (e) => {
    const wasPlaying = state === "playing";
    touchCanMovePlayer = wasPlaying;
    if (state === "paused") handlePauseClick(e.touches[0].clientX, e.touches[0].clientY);
    else if (state === "menu" || state === "gameover") klikDiTombol(e.touches[0]);
    if (wasPlaying && !modePanahLandscape()) movePlayerTo(e.touches[0].clientX);
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener("touchmove", (e) => {
    if (touchCanMovePlayer && state === "playing" && !modePanahLandscape()) movePlayerTo(e.touches[0].clientX);
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener("touchend", () => { touchCanMovePlayer = false; });
  canvas.addEventListener("touchcancel", () => { touchCanMovePlayer = false; });
  // Gerak dengan kursor hanya untuk mouse sungguhan; sentuhan tidak boleh menjadi mousemove sintetis.
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse" && active && state === "playing" && !modePanahLandscape()) {
      movePlayerTo(e.clientX);
    }
  });

  function startIfNeeded() {
    if (state === "menu" || state === "gameover") {
      resetGame();
      state = "playing";
    } else if (state === "paused") {
      state = "playing";
    }
    bukaKunciAudioDariGestur();
    if (audioCtx && audioCtx.state === "running") perbaruiMusik();
  }

  function togglePause() {
    if (state === "playing") {
      clearMovementInput();
      state = "paused";
    } else if (state === "paused") {
      clearMovementInput();
      state = "playing";
    }
  }

  if (pauseButton) pauseButton.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    togglePause();
    if (audioCtx && audioCtx.state === "running") perbaruiMusik();
  });

  function perbaruiTombolPause() {
    if (!pauseButton) return;
    const tampil = active && perangkatSentuh() && state === "playing";
    pauseButton.hidden = !tampil;
    if (!tampil) return;
    const rect = canvas.getBoundingClientRect();
    pauseButton.style.left = `${Math.round(rect.right - 50)}px`;
    pauseButton.style.top = `${Math.round(rect.top + 54)}px`;
    pauseButton.innerHTML = state === "paused" ? "&#9654;" : "&#10074;&#10074;";
    pauseButton.setAttribute("aria-label", state === "paused" ? "Lanjutkan permainan" : "Jeda permainan");
  }

  function saveHighScore() {
    if (score > highScore) {
      highScore = score;
      localStorage.setItem("highScoreBintang", highScore);
    }
  }

  // Tombol "Exit" (di layar pause dan game over): kembali ke layar judul Meong
  function goToMenu() {
    saveHighScore();
    resetGame();
    state = "menu";
  }

  // tombol di layar pause
  const pauseButtons = {
    resume: { x: W / 2 - 110, y: H / 2 - 10, w: 220, h: 44, label: "Resume Game" },
    menu:   { x: W / 2 - 110, y: H / 2 + 50, w: 220, h: 44, label: "Quit" },
  };

  function handlePauseClick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * W;
    const y = ((clientY - rect.top) / rect.height) * H;
    const inside = (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

    if (inside(pauseButtons.resume)) state = "playing";
    else if (inside(pauseButtons.menu)) goToMenu();
  }

  // ---------- Logic ----------
  function spawnItem(type) {
    const isBomb = type === "bomb";
    const isBlindBox = type === "blindbox";
    items.push({
      x: 20 + Math.random() * (W - 40),
      y: -20,
      r: (isBomb ? 16 : isBlindBox ? 19 : 20) * SKALA_KUCING,
      vy: isBlindBox
        ? 2.0 + speedBonus * 0.35
        : isBomb
          ? 1.7 + Math.random() * 0.65 + speedBonus
          : 1.8 + Math.random() * 0.9 + speedBonus,
      type: isBomb ? "bomb" : isBlindBox ? "blindbox" : "star",
      fruit: type === "star" ? nextFood() : -1,
      angle: 0,
    });
  }

  function addScore(amount) {
    score += amount;
    while (score >= nextBlindBoxScore) {
      spawnItem("blindbox");
      nextBlindBoxScore += jarakBlindBoxBerikutnya();
    }
  }

  function triggerShake() {
    shakeFrames = 22;
    try {
      if (navigator.vibrate) navigator.vibrate([90, 45, 110]);
    } catch (e) { /* getaran tidak tersedia di semua browser */ }
  }

  function kenaBom() {
    triggerShake();
    lostLifeIndex = Math.max(0, lives - 1);
    lifeHitFrames = 26;
    if (lives <= 1) {
      lives = 0;
      startExplosion();
    } else {
      lives--;
      suaraBom8Bit();
    }
  }

  function mulaiGacha() {
    const undian = Math.floor(Math.random() * 3);
    let type = undian === 0 ? "bomb" : undian === 1 ? "heart" : "food";
    if (type === "heart" && lives >= 5) type = "food";
    const stopIndex = 42;
    const symbols = Array.from({ length: stopIndex + 1 }, () =>
      ["heart", "bomb", "food"][Math.floor(Math.random() * 3)]);
    symbols[stopIndex] = type;
    gacha = {
      frame: 0, position: 0, stopIndex, symbols, type,
      bonus: type === "food" ? [5, 10, 15, 20, 25, 30][Math.floor(Math.random() * 6)] : 0,
      fruit: nextFood(), applied: false, afterState: "playing",
    };
    clearMovementInput();
    siapkanMusik();
    suaraGachaMulai();
    state = "gacha";
  }

  function berikanHadiahGacha() {
    if (!gacha || gacha.applied) return;
    gacha.applied = true;
    if (gacha.type === "bomb") {
      kenaBom();
      gacha.afterState = state === "exploding" ? "exploding" : "playing";
      state = "gacha";
    } else if (gacha.type === "heart") {
      suaraHadiahGacha(gacha.type);
      if (lives >= 5) {
        gacha.bonus = 10;
        addScore(gacha.bonus);
      } else {
        gainedLifeIndex = lives;
        lives = Math.min(5, lives + 1);
        lifeGainFrames = 34;
      }
      rewardFireworkFrames = 105;
    } else {
      suaraHadiahGacha(gacha.type);
      addScore(gacha.bonus);
      rewardFireworkFrames = 105;
    }
  }

  function update() {
    if (shakeFrames > 0) shakeFrames--;
    if (lifeHitFrames > 0) lifeHitFrames--;
    if (lifeGainFrames > 0) lifeGainFrames--;
    if (rewardFireworkFrames > 0) rewardFireworkFrames--;
    if (state === "gacha") {
      gacha.frame++;
      if (gacha.frame < 105 && gacha.frame % 12 === 0) suaraGachaGulung(gacha.frame);
      const progress = Math.min(1, gacha.frame / 105);
      gacha.position = gacha.stopIndex * (1 - Math.pow(1 - progress, 3));
      if (gacha.frame >= 105 && !gacha.applied) berikanHadiahGacha();
      if (gacha.frame >= 225) {
        const nextState = gacha.afterState;
        gacha = null;
        state = nextState;
      }
      return;
    }
    if (state === "exploding") {
      explosion.t++;
      if (explosion.t > EXPLOSION_FRAMES) endGame();
      return;
    }
    if (state !== "playing") return;
    if (chewTimer > 0) chewTimer--;

    // gerak pemain
    if (keys["arrowleft"] || keys["a"]) player.x -= player.speed;
    if (keys["arrowright"] || keys["d"]) player.x += player.speed;
    player.x = Math.max(0, Math.min(W - player.w, player.x));

    // Kecepatan makanan dan bom naik sedikit setiap 100 skor.
    speedBonus = Math.min(3, Math.floor(score / 100) * 0.4);

    // Batasi makanan yang berbarengan di layar; batasnya naik seiring skor.
    spawnTimer--;
    if (spawnTimer <= 0) {
      const batasMakanan = 5;
      let makananJatuh = 0;
      for (const item of items) if (item.type === "star") makananJatuh++;
      const starChance = Math.min(0.95, 0.65 + score * 0.00075);
      const bombChance = Math.min(0.28, 0.12 + Math.floor(score / 25) * 0.016);
      if (makananJatuh < batasMakanan && Math.random() < starChance) spawnItem("star");
      if (Math.random() < bombChance) spawnItem("bomb");
      spawnTimer = Math.max(30, 50 - Math.floor(score / 50) * 4);
    }

    // update item
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.y += it.vy;
      it.angle += 0.08;

      // kena meong?
      const hit =
        it.y + it.r > player.y &&
        it.y - it.r < player.y + player.h &&
        it.x > player.x &&
        it.x < player.x + player.w;

      if (hit) {
        chewTimer = 12; // ~0,2 detik
        if (it.type === "star") {
          addScore(2);
          playSfx("makan");
        } else if (it.type === "bomb") {
          kenaBom();
        } else {
          items.splice(i, 1);
          mulaiGacha();
          break;
        }
        items.splice(i, 1);
        continue;
      }

      // item yang sudah lewat bawah layar dibuang (supaya daftar tidak menumpuk)
      if (it.y - it.r > H) items.splice(i, 1);
    }
  }

  function endGame() {
    state = "gameover";
    playSfx("gameover");
    saveHighScore();
  }

  // ---------- Makanan (urutan acak) ----------
  // Kocok 12 buah, keluarkan satu per satu; habis -> kocok lagi
  let foodBag = [];
  function nextFood() {
    if (foodBag.length === 0) {
      foodBag = Array.from({ length: G.jumlahMakanan }, (_, i) => i);
      for (let i = foodBag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [foodBag[i], foodBag[j]] = [foodBag[j], foodBag[i]];
      }
    }
    return foodBag.pop();
  }

  // ---------- Ledakan ----------
  const EXPLOSION_FRAMES = 50; // lama ledakan (~0,8 detik)

  function startExplosion() {
    if (state === "exploding") return;
    state = "exploding";
    playSfx("ledakan");
    explosion = { t: 0, x: player.x + player.w / 2, y: player.y + player.h / 2 };
  }

  // ---------- Jembatan ke bagian tampilan (meong-gambar.js) ----------
  const S = {
    canvas, ctx, W, H, pauseButtons, EXPLOSION_FRAMES,
    get state() { return state; },         get score() { return score; },
    get highScore() { return highScore; }, get lives() { return lives; },
    get items() { return items; },         get player() { return player; },
    get chewTimer() { return chewTimer; }, get explosion() { return explosion; },
    get shakeAmount() { return shakeFrames > 0 ? Math.min(9, shakeFrames * 0.55) : 0; },
    get lifeHitFrames() { return lifeHitFrames; }, get lostLifeIndex() { return lostLifeIndex; },
    get lifeGainFrames() { return lifeGainFrames; }, get gainedLifeIndex() { return gainedLifeIndex; },
    get gachaFrame() { return gacha ? gacha.frame : 0; },
    get gachaPosition() { return gacha ? gacha.position : 0; },
    get gachaSymbols() { return gacha ? gacha.symbols : []; },
    get gachaType() { return gacha ? gacha.type : ""; },
    get gachaBonus() { return gacha ? gacha.bonus : 0; },
    get gachaFruit() { return gacha ? gacha.fruit : -1; },
    get gachaRevealed() { return !!(gacha && gacha.applied); },
    get rewardFireworkFrames() { return rewardFireworkFrames; },
    get musikMati() { return musikMati; },
    skalaKucing: SKALA_KUCING,
  };
  const G = window.MeongGambar(S);   // G.draw() menggambar satu frame

  // ---------- Loop ----------
  function loop() {
    if (!active) { looping = false; return; } // berhenti kalau game tidak ditampilkan
    update();
    perbaruiMusik();
    perbaruiTombolPause();
    G.draw();
    requestAnimationFrame(loop);
  }

  // ---------- Dipanggil dari menu ----------
  function open() {
    G.aturResolusi();
    active = true;
    for (const k in keys) delete keys[k];
    highScore = Number(localStorage.getItem("highScoreBintang")) || 0;
    resetGame();
    state = "menu";
    siapkanMusik();                        // coba langsung; kalau diblokir browser, mulai di interaksi pertama
    if (!looping) {
      looping = true;
      loop();
    }
  }

  function close() {
    saveHighScore();
    active = false;
    hentikanMusik();                       // game ditutup -> musik berhenti
    canvas.style.cursor = "default";
  }

  open(); // langsung jalan begitu halaman dibuka
})();
