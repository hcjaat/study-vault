// ============================================================
//  SITE CONFIG — yahan apni details badal sakte ho
// ============================================================
window.SITE_CONFIG = {
  siteTitle: "Study Vault",
  studentName: "Hemant",
  tagline: "For everyone who starts studying the night before the exam.",

  // Dosto ke cards (footer me). name / title / emoji / line
  crew: [
    { name: "Aman", emoji: "💻", title: "Chief Tech Officer", line: "Laptop slow ho, code na chale ya WiFi rootha ho — ek call, problem solved. Asli technical banda." },
    { name: "Manish", emoji: "📈", title: "Topper in Disguise", line: "Technical nahi hai, phir bhi result aate hi sab usi se poochte hain: \"bhai, kaise?\"" },
    { name: "Arnold", emoji: "🕵️", title: "Secret Studier", line: "Bolta hai \"kuch nahi padha yaar\", phir chhup-chhup ke poora syllabus khatam." },
    { name: "Arpit", emoji: "😎", title: "Chill Mode: ON", line: "Exam kal hai? Koi na, pehle chai. Tension lena iske syllabus me hi nahi hai." },
    { name: "Rishabh", emoji: "🛋️", title: "Chill Mode: Also ON", line: "Arpit ka chill partner. Dono saath ho to tension bhi relax ho jaati hai." }
  ],

  // Hero me har refresh pe nayi line
  quips: [
    "Attendance 74%? Notes 100%.",
    "Backbencher approved ✅",
    "Topper ka secret, ab sabka.",
    "Syllabus lamba hai, raat chhoti — chalo shuru karein.",
    "PYQs padh liye = aadha paper solve.",
    "Chai ☕ + PYQs = Pass ✔️",
    "Ctrl+C from seniors, Ctrl+V into brain.",
    "Kal exam hai? Perfect timing. 🌙",
    "Lab file complete? Ab ho jayegi.",
    "Padhai ka jugaad, ek hi jagah."
  ],
  course: "B.Tech CSE (AI & ML)",
  college: "DPG Institute of Technology & Management, Gurugram",
  collegeShort: "DPG ITM",
  university: "Maharshi Dayanand University, Rohtak",
  universityShort: "MDU Rohtak",
  semesters: [1, 3, 4, 5],

  // Telegram username (bina @ ke) — error report + "send content" ke liye
  telegram: "HemuChoudharyy",

  // File types (order = site pe dikhne ka order)
  types: [
    { key: "notes", label: "Notes" },
    { key: "pyq", label: "PYQs" },
    { key: "practical", label: "Practicals" },
    { key: "assignment", label: "Assignments" }
  ],

  // Optional — admin dashboard khud detect kar leta hai
  github: { owner: "hcjaat", repo: "study-vault", branch: "main" }
};
