/* premios.js — programa de Los Coci Awards.
   Cada categoría es una página (`/premios/<slug>`); esta portada solo ordena
   el programa, muestra el estado de la votación y lleva a cada categoría. */
(() => {
  const root = document.getElementById('awRoot');
  if (!root) return;

  const state = {
    edition: null,
    categories: [],
    nomineesByCat: new Map(),
    myVotes: new Map(),
    msg: '',
    err: false,
  };

  function setMsg(text, err) {
    state.msg = text || '';
    state.err = !!err;
    const el = document.getElementById('awMsg');
    if (el) {
      el.textContent = state.msg;
      el.className = 'aw-msg' + (state.err ? ' err' : '');
    }
  }

  function titleOf(ed) {
    const title = String((ed && ed.title) || 'Los Coci Awards').trim();
    if (ed && ed.year && !title.includes(String(ed.year))) {
      return { title, year: String(ed.year) };
    }
    return { title, year: '' };
  }

  function countLabel(n) {
    if (!n) return 'Sin nominados';
    return `${n} ${n === 1 ? 'nominado' : 'nominados'}`;
  }

  function stateLabel(open, revealed, voted, count) {
    if (open) {
      if (!count) return 'Nominados pronto';
      return voted ? '✓ Votaste' : 'Votá';
    }
    if (revealed) return count ? 'Ver ganador' : 'Sin nominados';
    return count ? 'Ver categoría' : 'Nominados pronto';
  }

  function renderNoEdition() {
    root.innerHTML = `
      <div class="aw-hero panel">
        <span class="aw-status draft">Próximamente</span>
        <img class="aw-hero-sign" src="${esc(Awards.SIGN_GENERAL || '/assets/Awards/COCIAWARDS-SIGN.png')}" alt="Los Coci Awards" loading="eager" decoding="async" onerror="this.hidden=true;this.nextElementSibling.classList.remove('sr')">
        <h1 class="aw-title sr">Los Coci Awards</h1>
        <p class="aw-lead">Todavía no hay una edición activa. Volvé pronto.</p>
      </div>`;
    root.setAttribute('aria-busy', 'false');
  }

  function renderError() {
    root.innerHTML = `
      <div class="aw-empty">
        <p>No se pudieron cargar los premios.</p>
        <button type="button" class="btn" id="awRetry">Reintentar</button>
      </div>`;
    const retry = document.getElementById('awRetry');
    if (retry) retry.addEventListener('click', load);
    root.setAttribute('aria-busy', 'false');
  }

  function progressBlock(cats, open, logged) {
    if (!open) {
      if (!logged) {
        return `<div class="aw-userbar"><span class="aw-login-note">Voto anónimo. Iniciá sesión con Kick para votar cuando abra la votación.</span></div>`;
      }
      return `<div class="aw-userbar"><span class="aw-login-note">${state.edition.status === 'revealed' ? 'Los resultados finales ya están publicados.' : 'La votación no está abierta en este momento.'}</span></div>`;
    }
    if (!logged) {
      return `<div class="aw-userbar">
        <span class="aw-login-note">Iniciá sesión con Kick para votar. Tu voto es a ciegas.</span>
        <a class="btn" href="${loginHref()}" data-login="${esc(location.pathname + location.search)}">Iniciar sesión con Kick</a>
      </div>`;
    }

    const voted = cats.filter(c => state.myVotes.has(String(c.id))).length;
    const total = cats.length;
    const pct = total ? Math.round((voted / total) * 100) : 0;
    const pending = cats.filter(c => { const n = state.nomineesByCat.get(String(c.id)) || []; return n.length && !state.myVotes.has(String(c.id)); });
    const slugs = Awards.slugMap(cats);
    const target = pending[0] || cats.find(c => (state.nomineesByCat.get(String(c.id)) || []).length) || cats[0];
    const href = target ? Awards.pageHref(slugs.get(String(target.id)), state.edition) : '#';
    return `<div class="aw-userbar">
      <p class="aw-progress">Votaste <b>${voted}</b> de ${total} categorías</p>
      <div class="aw-progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${voted}" aria-label="Categorías votadas"><i style="width:${pct}%"></i></div>
      <a class="btn" href="${esc(href)}"${target ? '' : ' aria-disabled="true"'}>${pending.length ? 'Seguir votando' : 'Revisar mi voto'}</a>
    </div>`;
  }

  function programRow(cat, index, slugs, open, revealed, logged) {
    const noms = state.nomineesByCat.get(String(cat.id)) || [];
    const count = noms.length;
    const voted = state.myVotes.has(String(cat.id));
    const slug = slugs.get(String(cat.id)) || String(cat.id);
    const href = Awards.pageHref(slug, state.edition);
    const label = stateLabel(open, revealed, voted, count);
    const cls = [
      'aw-progrow',
      voted && open ? 'is-voted' : '',
      count ? '' : 'is-empty',
    ].filter(Boolean).join(' ');
    const aria = `${cat.name}, ${Awards.catKindLabel(cat.kind)}, ${countLabel(count)}${voted && open ? ', ya votaste' : ''}`;
    return `<li>
      <a class="${cls}" href="${esc(href)}" aria-label="${esc(aria)}">
        <span class="aw-prognum" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
        <span class="aw-progmain">
          <span class="aw-progname">${esc(cat.name)}</span>
          <span class="aw-progkind">${esc(Awards.catKindLabel(cat.kind))}</span>
        </span>
        <span class="aw-progmeta">
          <span class="aw-progcount">${esc(countLabel(count))}</span>
          <span class="aw-progstate${voted && open ? ' is-on' : ''}">${esc(label)}</span>
        </span>
        <span class="aw-progchev" aria-hidden="true">→</span>
      </a>
    </li>`;
  }

  function render() {
    const ed = state.edition;
    if (!ed) return renderNoEdition();

    const cats = state.categories;
    const st = Awards.statusInfo(ed.status);
    const open = ed.status === 'open';
    const revealed = ed.status === 'revealed';
    const logged = !!(window.sess && window.sess.token);
    const slugs = Awards.slugMap(cats);
    const t = titleOf(ed);

    const rows = cats.map((cat, i) => programRow(cat, i, slugs, open, revealed, logged)).join('');

    root.innerHTML = `
      <div class="aw-hero panel">
        <span class="aw-status ${st.cls}">${esc(st.label)}</span>
        <img class="aw-hero-sign" src="${esc(Awards.SIGN_GENERAL || '/assets/Awards/COCIAWARDS-SIGN.png')}" alt="${esc(t.title)}" loading="eager" decoding="async" onerror="this.hidden=true;this.nextElementSibling.classList.remove('sr')">
        <h1 class="aw-title sr">${esc(t.title)}${t.year ? ` <span class="aw-year">${esc(t.year)}</span>` : ''}</h1>
        <p class="aw-lead">${esc(st.lead)}</p>
        ${progressBlock(cats, open, logged)}
        <p id="awMsg" class="aw-msg${state.err ? ' err' : ''}" role="status" aria-live="polite">${esc(state.msg)}</p>
      </div>

      ${cats.length ? `
      <section class="aw-program panel" aria-labelledby="awProgTitle">
        <div class="aw-proghead">
          <h2 class="ptitle" id="awProgTitle">Programa</h2>
          <p class="aw-prognote">${cats.length} categorías · un voto por categoría</p>
        </div>
        <ol class="aw-proglist">${rows}</ol>
      </section>` : `<div class="aw-empty">Todavía no hay categorías cargadas.</div>`}

      <p class="aw-foot">Los Coci Awards · voto anónimo · <a href="/">Volver al ranking</a></p>
    `;
    root.setAttribute('aria-busy', 'false');

    const title = `${t.title}${t.year ? ' ' + t.year : ''} · Programa y votación`;
    document.title = title;
    const setMeta = (sel, attr, value) => {
      const node = document.querySelector(sel);
      if (node) node.setAttribute(attr, value);
    };
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:description"]', 'content', st.lead);
  }

  async function load() {
    root.setAttribute('aria-busy', 'true');
    const data = await Awards.fetchAwards(null);
    if (!data.ok) return renderError();

    state.edition = data.edition;
    state.categories = data.categories;
    state.nomineesByCat = Awards.groupNominees(data.nominees);
    state.myVotes = await Awards.loadMyVotes(state.edition);
    render();
  }

  load();
})();
