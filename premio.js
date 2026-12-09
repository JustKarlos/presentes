/* premio.js — una categoría de Los Coci Awards.
   Los nominados (persona, dupla o clip) se suben a cajas 3D; las placas son
   HTML real encima de cada caja. Debajo queda la ficha accesible con el voto
   explícito, los resultados cuando la edición se revela y la navegación entre
   categorías. */
(() => {
  const root = document.getElementById('awRoot');
  if (!root) return;

  const el = id => document.getElementById(id);
  const stageApi = window.AwardsStage || null;
  const stageEl = el('awStage');

  const state = {
    edition: null,
    categories: [],
    cat: null,
    slugs: new Map(),
    nominees: [],
    users: new Map(),
    items: [],
    selectedId: null,
    votedId: null,
    revealed: false,
    open: false,
    totalVotes: 0,
  };

  let msgTimer = 0;

  /* ---------- helpers ---------- */

  function setMsg(text, kind) {
    const box = el('awMsg');
    if (!box) return;
    box.textContent = text || '';
    box.className = 'aw-msg' + (kind ? ` ${kind}` : '');
    if (msgTimer) clearTimeout(msgTimer);
    if (text && kind === 'ok') {
      msgTimer = setTimeout(() => {
        box.textContent = '';
        box.className = 'aw-msg';
      }, 4200);
    }
  }

  function categoryKey() {
    const params = new URLSearchParams(location.search);
    const direct = params.get('c') || params.get('cat');
    if (direct) return direct.trim();
    const m = location.pathname.match(/\/premios\/([^/]+)\/?$/);
    if (m) {
      try { return decodeURIComponent(m[1]); } catch (_) { return m[1]; }
    }
    return '';
  }

  function userOf(id) {
    if (!id) return null;
    return state.users.get(String(id)) || null;
  }

  function displayName(u, fallback) {
    if (!u) return fallback || 'Nominado';
    return String(u.display_name || u.username || fallback || 'Nominado');
  }

  function userAvatar(u, size) {
    if (u) return avatarF(u, size);
    return avatar({ username: '?' }, size);
  }

  function safeAvatar(u, size) {
    try { return userAvatar(u, size); } catch (_) { return avatar(u || {}, size); }
  }

  function mediaItem(n, cat) {
    const url = Awards.safeUrl(n.link_url);
    const image = Awards.safeUrl(n.image_url);
    const thumb = image || Awards.mediaThumb(url);
    const label = String(n.label || '').trim() || 'Clip de la comunidad';
    return {
      id: n.id,
      kind: 'media',
      label,
      name: label,
      nameHtml: esc(label),
      sub: 'Clip / momento',
      avatarHtml: thumb
        ? `<img class="aw-plq-thumb" src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
        : '<span class="aw-plq-media" aria-hidden="true">▶</span>',
      thumb,
      link: url,
      sort: Number(n.sort) || 0,
    };
  }

  function personItem(n) {
    const u = userOf(n.user_id);
    const label = displayName(u, n.label);
    return {
      id: n.id,
      kind: 'person',
      label,
      name: label,
      nameHtml: u ? nameHtml(u) : esc(label),
      sub: u && u.username ? `@${u.username}` : 'Nominado',
      avatarHtml: `<span class="aw-plq-ava-in">${safeAvatar(u, 64)}</span>`,
      link: '',
      sort: Number(n.sort) || 0,
    };
  }

  function pairItem(n) {
    const a = userOf(n.user_a_id);
    const b = userOf(n.user_b_id);
    const nameA = displayName(a, 'Nominado');
    const nameB = displayName(b, 'Nominada');
    const label = `${nameA} + ${nameB}`;
    const nameMarkup = a && b
      ? `${nameHtml(a)}<span class="aw-plus" aria-hidden="true">+</span>${nameHtml(b)}`
      : esc(label);
    const handle = [a && a.username ? `@${a.username}` : '', b && b.username ? `@${b.username}` : '']
      .filter(Boolean).join(' + ');
    return {
      id: n.id,
      kind: 'pair',
      label,
      name: label,
      nameHtml: nameMarkup,
      sub: handle || 'Dupla',
      avatarHtml: `<span class="aw-pair">${safeAvatar(a, 60)}${safeAvatar(b, 60)}</span>`,
      pair: true,
      link: '',
      sort: Number(n.sort) || 0,
    };
  }

  function buildItems() {
    const cat = state.cat;
    const kind = cat.kind;
    const items = state.nominees.map(n => {
      if (kind === 'media') return mediaItem(n, cat);
      if (kind === 'pair' || (n.user_a_id && n.user_b_id)) return pairItem(n);
      return personItem(n);
    });

    state.totalVotes = 0;
    if (state.revealed) {
      let max = 0;
      items.forEach(it => {
        const raw = state.nominees.find(n => String(n.id) === String(it.id));
        const votes = Math.max(0, Number(raw && raw.votes) || 0);
        it.votes = votes;
        state.totalVotes += votes;
        max = Math.max(max, votes);
      });
      items.forEach(it => {
        it.pct = state.totalVotes ? (it.votes / state.totalVotes) * 100 : 0;
        it.result = { votes: it.votes, pct: it.pct, winner: max > 0 && it.votes === max };
      });
      items.sort((x, y) => y.votes - x.votes || x.sort - y.sort || String(x.id).localeCompare(String(y.id)));
    } else {
      items.sort((x, y) => x.sort - y.sort || String(x.id).localeCompare(String(y.id)));
    }
    return items;
  }

  /* ---------- estado de voto ---------- */

  function voteReasonText(reason) {
    const map = {
      no_session: Awards.MSG.no_session,
      not_open: Awards.MSG.not_open,
      invalid_nominee: Awards.MSG.invalid_nominee,
      invalid_category: Awards.MSG.invalid_category,
    };
    return map[reason] || Awards.MSG.network;
  }

  function select(id) {
    const key = id ? String(id) : null;
    if (state.revealed || !state.open) return;
    if (!key) return;
    if (!state.items.some(i => i.id === key)) return;
    if (state.selectedId === key) return;
    state.selectedId = key;
    if (stageApi) stageApi.setSelection(key);
    renderDock();
    syncListSelection();
  }

  function focusPick(id) {
    const card = root.querySelector(`.aw-npick[data-id="${cssEscape(id)}"]`);
    if (card) card.focus({ preventScroll: true });
  }

  function cssEscape(value) {
    const s = String(value);
    if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(s);
    return s.replace(/["\\\]]/g, '\\$&');
  }

  async function confirmVote() {
    const id = state.selectedId;
    if (!id || !state.open) return;
    if (!(window.sess && window.sess.token)) {
      goLogin(location.pathname + location.search);
      return;
    }
    if (state.votedId === id) return;

    const btn = root.querySelector('.aw-confirm');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Guardando…';
    }
    const res = await rpc('cast_award_vote', {
      p_session_token: window.sess.token,
      p_category_id: state.cat.id,
      p_nominee_id: id,
    });
    const item = state.items.find(i => i.id === id);
    if (res && res.ok) {
      state.votedId = id;
      if (stageApi) {
        stageApi.setVoted(id);
        if (typeof stageApi.celebrate === 'function') stageApi.celebrate(id);
      }
      setMsg(`Voto guardado: ${item ? item.name : 'nominado'}. Podés cambiarlo hasta el cierre.`, 'ok');
      renderDock();
      renderList();
      syncPicker();
      const mg = el('awMediaGrid');
      if (mg && !mg.hidden) renderMediaCards(mg);
      focusPick(id);
      return;
    }
    setMsg(voteReasonText(res && res.reason), 'err');
    if (res && res.reason === 'no_session') {
      // La sesión venció: se limpia para que la barra ofrezca volver a entrar.
      try { window.sess = null; localStorage.removeItem('kickSession'); } catch (_) {}
    }
    renderDock();
    if (res && res.reason === 'no_session') {
      const login = root.querySelector('.aw-login');
      if (login) login.focus({ preventScroll: true });
    }
  }

  /* ---------- placas / escenario ---------- */

  function isMediaCat() {
    return !!(state.cat && state.cat.kind === 'media');
  }

  function renderStage() {
    const wrap = el('awStageWrap');
    const media = el('awMediaGrid');
    const picks = el('awPickRow');
    if (!wrap) return;
    if (!state.items.length) {
      wrap.hidden = true;
      if (media) { media.hidden = true; media.innerHTML = ''; }
      if (picks) { picks.hidden = true; picks.innerHTML = ''; }
      return;
    }
    if (isMediaCat()) {
      // Media: tarjetas, sin escena 3D.
      if (stageApi) stageApi.setItems([]);
      wrap.hidden = false;
      const title = el('awStageTitle');
      if (title) title.textContent = state.revealed ? 'Resultados de la categoría' : 'Los nominados';
      if (stageEl) stageEl.style.display = 'none';
      if (picks) { picks.hidden = true; picks.innerHTML = ''; }
      if (media) { media.hidden = false; renderMediaCards(media); }
      return;
    }
    if (stageEl) stageEl.style.display = '';
    if (media) { media.hidden = true; media.innerHTML = ''; }
    wrap.hidden = false;
    if (stageApi) {
      stageApi.setItems(state.items);
      stageApi.setVoted(state.votedId);
      stageApi.setSelection(state.selectedId);
      stageApi.resize();
    } else if (stageEl) {
      stageEl.classList.add('no3d');
    }
    renderPicker();
  }

  function renderPicker() {
    const picks = el('awPickRow');
    if (!picks) return;
    // Rueda/selector: muestra todos los nominados con nombre completo legible.
    // Se usa siempre en persona/dupla; con muchos es clave para elegir.
    if (isMediaCat() || !state.items.length) {
      picks.hidden = true;
      picks.innerHTML = '';
      return;
    }
    const many = state.items.length > 4;
    picks.hidden = false;
    picks.classList.toggle('is-wheel', many);
    const selectable = state.open && !state.revealed;
    picks.innerHTML = `
      <div class="aw-picker-head">
        <span class="aw-picker-title">${many ? 'Elegí tu nominado' : 'Nominados'}</span>
        <span class="aw-picker-hint">${many ? 'Deslizá para ver todos' : ''}</span>
      </div>
      <div class="aw-picker-strip" role="listbox" aria-label="Nominados">
        ${state.items.map((item) => {
          const isSelected = state.selectedId === item.id;
          const isVoted = state.votedId === item.id;
          const isWinner = state.revealed && item.result && item.result.winner;
          const cls = ['aw-pick', isSelected ? 'is-selected' : '', isVoted ? 'is-voted' : '', isWinner ? 'is-winner' : ''].filter(Boolean).join(' ');
          return `<button type="button" role="option" aria-selected="${isSelected ? 'true' : 'false'}" class="${cls}" data-id="${esc(item.id)}">
            <span class="aw-pick-ava${item.pair ? ' is-pair' : ''}">${item.avatarHtml}</span>
            <span class="aw-pick-name">${item.nameHtml || esc(item.label || 'Nominado')}</span>
            ${isVoted ? '<span class="aw-pick-badge">Tu voto</span>' : ''}
            ${isWinner ? '<span class="aw-pick-badge win">Ganador</span>' : ''}
          </button>`;
        }).join('')}
      </div>`;
    picks.querySelectorAll('.aw-pick').forEach(btn => {
      btn.addEventListener('click', () => select(btn.getAttribute('data-id')));
    });
    syncPicker();
  }

  function syncPicker() {
    const picks = el('awPickRow');
    if (!picks || picks.hidden) return;
    picks.querySelectorAll('.aw-pick').forEach(btn => {
      const id = btn.getAttribute('data-id');
      const on = id === state.selectedId;
      const isVoted = state.votedId === id;
      const isWinner = state.revealed && state.items.find(i => i.id === id)?.result?.winner;
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      let badge = btn.querySelector('.aw-pick-badge:not(.win)');
      if (isVoted) {
        if (!badge) { badge = document.createElement('span'); badge.className = 'aw-pick-badge'; badge.textContent = 'Tu voto'; btn.appendChild(badge); }
      } else if (badge) { badge.remove(); }
      // scroll selected into view in wheel mode
      if (on && picks.classList.contains('is-wheel')) {
        const strip = picks.querySelector('.aw-picker-strip');
        if (strip) {
          const r = btn.getBoundingClientRect();
          const sr = strip.getBoundingClientRect();
          if (r.left < sr.left || r.right > sr.right) {
            btn.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
          }
        }
      }
    });
  }

  function renderMediaCards(container) {
    const revealed = state.revealed;
    const selectable = state.open && !revealed;
    container.innerHTML = state.items.map((item, index) => {
      const rank = revealed ? index + 1 : 0;
      const isVoted = state.votedId === item.id;
      const isSelected = state.selectedId === item.id;
      const isWinner = revealed && item.result && item.result.winner;
      const thumb = item.thumb
        ? `<img class="aw-mcard-img" src="${esc(item.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
        : `<div class="aw-mcard-fallback" aria-hidden="true"><span class="aw-mcard-play">▶</span></div>`;
      const media = item.link
        ? `<a class="aw-mcard-media" href="${esc(item.link)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir ${esc(item.label)}">${thumb}<span class="aw-mcard-open">Ver clip ↗</span></a>`
        : `<div class="aw-mcard-media">${thumb}</div>`;
      const score = revealed
        ? `<div class="aw-mcard-result" aria-label="${nf(item.votes)} votos, ${Awards.pctLabel(item.pct)}">
             <div class="aw-mcard-result-top"><span>${nf(item.votes)} ${item.votes === 1 ? 'voto' : 'votos'}</span><b>${esc(Awards.pctLabel(item.pct))}</b></div>
             <span class="aw-nbar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, item.pct)).toFixed(2)}%"></i></span>
           </div>`
        : '';
      const action = selectable
        ? `<button type="button" class="aw-mcard-pick${isSelected ? ' is-selected' : ''}" data-id="${esc(item.id)}" aria-pressed="${isSelected ? 'true' : 'false'}">${isVoted ? 'Tu voto' : isSelected ? 'Elegido' : 'Elegir este'}</button>`
        : (isVoted ? '<span class="aw-nvoted">Tu voto</span>' : '');
      const cls = ['aw-mcard', isWinner ? 'is-winner' : '', isVoted ? 'is-voted' : '', isSelected && selectable ? 'is-selected' : ''].filter(Boolean).join(' ');
      return `<article class="${cls}" data-id="${esc(item.id)}">
        ${isWinner ? '<span class="aw-winner-tag">Ganador</span>' : ''}
        ${revealed ? `<span class="aw-mcard-rank">#${rank}</span>` : ''}
        ${media}
        <div class="aw-mcard-body">
          <h3 class="aw-mcard-title">${esc(item.label)}</h3>
          <p class="aw-mcard-sub">${item.link ? 'Clip / momento de la comunidad' : 'Momento de la comunidad'}</p>
          ${score}
          <div class="aw-mcard-actions">${action}${item.link ? `<a class="aw-nlink" href="${esc(item.link)}" target="_blank" rel="noopener noreferrer">Abrir enlace<span aria-hidden="true"> ↗</span></a>` : ''}</div>
        </div>
      </article>`;
    }).join('');

    container.querySelectorAll('.aw-mcard-pick').forEach(btn => {
      btn.addEventListener('click', () => select(btn.getAttribute('data-id')));
    });
    syncMediaSelection();
  }

  function syncMediaSelection() {
    const media = el('awMediaGrid');
    if (!media || media.hidden) return;
    media.querySelectorAll('.aw-mcard').forEach(card => {
      const id = card.getAttribute('data-id');
      const on = id === state.selectedId;
      const selectable = state.open && !state.revealed;
      card.classList.toggle('is-selected', on && selectable);
      const btn = card.querySelector('.aw-mcard-pick');
      if (btn) {
        btn.classList.toggle('is-selected', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (state.votedId !== id) btn.textContent = on ? 'Elegido' : 'Elegir este';
      }
    });
  }

  function stageSelect(event) {
    const id = event && event.detail ? event.detail.id : null;
    if (id) select(id);
  }

  /* ---------- dock ---------- */

  function itemName(id) {
    const item = state.items.find(i => i.id === id);
    return item ? item.name : '';
  }

  function renderDock() {
    const dock = el('awDock');
    if (!dock) return;
    if (!state.items.length) {
      dock.innerHTML = '';
      return;
    }

    if (state.revealed) {
      const winners = state.items.filter(i => i.result && i.result.winner);
      const lead = winners.length === 1
        ? `<b class="aw-dock-name">${esc(winners[0].name)}</b><span>${Awards.pctLabel(winners[0].pct)} de los votos</span>`
        : winners.length > 1
          ? `<b class="aw-dock-name">Empate</b><span>${winners.map(w => esc(w.name)).join(' · ')}</span>`
          : '<b class="aw-dock-name">Sin votos</b><span>Esta categoría no recibió votos.</span>';
      dock.innerHTML = `<div class="aw-dock-in">
        <div class="aw-dock-copy"><span class="aw-dock-kicker">${winners.length > 1 ? 'Empate en el primer puesto' : 'Ganador de la categoría'}</span><span class="aw-dock-line">${lead}</span></div>
        <p class="aw-dock-note">${esc(Awards.statusInfo(state.edition.status).catLead)}</p>
      </div>`;
      return;
    }

    if (!state.open) {
      const st = Awards.statusInfo(state.edition.status);
      dock.innerHTML = `<div class="aw-dock-in">
        <div class="aw-dock-copy"><span class="aw-dock-kicker">${esc(st.label)}</span><span class="aw-dock-line">${esc(st.catLead)}</span></div>
      </div>`;
      return;
    }

    if (!(window.sess && window.sess.token)) {
      const next = location.pathname + location.search;
      const picked = state.selectedId ? itemName(state.selectedId) : '';
      dock.innerHTML = `<div class="aw-dock-in">
        <div class="aw-dock-copy">
          <span class="aw-dock-kicker">${picked ? 'Vas a votar por' : 'Votá a ciegas'}</span>
          <span class="aw-dock-line">${picked ? `<b class="aw-dock-name">${esc(picked)}</b> · ` : ''}Iniciá sesión con Kick para ${picked ? 'confirmar tu voto' : 'elegir tu nominado'}.</span>
        </div>
        <a class="btn aw-login" href="${loginHref()}" data-login="${esc(next)}">Iniciar sesión con Kick</a>
      </div>`;
      return;
    }

    if (!state.selectedId) {
      const hint = isMediaCat() ? 'Elegí una tarjeta para seleccionar tu nominado.' : 'Tocá una caja para elegir tu nominado.';
      dock.innerHTML = `<div class="aw-dock-in">
        <div class="aw-dock-copy"><span class="aw-dock-kicker">Tu elección</span><span class="aw-dock-line">${hint}</span></div>
      </div>`;
      return;
    }

    const isVoted = state.votedId === state.selectedId;
    const name = esc(itemName(state.selectedId));
    dock.innerHTML = `<div class="aw-dock-in">
      <div class="aw-dock-copy">
        <span class="aw-dock-kicker">${isVoted ? 'Tu voto actual' : 'Vas a votar por'}</span>
        <b class="aw-dock-name">${name}</b>
      </div>
      <div class="aw-dock-actions">
        ${isVoted
          ? '<span class="aw-dock-done">✓ Voto guardado</span><span class="aw-dock-note">Elegí otra caja si querés cambiarlo.</span>'
          : `<button type="button" class="btn aw-confirm">${state.votedId ? 'Cambiar mi voto' : 'Confirmar voto'}</button>`}
        ${state.votedId && !isVoted ? '<span class="aw-dock-note">Tu voto anterior se reemplaza.</span>' : ''}
      </div>
    </div>`;

    const btn = dock.querySelector('.aw-confirm');
    if (btn) btn.addEventListener('click', confirmVote);
  }

  /* ---------- ficha ---------- */

  function resultBar(item) {
    if (!item.result) return '';
    return `<span class="aw-nbar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, item.result.pct)).toFixed(2)}%"></i></span>`;
  }

  function renderList() {
    const list = el('awNomList');
    if (!list) return;
    const revealed = state.revealed;

    list.innerHTML = state.items.map((item, index) => {
      const rank = revealed ? index + 1 : 0;
      const isVoted = state.votedId === item.id;
      const selectable = state.open && !revealed;
      const action = selectable
        ? `<button type="button" class="aw-npick${item.id === state.selectedId ? ' is-selected' : ''}" data-id="${esc(item.id)}" aria-pressed="${item.id === state.selectedId ? 'true' : 'false'}">
             ${isVoted ? 'Tu voto' : item.id === state.selectedId ? 'Elegido' : 'Elegir'}
           </button>`
        : isVoted
          ? '<span class="aw-nvoted">Tu voto</span>'
          : '';
      const link = item.link
        ? `<a class="aw-nlink" href="${esc(item.link)}" target="_blank" rel="noopener noreferrer">Ver clip<span aria-hidden="true"> ↗</span></a>`
        : '';
      const score = revealed
        ? `<span class="aw-nscore"><b>${esc(Awards.pctLabel(item.pct))}</b><span>${nf(item.votes)} ${item.votes === 1 ? 'voto' : 'votos'}</span></span>`
        : '';
      const cls = [
        'aw-nrow',
        revealed && item.result && item.result.winner ? 'is-winner' : '',
        isVoted ? 'is-voted' : '',
        item.id === state.selectedId && selectable ? 'is-selected' : '',
      ].filter(Boolean).join(' ');

      return `<li class="${cls}" data-id="${esc(item.id)}">
        ${revealed ? `<span class="aw-nrank${item.result && item.result.winner ? ' gold' : ''}" aria-label="Puesto ${rank}">${rank}</span>` : '<span class="aw-nrank aw-nrank-dot" aria-hidden="true">•</span>'}
        <span class="aw-nava${item.pair ? ' is-pair' : ''}${item.kind === 'media' ? ' is-media' : ''}">${item.avatarHtml}</span>
        <span class="aw-nbody">
          <span class="aw-nname">${item.nameHtml}</span>
          <span class="aw-nsub">${esc(item.sub)}</span>
          ${resultBar(item)}
        </span>
        <span class="aw-ntail">
          ${score}
          ${link}
          ${action}
        </span>
      </li>`;
    }).join('');

    list.querySelectorAll('.aw-npick').forEach(btn => {
      btn.addEventListener('click', () => select(btn.getAttribute('data-id')));
    });
  }

  /* Mantiene la ficha en sincronía al elegir sin destruir el botón enfocado. */
  function syncListSelection() {
    const list = el('awNomList');
    if (!list) return;
    list.querySelectorAll('.aw-nrow').forEach(row => {
      const id = row.getAttribute('data-id');
      const on = id === state.selectedId;
      row.classList.toggle('is-selected', on);
      const btn = row.querySelector('.aw-npick');
      if (btn) {
        btn.classList.toggle('is-selected', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (state.votedId !== id) btn.textContent = on ? 'Elegido' : 'Elegir';
      }
    });
    syncMediaSelection();
    syncPicker();
  }

  /* ---------- cabecera y navegación ---------- */

  function renderHead() {
    const cat = state.cat;
    const ed = state.edition;
    const st = Awards.statusInfo(ed.status);
    const status = el('awStatus');
    if (status) {
      status.textContent = st.label;
      status.className = `aw-status ${st.cls}`;
    }
    const crumb = el('awCrumbCat');
    if (crumb) crumb.textContent = cat.name;
    const kicker = el('awKicker');
    if (kicker) kicker.textContent = ed.title || 'Los Coci Awards';
    const name = el('awCatName');
    if (name) name.textContent = cat.name;
    const lead = el('awLead');
    if (lead) {
      if (state.open && cat.kind !== 'media') lead.textContent = 'Elegí una caja y confirmá tu voto. Podés cambiarlo mientras la votación siga abierta.';
      else if (state.open && cat.kind === 'media') lead.textContent = 'Elegí un nominado y confirmá tu voto. Podés cambiarlo mientras la votación siga abierta.';
      else lead.textContent = st.catLead;
    }
    const kind = el('awKind');
    if (kind) kind.textContent = Awards.catKindLabel(cat.kind);
    const votes = el('awVotes');
    if (votes) {
      if (state.revealed && state.totalVotes) {
        votes.hidden = false;
        votes.textContent = `${nf(state.totalVotes)} ${state.totalVotes === 1 ? 'voto total' : 'votos totales'}`;
      } else {
        votes.hidden = true;
        votes.textContent = '';
      }
    }

    const title = `${cat.name} · ${ed.title || 'Los Coci Awards'}`;
    document.title = title;
    const setMeta = (sel, attr, value) => {
      const node = document.querySelector(sel);
      if (node) node.setAttribute(attr, value);
    };
    const desc = state.revealed
      ? `Resultados de ${cat.name} en ${ed.title || 'Los Coci Awards'}.`
      : `Nominados y votación de ${cat.name} en ${ed.title || 'Los Coci Awards'}.`;
    setMeta('meta[name="description"]', 'content', desc);
    setMeta('meta[property="og:description"]', 'content', desc);
    setMeta('meta[property="og:title"]', 'content', title);
    const slug = state.slugs.get(String(cat.id));
    if (slug) setMeta('link[rel="canonical"]', 'href', `https://presentescoci.vercel.app/premios/${encodeURIComponent(slug)}`);

    const sid = el('awStageTitle');
    if (sid) sid.textContent = state.revealed ? 'Resultados de la categoría' : 'Los nominados';
  }

  function renderCatNav() {
    const nav = el('awCatNav');
    if (!nav || state.categories.length < 2) return;
    const index = state.categories.findIndex(c => String(c.id) === String(state.cat.id));
    if (index < 0) return;
    const prev = state.categories[(index - 1 + state.categories.length) % state.categories.length];
    const next = state.categories[(index + 1) % state.categories.length];
    const setLink = (nodeId, nameId, cat) => {
      const a = el(nodeId);
      const label = el(nameId);
      if (!a) return;
      const slug = state.slugs.get(String(cat.id)) || String(cat.id);
      a.href = Awards.pageHref(slug, state.edition);
      if (label) label.textContent = cat.name;
    };
    setLink('awPrev', 'awPrevName', prev);
    setLink('awNext', 'awNextName', next);
    nav.hidden = false;
  }

  /* ---------- estados ---------- */

  function renderLoadingError(text, withRetry) {
    root.innerHTML = `<div class="aw-empty panel aw-empty-panel">
      <h1 class="aw-catname">No encontré esta categoría</h1>
      <p>${esc(text || 'La categoría no existe o ya no está disponible.')}</p>
      <div class="aw-empty-actions">
        <a class="btn" href="/premios">Ver el programa</a>
        ${withRetry ? '<button type="button" class="btn secondary" id="awRetry">Reintentar</button>' : ''}
      </div>
    </div>`;
    root.setAttribute('aria-busy', 'false');
    const retry = el('awRetry');
    if (retry) retry.addEventListener('click', load);
  }

  function renderEmptyNominees() {
    const wrap = el('awStageWrap');
    const detail = el('awDetail');
    const media = el('awMediaGrid');
    const picks = el('awPickRow');
    if (wrap) wrap.hidden = true;
    if (media) { media.hidden = true; media.innerHTML = ''; }
    if (picks) { picks.hidden = true; picks.innerHTML = ''; }
    const text = state.open
      ? 'Todavía no hay nominados en esta categoría. Volvé pronto.'
      : Awards.statusInfo(state.edition.status).catLead;
    if (detail) {
      detail.hidden = false;
      const title = el('awNomTitle');
      if (title) title.textContent = 'Nominados';
      const list = el('awNomList');
      if (list) list.innerHTML = `<li class="aw-empty">${esc(text)}</li>`;
    }
    const dock = el('awDock');
    if (dock) dock.innerHTML = '';
    setMsg('', '');
  }

  /* ---------- celebración (revelación) ---------- */

  let fireworksDone = false;
  function launchRevealFireworks() {
    if (fireworksDone) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (typeof document.body.animate !== 'function') return;
    fireworksDone = true;

    let root = document.getElementById('awFireworks');
    if (!root) {
      root = document.createElement('div');
      root.id = 'awFireworks';
      root.setAttribute('aria-hidden', 'true');
      document.body.appendChild(root);
    }

    const colors = ['#ffc21a', '#ff9a1f', '#ffe58a', '#7fe044', '#53c22a', '#fff3c4'];
    const targets = [];

    // Ganador en tarjetas media / ficha
    document.querySelectorAll('.aw-mcard.is-winner, .aw-nrow.is-winner').forEach(el => targets.push(el));
    // Escenario 3D
    const stage = document.getElementById('awStage');
    if (stage && stage.offsetParent !== null) targets.push(stage);
    // Fallback: panel
    if (!targets.length) {
      const wrap = document.getElementById('awStageWrap');
      if (wrap && !wrap.hidden) targets.push(wrap);
    }

    function origin() {
      const pool = targets.length ? targets : [document.body];
      const pick = pool[Math.floor(Math.random() * pool.length)];
      const r = pick.getBoundingClientRect();
      const cx = r.left + r.width * (0.2 + Math.random() * 0.6);
      const cy = r.top + Math.max(40, r.height * (0.15 + Math.random() * 0.35));
      return { cx, cy };
    }

    function burst() {
      const { cx, cy } = origin();
      const count = 26;
      for (let i = 0; i < count; i++) {
        const p = document.createElement('span');
        p.className = 'aw-spark';
        const size = 5 + Math.random() * 7;
        p.style.width = size + 'px';
        p.style.height = size + 'px';
        p.style.left = cx + 'px';
        p.style.top = cy + 'px';
        p.style.background = colors[(Math.random() * colors.length) | 0];
        root.appendChild(p);

        const angle = Math.random() * Math.PI * 2;
        const dist = 55 + Math.random() * 150;
        const dx = Math.cos(angle) * dist;
        const dy = Math.sin(angle) * dist + 50;
        const dur = 750 + Math.random() * 650;
        const anim = p.animate([
          { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.2)`, opacity: 0 }
        ], { duration: dur, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
        anim.onfinish = () => p.remove();
      }
    }

    // ráfaga inicial + repeticiones suaves
    burst();
    setTimeout(burst, 380);
    setTimeout(burst, 820);
    setTimeout(burst, 1350);
  }

  /* ---------- carga ---------- */

  async function load() {
    root.classList.add('is-loading');
    root.setAttribute('aria-busy', 'true');
    const key = categoryKey();

    const data = await Awards.fetchAwards(new URLSearchParams(location.search).get('e'));
    if (!data.ok) return renderLoadingError('No pude conectar con los premios.', true);
    if (!data.edition) return renderLoadingError('Todavía no hay una edición activa de Los Coci Awards.', false);

    state.edition = data.edition;
    state.categories = data.categories;
    state.slugs = Awards.slugMap(state.categories);
    const cat = Awards.findCategory(state.categories, key, state.slugs);
    if (!cat) {
      return renderLoadingError(key ? 'Esa categoría no está en el programa de esta edición.' : 'Elegí una categoría desde el programa.', false);
    }
    state.cat = cat;
    state.open = state.edition.status === 'open';
    state.revealed = state.edition.status === 'revealed';

    const byCat = Awards.groupNominees(data.nominees);
    state.nominees = byCat.get(String(cat.id)) || [];

    try { if (!window.COS || !window.COS.size) await loadCosmetics(); } catch (_) {}

    state.users = state.nominees.length ? await Awards.loadUsers(state.nominees) : new Map();
    const myVotes = (state.open || state.revealed) ? await Awards.loadMyVotes(state.edition) : new Map();
    const mine = myVotes.get(String(cat.id)) || null;

    state.items = buildItems();
    const interaction = state.open && !state.revealed;
    state.items.forEach(it => { it.interactive = interaction; });
    state.votedId = mine && state.items.some(i => i.id === String(mine)) ? String(mine) : null;
    state.selectedId = state.votedId;

    renderHead();
    renderCatNav();
    root.classList.remove('is-loading');

    if (!state.items.length) {
      renderEmptyNominees();
      root.setAttribute('aria-busy', 'false');
      return;
    }

    const detail = el('awDetail');
    if (detail) detail.hidden = false;
    const title = el('awNomTitle');
    if (title) title.textContent = state.revealed ? 'Resultados' : 'Ficha de nominados';

    renderStage();
    renderDock();
    renderList();
    setMsg('', '');
    if (state.revealed) launchRevealFireworks();
    root.setAttribute('aria-busy', 'false');
  }

  if (stageEl) stageEl.addEventListener('aw:select', stageSelect);
  load();
})();
