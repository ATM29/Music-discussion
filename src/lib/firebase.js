import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';

/**
 * Firebase config comes from environment variables so the same codebase can
 * run in demo mode (no config) or against your real project.
 * All values are public by design (they ship in the client bundle); security
 * is enforced by Firestore / Storage rules, not by hiding these.
 */
export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FB_API_KEY || '',
  authDomain: process.env.NEXT_PUBLIC_FB_AUTH_DOMAIN || '',
  projectId: process.env.NEXT_PUBLIC_FB_PROJECT_ID || '',
  storageBucket: process.env.NEXT_PUBLIC_FB_STORAGE_BUCKET || '',
  messagingSenderId: process.env.NEXT_PUBLIC_FB_MESSAGING_SENDER_ID || '',
  appId: process.env.NEXT_PUBLIC_FB_APP_ID || '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

let _db = null;
let _storage = null;
let _auth = null;

export function fb() {
  if (!isFirebaseConfigured) throw new Error('Firebase is not configured');
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  if (!_db) _db = getFirestore(app);
  if (!_storage) _storage = getStorage(app);
  if (!_auth) _auth = getAuth(app);
  return { app, db: _db, storage: _storage, auth: _auth };
}

/** Anonymous sign-in: gives every guest a stable uid for host checks + presence. */
export function ensureSignedIn() {
  const { auth } = fb();
  return new Promise((resolve, reject) => {
    const unsub = onAuthStateChanged(
      auth,
      (user) => {
        unsub();
        if (user) resolve(user);
        else signInAnonymously(auth).then((c) => resolve(c.user)).catch(reject);
      },
      reject
    );
  });
}
