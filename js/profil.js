(() => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion || !("IntersectionObserver" in window)) return;

  const isTouchLayout = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  const selector = isTouchLayout
    ? ".about .section-heading, .about-panel, .games .section-heading, .game-preview, .game-info h3, .game-info > p, .game-info .button, .coming-soon"
    : ".about, .games";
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

