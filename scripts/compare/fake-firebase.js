// Firebase のほかの部品の模型（ログイン・窓口の入れ物・鍵）。本物の鍵は使わない
export const initializeApp = () => {};
export const onRequest = (opts, f) => Object.assign(f, { opts });
const SECRETS = { OPENAI_API_KEY: 'k', ALLOWED_EMAILS: 'fam@x.jp, Two@x.jp', HIDDEN_RULE: 'RULE' };
export const defineSecret = (name) => ({ value: () => SECRETS[name] });
// ログインの印は「uid|メール|no」の形（no が付くと、メールの確認が済んでいない人）
export const getAuth = () => ({
  verifyIdToken: async (t) => {
    const [uid, email, v] = t.split('|');
    if (!email) throw new Error('bad token');
    return { uid, email, email_verified: v !== 'no' };
  },
});
