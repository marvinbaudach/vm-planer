// The player is a stage at the container's width with its own poster and one play button.
// Without this script the video keeps its native controls and the poster; with it the controls appear once the video plays.
// A link marked a[data-play] (none on the page at present) leads to the stage and starts the video; a modified click (new tab, new window) keeps its default.
// If no source loads, a short line (the video's data-error) says so on the stage.
const video = document.querySelector('#video video');
const stage = video && video.closest('.stage');
const button = stage && stage.querySelector('.stage__play');
if (video && stage && button) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const navHeight = () => document.querySelector('.nav')?.getBoundingClientRect().height || 0;

  video.removeAttribute('controls');
  button.hidden = false;

  // scroll so the stage sits in the view below the nav, centred in the free space
  const showStage = (force) => {
    const rect = stage.getBoundingClientRect();
    const nav = navHeight();
    if (!force && rect.top >= nav && rect.bottom <= innerHeight) return;
    const y = scrollY + rect.top - nav - Math.max(0, (innerHeight - nav - rect.height) / 2);
    scrollTo({ top: Math.max(0, y), behavior: reduced.matches ? 'auto' : 'smooth' });
  };

  // the native controls take over; focus moves to the video first so it does not vanish with the button
  const handOver = () => {
    video.controls = true;
    if (document.activeElement === button) video.focus({ preventScroll: true });
    button.hidden = true;
  };

  const start = () => {
    video.play().catch(handOver);
  };

  video.addEventListener('play', () => {
    handOver();
    showStage(false);
  });

  // a failing <source> reports on itself, not on the video: only the last one (the full-size file) means nothing loaded
  const sources = [...video.querySelectorAll('source')];
  const fail = () => {
    handOver();
    if (stage.querySelector('.stage__error')) return;
    const note = document.createElement('p');
    note.className = 'stage__error';
    note.setAttribute('role', 'alert');
    note.textContent = video.dataset.error || '';
    stage.append(note);
  };
  video.addEventListener('error', fail);
  sources.at(-1)?.addEventListener('error', fail);

  button.addEventListener('click', start);

  document.querySelectorAll('a[data-play]').forEach((link) => {
    link.addEventListener('click', (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      history.replaceState(null, '', '#video');
      showStage(true);
      start();
    });
  });
}
