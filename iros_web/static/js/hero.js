import * as THREE from 'three';

const container = document.querySelector('#hero-art');
const canvas = document.querySelector('#iros-canvas');
const preference = window.matchMedia('(prefers-reduced-motion: reduce)');

function buildSculpture() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  camera.position.set(0, 0.15, 7.7);
  scene.add(new THREE.HemisphereLight(0xfff9ed, 0x8e7563, 1.8));
  const key = new THREE.DirectionalLight(0xfff6ea, 2.8);
  key.position.set(-3, 6, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 2.5);
  rim.position.set(4, 2, -3); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffcab5, 0.6);
  fill.position.set(3, -2, 4); scene.add(fill);

  // A small procedural studio environment provides reflections without a model or HDR download.
  const studio = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(12, 12, 12), new THREE.MeshBasicMaterial({ color: 0xe7dfd4, side: THREE.BackSide }));
  studio.add(room);
  for (const [x, y, z, sx, sy, sz] of [[-4, 3, 3, 1, 5, 4], [4, 4, 1, 1, 4, 5], [0, 5, 0, 5, 1, 5]]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    panel.position.set(x, y, z); studio.add(panel);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(studio, 0.03);
  scene.environment = environment.texture;
  pmrem.dispose();
  studio.traverse((object) => { object.geometry?.dispose(); if (object.material) object.material.dispose(); });

  const shape = new THREE.Shape();
  const h = 0.34, r = 0.055;
  shape.moveTo(-h + r, -h);
  shape.lineTo(h - r, -h); shape.quadraticCurveTo(h, -h, h, -h + r);
  shape.lineTo(h, h - r); shape.quadraticCurveTo(h, h, h - r, h);
  shape.lineTo(-h + r, h); shape.quadraticCurveTo(-h, h, -h, h - r);
  shape.lineTo(-h, -h + r); shape.quadraticCurveTo(-h, -h, -h + r, -h);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.64, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.045, bevelSegments: 5, steps: 1, curveSegments: 5 });
  geometry.center();

  const coral = new THREE.MeshPhysicalMaterial({ color: 0xe63d24, metalness: 0.12, roughness: 0.28, clearcoat: 0.75, clearcoatRoughness: 0.18, envMapIntensity: 0.65 });
  const warm = coral.clone(); warm.color.set(0xdb422e);
  const pale = coral.clone(); pale.color.set(0xf8a58c); pale.roughness = 0.32;
  const cream = coral.clone(); cream.color.set(0xece8dc); cream.metalness = 0.04;
  const sculpture = new THREE.Group();
  const pieces = [];
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        if ([x, y, z].filter((n) => n === 0).length > 1) continue;
        const material = x === 1 && y === -1 && z === 1 ? pale : (x === -1 && y === 1 && z === -1 ? cream : (z === -1 ? warm : coral));
        const mesh = new THREE.Mesh(geometry, material);
        const home = new THREE.Vector3(x * 0.78, y * 0.78, z * 0.78);
        mesh.position.copy(home); sculpture.add(mesh); pieces.push({ mesh, home });
      }
    }
  }
  sculpture.rotation.set(0.34, -0.58, -0.13);
  sculpture.position.set(0.1, 0.12, 0);
  scene.add(sculpture);

  const satellite1 = new THREE.Mesh(geometry, cream);
  satellite1.scale.setScalar(0.3); satellite1.position.set(-1.7, 1.4, -0.4); scene.add(satellite1);
  const satellite2 = new THREE.Mesh(geometry, pale);
  satellite2.scale.setScalar(0.22); satellite2.position.set(1.65, -1.2, 0.4); scene.add(satellite2);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128; shadowCanvas.height = 128;
  const context = shadowCanvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 3, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(64,43,20,0.22)'); gradient.addColorStop(0.5, 'rgba(64,43,20,0.08)'); gradient.addColorStop(1, 'rgba(64,43,20,0)');
  context.fillStyle = gradient; context.fillRect(0, 0, 128, 128);
  const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.5), new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity: 0.75 }));
  shadow.position.set(0.1, -1.72, -0.5); scene.add(shadow);

  let paused = preference.matches || document.body.classList.contains('motion-paused');
  let visible = true;
  let frame = 0;
  let progress = 0;
  let mouseX = 0, mouseY = 0;
  let currentX = 0, currentY = 0;
  let elapsed = 0, lastTime = performance.now();

  function render(time) {
    frame = 0;
    if (!paused && visible && !document.hidden) {
      elapsed += Math.min((time - lastTime) / 1000, 0.04);
      currentX += (mouseX - currentX) * 0.035;
      currentY += (mouseY - currentY) * 0.035;
      sculpture.rotation.y = -0.58 + Math.sin(elapsed * 0.23) * 0.22 + currentX * 0.28 + progress * 0.65;
      sculpture.rotation.x = 0.34 + Math.sin(elapsed * 0.34) * 0.07 + currentY * 0.18;
      sculpture.rotation.z = -0.13 + Math.sin(elapsed * 0.27) * 0.045;
      sculpture.position.y = 0.12 + Math.sin(elapsed * 0.7) * 0.065;
      for (const { mesh, home } of pieces) mesh.position.copy(home).multiplyScalar(1 + progress * 0.22);
      satellite1.rotation.set(elapsed * 0.2, elapsed * 0.24, 0.3);
      satellite1.position.y = 1.4 + Math.sin(elapsed * 0.8) * 0.1;
      satellite2.rotation.set(0.6, elapsed * -0.25, elapsed * 0.15);
      satellite2.position.y = -1.2 + Math.sin(elapsed * 0.9 + 1) * 0.08;
      shadow.material.opacity = 0.7 + Math.sin(elapsed * 0.7) * 0.1;
    }
    lastTime = time;
    renderer.render(scene, camera);
    if (!paused && visible && !document.hidden) frame = requestAnimationFrame(render);
  }
  function requestRender() {
    if (!frame) { lastTime = performance.now(); frame = requestAnimationFrame(render); }
  }
  function resize() {
    const { width, height } = container.getBoundingClientRect();
    renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); requestRender();
  }
  container.addEventListener('pointermove', (event) => {
    const bounds = container.getBoundingClientRect();
    mouseX = (event.clientX - bounds.left) / bounds.width * 2 - 1;
    mouseY = (event.clientY - bounds.top) / bounds.height * 2 - 1;
  }, { passive: true });
  container.addEventListener('pointerleave', () => { mouseX = 0; mouseY = 0; });
  window.addEventListener('scroll', () => {
    if (visible && !paused) progress = Math.min(Math.max(window.scrollY / 700, 0), 1);
  }, { passive: true });
  const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(container);
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) requestRender(); else { cancelAnimationFrame(frame); frame = 0; }
  });
  visibilityObserver.observe(container);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; } else if (visible) requestRender();
  });
  window.addEventListener('iros:motion', (event) => {
    paused = event.detail.paused;
    if (paused) { cancelAnimationFrame(frame); frame = 0; }
    requestRender();
  });
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault(); cancelAnimationFrame(frame); frame = 0; container.classList.remove('is-ready'); container.dataset.renderer = 'fallback';
  });
  canvas.addEventListener('webglcontextrestored', () => window.location.reload());
  resize();
  renderer.render(scene, camera);
  container.classList.add('is-ready'); container.dataset.renderer = 'threejs';
  requestRender();
  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(frame); resizeObserver.disconnect(); visibilityObserver.disconnect();
    geometry.dispose(); [coral, warm, pale, cream].forEach((material) => material.dispose());
    shadow.geometry.dispose(); shadow.material.dispose(); shadowTexture.dispose(); environment.dispose(); renderer.dispose();
  }, { once: true });
}

try { buildSculpture(); }
catch (error) {
  container.dataset.renderer = 'fallback';
  console.warn('Iros: WebGL no disponible; se muestra la composición alternativa.', error.message);
}
