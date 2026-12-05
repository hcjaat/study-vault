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

  // 💬 click / tap the robot → it says a random quip from config.js
  const quips = ((window.SITE_CONFIG || {}).quips || ["Padhai ka jugaad, ek hi jagah."]).slice();
  bot.removeAttribute("aria-hidden");
  bot.setAttribute("role", "button");
  bot.setAttribute("tabindex", "0");
  bot.setAttribute("aria-label", "Robot — tap for a line");
  const bubble = document.createElement("div");
  bubble.className = "rb-bubble";
  bubble.setAttribute("aria-live", "polite");
  bot.appendChild(bubble);
  let lastQuip = -1, bubbleTimer, talkTimer;
  function talk() {
    if (bot.classList.contains("sleepy")) return wakeUp();
    let i;
    do { i = Math.floor(Math.random() * quips.length); } while (quips.length > 1 && i === lastQuip);
    lastQuip = i;
    say(quips[i], 3500);
    bot.classList.add("happy");
    clearTimeout(talkTimer);
    talkTimer = setTimeout(() => bot.classList.remove("happy"), 900);
  }
  function say(text, ms) {
    bubble.textContent = text;
    bubble.classList.remove("in"); void bubble.offsetWidth; bubble.classList.add("in");
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.remove("in"), ms);
  }

  // 😴 sleepy at night (12 AM – 5 AM, viewer's local time) — same window as the late-night banner
  const zzz = document.createElement("div");
  zzz.className = "rb-zzz";
  zzz.setAttribute("aria-hidden", "true");
  zzz.innerHTML = "<span>z</span><span>z</span><span>Z</span>";
  bot.appendChild(zzz);
  let wokeUntil = 0, wakeTimer;
  const isNight = () => new Date().getHours() < 5;
  function updateSleep() { bot.classList.toggle("sleepy", isNight() && Date.now() > wokeUntil); }
  function wakeUp() {
    wokeUntil = Date.now() + 5000;
    bot.classList.remove("sleepy");
    say("Huh? Main jaag raha tha! 😳", 3000);
    clearTimeout(wakeTimer);
    wakeTimer = setTimeout(updateSleep, 5000);
  }
  updateSleep();
  setInterval(updateSleep, 60000);

  // 👋 wave bye when you scroll down past the hero, welcome back when you return (once each per visit)
  let saidBye = false, saidHi = false, waveTimer;
  function wave(text) {
    bot.classList.add("wave");
    clearTimeout(waveTimer);
    waveTimer = setTimeout(() => bot.classList.remove("wave"), 1800);
    say(text, 2600);
  }
  addEventListener("scroll", () => {
    if (bot.classList.contains("sleepy")) return;
    const y = scrollY;
    if (!saidBye && y > 140) { saidBye = true; wave("Bye! Padhai karke aana 👋"); }
    else if (saidBye && !saidHi && y < 40) { saidHi = true; wave("Welcome back! 😄"); }
  }, { passive: true });

  // 🤔 404 page: the robot is lost — looks around quickly and asks where the page went
  if (bot.classList.contains("lost")) {
    setTimeout(() => say("Ye page kahan gaya? 🤔", 4000), 900);
    setInterval(() => {
      if (performance.now() - lastInput < 2000 || document.hidden) return;
      tgt.x = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5);
      tgt.y = (Math.random() - 0.6) * 0.6;
      if (!raf) raf = requestAnimationFrame(tick);
    }, 1100);
  }

  bot.addEventListener("click", talk);
  bot.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); talk(); } });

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
