(() => {
  const slides = [...document.querySelectorAll('main > section')];
  const controls = document.querySelector('nav');
  const button = key => controls.querySelector('[data-key="' + key + '"]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let index = -1;
  let muted = true;

  const current = () => slides[index];
  const video = () => current().querySelector('video');
  const pending = () => current().querySelector('[data-step][hidden]');

  function update() {
    const clip = video();
    const last = index === slides.length - 1;
    const number = n => String(n).padStart(2, '0');
    document.querySelector('#position').textContent = number(index + 1) + ' / ' + number(slides.length);
    button('ArrowLeft').disabled = index === 0;
    button('ArrowRight').disabled = last && !pending();
    button('s').disabled = last;
    button('p').hidden = button('m').hidden = !clip;
    button('p').querySelector('span').textContent = clip?.paused ? 'Play' : 'Pause';
    button('m').querySelector('span').textContent = muted ? 'Unmute' : 'Mute';
  }

  async function play(clip) {
    try {
      await clip.play();
    } catch (error) {
      // Navigation can interrupt a pending play promise. Leave manual play available.
      if (error.name !== 'AbortError' && clip === video()) {
        const message = current().querySelector('[data-media-error]');
        if (message) message.hidden = false;
      }
    }
  }

  function show(next, replay = false) {
    if (!slides[next]) return;
    current()?.querySelector('video')?.pause();
    index = next;
    slides.forEach(slide => { slide.hidden = slide !== current(); });
    current().querySelectorAll('[data-step], [data-media-error]').forEach(el => { el.hidden = true; });
    current().dispatchEvent(new Event('slideenter'));
    if (location.hash !== '#' + current().id) location.hash = current().id;
    current().focus({ preventScroll: true });
    const clip = video();
    if (clip) {
      clip.muted = muted;
      clip.currentTime = 0;
      if (replay || !motion.matches) play(clip);
    }
    update();
  }

  function act(key) {
    const clip = video();
    switch (key) {
      case 'ArrowRight': case 'PageDown': case ' ':
        if (pending()) pending().hidden = false;
        else show(index + 1);
        break;
      case 'ArrowLeft': case 'PageUp':
        show(index - 1);
        break;
      case 'Home': show(0); break;
      case 'End': show(slides.length - 1); break;
      case 's': show(index + 1); break;
      case 'r': show(index, true); break;
      case 'p': if (clip) clip.paused ? play(clip) : clip.pause(); break;
      case 'm': if (clip) clip.muted = muted = !muted; break;
      default: return false;
    }
    update();
    return true;
  }

  slides.forEach(slide => { slide.tabIndex = -1; });
  document.querySelectorAll('video').forEach(clip => {
    clip.addEventListener('play', update);
    clip.addEventListener('pause', update);
  });
  motion.addEventListener('change', () => { if (motion.matches) video()?.pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) video()?.pause(); });
  controls.addEventListener('click', event => {
    const control = event.target.closest('button');
    if (control) act(control.dataset.key);
  });
  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented ||
        event.target.closest('input, textarea, select, [contenteditable]')) return;
    if (event.key === ' ' && event.target.closest('button, a')) return;
    if (!event.repeat && act(event.key)) event.preventDefault();
  });

  function fromHash() {
    const target = slides.findIndex(slide => '#' + slide.id === location.hash);
    if (target !== index || index === -1) show(Math.max(target, 0));
  }
  window.addEventListener('hashchange', fromHash);
  fromHash();
})();
