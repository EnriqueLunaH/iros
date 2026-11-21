import { t } from './i18n.mjs';
import * as THREE from 'three';

const container = document.querySelector('#hero-art');
const canvas = document.querySelector('#iros-canvas');
const illustration = container.querySelector('.shop-fallback');
const motionButton = document.querySelector('.motion-toggle');
const progress = document.querySelector('.scene-progress');
const stepLabel = document.querySelector('#scene-step');
const caption = document.querySelector('#scene-caption');
const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
const captions = [
  t('Entra a tu tienda de siempre.'),
  t('Elige lo que necesitas.'),
  t('El tendero le pide la compra a Roni.'),
  t('Escanea el QR desde tu celular.'),
  t('Listo. La compra los conecta a ambos.'),
];

function showScene(ready) {
  container.dataset.renderer = ready ? 'threejs' : 'fallback';
  illustration.hidden = ready;
  canvas.hidden = motionButton.hidden = progress.hidden = stepLabel.hidden = !ready;
  if (!ready) caption.textContent = t('Del QR a la compra confirmada.');
}

// One silent, procedural scene. No models, audio, video or remote assets.
function buildShop() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  scene.fog = new THREE.Fog(0xeeede5, 10, 24);
  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 45);
  scene.add(camera);
  const ambient = new THREE.HemisphereLight(0xfff8e9, 0xb6b7a0, 2.8);
  scene.add(ambient);
  const sunlight = new THREE.DirectionalLight(0xfff3dd, 3.2);
  sunlight.position.set(-3, 7, 6); scene.add(sunlight);
  const fill = new THREE.DirectionalLight(0xffffff, 1.3);
  fill.position.set(5, 3, 0); scene.add(fill);

  const materials = new Set(), geometries = new Set(), textures = new Set();
  function material(color, extra = {}) {
    const value = new THREE.MeshStandardMaterial({ color, roughness: .85, ...extra });
    materials.add(value); return value;
  }
  const palette = {
    wall: material(0xe6e7d9), wood: material(0xc68c69), edge: material(0xe7c9a3),
    shelf: material(0x9baf9a), coral: material(0xd96b50), cream: material(0xffefd3),
    green: material(0x7e9672), dark: material(0x38473d), skin: material(0xc58f69),
    shirt: material(0xf2e9d8), apron: material(0x657f6b), hair: material(0x4b4135),
    milk: material(0xe9ebd9), label: material(0xf9f1d9), tile: material(0xe9e9dd),
  };
  function mesh(geometry, surface, parent, position = [0, 0, 0]) {
    geometries.add(geometry);
    const item = new THREE.Mesh(geometry, surface);
    item.position.set(...position); parent.add(item); return item;
  }
  function box(parent, size, position, surface) {
    return mesh(new THREE.BoxGeometry(...size), surface, parent, position);
  }
  function sphere(parent, radius, position, surface, scale = [1, 1, 1]) {
    const item = mesh(new THREE.SphereGeometry(radius, 20, 14), surface, parent, position);
    item.scale.set(...scale); return item;
  }
  function limb(parent, from, to, radius, surface) {
    const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to);
    const item = mesh(new THREE.CylinderGeometry(radius, radius * 1.06, start.distanceTo(end), 12), surface, parent);
    item.position.copy(start).add(end).multiplyScalar(.5);
    item.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(start).normalize());
    return item;
  }
  function moveLimb(item, from, to) {
    const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to);
    item.position.copy(start).add(end).multiplyScalar(.5);
    item.scale.y = start.distanceTo(end) / item.geometry.parameters.height;
    item.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(start).normalize());
  }
  function panel(width, height, draw) {
    const surface = document.createElement('canvas'); surface.width = width; surface.height = height;
    draw(surface.getContext('2d'), width, height);
    const texture = new THREE.CanvasTexture(surface);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
    textures.add(texture);
    const face = new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: .01 }); materials.add(face); return face;
  }
  function text(context, value, x, y, size, color = '#38473d', weight = 500) {
    context.fillStyle = color; context.font = `${weight} ${size}px Inter, Arial, sans-serif`;
    context.textAlign = 'center'; context.fillText(value, x, y);
  }
  function sign(parent, value, size, position, background = '#e6e7d9', color = '#536954') {
    const face = panel(768, 160, (context) => {
      context.fillStyle = background; context.fillRect(0, 0, 768, 160);
      text(context, value, 384, 99, 43, color, 600);
    });
    return mesh(new THREE.PlaneGeometry(...size), face, parent, position);
  }

  const shop = new THREE.Group(); scene.add(shop);
  // A small neighbourhood shop, kept intentionally simple.
  const floor = material(0xdedfcf);
  box(shop, [18, .12, 24], [0, -.08, 0], floor);
  for (let x = -6; x <= 6; x++) {
    for (let z = -5; z <= 9; z++) {
      if ((x + z) % 2 === 0) box(shop, [.98, .008, .98], [x, -.012, z], palette.tile);
    }
  }
  box(shop, [14, 5, .16], [0, 2.4, -4.4], palette.wall);
  box(shop, [.16, 5, 16], [-4.8, 2.4, 2], palette.wall);
  box(shop, [.16, 5, 16], [4.8, 2.4, 2], palette.wall);
  sign(shop, t('LA TIENDA DE SIEMPRE'), [3.9, .8], [0, 3.25, -4.28]);
  for (let i = 0; i < 12; i++) {
    box(shop, [.49, .14, .8], [-2.7 + i * .49, 3.85, -3.6], i % 2 ? palette.cream : palette.coral);
    sphere(shop, .245, [-2.7 + i * .49, 3.74, -3.18], i % 2 ? palette.cream : palette.coral, [1, .45, .3]);
  }
  function product(kind, parent, position) {
    const group = new THREE.Group(); parent.add(group); group.position.set(...position);
    if (kind === 'milk') {
      box(group, [.24, .43, .23], [0, .215, 0], palette.milk);
      const roof = mesh(new THREE.CylinderGeometry(.17, .17, .25, 3), palette.milk, group, [0, .47, 0]);
      roof.rotation.z = Math.PI / 2; roof.rotation.y = Math.PI / 2;
      box(group, [.247, .12, .237], [0, .2, 0], palette.green);
    } else {
      mesh(new THREE.CylinderGeometry(.12, .14, .35, 16), palette.coral, group, [0, .175, 0]);
      mesh(new THREE.CylinderGeometry(.13, .13, .035, 16), palette.cream, group, [0, .365, 0]);
      box(group, [.18, .12, .012], [0, .18, .122], palette.label);
    }
    return group;
  }
  function shelving(x, z) {
    const group = new THREE.Group(); group.position.set(x, 0, z); shop.add(group);
    box(group, [1.65, 2.3, .12], [0, 1.15, -.3], palette.shelf);
    [-.78, .78].forEach((side) => box(group, [.09, 2.35, .7], [side, 1.15, 0], palette.shelf));
    [.35, 1.05, 1.75].forEach((y, row) => {
      box(group, [1.65, .08, .75], [0, y, 0], palette.edge);
      for (let i = 0; i < 4; i++) product(row % 2 ? 'milk' : 'coffee', group, [-.56 + i * .37, y + .04, 0]);
    });
    return group;
  }
  shelving(-2.7, -3.8); shelving(2.7, -3.8);
  const aisle = shelving(-1.65, 2.4); aisle.rotation.y = .25;
  sign(aisle, t('ELIGE ALGO RICO'), [1.5, .31], [0, 2.55, .04], '#eeede5');
  // Entrance posts pass the first-person camera at the start.
  [-1.8, 1.8].forEach((x) => box(shop, [.13, 4.3, .17], [x, 2.1, 5.3], palette.green));
  box(shop, [3.7, .15, .17], [0, 4.2, 5.3], palette.green);
  box(shop, [3.5, 1.06, 1.15], [.1, .53, -1.9], palette.wood);
  box(shop, [3.68, .16, 1.3], [.1, 1.14, -1.9], palette.edge);
  for (let i = 0; i < 11; i++) box(shop, [.022, .9, .012], [-1.45 + i * .3, .54, -1.318], palette.edge);
  sign(shop, 'IROS', [1.1, .32], [.1, .65, -1.31], '#c68c69', '#ffefd3');

  // The customer sees only their own hands and the shopkeeper.
  const keeper = new THREE.Group(); keeper.position.set(.15, 0, -2.65); scene.add(keeper);
  const torso = mesh(new THREE.CapsuleGeometry(.32, .46, 6, 16), palette.shirt, keeper, [0, 1.53, 0]); torso.scale.x = 1.15;
  box(keeper, [.55, .72, .17], [0, 1.4, .27], palette.apron);
  limb(keeper, [-.2, 1.97, .22], [-.16, 1.68, .37], .035, palette.apron);
  limb(keeper, [.2, 1.97, .22], [.16, 1.68, .37], .035, palette.apron);
  sphere(keeper, .29, [0, 2.18, 0], palette.skin, [.88, 1.1, .9]);
  sphere(keeper, .285, [0, 2.34, -.04], palette.hair, [.94, .55, .91]);
  [-.105, .105].forEach((x) => sphere(keeper, .019, [x, 2.22, .24], palette.dark));
  sphere(keeper, .045, [0, 2.14, .265], palette.skin, [.55, .7, .7]);
  const smile = new THREE.EllipseCurve(0, 0, .066, .037, Math.PI, Math.PI * 2, false);
  const smileLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(smile.getPoints(20)), new THREE.LineBasicMaterial({ color: 0x654737 }));
  smileLine.position.set(0, 2.09, .254); keeper.add(smileLine);
  geometries.add(smileLine.geometry); materials.add(smileLine.material);
  limb(keeper, [.34, 1.8, 0], [.58, 1.39, .35], .115, palette.shirt);
  limb(keeper, [.58, 1.39, .35], [.43, 1.25, .7], .085, palette.skin);
  sphere(keeper, .105, [.43, 1.25, .7], palette.skin);
  const upperArm = limb(scene, [-.19, 1.79, -2.65], [-.48, 1.4, -2.4], .11, palette.shirt);
  const forearm = limb(scene, [-.48, 1.4, -2.4], [-.4, 1.2, -2.1], .08, palette.skin);
  const merchantHand = sphere(scene, .11, [-.4, 1.2, -2.1], palette.skin);

  function screen(mode) {
    return panel(384, 672, (context, width, height) => {
      context.fillStyle = mode === 'success' ? '#edf3dd' : '#faf9f3'; context.fillRect(0, 0, width, height);
      text(context, 'IROS', 192, 75, 32, '#38473d', 750);
      if (mode === 'voice') {
        text(context, t('RONI · TU ASISTENTE'), 192, 126, 16, '#697563', 600);
        context.fillStyle = '#ed5d43'; context.beginPath(); context.arc(192, 265, 70, 0, Math.PI * 2); context.fill();
        for (let i = 0; i < 7; i++) {
          const h = [22, 44, 63, 80, 63, 44, 22][i];
          context.fillStyle = '#fff5e7'; context.fillRect(145 + i * 14, 265 - h / 2, 8, h);
        }
        text(context, t('Te escucho'), 192, 396, 29, '#38473d', 600);
        text(context, t('Un café y una leche.'), 192, 446, 22);
        text(context, t('Preparando tu compra…'), 192, 575, 17, '#697563');
      } else if (mode === 'qr') {
        text(context, t('TU COMPRA ESTÁ LISTA'), 192, 139, 18, '#697563', 600);
        drawQr(context, 70, 188, 244);
        text(context, '$125.00', 192, 504, 42, '#38473d', 650);
        text(context, t('Escanea desde Iros'), 192, 558, 21);
        text(context, t('QR ILUSTRATIVO'), 192, 613, 14, '#697563');
      } else if (mode === 'scan') {
        text(context, t('ESCANEA EL QR'), 192, 141, 22, '#38473d', 600);
        context.fillStyle = '#dce4d3'; context.fillRect(38, 185, 308, 300);
        drawQr(context, 97, 240, 190);
        context.strokeStyle = '#ed5d43'; context.lineWidth = 7;
        for (const [x, y, dx, dy] of [[59, 207, 1, 1], [325, 207, -1, 1], [59, 463, 1, -1], [325, 463, -1, -1]]) {
          context.beginPath(); context.moveTo(x, y + dy * 35); context.lineTo(x, y); context.lineTo(x + dx * 35, y); context.stroke();
        }
        context.fillStyle = '#ed5d43'; context.fillRect(70, 330, 244, 3);
        text(context, t('Conectando con tu tienda…'), 192, 556, 19);
      } else {
        context.fillStyle = '#698564'; context.beginPath(); context.arc(192, 268, 75, 0, Math.PI * 2); context.fill();
        context.strokeStyle = '#fff9e9'; context.lineWidth = 13; context.lineCap = 'round'; context.lineJoin = 'round';
        context.beginPath(); context.moveTo(155, 269); context.lineTo(181, 295); context.lineTo(232, 242); context.stroke();
        text(context, t('¡Listo!'), 192, 415, 45, '#38473d', 650);
        text(context, t('Compra confirmada'), 192, 466, 24);
        text(context, '$125.00 MXN', 192, 535, 27, '#526c4b', 600);
        text(context, t('Gracias por comprar cerca.'), 192, 603, 17, '#697563');
      }
    });
  }
  // Deterministic, illustrative QR. It cannot initiate a payment.
  function drawQr(context, x, y, size) {
    const n = 25, cell = size / n;
    context.fillStyle = '#fffef8'; context.fillRect(x - 8, y - 8, size + 16, size + 16);
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        const corner = [[0, 0], [18, 0], [0, 18]].find(([cx, cy]) => col >= cx && col < cx + 7 && row >= cy && row < cy + 7);
        let ink;
        if (corner) {
          const a = col - corner[0], b = row - corner[1];
          ink = a === 0 || a === 6 || b === 0 || b === 6 || (a >= 2 && a <= 4 && b >= 2 && b <= 4);
        } else ink = ((row * 17 + col * 31 + row * col * 7) % 11) < 5;
        if (ink) { context.fillStyle = '#38473d'; context.fillRect(x + col * cell, y + row * cell, Math.ceil(cell), Math.ceil(cell)); }
      }
    }
  }
  const screens = { voice: screen('voice'), qr: screen('qr'), scan: screen('scan'), success: screen('success') };
  function phone(parent, size = 1) {
    const group = new THREE.Group(); parent.add(group); group.scale.setScalar(size);
    const outline = new THREE.Shape();
    const w = .31, h = .545, r = .065;
    outline.moveTo(-w + r, -h); outline.lineTo(w - r, -h);
    outline.quadraticCurveTo(w, -h, w, -h + r); outline.lineTo(w, h - r);
    outline.quadraticCurveTo(w, h, w - r, h); outline.lineTo(-w + r, h);
    outline.quadraticCurveTo(-w, h, -w, h - r); outline.lineTo(-w, -h + r);
    outline.quadraticCurveTo(-w, -h, -w + r, -h);
    const body = new THREE.ExtrudeGeometry(outline, { depth: .065, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2, steps: 1 });
    body.translate(0, 0, -.0325); mesh(body, palette.dark, group);
    const face = mesh(new THREE.PlaneGeometry(.554, .974), screens.voice, group, [0, 0, .045]);
    box(group, [.16, .024, .009], [0, .465, .052], palette.dark);
    return { group, face };
  }
  const merchantPhone = phone(scene), customerPhone = phone(camera, .6);
  const customerGrip = new THREE.Group(); customerPhone.group.add(customerGrip);
  sphere(customerGrip, .16, [.31, -.25, -.015], palette.skin, [.55, 1, .8]);
  limb(customerGrip, [.32, -.27, -.04], [.53, -.88, -.15], .12, palette.skin);
  box(customerGrip, [.28, .3, .22], [.54, -.85, -.15], palette.apron);
  const pickingHands = [-1, 1].map((side) => {
    const hand = new THREE.Group(); camera.add(hand);
    limb(hand, [0, -.05, .03], [side * .18, -.7, .18], .075, palette.skin);
    sphere(hand, .11, [0, 0, 0], palette.skin, [.7, .65, 1.15]);
    box(hand, [.2, .24, .19], [side * .18, -.65, .18], palette.apron);
    return hand;
  });
  const pickedCoffee = product('coffee', scene, [-1.63, 1.09, 2.6]);
  const pickedMilk = product('milk', scene, [-1.25, 1.09, 2.6]);
  const speech = new THREE.Group(); scene.add(speech);
  const speechFace = panel(1024, 240, (context) => {
    context.fillStyle = '#faf9f3'; context.beginPath(); context.roundRect(0, 0, 1024, 222, 35); context.fill();
    context.beginPath(); context.moveTo(260, 215); context.lineTo(295, 240); context.lineTo(310, 215); context.fill();
    text(context, t('«Roni, un café y una leche.»'), 512, 103, 44, '#38473d', 550);
    text(context, t('EL TENDERO HABLA CON SU IA'), 512, 165, 21, '#8a6a54', 600);
  });
  mesh(new THREE.PlaneGeometry(2.7, .63), speechFace, speech);
  speech.position.set(.12, 2.65, -1.9);
  const voiceDots = new THREE.Group(); merchantPhone.group.add(voiceDots);
  for (let i = 0; i < 5; i++) sphere(voiceDots, .025, [-.1 + i * .05, -.15, .065], palette.cream);

  // Batch the repeated static shop geometry. The phones and people remain
  // separate so their animation does not rebuild the environment each frame.
  shop.updateMatrixWorld(true);
  const batches = new Map();
  shop.traverse((item) => {
    if (!item.isMesh) return;
    const key = `${item.geometry.type}:${JSON.stringify(item.geometry.parameters)}:${item.material.uuid}`;
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(item);
  });
  shop.clear();
  batches.forEach((items) => {
    const batch = new THREE.InstancedMesh(items[0].geometry, items[0].material, items.length);
    items.forEach((item, index) => batch.setMatrixAt(index, item.matrixWorld));
    batch.instanceMatrix.needsUpdate = true;
    shop.add(batch);
  });

  const duration = 25;
  let elapsed = preference.matches ? 21 : 0;
  let paused = preference.matches || document.body.classList.contains('motion-paused');
  let visible = true, frame = 0, lastTime = performance.now(), currentStep = -1;
  const customerX = .53;
  let contextAvailable = true;
  const ease = (a, b, t) => { const p = THREE.MathUtils.clamp((t - a) / (b - a), 0, 1); return p * p * (3 - 2 * p); };
  function path(object, from, to, progress) { object.position.set(...from).lerp(new THREE.Vector3(...to), progress); }
  function setStep(index) {
    if (currentStep === index) return;
    currentStep = index; container.dataset.step = String(index + 1);
    stepLabel.textContent = `0${index + 1} / 05`;
    caption.textContent = captions[index];
    progress.querySelectorAll('span').forEach((item, i) => { item.classList.toggle('bg-primary', i <= index); item.classList.toggle('bg-gray-200', i > index); });
  }
  function update(t) {
    const enter = ease(0, 3.5, t), approach = ease(7, 10.5, t);
    const fade = 1 - ease(23.7, 25, t);
    const bob = !paused && t < 10.5 ? Math.sin(t * 5) * .022 : 0;
    camera.position.set(-.18 * (1 - approach), 1.85 + bob, 7.5 - enter * 3.8 - approach * 1.1);
    camera.lookAt(-.3 * (1 - approach), 1.72, -2.1);
    camera.updateMatrixWorld();
    const step = t < 3.5 ? 0 : t < 10.5 ? 1 : t < 15.5 ? 2 : t < 19.5 ? 3 : 4;
    setStep(step);
    // Each product travels from the shelf to the customer's hand, then counter.
    [pickedCoffee, pickedMilk].forEach((item, i) => {
      const start = i === 0 ? 4.4 : 6.2, pick = ease(start, start + .7, t), settle = ease(8.2, 10.3, t);
      const shelf = new THREE.Vector3(i === 0 ? -1.63 : -1.25, 1.09, 2.6);
      const held = new THREE.Vector3(-.55 + i * .32, -.65, -2.2).applyMatrix4(camera.matrixWorld);
      const counter = new THREE.Vector3(-.8 + i * .42, 1.23, -1.45);
      item.position.copy(shelf).lerp(held, pick).lerp(counter, settle);
      item.rotation.z = -.13 * pick * (1 - settle);
      const contact = camera.worldToLocal(item.position.clone().add(new THREE.Vector3(0, .12, .12)));
      const hand = pickingHands[i];
      hand.position.set(-.55 + i * .32, -1.2, -2.2).lerp(contact, ease(start - .8, start, t));
      hand.position.y -= ease(9.8, 10.6, t);
      hand.visible = t > start - .8 && t < 10.6;
    });
    // Raise the phone toward the mouth, then turn the screen to the customer.
    const raise = ease(10.5, 11.6, t), present = ease(14.4, 15.7, t);
    merchantPhone.group.visible = t >= 10.5;
    path(merchantPhone.group, [-.4, 1.12, -2.3], [-.39, 2.04, -2.1], raise);
    merchantPhone.group.position.lerp(new THREE.Vector3(-.43, 1.86, -1.04), present);
    merchantPhone.group.rotation.set(.06 * (1 - present), (1 - present) * 2.5, -.1 + present * .14);
    const grip = merchantPhone.group.localToWorld(new THREE.Vector3(.29, -.3, 0));
    const elbow = [-.57, 1.36 + raise * .2, -2.27 + present * .3];
    moveLimb(upperArm, [-.19, 1.79, -2.65], elbow);
    moveLimb(forearm, elbow, grip.toArray());
    merchantHand.position.copy(grip);
    speech.visible = t >= 11.6 && t < 15.5;
    speech.scale.setScalar(.94 + Math.sin(t * 2) * .015);
    voiceDots.visible = t < 14.8;
    voiceDots.children.forEach((dot, i) => { dot.scale.y = .5 + Math.abs(Math.sin(t * 5 + i)) * 2.5; });
    merchantPhone.face.material = t >= 19.5 ? screens.success : t >= 14.5 ? screens.qr : screens.voice;
    customerPhone.group.visible = t >= 16.1;
    path(customerPhone.group, [customerX, -1.15, -1.95], [customerX, .08, -1.95], ease(16.1, 17.2, t));
    customerPhone.group.rotation.set(-.08, -.16, -.08);
    customerPhone.face.material = t >= 19.5 ? screens.success : screens.scan;
    canvas.style.opacity = String(t < .6 ? ease(0, .6, t) : fade);
  }
  function render(time) {
    frame = 0;
    if (!paused && visible && !document.hidden) elapsed = (elapsed + (time - lastTime) / 1000) % duration;
    lastTime = time; update(elapsed); renderer.render(scene, camera);
    if (!paused && visible && !document.hidden) frame = requestAnimationFrame(render);
  }
  function requestRender() {
    if (!frame && visible && !document.hidden && contextAvailable) { lastTime = performance.now(); frame = requestAnimationFrame(render); }
  }
  function resize() {
    const { width, height } = container.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix(); requestRender();
  }
  const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(container);
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) requestRender(); else { cancelAnimationFrame(frame); frame = 0; }
  }); visibilityObserver.observe(container);
  function onVisibility() {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; } else requestRender();
  }
  function onMotion(event) {
    paused = event.detail.paused; cancelAnimationFrame(frame); frame = 0;
    if (paused && preference.matches) elapsed = 21;
    else if (paused) elapsed = THREE.MathUtils.clamp(elapsed, .6, 23.7);
    requestRender();
  }
  function onTheme() {
    const night = document.documentElement.dataset.colorScheme === 'dark';
    scene.background.setHex(night ? 0x3a322b : 0xeeede5);
    scene.fog.color.copy(scene.background);
    palette.wall.color.setHex(night ? 0x5d5043 : 0xe6e7d9);
    floor.color.setHex(night ? 0x50463c : 0xdedfcf);
    palette.tile.color.setHex(night ? 0x716252 : 0xe9e9dd);
    renderer.toneMappingExposure = night ? .95 : 1.25;
    ambient.intensity = night ? 1.65 : 2.8;
    sunlight.intensity = night ? 2.2 : 3.2;
    fill.intensity = night ? .8 : 1.3;
    requestRender();
  }
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('iros:motion', onMotion);
  window.addEventListener('iros:themechange', onTheme);
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault(); cancelAnimationFrame(frame); frame = 0;
    contextAvailable = false;
    showScene(false);
  });
  canvas.addEventListener('webglcontextrestored', () => window.location.reload());
  onTheme(); resize(); update(elapsed); renderer.render(scene, camera);
  showScene(true);
  requestRender();
  window.addEventListener('pageshow', (event) => { if (event.persisted) requestRender(); });
  window.addEventListener('pagehide', (event) => {
    cancelAnimationFrame(frame); frame = 0;
    if (event.persisted) return;
    resizeObserver.disconnect(); visibilityObserver.disconnect();
    document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('iros:motion', onMotion);
    window.removeEventListener('iros:themechange', onTheme);
    geometries.forEach((geometry) => geometry.dispose()); materials.forEach((surface) => surface.dispose());
    textures.forEach((texture) => texture.dispose()); renderer.dispose();
  });
}

try { buildShop(); }
catch (error) {
  showScene(false);
  console.warn('Iros: se muestra la escena alternativa.', error.message);
}
