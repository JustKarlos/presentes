/* Widget de OBS: tarjeta enmarcada con la frase que anuncia !filosofo. Script clásico. */
(function (root) {
  'use strict';

  function tarjetaHtml(OV, p) {
    const o = OV || {}, m = p || {};
    const esc = typeof o.esc === 'function' ? o.esc : (s) => String(s ?? '');
    const autor = esc(m.name || m.user || '');
    const frase = esc(m.content || '');
    return '<div class="filosofo-card">' +
      '<div class="filosofo-sello">📜 Filosofo</div>' +
      '<div class="filosofo-texto">' + frase + '</div>' +
      '<div class="filosofo-autor">— @' + autor + '</div></div>';
  }

  function attachFilosofoWidget(OV, el) {
    const o = OV || {}, node = el;
    if (!node) return null;
    const P = o.P || (typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams());
    const pos = /^(tc|tr|tl|bc|bl|br)$/.test(P.get('pos') || '') ? P.get('pos') : 'tc';
    node.className = 'filosofos pos-' + pos;

    if (typeof document !== 'undefined' && document.documentElement && document.documentElement.style) {
      const w = typeof o.num === 'function' ? o.num('w', 42) : 42;
      document.documentElement.style.setProperty('--fw', w + 'vw');
    }

    const ttl = (typeof o.num === 'function' ? o.num('ttl', 12) : 12) * 1000;
    let timer = null;
    function mostrar(p) {
      node.innerHTML = tarjetaHtml(o, p);
      node.hidden = false;
      if (node.classList && node.classList.remove) node.classList.remove('out');
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (node.classList && node.classList.add) node.classList.add('out');
        node.hidden = true;
      }, Math.max(1, ttl));
      if (timer && typeof timer.unref === 'function') timer.unref();
    }

    return typeof o.listen === 'function' ? o.listen({ filosofo: mostrar }) : null;
  }

  const api = { tarjetaHtml, attachFilosofoWidget };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FILOSOFOS_WIDGET = api;
})(typeof window !== 'undefined' ? window : globalThis);
