// The light of the sections drifts by itself (page.css, very slowly, transform only). This script only stops it:
// out of view and in a hidden tab.
// It pauses the animations themselves (Web Animations), so nothing on the page changes class or style while scrolling.
const sections = [...document.querySelectorAll('#video, #ablauf, #stages, #anleitung, #guide')];
if (sections.length) {
  const inView = new Set();
  const lightOf = (section) => document.getAnimations().filter((a) => a.effect && a.effect.target === section && a.effect.pseudoElement === '::before');
  const update = () => sections.forEach((s) => {
    const run = inView.has(s) && !document.hidden;
    lightOf(s).forEach((a) => (run ? a.play() : a.pause()));
  });
  // each section gets an empty, invisible marker that covers it; the observer watches the markers, not the sections
  const owner = new Map();
  sections.forEach((s) => {
    const marker = document.createElement('span');
    marker.className = 'life-marker';
    marker.setAttribute('aria-hidden', 'true');
    s.append(marker);
    owner.set(marker, s);
  });
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => (e.isIntersecting ? inView.add(owner.get(e.target)) : inView.delete(owner.get(e.target))));
    update();
  }, { rootMargin: '120px' });
  owner.forEach((_, marker) => io.observe(marker));
  document.addEventListener('visibilitychange', update);
}
