// ============================================================
//  Study Vault — semester page
// ============================================================
(async function () {
  const { CFG, TYPES, loadData, countSem, pad, esc, slug, natural, fileRow, fmtDate, fileUrl } = window.Vault;
  const sems = CFG.semesters || [3, 4, 5];

  const params = new URLSearchParams(location.search);
  let semNo = parseInt(params.get("sem"), 10);
  if (!sems.includes(semNo)) semNo = sems[sems.length - 1];

  // ---------- header ----------
  document.title = `Semester ${semNo} — ${CFG.siteTitle || "Study Vault"}`;
  document.getElementById("sem-num").textContent = pad(semNo);
  const sw = document.getElementById("sem-switch");
  sems.forEach((n) => {
    const a = document.createElement("a");
    a.href = "semester.html?sem=" + n;
    a.className = "pill mono" + (n === semNo ? " is-active" : "");
    a.textContent = "SEM " + pad(n);
    if (n === semNo) a.setAttribute("aria-current", "page");
    sw.appendChild(a);
  });

  // ---------- data ----------
  const data = await loadData();
  const sem = (data.semesters || {})[semNo] || { subjects: {} };
  const subjects = sem.subjects || {};
  const c = countSem(sem);
  document.getElementById("s-subjects").textContent = c.subjects;
  TYPES.forEach((t) => { const el = document.getElementById("s-" + t.key); if (el) el.textContent = c[t.key]; });
  // hide stat blocks that are 0 (except subjects)
  TYPES.forEach((t) => { const el = document.getElementById("s-" + t.key); if (el && !c[t.key]) el.parentElement.hidden = true; });
  // ---------- per-semester SEO (title, description, canonical) ----------
  (function seo() {
    const present = TYPES.filter((t) => c[t.key] > 0).map((t) => t.label);
    const what = present.length ? present.join(", ").replace(/, ([^,]*)$/, " & $1") : "Notes & PYQs";
    const subs = Object.keys(subjects).sort(natural.compare);
    const title = `Semester ${semNo} ${what} — MDU B.Tech CSE (AI & ML) | ${CFG.siteTitle || "Study Vault"}`;
    const desc = `Free MDU Rohtak B.Tech CSE (AI & ML) Semester ${semNo} ${what.toLowerCase()}${subs.length ? " for " + subs.join(", ") : ""}. View, download or share on WhatsApp.`;
    document.title = title;
    const set = (sel, attr, val) => { const el = document.querySelector(sel); if (el) el.setAttribute(attr, val); };
    const canon = new URL(`semester.html?sem=${semNo}`, location.href).href;
    set('meta[name="description"]', "content", desc);
    set('link[rel="canonical"]', "href", canon);
    set('meta[property="og:title"]', "content", title);
    set('meta[property="og:description"]', "content", desc);
    set('meta[property="og:url"]', "content", canon);
    set('meta[name="twitter:title"]', "content", title);
    set('meta[name="twitter:description"]', "content", desc);
  })();

  const up = document.getElementById("updated-at");
  if (up && data.updated) up.textContent = "last updated " + fmtDate(data.updated);

  // ---------- syllabus buttons ----------
  const syl = (sem.syllabus || []).slice().sort((a, b) => natural.compare(a.name, b.name));
  if (syl.length) {
    const row = document.getElementById("syllabus-row");
    row.innerHTML = syl.map((f) => `
      <a class="syl-btn" href="${fileUrl(f.path)}" target="_blank" rel="noopener" data-dl="${esc(f.name)}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h11l5 5v9a1 1 0 0 1-1 1H4z" /><path d="M15 5v5h5" /><path d="M8 14h8M8 17h5" /></svg>
        <span><small class="mono">SYLLABUS</small>${esc(f.name.replace(/\.[a-z0-9]+$/i, ""))}</span>
      </a>`).join("");
    row.hidden = false;
  }

  // ---------- type tabs (only types that exist in this semester) ----------
  const tabsWrap = document.querySelector(".tabs");
  TYPES.filter((t) => c[t.key] > 0).forEach((t) => {
    const b = document.createElement("button");
    b.className = "tab"; b.dataset.type = t.key; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", "false");
    b.textContent = t.label;
    tabsWrap.appendChild(b);
  });
  if (tabsWrap.children.length <= 2) tabsWrap.hidden = true;

  const state = { q: "", type: "all" };
  const wrap = document.getElementById("subjects");
  const jump = document.getElementById("subject-jump");

  const sortFiles = (kind, arr) => arr.slice().sort((a, b) =>
    (b.featured ? 1 : 0) - (a.featured ? 1 : 0) ||
    (kind === "pyq" ? natural.compare(b.name, a.name) : natural.compare(a.name, b.name)));

  function column(t, files, subject) {
    return `<div class="col"><h4 class="col-title mono">${t.label} <span>${files.length}</span></h4>
      <ul class="file-list">${files.map((f) => fileRow(f, { kind: t.key, sem: semNo, subject })).join("")}</ul></div>`;
  }

  function render() {
    const q = state.q.trim().toLowerCase();
    const names = Object.keys(subjects).sort(natural.compare);

    if (!names.length) {
      wrap.innerHTML = `
        <div class="empty">
          <div class="empty-glyph mono">[ SEM ${pad(semNo)} ]</div>
          <h3>Files are on their way</h3>
          <p>Notes and PYQs for this semester will appear here soon.</p>
        </div>`;
      jump.innerHTML = "";
      return;
    }

    let shown = 0;
    const blocks = [], chips = [];
    names.forEach((name) => {
      const s = subjects[name] || {};
      const subjMatch = q && name.toLowerCase().includes(q);
      const cols = [];
      let total = 0;
      TYPES.forEach((t) => {
        total += (s[t.key] || []).length;
        if (state.type !== "all" && state.type !== t.key) return;
        const files = (s[t.key] || []).filter((f) => !q || subjMatch || f.name.toLowerCase().includes(q));
        if (files.length) cols.push(column(t, sortFiles(t.key, files), name));
      });
      if (!cols.length) return;
      shown++;
      const id = "sub-" + slug(name);
      const hasFeat = TYPES.some((t) => (s[t.key] || []).some((f) => f.featured));
      chips.push(`<a href="#${id}" class="chip mono">${hasFeat ? "★ " : ""}${esc(name)}</a>`);
      blocks.push(`
        <details class="subject" id="${id}" open>
          <summary>
            <span class="subject-name">${esc(name)}</span>
            <span class="subject-count mono">${total} file${total === 1 ? "" : "s"}</span>
            <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </summary>
          <div class="cols ${cols.length === 1 ? "one" : ""}">${cols.join("")}</div>
        </details>`);
    });

    jump.innerHTML = chips.length > 1 ? chips.join("") : "";
    wrap.innerHTML = shown
      ? blocks.join("")
      : `<div class="empty"><div class="empty-glyph mono">[ 0 results ]</div><h3>No match for “${esc(state.q)}”</h3><p>Try a subject name, unit number or year.</p></div>`;
  }

  // ---------- events ----------
  let t;
  document.getElementById("q").addEventListener("input", (e) => {
    clearTimeout(t);
    t = setTimeout(() => { state.q = e.target.value; render(); }, 120);
  });
  tabsWrap.addEventListener("click", (e) => {
    const b = e.target.closest(".tab");
    if (!b) return;
    tabsWrap.querySelectorAll(".tab").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-selected", x === b); });
    state.type = b.dataset.type;
    render();
  });

  render();
  if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
})();
