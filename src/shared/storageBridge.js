// Jembatan komunikasi data (skor tertinggi & pengaturan) antara Game Meong dan Halaman Profil
window.StorageBridge = {
  KEYS: {
    HIGH_SCORE: "highScoreBintang",
    THEME_MODE: "meongMode",
    EXIT_SKIP: "meongExitBackSkip",
  },
  getHighScore() {
    try {
      return Number(localStorage.getItem(this.KEYS.HIGH_SCORE)) || 0;
    } catch (e) {
      return 0;
    }
  },
  saveHighScore(score) {
    try {
      const current = this.getHighScore();
      if (score > current) {
        localStorage.setItem(this.KEYS.HIGH_SCORE, String(score));
      }
    } catch (e) { /* abaikan */ }
  },
};
