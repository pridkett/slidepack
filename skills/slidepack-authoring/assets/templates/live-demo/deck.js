(() => {
  const $ = selector => document.querySelector(selector);
  const button = key => $('nav [data-key="' + key + '"]');
  const number = n => String(n).padStart(2, '0');
  const slides = [...document.querySelectorAll('main > section')];
  const steps = slides.map(slide => [...slide.querySelectorAll('[data-step]')]);
  const titles = slides.map(slide => {
    const heading = slide.querySelector('h1,h2')?.cloneNode(true);
    heading?.querySelectorAll('br').forEach(br => br.replaceWith(' '));
    return slide.dataset.title || heading?.textContent.trim() || slide.id;
  });
  const title = i => number(i + 1) + '  ' + titles[i];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const presenter = createPresenter(slides, act, show, title);
  let index = -1,
    step = 0,
    muted = true,
    clip = null;
  const current = () => slides[index];

  const markers = slides.map((slide, i) => {
    slide.tabIndex = -1;
    const marker = document.createElement('button');
    marker.title = title(i);
    marker.setAttribute('aria-label', title(i));
    marker.onclick = () => show(i);
    $('#track').append(marker);
    return marker;
  });

  function update() {
    const last = index === slides.length - 1;
    const total = steps[index].length;
    $('#position').textContent = number(index + 1) + ' / ' + number(slides.length);
    $('#build').textContent = total ? 'View ' + (step + 1) + '/' + (total + 1) : '';
    button('PageUp').disabled = !index;
    button('ArrowLeft').disabled = !index && !step;
    button('ArrowRight').disabled = last && step === total;
    button('s').disabled = last;
    button('p').hidden = button('m').hidden = !clip;
    button('p').querySelector('span').textContent = clip?.paused ? 'Play' : 'Pause';
    button('m').querySelector('span').textContent = muted ? 'Unmute' : 'Mute';
    markers.forEach((marker, i) => {
      marker.classList.toggle('past', i < index);
      if (i === index) marker.setAttribute('aria-current', 'step');
      else marker.removeAttribute('aria-current');
    });
    presenter.sync(index, step, total);
  }

  async function play(media) {
    const message = current().querySelector('[data-media-error]');
    if (message) message.hidden = true;
    try {
      await media.play();
    } catch (error) {
      if (error.name !== 'AbortError' && media === clip && message) message.hidden = false;
    }
  }

  function show(next, view = 0, restart = true) {
    if (!slides[next]) return;
    index = next;
    step = view;
    slides.forEach(slide => {
      slide.hidden = slide !== current();
    });
    steps[index].forEach((el, i) => {
      el.hidden = i >= step;
    });
    if (restart) current().dispatchEvent(new Event('slideenter'));
    if (location.hash !== '#' + current().id) location.hash = current().id;
    current().focus({ preventScroll: true });

    const visible = [...current().querySelectorAll('video,audio')].find(el => !el.closest('[hidden]'));
    if (restart || clip !== visible) {
      clip?.pause();
      clip = visible;
      current()
        .querySelectorAll('[data-media-error]')
        .forEach(el => {
          el.hidden = true;
        });
      if (clip) {
        clip.muted = muted;
        clip.loop = !motion.matches && !clip.hasAttribute('data-once');
        clip.currentTime = 0;
        if (!motion.matches) play(clip);
      }
    }
    update();
  }

  const finder = $('#finder'),
    query = $('#query'),
    results = $('#results');
  const normalize = text => text.toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ').trim();
  const catalog = slides.map((slide, i) =>
    normalize(
      [
        slide.id,
        titles[i],
        slide.textContent,
        ...[...slide.querySelectorAll('img,video')].map(el => el.alt || el.getAttribute('aria-label')),
      ].join(' '),
    ),
  );
  let selected = 0;
  function highlight(next) {
    const rows = [...results.children];
    if (!rows.length) return;
    selected = (next + rows.length) % rows.length;
    rows.forEach((el, i) => el.classList.toggle('selected', i === selected));
    rows[selected].scrollIntoView({ block: 'nearest' });
  }
  function find() {
    const term = normalize(query.value);
    results.replaceChildren();
    catalog.forEach((words, i) => {
      const match = /^\d+$/.test(term)
        ? i + 1 === Number(term)
        : term.split(' ').every(word => words.includes(word));
      if (!match) return;
      const row = document.createElement('button');
      const label = document.createElement('span');
      label.textContent = number(i + 1);
      row.append(label, titles[i]);
      row.onclick = () => {
        finder.close();
        show(i);
      };
      results.append(row);
    });
    if (!results.children.length) results.textContent = 'No matches. Try another title or number.';
    highlight(term ? 0 : index);
  }
  query.oninput = find;
  finder.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      query.focus();
      highlight(selected + (event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Enter' && event.target === query) {
      event.preventDefault();
      results.children[selected]?.click();
    }
  });
  function panel(dialog) {
    clip?.pause();
    dialog.showModal();
  }
  document.querySelectorAll('dialog').forEach(dialog => {
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => current().focus({ preventScroll: true }));
    dialog.addEventListener('keydown', event => event.stopPropagation());
  });

  // Prefer the reader API. Older readers and unpacked sources also work offline.
  const host =
    window.frameElement?.id === 'slidepack-frame' ? window.frameElement.ownerDocument : document;
  const stage = document.documentElement;
  const full = () => Boolean(host.fullscreenElement || host.webkitFullscreenElement);
  let wasHidden = false;
  function syncFullscreen() {
    stage.classList.toggle('clean', full() || wasHidden);
    const label = full() ? 'Exit full screen' : 'Full screen';
    button('fullscreen').title = label + ' (Shift+F)';
    button('fullscreen').setAttribute('aria-label', label);
  }
  host.addEventListener('fullscreenchange', syncFullscreen);
  host.addEventListener('webkitfullscreenchange', syncFullscreen);
  async function fullscreen() {
    if (!full()) wasHidden = stage.classList.contains('clean');
    try {
      const reader = host.defaultView.slidepack;
      const root = host.documentElement;
      if (reader?.toggleFullscreen) await reader.toggleFullscreen();
      else if (full()) await (host.exitFullscreen || host.webkitExitFullscreen).call(host);
      else await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
    } catch {
      panel($('#screen-help'));
    }
  }

  function act(key) {
    if (/^[0-9]$/.test(key) || key === '/') {
      query.value = key === '/' ? '' : key;
      panel(finder);
      query.focus();
      find();
      return true;
    }
    switch (key) {
      case 'ArrowRight':
      case 'PageDown':
      case ' ':
      case 'Enter':
        if (step < steps[index].length) show(index, step + 1, false);
        else show(index + 1);
        break;
      case 'ArrowLeft':
      case 'Backspace':
        if (step) show(index, step - 1, false);
        else if (index) show(index - 1, steps[index - 1].length);
        break;
      case 'PageUp':
        show(index - 1);
        break;
      case 'Home':
        show(0);
        break;
      case 'End':
        show(slides.length - 1);
        break;
      case 's':
        show(index + 1);
        break;
      case 'r':
        if (clip) {
          clip.currentTime = 0;
          play(clip);
        } else show(index);
        break;
      case 'p':
        if (clip) clip.paused ? play(clip) : clip.pause();
        break;
      case 'm':
        if (clip) clip.muted = muted = !muted;
        break;
      case 'f':
        current().querySelector('[data-fallback]')?.click();
        break;
      case 'fullscreen':
        fullscreen();
        break;
      case 'h':
        stage.classList.toggle('clean');
        break;
      case 'n':
        if (!presenter.open()) panel($('#blocked'));
        break;
      case '?':
        panel($('#shortcuts'));
        break;
      default:
        return false;
    }
    update();
    return true;
  }

  document.querySelectorAll('video,audio').forEach(media => {
    media.addEventListener('play', update);
    media.addEventListener('pause', update);
  });
  motion.addEventListener('change', () => {
    if (!clip) return;
    clip.loop = !motion.matches && !clip.hasAttribute('data-once');
    if (motion.matches) clip.pause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clip?.pause();
  });
  $('nav').addEventListener('click', event => {
    const control = event.target.closest('[data-key]');
    if (control) act(control.dataset.key);
  });
  $('main').addEventListener('click', event => {
    if (event.defaultPrevented || !window.getSelection().isCollapsed) return;
    if (event.target.closest('button,a,input,select,textarea,label,video,audio,[contenteditable],[data-interactive]')) return;
    act('ArrowRight');
  });
  document.addEventListener('keydown', event => {
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.defaultPrevented ||
      event.isComposing ||
      event.target.closest('input,textarea,select,[contenteditable],[role=textbox]')
    )
      return;
    if ([' ', 'Enter'].includes(event.key) && event.target.closest('button,a')) return;
    let key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (event.shiftKey && key === 'f') key = 'fullscreen';
    if (event.shiftKey && key === 'ArrowLeft') key = 'PageUp';
    if (!event.repeat && act(key)) event.preventDefault();
  });
  function fromHash() {
    const target = slides.findIndex(slide => '#' + slide.id === location.hash);
    if (target !== index || index === -1) show(Math.max(target, 0));
  }
  window.addEventListener('hashchange', fromHash);
  fromHash();
})();
