// Modul poin: operator dan ketua OSIS dapat memberi/mengurangi poin.

import { auth, db } from "./firebase.js";

import { doc, updateDoc, collection, addDoc, serverTimestamp, increment } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export async function changePoints(memberUid, amount, reason, actorRole) {
  if (!["operator", "ketua"].includes(actorRole)) throw new Error("Akses pemberian poin ditolak.");
  if (!Number.isInteger(Number(amount)) || Number(amount) === 0) throw new Error("Jumlah poin harus bilangan bulat dan tidak nol.");
  if (!reason?.trim()) throw new Error("Alasan pemberian poin wajib diisi.");
  await updateDoc(doc(db, "users", memberUid), { points: increment(Number(amount)) });
  await addDoc(collection(db, "pointHistory"), {
    memberUid, amount: Number(amount), reason: reason.trim(),
    actorUid: auth.currentUser.uid, createdAt: serverTimestamp()
  });
}
