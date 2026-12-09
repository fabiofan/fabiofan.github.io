const deck = document.querySelector("main");
const slides = Array.from(deck.querySelectorAll("figure"));
const previous = document.getElementById("prev");
const next = document.getElementById("next");
const counter = document.querySelector("output");
const portrait = matchMedia("(max-width: 700px) and (orientation: portrait)");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
function currentPage() {
  return Math.min(slides.length - 1, Math.round(deck.scrollTop / deck.clientHeight));
}
function updateControls() {
  const index = currentPage();
  counter.textContent = (index + 1) + " / " + slides.length;
  previous.disabled = index === 0;
  next.disabled = index === slides.length - 1;
}
function goTo(index) {
  const slide = slides[Math.max(0, Math.min(slides.length - 1, index))];
  slide.scrollIntoView({ block: "start", behavior: reducedMotion.matches ? "instant" : "smooth" });
}
previous.addEventListener("click", () => goTo(currentPage() - 1));
next.addEventListener("click", () => goTo(currentPage() + 1));
deck.addEventListener("scroll", updateControls, { passive: true });
window.addEventListener("resize", updateControls);
document.addEventListener("keydown", event => {
  if (portrait.matches || event.altKey || event.ctrlKey || event.metaKey) return;
  const index = currentPage();
  const pages = { ArrowUp: index - 1, ArrowLeft: index - 1, PageUp: index - 1,
    ArrowDown: index + 1, ArrowRight: index + 1, PageDown: index + 1,
    Home: 0, End: slides.length - 1 };
  if (!(event.key in pages)) return;
  event.preventDefault();
  goTo(pages[event.key]);
});
updateControls();
