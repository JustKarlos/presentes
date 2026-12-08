/* Los Coci Awards - página pública.
   Voto ciego: solo se muestran totales cuando la edición está "revealed".
   Reusa sesión Kick de site-core.js (sess/shopApi/goLogin/ensureSession/rpc/db). */
(() => {
  const root = document.getElementById('awRoot');
  if (!root) return;

  const MSG = {
    no_session: 'Tenés que iniciar sesión con Kick para votar.',
    not_open: 'La votación no está abierta.',
    invalid_nominee: 'Ese nominado ya no está disponible.',
    invalid_category: 'Esa categoría ya no está disponible.',
    network: 'No pude conectar. Probá de nuevo.',
  };

  const state = {
    edition: null,
    categories: [],
    nomineesByCat: new Map(),
    myVotes: new Map(), // category_id -> nominee_id
    users: new Map(),   // user_id -> profile
    loading: true,
    busyCat: null,
    msg: '',
    err: false,
  };

  function setMsg(text, err) {
    state.msg = text || '';
    state.err = !!err;
    const el = document.getElementById('awMsg');
    if (el) { el.textContent = state.msg; el.className = 'aw-msg' + (state.err ? ' err' : ''); }
  }

  function safeUrl(url) {
    if (typeof url !== 'string') return '';
    const s = url.trim();
    if (!/^https:\/\//i.test(s)) return '';
    try { const u = new URL(s); return (u.protocol === 'https:') ? u.href : ''; }
    catch { return ''; }
  }

  function ytId(url) {
    try {
      const u = new URL(url);
      if (u.hostname === 'youtu.be') return u.pathname.slice(1) || '';
      if (u.hostname.endsWith('youtube.com')) return u.searchParams.get('v') || '';
    } catch {}
    return '';
  }

  function mediaThumb(url) {
    const id = ytId(url);
    return id ? `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg` : '';
  }

  function statusInfo(status) {
    switch (status) {
      case 'open': return { label: 'Votación abierta', cls: 'open', lead: 'Elegí tus favoritos. El voto es a ciegas: nadie ve los resultados hasta la revelación.' };
      case 'closed': return { label: 'Votación cerrada', cls: 'closed', lead: 'La votación ya cerró. En breve se revelan los ganadores.' };
      case 'revealed': return { label: 'Ganadores revelados', cls: 'revealed', lead: 'Estos son los ganadores elegidos por la comunidad.' };
      case 'draft': return { label: 'Próximamente', cls: 'draft', lead: 'Los Coci Awards se están preparando. Volvé pronto.' };
      default: return { label: 'Premios', cls: 'draft', lead: 'Los Coci Awards de la comunidad.' };
    }
  }

  function catKindLabel(kind) {
    if (kind === 'pair') return 'Dupla';
    if (kind === 'media') return 'Clip / momento';
    return 'Persona';
  }

  function userById(id) {
    return (id && state.users.get(String(id))) || null;
  }

  async function loadUsers() {
    const ids = new Set();
    for (const list of state.nomineesByCat.values()) {
      for (const n of list) {
        if (n.user_id) ids.add(String(n.user_id));
        if (n.user_a_id) ids.add(String(n.user_a_id));
        if (n.user_b_id) ids.add(String(n.user_b_id));
      }
    }
    const need = [...ids].filter(id => !state.users.has(id));
    if (!need.length) return;
    // Intento 1: RPC pública si existe.
    try {
      const r = await db.rpc('get_profiles_by_ids', { p_ids: need });
      if (!r.error && Array.isArray(r.data)) {
        r.data.forEach(u => { if (u && u.id) state.users.set(String(u.id), u); });
        return;
      }
    } catch (_) {}
    // Intento 2: lectura directa (puede estar limitada por RLS; se degrada a @id corto).
    try {
      const r = await db.from('users_public').select('id,username,display_name,avatar_url').in('id', need);
      if (!r.error && Array.isArray(r.data)) {
        r.data.forEach(u => { if (u && u.id) state.users.set(String(u.id), u); });
        return;
      }
    } catch (_) {}
    try {
      const r = await db.from('profiles').select('id,username,display_name,avatar_url').in('id', need);
      if (!r.error && Array.isArray(r.data)) {
        r.data.forEach(u => { if (u && u.id) state.users.set(String(u.id), u); });
      }
    } catch (_) {}
  }

  function personCard(u, idFallback) {
    if (u) {
      const name = esc(u.display_name || u.username || 'Usuario');
      const handle = u.username ? `<span class="aw-nom-sub">@${esc(u.username)}</span>` : '';
      const av = /^https:\/\//.test(u.avatar_url || '')
        ? `<img class="aw-ava" src="${esc(u.avatar_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
        : `<span class="aw-ava" aria-hidden="true">${esc(String(u.display_name || u.username || '?').trim().slice(0, 2).toUpperCase())}</span>`;
      return { av, name: `<span class="aw-nom-name">${name}${handle}</span>` };
    }
    const short = String(idFallback || '?').slice(0, 6);
    return {
      av: `<span class="aw-ava" aria-hidden="true">?</span>`,
      name: `<span class="aw-nom-name">Nominado<span class="aw-nom-sub">ID ${esc(short)}</span></span>`,
    };
  }

  function nomineeInner(cat, n) {
    if (cat.kind === 'pair') {
      const a = personCard(userById(n.user_a_id), n.user_a_id);
      const b = personCard(userById(n.user_b_id), n.user_b_id);
      const nameA = esc((userById(n.user_a_id)?.display_name || userById(n.user_a_id)?.username) || 'Nominado A');
      const nameB = esc((userById(n.user_b_id)?.display_name || userById(n.user_b_id)?.username) || 'Nominado B');
      return `<div class="aw-nom-top">
        <div class="aw-pair" aria-hidden="true">${a.av}${b.av}</div>
        <div style="min-width:0"><span class="aw-nom-name">${nameA} <span class="aw-plus">+</span> ${nameB}</span>
        <span class="aw-nom-sub">Dupla</span></div>
      </div>`;
    }
    if (cat.kind === 'media') {
      const label = esc(n.label || 'Nominado');
      const link = safeUrl(n.link_url);
      const img = safeUrl(n.image_url) || mediaThumb(link);
      const media = img
        ? (link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer" title="Abrir enlace"><img class="aw-media" src="${esc(img)}" alt="${label}" loading="lazy" referrerpolicy="no-referrer"></a>`
                : `<img class="aw-media" src="${esc(img)}" alt="${label}" loading="lazy" referrerpolicy="no-referrer">`)
        : (link ? `<a class="aw-media-link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Ver enlace ↗</a>`
                : `<div class="aw-media-link">Sin vista previa</div>`);
      const sub = link ? `<a class="aw-nom-sub" href="${esc(link)}" target="_blank" rel="noopener noreferrer" style="color:var(--gold);text-decoration:none">Abrir enlace ↗</a>` : `<span class="aw-nom-sub">Momento de la comunidad</span>`;
      return `${media}<div><span class="aw-nom-name">${label}</span>${sub}</div>`;
    }
    // person
    const p = personCard(userById(n.user_id), n.user_id);
    return `<div class="aw-nom-top">${p.av}<div style="min-width:0">${p.name}</div></div>`;
  }

  function render() {
    const ed = state.edition;
    if (!ed) {
      root.innerHTML = `<div class="aw-hero panel">
        <p class="aw-kicker">Cierre de año de la comunidad</p>
        <h1 class="aw-title">LOS COCI AWARDS</h1>
        <p class="aw-lead">Todavía no hay una edición activa. Volvé pronto.</p>
      </div>`;
      root.setAttribute('aria-busy', 'false');
      return;
    }

    const st = statusInfo(ed.status);
    const cats = state.categories.filter(c => c.active !== false);
    const votedCount = cats.filter(c => state.myVotes.has(String(c.id))).length;
    const revealed = ed.status === 'revealed';
    const open = ed.status === 'open';
    const logged = !!(window.sess && window.sess.token);

    let userbar = '';
    if (open) {
      userbar = logged
        ? `<div class="aw-userbar"><span class="aw-progress">Votaste <b>${votedCount}</b> / ${cats.length} categorías</span><span class="aw-login-note">Voto a ciegas: podés cambiarlo mientras la votación siga abierta.</span></div>`
        : `<div class="aw-userbar"><span class="aw-login-note">Iniciá sesión con Kick para votar. Tu voto es a ciegas.</span><a class="btn" href="${loginHref()}" data-login="${esc(location.pathname + location.search)}">Iniciar sesión con Kick</a></div>`;
    } else if (revealed) {
      userbar = `<div class="aw-userbar"><span class="aw-login-note">Resultados finales de la comunidad. Los votos son anónimos.</span></div>`;
    } else if (ed.status === 'closed') {
      userbar = `<div class="aw-userbar"><span class="aw-login-note">La votación cerró. Los ganadores se revelan pronto.</span></div>`;
    } else {
      userbar = `<div class="aw-userbar"><span class="aw-login-note">Las nominaciones se están preparando.</span></div>`;
    }

    const catsHtml = cats.map((cat, idx) => renderCategory(cat, idx, open, revealed, logged)).join('');

    root.innerHTML = `
      <div class="aw-hero panel">
        <p class="aw-kicker">Cierre de año de la comunidad</p>
        <h1 class="aw-title">${esc(ed.title || 'Los Coci Awards')}<span class="aw-year">${ed.year ? ' ' + esc(ed.year) : ''}</span></h1>
        <p class="aw-lead" id="awLead">${st.lead}</p>
        <div><span class="aw-status ${st.cls}">${esc(st.label)}</span></div>
        ${userbar}
        <p id="awMsg" class="aw-msg${state.err ? ' err' : ''}" role="status" aria-live="polite">${esc(state.msg)}</p>
      </div>
      ${catsHtml ? `<div class="aw-cats">${catsHtml}</div>` : `<div class="aw-empty">Todavía no hay categorías cargadas.</div>`}
      <p class="aw-foot">Los Coci Awards · voto anónimo · <a href="/">Volver al ranking</a></p>
    `;
    root.setAttribute('aria-busy', 'false');
  }

  function renderCategory(cat, idx, open, revealed, logged) {
    const noms = (state.nomineesByCat.get(String(cat.id)) || []).slice();
    const my = state.myVotes.get(String(cat.id));
    const totalVotes = noms.reduce((a, n) => a + (Number(n.votes) || 0), 0);
    let ordered = noms;
    if (revealed) ordered = noms.slice().sort((a, b) => (Number(b.votes) || 0) - (Number(a.votes) || 0) || (a.sort || 0) - (b.sort || 0));
    const winnerId = revealed && ordered.length ? String(ordered[0].id) : null;

    const cards = ordered.map(n => {
      const picked = my && String(my) === String(n.id);
      const isWinner = winnerId && String(n.id) === winnerId;
      const canVote = open && !state.busyCat;
      const votes = Number(n.votes) || 0;
      const pct = revealed && totalVotes > 0 ? (votes / totalVotes * 100) : 0;
      const pctLabel = revealed ? (totalVotes > 0 ? `${pct.toFixed(pct >= 10 || pct === 0 ? 0 : 1)}%` : '0%') : '';

      let action = '';
      if (open) {
        if (picked) action = `<div class="aw-nom-actions"><span class="aw-picked-badge">Tu voto</span></div>`;
        else action = `<div class="aw-nom-actions"><button type="button" class="aw-vote-btn" data-vote="${esc(n.id)}" data-cat="${esc(cat.id)}" ${!canVote ? 'disabled' : ''}>${logged ? 'Votar' : 'Iniciar sesión para votar'}</button></div>`;
      }

      let result = '';
      if (revealed) {
        result = `<div class="aw-result" aria-label="${votes} votos">
          <div class="aw-result-top"><span>${votes === 1 ? '1 voto' : `${nf(votes)} votos`}</span><b>${pctLabel}</b></div>
          <div class="aw-bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, pct)).toFixed(2)}%"></i></div>
        </div>`;
      }

      return `<article class="aw-nom ${picked ? 'picked' : ''} ${isWinner ? 'winner' : ''} ${open ? 'can-vote' : ''}" data-nominee="${esc(n.id)}">
        ${isWinner ? '<span class="aw-winner-badge">Ganador</span>' : ''}
        ${nomineeInner(cat, n)}
        ${action}
        ${result}
      </article>`;
    }).join('');

    const sub = revealed ? `<p class="aw-cat-sub">Total: ${nf(totalVotes)} ${totalVotes === 1 ? 'voto' : 'votos'} · voto anónimo</p>`
      : (open ? `<p class="aw-cat-sub">${my ? 'Ya votaste en esta categoría. Podés cambiar tu voto.' : 'Elegí un nominado.'}</p>` : '');

    return `<section class="aw-cat kind-${esc(cat.kind || 'person')}" id="cat-${esc(cat.id)}">
      <div class="aw-cat-head">
        <span class="aw-cat-num">${idx + 1}</span>
        <h2>${esc(cat.name)}</h2>
        <span class="aw-cat-kind">${esc(catKindLabel(cat.kind))}</span>
        ${sub}
      </div>
      <div class="aw-noms">${cards || '<div class="aw-empty">Sin nominados cargados.</div>'}</div>
    </section>`;
  }

  async function castVote(categoryId, nomineeId) {
    if (state.busyCat) return;
    if (!window.sess || !window.sess.token) {
      goLogin(location.pathname + location.search);
      return;
    }
    const ed = state.edition;
    if (!ed || ed.status !== 'open') { setMsg('La votación no está abierta.', true); return; }

    state.busyCat = String(categoryId);
    setMsg('Guardando tu voto…');
    render();
    try {
      const r = await rpc('cast_award_vote', {
        p_session_token: window.sess.token,
        p_category_id: categoryId,
        p_nominee_id: nomineeId,
      });
      if (r && r.ok) {
        state.myVotes.set(String(categoryId), String(nomineeId));
        state.busyCat = null;
        setMsg('Voto guardado. Podés cambiarlo mientras la votación siga abierta.');
        render();
        const card = root.querySelector(`[data-nominee="${CSS.escape(String(nomineeId))}"]`);
        if (card) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } else {
        state.busyCat = null;
        const reason = (r && r.reason) || 'error';
        if (reason === 'no_session') { goLogin(location.pathname + location.search); return; }
        setMsg(MSG[reason] || 'No se pudo guardar el voto.', true);
        render();
      }
    } catch (e) {
      console.error('cast_award_vote', e);
      state.busyCat = null;
      setMsg(MSG.network, true);
      render();
    }
  }

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-vote]');
    if (!btn) return;
    const nomineeId = btn.getAttribute('data-vote');
    const categoryId = btn.getAttribute('data-cat');
    if (!nomineeId || !categoryId) return;
    if (!window.sess || !window.sess.token) { goLogin(location.pathname + location.search); return; }
    castVote(categoryId, nomineeId);
  });

  async function load() {
    root.setAttribute('aria-busy', 'true');
    try {
      const data = await rpc('get_awards_public', { p_slug: null });
      if (!data || data.ok === false) {
        root.innerHTML = `<div class="aw-empty">No se pudieron cargar los premios. <button type="button" class="btn" id="awRetry">Reintentar</button></div>`;
        const retry = document.getElementById('awRetry');
        if (retry) retry.addEventListener('click', load);
        root.setAttribute('aria-busy', 'false');
        return;
      }

      state.edition = data.edition || null;
      state.categories = Array.isArray(data.categories) ? data.categories : [];
      const nominees = Array.isArray(data.nominees) ? data.nominees : [];
      state.nomineesByCat = new Map();
      for (const n of nominees) {
        const k = String(n.category_id);
        if (!state.nomineesByCat.has(k)) state.nomineesByCat.set(k, []);
        state.nomineesByCat.get(k).push(n);
      }
      for (const [k, list] of state.nomineesByCat) {
        list.sort((a, b) => (a.sort || 0) - (b.sort || 0));
        state.nomineesByCat.set(k, list);
      }

      await loadUsers();

      state.myVotes = new Map();
      if (state.edition && window.sess && window.sess.token) {
        await ensureSession();
        if (window.sess && window.sess.token) {
          const mine = await rpc('get_my_award_votes', {
            p_session_token: window.sess.token,
            p_edition_id: state.edition.id,
          });
          if (mine && mine.ok && Array.isArray(mine.votes)) {
            mine.votes.forEach(v => { if (v && v.category_id && v.nominee_id) state.myVotes.set(String(v.category_id), String(v.nominee_id)); });
          }
        }
      }

      render();
    } catch (e) {
      console.error('Coci Awards load', e);
      root.innerHTML = `<div class="aw-empty">No se pudieron cargar los premios. <button type="button" class="btn" id="awRetry">Reintentar</button></div>`;
      const retry = document.getElementById('awRetry');
      if (retry) retry.addEventListener('click', load);
      root.setAttribute('aria-busy', 'false');
    }
  }

  load();
})();
