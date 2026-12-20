# 歌詞對照

把日文歌詞排成「左邊日文加注音、右邊繁體中文」的 A4 頁面，並輸出 PDF。個人使用。

- 網址：https://japanenga-amore.github.io/lyrics/
- 注音與翻譯使用 Google Gemini。金鑰由使用者在網頁的「設定」貼上，只存在該裝置的瀏覽器，不在這個專案裡。
- 歌曲也只存在使用者的裝置。範例歌詞為自行創作。

| 檔案 | 用途 |
| --- | --- |
| `index.html`、`style.css` | 畫面 |
| `app.js` | 操作、保存、備份、輸出 |
| `layout.js` | A4 版面計算與 PDF（預覽和 PDF 共用） |
| `gemini.js` | 連接 Gemini |
| `samples.js` | 範例歌曲 |
| `fonts/` | Noto Serif JP／TC（SIL Open Font License，見 `fonts/OFL.txt`） |
| `lib/` | pdf-lib、fontkit（MIT License） |
