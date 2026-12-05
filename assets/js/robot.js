// ============================================================
//  Study Vault — neon robot mascot (homepage hero)
//  Looks at the mouse / finger, blinks, gets scared on the
//  Panic button, and goes ^ ^ happy in Topper mode.
// ============================================================
(function () {
  const bot = document.getElementById("robot");
  if (!bot) return;
  const head = bot.querySelector(".rb-head");
  const eyes = bot.querySelector(".rb-eyes");
  const visor = bot.querySelector(".rb-visor-g");

  // target (0..1 normalised look direction) and current (smoothed)
  const tgt = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
  let raf = 0, lastInput = 0;
  bot._look = cur; // shared with robot3d.js

  function lookAt(px, py) {
    // use the whole robot box (the SVG head is hidden when the 3D robot is on)
    const r = bot.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height * 0.32;
    const dx = px - cx, dy = py - cy;
    const reach = Math.max(innerWidth, innerHeight) * 0.45;
    tgt.x = Math.max(-1, Math.min(1, dx / reach));
    tgt.y = Math.max(-1, Math.min(1, dy / reach));
    lastInput = performance.now();
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function tick() {
    cur.x += (tgt.x - cur.x) * 0.12;
    cur.y += (tgt.y - cur.y) * 0.12;
    head.style.transform = `rotateY(${(cur.x * 24).toFixed(2)}deg) rotateX(${(-cur.y * 16).toFixed(2)}deg)`;
    eyes.setAttribute("transform", `translate(${(cur.x * 15).toFixed(2)} ${(cur.y * 10).toFixed(2)})`);
    visor.setAttribute("transform", `translate(${(cur.x * 4).toFixed(2)} ${(cur.y * 3).toFixed(2)})`);
    if (Math.abs(tgt.x - cur.x) > 0.002 || Math.abs(tgt.y - cur.y) > 0.002) raf = requestAnimationFrame(tick);
    else raf = 0;
  }

  addEventListener("pointermove", (e) => lookAt(e.clientX, e.clientY), { passive: true });
  addEventListener("touchstart", (e) => { const t = e.touches[0]; if (t) lookAt(t.clientX, t.clientY); }, { passive: true });
  addEventListener("touchmove", (e) => { const t = e.touches[0]; if (t) lookAt(t.clientX, t.clientY); }, { passive: true });

  // idle: glance around when nobody has moved for a while
  setInterval(() => {
    if (performance.now() - lastInput < 4000 || document.hidden) return;
    tgt.x = (Math.random() - 0.5) * 1.2;
    tgt.y = (Math.random() - 0.5) * 0.8;
    if (!raf) raf = requestAnimationFrame(tick);
  }, 2600);

  // blink every 3–6 s (sometimes a double blink)
  function blink() {
    bot.classList.add("blink");
    setTimeout(() => bot.classList.remove("blink"), 130);
    if (Math.random() < 0.2) setTimeout(() => { bot.classList.add("blink"); setTimeout(() => bot.classList.remove("blink"), 130); }, 260);
    setTimeout(blink, 3000 + Math.random() * 3000);
  }
  setTimeout(blink, 2000);

  // 😱 scared on the Panic button
  document.querySelectorAll("[data-panic]").forEach((b) => {
    b.addEventListener("mouseenter", () => bot.classList.add("scared"));
    b.addEventListener("mouseleave", () => bot.classList.remove("scared"));
    b.addEventListener("focus", () => bot.classList.add("scared"));
    b.addEventListener("blur", () => bot.classList.remove("scared"));
    b.addEventListener("click", () => bot.classList.remove("scared"));
  });

  // 🎓 happy when Topper mode fires (app.js adds a .topper-toast)
  let happyTimer;
  new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) {
      if (n.classList && n.classList.contains("topper-toast")) {
        bot.classList.add("happy");
        clearTimeout(happyTimer);
        happyTimer = setTimeout(() => bot.classList.remove("happy"), 3500);
      }
    }
  }).observe(document.body, { childList: true });
})();
