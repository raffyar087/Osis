// Ganti nilai di bawah dengan konfigurasi aplikasi Web dari Firebase Console.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// ===== GANTI DI SINI: konfigurasi dari Firebase Console =====
const firebaseConfig = {
  apiKey: "AIzaSyCPQujvLGwJUqP-NvF1hfa-RjcG0iJV_Vw",
  authDomain: "osis-smk-f0c95.firebaseapp.com",
  projectId: "osis-smk-f0c95",
  storageBucket: "osis-smk-f0c95.firebasestorage.app",
  messagingSenderId: "352603469090",
  appId: "1:352603469090:web:da318e2b53114599fd617b"
};

export const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);

export const db = getFirestore(app);
