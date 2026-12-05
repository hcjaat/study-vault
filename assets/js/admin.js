// ============================================================
//  Study Vault — admin dashboard (Firebase Google login)
//  Roles:
//   • Super User (window.SUPER_USER) — everything + manage admins + GitHub token
//   • Admin (email in Firestore /admins) — upload, delete, rename, featured
//  Every change notifies everyone else (realtime bell + toast).
//  Files go to GitHub — every action = ONE git commit
//  (files + data/files.json + sitemap.xml).
// ============================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, deleteDoc, updateDoc, collection, addDoc,
  query, orderBy, limit, onSnapshot, serverTimestamp, arrayUnion
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const CFG = window.SITE_CONFIG || {};
const FB = window.FIREBASE_CONFIG || {};
const SUPER = String(window.SUPER_USER || "").trim().toLowerCase();
const API = "https://api.github.com";
const MANIFEST = "data/files.json";
const MAX_BYTES = 95 * 1024 * 1024;

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const sems = CFG.semesters || [3, 4, 5];
const KINDS = (CFG.types || [{ key: "notes" }, { key: "pyq" }, { key: "practical" }, { key: "assignment" }]).map((t) => t.key);
const KIND_LABEL = { notes: "NOTE", pyq: "PYQ", practical: "LAB", assignment: "ASSGN", syllabus: "SYLLABUS" };
const KIND_NAME = { notes: "Notes", pyq: "PYQs", practical: "Practicals", assignment: "Assignments", syllabus: "Syllabus" };
const pad = (n) => String(n).padStart(2, "0");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

document.querySelectorAll("[data-site]").forEach((el) => { if (CFG[el.dataset.site]) el.textContent = CFG[el.dataset.site]; });

// ---------------- state ----------------
const S = { token: null, owner: "", repo: "", branch: "main", manifest: null, busy: false, user: null, role: null, unsub: [] };
const ui = { upSem: sems[sems.length - 1], upType: "notes", mgSem: sems[sems.length - 1], queue: [], mgQ: "" };
const isSuper = () => S.role === "super";

// ---------------- UI helpers ----------------
const VIEWS = ["loading", "config", "login", "denied", "waiting", "setup", "dash"];
function show(view) {
  VIEWS.forEach((v) => ($("#view-" + v).hidden = v !== view));
  $("#nav-dash").hidden = view !== "dash";
}
function toast(msg, kind = "ok", ms = 4200) {
  const t = document.createElement("div");
  t.className = "toast " + kind;
  t.textContent = msg;
  $("#toasts").appendChild(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, ms);
}
function setBusy(b) { S.busy = b; document.body.classList.toggle("is-busy", b); updateUploadBtn(); }
const msg = (id, text, kind = "err") => { const el = $(id); el.textContent = text || ""; el.className = "form-msg " + (text ? kind : ""); };
function fmtSize(b) {
  if (b == null) return "";
  if (b < 1024) return b + " B";
  if (b < 1048576) return (b / 1024).toFixed(0) + " KB";
  return (b / 1048576).toFixed(1) + " MB";
}
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
const toDate = (ts) => (!ts ? null : ts.toDate ? ts.toDate() : new Date(ts));
function ago(d) {
  if (!d) return "just now";
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86400) return Math.floor(s / 3600) + " hr ago";
  if (s < 7 * 86400) return Math.floor(s / 86400) + " day" + (s < 172800 ? "" : "s") + " ago";
  return fmtDate(d);
}

// ---------------- base64 ----------------
function bufToB64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function b64ToUtf8(b64) {
  const s = atob(String(b64).replace(/\s/g, ""));
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new TextDecoder().decode(u);
}

