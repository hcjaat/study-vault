# Study Vault — B.Tech CSE (AI & ML) Notes & PYQs

DPG ITM Gurugram · MDU Rohtak — Sem 1, 3, 4, 5 ke Notes, PYQs, Practical files, Assignments aur Syllabus.

## Folder structure

```
index.html          → Homepage (Featured, Semesters, Recently added)
semester.html       → Semester page (?sem=1 / 3 / 4 / 5)
admin/              → Admin dashboard (sirf password se khulta hai)
assets/js/config.js → Naam, college, Telegram, semesters — yahan badlo
data/files.json     → Saari files ki list (dashboard khud update karta hai)
files/sem-N/<Subject>/<notes|pyq|practical|assignment>/…
files/sem-N/syllabus/…
```

## GitHub pe live karna (Step 4)

1. **Repo banao** → github.com → New repository → naam jaise `study-vault` → **Public** → Create.
2. **Files upload karo** → repo me "uploading an existing file" link →
   is zip ko unzip karke folder ke **andar ka sab kuch** (index.html, semester.html, admin, assets, data, files …)
   drag & drop karo → *Commit changes*.
3. **Pages on karo** → repo ki **Settings → Pages** → Source: *Deploy from a branch* →
   Branch: `main` / `(root)` → Save. 1–2 minute me site live:
   `https://<username>.github.io/study-vault/`
4. **Token banao** (dashboard ke liye) → GitHub **Settings → Developer settings → Personal access tokens →
   Fine-grained tokens → Generate new token**
   - Repository access: **Only select repositories** → `study-vault`
   - Permissions → Repository → **Contents: Read and write**
   - Expiration: sabse lamba option
5. **Dashboard setup** → `https://<username>.github.io/study-vault/admin/` kholo →
   username, repo name, token aur naya password (10+ characters) daalo → *Save & continue*.
   Agli baar se sirf password.

Token expire ho jaye ya password bhool jao → login page pe *"Run setup again"* → naya token + naya password.

## Dashboard se kya-kya hota hai
- Upload: Semester → Subject → Type (Notes / PYQs / Practicals / Assignments / Syllabus), ek saath kai files
- ⭐ Featured mark/unmark (homepage pe dikhta hai)
- Rename, Delete
- Har change 1–2 minute me website pe

## Limits
- Ek file max **95 MB** (GitHub limit 100 MB). Badi scanned PDFs pehle compress karo.
- Poora repo ~1 GB tak rakho.
