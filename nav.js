// The nav turns translucent with a blur once the page has scrolled (page.css, .is-scrolled).
const nav = document.querySelector('.nav');
if (nav) {
  const update = () => nav.classList.toggle('is-scrolled', scrollY > 8);
  addEventListener('scroll', update, { passive: true });
  update();
}

// In-page links glide to their section (owner request); keyboard focus and the browser's own jumps stay instant, so a focused control is on screen at once.
// Under reduced motion the jump is instant. A modified click (new tab, new window) keeps its default.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
document.addEventListener('click', (e) => {
  const link = e.target instanceof Element && e.target.closest('a[href^="#"]');
  if (!link || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const id = decodeURIComponent(link.getAttribute('href').slice(1));
  const target = id && document.getElementById(id);
  if (!target) return;
  e.preventDefault();
  target.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'start' });
  history.pushState(null, '', `#${id}`);
  if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
});
