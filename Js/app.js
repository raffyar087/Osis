// ===== IMPORT: modul Firebase =====
import { auth, db, app } from "./firebase.js";

import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut,
  createUserWithEmailAndPassword, getAuth as getSecondaryAuth
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

import {
  collection, doc, getDoc, getDocs, addDoc, setDoc, updateDoc, deleteDoc,
  query, orderBy, serverTimestamp, increment, writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// ===== PENGATURAN DASAR: variabel dan daftar halaman =====
const $ = (s, el = document) => el.querySelector(s);

const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const page = document.body.dataset.page || "home";

let currentUser = null;

let currentProfile = null;

const paths = {
  home: "index.html", login: "login.html", siswa: "siswa.html",
  anggota: "anggota.html", operator: "operator.html", points: "poin-anggota.html",
  program: "program-kerja.html", jadwal: "jadwal-rapat.html",
  tugas: "tugas.html", profil: "profil-anggota.html",
  informasi: "kelola-informasi.html", anggotaKelola: "kelola-anggota.html",
  dokumentasi: "kelola-dokumentasi.html", akun: "kelola-akun.html",
  pengaturan: "pengaturan.html"
};

const go = key => location.href = paths[key] || "index.html";

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));

const roleLabel = role => ({ operator: "Operator", ketua: "Ketua OSIS", anggota: "Anggota OSIS" }[role] || "Pengunjung");

const canGivePoints = () => ["operator", "ketua"].includes(currentProfile?.role);

const isOperator = () => currentProfile?.role === "operator";

// ===== NOTIFIKASI =====
function toast(message, error = false) {
  let el = $("#toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast";
    document.body.append(el);
  }
  el.classList.add("toast");
  el.textContent = message;
  el.classList.toggle("error", error);
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2800);
}

function setText(selector, value) {
  const el = $(selector);
  if (el) el.textContent = value;
}

// ===== PROFIL dan HAK AKSES =====
async function loadProfile(user) {
  const snap = await getDoc(doc(db, "users", user.uid));
  return snap.exists() ? snap.data() : null;
}

function requireRole(allowed) {
  if (!currentUser || !currentProfile || !allowed.includes(currentProfile.role)) {
    toast("Kamu tidak memiliki akses ke halaman ini.", true);
    setTimeout(() => go("login"), 900);
    return false;
  }
  return true;
}

// ===== HEADER dan tombol Keluar =====
function renderHeader() {
  const name = currentProfile?.name || currentUser?.email || "Pengunjung";
  setText("[data-user-name]", name);
  setText("[data-user-role]", roleLabel(currentProfile?.role));
  $$(".logout-btn").forEach(btn => btn.onclick = async () => {
    await signOut(auth);
    go("home");
  });
}

// ===== MENU SAMPING sesuai role =====
function renderShell() {
  const nav = $("#side-nav");
  if (!nav) return;
  const items = isOperator()
    ? [["operator", "Ringkasan", "layout-dashboard"], ["informasi", "Kelola Informasi", "megaphone"], ["anggotaKelola", "Kelola Anggota", "users"], ["points", "Poin Anggota", "star"], ["dokumentasi", "Kelola Dokumentasi", "images"], ["akun", "Kelola Akun", "key-round"], ["pengaturan", "Pengaturan", "settings"]]
    : [["anggota", "Ringkasan", "layout-dashboard"], ["program", "Program Kerja", "folder"], ["jadwal", "Jadwal Rapat", "calendar-days"], ["tugas", "Tugas Saya", "list-checks"], ["profil", "Profil Saya", "user-round"], ...(canGivePoints() ? [["points", "Poin Anggota", "star"]] : [])];
  nav.innerHTML = items.map(([key, label]) =>
    `<a class="nav-link ${page === key ? "active" : ""}" href="${paths[key]}">${label}</a>`
  ).join("");
}