// ---------------- GitHub API ----------------
async function gh(path, opts = {}) {
  const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", Authorization: "Bearer " + S.token };
  if (opts.body) headers["Content-Type"] = "application/json";
  const res = await fetch(API + path, { ...opts, headers, cache: "no-store" });
  if (!res.ok) {
    let m = res.statusText;
    try { m = (await res.json()).message || m; } catch (_) {}
    const e = new Error(m);
    e.status = res.status;
    if (res.status === 401) e.message = isSuper() ? "GitHub token is invalid or expired — update it in Settings." : "GitHub token expired — ask the Super User to update it.";
    throw e;
  }
  return res.status === 204 ? null : res.json();
}
const R = (p) => `/repos/${encodeURIComponent(S.owner)}/${encodeURIComponent(S.repo)}${p}`;
const encPath = (p) => p.split("/").map(encodeURIComponent).join("/");
const post = (p, body) => gh(R(p), { method: "POST", body: JSON.stringify(body) });

async function headSha() { return (await gh(R(`/git/ref/heads/${encodeURIComponent(S.branch)}`))).object.sha; }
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
    urls.map((u) => `  <url><loc>${x(u.loc)}</loc><lastmod>${u.lastmod}</lastmod><priority>${u.pr}</priority></url>`).join("\n") + "\n</urlset>\n";
}

/** ONE commit: mutate(manifest, entries, ctx) edits manifest + pushes tree entries. Retries on race. */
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
    const sm = await post("/git/blobs", { content: buildSitemap(manifest), encoding: "utf-8" });
    entries.push({ path: "sitemap.xml", mode: "100644", type: "blob", sha: sm.sha });
    const tree = await post("/git/trees", { base_tree: c.tree.sha, tree: entries });
    const nc = await post("/git/commits", { message: `${message}\n\nby ${S.user.email} via Study Vault dashboard`, tree: tree.sha, parents: [head] });
    try {
      await gh(R(`/git/refs/heads/${encodeURIComponent(S.branch)}`), { method: "PATCH", body: JSON.stringify({ sha: nc.sha }) });
      S.manifest = manifest;
      return out;
    } catch (e) {
      if (e.status === 422 && attempt < 2) continue;
      throw e;
    }
  }
}
async function blobShaAt(treeSha, path) {
  const t = await gh(R(`/git/trees/${treeSha}?recursive=1`));
  const hit = (t.tree || []).find((x) => x.path === path && x.type === "blob");
  if (!hit) throw new Error("File not found in repo: " + path);
  return hit.sha;
}

// ---------------- naming ----------------
const cleanSeg = (s) => String(s).replace(/[\\/:*?"<>|#%{}^~\[\]`]/g, "-").replace(/\s+/g, " ").replace(/^[.\s-]+|[.\s]+$/g, "").trim();
const extOf = (n) => { const m = /\.[a-z0-9]{1,6}$/i.exec(n); return m ? m[0] : ""; };
function uniqueName(name, existing) {
  if (!existing.has(name.toLowerCase())) return name;
  const ext = extOf(name), base = name.slice(0, name.length - ext.length);
  for (let i = 2; ; i++) { const n = `${base} (${i})${ext}`; if (!existing.has(n.toLowerCase())) return n; }
}
const filePath = (sem, subject, kind, name) => kind === "syllabus" ? `files/sem-${sem}/syllabus/${name}` : `files/sem-${sem}/${subject}/${kind}/${name}`;

// ============================================================
//  FIREBASE
// ============================================================
const configured = FB.apiKey && !/^PASTE/.test(FB.apiKey) && FB.projectId && !/^PASTE/.test(FB.projectId);
let auth, db;
if (!configured) {
  show("config");
} else {
  const app = initializeApp(FB);
  auth = getAuth(app);
  db = getFirestore(app);
  getRedirectResult(auth).catch((e) => msg("#login-msg", friendlyAuthError(e)));
  onAuthStateChanged(auth, onUser);
}

function friendlyAuthError(e) {
  const c = (e && e.code) || "";
  if (c.includes("unauthorized-domain")) return "This website's domain isn't allowed in Firebase yet (Authentication → Settings → Authorized domains).";
  if (c.includes("popup-closed")) return "Login window was closed. Try again.";
  if (c.includes("network")) return "Network problem — check your internet and try again.";
  return (e && e.message) || "Login failed.";
}

$("#btn-google").addEventListener("click", async () => {
  msg("#login-msg", "");
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) {
      await signInWithRedirect(auth, provider);
    } else {
      msg("#login-msg", friendlyAuthError(e));
    }
  }
});
const doLogout = async () => { S.unsub.forEach((u) => u && u()); S.unsub = []; await signOut(auth); };
$("#btn-logout").addEventListener("click", doLogout);
$("#btn-denied-logout").addEventListener("click", doLogout);
$("#btn-waiting-logout").addEventListener("click", doLogout);

