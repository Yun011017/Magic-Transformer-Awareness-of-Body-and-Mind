#!/usr/bin/env python3
"""產生 PPG／GSR 測試波形 CSV，可匯入 Scopy Signal Generator 的 Buffer 模式。

用法：
    python signals/generate_signals.py                 # 72 BPM 擬真 PPG
    python signals/generate_signals.py --bpm 120
    python signals/generate_signals.py --gsr-step      # GSR 階梯：0.5 → 1 → 2 → 0.5 V

輸出到 signals/output/，每行一個電壓值（V）。
Scopy 匯入時把 Sample Rate 設成和 --rate 相同（預設 1000 Sa/s）。
PPG 預設中心 1.5 V、峰對峰 100 mV，和 STEP 4 的 ADALM2000 設定一致。
"""
import argparse
import math
from pathlib import Path

OUT = Path(__file__).resolve().parent / "output"


def ppg_shape(p):
    g = lambda x, mu, s: math.exp(-((x - mu) ** 2) / (2 * s * s))
    v = 1.0 * g(p, 0.18, 0.07) + 0.45 * g(p, 0.45, 0.09) - 0.08 * g(p, 0.33, 0.03)
    return v  # 之後會正規化到 0 ~ 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bpm", type=float, default=72)
    ap.add_argument("--rate", type=int, default=1000, help="取樣率 Sa/s")
    ap.add_argument("--beats", type=int, default=10, help="輸出幾個心跳週期")
    ap.add_argument("--offset", type=float, default=1.5)
    ap.add_argument("--vpp", type=float, default=0.1)
    ap.add_argument("--gsr-step", action="store_true")
    a = ap.parse_args()
    OUT.mkdir(exist_ok=True)

    period = 60 / a.bpm
    n = int(round(period * a.beats * a.rate))
    vals = [ppg_shape((i / a.rate / period) % 1) for i in range(n)]
    lo, hi = min(vals), max(vals)
    vals = [a.offset + a.vpp * ((v - lo) / (hi - lo) - 0.5) for v in vals]
    f = OUT / f"ppg_{int(a.bpm)}bpm_{a.rate}sps.csv"
    f.write_text("\n".join(f"{v:.5f}" for v in vals))
    print(f"PPG → {f}（{n} 點，{period * a.beats:.2f} 秒）")

    if a.gsr_step:
        levels = [0.5, 1.0, 2.0, 0.5]
        seg = 10 * a.rate  # 每階 10 秒
        g = [lv for lv in levels for _ in range(seg)]
        f = OUT / f"gsr_step_{a.rate}sps.csv"
        f.write_text("\n".join(f"{v:.4f}" for v in g))
        print(f"GSR → {f}（0.5 → 1 → 2 → 0.5 V，每階 10 秒）")


if __name__ == "__main__":
    main()
