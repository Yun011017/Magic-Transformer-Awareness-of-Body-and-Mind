# 3D 列印輸出平台（`web/print.html`）

[線上打開](https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/print.html)・[使用教學](https://yun011017.github.io/Magic-Transformer-Awareness-of-Body-and-Mind/print-guide.html)・[回主 README](../README.md)

專門支援 3D 列印模型檔案的平台，和角色展示頁分開。選好角色、配件和表情（平靜、開心、安撫）後，自動整理成可以列印的實心模型：以一體成型為主，大件又突出的配件分開印並加上接榫；單位是 mm，可調整成品高度與底座，匯出 3MF（含顏色）、STL，或給 CAD 軟體編輯的 STEP（.stp）。所有計算都在瀏覽器裡完成，不會上傳任何資料。

| 檔案 | 內容 |
| --- | --- |
| `web/js/print/app.js`、`viewer.js`、`labels.js`、`web/print.css` | 介面、3D 預覽與零件名稱 |
| `web/print-guide.html`、`web/guide.css`、`web/guide/`、`web/js/print/guide.js` | 使用教學的內容、樣式、圖示，以及平台上的「使用教學」視窗（內容讀 `print-guide.html`，只要改那一份） |
| `web/js/print/source.js` | 從 `PetStage` 取出角色與配件的網格 |
| `web/js/print/shape.js` | 列印前的造型調整：貝貝收進殼內、浮光魟的實心身體 |
| `web/js/print/engine.js`、`geom.js`、`worker.js` | 加厚、修鈍尖端、補連接、合併與分件（在 Web Worker 執行，布林運算用 `web/vendor/manifold/`） |
| `web/js/print/export.js` | 輸出 3MF、STL |
| `web/js/print/step.js` | 輸出 STEP（.stp）：化簡、合併同平面的三角形、寫成有名字和顏色的封閉實體 |
