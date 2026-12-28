/** The random key that links this phone to its progress. The server only stores its hash. */
const profileKey = {
  get() { try { return localStorage.getItem('quizeo:profile'); } catch { return null; } },
  set(key) {
    try {
      if (key) localStorage.setItem('quizeo:profile', key);
      else localStorage.removeItem('quizeo:profile');
    } catch { /* private browsing */ }
  },
  create() {
    const key = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    this.set(key);
    return key;
  },
};
