// Firebase のログイン（Google）。設定が無いとき（手元で .env に書いていないとき）は、何もしない。

import { initializeApp } from 'firebase/app';
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type Auth, type User,
} from 'firebase/auth';
import { initializeFirestore, type Firestore } from 'firebase/firestore';
import { useEffect, useState } from 'react';

const env = import.meta.env;
let auth: Auth | null = null;
let db: Firestore | null = null;
if (env.VITE_FIREBASE_API_KEY) {
  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  });
  auth = getAuth(app);
  // ロボの中の「無い項目」（undefined）があっても、そのまま保存できるようにする
  db = initializeFirestore(app, { ignoreUndefinedProperties: true });
}

export function firestore() {
  return db;
}

export function currentUser() {
  return auth?.currentUser ?? null;
}

/** ログインに失敗したときの文の、はじめの部分（写真から作る画面が、ログインできたあとにこの文を消すのに使う） */
export const LOGIN_FAILED = 'ログインできませんでした';

/** Google のログインの窓を開く。失敗したら、画面に出す文を返す（うまくいったとき・自分で窓を閉じたときは ''） */
export async function login(): Promise<string> {
  if (!auth) return '';
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, provider);
    return '';
  } catch (e) {
    const code = String((e as { code?: string }).code ?? '');
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return '';
    return `${LOGIN_FAILED}（${(e as Error).message}）`;
  }
}

export async function logout() {
  if (auth) await signOut(auth);
}

export async function idToken(): Promise<string | null> {
  return auth?.currentUser ? auth.currentUser.getIdToken() : null;
}

// ログインの状態。undefined＝まだ分からない、null＝ログインしていない
export function useUser() {
  // もうログインが分かっていれば、はじめからその人にする（画面を開いた直後に「まだ分からない」と見えないように）
  const [user, setUser] = useState<User | null | undefined>(auth ? (auth.currentUser ?? undefined) : null);
  useEffect(() => (auth ? onAuthStateChanged(auth, setUser) : undefined), []);
  return user;
}

/** クラウド（Firestore）を使うか。手元（npm run dev）では、いつもこのスマホの中に入れる（/api/robots などが無いため） */
export const CLOUD = !import.meta.env.DEV;

/** クラウドにしまう人（uid）と、そのつなぎ（db）。手元・ログインしていないときは、uid が null */
export function useCloudUser() {
  const user = useUser();
  return { user, db, uid: CLOUD && db && user ? user.uid : null };
}
