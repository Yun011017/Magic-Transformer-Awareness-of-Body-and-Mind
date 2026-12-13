# 專案協作原則

- **網頁同步原則**：每次修改 `web/pets.html`（或它用到的程式、配件、背景、圖片）並在本機 http://localhost:8000/pets.html 確認後，要直接同步到公開網址 https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/pets.html。
  做法：改動合併到 `main`，GitHub Actions（`.github/workflows/pages.yml`）會自動把 `web/` 發布到 GitHub Pages，約一兩分鐘後更新。不要只停在分支或本機。
- pets.html 上的新內容也要能在魔法變身器主頁（`web/index.html`）使用，不要留 `preview` 標記，除非使用者明確說只在 pets.html 預覽。
