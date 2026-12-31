/* ============================================================================
   Axis Sales Corporation — Solid Procedural Three.js 3D Engine
   Single shared offscreen WebGLRenderer paints real solid 3D metallic models
   onto fast 2D canvases (Hero + 6 Category Cards + Interactive Product Modal)
   so we NEVER hit browser WebGL context limits and keep silky 60fps.
   ============================================================================ */

(() => {
  const MODELS = {};
  let renderer = null;
  let envMap = null;
  let sharedReady = false;
  let activeEntries = new Map(); // canvasEl -> entry
  let rafId = null;

  function checkThree() {
    return typeof window.THREE !== 'undefined';
  }

  /* ---------- Procedural Studio Softbox Environment Map ---------- */
  function buildStudioEnv(THREE, r) {
    const pmrem = new THREE.PMREMGenerator(r);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0c1c36);

    const addPanel = (w, h, color, intensity, pos, rot) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
      );
      m.position.set(pos[0], pos[1], pos[2]);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      envScene.add(m);
    };

    // Bright overhead softbox + crisp cool side strips + warm rim bounce
    addPanel(24, 14, 0xffffff, 2.2, [0, 12, 0], [Math.PI / 2, 0, 0]);
    addPanel(16, 12, 0xe8f1ff, 1.8, [12, 4, 8], [0, -Math.PI / 3, 0]);
    addPanel(14, 10, 0xffffff, 1.5, [-12, 3, 6], [0, Math.PI / 2.6, 0]);
    addPanel(18, 8, 0x3b82f6, 0.9, [0, 2, -14], [0, 0, 0]);
    addPanel(22, 16, 0xdbeafe, 0.55, [0, -9, 0], [-Math.PI / 2, 0, 0]);

    const rt = pmrem.fromScene(envScene, 0.035);
    pmrem.dispose();
    return rt.texture;
  }

  /* ---------- Shared Materials (Brushed Steel, Dark Gunmetal, NBR, Spring) ---------- */
  function makeMaterials(THREE) {
    // Procedural subtle brushed-metal normal/roughness canvas texture
    const tCanvas = document.createElement('canvas');
    tCanvas.width = 256;
    tCanvas.height = 256;
    const tCtx = tCanvas.getContext('2d');
    tCtx.fillStyle = '#c8ced6';
    tCtx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const v = 175 + Math.floor(Math.sin(y * 0.7) * 14 + (Math.random() - 0.5) * 26);
      tCtx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
      tCtx.fillRect(0, y, 256, 1);
    }
    const brushTex = new THREE.CanvasTexture(tCanvas);
    brushTex.wrapS = THREE.RepeatWrapping;
    brushTex.wrapT = THREE.RepeatWrapping;
    brushTex.repeat.set(2, 2);

    // Helical coil stripe texture for oil seal garter spring
    const sCanvas = document.createElement('canvas');
    sCanvas.width = 256;
    sCanvas.height = 32;
    const sCtx = sCanvas.getContext('2d');
    sCtx.fillStyle = '#e2e8f0';
    sCtx.fillRect(0, 0, 256, 32);
    for (let x = 0; x < 256; x += 4) {
      sCtx.fillStyle = '#1e293b';
      sCtx.fillRect(x, 0, 2, 32);
    }
    const springTex = new THREE.CanvasTexture(sCanvas);
    springTex.wrapS = THREE.RepeatWrapping;
    springTex.wrapT = THREE.RepeatWrapping;
    springTex.repeat.set(4, 1);

    return {
      chrome: new THREE.MeshStandardMaterial({
        color: 0xe6ecf4,
        metalness: 0.94,
        roughness: 0.22,
        map: brushTex,
        envMapIntensity: 1.35
      }),
      steel: new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        metalness: 0.88,
        roughness: 0.30,
        map: brushTex,
        envMapIntensity: 1.2
      }),
      darkSteel: new THREE.MeshStandardMaterial({
        color: 0x3b4859,
        metalness: 0.78,
        roughness: 0.36,
        envMapIntensity: 1.1
      }),
      slotDark: new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        metalness: 0.2,
        roughness: 0.85
      }),
      nbr: new THREE.MeshStandardMaterial({
        color: 0x262d36,
        metalness: 0.08,
        roughness: 0.68,
        envMapIntensity: 0.65
      }),
      nbrLip: new THREE.MeshStandardMaterial({
        color: 0x1b2028,
        metalness: 0.05,
        roughness: 0.55,
        envMapIntensity: 0.75
      }),
      spring: new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        metalness: 0.96,
        roughness: 0.22,
        map: springTex,
        envMapIntensity: 1.4
      }),
      accentBlue: new THREE.MeshStandardMaterial({
        color: 0x0046ad,
        metalness: 0.35,
        roughness: 0.4,
        envMapIntensity: 1.0
      }),
      turntable: new THREE.MeshStandardMaterial({
        color: 0xe5ebf5,
        metalness: 0.15,
        roughness: 0.55,
        envMapIntensity: 0.7
      })
    };
  }

  /* ---------- Helper: Notched Ring (Lock Nut KM / HM) ---------- */
  function buildNotchedNut(THREE, outerR, innerR, depth, notches, notchW, notchD, mat) {
    const shape = new THREE.Shape();
    const steps = 128;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      let r = outerR;
      for (let n = 0; n < notches; n++) {
        const na = (n / notches) * Math.PI * 2;
        let diff = Math.abs(Math.atan2(Math.sin(a - na), Math.cos(a - na)));
        if (diff < notchW) {
          r = outerR - notchD;
          break;
        }
      }
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
    shape.holes.push(hole);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: depth * 0.09,
      bevelSize: 0.025,
      bevelSegments: 3,
      curveSegments: 48
    });
    geo.center();
    const mesh = new THREE.Mesh(geo, mat);
    return mesh;
  }

  /* ---------- Helper: Multi-Tab Lock Washer (MB) ---------- */
  function buildStarWasher(THREE, innerR, midR, outerR, thick, tabs, mat) {
    const shape = new THREE.Shape();
    const steps = 256;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const sector = ((a % (Math.PI * 2 / tabs)) + Math.PI * 2 / tabs) % (Math.PI * 2 / tabs);
      const frac = sector / (Math.PI * 2 / tabs);
      const r = (frac > 0.24 && frac < 0.72) ? outerR : midR;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    // Inner bore with inward keyway tongue at top (+Y)
    const hole = new THREE.Path();
    const hSteps = 96;
    for (let i = 0; i <= hSteps; i++) {
      const a = Math.PI * 2 - (i / hSteps) * Math.PI * 2;
      const diffTop = Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2)));
      const r = diffTop < 0.14 ? innerR - 0.12 : innerR;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) hole.moveTo(x, y);
      else hole.lineTo(x, y);
    }
    shape.holes.push(hole);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thick,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2
    });
    geo.center();
    return new THREE.Mesh(geo, mat);
  }

  /* ---------- Build All 6 Precision Solid SKF Component Models ---------- */
  function createModel(THREE, catId, mats) {
    const group = new THREE.Group();

    if (catId === 'adapter-sleeves') {
      // Tapered split steel sleeve (1:12 taper) with C-gap
      const pts = [
        new THREE.Vector2(0.56, -0.78),
        new THREE.Vector2(0.76, -0.78),
        new THREE.Vector2(0.84, 0.78),
        new THREE.Vector2(0.56, 0.78),
        new THREE.Vector2(0.56, -0.78)
      ];
      const sleeveGeo = new THREE.LatheGeometry(pts, 64, 0.08, Math.PI * 2 - 0.16);
      sleeveGeo.rotateX(Math.PI / 2);
      const sleeve = new THREE.Mesh(sleeveGeo, mats.steel);
      group.add(sleeve);

      // Machined external thread rings at threaded end
      for (let i = 0; i < 6; i++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.762, 0.02, 10, 48),
          mats.chrome
        );
        ring.position.z = -0.35 - i * 0.068;
        group.add(ring);
      }

      // Dark inner slit marker to emphasize split design
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 1.54), mats.slotDark);
      slit.position.set(0.0, 0.68, 0.0);
      group.add(slit);

      // Mounted MB tabbed lock washer
      const washer = buildStarWasher(THREE, 0.71, 0.88, 1.07, 0.07, 15, mats.darkSteel);
      washer.position.z = -0.42;
      group.add(washer);

      // Mounted KM slotted lock nut
      const nut = buildNotchedNut(THREE, 1.02, 0.70, 0.24, 4, 0.16, 0.11, mats.chrome);
      nut.position.z = -0.61;
      group.add(nut);

      group.rotation.y = 0.55;
      group.rotation.x = 0.12;
    }

    else if (catId === 'withdrawal-sleeves') {
      // Heavy oil-injection OH .. H sleeve with central oil distribution groove
      const pts = [
        new THREE.Vector2(0.62, -0.76),
        new THREE.Vector2(0.84, -0.76),
        new THREE.Vector2(0.86, -0.10),
        new THREE.Vector2(0.81, -0.04),
        new THREE.Vector2(0.81, 0.04),
        new THREE.Vector2(0.86, 0.10),
        new THREE.Vector2(0.95, 0.76),
        new THREE.Vector2(0.62, 0.76),
        new THREE.Vector2(0.62, -0.76)
      ];
      const bodyGeo = new THREE.LatheGeometry(pts, 72, 0.06, Math.PI * 2 - 0.12);
      bodyGeo.rotateX(Math.PI / 2);
      group.add(new THREE.Mesh(bodyGeo, mats.steel));

      // Dark oil groove band
      const groove = new THREE.Mesh(new THREE.TorusGeometry(0.815, 0.025, 10, 64), mats.slotDark);
      group.add(groove);

      // Heavy HM 6-slot lock nut
      const hmNut = buildNotchedNut(THREE, 1.12, 0.76, 0.30, 6, 0.13, 0.11, mats.chrome);
      hmNut.position.z = -0.62;
      group.add(hmNut);

      // 6 oil-injection bore holes on front collar
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.25;
        const duct = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.09, 14), mats.slotDark);
        duct.rotation.x = Math.PI / 2;
        duct.position.set(Math.cos(a) * 0.94, Math.sin(a) * 0.94, -0.76);
        group.add(duct);
      }

      // MS locking clip tab at top
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.10), mats.darkSteel);
      clip.position.set(0, 1.02, -0.76);
      group.add(clip);

      group.rotation.y = 0.55;
      group.rotation.x = 0.12;
    }

    else if (catId === 'lock-nuts') {
      // Precision solid KM lock nut with 4 slots + internal thread ridges
      const nut = buildNotchedNut(THREE, 1.08, 0.72, 0.34, 4, 0.16, 0.11, mats.chrome);
      group.add(nut);

      for (let i = -3; i <= 3; i++) {
        const th = new THREE.Mesh(new THREE.TorusGeometry(0.726, 0.018, 10, 56), mats.darkSteel);
        th.position.z = i * 0.044;
        group.add(th);
      }

      group.rotation.y = 0.6;
      group.rotation.x = 0.1;
    }

    else if (catId === 'lock-washers') {
      // Authentic multi-tab MB lock washer with inner key tongue
      const w = buildStarWasher(THREE, 0.66, 0.87, 1.12, 0.10, 16, mats.darkSteel);
      group.add(w);
      // Slight bevel gleam ring
      const innerRim = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.012, 8, 64), mats.steel);
      innerRim.position.z = 0.056;
      group.add(innerRim);

      group.rotation.y = 0.58;
      group.rotation.x = 0.1;
    }

    else if (catId === 'locating-rings') {
      // Precision C-shaped split FRB stabilizing ring
      const shape = new THREE.Shape();
      const startA = 0.42;
      const endA = Math.PI * 2 - 0.42;
      const segs = 96;
      for (let i = 0; i <= segs; i++) {
        const a = startA + (i / segs) * (endA - startA);
        const x = Math.cos(a) * 1.06;
        const y = Math.sin(a) * 1.06;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      for (let i = segs; i >= 0; i--) {
        const a = startA + (i / segs) * (endA - startA);
        shape.lineTo(Math.cos(a) * 0.90, Math.sin(a) * 0.90);
      }
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.28,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 3
      });
      geo.center();
      const ring = new THREE.Mesh(geo, mats.chrome);
      ring.rotation.z = -0.35;
      group.add(ring);
      group.rotation.y = 0.55;
      group.rotation.x = 0.12;
    }

    else if (catId === 'oil-seals') {
      // HMSA10 RG Cutaway-inspired solid radial shaft seal (ribbed rubber OD + steel case + garter spring)
      const outerPts = [
        new THREE.Vector2(0.76, -0.22),
        new THREE.Vector2(1.06, -0.22),
        new THREE.Vector2(1.09, -0.17),
        new THREE.Vector2(1.06, -0.11),
        new THREE.Vector2(1.09, -0.05),
        new THREE.Vector2(1.06, 0.01),
        new THREE.Vector2(1.09, 0.07),
        new THREE.Vector2(1.06, 0.13),
        new THREE.Vector2(1.09, 0.18),
        new THREE.Vector2(1.05, 0.22),
        new THREE.Vector2(0.86, 0.22),
        new THREE.Vector2(0.86, 0.10),
        new THREE.Vector2(0.71, 0.04),
        new THREE.Vector2(0.68, -0.02),
        new THREE.Vector2(0.74, -0.12),
        new THREE.Vector2(0.76, -0.22)
      ];
      const nbrGeo = new THREE.LatheGeometry(outerPts, 72);
      nbrGeo.rotateX(Math.PI / 2);
      group.add(new THREE.Mesh(nbrGeo, mats.nbr));

      // Steel inner reinforcement casing ring visible on front face
      const caseGeo = new THREE.RingGeometry(0.84, 0.99, 64);
      const caseMesh = new THREE.Mesh(caseGeo, mats.chrome);
      caseMesh.position.z = 0.19;
      group.add(caseMesh);

      const caseRear = new THREE.Mesh(new THREE.RingGeometry(0.84, 0.99, 64), mats.chrome);
      caseRear.rotation.y = Math.PI;
      caseRear.position.z = -0.21;
      group.add(caseRear);

      // Helical stainless garter spring inside sealing lip groove
      const spring = new THREE.Mesh(
        new THREE.TorusGeometry(0.735, 0.042, 16, 80),
        mats.spring
      );
      spring.position.z = 0.07;
      group.add(spring);

      // Secondary outer dust lip highlight
      const dustLip = new THREE.Mesh(
        new THREE.TorusGeometry(0.695, 0.028, 12, 64),
        mats.nbrLip
      );
      dustLip.position.z = -0.10;
      group.add(dustLip);

      group.rotation.y = 0.55;
      group.rotation.x = 0.12;
    }

    return group;
  }

  /* ---------- Build Shared Offscreen WebGL Renderer ---------- */
  function ensureRenderer() {
    if (sharedReady) return true;
    if (!checkThree()) return false;
    try {
      const THREE = window.THREE;
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(480, 360, false);
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;

      envMap = buildStudioEnv(THREE, renderer);
      const mats = makeMaterials(THREE);

      ['adapter-sleeves', 'withdrawal-sleeves', 'lock-nuts', 'lock-washers', 'locating-rings', 'oil-seals'].forEach((id) => {
        const scene = new THREE.Scene();
        scene.environment = envMap;

        // Crisp 3-point studio lighting
        const key = new THREE.DirectionalLight(0xffffff, 1.35);
        key.position.set(4, 6, 5);
        scene.add(key);

        const fill = new THREE.DirectionalLight(0xbfdbfe, 0.75);
        fill.position.set(-5, 2, 4);
        scene.add(fill);

        const rim = new THREE.DirectionalLight(0xffffff, 0.85);
        rim.position.set(0, 3, -6);
        scene.add(rim);

        const amb = new THREE.AmbientLight(0xdbeafe, 0.45);
        scene.add(amb);

        // Showroom turntable pedestal directly underneath the solid model
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(1.18, 1.24, 0.055, 64),
          mats.turntable
        );
        base.position.y = -1.26;
        scene.add(base);

        const rimRing = new THREE.Mesh(
          new THREE.TorusGeometry(1.20, 0.015, 10, 72),
          mats.accentBlue
        );
        rimRing.rotation.x = Math.PI / 2;
        rimRing.position.y = -1.23;
        scene.add(rimRing);

        const model = createModel(THREE, id, mats);
        model.position.y = 0.04;
        scene.add(model);

        const camera = new THREE.PerspectiveCamera(32, 4 / 3, 0.1, 100);
        camera.position.set(0, 0.62, 4.15);
        camera.lookAt(0, -0.1, 0);

        MODELS[id] = { scene, model, camera };
      });

      sharedReady = true;
      return true;
    } catch (e) {
      console.warn('Axis 3D fallback:', e);
      return false;
    }
  }

  /* ---------- Render Loop (paints all registered 2D canvases from 1 WebGL context) ---------- */
  let lastTick = performance.now();
  function tick(now) {
    rafId = requestAnimationFrame(tick);
    if (!sharedReady || activeEntries.size === 0) return;

    const dt = Math.min(0.05, (now - lastTick) / 1000);
    lastTick = now;

    // Clean up detached canvases
    activeEntries.forEach((entry, canvas) => {
      if (!document.body.contains(canvas)) activeEntries.delete(canvas);
    });

    activeEntries.forEach((entry, canvas) => {
      const m = MODELS[entry.catId];
      if (!m) return;

      if (entry.autoSpin && !entry.dragging) {
        entry.rotY += dt * entry.speed;
      }

      // Compute viewport aspect cleanly
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;

      // Only draw visible canvases
      if (rect.bottom < -40 || rect.top > window.innerHeight + 40) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const cw = Math.max(240, Math.min(640, Math.round(rect.width * dpr)));
      const ch = Math.max(180, Math.min(480, Math.round(rect.height * dpr)));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }

      renderer.setSize(cw, ch, false);
      m.camera.aspect = cw / ch;
      m.camera.position.set(0, 1.05 + entry.rotX * 0.55, entry.zoom);
      m.camera.lookAt(0, -0.22, 0);
      m.camera.updateProjectionMatrix();

      m.model.rotation.set(entry.rotX, entry.rotY + entry.phase, 0);
      renderer.render(m.scene, m.camera);

      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(renderer.domElement, 0, 0, cw, ch);
    });
  }

  /* ---------- Interactive Drag-to-Rotate & Wheel Zoom ---------- */
  function attachInteractive(canvas, entry) {
    let lastX = 0, lastY = 0;
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'none';

    canvas.addEventListener('pointerdown', (e) => {
      entry.dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
      canvas.style.cursor = 'grabbing';
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!entry.dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      entry.rotY += dx * 0.012;
      entry.rotX = Math.max(-0.95, Math.min(0.95, entry.rotX + dy * 0.009));
    });

    const stop = () => {
      entry.dragging = false;
      canvas.style.cursor = 'grab';
    };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);

    if (entry.allowZoom) {
      canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        entry.zoom = Math.max(3.4, Math.min(7.8, entry.zoom + e.deltaY * 0.003));
      }, { passive: false });
    }
  }

  /* ---------- Public API ---------- */
  window.AXIS_3D = {
    isSupported() {
      return ensureRenderer();
    },

    mount(canvas, catId, opts = {}) {
      if (!canvas || !ensureRenderer() || !MODELS[catId]) return null;
      const entry = {
        catId,
        rotY: opts.rotY ?? 0.55,
        rotX: opts.rotX ?? 0.14,
        phase: opts.phase ?? 0,
        speed: opts.speed ?? 0.65,
        zoom: opts.zoom ?? 4.05,
        autoSpin: opts.autoSpin !== false,
        dragging: false,
        allowZoom: Boolean(opts.allowZoom)
      };
      activeEntries.set(canvas, entry);
      if (opts.interactive) attachInteractive(canvas, entry);
      if (!rafId) {
        lastTick = performance.now();
        rafId = requestAnimationFrame(tick);
      }
      return entry;
    },

    setCategory(canvas, catId) {
      const entry = activeEntries.get(canvas);
      if (entry && MODELS[catId]) entry.catId = catId;
    },

    toggleSpin(canvas) {
      const entry = activeEntries.get(canvas);
      if (!entry) return false;
      entry.autoSpin = !entry.autoSpin;
      return entry.autoSpin;
    },

    resetView(canvas) {
      const entry = activeEntries.get(canvas);
      if (!entry) return;
      entry.rotY = 0.55;
      entry.rotX = 0.14;
      entry.zoom = 5.25;
      entry.autoSpin = true;
    },

    unmount(canvas) {
      activeEntries.delete(canvas);
    }
  };
})();
