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
## Admin dashboard (Google login)

- **Super User:** `hemant.ktp8@gmail.com` — upload, delete, rename, ⭐ Featured, admins add/remove, 🔔 notifications
- **Admin:** jinki Gmail Super User add kare — sirf upload. Har upload ki notification Super User ko.
- Dashboard: `https://hcjaat.github.io/study-vault/admin/`

### Firebase setup (ek baar)
1. console.firebase.google.com → **Add project** → naam `study-vault` → Analytics off → Create
2. **Authentication → Get started → Sign-in method → Google → Enable** → Save
3. **Authentication → Settings → Authorized domains → Add domain** → `hcjaat.github.io`
4. **Firestore Database → Create database** → location `asia-south1 (Mumbai)` → **production mode**
5. Firestore → **Rules** tab → `firestore.rules` file ka poora content paste → **Publish**
6. ⚙️ **Project settings → Your apps → Web (</>)** → register → `firebaseConfig` values
   `assets/js/firebase-config.js` me paste karo → push
7. GitHub **fine-grained token**: github.com/settings/personal-access-tokens/new →
   Repository access: *Only select* → `study-vault` → Permissions → **Contents: Read and write**
8. `/admin/` kholo → **Sign in with Google** → token paste → **Admins** se dosto ki Gmail add karo

## Limits
- Ek file max **95 MB** (GitHub limit 100 MB). Badi scanned PDFs pehle compress karo.
- Poora repo ~1 GB tak rakho.
