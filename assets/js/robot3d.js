// ============================================================
//  Study Vault — real 3D neon robot (Three.js), desktop only.
//  Loads after the page is ready and replaces the SVG robot.
//  Mouse-follow, blink, scared and happy states come from
//  robot.js (it keeps bot._look and the .blink/.scared/.happy classes).
//  If anything fails, the SVG robot simply stays.
// ============================================================
const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";

const bot = document.getElementById("robot");
const desktop = window.matchMedia("(min-width: 1000px) and (hover: hover) and (pointer: fine)");
const saveData = navigator.connection && navigator.connection.saveData;

function hasWebGL() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); }
  catch (_) { return false; }
}

if (bot && desktop.matches && !saveData && hasWebGL()) {
  const start = () => (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(() => boot().catch((e) => console.warn("3D robot skipped:", e)));
  if (document.readyState === "complete") start(); else addEventListener("load", start, { once: true });
}

async function boot() {
  const THREE = await import(THREE_URL);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- renderer / scene ----------
  const canvas = document.createElement("canvas");
  canvas.className = "rb-3d";
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  camera.position.set(0, 0.35, 9.2);
  camera.lookAt(0, 0.25, 0);

  scene.add(new THREE.HemisphereLight(0xb8c6ff, 0x1a1f45, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(2, 4, 5); scene.add(key);
  const rimC = new THREE.PointLight(0x00f0ff, 30, 12); rimC.position.set(-3.2, 1.2, 1.5); scene.add(rimC);
  const rimV = new THREE.PointLight(0xb26bff, 30, 12); rimV.position.set(3.2, -0.4, 1.8); scene.add(rimV);

  // ---------- materials ----------
  const CYAN = 0x00f0ff, VIOLET = 0xb26bff, RED = 0xff4d6d;
  const shell = new THREE.MeshStandardMaterial({ color: 0x3a4a9a, metalness: 0.35, roughness: 0.32 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x252f6a, metalness: 0.3, roughness: 0.4 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x060a1e, metalness: 0.2, roughness: 0.08 });
  // neon outline: a slightly bigger copy, back faces only (the SVG robot's cyan stroke)
  const lineMat = (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide });
  const outline = (mesh, c = CYAN, k = 1.045) => {
    const o = new THREE.Mesh(mesh.geometry, lineMat(c));
    o.scale.setScalar(k); mesh.add(o); return o;
  };
  const glow = (c, i = 2.2) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i, roughness: 0.4 });
  const eyeMat = glow(CYAN, 2.6), mouthMat = glow(CYAN, 2.2), tipMat = glow(VIOLET, 2.4), coreMat = glow(VIOLET, 2.4), ringMat = glow(CYAN, 1.6), earRing = glow(VIOLET, 1.4);
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // ---------- robot ----------
  const robot = new THREE.Group();
  scene.add(robot);

  // body
  const body = new THREE.Group(); body.position.y = -1.05; robot.add(body);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 0.35, 8, 24), shell);
  torso.scale.set(1.15, 1, 0.85); body.add(torso); outline(torso);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), coreMat); core.position.set(0, 0.02, 0.52); body.add(core);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.03, 12, 40), ringMat); ring.position.set(0, 0.02, 0.5); body.add(ring);
  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group(); pivot.position.set(0.82 * s, 0.25, 0); body.add(pivot);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.42, 6, 16), dark); arm.position.y = -0.3; pivot.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), shell); hand.position.y = -0.62; pivot.add(hand);
    pivot.rotation.z = 0.18 * s;
    return pivot;
  });
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.3, 20), dark); neck.position.y = 0.72; body.add(neck);

  // head
  const head = new THREE.Group(); head.position.y = 0.55; robot.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), shell); skull.scale.set(1.3, 1.02, 0.95); head.add(skull); outline(skull, CYAN, 1.035);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), visorMat); visor.scale.set(0.95, 0.58, 0.42); visor.position.set(0, -0.04, 0.6); head.add(visor); outline(visor, VIOLET, 1.04);
  const shine = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12 }));
  shine.scale.set(0.38, 0.08, 0.05); shine.position.set(-0.45, 0.72, 0.62); shine.rotation.z = 0.25; head.add(shine);

  const face = new THREE.Group(); face.position.set(0, -0.02, 1.03); head.add(face);
  const eyes = [-1, 1].map((s) => {
    const g = new THREE.Group(); g.position.set(0.36 * s, 0.08, 0); face.add(g);
    const e = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.15, 6, 16), eyeMat); g.add(e);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), white); hl.position.set(0.04, 0.08, 0.09); g.add(hl);
    return g;
  });
  const happyEyes = [-1, 1].map((s) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.035, 10, 24, Math.PI), eyeMat);
    m.position.set(0.36 * s, 0.02, 0); m.visible = false; face.add(m); return m;
  });
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 10, 24, Math.PI), mouthMat);
  smile.rotation.z = Math.PI; smile.position.set(0, -0.2, 0); face.add(smile);
  const ohMat = glow(RED, 2.2);
  const oh = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 10, 24), ohMat); oh.position.set(0, -0.26, 0); oh.visible = false; face.add(oh);

  [-1, 1].forEach((s) => {
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.22, 24), dark);
    ear.rotation.z = Math.PI / 2; ear.position.set(1.32 * s, 0, 0); head.add(ear);
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 10, 28), earRing);
    r.rotation.y = Math.PI / 2; r.position.set(1.44 * s, 0, 0); head.add(r);
  });
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 10), dark); stalk.position.y = 1.2; head.add(stalk);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14), tipMat); tip.position.y = 1.5; head.add(tip);

  robot.scale.setScalar(0.95);

  // ---------- mount ----------
  bot.insertBefore(canvas, bot.querySelector(".rb-shadow"));
  function resize() {
    const w = bot.clientWidth, h = Math.round(w * 1.35);
    renderer.setSize(w, h, false);
    canvas.style.width = w + "px"; canvas.style.height = h + "px";
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  resize();
  addEventListener("resize", resize);
  desktop.addEventListener && desktop.addEventListener("change", (e) => bot.classList.toggle("is-3d", e.matches));

  // render only while the hero is on screen and the tab is visible
  let onScreen = true;
  new IntersectionObserver(([en]) => { onScreen = en.isIntersecting; if (onScreen) loop(); }).observe(bot);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) loop(); });

  // ---------- animate ----------
  const look = bot._look || { x: 0, y: 0 };
  const sm = { x: 0, y: 0, blink: 1, scare: 0, sleep: 0, wave: 0 };
  const clock = new THREE.Clock();
  let running = false;

  function frame() {
    if (!onScreen || document.hidden) { running = false; return; }
    requestAnimationFrame(frame);
    const t = clock.getElapsedTime();
    const L = bot._look || look;
    sm.x += (L.x - sm.x) * 0.15; sm.y += (L.y - sm.y) * 0.15;

    const scared = bot.classList.contains("scared"), happy = bot.classList.contains("happy");
    sm.scare += ((scared ? 1 : 0) - sm.scare) * 0.25;
    sm.blink += ((bot.classList.contains("blink") ? 0.08 : 1) - sm.blink) * 0.5;
    sm.sleep += ((bot.classList.contains("sleepy") ? 1 : 0) - sm.sleep) * 0.08;
    sm.wave += ((bot.classList.contains("wave") ? 1 : 0) - sm.wave) * 0.15;

    head.rotation.y = sm.x * 0.65 * (1 - sm.sleep * 0.6);
    head.rotation.x = sm.y * 0.4 + sm.sleep * (0.18 + (reduce ? 0 : Math.sin(t * 0.9) * 0.06)); // nodding off
    head.rotation.z = reduce ? 0 : Math.sin(t * 0.6) * 0.05 * sm.sleep;
    body.rotation.y = sm.x * 0.25;
    face.position.x = sm.x * 0.04; face.position.y = -0.02 - sm.y * 0.04;

    robot.position.y = reduce ? 0 : Math.sin(t * 1.35) * 0.1;
    if (!reduce && sm.scare > 0.05) { robot.position.x = Math.sin(t * 70) * 0.04 * sm.scare; robot.rotation.z = Math.sin(t * 55) * 0.03 * sm.scare; }
    else { robot.position.x = 0; robot.rotation.z = 0; }
    arms.forEach((a, i) => { const s = i ? 1 : -1; a.rotation.z = s * (0.18 + (reduce ? 0 : Math.sin(t * 1.35 + i) * 0.06) + sm.scare * 0.6); });
    // 👋 right arm up and waving
    arms[1].rotation.z += sm.wave * (2.75 + (reduce ? 0 : Math.sin(t * 11) * 0.3));

    const es = 1 + sm.scare * 0.3;
    const lid = 1 - sm.sleep * 0.7; // half-closed eyes when sleepy
    eyes.forEach((e) => { e.visible = !happy; e.scale.set(es, es * Math.min(sm.blink, lid), es); });
    happyEyes.forEach((e) => (e.visible = happy));
    eyeMat.color.setHex(scared ? 0xffffff : CYAN); eyeMat.emissive.setHex(scared ? 0xbff9ff : CYAN);
    smile.visible = !scared; oh.visible = scared;
    tipMat.color.setHex(scared ? RED : VIOLET); tipMat.emissive.setHex(scared ? RED : VIOLET);
    tipMat.emissiveIntensity = (reduce ? 2.4 : 1.6 + Math.sin(t * 4) * 0.9) * (1 - sm.sleep * 0.75);
    coreMat.emissiveIntensity = reduce ? 2.4 : 2 + Math.sin(t * 2.6) * 0.7;
    ring.rotation.z = reduce ? 0 : t * 0.8;

    renderer.render(scene, camera);
  }
  function loop() { if (!running && onScreen && !document.hidden) { running = true; clock.getDelta(); frame(); } }

  renderer.render(scene, camera);
  bot.classList.add("is-3d");
  loop();
}
