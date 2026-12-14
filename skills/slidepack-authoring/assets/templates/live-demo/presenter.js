// The private pack supplies timed notes at build time. The audience pack has a timer only.
function createPresenter(slides, act, show, title) {
  let popup,
    doc,
    timer,
    index = 0,
    step = 0,
    total = 0,
    previous = '';
  let elapsed = 0,
    started = null;
  const get = id => doc.getElementById(id);
  const number = n => String(n).padStart(2, '0');
  const source = document.getElementById('speaker-notes');
  const guide = source ? JSON.parse(source.textContent) : null;
  source?.remove();
  const blocked = document.getElementById('blocked');
  const here = document.getElementById('show-here');
  const local = document.getElementById('local-notes');
  if (!guide) {
    document.querySelector('button[data-key="n"]').innerHTML = '<kbd>N</kbd> Timer';
    document.getElementById('block-title').textContent = 'Presenter window blocked';
  } else {
    here.hidden = false;
    here.onclick = () => {
      here.hidden = true;
      local.hidden = false;
      drawNotes(local);
    };
    blocked.addEventListener('close', () => {
      here.hidden = false;
      local.hidden = true;
      local.replaceChildren();
    });
  }
  function drawNotes(notes) {
    const owner = notes.ownerDocument;
    notes.replaceChildren();
    const key = slides[index].id;
    if (!guide) {
      const heading = owner.createElement('h2');
      heading.textContent = title(index);
      const status = owner.createElement('p');
      status.textContent = 'Audience copy · Timer and slide controls only';
      notes.append(heading, status);
      return;
    }
    const item = guide[key];
    if (item) {
      const block = owner.createElement('article');
      // The builder accepts only formatting tags from timed cue articles.
      block.innerHTML = item.body;
      const stamp = owner.createElement('div');
      stamp.className = 'stamp';
      stamp.textContent = item.time + '   ·   ' + title(index);
      block.prepend(stamp);
      block.querySelectorAll('[data-beat]').forEach(line => {
        if (Number(line.dataset.beat) === step + 1) line.setAttribute('aria-current', 'step');
      });
      notes.append(block);
    }
    notes.scrollTop = 0;
    const active = notes.querySelector('[aria-current]');
    if (active && active.getBoundingClientRect().bottom > notes.getBoundingClientRect().bottom) {
      active.scrollIntoView({ block: 'center' });
    }
  }
  function clock() {
    const seconds = Math.floor((elapsed + (started === null ? 0 : Date.now() - started)) / 1000);
    get('time').textContent = number(Math.floor(seconds / 60)) + ':' + number(seconds % 60);
    const limit = Number(document.body.dataset.duration);
    get('time').classList.toggle('late', limit > 0 && seconds >= limit);
    get('start').textContent = started === null ? 'Start' : 'Pause';
  }
  function render() {
    if (!doc || !popup || popup.closed) return;
    get('select').value = String(index);
    const builds = slides[index].querySelectorAll('[data-step]');
    const label = builds[step - 1]?.dataset.label;
    get('build').textContent = total
      ? 'View ' + (step + 1) + ' of ' + (total + 1) + (label ? ' · ' + label : '')
      : '';
    get('prior').disabled = !index;
    get('back').disabled = !index && !step;
    get('advance').disabled = index === slides.length - 1 && step === total;
    get('next').textContent =
      step < total
        ? 'Next reveal  /  ' + (builds[step]?.dataset.label || title(index))
        : slides[index + 1]
          ? 'Next slide  /  ' + title(index + 1)
          : 'End of presentation';
    const cue = index + '-' + step;
    if (previous === cue) return;
    previous = cue;
    drawNotes(get('notes'));
  }
  function open() {
    if (popup && !popup.closed && doc) {
      popup.focus();
      return true;
    }
    try {
      popup = window.open(
        'about:blank',
        '_blank',
        'popup,width=740,height=830,resizable=yes,scrollbars=yes',
      );
      if (!popup || popup.closed || !popup.document) return false;
      doc = popup.document;
    } catch {
      return false;
    }
    doc.title = 'Presenter · ' + document.title;
    doc.documentElement.lang = document.documentElement.lang || 'en';
    const style = doc.createElement('style');
    style.textContent = `
      *{box-sizing:border-box}
      body{height:100vh;margin:0;background:#0d1623;color:#eef3fa;display:flex;flex-direction:column;font:18px/1.45 system-ui,sans-serif}
      header,footer{padding:16px 22px;background:#172538}
      .row{display:flex;gap:9px;align-items:center;flex-wrap:wrap}
      #time{font:700 26px monospace;color:#ffcf77;margin-left:auto}
      #time.late{color:#ff9684}
      small,.stamp,#build{font:bold 14px/1.6 monospace;letter-spacing:.035em;color:#79e0d5}
      #build{display:block;margin-top:7px}
      button,select{background:#263d55;color:inherit;font:600 15px system-ui;padding:8px 11px;border:1px solid #485d76;border-radius:6px;cursor:pointer}
      button:disabled{opacity:.4}
      button:hover{background:#35546d}
      select{margin:12px 0 0;width:100%;font-size:20px}
      #notes{overflow:auto;flex:1;padding:22px}
      article+article{margin-top:22px;border-top:1px solid #3c526d;padding-top:18px}
      h2{margin:.3em 0;font-size:1.25em;line-height:1.2;color:#ffefcf}
      p{margin:.65em 0}
      #next{font-size:16px;color:#bacedf;margin-bottom:12px}
      #advance{color:#0e1b2b;background:#78e0d3}
      .stamp{white-space:pre-wrap}
      strong,b{color:#ffcf77}
      kbd{font:bold .95em monospace;color:#79e0d5}
      [data-beat]{display:block;padding:8px 13px;border-left:3px solid transparent;margin:8px 0;color:#bdcbdc}
      [aria-current]{background:#1c3045;border-left-color:#ffcf77;color:white}
      #notes:focus{outline:none}
      @media(max-height:640px){header,footer,#notes{padding:10px 14px}}
    `;
    doc.head.append(style);
    doc.body.innerHTML = `
      <header>
        <div class="row"><small>PRESENTER</small><time id="time">00:00</time>
          <button id="start">Start</button><button id="reset">Reset</button></div>
        <select id="select" aria-label="Jump to slide"></select>
        <span id="build"></span>
      </header>
      <main id="notes" tabindex="0"></main>
      <footer><div id="next"></div><div class="row">
        <button id="prior" title="Previous slide (Shift + Left)">⇤ Slide</button><button id="back">← Step</button><button id="advance">Next →</button>
        <button id="smaller" aria-label="Smaller text">A−</button>
        <button id="larger" aria-label="Larger text">A+</button>
      </div></footer>`;
    slides.forEach((_, i) => {
      const option = doc.createElement('option');
      option.value = String(i);
      option.textContent = title(i);
      get('select').append(option);
    });
    get('select').onchange = e => {
      show(Number(e.target.value));
      get('notes').focus();
    };
    get('advance').onclick = () => act('ArrowRight');
    get('prior').onclick = () => act('PageUp');
    get('back').onclick = () => act('ArrowLeft');
    let size = 18;
    for (const [id, delta] of [
      ['smaller', -2],
      ['larger', 2],
    ]) {
      get(id).onclick = () => {
        size = Math.max(14, Math.min(36, size + delta));
        get('notes').style.fontSize = size + 'px';
      };
    }
    get('start').onclick = () => {
      if (started === null) started = Date.now();
      else {
        elapsed += Date.now() - started;
        started = null;
      }
      clock();
    };
    get('reset').onclick = () => {
      started = null;
      elapsed = 0;
      clock();
    };
    doc.addEventListener('keydown', e => {
      if (e.altKey || e.metaKey || e.ctrlKey || e.target.closest('select,input')) return;
      if (e.key === 'Escape') {
        popup.close();
        return;
      }
      if (e.key === ' ' && e.target.closest('button')) return;
      if (
        ['ArrowLeft', 'ArrowRight', 'Backspace', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key)
      ) {
        e.preventDefault();
        if (!e.repeat) act(e.shiftKey && e.key === 'ArrowLeft' ? 'PageUp' : e.key);
      }
    });
    const opened = popup;
    opened.addEventListener(
      'pagehide',
      () => {
        if (opened === popup) {
          clearInterval(timer);
          doc = null;
        }
      },
      { once: true },
    );
    previous = '';
    clock();
    render();
    timer = popup.setInterval(clock, 500);
    return true;
  }
  function sync(i, n, m) {
    index = i;
    step = n;
    total = m;
    render();
  }
  window.addEventListener('pagehide', () => {
    if (popup && !popup.closed) popup.close();
  });
  return { open, sync };
}
