/* awards-core.js — datos y utilidades compartidas por Los Coci Awards.
   Script clásico: se carga después de site-core.js y expone window.Awards.
   Las páginas (`premios.html` y `premio.html`) solo se ocupan de dibujar. */
(() => {
  if (window.Awards) return;

  const MSG = {
    no_session: 'Tenés que iniciar sesión con Kick para votar.',
    not_open: 'La votación no está abierta.',
    invalid_nominee: 'Ese nominado ya no está disponible.',
    invalid_category: 'Esa categoría ya no está disponible.',
    network: 'No pude conectar. Probá de nuevo.',
  };

  function statusInfo(status) {
    switch (status) {
      case 'open':
        return {
          label: 'Votación abierta',
          cls: 'open',
          lead: 'Elegí tus favoritos. El voto es a ciegas: nadie ve los resultados hasta la revelación.',
          catLead: 'Elegí una caja y confirmá tu voto. Podés cambiarlo mientras la votación siga abierta.',
        };
      case 'closed':
        return {
          label: 'Votación cerrada',
          cls: 'closed',
          lead: 'La votación ya cerró. En breve se revelan los ganadores.',
          catLead: 'La votación ya cerró. Los ganadores de esta categoría se revelan pronto.',
        };
      case 'revealed':
        return {
          label: 'Ganadores revelados',
          cls: 'revealed',
          lead: 'Estos son los ganadores elegidos por la comunidad.',
          catLead: 'Resultados finales de la categoría, elegidos por la comunidad.',
        };
      case 'draft':
        return {
          label: 'Próximamente',
          cls: 'draft',
          lead: 'Los Coci Awards se están preparando. Volvé pronto.',
          catLead: 'Esta categoría se está preparando. Volvé cuando abra la votación.',
        };
      default:
        return {
          label: 'Premios',
          cls: 'draft',
          lead: 'Los Coci Awards de la comunidad.',
          catLead: 'Los Coci Awards de la comunidad.',
        };
    }
  }

  function catKindLabel(kind) {
    if (kind === 'pair') return 'Dupla';
    if (kind === 'media') return 'Clip / momento';
    return 'Persona';
  }

  /* ---------- URLs limpias por categoría ---------- */

  function slugify(text) {
    return String(text || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'categoria';
  }

  function slugMap(categories) {
    const out = new Map();
    const used = new Set();
    (categories || []).forEach(cat => {
      const base = slugify(cat.name);
      let slug = base;
      let i = 2;
      while (used.has(slug)) slug = `${base}-${i++}`;
      used.add(slug);
      out.set(String(cat.id), slug);
    });
    return out;
  }

  /* ---------- carteles (assets/Awards) ---------- */
  const SIGN_GENERAL = '/assets/Awards/COCIAWARDS-SIGN.png';
  const SIGN_BY_KEY = {
    'mejor-viewer': '/assets/Awards/MEJOR_VIEWER-SIGN.png',
    'peor-viewer': '/assets/Awards/PEOR_VIEWER-SIGN.png',
    'viewer-hdp': '/assets/Awards/VIEWER_HDP-SIGN.png',
    'viewer-grumer': '/assets/Awards/VIEWER_GRUMER-SIGN.png',
    'grumer-promesa': '/assets/Awards/GRUMER_PROMESA-SIGN.png',
    'viewer-fachero': '/assets/Awards/VIEWER_FACHERO-SIGN.png',
    'clip-ano': '/assets/Awards/CLIP_AÑO-SIGN.png',
    'clip-del-ano': '/assets/Awards/CLIP_AÑO-SIGN.png',
    'mejor-tema': '/assets/Awards/MEJOR_TEMA-SIGN.png',
    'beef-ano': '/assets/Awards/BEEF_AÑO-SIGN.png',
    'beef-del-ano': '/assets/Awards/BEEF_AÑO-SIGN.png',
    'mejor-dupla': '/assets/Awards/MEJOR_DUPLA-SIGN.png',
    'mejor-shippeo': '/assets/Awards/MEJOR_SHIPPEO-SIGN.png',
    'mejor-stream': '/assets/Awards/MEJOR_STREAM-SIGN.png',
    'mejor-streamer': '/assets/Awards/MEJOR_STREAMER-SIGN.png',
    'mejor-mod': '/assets/Awards/MEJOR_MOD-SIGN.png',
    'peor-mod': '/assets/Awards/PEOR_MOD-SIGN.png',
  };

  function signForCategory(cat) {
    if (!cat) return '';
    const keys = [slugify(cat.name), slugify(cat.slug || '')].filter(Boolean);
    for (const k of keys) if (SIGN_BY_KEY[k]) return SIGN_BY_KEY[k];
    // alias suave: quitar/normalizar "del-ano" <-> "ano"
    for (const k of keys) {
      const k2 = k.replace(/-del-ano$/, '-ano').replace(/-ano$/, '-del-ano');
      if (SIGN_BY_KEY[k2]) return SIGN_BY_KEY[k2];
    }
    return '';
  }

  function catHref(slug, edition) {
    const s = String(slug || '');
    const q = edition && edition.slug ? `?e=${encodeURIComponent(edition.slug)}` : '';
    return `/premios/${encodeURIComponent(s)}${q}`;
  }

  function isLocal() {
    try {
      if (location.protocol === 'file:') return true;
      return /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(location.hostname);
    } catch (_) {
      return false;
    }
  }

  /* Misma página de categoría, pero navegable sin rewrites al probar en local. */
  function pageHref(slug, edition) {
    if (!isLocal()) return catHref(slug, edition);
    const q = [`c=${encodeURIComponent(String(slug || ''))}`];
    if (edition && edition.slug) q.push(`e=${encodeURIComponent(edition.slug)}`);
    return `premio.html?${q.join('&')}`;
  }

  function findCategory(categories, key, slugs) {
    const k = String(key || '');
    if (!k) return null;
    const byId = (categories || []).find(c => String(c.id) === k);
    if (byId) return byId;
    const map = slugs || slugMap(categories);
    for (const [id, slug] of map) {
      if (slug === k) return (categories || []).find(c => String(c.id) === id) || null;
    }
    return null;
  }

  /* ---------- datos ---------- */

  async function fetchAwards(slug) {
    try {
      const data = await rpc('get_awards_public', { p_slug: slug || null });
      if (!data || data.ok === false) return { ok: false };
      return {
        ok: true,
        edition: data.edition || null,
        categories: Array.isArray(data.categories)
          ? data.categories.filter(c => c.active !== false)
          : [],
        nominees: Array.isArray(data.nominees) ? data.nominees : [],
      };
    } catch (e) {
      console.error('get_awards_public', e);
      return { ok: false };
    }
  }

  function groupNominees(nominees) {
    const map = new Map();
    (nominees || []).forEach(n => {
      const k = String(n.category_id);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(n);
    });
    for (const list of map.values()) {
      list.sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0) || String(a.id).localeCompare(String(b.id)));
    }
    return map;
  }

  const USER_COLS = 'id,username,display_name,avatar_url,equipped_frame_id,equipped_name_effect_id,level,xp,rank_title';

  async function loadUsers(nominees) {
    const ids = new Set();
    (nominees || []).forEach(n => {
      if (n.user_id) ids.add(String(n.user_id));
      if (n.user_a_id) ids.add(String(n.user_a_id));
      if (n.user_b_id) ids.add(String(n.user_b_id));
    });
    const users = new Map();
    if (!ids.size) return users;
    const list = [...ids];

    // Lectura directa: `get_profiles_by_ids` no existe en este proyecto.
    for (const table of ['users', 'users_public', 'profiles']) {
      try {
        const r = await db.from(table).select(USER_COLS).in('id', list);
        if (r && !r.error && Array.isArray(r.data)) {
          r.data.forEach(u => { if (u && u.id) users.set(String(u.id), u); });
          if (list.every(id => users.has(id))) return users;
        }
      } catch (_) {}
    }
    // Vistas públicas sin columnas de cosméticos: alcanza con identidad.
    for (const table of ['users', 'users_public', 'profiles']) {
      try {
        const r = await db.from(table).select('id,username,display_name,avatar_url').in('id', list);
        if (r && !r.error && Array.isArray(r.data)) {
          r.data.forEach(u => {
            if (u && u.id && !users.has(String(u.id))) users.set(String(u.id), u);
          });
          if (list.every(id => users.has(id))) return users;
        }
      } catch (_) {}
    }
    return users;
  }

  async function loadMyVotes(edition) {
    const votes = new Map();
    if (!edition || !window.sess || !window.sess.token) return votes;
    try {
      if (typeof window.ensureSession === 'function') await window.ensureSession();
    } catch (_) {
      return votes;
    }
    if (!window.sess || !window.sess.token) return votes;
    const mine = await rpc('get_my_award_votes', {
      p_session_token: window.sess.token,
      p_edition_id: edition.id,
    });
    if (mine && mine.ok && Array.isArray(mine.votes)) {
      mine.votes.forEach(v => {
        if (v && v.category_id && v.nominee_id) {
          votes.set(String(v.category_id), String(v.nominee_id));
        }
      });
    }
    return votes;
  }

  /* ---------- medios ---------- */

  function safeUrl(url) {
    if (typeof url !== 'string') return '';
    const s = url.trim();
    if (!/^https:\/\//i.test(s)) return '';
    try {
      const u = new URL(s);
      return u.protocol === 'https:' ? u.href : '';
    } catch {
      return '';
    }
  }

  function ytId(url) {
    try {
      const u = new URL(url);
      const host = u.hostname.replace(/^www\./, '');
      if (host === 'youtu.be') return (u.pathname.slice(1).split('/')[0] || '').trim();
      if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
        if (u.pathname === '/watch') return (u.searchParams.get('v') || '').trim();
        const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/);
        if (m) return m[1].trim();
      }
    } catch {}
    return '';
  }

  function ytEmbedUrl(id) {
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
  }

  function kickClipId(url) {
    try {
      const u = new URL(url);
      const host = u.hostname.replace(/^www\./, '');
      if (host !== 'kick.com') return null;
      // https://kick.com/{channel}/clips/{clip_id}
      let m = u.pathname.match(/^\/([^/]+)\/clips\/(clip_[A-Za-z0-9]+)/);
      if (m) return { clipId: m[2], channel: m[1].toLowerCase() };
      // https://kick.com/{channel}?clip={clip_id}
      const q = (u.searchParams.get('clip') || '').trim();
      if (q && /^clip_[A-Za-z0-9]+$/.test(q)) {
        const ch = (u.pathname.match(/^\/([^/]+)\/?$/) || [])[1] || '';
        return { clipId: q, channel: ch.toLowerCase() };
      }
    } catch {}
    return null;
  }

  function mediaThumb(url) {
    const id = ytId(url);
    return id ? `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg` : '';
  }

  // Describe cómo reproducir un link de media. Nunca inventa iframes de Kick.
  function mediaInfo(url) {
    const clean = safeUrl(url);
    if (!clean) return { type: 'none', openUrl: '' };

    const yid = ytId(clean);
    if (yid) {
      return {
        type: 'youtube',
        id: yid,
        openUrl: clean,
        embedUrl: ytEmbedUrl(yid),
        thumb: `https://i.ytimg.com/vi/${encodeURIComponent(yid)}/hqdefault.jpg`,
        label: 'YouTube',
      };
    }

    const kick = kickClipId(clean);
    if (kick) {
      const channel = kick.channel || 'clip';
      return {
        type: 'kick',
        clipId: kick.clipId,
        channel,
        openUrl: `https://kick.com/${encodeURIComponent(channel)}/clips/${encodeURIComponent(kick.clipId)}`,
        apiUrl: `https://kick.com/api/v2/clips/${encodeURIComponent(kick.clipId)}`,
        embedUrl: '',
        thumb: '',
        label: 'Kick',
      };
    }

    return { type: 'link', openUrl: clean, embedUrl: '', thumb: mediaThumb(clean), label: 'enlace' };
  }

  function pctLabel(pct) {
    const n = Number(pct) || 0;
    return `${n.toFixed(n >= 10 || n === 0 ? 0 : 1)}%`;
  }

  window.Awards = {
    MSG,
    statusInfo,
    catKindLabel,
    slugify,
    slugMap,
    catHref,
    isLocal,
    pageHref,
    findCategory,
    fetchAwards,
    groupNominees,
    loadUsers,
    loadMyVotes,
    safeUrl,
    ytId,
    kickClipId,
    mediaThumb,
    mediaInfo,
    pctLabel,
    SIGN_GENERAL,
    signForCategory,
  };
})();