async function onUser(user) {
  S.unsub.forEach((u) => u && u());
  S.unsub = [];
  document.body.classList.remove("role-super", "role-admin");
  if (!user) { S.user = null; S.role = null; show("login"); return; }
  show("loading");
  const email = String(user.email || "").toLowerCase();
  S.user = { email, name: user.displayName || email.split("@")[0], photo: user.photoURL || "" };
  if (email === SUPER) S.role = "super";
  else {
    let ok = false;
    try {
      const snap = await getDoc(doc(db, "admins", email));
      ok = snap.exists();
      if (ok && snap.data().name) S.user.name = snap.data().name;
    } catch (_) { ok = false; }
    S.role = ok ? "admin" : null;
  }
  if (!S.role) { $("#denied-email").textContent = email; show("denied"); return; }
  document.body.classList.add("role-" + S.role);

  let ghs = null;
  try { const snap = await getDoc(doc(db, "settings", "github")); ghs = snap.exists() ? snap.data() : null; }
  catch (e) { toast("Couldn't read settings: " + e.message, "err", 7000); }
  if (!ghs || !ghs.token) { isSuper() ? openSetup(false) : show("waiting"); return; }
  Object.assign(S, { token: ghs.token, owner: ghs.owner, repo: ghs.repo, branch: ghs.branch || "main" });
  await enterDash();
}

// ---------------- GitHub setup (super user) ----------------
function openSetup(fromDash) {
  const host = location.hostname;
  const guessOwner = /\.github\.io$/i.test(host) ? host.split(".")[0] : (CFG.github && CFG.github.owner) || "";
  const seg = location.pathname.split("/").filter(Boolean)[0];
  const guessRepo = /\.github\.io$/i.test(host) ? (seg && seg !== "admin" ? seg : `${guessOwner}.github.io`) : (CFG.github && CFG.github.repo) || "";
  $("#setup-owner").value = S.owner || guessOwner;
  $("#setup-repo").value = S.repo || guessRepo;
  $("#setup-token").value = "";
  $("#setup-cancel").hidden = !fromDash;
  msg("#setup-msg", "");
  show("setup");
}
$("#setup-cancel").addEventListener("click", () => show("dash"));
$("#form-setup").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isSuper()) return;
  const owner = $("#setup-owner").value.trim(), repo = $("#setup-repo").value.trim(), token = $("#setup-token").value.trim();
  const btn = $("#setup-btn");
  btn.disabled = true; btn.textContent = "Checking token…"; msg("#setup-msg", "");
  const prev = { token: S.token, owner: S.owner, repo: S.repo };
  try {
    Object.assign(S, { token, owner, repo });
    let info;
    try { info = await gh(R("")); }
    catch (err) { if (err.status === 404) throw new Error(`Repo "${owner}/${repo}" not found, or the token has no access to it.`); throw err; }
    if (info.permissions && info.permissions.push === false) throw new Error("This token can only read. Give it Contents: Read and write.");
    S.branch = info.default_branch || "main";
    await setDoc(doc(db, "settings", "github"), { token, owner, repo, branch: S.branch, updatedAt: serverTimestamp(), updatedBy: S.user.email });
    toast("GitHub connected ✔");
    await enterDash();
  } catch (err) {
    Object.assign(S, prev);
    msg("#setup-msg", err.message);
  } finally { btn.disabled = false; btn.textContent = "Save & continue"; }
});

