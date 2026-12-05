(() => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const greeting = document.querySelector(".welcome-greeting");
  const greetings = ["Welcome", "Selamat datang", "Sugeng rawuh", "Wilujeng sumping", "Bienvenue", "Bienvenidos", "Bem-vindos", "Benvenuti", "Willkommen", "Welkom", "Velkommen", "Välkommen", "Tervetuloa", "Tere tulemast", "Laipni lūdzam", "Sveiki atvykę", "Witamy", "Vítejte", "Üdvözlünk", "Bine ați venit", "Καλώς ήρθατε", "Hoş geldiniz", "أهلاً وسهلاً", "ברוכים הבאים", "Добро пожаловать", "Ласкаво просимо", "स्वागत है", "স্বাগতম", "خوش آمدید", "स्वागत छ", "ยินดีต้อนรับ", "Chào mừng", "Maligayang pagdating", "ようこそ", "欢迎", "환영합니다", "Karibu", "Siyakwamukela", "Ẹ káàbọ̀", "Barka da zuwa", "Nau mai", "Talofa", "Aloha"]
  if (greeting && !reducedMotion) {
    let index = 0;
    window.setInterval(() => {
      greeting.classList.add("is-changing");
      window.setTimeout(() => {
        index = (index + 1) % greetings.length;
        greeting.textContent = greetings[index];
        greeting.classList.remove("is-changing");
      }, 240);
    }, 2800);
  }
  if (reducedMotion || !("IntersectionObserver" in window)) return;

  const isTouchLayout = window.matchMedia("(any-pointer: coarse), (hover: none) and (pointer: coarse)").matches;
  const selector = isTouchLayout
    ? ".about .section-heading, .about-panel, .games .section-heading, .game-card, .game-info h3, .game-info > p, .game-info .button, .coming-soon, .contact-section .section-heading, .contact-panel, .contact-copy > p, .contact-links .button"
    : ".about, .games, .contact-section";
  const elements = document.querySelectorAll(selector);
  if (!elements.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      entry.target.classList.toggle("is-visible", entry.isIntersecting);
    });
  }, { threshold: 0.08 });

  elements.forEach((element) => {
    element.classList.add("scroll-reveal");
    const bounds = element.getBoundingClientRect();
    if (bounds.top < window.innerHeight && bounds.bottom > 0) {
      element.classList.add("is-visible");
    }
    observer.observe(element);
  });
})();

// Setelah tombol Exit mengembalikan pemain dari game, lewati entri halaman
// internal yang tersisa saat tombol Back ditekan, supaya keluar situs cukup sekali.
(function () {
  const kunci = "meongExitBackSkip";
  const masaAktif = 120000;
  function tanganiRiwayatKeluar() {
    let status;
    try { status = sessionStorage.getItem(kunci); } catch (e) { return; }
    if (!status) return;
    const [tahap, waktuTeks] = status.split(":");
    const waktu = Number(waktuTeks);
    if (!waktu || Date.now() - waktu > masaAktif) {
      try { sessionStorage.removeItem(kunci); } catch (e) {}
      return;
    }
    if (tahap === "landing") {
      try { sessionStorage.setItem(kunci, `armed:${waktu}`); } catch (e) {}
      return;
    }
    if (tahap === "armed") {
      try { sessionStorage.removeItem(kunci); } catch (e) {}
      window.history.back();
    }
  }
  window.addEventListener("pageshow", tanganiRiwayatKeluar);
  window.addEventListener("popstate", tanganiRiwayatKeluar);
  document.addEventListener("click", (event) => {
    if (event.target.closest("a[href]")) {
      try { sessionStorage.removeItem(kunci); } catch (e) {}
    }
  });
})();

// Tautan ke bagian Game tetap menggulir, tetapi tidak menambah langkah Back.
document.addEventListener("click", (event) => {
  const tautanGame = event.target.closest('a[href="#game"]');
  const bagianGame = document.getElementById("game");
  if (!tautanGame || !bagianGame) return;
  event.preventDefault();
  history.replaceState(history.state, "", tautanGame.getAttribute("href"));
  const perilakuGulir = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto" : "smooth";
  try { bagianGame.scrollIntoView({ behavior: perilakuGulir, block: "start" }); }
  catch (e) { bagianGame.scrollIntoView(true); }
});
