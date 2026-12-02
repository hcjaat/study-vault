// ============================================================
//  Study Vault — admin dashboard
//  - GitHub token is AES-GCM encrypted with your password
//    (PBKDF2-SHA256) and stored in admin/vault.json.
//  - Every action = ONE git commit (files + data/files.json).
// ============================================================
(function () {
  "use strict";
  const CFG = window.SITE_CONFIG || {};
  const API = "https://api.github.com";
  const MANIFEST = "data/files.json";
  const VAULT_PATH = "admin/vault.json";
  const MAX_BYTES = 95 * 1024 * 1024;
  const PBKDF2_ITER = 310000;
  const SESSION_KEY = "sv-admin-session";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const sems = CFG.semesters || [3, 4, 5];
  const KINDS = (CFG.types || [{ key: "notes" }, { key: "pyq" }, { key: "practical" }, { key: "assignment" }]).map((t) => t.key);
  const KIND_LABEL = { notes: "NOTE", pyq: "PYQ", practical: "LAB", assignment: "ASSGN", syllabus: "SYLLABUS" };
  const pad = (n) => String(n).padStart(2, "0");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

  document.querySelectorAll("[data-site]").forEach((el) => { if (CFG[el.dataset.site]) el.textContent = CFG[el.dataset.site]; });

  // ---------------- state ----------------
  const S = { token: null, owner: "", repo: "", branch: "main", manifest: null, busy: false };
  const ui = { upSem: sems[sems.length - 1], upType: "notes", mgSem: sems[sems.length - 1], queue: [], mgQ: "" };

  // ---------------- base64 / text ----------------
  function bufToB64(buf) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function b64ToBuf(b64) {
    const s = atob(String(b64).replace(/\s/g, ""));
    const u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }
  const b64ToUtf8 = (b64) => new TextDecoder().decode(b64ToBuf(b64));

  // ---------------- crypto ----------------
  async function deriveKey(pw, salt, iter) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function encryptToken(token, pw) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(pw, salt, PBKDF2_ITER);
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(token));
    return { salt: bufToB64(salt), iv: bufToB64(iv), iter: PBKDF2_ITER, data: bufToB64(ct) };
  }
  async function decryptToken(v, pw) {
    const key = await deriveKey(pw, b64ToBuf(v.salt), v.iter);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBuf(v.iv) }, key, b64ToBuf(v.data));
    return new TextDecoder().decode(pt);
  }

  // ---------------- GitHub API ----------------
  async function gh(path, opts = {}) {
    const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: "Bearer " + S.token };
    if (opts.body) headers["Content-Type"] = "application/json";
    const res = await fetch(API + path, { ...opts, headers, cache: "no-store" });
    if (!res.ok) {
      let msg = res.statusText;
      try { msg = (await res.json()).message || msg; } catch (_) {}
      const e = new Error(msg);
      e.status = res.status;
      if (res.status === 401) e.message = "GitHub token is invalid or expired. Run setup again with a new token.";
      throw e;
    }
    return res.status === 204 ? null : res.json();
  }
  const R = (p) => `/repos/${encodeURIComponent(S.owner)}/${encodeURIComponent(S.repo)}${p}`;
  const encPath = (p) => p.split("/").map(encodeURIComponent).join("/");
  const post = (p, body) => gh(R(p), { method: "POST", body: JSON.stringify(body) });

  async function headSha() {
    const ref = await gh(R(`/git/ref/heads/${encodeURIComponent(S.branch)}`));
    return ref.object.sha;
  }
  async function readManifest(ref) {
    try {
      const f = await gh(R(`/contents/${encPath(MANIFEST)}?ref=${ref}`));
      return normalize(JSON.parse(b64ToUtf8(f.content)));
    } catch (e) {
      if (e.status === 404) return normalize({});
      throw e;
    }
  }
  function normalize(m) {
    m = m && typeof m === "object" ? m : {};
    m.semesters = m.semesters || {};
    sems.forEach((n) => {
      const s = (m.semesters[n] = m.semesters[n] || {});
      s.subjects = s.subjects || {};
      s.syllabus = s.syllabus || [];
      Object.values(s.subjects).forEach((sub) => KINDS.forEach((k) => (sub[k] = sub[k] || [])));
    });
    return m;
  }

  /**
   * Make ONE commit. `mutate(manifest, entries, ctx)` edits the manifest and
   * pushes git tree entries. Retries if someone else committed in between.
   */
  async function commit(message, mutate) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const head = await headSha();
      const c = await gh(R(`/git/commits/${head}`));
      const manifest = await readManifest(head);
      const entries = [];
      const out = await mutate(manifest, entries, { head, tree: c.tree.sha });
      manifest.updated = new Date().toISOString();
      const mb = await post("/git/blobs", { content: JSON.stringify(manifest, null, 2) + "\n", encoding: "utf-8" });
      entries.push({ path: MANIFEST, mode: "100644", type: "blob", sha: mb.sha });
      // keep sitemap.xml in sync for Google
      const sm = await post("/git/blobs", { content: buildSitemap(manifest), encoding: "utf-8" });
      entries.push({ path: "sitemap.xml", mode: "100644", type: "blob", sha: sm.sha });
      const tree = await post("/git/trees", { base_tree: c.tree.sha, tree: entries });
      const nc = await post("/git/commits", { message, tree: tree.sha, parents: [head] });
      try {
        await gh(R(`/git/refs/heads/${encodeURIComponent(S.branch)}`), { method: "PATCH", body: JSON.stringify({ sha: nc.sha }) });
        S.manifest = manifest;
        return out;
      } catch (e) {
        if (e.status === 422 && attempt < 2) continue; // branch moved — retry on fresh head
        throw e;
      }
    }
  }

  function buildSitemap(m) {
    const base = location.href.replace(/admin\/.*$/, "");
    const x = (u) => u.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
    const urls = [{ loc: base, lastmod: day(m.updated), pr: "1.0" }];
    sems.forEach((n) => urls.push({ loc: `${base}semester.html?sem=${n}`, lastmod: day(m.updated), pr: "0.9" }));
    sems.forEach((n) => {
      const sm = m.semesters[n];
      const files = [...(sm.syllabus || [])];
      Object.values(sm.subjects || {}).forEach((sub) => KINDS.forEach((k) => files.push(...(sub[k] || []))));
      files.forEach((f) => urls.push({ loc: base + encPath(f.path), lastmod: day(f.added), pr: f.featured ? "0.8" : "0.6" }));
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      urls.map((u) => `  <url><loc>${x(u.loc)}</loc><lastmod>${u.lastmod}</lastmod><priority>${u.pr}</priority></url>`).join("\n") +
      "\n</urlset>\n";
  }

  async function blobShaAt(treeSha, path) {
    const t = await gh(R(`/git/trees/${treeSha}?recursive=1`));
    const hit = (t.tree || []).find((x) => x.path === path && x.type === "blob");
    if (!hit) throw new Error("File not found in repo: " + path);
    return hit.sha;
  }

  // ---------------- naming helpers ----------------
  const cleanSeg = (s) => String(s).replace(/[\\/:*?"<>|#%{}^~\[\]`]/g, "-").replace(/\s+/g, " ").replace(/^[.\s-]+|[.\s]+$/g, "").trim();
  const extOf = (n) => { const m = /\.[a-z0-9]{1,6}$/i.exec(n); return m ? m[0] : ""; };
  function uniqueName(name, existing) {
    if (!existing.has(name.toLowerCase())) return name;
    const ext = extOf(name), base = name.slice(0, name.length - ext.length);
    for (let i = 2; ; i++) { const n = `${base} (${i})${ext}`; if (!existing.has(n.toLowerCase())) return n; }
  }
  const filePath = (sem, subject, kind, name) => kind === "syllabus" ? `files/sem-${sem}/syllabus/${name}` : `files/sem-${sem}/${subject}/${kind}/${name}`;
  function fmtSize(b) {
    if (b == null) return "";
    if (b < 1024) return b + " B";
    if (b < 1048576) return (b / 1024).toFixed(0) + " KB";
    return (b / 1048576).toFixed(1) + " MB";
  }
  const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

  // ---------------- UI helpers ----------------
  function show(view) {
    ["loading", "login", "setup", "dash"].forEach((v) => ($("#view-" + v).hidden = v !== view));
    $("#nav-dash").hidden = view !== "dash";
  }
  function toast(msg, kind = "ok", ms = 4200) {
    const t = document.createElement("div");
    t.className = "toast " + kind;
    t.textContent = msg;
    $("#toasts").appendChild(t);
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, ms);
  }
  function setBusy(b) {
    S.busy = b;
    document.body.classList.toggle("is-busy", b);
    updateUploadBtn();
  }
  const msg = (id, text, kind = "err") => { const el = $(id); el.textContent = text || ""; el.className = "form-msg " + (text ? kind : ""); };

  function detectRepo() {
    const h = location.hostname;
    if (/\.github\.io$/i.test(h)) {
      const owner = h.split(".")[0];
      const seg = location.pathname.split("/").filter(Boolean)[0];
      const repo = seg && seg !== "admin" ? seg : `${owner}.github.io`;
      return { owner, repo };
    }
    return { owner: (CFG.github && CFG.github.owner) || "", repo: (CFG.github && CFG.github.repo) || "" };
  }

  // ---------------- session ----------------
  function saveSession() {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token: S.token, owner: S.owner, repo: S.repo, branch: S.branch }));
  }
  function loadSession() {
    try { const s = JSON.parse(sessionStorage.getItem(SESSION_KEY)); if (s && s.token) { Object.assign(S, s); return true; } } catch (_) {}
    return false;
  }
  function logout() {
    sessionStorage.removeItem(SESSION_KEY);
    Object.assign(S, { token: null, manifest: null });
    $("#login-pw").value = "";
    show("login");
  }

  async function fetchVault() {
    try {
      const r = await fetch("vault.json?v=" + Date.now(), { cache: "no-store" });
      if (!r.ok) return null;
      return await r.json();
    } catch (_) { return null; }
  }

  // ---------------- boot ----------------
  async function boot() {
    if (!window.crypto || !crypto.subtle) {
      show("login");
      msg("#login-msg", "This page must be opened over https (your github.io link).");
      return;
    }
    if (loadSession()) { await enterDash(); return; }
    const vault = await fetchVault();
    if (vault) { show("login"); }
    else { openSetup(false); }
  }

  function openSetup(fromLogin) {
    const d = detectRepo();
    $("#setup-owner").value = $("#setup-owner").value || d.owner;
    $("#setup-repo").value = $("#setup-repo").value || d.repo;
    $("#goto-login").hidden = !fromLogin;
    msg("#setup-msg", "");
    show("setup");
  }

  // ---------------- login ----------------
  $("#form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pw = $("#login-pw").value;
    const btn = $("#login-btn");
    btn.disabled = true; btn.textContent = "Unlocking…"; msg("#login-msg", "");
    try {
      const vault = await fetchVault();
      if (!vault) throw new Error("Setup not found yet. If you just ran setup, wait 1–2 minutes for the site to update.");
      let token;
      try { token = await decryptToken(vault, pw); } catch (_) { throw new Error("Wrong password."); }
      Object.assign(S, { token, owner: vault.owner, repo: vault.repo, branch: vault.branch || "main" });
      saveSession();
      await enterDash();
    } catch (err) {
      msg("#login-msg", err.message);
    } finally {
      btn.disabled = false; btn.textContent = "Unlock dashboard";
    }
  });
  $("#goto-setup").addEventListener("click", () => openSetup(true));
  $("#goto-login").addEventListener("click", () => show("login"));

  // ---------------- setup ----------------
  $("#form-setup").addEventListener("submit", async (e) => {
    e.preventDefault();
    const owner = $("#setup-owner").value.trim();
    const repo = $("#setup-repo").value.trim();
    const token = $("#setup-token").value.trim();
    const pw = $("#setup-pw").value, pw2 = $("#setup-pw2").value;
    if (pw.length < 10) return msg("#setup-msg", "Password must be at least 10 characters.");
    if (pw !== pw2) return msg("#setup-msg", "Passwords don't match.");
    const btn = $("#setup-btn");
    btn.disabled = true; btn.textContent = "Checking token…"; msg("#setup-msg", "");
    try {
      Object.assign(S, { token, owner, repo });
      let info;
      try { info = await gh(R("")); }
      catch (err) {
        if (err.status === 404) throw new Error(`Repo "${owner}/${repo}" not found, or the token doesn't have access to it.`);
        throw err;
      }
      if (info.permissions && info.permissions.push === false) throw new Error("This token can only read. Give it Contents: Read and write.");
      S.branch = info.default_branch || "main";

      btn.textContent = "Encrypting & saving…";
      const enc = await encryptToken(token, pw);
      const vault = { v: 1, owner, repo, branch: S.branch, ...enc };
      const body = { message: "Admin: setup / update login", content: bufToB64(new TextEncoder().encode(JSON.stringify(vault, null, 2) + "\n")), branch: S.branch };
      try { const cur = await gh(R(`/contents/${encPath(VAULT_PATH)}?ref=${encodeURIComponent(S.branch)}`)); body.sha = cur.sha; } catch (err) { if (err.status !== 404) throw err; }
      await gh(R(`/contents/${encPath(VAULT_PATH)}`), { method: "PUT", body: JSON.stringify(body) });

      $("#setup-token").value = $("#setup-pw").value = $("#setup-pw2").value = "";
      saveSession();
      toast("Setup done! Next time just use your password.");
      await enterDash();
    } catch (err) {
      S.token = null;
      msg("#setup-msg", err.message);
    } finally {
      btn.disabled = false; btn.textContent = "Save & continue";
    }
  });

  // ---------------- dashboard ----------------
  async function enterDash() {
    show("dash");
    $("#repo-line").textContent = `${S.owner}/${S.repo} · branch ${S.branch}`;
    buildSegs();
    await refresh();
  }

  async function refresh() {
    $("#manage-list").innerHTML = '<p class="mono muted small">loading…</p>';
    try {
      S.manifest = await readManifest(await headSha());
      renderAll();
    } catch (err) {
      if (err.status === 401) { toast(err.message, "err", 7000); logout(); return; }
      $("#manage-list").innerHTML = `<p class="form-msg err">${esc(err.message)}</p>`;
    }
  }

  function buildSegs() {
    const mk = (wrapSel, current, onPick) => {
      const w = $(wrapSel);
      w.innerHTML = sems.map((n) => `<button type="button" class="seg-btn ${n === current ? "is-active" : ""}" data-v="${n}">SEM ${pad(n)}</button>`).join("");
      w.querySelectorAll(".seg-btn").forEach((b) => b.addEventListener("click", () => {
        w.querySelectorAll(".seg-btn").forEach((x) => x.classList.toggle("is-active", x === b));
        onPick(parseInt(b.dataset.v, 10));
      }));
    };
    mk("#up-sem", ui.upSem, (n) => { ui.upSem = n; fillSubjectOptions(); });
    mk("#mg-sem", ui.mgSem, (n) => { ui.mgSem = n; renderManage(); });
  }

  $("#up-type").querySelectorAll(".seg-btn").forEach((b) => b.addEventListener("click", () => {
    $("#up-type").querySelectorAll(".seg-btn").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-checked", x === b); });
    ui.upType = b.dataset.v;
    $("#subject-field").hidden = ui.upType === "syllabus";
    $("#feat-field").hidden = ui.upType === "syllabus";
  }));

  function renderAll() { renderStats(); fillSubjectOptions(); renderManage(); }

  function renderStats() {
    let subj = 0, files = 0, feat = 0;
    sems.forEach((n) => {
      const sm = S.manifest.semesters[n];
      files += sm.syllabus.length;
      Object.values(sm.subjects).forEach((s) => { subj++; KINDS.forEach((k) => { files += s[k].length; feat += s[k].filter((f) => f.featured).length; }); });
    });
    $("#d-subjects").textContent = subj; $("#d-files").textContent = files; $("#d-feat").textContent = feat;
  }

  function fillSubjectOptions() {
    if (!S.manifest) return;
    const names = Object.keys(S.manifest.semesters[ui.upSem].subjects).sort(natural.compare);
    $("#subject-options").innerHTML = names.map((n) => `<option value="${esc(n)}"></option>`).join("");
  }

  // ---------- upload queue ----------
  const fileInput = $("#up-files");
  const drop = $("#drop");
  fileInput.addEventListener("change", () => { addToQueue(fileInput.files); fileInput.value = ""; });
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => addToQueue(e.dataTransfer.files));

  function addToQueue(list) {
    Array.from(list || []).forEach((f) => {
      if (f.size > MAX_BYTES) { toast(`"${f.name}" is ${fmtSize(f.size)} — max is 95 MB. Compress it first.`, "err", 6000); return; }
      if (f.size === 0) { toast(`"${f.name}" is empty.`, "err"); return; }
      ui.queue.push({ file: f, status: "ready" });
    });
    renderQueue();
  }
  function renderQueue() {
    $("#queue").innerHTML = ui.queue.map((q, i) => `
      <li class="q-item ${q.status}">
        <span class="q-name">${esc(q.file.name)}</span>
        <span class="q-size mono">${fmtSize(q.file.size)}</span>
        <span class="q-status mono">${q.status === "ready" ? "" : esc(q.status)}</span>
        ${q.status === "ready" ? `<button type="button" class="q-x" data-i="${i}" aria-label="Remove ${esc(q.file.name)}">×</button>` : ""}
      </li>`).join("");
    $("#queue").querySelectorAll(".q-x").forEach((b) => b.addEventListener("click", () => { ui.queue.splice(+b.dataset.i, 1); renderQueue(); }));
    updateUploadBtn();
  }
  function updateUploadBtn() {
    const n = ui.queue.filter((q) => q.status === "ready").length;
    const btn = $("#btn-upload");
    btn.disabled = S.busy || n === 0;
    btn.textContent = n ? `Upload ${n} file${n > 1 ? "s" : ""}` : "Upload";
  }
  const readB64 = (file) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] || "");
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });

  $("#btn-upload").addEventListener("click", async () => {
    const isSyl = ui.upType === "syllabus";
    const subject = isSyl ? "" : cleanSeg($("#up-subject").value);
    if (!isSyl && !subject) { toast("Type or pick a subject first.", "err"); $("#up-subject").focus(); return; }
    const featured = !isSyl && $("#up-featured").checked;
    const items = ui.queue.filter((q) => q.status === "ready");
    if (!items.length) return;
    const sem = ui.upSem, kind = ui.upType;
    setBusy(true);
    try {
      // 1) upload each file as a git blob
      for (const q of items) {
        q.status = "uploading…"; renderQueue();
        const b64 = await readB64(q.file);
        const blob = await post("/git/blobs", { content: b64, encoding: "base64" });
        q.sha = blob.sha; q.status = "uploaded"; renderQueue();
      }
      // 2) one commit: add files + update manifest
      items.forEach((q) => (q.status = "saving…")); renderQueue();
      await commit(`Upload ${items.length} file(s) to Sem ${sem} / ${isSyl ? "Syllabus" : subject + " / " + kind}`, (m, entries) => {
        let list, key = "";
        if (isSyl) {
          list = m.semesters[sem].syllabus;
        } else {
          const subs = m.semesters[sem].subjects;
          // reuse existing subject even if typed in different case
          key = Object.keys(subs).find((k) => k.toLowerCase() === subject.toLowerCase()) || subject;
          subs[key] = subs[key] || {};
          KINDS.forEach((k) => (subs[key][k] = subs[key][k] || []));
          list = subs[key][kind];
        }
        const existing = new Set(list.map((f) => f.name.toLowerCase()));
        const now = new Date().toISOString();
        items.forEach((q) => {
          const name = uniqueName(cleanSeg(q.file.name) || "file", existing);
          existing.add(name.toLowerCase());
          const path = filePath(sem, key, kind, name);
          entries.push({ path, mode: "100644", type: "blob", sha: q.sha });
          const entry = { name, path, size: q.file.size, added: now };
          if (featured) entry.featured = true;
          list.push(entry);
        });
      });
      $("#up-featured").checked = false;
      items.forEach((q) => (q.status = "done ✓")); renderQueue();
      toast(`${items.length} file${items.length > 1 ? "s" : ""} uploaded. Live on the site in ~1–2 min.`);
      setTimeout(() => { ui.queue = ui.queue.filter((q) => q.status !== "done ✓"); renderQueue(); }, 2500);
      ui.mgSem = sem; buildSegs(); renderAll();
    } catch (err) {
      items.forEach((q) => { if (q.status !== "done ✓") q.status = "ready"; });
      renderQueue();
      toast("Upload failed: " + err.message, "err", 8000);
      if (err.status === 401) logout();
    } finally { setBusy(false); }
  });

  // ---------- manage ----------
  $("#mg-q").addEventListener("input", (e) => { ui.mgQ = e.target.value.trim().toLowerCase(); renderManage(); });
  $("#btn-refresh").addEventListener("click", () => { if (!S.busy) refresh(); });

  function renderManage() {
    if (!S.manifest) return;
    const sm = S.manifest.semesters[ui.mgSem];
    const subs = sm.subjects;
    const q = ui.mgQ;
    const html = [];
    const row = (f, kind, subject) => `
            <li class="m-file" data-subject="${esc(subject)}" data-kind="${kind}" data-path="${esc(f.path)}">
              <span class="badge ${kind} mono">${KIND_LABEL[kind] || kind}</span>
              <div class="m-info">
                <span class="m-name">${f.featured ? '<span class="m-feat" title="Featured">★</span>' : ""}${esc(f.name)}</span>
                <span class="m-meta mono">${fmtSize(f.size)}${f.added ? " · " + fmtDate(f.added) : ""}</span>
              </div>
              <div class="m-actions">
                <a class="mini-btn" href="../${encPath(f.path)}" target="_blank" rel="noopener">Open</a>
                ${kind === "syllabus" ? "" : `<button type="button" class="mini-btn star ${f.featured ? "on" : ""}" data-act="feature" title="${f.featured ? "Remove from Featured" : "Mark as Featured"}">★</button>`}
                <button type="button" class="mini-btn" data-act="rename">Rename</button>
                <button type="button" class="mini-btn danger" data-act="delete">Delete</button>
              </div>
            </li>`;
    const match = (f, name) => !q || f.name.toLowerCase().includes(q) || name.toLowerCase().includes(q);
    const sylRows = sm.syllabus.filter((f) => match(f, "syllabus")).map((f) => row(f, "syllabus", ""));
    if (sylRows.length) html.push(`<div class="m-subject"><h3>Syllabus</h3><ul>${sylRows.join("")}</ul></div>`);
    Object.keys(subs).sort(natural.compare).forEach((name) => {
      const s = subs[name];
      const rows = [];
      KINDS.forEach((kind) => {
        (s[kind] || []).slice().sort((a, b) => natural.compare(a.name, b.name)).forEach((f) => { if (match(f, name)) rows.push(row(f, kind, name)); });
      });
      if (rows.length) html.push(`<div class="m-subject"><h3>${esc(name)}</h3><ul>${rows.join("")}</ul></div>`);
    });
    $("#manage-list").innerHTML = html.length ? html.join("") :
      `<p class="muted small mono empty-mini">${q ? "No files match." : `No files in Sem ${pad(ui.mgSem)} yet — upload some on the left.`}</p>`;
    $$("#manage-list [data-act]").forEach((b) => b.addEventListener("click", onManageClick));
  }

  function findEntry(m, sem, subject, kind, path) {
    const s = kind === "syllabus" ? m.semesters[sem] : m.semesters[sem].subjects[subject];
    if (!s) return null;
    const list = (kind === "syllabus" ? s.syllabus : s[kind]) || [];
    const idx = list.findIndex((f) => f.path === path);
    return idx < 0 ? null : { s, list, idx, f: list[idx] };
  }

  function onManageClick(e) {
    if (S.busy) return;
    const btn = e.currentTarget;
    const li = btn.closest(".m-file");
    const ctx = { sem: ui.mgSem, subject: li.dataset.subject, kind: li.dataset.kind, path: li.dataset.path };
    if (btn.dataset.act === "delete") {
      if (!btn.classList.contains("confirm")) {
        btn.classList.add("confirm"); btn.textContent = "Sure?";
        setTimeout(() => { if (btn.isConnected) { btn.classList.remove("confirm"); btn.textContent = "Delete"; } }, 3500);
        return;
      }
      doDelete(ctx);
    } else if (btn.dataset.act === "rename") {
      startRename(li, ctx);
    } else if (btn.dataset.act === "feature") {
      doFeature(ctx);
    }
  }

  async function doDelete(ctx) {
    setBusy(true);
    try {
      let removed = "";
      await commit(`Delete ${ctx.path}`, (m, entries) => {
        const hit = findEntry(m, ctx.sem, ctx.subject, ctx.kind, ctx.path);
        if (!hit) throw new Error("File already removed — refresh the list.");
        removed = hit.f.name;
        hit.list.splice(hit.idx, 1);
        if (ctx.kind !== "syllabus" && KINDS.every((k) => !(hit.s[k] || []).length)) delete m.semesters[ctx.sem].subjects[ctx.subject];
        entries.push({ path: ctx.path, mode: "100644", type: "blob", sha: null });
      });
      toast(`Deleted "${removed}".`);
      renderAll();
    } catch (err) {
      toast("Delete failed: " + err.message, "err", 7000);
      if (err.status === 401) logout();
    } finally { setBusy(false); }
  }

  async function doFeature(ctx) {
    setBusy(true);
    try {
      let on = false, name = "";
      await commit(`Toggle featured: ${ctx.path}`, (m) => {
        const hit = findEntry(m, ctx.sem, ctx.subject, ctx.kind, ctx.path);
        if (!hit) throw new Error("File not found — refresh the list.");
        on = !hit.f.featured; name = hit.f.name;
        if (on) hit.f.featured = true; else delete hit.f.featured;
      });
      toast(on ? `★ "${name}" is now Featured.` : `"${name}" removed from Featured.`);
      renderAll();
    } catch (err) {
      toast("Failed: " + err.message, "err", 7000);
      if (err.status === 401) logout();
    } finally { setBusy(false); }
  }

  function startRename(li, ctx) {
    const nameEl = li.querySelector(".m-name");
    const old = nameEl.textContent;
    const ext = extOf(old);
    const base = old.slice(0, old.length - ext.length);
    const info = li.querySelector(".m-info");
    const actions = li.querySelector(".m-actions");
    const keep = info.innerHTML, keepA = actions.innerHTML;
    info.innerHTML = `<div class="rename-row"><input class="rename-input" value="${esc(base)}" aria-label="New name" /><span class="mono muted">${esc(ext)}</span></div>`;
    actions.innerHTML = `<button type="button" class="mini-btn ok" data-r="save">Save</button><button type="button" class="mini-btn" data-r="cancel">Cancel</button>`;
    const input = info.querySelector("input");
    input.focus(); input.select();
    const cancel = () => { info.innerHTML = keep; actions.innerHTML = keepA; actions.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", onManageClick)); };
    const save = async () => {
      const nb = cleanSeg(input.value);
      if (!nb) { input.focus(); return; }
      const newName = nb + ext;
      if (newName === old) { cancel(); return; }
      setBusy(true);
      try {
        await commit(`Rename ${old} → ${newName}`, async (m, entries, c) => {
          const hit = findEntry(m, ctx.sem, ctx.subject, ctx.kind, ctx.path);
          if (!hit) throw new Error("File not found — refresh the list.");
          const existing = new Set(hit.list.filter((_, i) => i !== hit.idx).map((f) => f.name.toLowerCase()));
          const finalName = uniqueName(newName, existing);
          const newPath = filePath(ctx.sem, ctx.subject, ctx.kind, finalName);
          const sha = await blobShaAt(c.tree, ctx.path);
          entries.push({ path: newPath, mode: "100644", type: "blob", sha });
          entries.push({ path: ctx.path, mode: "100644", type: "blob", sha: null });
          hit.f.name = finalName; hit.f.path = newPath;
        });
        toast(`Renamed to "${newName}".`);
        renderAll();
      } catch (err) {
        toast("Rename failed: " + err.message, "err", 7000);
        cancel();
        if (err.status === 401) logout();
      } finally { setBusy(false); }
    };
    actions.querySelector('[data-r="save"]').addEventListener("click", save);
    actions.querySelector('[data-r="cancel"]').addEventListener("click", cancel);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); if (e.key === "Escape") cancel(); });
  }

  // ---------- settings / password ----------
  const modal = $("#modal-settings");
  $("#btn-settings").addEventListener("click", () => { msg("#pw-msg", ""); $("#new-pw").value = $("#new-pw2").value = ""; modal.hidden = false; $("#new-pw").focus(); });
  $("#pw-cancel").addEventListener("click", () => (modal.hidden = true));
  modal.addEventListener("click", (e) => { if (e.target === modal) modal.hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") modal.hidden = true; });
  $("#form-pw").addEventListener("submit", async (e) => {
    e.preventDefault();
    const p1 = $("#new-pw").value, p2 = $("#new-pw2").value;
    if (p1.length < 10) return msg("#pw-msg", "At least 10 characters.");
    if (p1 !== p2) return msg("#pw-msg", "Passwords don't match.");
    const btn = $("#pw-save"); btn.disabled = true; btn.textContent = "Saving…";
    try {
      const enc = await encryptToken(S.token, p1);
      const vault = { v: 1, owner: S.owner, repo: S.repo, branch: S.branch, ...enc };
      const cur = await gh(R(`/contents/${encPath(VAULT_PATH)}?ref=${encodeURIComponent(S.branch)}`));
      await gh(R(`/contents/${encPath(VAULT_PATH)}`), { method: "PUT", body: JSON.stringify({ message: "Admin: change password", sha: cur.sha, branch: S.branch, content: bufToB64(new TextEncoder().encode(JSON.stringify(vault, null, 2) + "\n")) }) });
      modal.hidden = true;
      toast("Password changed. Works on the site in ~1–2 min.");
    } catch (err) { msg("#pw-msg", err.message); }
    finally { btn.disabled = false; btn.textContent = "Save"; }
  });

  $("#btn-logout").addEventListener("click", logout);

  boot();
})();