// ============================================================
//  DASHBOARD
// ============================================================
async function enterDash() {
  show("dash");
  $("#repo-line").textContent = `${S.owner}/${S.repo} · branch ${S.branch}`;
  $("#role-line").textContent = isSuper() ? "// super user" : "// admin";
  $("#manage-title").textContent = "Manage files";
  $("#user-chip").innerHTML = `${S.user.photo ? `<img src="${esc(S.user.photo)}" alt="" referrerpolicy="no-referrer" />` : ""}<span>${esc(S.user.name)}</span><em class="role ${S.role}">${isSuper() ? "SUPER" : "ADMIN"}</em>`;
  $("#settings-repo").textContent = `Connected to ${S.owner}/${S.repo} (${S.branch}).`;
  buildSegs();
  watchNotifications();
  if (isSuper()) watchAdmins();
  await refresh();
}

async function refresh() {
  $("#manage-list").innerHTML = '<p class="mono muted small">loading…</p>';
  try { S.manifest = await readManifest(await headSha()); renderAll(); }
  catch (err) {
    $("#manage-list").innerHTML = `<p class="form-msg err">${esc(err.message)}</p>`;
    if (err.status === 401 && isSuper()) openSetup(true);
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
  $("#feat-field").classList.toggle("off", ui.upType === "syllabus");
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
    <li class="q-item ${q.status === "ready" ? "ready" : ""}">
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
  let finalSubject = subject;
  const names = [];
  try {
    for (const q of items) {
      q.status = "uploading…"; renderQueue();
      const blob = await post("/git/blobs", { content: await readB64(q.file), encoding: "base64" });
      q.sha = blob.sha; q.status = "uploaded"; renderQueue();
    }
    items.forEach((q) => (q.status = "saving…")); renderQueue();
    await commit(`Upload ${items.length} file(s) to Sem ${sem} / ${isSyl ? "Syllabus" : subject + " / " + kind}`, (m, entries) => {
      let list, key = "";
      if (isSyl) list = m.semesters[sem].syllabus;
      else {
        const subs = m.semesters[sem].subjects;
        key = Object.keys(subs).find((k) => k.toLowerCase() === subject.toLowerCase()) || subject;
        subs[key] = subs[key] || {};
        KINDS.forEach((k) => (subs[key][k] = subs[key][k] || []));
        list = subs[key][kind];
        finalSubject = key;
      }
      const existing = new Set(list.map((f) => f.name.toLowerCase()));
      const now = new Date().toISOString();
      names.length = 0;
      items.forEach((q) => {
        const name = uniqueName(cleanSeg(q.file.name) || "file", existing);
        existing.add(name.toLowerCase());
        names.push(name);
        const path = filePath(sem, key, kind, name);
        entries.push({ path, mode: "100644", type: "blob", sha: q.sha });
        const entry = { name, path, size: q.file.size, added: now, by: S.user.email };
        if (featured) entry.featured = true;
        list.push(entry);
      });
    });
    items.forEach((q) => (q.status = "done ✓")); renderQueue();
    toast(`${items.length} file${items.length > 1 ? "s" : ""} uploaded. Live on the site in ~1–2 min.`);
    $("#up-featured").checked = false;
    notify("upload", { sem, subject: isSyl ? "Syllabus" : finalSubject, kind, files: names.slice(0, 50) });
    setTimeout(() => { ui.queue = ui.queue.filter((q) => q.status !== "done ✓"); renderQueue(); }, 2500);
    ui.mgSem = sem; buildSegs(); renderAll();
  } catch (err) {
    items.forEach((q) => { if (q.status !== "done ✓") q.status = "ready"; });
    renderQueue();
    toast("Upload failed: " + err.message, "err", 8000);
  } finally { setBusy(false); }
});

// ---------- manage ----------
$("#mg-q").addEventListener("input", (e) => { ui.mgQ = e.target.value.trim().toLowerCase(); renderManage(); });
$("#btn-refresh").addEventListener("click", () => { if (!S.busy) refresh(); });

