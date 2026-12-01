/* Filosofos: listado permanente de frases del chat en la portada. Script clásico. */
(function (root) {
  'use strict';

  const COLUMNAS = 'message_id,user,name,content,color,badges,kick_user_id,broadcaster_id,created_at,added_at';

  async function attach(opts) {
    const o = opts || {};
    const db = o.db, el = o.el;
    if (!db || !db.from || !el) return null;
    const renderer = o.renderer || (() => Promise.resolve());
    const createEl = (tag) => (typeof document !== 'undefined' && document.createElement)
      ? document.createElement(tag)
      : { innerHTML: '' };
    const vistos = new Set();

    async function cargar() {
      try {
        const { data, error } = await db.from('filosofos')
          .select(COLUMNAS)
          .eq('activo', true)
          .order('added_at', { ascending: false })
          .limit(50);
        if (error) { console.error('filosofos', error); return; }
        const filas = Array.isArray(data) ? data : [];
        while (el.children && el.children.length) el.removeChild(el.children[0]);
        vistos.clear();
        filas.forEach((f) => {
          const id = f.message_id;
          if (id && vistos.has(id)) return;
          if (id) vistos.add(id);
          const li = createEl('li');
          li.className = 'filosofo';
          const esc = o.deps && o.deps.esc ? o.deps.esc : (s) => String(s ?? '');
          li.innerHTML = esc(f.name || '') + ': ' + esc(f.content || '');
          el.appendChild(li);
          Promise.resolve(renderer(li, f)).catch((e) => console.error('filosofos render', e));
        });
        if (o.empty) o.empty.hidden = filas.length > 0;
      } catch (e) {
        console.error('filosofos', e);
      }
    }

    const canal = db.channel
      ? db.channel('filosofos')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'filosofos' }, cargar)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'filosofos' }, cargar)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'filosofos_eventos' }, cargar)
        .subscribe()
      : null;
    await cargar();
    return canal;
  }

  const api = { attach };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Filosofos = api;
})(typeof window !== 'undefined' ? window : globalThis);
