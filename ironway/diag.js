// A check for the iPhone problem, only on this preview: a strip over the map that shows whether
// the game is still ticking, the last few touches and taps and what they landed on, and any error.
// ?nosound leaves out the iPhone sound setup; ?nohold leaves out the magnifier's hold timer.
const IronwayFlags = (() => {
  const query = (typeof location !== 'undefined' && location.search) || '';
  const flags = { nosound: /nosound/.test(query), nohold: /nohold/.test(query) };
  if (typeof document === 'undefined') return flags;
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:4px;right:4px;top:30%;z-index:99;pointer-events:none;'
    + 'font:11px/1.35 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,0.72);padding:6px;'
    + 'border-radius:6px;white-space:pre-wrap;word-break:break-all';
  const started = Date.now();
  let frames = 0;
  const events = [];
  const errors = [];
  const name = (start) => {
    const node = start && start.closest ? start.closest('button, canvas, a, .card, .curtain, .panel, .sheet') || start : start;
    if (!node || !node.tagName) return String(node);
    const id = node.id ? `#${node.id}` : '';
    const kind = typeof node.className === 'string' && node.className ? `.${node.className.split(' ')[0]}` : '';
    const tool = node.dataset && node.dataset.tool ? `[${node.dataset.tool}]` : '';
    return `${node.tagName.toLowerCase()}${id}${kind}${tool}`;
  };
  const seen = (event) => {
    const where = event.touches && event.changedTouches && event.changedTouches[0];
    const x = where ? where.clientX : event.clientX;
    const y = where ? where.clientY : event.clientY;
    const hit = x === undefined ? null : document.elementFromPoint(x, y);
    events.unshift(`${event.type}${event.pointerType ? `(${event.pointerType})` : ''} on ${name(event.target)}`
      + `${hit && hit !== event.target ? ` top:${name(hit)}` : ''}`);
    events.length = Math.min(events.length, 6);
  };
  for (const type of ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointercancel', 'click']) {
    window.addEventListener(type, seen, { capture: true, passive: true });
  }
  // Was each event cancelled by the time it finished? Checked after the page's own handlers.
  for (const type of ['touchstart', 'touchend', 'pointerdown']) {
    window.addEventListener(type, (event) => {
      if (event.defaultPrevented) events.unshift(`  ^ ${type} was cancelled`);
    }, { passive: true });
  }
  window.addEventListener('error', (event) => {
    errors.unshift(`${event.message} @${(event.filename || '').split('/').pop()}:${event.lineno}`);
  });
  window.addEventListener('unhandledrejection', (event) => errors.unshift(`promise: ${event.reason}`));
  const tick = () => { frames += 1; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const mine = document.currentScript && document.currentScript.src.match(/[?&]v=(\w+)/);
  const version = mine ? mine[1] : 'none';
  const ios = (navigator.userAgent.match(/OS (\d+[_\d]*) like Mac/) || [])[1];
  function paint() {
    const session = navigator.audioSession ? navigator.audioSession.type : 'none';
    const date = document.getElementById('date');
    box.textContent = [
      `check 2 · files ${version} · iOS ${ios ? ios.replace(/_/g, '.') : '?'} · ${flags.nosound ? 'no sound setup' : 'sound setup on'}`
        + ` · ${flags.nohold ? 'no hold' : 'hold on'}`,
      `seconds ${Math.round((Date.now() - started) / 1000)} · frames ${frames} · date ${date ? date.textContent : '?'}`
        + ` · audio ${session}`,
      ...events,
      ...(errors.length ? ['errors:', ...errors.slice(0, 3)] : ['no errors']),
    ].join('\n');
  }
  setInterval(paint, 250);
  const place = () => { document.body.appendChild(box); paint(); };
  if (document.body) place(); else document.addEventListener('DOMContentLoaded', place);
  return flags;
})();
if (typeof module !== 'undefined') module.exports = IronwayFlags;
