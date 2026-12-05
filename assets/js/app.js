// ============================================================
//  Study Vault — shared helpers + homepage
// ============================================================
(function () {
  const CFG = window.SITE_CONFIG || {};
  const TYPES = CFG.types || [
    { key: "notes", label: "Notes" }, { key: "pyq", label: "PYQs" },
    { key: "practical", label: "Practicals" }, { key: "assignment", label: "Assignments" }
  ];
  const TYPE_LABEL = Object.fromEntries(TYPES.map((t) => [t.key, t.label]));
  TYPE_LABEL.syllabus = "Syllabus";
  const TG_URL = CFG.telegram ? "https://t.me/" + CFG.telegram : "#";

  // ---------- small helpers ----------
  const pad = (n) => String(n).padStart(2, "0");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const fileUrl = (p) => p.split("/").map(encodeURIComponent).join("/");
  const absUrl = (p) => new URL(fileUrl(p), location.href.replace(/[^/]*([?#].*)?$/, "")).href;
  const ext = (n) => { const m = /\.([a-z0-9]+)$/i.exec(n || ""); return m ? m[1].toLowerCase() : "file"; };
  const displayName = (n) => n.replace(/\.[a-z0-9]+$/i, "").replace(/_+/g, " ");
  function fmtSize(b) {
    if (b == null) return "";
    if (b < 1024) return b + " B";
    if (b < 1048576) return (b / 1024).toFixed(0) + " KB";
    return (b / 1048576).toFixed(1) + " MB";
  }
  const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

  // Fill [data-site="key"] from config, and Telegram links
  document.querySelectorAll("[data-site]").forEach((el) => { const v = CFG[el.dataset.site]; if (v) el.textContent = v; });
  const crewList = CFG.crew || (CFG.friends || []).map((name) => ({ name }));
  const crew = document.getElementById("crew");
  if (crew && crewList.length) {
    const f = crewList.map((c) => `<span class="crew-name">${esc(c.name)}</span>`);
    crew.innerHTML = f.length > 1 ? f.slice(0, -1).join(", ") + " &amp; " + f[f.length - 1] : f[0];
  }
  const crewCards = document.getElementById("crew-cards");
  if (crewCards && crewList.some((c) => c.title)) {
    crewCards.innerHTML = crewList.map((c) => `
      <article class="crew-card">
        <div class="crew-emoji" aria-hidden="true">${esc(c.emoji || "✨")}</div>
        <h4>${esc(c.name)}</h4>
        <span class="crew-title">${esc(c.title || "")}</span>
        <p>${esc(c.line || "")}</p>
      </article>`).join("");
  }

  // random funny line on every refresh
  const quipEl = document.getElementById("quip");
  if (quipEl && CFG.quips && CFG.quips.length) {
    let last = -1;
    try { last = +sessionStorage.getItem("sv-quip"); } catch (_) {}
    let i = Math.floor(Math.random() * CFG.quips.length);
    if (i === last && CFG.quips.length > 1) i = (i + 1) % CFG.quips.length;
    try { sessionStorage.setItem("sv-quip", i); } catch (_) {}
    quipEl.textContent = CFG.quips[i];
    quipEl.addEventListener("click", () => {
      quipEl.classList.add("fade");
      setTimeout(() => { i = (i + 1) % CFG.quips.length; quipEl.textContent = CFG.quips[i]; quipEl.classList.remove("fade"); }, 250);
    });
    quipEl.style.cursor = "pointer";
    quipEl.title = "Tap for another one";
  }
  document.querySelectorAll("[data-tg]").forEach((a) => { a.href = TG_URL; a.target = "_blank"; a.rel = "noopener"; });

  let dataPromise = null;
  function loadData() { return dataPromise || (dataPromise = fetchData()); }
  async function fetchData() {
    try {
      const res = await fetch("data/files.json?v=" + Date.now(), { cache: "no-store" });
      if (!res.ok) throw new Error(res.status);
      return await res.json();
    } catch (e) {
      console.warn("files.json load nahi hua:", e);
      return { updated: null, semesters: {} };
    }
  }

  function countSem(sem) {
    const subjects = (sem && sem.subjects) || {};
    const c = { subjects: Object.keys(subjects).length, total: 0, syllabus: ((sem && sem.syllabus) || []).length };
    TYPES.forEach((t) => (c[t.key] = 0));
    Object.values(subjects).forEach((s) => TYPES.forEach((t) => { const n = (s[t.key] || []).length; c[t.key] += n; c.total += n; }));
    return c;
  }

  // every file with context, for featured / recent lists
  function allFiles(data) {
    const out = [];
    Object.entries(data.semesters || {}).forEach(([sem, s]) => {
      Object.entries(s.subjects || {}).forEach(([subject, subj]) =>
        TYPES.forEach((t) => (subj[t.key] || []).forEach((f) => out.push({ ...f, sem: +sem, subject, kind: t.key }))));
      (s.syllabus || []).forEach((f) => out.push({ ...f, sem: +sem, subject: "Syllabus", kind: "syllabus" }));
    });
    return out;
  }

  // ---------- icons ----------
  const ICON = {
    view: '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>',
    dl: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5" /><path d="M5 20h14" /></svg>',
    wa: '<svg viewBox="0 0 24 24" class="wa"><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z" /><path d="M8.8 8.6c.2-.5.5-.5.8-.5h.5c.2 0 .4 0 .6.5l.7 1.7c.1.2.1.4 0 .6l-.5.7c-.1.2-.1.4 0 .5.4.8 1.4 1.8 2.3 2.2.2.1.4.1.5-.1l.6-.7c.2-.2.4-.2.6-.1l1.6.8c.2.1.4.2.4.4 0 .5-.2 1.3-1 1.7-.7.3-1.8.4-3.6-.5a9.4 9.4 0 0 1-3.6-3.8c-.6-1.3-.3-2.4.1-2.9z" /></svg>',
    star: '<svg viewBox="0 0 24 24" class="star"><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1-4.5-4.2 6.1-.8z" /></svg>'
  };

  function waLink(f, sem, subject) {
    const where = subject && subject !== "Syllabus" ? `${subject} · Sem ${sem}` : `Sem ${sem}`;
    const text = `📚 ${displayName(f.name)} (${where})\n${absUrl(f.path)}\n\nMore notes & PYQs: ${location.origin}${location.pathname.replace(/[^/]*$/, "")}`;
    return "https://wa.me/?text=" + encodeURIComponent(text);
  }

  /** One file row. opts: {kind, sem, subject, showWhere} */
  function fileRow(f, opts = {}) {
    const e = ext(f.name);
    const url = fileUrl(f.path);
    const meta = [e.toUpperCase(), fmtSize(f.size), fmtDate(f.added)].filter(Boolean).join(" · ");
    const where = opts.showWhere ? `<span class="file-where mono">SEM ${pad(opts.sem)} · ${esc(opts.subject)}${opts.kind ? " · " + esc(TYPE_LABEL[opts.kind] || opts.kind) : ""}</span>` : "";
    return `
      <li class="file${f.featured ? " is-featured" : ""}">
        <span class="file-icon ${esc(opts.kind || "notes")}" aria-hidden="true">${esc(e.slice(0, 4))}</span>
        <div class="file-info">
          ${where}
          ${f.featured ? `<span class="feat-badge" title="Featured">${ICON.star}Featured</span>` : ""}
          <a class="file-name" href="${url}" target="_blank" rel="noopener" data-dl="${esc(f.name)}" title="${esc(f.name)}">${esc(displayName(f.name))}</a>
          <span class="file-meta mono">${esc(meta)}</span>
        </div>
        <div class="file-actions">
          <a class="icon-btn" href="${url}" target="_blank" rel="noopener" data-tip="Just look. Don't panic." aria-label="View ${esc(f.name)}" data-dl="${esc(f.name)}">${ICON.view}</a>
          <a class="icon-btn" href="${url}" download="${esc(f.name)}" data-tip="Downloading is easy. Reading it is the hard part." aria-label="Download ${esc(f.name)}" data-dl="${esc(f.name)}">${ICON.dl}</a>
          <a class="icon-btn wa-btn" href="${waLink(f, opts.sem, opts.subject)}" target="_blank" rel="noopener" data-tip="Save a friend from drowning too." aria-label="Share ${esc(f.name)} on WhatsApp">${ICON.wa}</a>
        </div>
      </li>`;
  }

  /** Featured exam guide as a 3D book. */
  const BOOK_COLORS = ["#00f0ff", "#b26bff", "#ff4fd8", "#3dffa8", "#ffc94d"];
  function bookCard(f, i) {
    const url = fileUrl(f.path);
    const title = f.subject && f.subject !== "Syllabus" ? f.subject : displayName(f.name);
    let sub = displayName(f.name);
    if (sub.toLowerCase().startsWith(title.toLowerCase())) sub = sub.slice(title.length).replace(/^[\s\-–—:]+/, "") || "Exam Guide";
    const meta = [ext(f.name).toUpperCase(), fmtSize(f.size)].filter(Boolean).join(" · ");
    return `
      <li class="book" style="--c:${BOOK_COLORS[i % BOOK_COLORS.length]}">
        <a class="book-3d" href="${url}" target="_blank" rel="noopener" data-dl="${esc(f.name)}" aria-label="Open ${esc(f.name)}">
          <div class="book-inner">
            <div class="book-back"></div>
            <div class="book-spine"><span class="mono">SEM ${pad(f.sem)}</span></div>
            <div class="book-pages"></div>
            <div class="book-page" aria-hidden="true"><span class="mono">ch. 1</span><i></i><i></i><i></i><i></i><i class="short"></i><span class="book-page-note">Ek raat kaafi hai 🌙</span></div>
            <div class="book-cover">
              <div class="book-top"><span class="mono">SEM ${pad(f.sem)}</span><span class="book-star">${ICON.star}</span></div>
              <span class="book-title">${esc(title)}</span>
              <span class="book-sub mono">${esc(sub)}</span>
              <span class="book-meta mono">${esc(meta)}</span>
            </div>
          </div>
        </a>
        <div class="book-actions">
          <a class="icon-btn" href="${url}" download="${esc(f.name)}" data-tip="Downloading is easy. Reading it is the hard part." aria-label="Download ${esc(f.name)}" data-dl="${esc(f.name)}">${ICON.dl}</a>
          <a class="icon-btn wa-btn" href="${waLink(f, f.sem, f.subject)}" target="_blank" rel="noopener" data-tip="Save a friend from drowning too." aria-label="Share ${esc(f.name)} on WhatsApp">${ICON.wa}</a>
        </div>
      </li>`;
  }

  // ---------- "karma returns" popup on download / view ----------
  let karmaTimer, lastKarma = 0;
  function showKarma(name) {
    const now = Date.now();
    if (now - lastKarma < 45000) return; // don't spam on multiple quick downloads
    lastKarma = now;
    let box = document.getElementById("karma");
    if (!box) {
      box = document.createElement("aside");
      box.id = "karma";
      box.className = "karma";
      box.setAttribute("role", "status");
      document.body.appendChild(box);
    }
    box.innerHTML = `
      <button class="karma-x" type="button" aria-label="Close">×</button>
      <p class="karma-eyebrow mono">✦ karma returns</p>
      <h4>What you give comes back 2×</h4>
      <p class="karma-file mono">${esc(displayName(name))}</p>
      <p>Glad this helped! Good karma always finds its way back — share your own notes, PYQs or practical files and help the next student. It returns to you double.</p>
      <a class="btn btn-primary karma-btn" href="${TG_URL}" target="_blank" rel="noopener">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 4-18 7.5 6 2.2L19 7l-8 8.2V20l3.3-3.6L18 19z" /></svg>
        Send content on Telegram
      </a>`;
    box.classList.remove("out");
    requestAnimationFrame(() => box.classList.add("in"));
    box.querySelector(".karma-x").onclick = hide;
    clearTimeout(karmaTimer);
    karmaTimer = setTimeout(hide, 14000);
    function hide() { box.classList.remove("in"); box.classList.add("out"); }
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-dl]");
    if (a) setTimeout(() => showKarma(a.dataset.dl), 250);
  });

  function animateNumber(el, to) {
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || to === 0) { el.textContent = to; return; }
    const dur = 900, start = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - start) / dur);
      el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- homepage ----------
  function semCard(num, c) {
    const empty = c.total === 0;
    const a = document.createElement("a");
    a.className = "sem-card" + (empty ? " is-empty" : "");
    a.href = "semester.html?sem=" + num;
    a.innerHTML = `
      <span class="sem-corner" aria-hidden="true"></span>
      <div class="sem-top">
        <span class="mono sem-tag">SEM</span>
        <span class="mono sem-status">${empty ? "uploading soon" : "online"}</span>
      </div>
      <div class="sem-num">${pad(num)}</div>
      <div class="sem-meta">
        <div><span class="mono">subjects</span><strong>${c.subjects}</strong></div>
        <div><span class="mono">files</span><strong>${c.total}</strong></div>
        <div><span class="mono">pyqs</span><strong>${c.pyq}</strong></div>
      </div>
      <div class="sem-go">
        <span>Open semester</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
      </div>`;
    return a;
  }

  async function initHome() {
    const grid = document.getElementById("sem-grid");
    if (!grid) return;
    const data = await loadData();
    const sems = CFG.semesters || [3, 4, 5];

    let subj = 0, files = 0;
    sems.forEach((n) => {
      const c = countSem((data.semesters || {})[n]);
      subj += c.subjects;
      files += c.total;
      grid.appendChild(semCard(n, c));
    });
    animateNumber(document.getElementById("stat-sems"), sems.length);
    animateNumber(document.getElementById("stat-subjects"), subj);
    animateNumber(document.getElementById("stat-files"), files);

    const everything = allFiles(data);

    // featured
    const feat = everything.filter((f) => f.featured).sort((a, b) => b.sem - a.sem || natural.compare(a.name, b.name));
    const fWrap = document.getElementById("featured");
    if (fWrap) {
      if (feat.length) {
        const shelf = document.getElementById("featured-list");
        shelf.className = "book-shelf";
        shelf.innerHTML = feat.map(bookCard).join("");
        fWrap.hidden = false;
      }
    }

    // recently added
    const recent = everything.slice().sort((a, b) => new Date(b.added || 0) - new Date(a.added || 0)).slice(0, 8);
    const rWrap = document.getElementById("recent");
    if (rWrap && recent.length) {
      document.getElementById("recent-list").innerHTML = recent.map((f) => fileRow(f, { kind: f.kind, sem: f.sem, subject: f.subject, showWhere: true })).join("");
      rWrap.hidden = false;
    }

    const up = document.getElementById("updated-at");
    if (up && data.updated) up.textContent = "last updated " + fmtDate(data.updated);
  }

  // ---------- 🚨 Panic button ----------
  async function openPanic(startSem) {
    const data = await loadData();
    const sems = (CFG.semesters || []).filter((n) => {
      const s = (data.semesters || {})[n];
      return s && Object.values(s.subjects || {}).some((sub) => (sub.pyq || []).length || (sub.notes || []).some((f) => f.featured));
    });
    let cur = sems.includes(startSem) ? startSem : sems[sems.length - 1];
    const ov = document.createElement("div");
    ov.className = "panic";
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-modal", "true");
    ov.setAttribute("aria-label", "Panic mode");
    document.body.appendChild(ov);
    document.body.style.overflow = "hidden";
    const close = () => { ov.remove(); document.body.style.overflow = ""; document.removeEventListener("keydown", onKey); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });

    function render() {
      const sem = (data.semesters || {})[cur] || { subjects: {} };
      const blocks = Object.keys(sem.subjects || {}).sort(natural.compare).map((name) => {
        const sub = sem.subjects[name];
        const guides = (sub.notes || []).filter((f) => f.featured).map((f) => ({ f, kind: "notes" }));
        const pyqs = (sub.pyq || []).slice().sort((a, b) => natural.compare(b.name, a.name)).map((f) => ({ f, kind: "pyq" }));
        const items = guides.concat(pyqs);
        if (!items.length) return "";
        return `<h4 class="panic-subject">${esc(name)}</h4><ul class="file-list">${items.map((x) => fileRow(x.f, { kind: x.kind, sem: cur, subject: name })).join("")}</ul>`;
      }).join("");
      ov.innerHTML = `
        <div class="panic-card">
          <button class="panic-x" type="button" aria-label="Close">×</button>
          <p class="panic-eyebrow mono">🚨 panic mode activated</p>
          <h3><span>Relax, ek raat kaafi hai.</span></h3>
          <p class="panic-sub">Bas ye padh lo — exam guides + PYQs. Baaki sab bonus hai. 🌙☕</p>
          <nav class="sem-switch">${sems.map((n) => `<button type="button" class="pill ${n === cur ? "is-active" : ""}" data-sem="${n}">SEM ${pad(n)}</button>`).join("")}</nav>
          ${blocks || `<div class="panic-empty">Is semester ke guides/PYQs abhi upload nahi hue. Dua karo. 🙏</div>`}
        </div>`;
      ov.querySelector(".panic-x").onclick = close;
      ov.querySelectorAll("[data-sem]").forEach((b) => (b.onclick = () => { cur = +b.dataset.sem; render(); ov.scrollTop = 0; }));
      ov.querySelector(".panic-x").focus();
    }
    render();
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-panic]");
    if (!b) return;
    const m = /[?&]sem=(\d+)/.exec(location.search);
    openPanic(m ? +m[1] : null);
  });

  // ---------- 🎓 Easter egg: tap logo 5 times ----------
  const brandEl = document.querySelector(".brand");
  const onHome = !!document.getElementById("sem-grid");
  let taps = 0, tapTimer;
  if (brandEl && onHome) {
    brandEl.addEventListener("click", (e) => {
      e.preventDefault();
      taps++;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(() => (taps = 0), 1500);
      if (taps >= 5) { taps = 0; topperMode(); }
      else if (taps === 1) window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }
  function topperMode() {
    document.body.classList.add("topper-mode");
    const t = document.createElement("div");
    t.className = "topper-toast";
    t.textContent = "Topper mode ON 🎓";
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add("in"));
    setTimeout(() => { t.classList.remove("in"); setTimeout(() => t.remove(), 400); }, 2600);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const c = document.createElement("canvas");
    c.className = "confetti";
    document.body.appendChild(c);
    const ctx = c.getContext("2d");
    const W = (c.width = innerWidth), H = (c.height = innerHeight);
    const colors = ["#00f0ff", "#b26bff", "#ff4fd8", "#ffc94d", "#3dffa8", "#ffffff"];
    const P = Array.from({ length: 160 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * 120, y: H * 0.35, r: 4 + Math.random() * 5,
      vx: (Math.random() - 0.5) * 16, vy: -6 - Math.random() * 12, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      col: colors[(Math.random() * colors.length) | 0]
    }));
    const t0 = performance.now();
    (function frame(now) {
      ctx.clearRect(0, 0, W, H);
      P.forEach((p) => {
        p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.col;
        ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore();
      });
      if (now - t0 < 3200) requestAnimationFrame(frame); else c.remove();
    })(t0);
  }

  // ---------- late-night banner (12 AM – 5 AM, viewer's local time) ----------
  function nightBanner() {
    const now = new Date(), h = now.getHours();
    if (h >= 5) return;
    try { if (sessionStorage.getItem("sv-night-off")) return; } catch (_) {}
    const nav = document.querySelector(".nav");
    if (!nav) return;
    const time = `${h % 12 || 12}:${pad(now.getMinutes())} AM`;
    const bar = document.createElement("div");
    bar.className = "night-bar";
    bar.setAttribute("role", "status");
    bar.innerHTML = `<span class="night-moon" aria-hidden="true">🌙</span>
      <p><strong>Studying at ${time}? Respect 🫡</strong> <span>Grab some chai, we've got you.</span></p>
      <button class="night-x" type="button" aria-label="Close">×</button>`;
    nav.insertAdjacentElement("afterend", bar);
    bar.querySelector(".night-x").addEventListener("click", () => {
      bar.classList.add("out");
      setTimeout(() => bar.remove(), 300);
      try { sessionStorage.setItem("sv-night-off", "1"); } catch (_) {}
    });
  }

  // ---------- 3D tilt on semester cards (mouse only) ----------
  function tiltCards() {
    const grid = document.getElementById("sem-grid");
    if (!grid || !window.matchMedia || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const MAX = 10; // degrees
    grid.addEventListener("pointermove", (e) => {
      const card = e.target.closest(".sem-card");
      if (!card || e.pointerType !== "mouse") return;
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      card.classList.add("tilting");
      card.style.setProperty("--ry", ((px - 0.5) * 2 * MAX).toFixed(2) + "deg");
      card.style.setProperty("--rx", ((0.5 - py) * 2 * MAX).toFixed(2) + "deg");
      card.style.setProperty("--gx", (px * 100).toFixed(1) + "%");
      card.style.setProperty("--gy", (py * 100).toFixed(1) + "%");
    });
    grid.addEventListener("pointerout", (e) => {
      const card = e.target.closest(".sem-card");
      if (!card || card.contains(e.relatedTarget)) return;
      card.classList.remove("tilting");
      ["--rx", "--ry"].forEach((p) => card.style.removeProperty(p));
    });
  }

  // ---------- funny tooltips on file buttons (mouse only) ----------
  function tooltips() {
    if (!window.matchMedia || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const tip = document.createElement("div");
    tip.className = "sv-tip";
    tip.setAttribute("aria-hidden", "true");
    document.body.appendChild(tip);
    let cur = null;
    const hide = () => { cur = null; tip.classList.remove("in"); };
    const showFor = (el) => {
      cur = el;
      tip.textContent = el.dataset.tip;
      tip.classList.remove("below");
      const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      let top = r.top - h - 10;
      if (top < 8) { top = r.bottom + 10; tip.classList.add("below"); }
      const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
      tip.style.left = left + "px"; tip.style.top = top + "px";
      tip.style.setProperty("--arrow", (r.left + r.width / 2 - left) + "px");
      tip.classList.add("in");
    };
    document.addEventListener("mouseover", (e) => {
      const el = e.target.closest && e.target.closest("[data-tip]");
      if (el && el !== cur) showFor(el); else if (!el && cur) hide();
    });
    document.addEventListener("focusin", (e) => { const el = e.target.closest && e.target.closest("[data-tip]"); if (el) showFor(el); });
    document.addEventListener("focusout", hide);
    addEventListener("scroll", hide, { passive: true });
  }

  window.Vault = { CFG, TYPES, openPanic, TYPE_LABEL, TG_URL, loadData, countSem, pad, esc, slug, natural, fileRow, fmtDate, fmtSize, fileUrl, ICON };
  nightBanner();
  tooltips();
  tiltCards();
  initHome();
})();
