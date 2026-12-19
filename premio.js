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
    const info = Awards.mediaInfo ? Awards.mediaInfo(url) : { type: url ? 'link' : 'none', openUrl: url, embedUrl: '', thumb: Awards.mediaThumb(url), label: '' };
    const thumb = image || info.thumb || Awards.mediaThumb(url);
    const label = String(n.label || '').trim() || 'Clip de la comunidad';
    const provider = info.type === 'youtube' ? 'YouTube' : (info.type === 'kick' ? 'Kick' : (hostLabel(url) || ''));
    return {
      id: n.id,
      kind: 'media',
      label,
      name: label,
      nameHtml: esc(label),
      sub: provider ? `Clip · ${provider}` : 'Clip / momento',
      avatarHtml: thumb
        ? `<img class="aw-plq-thumb" src="${esc(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
        : '<span class="aw-plq-media" aria-hidden="true">▶</span>',
      thumb,
      link: info.openUrl || url,
      media: info,
      sort: Number(n.sort) || 0,
    };
  }

  function avatarFromUrl(url, label, size) {
    const safe = Awards.safeUrl(url);
    const alt = esc(label || 'Nominado');
    if (safe) {
      return `<img class="av" src="${esc(safe)}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer" style="width:${size}px;height:${size}px;object-fit:cover;border-radius:50%">`;
    }
    return avatar({ username: label || '?' }, size);
  }

  function hostLabel(url) {
    try { return new URL(url).hostname.replace(/^www\./,''); } catch (_) { return ''; }
  }

  function personItem(n) {
    const u = userOf(n.user_id);
    const manual = !u;
    const label = manual ? (String(n.label || '').trim() || 'Nominado') : displayName(u, n.label);
    const link = Awards.safeUrl(n.link_url);
    // Sin marco (ahorra espacio); la pintura del nombre sí se muestra.
    const avatarHtml = manual
      ? `<span class="aw-plq-ava-in">${avatarFromUrl(n.image_url, label, 64)}</span>`
      : `<span class="aw-plq-ava-in">${avatar(u, 64)}</span>`;
    let sub = 'Nominado';
    if (u && u.username) sub = `@${u.username}`;
    else if (link) sub = hostLabel(link) || 'Perfil';
    return {
      id: n.id,
      kind: 'person',
      label,
      name: label,
      nameHtml: u ? nameHtml(u) : esc(label),
      sub,
      avatarHtml,
      link,
      sort: Number(n.sort) || 0,
    };
  }

  function pairItem(n) {
    const a = userOf(n.user_a_id);
    const b = userOf(n.user_b_id);
    // Dupla manual (sin usuarios en DB)
    if (!a && !b) {
      const label = String(n.label || '').trim() || 'Dupla nominada';
      const link = Awards.safeUrl(n.link_url);
      const img = Awards.safeUrl(n.image_url);
      return {
        id: n.id,
        kind: 'pair',
        label,
        name: label,
        nameHtml: esc(label),
        sub: link ? (hostLabel(link) || 'Dupla') : 'Dupla',
        avatarHtml: img
          ? `<span class="aw-pair"><span class="aw-plq-ava-in">${avatarFromUrl(img, label, 64)}</span></span>`
          : `<span class="aw-pair"><span class="aw-plq-ava-in">${avatar({username:label}, 58)}</span></span>`,
        pair: true,
        link,
        sort: Number(n.sort) || 0,
      };
    }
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
      // Sin marcos (ahorran espacio); se mantiene la pintura de nombres.
      avatarHtml: `<span class="aw-pair">${a ? avatar(a, 60) : safeAvatar(a, 60)}${b ? avatar(b, 60) : safeAvatar(b, 60)}</span>`,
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
    syncPicker();
    const mg = el('awMediaGrid');
    if (mg && !mg.hidden) renderMediaCards(mg);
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
      syncStageNav();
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
    syncStageNav();
  }

  function syncStageNav() {
    const prev = el('awStagePrev');
    const next = el('awStageNext');
    const show = !isMediaCat() && state.items.length > 1 && !state.revealed && state.open;
    [prev, next].forEach(btn => {
      if (!btn) return;
      btn.hidden = !show;
      btn.disabled = !show;
    });
  }

  function stepSelection(dir) {
    if (isMediaCat() || state.revealed || !state.open || state.items.length < 2) return;
    const ids = state.items.map(i => i.id);
    let idx = ids.indexOf(state.selectedId);
    if (idx === -1) idx = dir > 0 ? -1 : 0;
    const next = (idx + dir + ids.length) % ids.length;
    select(ids[next]);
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
    // En revelado (podio 3D) no mostramos la tira extra para ahorrar altura.
    if (state.revealed) {
      picks.hidden = true;
      picks.innerHTML = '';
      return;
    }
    const many = state.items.length > 4;
    picks.hidden = false;
    picks.classList.toggle('is-wheel', many);
    const title = state.revealed ? 'Resultados finales' : (many ? 'Elegí tu nominado' : 'Nominados');
    const hint = state.revealed ? 'Posiciones y porcentajes' : (many ? 'Deslizá para ver todos' : '');
    picks.innerHTML = `
      <div class="aw-picker-head">
        <span class="aw-picker-title">${title}</span>
        <span class="aw-picker-hint">${hint}</span>
      </div>
      <div class="aw-picker-strip" role="listbox" aria-label="Nominados">
        ${state.items.map((item) => {
          const isSelected = !state.revealed && state.selectedId === item.id;
          const isVoted = state.votedId === item.id;
          const isWinner = state.revealed && item.result && item.result.winner;
          const cls = ['aw-pick', isSelected ? 'is-selected' : '', isVoted ? 'is-voted' : '', isWinner ? 'is-winner' : ''].filter(Boolean).join(' ');
          // Nombre limpio para legibilidad; el efecto original se muestra en el spotlight del dock.
          return `<button type="button" role="option" aria-selected="${isSelected ? 'true' : 'false'}" class="${cls}" data-id="${esc(item.id)}">
            <span class="aw-pick-ava${item.pair ? ' is-pair' : ''}">${item.avatarHtml}</span>
            <span class="aw-pick-name">${esc(item.label || 'Nominado')}</span>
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
      const on = !state.revealed && id === state.selectedId;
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
      const canPlay = !!(item.media && (item.media.type === 'youtube' || item.media.type === 'kick'));
      const thumb = item.thumb
        ? `<img class="aw-mcard-img" src="${esc(item.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
        : `<div class="aw-mcard-fallback" aria-hidden="true"><span class="aw-mcard-play">▶</span></div>`;
      let media;
      if (canPlay) {
        const label = item.media.type === 'kick' ? 'Reproducir clip de Kick' : 'Reproducir video';
        media = `<button type="button" class="aw-mcard-media aw-mcard-playbtn" data-play="${esc(item.id)}" aria-label="${esc(label)}: ${esc(item.label)}">${thumb}<span class="aw-mcard-open">Ver acá <span aria-hidden="true">▶</span></span></button>`;
      } else if (item.link) {
        media = `<a class="aw-mcard-media" href="${esc(item.link)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir ${esc(item.label)}">${thumb}<span class="aw-mcard-open">Abrir enlace ↗</span></a>`;
      } else {
        media = `<div class="aw-mcard-media">${thumb}</div>`;
      }
      const score = revealed
        ? `<div class="aw-mcard-result" aria-label="${nf(item.votes)} votos, ${Awards.pctLabel(item.pct)}">
             <div class="aw-mcard-result-top"><span>${nf(item.votes)} ${item.votes === 1 ? 'voto' : 'votos'}</span><b>${esc(Awards.pctLabel(item.pct))}</b></div>
             <span class="aw-nbar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, item.pct)).toFixed(2)}%"></i></span>
           </div>`
        : '';
      const action = selectable
        ? `<button type="button" class="aw-mcard-pick${isSelected ? ' is-selected' : ''}" data-id="${esc(item.id)}" aria-pressed="${isSelected ? 'true' : 'false'}">${isVoted ? 'Tu voto' : isSelected ? 'Elegido' : 'Elegir este'}</button>`
        : (isVoted ? '<span class="aw-nvoted">Tu voto</span>' : '');
      const openLink = item.link
        ? `<a class="aw-nlink" href="${esc(item.link)}" target="_blank" rel="noopener noreferrer">${canPlay ? `Abrir en ${esc((item.media && item.media.label) || 'sitio')}` : 'Abrir enlace'}<span aria-hidden="true"> ↗</span></a>`
        : '';
      const cls = ['aw-mcard', isWinner ? 'is-winner' : '', isVoted ? 'is-voted' : '', isSelected && selectable ? 'is-selected' : ''].filter(Boolean).join(' ');
      return `<article class="${cls}" data-id="${esc(item.id)}">
        ${isWinner ? '<span class="aw-winner-tag">Ganador</span>' : ''}
        ${revealed ? `<span class="aw-mcard-rank">#${rank}</span>` : ''}
        ${media}
        <div class="aw-mcard-body">
          <h3 class="aw-mcard-title">${esc(item.label)}</h3>
          <p class="aw-mcard-sub">${esc(item.sub || (item.link ? 'Clip / momento de la comunidad' : 'Momento de la comunidad'))}</p>
          ${score}
          <div class="aw-mcard-actions">${action}${openLink}</div>
        </div>
      </article>`;
    }).join('');

    container.querySelectorAll('.aw-mcard-pick').forEach(btn => {
      btn.addEventListener('click', () => select(btn.getAttribute('data-id')));
    });
    container.querySelectorAll('[data-play]').forEach(btn => {
      btn.addEventListener('click', () => openMediaViewer(btn.getAttribute('data-play')));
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
    const id = event && event.detail ? event.detail.id : (typeof event === 'string' ? event : null);
    if (id) select(id);
  }

  /* ---------- visor de clip (in-page) ---------- */

  const viewer = {
    root: null,
    frame: null,
    title: null,
    meta: null,
    ext: null,
    status: null,
    lastFocus: null,
    hls: null,
    token: 0,
    hlsPromise: null,
  };

  function ensureViewer() {
    if (viewer.root) return viewer;
    const rootEl = document.createElement('div');
    rootEl.className = 'aw-viewer';
    rootEl.id = 'awViewer';
    rootEl.hidden = true;
    rootEl.innerHTML = `
      <div class="aw-viewer-backdrop" data-aw-close="1"></div>
      <div class="aw-viewer-panel" role="dialog" aria-modal="true" aria-labelledby="awViewerTitle">
        <div class="aw-viewer-head">
          <div class="aw-viewer-headcopy">
            <p class="aw-viewer-kicker">Clip nominado</p>
            <h2 class="aw-viewer-title" id="awViewerTitle">Clip</h2>
            <p class="aw-viewer-meta" id="awViewerMeta"></p>
          </div>
          <button type="button" class="aw-viewer-close" id="awViewerClose" aria-label="Cerrar reproductor">Cerrar</button>
        </div>
        <div class="aw-viewer-frame" id="awViewerFrame">
          <div class="aw-viewer-status" id="awViewerStatus">Cargando…</div>
        </div>
        <div class="aw-viewer-foot">
          <p class="aw-viewer-note">Se reproduce acá mismo para que no salgas de la página.</p>
          <a class="aw-nlink" id="awViewerExt" href="#" target="_blank" rel="noopener noreferrer">Abrir original <span aria-hidden="true">↗</span></a>
        </div>
      </div>`;
    document.body.appendChild(rootEl);
    viewer.root = rootEl;
    viewer.frame = rootEl.querySelector('#awViewerFrame');
    viewer.title = rootEl.querySelector('#awViewerTitle');
    viewer.meta = rootEl.querySelector('#awViewerMeta');
    viewer.ext = rootEl.querySelector('#awViewerExt');
    viewer.status = rootEl.querySelector('#awViewerStatus');
    rootEl.addEventListener('click', (e) => {
      if (e.target && e.target.closest('[data-aw-close]')) closeMediaViewer();
    });
    rootEl.querySelector('#awViewerClose').addEventListener('click', closeMediaViewer);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && viewer.root && !viewer.root.hidden) {
        e.preventDefault();
        closeMediaViewer();
      }
    });
    return viewer;
  }

  function setViewerStatus(text, isErr) {
    if (!viewer.status) return;
    viewer.status.textContent = text || '';
    viewer.status.className = 'aw-viewer-status' + (isErr ? ' err' : '');
    viewer.status.hidden = !text;
  }

  function clearViewerFrame() {
    viewer.token += 1;
    if (viewer.hls) {
      try { viewer.hls.destroy(); } catch (_) {}
      viewer.hls = null;
    }
    if (!viewer.frame) return;
    viewer.frame.querySelectorAll('iframe, video').forEach(node => {
      try {
        if (node.tagName === 'VIDEO') { node.pause(); node.removeAttribute('src'); node.load(); }
        else { node.src = 'about:blank'; }
      } catch (_) {}
      node.remove();
    });
    setViewerStatus('', false);
  }

  function closeMediaViewer() {
    if (!viewer.root || viewer.root.hidden) return;
    clearViewerFrame();
    viewer.root.hidden = true;
    viewer.root.classList.remove('is-open');
    document.body.classList.remove('aw-modal-open');
    const focusBack = viewer.lastFocus;
    viewer.lastFocus = null;
    if (focusBack && typeof focusBack.focus === 'function') {
      try { focusBack.focus({ preventScroll: true }); } catch (_) { focusBack.focus(); }
    }
  }

  function openViewerShell(item) {
    ensureViewer();
    viewer.lastFocus = document.activeElement;
    viewer.title.textContent = item.label || 'Clip';
    const provider = (item.media && item.media.label) || 'Clip';
    viewer.meta.textContent = item.sub || provider;
    viewer.ext.href = (item.media && item.media.openUrl) || item.link || '#';
    viewer.ext.innerHTML = `Abrir en ${esc(provider)} <span aria-hidden="true">↗</span>`;
    viewer.root.hidden = false;
    viewer.root.classList.add('is-open');
    document.body.classList.add('aw-modal-open');
    const closeBtn = viewer.root.querySelector('#awViewerClose');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function showViewerError(msg, openUrl, label) {
    setViewerStatus('', false);
    if (!viewer.frame) return;
    const box = document.createElement('div');
    box.className = 'aw-viewer-fallback';
    const safe = Awards.safeUrl(openUrl);
    box.innerHTML = `<p class="aw-viewer-fallback-msg">${esc(msg || 'No se pudo cargar el clip acá.')}</p>`
      + (safe ? `<a class="btn" href="${esc(safe)}" target="_blank" rel="noopener noreferrer">Abrir en ${esc(label || 'sitio')} ↗</a>` : '');
    // remove previous fallback
    const old = viewer.frame.querySelector('.aw-viewer-fallback');
    if (old) old.remove();
    viewer.frame.appendChild(box);
  }

  function loadHlsJs() {
    if (window.Hls) return Promise.resolve(window.Hls);
    if (viewer.hlsPromise) return viewer.hlsPromise;
    viewer.hlsPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.18/dist/hls.min.js';
      s.async = true;
      s.onload = () => resolve(window.Hls);
      s.onerror = () => reject(new Error('hls-load'));
      document.head.appendChild(s);
    }).catch(err => { viewer.hlsPromise = null; throw err; });
    return viewer.hlsPromise;
  }

  function attachHlsVideo(video, src, token) {
    // Safari/iOS reproducen HLS nativo.
    const canNative = video.canPlayType('application/vnd.apple.mpegurl');
    if (canNative) {
      video.src = src;
      video.play().catch(() => {});
      return Promise.resolve();
    }
    return loadHlsJs().then(Hls => {
      if (token !== viewer.token) return;
      if (!Hls || !Hls.isSupported()) throw new Error('hls-unsupported');
      const hls = new Hls({ maxBufferLength: 20, enableWorker: true });
      viewer.hls = hls;
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => { video.play().catch(() => {}); });
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (!data || !data.fatal || token !== viewer.token) return;
        try { hls.destroy(); } catch (_) {}
        if (viewer.hls === hls) viewer.hls = null;
        showViewerError('No se pudo reproducir este clip acá.', viewer.ext ? viewer.ext.href : '', 'Kick');
      });
    });
  }

  async function playKickClip(item, token) {
    const info = item.media || {};
    setViewerStatus('Cargando clip de Kick…');
    let data;
    try {
      const res = await fetch(info.apiUrl, { headers: { 'Accept': 'application/json' } });
      if (!res.ok) throw new Error('http-' + res.status);
      data = await res.json();
    } catch (e) {
      if (token !== viewer.token) return;
      setViewerStatus('', false);
      showViewerError('No se pudo cargar el clip de Kick acá (la API no respondió).', info.openUrl, 'Kick');
      return;
    }
    if (token !== viewer.token) return;
    const clip = (data && data.clip) || {};
    const src = Awards.safeUrl(clip.video_url || clip.clip_url || '');
    const poster = Awards.safeUrl(clip.thumbnail_url || '') || item.thumb || '';
    if (clip.title && viewer.title) viewer.title.textContent = String(clip.title);
    const channel = (clip.channel && (clip.channel.slug || clip.channel.username)) || info.channel || '';
    if (viewer.meta) {
      const bits = ['Kick'];
      if (channel) bits.push('@' + channel);
      if (clip.duration) bits.push(Math.max(1, Math.round(Number(clip.duration))) + 's');
      viewer.meta.textContent = bits.join(' · ');
    }
    if (!src) {
      setViewerStatus('', false);
      showViewerError('Este clip no tiene un video reproducible.', info.openUrl, 'Kick');
      return;
    }
    // Refrescar link externo a la URL canónica del clip.
    if (channel && clip.id && viewer.ext) {
      viewer.ext.href = `https://kick.com/${encodeURIComponent(channel)}/clips/${encodeURIComponent(clip.id)}`;
      viewer.ext.innerHTML = `Abrir en Kick <span aria-hidden="true">↗</span>`;
    }

    const video = document.createElement('video');
    video.className = 'aw-viewer-video';
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;
    video.preload = 'metadata';
    if (poster) video.poster = poster;
    video.setAttribute('aria-label', item.label || 'Clip de Kick');
    viewer.frame.appendChild(video);

    try {
      if (/\.m3u8(\?|$)/i.test(src)) {
        await attachHlsVideo(video, src, token);
      } else {
        video.src = src;
        await video.play().catch(() => {});
      }
      if (token !== viewer.token) return;
      setViewerStatus('', false);
    } catch (e) {
      if (token !== viewer.token) return;
      setViewerStatus('', false);
      showViewerError('No se pudo reproducir este clip acá.', info.openUrl, 'Kick');
    }
  }

  function openMediaViewer(id) {
    const item = state.items.find(i => i.id === String(id));
    if (!item || !item.media) return;
    const info = item.media;
    openViewerShell(item);
    clearViewerFrame();
    const token = viewer.token;

    if (info.type === 'youtube' && info.embedUrl) {
      setViewerStatus('', false);
      const iframe = document.createElement('iframe');
      iframe.className = 'aw-viewer-iframe';
      iframe.src = info.embedUrl;
      iframe.title = item.label || 'Video de YouTube';
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen = true;
      iframe.loading = 'eager';
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      viewer.frame.appendChild(iframe);
      return;
    }

    if (info.type === 'kick' && info.clipId) {
      playKickClip(item, token);
      return;
    }

    if (info.openUrl) {
      // Tipo no embebible: abrir afuera como fallback.
      closeMediaViewer();
      window.open(info.openUrl, '_blank', 'noopener,noreferrer');
    }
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

    const spotlight = (item, kicker, extraHtml, actionsHtml) => {
      if (!item) {
        return `<div class="aw-dock-in">
          <div class="aw-dock-copy"><span class="aw-dock-kicker">${esc(kicker)}</span><span class="aw-dock-line">${extraHtml || ''}</span></div>
          ${actionsHtml ? `<div class="aw-dock-actions">${actionsHtml}</div>` : ''}
        </div>`;
      }
      const ava = (item.avatarHtml || '').replace(/width:\d+px;height:\d+px;/g, 'width:48px;height:48px;').replace(/font-size:\d+px!important/g, 'font-size:18px!important');
      return `<div class="aw-dock-in aw-dock-spot">
        <span class="aw-dock-ava${item.pair ? ' is-pair' : ''}">${ava}</span>
        <div class="aw-dock-copy">
          <span class="aw-dock-kicker">${esc(kicker)}</span>
          <span class="aw-dock-name"><span class="aw-name-plain">${esc(item.name || item.label || 'Nominado')}</span><span class="aw-name-fx">${item.nameHtml || esc(item.name || item.label || 'Nominado')}</span></span>
          <span class="aw-dock-line">${extraHtml || ''}</span>
        </div>
        ${actionsHtml ? `<div class="aw-dock-actions">${actionsHtml}</div>` : ''}
      </div>`;
    };

    if (state.revealed) {
      const winners = state.items.filter(i => i.result && i.result.winner);
      if (winners.length === 1) {
        dock.innerHTML = spotlight(winners[0], 'Ganador de la categoría', `${esc(Awards.pctLabel(winners[0].pct))} de los votos · ${esc(Awards.statusInfo(state.edition.status).catLead)}`);
      } else {
        const lead = winners.length > 1
          ? `Empate: ${winners.map(w => esc(w.name)).join(' · ')}`
          : 'Esta categoría no recibió votos.';
        dock.innerHTML = `<div class="aw-dock-in"><div class="aw-dock-copy"><span class="aw-dock-kicker">${winners.length > 1 ? 'Empate en el primer puesto' : 'Ganador de la categoría'}</span><span class="aw-dock-line">${lead}</span></div><p class="aw-dock-note">${esc(Awards.statusInfo(state.edition.status).catLead)}</p></div>`;
      }
      return;
    }

    if (!state.open) {
      const st = Awards.statusInfo(state.edition.status);
      dock.innerHTML = `<div class="aw-dock-in">
        <div class="aw-dock-copy"><span class="aw-dock-kicker">${esc(st.label)}</span><span class="aw-dock-line">${esc(st.catLead)}</span></div>
      </div>`;
      return;
    }

    const picked = state.selectedId ? state.items.find(i => i.id === state.selectedId) : null;

    if (!(window.sess && window.sess.token)) {
      const next = location.pathname + location.search;
      const loginBtn = `<a class="btn aw-login" href="${loginHref()}" data-login="${esc(next)}">Iniciar sesión con Kick</a>`;
      if (picked) {
        dock.innerHTML = spotlight(picked, 'Vas a votar por', 'Iniciá sesión con Kick para confirmar tu voto.', loginBtn);
      } else {
        dock.innerHTML = `<div class="aw-dock-in">
          <div class="aw-dock-copy">
            <span class="aw-dock-kicker">Votá a ciegas</span>
            <span class="aw-dock-line">Iniciá sesión con Kick para elegir tu nominado.</span>
          </div>
          ${loginBtn}
        </div>`;
      }
      return;
    }

    if (!picked) {
      const hint = isMediaCat() ? 'Elegí una tarjeta para seleccionar tu nominado.' : 'Tocá una caja o usá las flechas para elegir tu nominado.';
      dock.innerHTML = `<div class="aw-dock-in">
        <div class="aw-dock-copy"><span class="aw-dock-kicker">Tu elección</span><span class="aw-dock-line">${hint}</span></div>
      </div>`;
      return;
    }

    const isVoted = state.votedId === state.selectedId;
    const actions = isVoted
      ? '<span class="aw-dock-done">✓ Voto guardado</span><span class="aw-dock-note">Elegí otra caja si querés cambiarlo.</span>'
      : `<button type="button" class="btn aw-confirm">${state.votedId ? 'Cambiar mi voto' : 'Confirmar voto'}</button>${state.votedId ? '<span class="aw-dock-note">Tu voto anterior se reemplaza.</span>' : ''}`;
    dock.innerHTML = spotlight(picked, isVoted ? 'Tu voto actual' : 'Vas a votar por', picked.sub ? esc(picked.sub) : '', actions);

    const btn = dock.querySelector('.aw-confirm');
    if (btn) btn.addEventListener('click', confirmVote);
  }

  /* ---------- ficha ---------- */



  /* Mantiene la ficha en sincronía al elegir sin destruir el botón enfocado. */
  function syncListSelection() {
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
    const sign = el('awCatSign');
    if (sign) {
      const src = (window.Awards && Awards.signForCategory) ? Awards.signForCategory(cat) : '';
      if (src) {
        sign.src = src;
        sign.alt = cat.name;
        sign.hidden = false;
        sign.classList.remove('is-missing');
        if (name) name.classList.add('sr');
        sign.onerror = () => {
          // sin sign: se muestra el nombre como cartel de texto (fallback)
          sign.hidden = true;
          sign.removeAttribute('src');
          sign.classList.add('is-missing');
          if (name) name.classList.remove('sr');
        };
      } else {
        // sin sign: se muestra el nombre como cartel de texto (fallback)
        sign.hidden = true;
        sign.removeAttribute('src');
        sign.alt = '';
        sign.classList.add('is-missing');
        if (name) name.classList.remove('sr');
      }
    }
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
    const media = el('awMediaGrid');
    const picks = el('awPickRow');
    if (wrap) wrap.hidden = true;
    if (media) { media.hidden = true; media.innerHTML = ''; }
    if (picks) { picks.hidden = true; picks.innerHTML = ''; }
    const text = state.open
      ? 'Todavía no hay nominados en esta categoría. Volvé pronto.'
      : Awards.statusInfo(state.edition.status).catLead;
    const dock = el('awDock');
    if (dock) dock.innerHTML = '';
    setMsg(text, '');
  }

  /* ---------- celebración (revelación) ---------- */

  let fireworksDone = false;
  let fireworksTimer = 0;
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

    function targets() {
      const t = [];
      document.querySelectorAll('.aw-mcard.is-winner').forEach(el => t.push(el));
      const stage = document.getElementById('awStage');
      if (stage && stage.offsetParent !== null) t.push(stage);
      if (!t.length) {
        const wrap = document.getElementById('awStageWrap');
        if (wrap && !wrap.hidden) t.push(wrap);
      }
      return t;
    }

    function origin() {
      const pool = targets();
      const pick = (pool.length ? pool : [document.body])[Math.floor(Math.random() * (pool.length || 1))];
      const r = pick.getBoundingClientRect();
      const cx = r.left + r.width * (0.15 + Math.random() * 0.7);
      const cy = r.top + Math.max(40, r.height * (0.10 + Math.random() * 0.45));
      return { cx, cy };
    }

    function burst(power, opts) {
      const o = opts || {};
      const { cx, cy } = (typeof o.x === 'number' && typeof o.y === 'number') ? { cx: o.x, cy: o.y } : origin();
      const count = o.count || (power ? 90 : 48);
      for (let i = 0; i < count; i++) {
        const p = document.createElement('span');
        p.className = 'aw-spark' + (Math.random() > 0.72 ? ' is-big' : '');
        const size = (power ? 6 : 4) + Math.random() * (power ? 12 : 9);
        p.style.width = size + 'px';
        p.style.height = (Math.random() > 0.82 ? size * 2.2 : size) + 'px';
        p.style.left = cx + 'px';
        p.style.top = cy + 'px';
        p.style.background = colors[(Math.random() * colors.length) | 0];
        if (Math.random() > 0.82) p.style.borderRadius = '2px';
        root.appendChild(p);

        const angle = Math.random() * Math.PI * 2;
        const dist = (power ? 140 : 80) + Math.random() * (power ? 320 : 220);
        const dx = Math.cos(angle) * dist;
        const dy = Math.sin(angle) * dist + (60 + Math.random() * 80);
        const dur = (power ? 1100 : 900) + Math.random() * 1200;
        const spin = (Math.random() - 0.5) * 260;
        const anim = p.animate([
          { transform: 'translate(-50%,-50%) scale(1) rotate(0deg)', opacity: 1 },
          { transform: `translate(calc(-50% + ${dx * 0.7}px), calc(-50% + ${dy * 0.55}px)) scale(0.9) rotate(${spin * 0.4}deg)`, opacity: 0.95, offset: 0.55 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.15) rotate(${spin}deg)`, opacity: 0 }
        ], { duration: dur, easing: 'cubic-bezier(.16,.84,.24,1)', fill: 'forwards' });
        anim.onfinish = () => p.remove();
      }
    }

    function megaBurst() {
      const w = window.innerWidth || 1200;
      const h = window.innerHeight || 800;
      const x = w * (0.15 + Math.random() * 0.7);
      const y = h * (0.12 + Math.random() * 0.28);
      burst(true, { x, y, count: 110 });
    }

    // celebración inicial exagerada
    burst(true, { count: 120 });
    setTimeout(() => { burst(true); megaBurst(); }, 180);
    setTimeout(() => { burst(true); burst(false); }, 420);
    setTimeout(() => { megaBurst(); burst(true); }, 760);
    setTimeout(() => { burst(true, { count: 100 }); }, 1150);
    setTimeout(() => { burst(false); burst(false); }, 1500);

    // luego sigue permanente, más intenso
    let tick = 0;
    const loop = () => {
      if (document.visibilityState !== 'hidden') {
        tick += 1;
        burst(tick % 3 === 0, { count: tick % 3 === 0 ? 80 : 44 });
        if (tick % 4 === 0) megaBurst();
      }
      fireworksTimer = setTimeout(loop, 950);
    };
    fireworksTimer = setTimeout(loop, 1400);

    document.addEventListener('visibilitychange', () => {
      // al volver a la pestaña, ráfaga grande
      if (document.visibilityState === 'visible' && fireworksDone) {
        burst(true, { count: 90 });
        setTimeout(() => burst(false), 180);
      }
    });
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

    renderStage();
    renderDock();
    setMsg('', '');
    if (state.revealed) launchRevealFireworks();
    root.setAttribute('aria-busy', 'false');
  }

  function bind() {
    if (stageEl) stageEl.addEventListener('aw:select', stageSelect);
    const prev = el('awStagePrev');
    const next = el('awStageNext');
    if (prev) prev.addEventListener('click', () => stepSelection(-1));
    if (next) next.addEventListener('click', () => stepSelection(1));
    if (stageEl) {
      stageEl.tabIndex = 0;
      stageEl.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft') { event.preventDefault(); stepSelection(-1); }
        if (event.key === 'ArrowRight') { event.preventDefault(); stepSelection(1); }
      });
    }
    window.addEventListener('resize', () => {
      if (stageApi && typeof stageApi.resize === 'function') stageApi.resize();
    });
    document.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-login]');
      if (!btn) return;
      event.preventDefault();
      goLogin(btn.dataset.login || (location.pathname + location.search));
    });
  }

  bind();
  load();
})();