function renderManage() {
  if (!S.manifest) return;
  const sm = S.manifest.semesters[ui.mgSem];
  const subs = sm.subjects, q = ui.mgQ, html = [];
  const row = (f, kind, subject) => `
    <li class="m-file" data-subject="${esc(subject)}" data-kind="${kind}" data-path="${esc(f.path)}">
      <span class="badge ${kind} mono">${KIND_LABEL[kind] || kind}</span>
      <div class="m-info">
        <span class="m-name">${f.featured ? '<span class="m-feat" title="Featured">★</span>' : ""}${esc(f.name)}</span>
        <span class="m-meta mono">${fmtSize(f.size)}${f.added ? " · " + fmtDate(f.added) : ""}${f.by ? " · " + esc(f.by.split("@")[0]) : ""}</span>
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
    const rows = [];
    KINDS.forEach((kind) => (subs[name][kind] || []).slice().sort((a, b) => natural.compare(a.name, b.name)).forEach((f) => { if (match(f, name)) rows.push(row(f, kind, name)); }));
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
  } else if (btn.dataset.act === "rename") startRename(li, ctx);
  else if (btn.dataset.act === "feature") doFeature(ctx);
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
    notify("delete", { sem: ctx.sem, subject: ctx.kind === "syllabus" ? "Syllabus" : ctx.subject, kind: ctx.kind, files: [removed] });
    renderAll();
  } catch (err) { toast("Delete failed: " + err.message, "err", 7000); }
  finally { setBusy(false); }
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
    notify(on ? "feature" : "unfeature", { sem: ctx.sem, subject: ctx.subject, kind: ctx.kind, files: [name] });
    renderAll();
  } catch (err) { toast("Failed: " + err.message, "err", 7000); }
  finally { setBusy(false); }
}

function startRename(li, ctx) {
  const old = li.querySelector(".m-name").textContent.replace(/^★/, "");
  const ext = extOf(old), base = old.slice(0, old.length - ext.length);
  const info = li.querySelector(".m-info"), actions = li.querySelector(".m-actions");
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
      let finalName = newName;
      await commit(`Rename ${old} → ${newName}`, async (m, entries, c) => {
        const hit = findEntry(m, ctx.sem, ctx.subject, ctx.kind, ctx.path);
        if (!hit) throw new Error("File not found — refresh the list.");
        const existing = new Set(hit.list.filter((_, i) => i !== hit.idx).map((f) => f.name.toLowerCase()));
        finalName = uniqueName(newName, existing);
        const newPath = filePath(ctx.sem, ctx.subject, ctx.kind, finalName);
        const sha = await blobShaAt(c.tree, ctx.path);
        entries.push({ path: newPath, mode: "100644", type: "blob", sha });
        entries.push({ path: ctx.path, mode: "100644", type: "blob", sha: null });
        hit.f.name = finalName; hit.f.path = newPath;
      });
      toast(`Renamed to "${finalName}".`);
      notify("rename", { sem: ctx.sem, subject: ctx.kind === "syllabus" ? "Syllabus" : ctx.subject, kind: ctx.kind, files: [old, finalName] });
      renderAll();
    } catch (err) { toast("Rename failed: " + err.message, "err", 7000); cancel(); }
    finally { setBusy(false); }
  };
  actions.querySelector('[data-r="save"]').addEventListener("click", save);
  actions.querySelector('[data-r="cancel"]').addEventListener("click", cancel);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); if (e.key === "Escape") cancel(); });
}

// ============================================================
//  NOTIFICATIONS (everyone) · ADMINS + SETTINGS (super user)
// ============================================================
function openModal(id) { $(id).hidden = false; }
$$(".modal").forEach((m) => {
  m.addEventListener("click", (e) => { if (e.target === m || e.target.closest("[data-close]")) m.hidden = true; });
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") $$(".modal").forEach((m) => (m.hidden = true)); });

// One shared feed. Each user has their own read / cleared state (readBy / hiddenBy),
// and never sees their own actions.
async function notify(action, d) {
  const files = d.files || [];
  try {
    await addDoc(collection(db, "notifications"), {
      by: S.user.email, byName: S.user.name, action, sem: d.sem, subject: d.subject || "", kind: d.kind,
      files, count: files.length, at: serverTimestamp(), readBy: [S.user.email], hiddenBy: []
    });
  } catch (e) { console.warn("notification failed", e); }
}
const ACTION_TEXT = {
  upload: (n) => `uploaded <strong>${n.count}</strong> file${n.count > 1 ? "s" : ""}`,
  delete: () => "deleted",
  rename: () => "renamed",
  feature: () => "marked ★ Featured",
  unfeature: () => "removed ★ Featured from"
};
const ACTION_PLAIN = {
  upload: (n) => `uploaded ${n.count} file${n.count > 1 ? "s" : ""}`,
  delete: (n) => `deleted "${(n.files || [])[0] || "a file"}"`,
  rename: (n) => `renamed "${(n.files || [])[0]}" → "${(n.files || [])[1]}"`,
  feature: (n) => `featured "${(n.files || [])[0]}"`,
  unfeature: (n) => `un-featured "${(n.files || [])[0]}"`
};
const me = () => S.user && S.user.email;
// old notifications (before readBy existed) used a single `read` flag
const isUnread = (n) => !(n.readBy ? n.readBy.includes(me()) : n.read);
let notifs = [], notifFirst = true;
function watchNotifications() {
  notifs = []; notifFirst = true;
  const qy = query(collection(db, "notifications"), orderBy("at", "desc"), limit(100));
  S.unsub.push(onSnapshot(qy, (snap) => {
    const prevIds = new Set(notifs.map((n) => n.id));
    notifs = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .filter((n) => n.by !== me() && !(n.hiddenBy || []).includes(me()));
    const unread = notifs.filter(isUnread);
    const bc = $("#bell-count");
    bc.textContent = unread.length > 9 ? "9+" : unread.length;
    bc.hidden = unread.length === 0;
    $("#btn-bell").classList.toggle("ring", unread.length > 0);
    if (!notifFirst) {
      const fresh = notifs.filter((n) => !prevIds.has(n.id) && isUnread(n));
      fresh.forEach((n) => {
        const f = ACTION_PLAIN[n.action] || ACTION_PLAIN.upload;
        toast(`🔔 ${n.byName || n.by} ${f(n)} — Sem ${n.sem} › ${n.subject}`, "ok", 7000);
      });
      if (fresh.length && !S.busy) refresh();
    }
    notifFirst = false;
    renderNotifs();
  }, (err) => console.warn("notifications", err)));
}
function renderNotifs() {
  const list = $("#notif-list");
  if (!notifs.length) { list.innerHTML = `<li class="notif-empty muted small">Koi notification nahi. Sab shaant hai. 😴</li>`; return; }
  list.innerHTML = notifs.map((n) => {
    const unread = isUnread(n);
    const where = n.kind === "syllabus" ? `Sem ${pad(n.sem)} › Syllabus` : `Sem ${pad(n.sem)} › ${esc(n.subject)} › ${KIND_NAME[n.kind] || n.kind}`;
    const fl = n.action === "rename" ? [`${(n.files || [])[0]} → ${(n.files || [])[1]}`] : (n.files || []);
    const files = fl.slice(0, 4).map((f) => `<span class="nf-file">${esc(f)}</span>`).join("") + (fl.length > 4 ? `<span class="nf-file more">+${fl.length - 4} more</span>` : "");
    const verb = (ACTION_TEXT[n.action] || ACTION_TEXT.upload)(n);
    return `<li class="notif ${unread ? "unread" : ""}" data-id="${esc(n.id)}">
      <div class="nf-dot" aria-hidden="true"></div>
      <div class="nf-body">
        <p><strong>${esc(n.byName || n.by)}</strong> ${verb} <span class="mono nf-where">${where}</span></p>
        <div class="nf-files">${files}</div>
        <span class="nf-time mono">${esc(n.by)} · ${ago(toDate(n.at))}</span>
      </div>
      ${unread ? `<button type="button" class="mini-btn" data-read="${esc(n.id)}">Read</button>` : ""}
    </li>`;
  }).join("");
  list.querySelectorAll("[data-read]").forEach((b) => b.addEventListener("click", () => markRead(b.dataset.read)));
}
const markRead = (id) => updateDoc(doc(db, "notifications", id), { readBy: arrayUnion(me()) }).catch((e) => console.warn(e));
$("#btn-bell").addEventListener("click", () => openModal("#modal-notif"));
$("#notif-read").addEventListener("click", async () => {
  await Promise.all(notifs.filter(isUnread).map((n) => markRead(n.id)));
});
$("#notif-clear").addEventListener("click", async () => {
  await Promise.all(notifs.filter((n) => !isUnread(n)).map((n) =>
    updateDoc(doc(db, "notifications", n.id), { hiddenBy: arrayUnion(me()) }).catch((e) => console.warn(e))));
});

let admins = [];
function watchAdmins() {
  S.unsub.push(onSnapshot(collection(db, "admins"), (snap) => {
    admins = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => natural.compare(a.id, b.id));
    renderAdmins();
  }, (err) => console.warn("admins", err)));
}
function renderAdmins() {
  $("#admin-list").innerHTML = `
    <li class="admin-row super"><span class="role super">SUPER</span><div><strong>${esc(S.user.name)}</strong><span class="mono muted small">${esc(SUPER)}</span></div></li>` +
    (admins.length ? admins.map((a) => `
    <li class="admin-row"><span class="role admin">ADMIN</span>
      <div><strong>${esc(a.name || a.id.split("@")[0])}</strong><span class="mono muted small">${esc(a.id)}${a.addedAt ? " · added " + fmtDate(toDate(a.addedAt)) : ""}</span></div>
      <button type="button" class="mini-btn danger" data-rm="${esc(a.id)}">Remove</button></li>`).join("")
    : `<li class="notif-empty muted small">Abhi koi admin nahi hai. Upar Gmail daal ke add karo.</li>`);
  $("#admin-list").querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", async () => {
    if (!b.classList.contains("confirm")) { b.classList.add("confirm"); b.textContent = "Sure?"; setTimeout(() => { if (b.isConnected) { b.classList.remove("confirm"); b.textContent = "Remove"; } }, 3500); return; }
    try { await deleteDoc(doc(db, "admins", b.dataset.rm)); toast(`${b.dataset.rm} removed.`); }
    catch (e) { toast("Remove failed: " + e.message, "err"); }
  }));
}
$("#btn-admins").addEventListener("click", () => { msg("#admin-msg", ""); openModal("#modal-admins"); $("#admin-email").focus(); });
$("#form-admin").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#admin-email").value.trim().toLowerCase();
  const name = $("#admin-name").value.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return msg("#admin-msg", "Enter a valid email.");
  if (email === SUPER) return msg("#admin-msg", "That's you — you're already the Super User. 😎");
  if (admins.some((a) => a.id === email)) return msg("#admin-msg", "Already an admin.");
  const btn = $("#admin-add-btn"); btn.disabled = true;
  try {
    await setDoc(doc(db, "admins", email), { name, addedAt: serverTimestamp(), addedBy: S.user.email });
    $("#admin-email").value = ""; $("#admin-name").value = "";
    msg("#admin-msg", `Added! ${email} can now sign in at this page.`, "ok");
  } catch (err) { msg("#admin-msg", err.message); }
  finally { btn.disabled = false; }
});
$("#btn-settings").addEventListener("click", () => openModal("#modal-settings"));
$("#btn-update-token").addEventListener("click", () => { $("#modal-settings").hidden = true; openSetup(true); });
