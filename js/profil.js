(() => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion || !("IntersectionObserver" in window)) return;

  const elements = document.querySelectorAll(
    ".about .section-heading, .about-panel, .games .section-heading, .game-card, .coming-soon"
  );
  if (!elements.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -24px 0px" });

  elements.forEach((element) => {
    element.classList.add("scroll-reveal");
    observer.observe(element);
  });
})();
