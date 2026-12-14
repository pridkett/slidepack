(() => {
  const open = document.querySelector('[data-open]');
  if (!open) return;
  const fallback = document.querySelector('[data-fallback]');
  const snapshot = document.getElementById(fallback.getAttribute('aria-controls'));

  function expand(visible) {
    document.querySelector('#baseline').hidden = visible;
    snapshot.hidden = !visible;
    fallback.setAttribute('aria-expanded', String(visible));
    fallback.textContent = visible ? 'Hide worked example' : 'Show worked example';
  }
  open.closest('section').addEventListener('slideenter', () => expand(false));
  fallback.addEventListener('click', () => expand(snapshot.hidden));

  open.addEventListener('click', () => {
    // The deck stays mounted, including the current slide and reveal state.
    open.closest('section').focus();
    const tab = window.open('about:blank', '_blank');
    if (!tab) return expand(true);
    const doc = tab.document;
    const { interval, maxDelay } = JSON.parse(document.querySelector('#model').textContent);
    doc.documentElement.lang = document.documentElement.lang;
    doc.head.append(document.querySelector('link[rel=stylesheet]').cloneNode());
    doc.body.append(document.querySelector('#simulator article').cloneNode(true));
    doc.title = doc.querySelector('h2').textContent;
    const slider = doc.querySelector('input');
    slider.max = maxDelay;
    const [first, second] = doc.querySelectorAll('b');
    function render() {
      const delay = slider.valueAsNumber;
      doc.querySelector('output').value = delay + ' min';
      doc.querySelector('.timeline').style.setProperty('--middle', (interval + delay) * 50 / interval + '%');
      first.textContent = interval + delay + ' min';
      second.textContent = interval - delay + ' min';
    }
    slider.addEventListener('input', render);
    doc.querySelector('button').addEventListener('click', () => tab.close());
    render();
    slider.focus();
  });
})();
