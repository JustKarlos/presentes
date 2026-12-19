/* awards-stage.js — escenario 3D de cajas para una categoría de Los Coci Awards.
   Script clásico: carga three.js con import() y expone window.AwardsStage.
   Las placas de los nominados son HTML real (accesible, nítido) ancladas a la
   tapa de cada caja; la caja seleccionada se levanta y la del ganador usa el
   arte de Crash, como el podio del ranking. */
(() => {
  const stage = document.getElementById('awStage');
  const canvas = document.getElementById('awCanvas');
  const plaqueRoot = document.getElementById('awPlaques');
  if (!stage || !canvas || !plaqueRoot) return;

  const esc = window.esc || (s => String(s ?? ''));
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pctLabel = (window.Awards && window.Awards.pctLabel) || (p => `${Math.round(Number(p) || 0)}%`);

  const API = {
    mounted: false,
    failed: false,
    items: [],
    selectedId: null,
    votedId: null,
    setItems,
    setSelection,
    setVoted,
    celebrate,
    resize,
  };
  window.AwardsStage = API;

  const plaques = new Map();
  const crates = new Map();

  let started = false;
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let winnerLight = null;
  let focusLight = null;
  let ambient = null;
  let sunLight = null;
  let raycaster = null;
  let pointer = null;
  let crateGeo = null;
  let crateMat = null;
  let selectedMat = null;
  let winnerMats = null;
  let winnerSelectedMats = null;
  let frameId = 0;
  let lastTime = 0;
  let hoverId = null;
  let visible = true;
  let particles = null;
  let floor = null;

  const clamp01 = t => Math.max(0, Math.min(1, t));
  const easeOut = t => 1 - Math.pow(1 - t, 3);

  /* ---------- placas (HTML) ---------- */

  function buildPlaques() {
    plaqueRoot.innerHTML = '';
    plaques.clear();
    for (const item of API.items) {
      const interactive = item.interactive !== false;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'aw-plaque'
        + (item.pair ? ' is-pair' : '')
        + (item.result && item.result.winner ? ' is-winner' : '');
      el.dataset.awSelect = String(item.id);
      el.disabled = !interactive;
      el.setAttribute('aria-label', interactive
        ? `Elegir a ${item.label || 'nominado'}`
        : `${item.label || 'Nominado'}${item.result && item.result.winner ? ', ganador' : ''}`);
      el.setAttribute('aria-pressed', 'false');

      const result = item.result
        ? `<span class="aw-plq-res">
             <span class="aw-plq-bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, Number(item.result.pct) || 0)).toFixed(2)}%"></i></span>
             <b>${esc(pctLabel(item.result.pct))}</b>
           </span>`
        : '';
      const winner = item.result && item.result.winner
        ? '<span class="aw-plq-win">Ganador</span>'
        : '';

      el.innerHTML = `
        ${winner}
        <span class="aw-plq-ava">${item.avatarHtml || ''}</span>
        <span class="aw-plq-body">
          <span class="aw-plq-name"><span class="aw-name-plain">${esc(item.label || 'Nominado')}</span><span class="aw-name-fx">${item.nameHtml || esc(item.label || 'Nominado')}</span></span>
          ${item.sub ? `<span class="aw-plq-sub">${esc(item.sub)}</span>` : ''}
          ${result}
        </span>
        <span class="aw-plq-voted" hidden>Tu voto</span>
      `;
      el.addEventListener('click', () => {
        stage.dispatchEvent(new CustomEvent('aw:select', { detail: { id: String(item.id) }, bubbles: true }));
      });
      plaqueRoot.appendChild(el);
      plaques.set(String(item.id), el);
    }
    stage.classList.toggle('is-roomy', API.items.length > 0 && API.items.length <= 3);
    updateDensity();
    measurePlaques();
    updatePlaqueStates();
  }

  /* Las placas se miden una vez por cambio de contenido; la animación solo
     lee esos valores para no forzar layout en cada cuadro. */
  function measurePlaques() {
    for (const el of plaques.values()) {
      el._w = el.offsetWidth || 120;
      el._h = el.offsetHeight || 60;
    }
  }

  function updateDensity() {
    const n = API.items.length;
    const dense = n >= 5 || (n >= 4 && stage.clientWidth < 720);
    stage.classList.toggle('is-dense', dense);
  }

  function updatePlaqueStates() {
    const win = hasWinner();
    for (const [id, el] of plaques) {
      const selected = !win && API.selectedId === id;
      const voted = API.votedId === id;
      el.classList.toggle('is-selected', selected);
      el.classList.toggle('is-voted', voted);
      el.setAttribute('aria-pressed', selected ? 'true' : 'false');
      const badge = el.querySelector('.aw-plq-voted');
      if (badge) badge.hidden = !voted;
    }
    updatePlaquePositions();
  }

  /* ---------- API ---------- */

  function setItems(items) {
    API.items = Array.isArray(items) ? items.map(x => ({ ...x, id: String(x.id) })) : [];
    const selectedStillThere = API.selectedId && API.items.some(i => i.id === API.selectedId);
    if (!selectedStillThere) API.selectedId = null;
    const votedStillThere = API.votedId && API.items.some(i => i.id === API.votedId);
    if (!votedStillThere) API.votedId = null;
    buildPlaques();
    syncWinnerState();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (API.mounted) resize();          // vuelve a medir placas y reencaja la cámara
        else measurePlaques();
      });
    }
    if (API.failed || !API.items.length) return;
    if (API.mounted) {
      buildCrates();
      applyMaterials();
    } else {
      ensureInit();
    }
  }

  function setSelection(id) {
    API.selectedId = id ? String(id) : null;
    updatePlaqueStates();
    applyMaterials();
    if (reduced && API.mounted) {
      poseStatic();
      renderOnce();
    }
  }

  function setVoted(id) {
    API.votedId = id ? String(id) : null;
    updatePlaqueStates();
  }

  function celebrate(id) {
    const key = String(id || '');
    const el = plaques.get(key);
    if (el) {
      el.classList.add('is-hit');
      setTimeout(() => el.classList.remove('is-hit'), 700);
    }
    const crate = crates.get(key);
    if (crate && !reduced) crate.jumpAt = performance.now();
  }

  function resize() {
    if (!API.mounted || !renderer) return;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    updateDensity();
    measurePlaques();
    const layout = computeLayout(API.items);
    API.items.forEach((item, i) => {
      const c = crates.get(item.id);
      if (c && layout[i]) c.base = layout[i];
    });
    updateCamera(layout);
    if (reduced) {
      poseStatic();
      renderOnce();
    } else if (!frameId) {
      startLoop();
    }
  }

  /* ---------- carga diferida de three ---------- */

  function ensureInit() {
    if (started) return;
    started = true;
    import('/assets/vendor/three/three.module.js')
      .then(mod => initThree(mod))
      .catch(err => {
        console.error('AwardsStage', err);
        failFallback();
      });
  }

  function failFallback() {
    API.failed = true;
    stage.classList.add('no3d', 'is-live');
    canvas.hidden = true;
  }

  function initThree(mod) {
    THREE = mod;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    } catch (err) {
      console.error('AwardsStage WebGL', err);
      failFallback();
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (!reduced) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    scene = new THREE.Scene();

    camera = new THREE.PerspectiveCamera(44, 1, 0.1, 100);
    camera.position.set(0, 2.15, 6);
    camera.lookAt(0, 0.95, 0);

    // Luz ambiental fría verdosa para integrar con la selva; foco cálido para la selección.
    ambient = new THREE.AmbientLight(0x6b8e78, 0.6);
    scene.add(ambient);

    sunLight = new THREE.DirectionalLight(0xffe4b5, 1.65);
    sunLight.position.set(3.2, 6.5, 7);
    if (!reduced) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 0.5;
      sunLight.shadow.camera.far = 30;
      sunLight.shadow.camera.left = -7;
      sunLight.shadow.camera.right = 7;
      sunLight.shadow.camera.top = 7;
      sunLight.shadow.camera.bottom = -7;
    }
    scene.add(sunLight);

    const fill = new THREE.DirectionalLight(0xffffff, 0.55);
    fill.position.set(-3.5, 2.5, 5.5);
    scene.add(fill);

    // Piso transparente: solo recibe sombras para que se vea el fondo.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.ShadowMaterial({ opacity: 0.55 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    ground.receiveShadow = true;
    scene.add(ground);

    crateGeo = new THREE.BoxGeometry(1, 1, 1);

    const loader = new THREE.TextureLoader();
    const crateTex = loader.load('/assets/caja.png');
    crateTex.colorSpace = THREE.SRGBColorSpace;
    const crashTex = loader.load('/assets/crashcaja.png');
    crashTex.colorSpace = THREE.SRGBColorSpace;

    crateMat = new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.72, metalness: 0.08 });
    selectedMat = crateMat.clone();
    selectedMat.emissive = new THREE.Color(0xff9a1f);
    selectedMat.emissiveIntensity = 0.22;

    const winnerMat = new THREE.MeshStandardMaterial({ map: crashTex, roughness: 0.68, metalness: 0.1 });
    winnerMats = [winnerMat, winnerMat, crateMat, crateMat, winnerMat, winnerMat];
    const winnerSel = winnerMat.clone();
    winnerSel.emissive = new THREE.Color(0xffc21a);
    winnerSel.emissiveIntensity = 0.28;
    winnerSelectedMats = [winnerSel, winnerSel, selectedMat, selectedMat, winnerSel, winnerSel];

    winnerLight = new THREE.PointLight(0xffc21a, 0, 4.5, 2);
    scene.add(winnerLight);

    // Foco cálido que sigue a la caja seleccionada.
    focusLight = new THREE.SpotLight(0xffe4b5, 0, 14, Math.PI / 5, 0.45, 1.2);
    focusLight.position.set(0, 4.2, 2.8);
    focusLight.castShadow = false;
    scene.add(focusLight);
    scene.add(focusLight.target);

    // Sin partículas (ruido visual). La profundidad la da el suelo/sombra.

    raycaster = new THREE.Raycaster();
    pointer = new THREE.Vector2();

    API.mounted = true;
    stage.classList.add('is-3d', 'is-live');

    buildCrates();
    bindPointer();
    observeStage();

    if (reduced) {
      poseStatic();
      renderOnce();
    } else {
      startLoop();
    }
  }

  /* ---------- escena ---------- */

  function materialFor(item, selected) {
    const win = hasWinner();
    // En revelado no usamos el estado "seleccionado" amarillo: ganador limpio.
    if (item.result && item.result.winner) return (win ? winnerMats : (selected ? winnerSelectedMats : winnerMats));
    return (!win && selected) ? selectedMat : crateMat;
  }

  function applyMaterials() {
    if (!API.mounted) return;
    const win = hasWinner();
    for (const c of crates.values()) {
      const selected = !win && c.item.id === API.selectedId;
      c.mesh.material = materialFor(c.item, selected);
    }
  }

  function buildCrates() {
    if (!API.mounted) return;
    for (const c of crates.values()) scene.remove(c.mesh);
    crates.clear();

    const layout = computeLayout(API.items);
    syncWinnerState();
    const now = performance.now();
    API.items.forEach((item, i) => {
      const base = layout[i] || { x: 0, y: 0.5, z: 0, rotY: 0 };
      const mesh = new THREE.Mesh(crateGeo, materialFor(item, item.id === API.selectedId));
      mesh.castShadow = !reduced;
      mesh.userData.id = item.id;
      scene.add(mesh);

      let support = null;
      if (base.support) {
        support = new THREE.Mesh(crateGeo, crateMat);
        support.castShadow = !reduced;
        scene.add(support);
      }

      const c = {
        item,
        mesh,
        support,
        base,
        introStart: now + i * 90,
        introT: reduced ? 1 : 0,
        lift: 0,
        jumpAt: 0,
      };
      mesh.position.set(base.x, reduced ? base.y : base.y + 3.4, base.z);
      mesh.rotation.set(reduced ? 0 : 0.14, reduced ? base.rotY : base.rotY - 0.22, reduced ? 0 : 0.07);
      if (support) {
        support.position.set(base.x, reduced ? base.y - 1 : base.y + 2.4, base.z);
        support.rotation.copy(mesh.rotation);
      }
      crates.set(item.id, c);
    });

    updateCamera(layout);
    if (reduced) {
      poseStatic();
      renderOnce();
    }
    updatePlaquePositions();
  }

  function computeLayout(items) {
    const n = items.length;
    const out = [];
    if (!n) return out;
    const BASE = 0.5;                                   // la caja apoya en el piso (y = 0)
    const winner = items[0] && items[0].result && items[0].result.winner;

    // REVELADO: podio limpio. Ganador al frente; 2.º/3.º visibles atrás a los lados.
    // El resto se oculta para no ensuciar la escena.
    if (winner) {
      out.push({ x: 0, y: BASE + 0.04, z: 0.62, rotY: 0, support: false, hero: true, scale: 2.0 });
      const podium = [
        { x: -4.0, y: BASE - 0.04, z: -0.68, rotY: -0.07, support: false, secondary: true, scale: 1.7 },
        { x: 4.0, y: BASE - 0.04, z: -0.68, rotY: 0.07, support: false, secondary: true, scale: 1.7 },
      ];
      for (let i = 1; i < n; i++) {
        if (i <= 2) out.push(podium[i - 1]);
        else out.push({ x: 0, y: BASE - 2, z: -8, rotY: 0, support: false, ghost: true, hidden: true });
      }
      return out;
    }

    if (n <= 3) {
      const pod = [
        { x: 0, y: BASE, z: 0.05, rotY: 0, support: false },
        { x: -2.15, y: BASE, z: 0.2, rotY: -0.14 },
        { x: 2.15, y: BASE, z: 0.2, rotY: 0.14 },
      ];
      for (let i = 0; i < n; i++) out.push(pod[i]);
      return out;
    }

    const twoRows = n > 6;
    if (!twoRows) {
      // Más separación horizontal para que las placas no se pisen (especialmente 6 nominados).
      const spread = n <= 3 ? 2.35 : n <= 4 ? 3.1 : n <= 6 ? 4.1 : 4.6;
      for (let i = 0; i < n; i++) {
        const t = (i / (n - 1)) * 2 - 1;
        out.push({
          x: t * spread,
          y: BASE,
          z: 0.45 * (1 - t * t) - 0.18,
          rotY: -t * 0.06,
        });
      }
      return out;
    }

    const front = Math.ceil(n / 2);
    const counts = [front, n - front];
    counts.forEach((count, r) => {
      const z = r === 0 ? 0.55 : -1.15;
      const spread = count <= 2 ? 1.05 : count === 3 ? 2.05 : 2.85;
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
        out.push({
          x: t * spread,
          y: BASE + (r === 1 ? 1 : 0),                  // la fila de atrás va sobre tarima
          z: z - 0.2 * Math.abs(t),
          rotY: -t * 0.08,
          support: r === 1,
        });
      }
    });
    return out;
  }

  /* La cámara se resuelve encajando el volumen real de las cajas (más el alto
     de la placa) dentro del escenario: así 3, 4 u 8 nominados llenan el panel
     sin quedar chicos ni recortarse. Se prueba de cerca hacia atrás y se usa la
     primera distancia donde todo entra, que es la más grande posible. */
  function updateCamera(layout) {
    if (!camera || !layout.length) return;
    const w = stage.clientWidth || 1;
    const h = stage.clientHeight || 1;
    const mobile = w < 720;
    const compact = !mobile && h < 560;
    const revealed = !!(layout[0] && layout[0].hero);
    const fov = mobile ? 50 : (revealed ? (compact ? 36 : 36) : (compact ? 36 : 40));
    const aspect = w / h;
    const pitch = mobile ? 0.36 : (revealed ? (compact ? 0.2 : 0.2) : (compact ? 0.24 : 0.26));                 // radianes de picado
    // En resultados NO usamos el solver: cámara fija y predecible (ver REVEAL_CAMERA_Z).
    const limitX = mobile ? 0.86 : 0.84;
    const limitY = compact ? 0.8 : 0.84;
    const topOf = p => p.y + 0.5 * (p.scale || 1);                             // tapa real de la caja escalada
    const plaquePx = Math.max(62, ...[...plaques.values()].map(el => el._h || 62));

    const tanHalf = Math.tan(fov * Math.PI / 360);
    const v = new THREE.Vector3();
    camera.fov = fov;
    camera.aspect = aspect;

    /* Placa que va sobre la tapa: 0.12 de aire + su alto en píxeles convertido
       a mundo con la distancia real de esa caja a la cámara. */
    const reserveFor = (p, z) => {
      const perPx = 2 * tanHalf * Math.max(1, z - p.z) / h;
      // placas de resultado: reserva justa para que no pisen la tapa
      const extra = p.hero ? 0.16 : (p.secondary ? 0.1 : 0);
      return 0.14 + extra + (plaquePx + 10) * perPx;
    };

    const place = (z, midY) => {
      camera.position.set(0, midY + z * Math.tan(pitch), z);
      camera.lookAt(0, midY, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    };

    const span = (z, midY) => {
      place(z, midY);
      const out = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
      const track = (x, y, zz) => {
        v.set(x, y, zz).project(camera);
        if (v.x < out.minX) out.minX = v.x;
        if (v.x > out.maxX) out.maxX = v.x;
        if (v.y < out.minY) out.minY = v.y;
        if (v.y > out.maxY) out.maxY = v.y;
      };
      for (const p of layout) {
        if (p.ghost) continue; // no encuadrar a los perdedores ocultos al fondo
        const s = p.scale || 1;
        const top = topOf(p);
        const half = 0.62 * s;
        for (const dx of [-half, 0, half]) {
          for (const dz of [-half, half]) {
            track(p.x + dx, p.y - 0.5 * s, p.z + dz);
            track(p.x + dx, top, p.z + dz);
          }
        }
        track(p.x, top + reserveFor(p, z), p.z);
      }
      return out;
    };

    const focus = layout.filter(p => !p.ghost);
    const used = focus.length ? focus : layout;
    const topAll = (z) => Math.max(...used.map(p => topOf(p) + (p.hero ? 0.34 : 0) + reserveFor(p, z)));
    let best = 12;
    const zMax = revealed ? 18.0001 : 16.0001;
    const zMin = revealed ? 1.8 : 2.6;
    for (let z = zMin; z <= zMax; z += 0.02) {
      const s = span(z, topAll(z) / 2);
      best = z;
      if (s.minX > -limitX && s.maxX < limitX && s.minY > -limitY && s.maxY < limitY) break;
    }

    /* El encuadre vertical se corrige con lo que realmente se proyecta: la
       perspectiva deja la fila de cajas un poco baja aunque el centro del
       volumen esté en el medio. Tres pasadas alcanzan. */
    let midY = topAll(best) / 2;
    for (let pass = 0; pass < 3; pass++) {
      const s = span(best, midY);
      const off = (s.minY + s.maxY) / 2;
      if (Math.abs(off) < 0.012) break;
      midY += off * tanHalf * best;
    }
    if (revealed) {
      // Valores FIJOS en resultados: sin solver, sin compensaciones por resize/FOV.
      // 6.2 ≈ 35% más cerca que los ~9.5 que resolvía el solver antes.
      const REVEAL_CAMERA_Z = 6.2;
      const REVEAL_MID_Y = 1.35;
      console.log('[awards-stage] revealed camera:', { z: REVEAL_CAMERA_Z, midY: REVEAL_MID_Y, fov, w, h });
      place(REVEAL_CAMERA_Z, REVEAL_MID_Y);
      return;
    }
    midY += 0.08;
    place(best, midY);
  }

  function hasWinner() {
    for (const c of crates.values()) if (c.item.result && c.item.result.winner) return true;
    return false;
  }

  function syncWinnerState() {
    const win = hasWinner();
    stage.classList.toggle('has-winner', win);
    stage.classList.toggle('is-revealed', win);
  }

  function poseStatic() {
    if (!API.mounted) return;
    const win = hasWinner();
    const focusId = (!win && API.selectedId) ? String(API.selectedId) : null;
    for (const c of crates.values()) {
      const selected = !win && c.item.id === API.selectedId;
      const isWinner = !!(c.item.result && c.item.result.winner);
      const ghost = !!c.base.ghost;
      const secondary = !!c.base.secondary;
      const focusSel = focusId && c.item.id === focusId;
      const focusDim = focusId && c.item.id !== focusId;
      // Foco sutil: avanza poco y no tapa a los de atrás.
      const z = c.base.z + (focusSel ? 0.32 : (focusDim ? -0.18 : 0));
      const y = c.base.y + (focusSel ? 0.06 : (focusDim ? -0.03 : 0)) + (selected ? 0.04 : 0);
      c.mesh.position.set(c.base.x, y, z);
      c.mesh.rotation.set(0, c.base.rotY, 0);
      c.mesh.visible = !c.base.hidden;
      const baseS = isWinner ? 2.0 : (secondary ? 1.7 : (ghost ? 0.78 : 1));
      const focusS = focusSel ? 1.06 : (focusDim ? 0.96 : 1);
      c.mesh.scale.setScalar(baseS * focusS * (selected && !isWinner ? 1.02 : 1));
      if (c.support) {
        c.support.visible = !c.base.hidden;
        c.support.position.set(c.base.x, y - 1, z);
        c.support.rotation.set(0, c.base.rotY, 0);
      }
      c._focusZ = z; c._focusY = y; c._focusS = baseS * focusS;
    }
    applyFocusLights(true);
    updateWinnerLight(performance.now());
    updatePlaquePositions();
  }

  function updateScene(now, dt) {
    const win = hasWinner();
    const focusId = (!win && API.selectedId) ? String(API.selectedId) : null;
    const k = Math.min(1, dt * 6);

    for (const c of crates.values()) {
      const selected = !win && c.item.id === API.selectedId;
      const hovered = !win && hoverId === c.item.id;
      const isWinner = !!(c.item.result && c.item.result.winner);
      const ghost = !!c.base.ghost;
      const secondary = !!c.base.secondary;
      const focusSel = focusId && c.item.id === focusId;
      const focusDim = focusId && c.item.id !== focusId;

      const targetLift = (selected ? 0.13 : (hovered ? 0.055 : 0));
      c.lift += (targetLift - c.lift) * Math.min(1, dt * 14);

      const t = easeOut(clamp01((now - c.introStart) / 780));
      c.introT = t;

      let jump = 0;
      let squash = 1;
      if (c.jumpAt) {
        const jt = (now - c.jumpAt) / 720;
        if (jt >= 1) {
          c.jumpAt = 0;
        } else {
          jump = Math.sin(jt * Math.PI * 3) * 0.24 * (1 - jt);
          squash = 1 - Math.sin(jt * Math.PI) * 0.07;
        }
      }

      // Foco sutil: que avance poco (no tape a los de atrás) y quede aire abajo.
      const targetZ = c.base.z + (focusSel ? 0.32 : (focusDim ? -0.18 : 0));
      const targetY = c.base.y + (focusSel ? 0.06 : (focusDim ? -0.03 : 0));
      c._focusZ = (c._focusZ == null ? targetZ : c._focusZ + (targetZ - c._focusZ) * k);
      c._focusY = (c._focusY == null ? targetY : c._focusY + (targetY - c._focusY) * k);

      const bob = (!win && (selected || isWinner)) ? Math.sin(now / 520) * 0.03 * t : 0;
      const y = c._focusY + (1 - t) * 3.4 + c.lift + bob + jump;
      c.mesh.position.set(c.base.x, y, c._focusZ);
      c.mesh.rotation.set((1 - t) * 0.14, c.base.rotY + (1 - t) * -0.22, (1 - t) * 0.07);
      c.mesh.visible = !c.base.hidden;
      if (c.support) {
        c.support.position.set(c.base.x, y - 1, c._focusZ);
        c.support.rotation.copy(c.mesh.rotation);
        c.support.visible = !c.base.hidden && t > 0.02;
      }

      const baseS = isWinner ? 2.0 : (secondary ? 1.7 : (ghost ? 0.78 : 1));
      const focusS = focusSel ? 1.06 : (focusDim ? 0.96 : 1);
      const targetS = baseS * focusS * (selected && !isWinner ? 1.02 : (hovered && !ghost ? 1.02 : 1));
      c._focusS = (c._focusS == null ? targetS : c._focusS + (targetS - c._focusS) * k);
      c.mesh.scale.set(c._focusS, c._focusS * squash, c._focusS);
    }


    applyFocusLights(false, now);
    updateWinnerLight(now);
    updatePlaquePositions();
  }

  function applyFocusLights(staticMode, now) {
    if (!focusLight || !ambient || !sunLight) return;
    const win = hasWinner();
    let target = null;
    if (!win && API.selectedId) target = crates.get(String(API.selectedId)) || null;

    if (target) {
      // Foco cálido que sigue suavemente a la caja seleccionada.
      const tx = target.mesh.position.x;
      const ty = target.mesh.position.y + 3.2;
      const tz = target.mesh.position.z + 2.4;
      if (staticMode || reduced) {
        focusLight.position.set(tx, ty, tz);
        if (focusLight.target) focusLight.target.position.set(target.mesh.position.x, target.mesh.position.y, target.mesh.position.z);
      } else {
        focusLight.position.x += (tx - focusLight.position.x) * 0.08;
        focusLight.position.y += (ty - focusLight.position.y) * 0.08;
        focusLight.position.z += (tz - focusLight.position.z) * 0.08;
        if (focusLight.target) {
          focusLight.target.position.x += (target.mesh.position.x - focusLight.target.position.x) * 0.12;
          focusLight.target.position.y += (target.mesh.position.y - focusLight.target.position.y) * 0.12;
          focusLight.target.position.z += (target.mesh.position.z - focusLight.target.position.z) * 0.12;
        }
      }
      if (focusLight.target) focusLight.target.updateMatrixWorld();
      const pulse = (!staticMode && !reduced && now) ? (Math.sin(now / 520) * 0.12) : 0;
      focusLight.intensity = 3.2 + pulse;
      ambient.intensity = 0.45;
      sunLight.intensity = 0.95;
    } else {
      focusLight.intensity = 0;
      if (focusLight.target) { focusLight.target.position.set(0, 0.5, 0); focusLight.target.updateMatrixWorld(); }
      ambient.intensity = 0.6;
      sunLight.intensity = 1.65;
    }
  }

  function updateWinnerLight(now) {
    if (!winnerLight) return;
    let winner = null;
    for (const c of crates.values()) {
      if (c.item.result && c.item.result.winner) { winner = c; break; }
    }
    if (!winner) {
      winnerLight.intensity = 0;
      return;
    }
    winnerLight.position.set(winner.mesh.position.x, winner.mesh.position.y + 1.15, winner.mesh.position.z + 0.5);
    winnerLight.intensity = reduced ? 3.6 : 3.6 + Math.sin((now || performance.now()) / 420) * 0.8;
  }

  function updatePlaquePositions() {
    if (!camera || !API.mounted) return;
    const w = stage.clientWidth || 1;
    const h = stage.clientHeight || 1;
    const v = new THREE.Vector3();
    let hasWinner = false;
    for (const c of crates.values()) { if (c.item.result && c.item.result.winner) { hasWinner = true; break; } }
    for (const c of crates.values()) {
      const el = plaques.get(c.item.id);
      if (!el) continue;
      const isWinner = !!(c.item.result && c.item.result.winner);
      const selected = !hasWinner && API.selectedId === c.item.id;
      const ghost = !!c.base.ghost;
      const secondary = !!c.base.secondary;
      // Un poco más arriba de la tapa para no pisar la madera.
      // En resultados la caja es grande: la placa va más arriba para liberar la cara/tapa.
      const topOffset = 0.52 * (c.mesh.scale ? c.mesh.scale.y : 1) + (isWinner ? 0.92 : (selected ? 0.36 : (secondary ? 0.72 : 0.24)));
      v.set(c.mesh.position.x, c.mesh.position.y + topOffset, c.mesh.position.z).project(camera);
      let x = (v.x * 0.5 + 0.5) * w;
      let y = (-v.y * 0.5 + 0.5) * h;
      // Seleccionada más grande/alta; no seleccionadas compactas para evitar solaparse.
      // En resultados, placas legibles pero proporcionadas a cajas grandes.
      const sc = isWinner ? 1.0 : (selected ? 1.04 : (secondary ? 0.95 : 0.76));
      const halfW = ((el._w || 120) * sc) / 2;
      const plaqueH = (el._h || 60) * sc;
      x = Math.max(halfW + 6, Math.min(w - halfW - 6, x));
      if (y - plaqueH < 8) y = plaqueH + 8;
      if (y > h + 40) y = h + 40;
      const onScreen = v.z < 1 && y > -6 && y < h + 70;
      const hide = !!c.base.hidden;
      const fade = ghost ? 0.18 : (selected || isWinner ? 1 : 0.96);
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%) scale(${sc})`;
      el.style.opacity = (!hide && onScreen && c.introT > 0.06) ? String(fade) : '0';
      el.style.zIndex = (isWinner || selected) ? '600' : String(100 + Math.round((c.mesh.position.z + (c.mesh.position.y || 0)) * 10));
      el.style.pointerEvents = hide ? 'none' : '';
    }
  }

  /* ---------- puntero ---------- */

  function bindPointer() {
    if (!raycaster) return;
    const hitId = (event) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const meshes = [];
      for (const c of crates.values()) meshes.push(c.mesh);
      const hit = raycaster.intersectObjects(meshes, false)[0];
      return hit && hit.object && hit.object.userData ? hit.object.userData.id || null : null;
    };

    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      const id = hitId(event);
      if (id !== hoverId) {
        hoverId = id;
        canvas.style.cursor = id ? 'pointer' : 'default';
      }
    }, { passive: true });

    canvas.addEventListener('pointerleave', () => {
      hoverId = null;
      canvas.style.cursor = 'default';
    });

    canvas.addEventListener('click', (event) => {
      const id = hitId(event);
      if (!id) return;
      stage.dispatchEvent(new CustomEvent('aw:select', { detail: { id }, bubbles: true }));
    });
  }

  /* ---------- bucle ---------- */

  function startLoop() {
    if (reduced || !API.mounted || frameId) return;
    lastTime = 0;
    frameId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (!frameId) return;
    cancelAnimationFrame(frameId);
    frameId = 0;
  }

  function tick(now) {
    frameId = requestAnimationFrame(tick);
    if (!lastTime) lastTime = now;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    updateScene(now, dt);
    renderOnce();
  }

  function renderOnce() {
    if (renderer && scene && camera) renderer.render(scene, camera);
  }

  function observeStage() {
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(entries => {
      visible = !!(entries[0] && entries[0].isIntersecting);
      if (visible) startLoop();
      else stopLoop();
    }, { rootMargin: '160px 0px' });
    io.observe(stage);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopLoop();
      else if (visible) startLoop();
    });
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => resize());
      ro.observe(stage);
    } else {
      window.addEventListener('resize', resize);
    }
  }
})();