// ===== FOTO: dikecilkan lalu disimpan di Firestore (tanpa Firebase Storage) =====
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 500 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.72);
  } catch {
    throw new Error("Foto tidak bisa dibaca. Pakai file JPG atau PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ===== POPUP tambah/edit data =====
function showModal(title, fields, onSave) {
  const modal = $("#modal");
  if (!modal) return;
  modal.innerHTML = `<div class="modal-backdrop"><form class="modal-card">
    <div class="modal-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close>×</button></div>
    ${fields.map(f => `<label>${esc(f.label)}
      ${f.type === "textarea" ? `<textarea name="${f.name}" ${f.required ? "required" : ""}>${esc(f.value || "")}</textarea>` :
      f.type === "file" ? `<input name="${f.name}" type="file" accept="image/*">` :
      `<input name="${f.name}" type="${f.type || "text"}" value="${esc(f.value || "")}" ${f.required ? "required" : ""}>`}
    </label>`).join("")}
    <div class="modal-actions"><button type="button" class="btn btn-light" data-close>Batal</button><button class="btn btn-primary">Simpan</button></div>
  </form></div>`;
  $$(".modal-backdrop [data-close]").forEach(b => b.onclick = () => modal.innerHTML = "");
  $(".modal-card").onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget).entries());
    try {
      if (data.photo instanceof File) {
        if (data.photo.size) data.photo = await shrinkPhoto(data.photo);
        else delete data.photo;
      }
      if (data.removePhoto) data.photo = "";
      delete data.removePhoto;
      await onSave(data);
      modal.innerHTML = "";
      toast("Data berhasil disimpan.");
      await renderDataPage();
    }
    catch (err) {
      toast(err.message || "Gagal menyimpan data.", true);
    }
  };
}

const field = (name, label, type = "text", required = true, value = "") => ({ name, label, type, required, value });

