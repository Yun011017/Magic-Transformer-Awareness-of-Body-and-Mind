# 自訂 3D 模型

把你的寵物模型存成 **`pet.glb`** 放在這個資料夾，網頁會自動載入它，取代內建的「貝殼小精靈」。

- 格式：glTF Binary（`.glb`）。Blender：檔案 → 匯出 → glTF 2.0，格式選 **glTF Binary**。
- 大小：建議 **1 MB 以內**（要放進 ESP32 的 LittleFS，總空間約 1.5 MB）。
  Blender 匯出時可勾選「Compression」以外的選項即可；貼圖用 512×512 以下的 JPG/PNG。
  （不要用 Draco 壓縮，網頁沒有附 Draco 解碼器。）
- 動畫：模型裡的動畫會自動播放，播放速度跟著心率（72 BPM = 1 倍速）。
- 模型會自動縮放到約 1.2 單位高、底部對齊貝殼；額頭寶石會放在模型上方。
- 改完後執行 `python tools/build_web_data.py`，再上傳 LittleFS 到 ESP32。
