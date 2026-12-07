#!/usr/bin/env python3
"""在電腦上假裝成 ESP32：提供 data/ 網頁，並在 /ws 送出和韌體一樣格式的 JSON。

用途：沒有 ESP32 或還沒燒錄時，測試網頁的「ESP32 Wi-Fi（WebSocket）」模式。
只用 Python 內建模組，不需要安裝任何套件。

用法（在 repo 根目錄）：
    python tools/build_web_data.py          # 先產生 data/
    python tools/mock_esp32.py              # 預設 72 BPM、GSR 0.5 V
    python tools/mock_esp32.py --bpm 120 --gsr 2
然後打開 http://localhost:8080
"""
import argparse
import base64
import hashlib
import json
import math
import mimetypes
import random
import socketserver
import struct
import time
from http.server import SimpleHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "firmware" / "magic_transformer" / "data"
WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
ARGS = None


def ws_frame(text: str) -> bytes:
    payload = text.encode()
    n = len(payload)
    if n < 126:
        header = struct.pack("!BB", 0x81, n)
    else:
        header = struct.pack("!BBH", 0x81, 126, n)
    return header + payload


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(DATA), **kw)

    def log_message(self, fmt, *args):
        pass

    def do_GET(self):
        if self.path == "/ws":
            return self.websocket()
        # 模仿 ESPAsyncWebServer：有 .gz 就送壓縮版
        path = self.path.split("?")[0]
        if path == "/":
            path = "/index.html"
        gz = DATA / (path.lstrip("/") + ".gz")
        if gz.exists():
            body = gz.read_bytes()
            self.send_response(200)
            ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
            if path.endswith(".js"):
                ctype = "application/javascript"
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()

    def websocket(self):
        key = self.headers.get("Sec-WebSocket-Key", "")
        accept = base64.b64encode(hashlib.sha1((key + WS_MAGIC).encode()).digest()).decode()
        self.send_response(101)
        self.send_header("Upgrade", "websocket")
        self.send_header("Connection", "Upgrade")
        self.send_header("Sec-WebSocket-Accept", accept)
        self.end_headers()
        print("網頁已連上 /ws")
        t0 = time.time()
        beats = 0
        last_phase = 0.0
        gsr = ARGS.gsr
        try:
            while True:
                t = time.time() - t0
                freq = ARGS.bpm / 60
                phase = (t * freq) % 1
                if phase < last_phase:
                    beats += 1
                last_phase = phase
                wave = math.sin(2 * math.pi * phase)
                ppg = 430 + 211 * wave + random.uniform(-4, 4)
                # 每 20 秒讓 GSR 上升一段，方便看到寵物變化
                target = ARGS.gsr * (3 if (t % 40) > 20 else 1)
                gsr += (target - gsr) * (1 - math.exp(-0.04))
                frame = {
                    "t": int(t * 1000), "ppg": round(ppg, 1), "gsr": round(gsr, 4),
                    "pulse": 1 if wave > 0.8 else 0, "bpm": ARGS.bpm, "beats": beats, "level": 0,
                }
                self.wfile.write(ws_frame(json.dumps(frame)))
                self.wfile.flush()
                time.sleep(0.04)
        except (BrokenPipeError, ConnectionResetError):
            print("網頁已離線")


class Server(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    global ARGS
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=8080)
    p.add_argument("--bpm", type=float, default=72)
    p.add_argument("--gsr", type=float, default=0.5)
    ARGS = p.parse_args()
    if not DATA.exists():
        raise SystemExit("找不到 data/，請先執行 python tools/build_web_data.py")
    print(f"模擬 ESP32：http://localhost:{ARGS.port}（Ctrl+C 結束）")
    Server(("", ARGS.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
