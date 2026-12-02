(() => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion || !("IntersectionObserver" in window)) return;

  const elements = document.querySelectorAll(
    ".about .section-heading, .about-panel, .games .section-heading, .game-card, .coming-soon"
  );
  if (!elements.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      entry.target.classList.toggle("is-visible", entry.isIntersecting);
    });
  }, { threshold: 0.08, rootMargin: "0px 0px -25% 0px" });

  elements.forEach((element) => {
    element.classList.add("scroll-reveal");
    observer.observe(element);
  });
})();