// ===== TABEL dan CRUD (tambah, edit, hapus) =====
async function getRows(col) {
  const snap = await getDocs(collection(db, col));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

function tableHTML(headers, rows, actions = true) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map(h => `<th>${h[1]}</th>`).join("")}${actions ? "<th>Aksi</th>" : ""}</tr></thead>
  <tbody>${rows.length ? rows.map(r => `<tr>${headers.map(([k]) => `<td>${esc(r[k] ?? "-")}</td>`).join("")}${actions ? `<td class="actions"><button class="text-btn" data-edit="${r.id}">Edit</button><button class="text-btn danger" data-delete="${r.id}">Hapus</button></td>` : ""}</tr>`).join("") : `<tr><td colspan="${headers.length + (actions ? 1 : 0)}" class="empty">Belum ada data.</td></tr>`}</tbody></table></div>`;
}

async function crudPage({ title, desc, col, headers, fields, canAdd = true, canEdit = true, canDelete = true }) {
  const host = $("#page-content");
  if (!host) return;
  let rows = await getRows(col);
  host.innerHTML = `<div class="section-head"><div><p class="eyebrow">PENGELOLAAN</p><h2>${title}</h2><p class="muted">${desc}</p></div>${canAdd ? '<button class="btn btn-primary" id="add-row">+ Tambah</button>' : ""}</div>
    ${tableHTML(headers, rows, canEdit || canDelete)}`;
  if (canAdd) $("#add-row").onclick = () => showModal("Tambah " + title, fields, async d => addDoc(collection(db, col), { ...d, createdAt: serverTimestamp(), createdBy: currentUser.uid }));
  $$("[data-edit]").forEach(b => b.onclick = () => {
    const row = rows.find(x => x.id === b.dataset.edit);
    showModal("Edit " + title, fields.map(f => ({ ...f, value: row[f.name] || "" })), async d => updateDoc(doc(db, col, row.id), d));
  });
  $$("[data-delete]").forEach(b => b.onclick = async () => {
    if (confirm("Yakin ingin menghapus data ini?")) {
      await deleteDoc(doc(db, col, b.dataset.delete));
      toast("Data dihapus.");
      await renderDataPage();
    }
  });
}

// ===== HALAMAN DATA: program, jadwal, tugas, informasi, dokumentasi, pengaturan =====
async function renderDataPage() {
  if (page === "anggotaKelola") return renderPeople();
  if (page === "program") return crudPage({ title: "Program Kerja", desc: "Daftar program kerja OSIS.", col: "programs", headers: [["name", "Nama Program"], ["division", "Divisi"], ["status", "Status"]], fields: [field("name", "Nama program"), field("division", "Divisi"), field("status", "Status")], canAdd: isOperator(), canEdit: isOperator(), canDelete: isOperator() });
  if (page === "jadwal") return crudPage({ title: "Jadwal Rapat", desc: "Agenda rapat kepengurusan.", col: "meetings", headers: [["title", "Agenda"], ["date", "Tanggal"], ["time", "Waktu"], ["place", "Tempat"]], fields: [field("title", "Agenda"), field("date", "Tanggal", "date"), field("time", "Waktu"), field("place", "Tempat")], canAdd: isOperator(), canEdit: isOperator(), canDelete: isOperator() });
  if (page === "tugas") return crudPage({ title: "Tugas Saya", desc: "Tugas yang diberikan kepada anggota.", col: "tasks", headers: [["title", "Tugas"], ["deadline", "Tenggat"], ["status", "Status"]], fields: [field("title", "Nama tugas"), field("deadline", "Tenggat", "date"), field("status", "Status")], canAdd: isOperator(), canEdit: isOperator(), canDelete: isOperator() });
  if (page === "informasi") return crudPage({ title: "Kelola Informasi", desc: "Tambah dan perbarui informasi untuk siswa.", col: "announcements", headers: [["title", "Judul"], ["category", "Kategori"], ["date", "Tanggal"]], fields: [field("title", "Judul"), field("category", "Kategori"), field("date", "Tanggal", "date"), field("body", "Isi informasi", "textarea")] });
  if (page === "dokumentasi") return crudPage({ title: "Kelola Dokumentasi", desc: "Simpan tautan foto atau dokumentasi kegiatan.", col: "gallery", headers: [["title", "Judul"], ["category", "Kategori"], ["url", "URL foto"], ["description", "Keterangan"]], fields: [field("title", "Judul"), field("url", "URL gambar"), field("category", "Kategori (rapat/acara/sosial/sekolah)"), field("description", "Keterangan", "textarea")] });
  if (page === "pengaturan") {
    const host = $("#page-content");
    host.innerHTML = `<div class="panel"><p class="eyebrow">PENGATURAN</p><h2>Pengaturan Website</h2><p class="muted">Pengaturan dasar akun dan keamanan.</p><button class="btn btn-light" id="reset-password">Kirim email reset password</button></div>`;
    $("#reset-password").onclick = async () => {
      const { sendPasswordResetEmail } = await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");
      await sendPasswordResetEmail(auth, currentUser.email);
      toast("Email reset password dikirim.");
    };
  }
}

// ===== DAFTAR ANGGOTA PUBLIK: hanya nama, kelas, jabatan =====
async function syncPublic(users) {
  const members = users.filter(u => u.role !== "operator");
  const old = await getRows("publicMembers");
  const batch = writeBatch(db);
  old.filter(o => !members.some(m => m.id === o.id)).forEach(o => batch.delete(doc(db, "publicMembers", o.id)));
  members.forEach(m => batch.set(doc(db, "publicMembers", m.id), { name: m.name || "", className: m.className || "", position: m.position || "Anggota", photo: m.photo || "" }));
  await batch.commit();
}

// ===== KELOLA ANGGOTA (operator) =====
async function renderPeople() {
  const host = $("#page-content");
  if (!host) return;
  const users = await getRows("users");
  syncPublic(users).catch(() => toast("Daftar anggota publik gagal diperbarui.", true));
  host.innerHTML = `<div class="section-head"><div><p class="eyebrow">DATA PENGURUS</p><h2>Kelola Anggota</h2><p class="muted">Nama, kelas, jabatan, dan poin anggota.</p></div><button class="btn btn-primary" id="add-member">+ Tambah Anggota</button></div>
  ${tableHTML([["name", "Nama"], ["className", "Kelas"], ["position", "Jabatan"], ["points", "Poin"], ["role", "Role"]], users)}`;
  $("#add-member").onclick = () => showModal("Tambah data anggota", [field("name", "Nama"), field("className", "Kelas"), field("position", "Jabatan"), field("points", "Poin awal", "number"), field("role", "Role (anggota/ketua)"), field("photo", "Foto", "file", false)], async d => {
    const uid = prompt("Masukkan UID akun Firebase anggota yang sudah dibuat melalui menu Kelola Akun.");
    if (!uid) throw new Error("UID wajib diisi.");
    await setDoc(doc(db, "users", uid), { ...d, points: Number(d.points || 0), role: d.role === "ketua" ? "ketua" : "anggota" });
  });
  $$("[data-edit]").forEach(b => b.onclick = () => {
    const u = users.find(x => x.id === b.dataset.edit);
    showModal("Edit Anggota", [field("name", "Nama", "text", true, u.name), field("className", "Kelas", "text", true, u.className), field("position", "Jabatan", "text", false, u.position), field("role", "Role", "text", true, u.role), field("photo", u.photo ? "Ganti foto" : "Foto", "file", false), field("removePhoto", "Hapus foto", "checkbox", false, "ya")], async d => {
      if (!["anggota", "ketua", "operator"].includes(d.role)) throw new Error("Role harus anggota, ketua, atau operator.");
      await updateDoc(doc(db, "users", u.id), d);
    });
  });
  $$("[data-delete]").forEach(b => b.onclick = async () => {
    if (confirm("Hapus profil anggota ini? Akun Authentication tidak ikut terhapus.")) {
      await deleteDoc(doc(db, "users", b.dataset.delete));
      await renderPeople();
    }
  });
}

// ===== POIN ANGGOTA (operator dan ketua) =====
async function renderPoints() {
  const host = $("#page-content");
  if (!host) return;
  if (!canGivePoints()) {
    host.innerHTML = "<div class='panel'>Akses ditolak.</div>";
    return;
  }
  const users = (await getRows("users")).filter(u => u.role === "anggota" || u.role === "ketua");
  host.innerHTML = `<div class="section-head"><div><p class="eyebrow">APRESIASI PENGURUS</p><h2>Poin Anggota</h2><p class="muted">Operator dan Ketua OSIS dapat menambah atau mengurangi poin.</p></div></div>
  ${tableHTML([["name", "Nama"], ["className", "Kelas"], ["position", "Jabatan"], ["points", "Poin"]], users, false)}
  <div class="panel"><form id="points-form" class="form-grid">
    <label>Pilih anggota<select name="memberUid" required><option value="">Pilih anggota</option>${users.map(u => `<option value="${u.id}">${esc(u.name)} — ${esc(u.className)}</option>`).join("")}</select></label>
    <label>Jumlah poin (gunakan minus untuk mengurangi)<input name="amount" type="number" step="1" required></label>
    <label class="wide">Alasan<input name="reason" required placeholder="Contoh: Membantu kegiatan sekolah"></label>
    <button class="btn btn-primary">Simpan Perubahan Poin</button>
  </form></div>`;
  $("#points-form").onsubmit = async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget).entries());
    const amount = Number(d.amount);
    if (!Number.isInteger(amount) || amount === 0) {
      toast("Jumlah poin harus bilangan bulat dan bukan nol.", true);
      return;
    }
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "users", d.memberUid), { points: increment(amount) });
      batch.set(doc(collection(db, "pointHistory")), { memberUid: d.memberUid, amount, reason: d.reason, actorUid: currentUser.uid, createdAt: serverTimestamp() });
      await batch.commit();
      toast("Poin berhasil diperbarui.");
      await renderPoints();
    } catch (err) {
      toast(err.message, true);
    }
  };
}

// ===== BUAT AKUN (operator) =====
async function renderAccounts() {
  const host = $("#page-content");
  if (!host) return;
  host.innerHTML = `<div class="panel"><p class="eyebrow">AKSES PENGURUS</p><h2>Buat Akun Anggota</h2><p class="muted">Hanya operator yang dapat membuat akun baru. Password dikelola Firebase Authentication.</p>
  <form id="create-account" class="form-grid">
    <label>Nama<input name="name" required></label><label>Kelas<input name="className" required></label>
    <label>Email<input name="email" type="email" required></label><label>Password sementara<input name="password" type="password" minlength="8" required></label>
    <label>Jabatan<input name="position"></label><button class="btn btn-primary">Buat Akun</button>
  </form></div>`;
  $("#create-account").onsubmit = async e => {
    e.preventDefault();
    const form = e.currentTarget;
    const d = Object.fromEntries(new FormData(form).entries());
    try {
      // Secondary Firebase app menjaga sesi operator tetap login saat membuat akun.
      let secondary;
      try {
        secondary = initializeApp(app.options, "SecondaryAuthApp");
      }
      catch {
        secondary = (await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js")).getApp("SecondaryAuthApp");
      }
      const secondaryAuth = getSecondaryAuth(secondary);
      const cred = await createUserWithEmailAndPassword(secondaryAuth, d.email, d.password);
      await setDoc(doc(db, "users", cred.user.uid), { name: d.name, className: d.className, position: d.position || "Anggota", role: "anggota", points: 0, createdAt: serverTimestamp() });
      await signOut(secondaryAuth);
      toast("Akun anggota berhasil dibuat.");
      form.reset();
    } catch (err) {
      toast(err.message, true);
    }
  };
}

// ===== PROFIL SAYA =====
async function renderProfile() {
  const host = $("#page-content");
  if (!host) return;
  host.innerHTML = `<div class="panel"><p class="eyebrow">AKUN SAYA</p><h2>Profil Saya</h2><form id="profile-form" class="form-grid">
  <label>Nama<input name="name" required value="${esc(currentProfile.name)}"></label>
  <label>Kelas<input name="className" required value="${esc(currentProfile.className)}"></label>
  <label>Jabatan<input value="${esc(currentProfile.position || "")}" disabled></label>
  <label>Email<input value="${esc(currentUser.email)}" disabled></label>
  <button class="btn btn-primary">Simpan Profil</button></form></div>`;
  $("#profile-form").onsubmit = async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget).entries());
    await updateDoc(doc(db, "users", currentUser.uid), d);
    currentProfile = { ...currentProfile, ...d };
    renderHeader();
    toast("Profil berhasil diperbarui.");
  };
}

// ===== DASHBOARD dan BERANDA =====
async function renderDashboard() {
  const host = $("#page-content");
  if (!host && page !== "home") return;
  if (page === "anggota") {
    host.innerHTML = `<div class="section-head"><div><p class="eyebrow">AREA ANGGOTA OSIS</p><h1>Dashboard Anggota</h1><p class="muted">Ruang kerja dan informasi internal kepengurusan OSIS.</p></div><span class="role-pill">ANGGOTA OSIS</span></div>
    <div class="stats"><article class="stat-card"><span>Program Kerja</span><strong id="program-count">–</strong><small>Program berjalan</small></article><article class="stat-card"><span>Jadwal</span><strong id="meeting-count">–</strong><small>Agenda rapat</small></article><article class="stat-card"><span>Poin Saya</span><strong>${Number(currentProfile.points || 0)}</strong><small>Total poin</small></article></div>
    <div class="panel"><p class="eyebrow">PROFIL ANGGOTA</p><h2>${esc(currentProfile.name)}</h2><p class="muted">${esc(currentProfile.className)} · ${esc(currentProfile.position || "Anggota OSIS")}</p></div>
    <div class="panel"><h2>Aktivitas Kepengurusan</h2><p>Gunakan menu Program Kerja, Jadwal Rapat, dan Tugas Saya untuk melihat kegiatan.</p></div>`;
    setText("#program-count", String((await getRows("programs")).length));
    setText("#meeting-count", String((await getRows("meetings")).length));
  } else if (page === "operator") {
    const [a, b, c] = await Promise.all([getRows("announcements"), getRows("users"), getRows("gallery")]);
    host.innerHTML = `<div class="section-head"><div><p class="eyebrow">AREA OPERATOR</p><h1>Dashboard Operator</h1><p class="muted">Kelola konten dan data website OSIS.</p></div><span class="role-pill">OPERATOR</span></div>
    <div class="stats"><article class="stat-card"><span>Informasi</span><strong>${a.length}</strong><small>Jumlah informasi</small></article><article class="stat-card"><span>Anggota</span><strong>${b.length}</strong><small>Data pengurus</small></article><article class="stat-card"><span>Dokumentasi</span><strong>${c.length}</strong><small>Jumlah dokumentasi</small></article></div>
    <div class="panel"><p class="eyebrow">PENGELOLAAN WEBSITE</p><h2>Kontrol Konten OSIS</h2><div class="quick-actions"><a class="btn btn-light" href="${paths.informasi}">+ Tambah Informasi</a><a class="btn btn-light" href="${paths.anggotaKelola}">+ Kelola Anggota</a><a class="btn btn-light" href="${paths.dokumentasi}">+ Dokumentasi</a><a class="btn btn-light" href="${paths.akun}">+ Kelola Akun</a></div></div>`;
  } else {
    // Halaman siswa: hanya melihat
    const show = async (selector, col, card) => {
      const box = $(selector);
      if (!box) return;
      try {
        const rows = await getRows(col);
        const rank = r => { const i = ["ketua", "wakil", "sekretaris", "bendahara"].findIndex(k => String(r.position || "").toLowerCase().startsWith(k)); return i < 0 ? 9 : i; };
        if (col === "publicMembers") rows.sort((a, b) => rank(a) - rank(b));
        if (rows.length) box.innerHTML = rows.map(card).join("");
      } catch (e) {
        box.innerHTML = "<p class='muted'>Data belum bisa dimuat.</p>";
      }
    };
    await Promise.all([
      show("#news", "announcements", x => `<article class="news-item"><div class="news-thumb">📋</div><div><span class="news-date">${esc(x.date || "")} · ${esc(x.category || "Info")}</span><h3>${esc(x.title)}</h3><p>${esc(x.body || "")}</p></div></article>`),
      show("#events", "gallery", x => `<figure data-category="${esc(String(x.category || "").trim().toLowerCase())}">${String(x.url).startsWith("https://") ? `<img src="${esc(x.url)}" alt="${esc(x.title)}">` : ""}<figcaption>${esc(x.title)}<small>${esc(x.description || "")}</small></figcaption></figure>`),
      show("#members", "publicMembers", x => `<article class="member-card"><div class="member-avatar">${x.photo ? `<img src="${esc(x.photo)}" alt="${esc(x.name)}">` : esc(String(x.name || "?").split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase())}</div><div class="member-info"><h3>${esc(x.name)}</h3><p>${esc(x.position)}</p><small>${esc(x.className)}</small></div></article>`)
    ]);
  }
}

// ===== LOGIN =====
function renderLogin() {
  const form = $("#login-form");
  if (!form) return;
  form.onsubmit = async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form).entries());
    try {
      await signInWithEmailAndPassword(auth, d.email, d.password);
      toast("Login berhasil.");
    } catch (err) {
      toast("Email atau password tidak sesuai.", true);
    }
  };
}

// ===== MULAI APLIKASI: cek konfigurasi, login, lalu tampilkan halaman =====
window.addEventListener("unhandledrejection", () => toast("Gagal memproses data. Cek koneksi atau hak akses.", true));

if (app.options.apiKey.startsWith("ISI_")) {
  const box = $("#page-content") || $(".login-card");
  if (box) box.innerHTML = "<div class='panel'><h2>Firebase belum disambungkan</h2><p>Isi firebaseConfig di js/firebase.js dengan data dari Firebase Console.</p></div>";
} else onAuthStateChanged(auth, async user => {
  currentUser = user;
  if (user) {
    try {
      currentProfile = await loadProfile(user);
    } catch (e) {
      toast("Gagal membaca profil Firebase.", true);
    }
  } else currentProfile = null;
  renderHeader();
  renderShell();
  if (page === "login") {
    if (user && !currentProfile) {
      await signOut(auth);
      toast("Akun belum punya profil. Hubungi operator.", true);
      return;
    }
    if (user && currentProfile) go(currentProfile.role === "operator" ? "operator" : "anggota"); else renderLogin();
    return;
  }
  if (["anggota", "program", "jadwal", "tugas", "profil"].includes(page) && !requireRole(["anggota", "ketua", "operator"])) return;
  if (page === "points" && !requireRole(["operator", "ketua"])) return;
  if (["operator", "informasi", "anggotaKelola", "dokumentasi", "akun", "pengaturan"].includes(page) && !requireRole(["operator"])) return;
  if (page === "profil") return renderProfile();
  if (page === "akun") return renderAccounts();
  if (page === "anggotaKelola") return renderPeople();
  if (page === "points") return renderPoints();
  if (["program", "jadwal", "tugas", "informasi", "dokumentasi", "pengaturan"].includes(page)) return renderDataPage();
  if (["home", "siswa", "anggota", "operator"].includes(page)) {
    return renderDashboard();
  }
});
