#!/usr/bin/env python3
"""在電腦上假裝成 ESP32：提供 data/ 網頁，並在 /ws 送出和韌體一樣格式的 JSON。

用途：沒有 ESP32 或還沒燒錄時，測試網頁的「ESP32 Wi-Fi（WebSocket）」模式。
只用 Python 內建模組，不需要安裝任何套件。

用法（在 repo 根目錄）：
    python tools/build_web_data.py          # 先產生 data/
    python tools/mock_esp32.py              # 預設 72 BPM、GSR 0.5 V
    python tools/mock_esp32.py --bpm 120 --gsr 2
    python tools/mock_esp32.py --settle 60             # 模擬剛開機，指套還在暖機
    python tools/mock_esp32.py --fake-screen           # 再假裝有一塊圓形螢幕連著（測「套用設定」和「同步到變身器螢幕」）
    python tools/mock_esp32.py --tense 20 --fake-screen  # 第 30～75 秒心率多 20 下、膚電差 0.15 V（測「情境探索」的建議和一起帶練習）
    python tools/mock_esp32.py --fake-screen-after 20  # 螢幕 20 秒後才上線（測離線 → 自動補同步）
然後打開 http://localhost:8080

設定和穿搭中繼的協定和 firmware/magic_transformer/magic_transformer.ino 相同：
    網頁 → {"cmd":"settings","rev":N,...}   板子回 {"evt":"settingsSaved","rev":N,"screenOnline":bool}
    螢幕套用後回 {"cmd":"settingsAck","rev":N}  板子廣播 {"evt":"screen","online":true,"settingsRev":N,...}
    網頁 → {"cmd":"look","id":N,"offset":K,"data":hex}   螢幕回 {"evt":"lookAck","id":N,"next":K'}（−1 = 不接受）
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
import threading
import time
from http.server import SimpleHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "firmware" / "magic_transformer" / "data"
WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
ARGS = None
STARTED = time.time()

# 設定中繼的狀態（和韌體的 settingsJson / settingsRev / screenRev 對應）
LOCK = threading.Lock()
CLIENTS = []          # 已連上 /ws 的網頁
BOARD = {"settings": None, "rev": 0}
SCREEN = {"online": False, "rev": 0}


def ws_frame(text: str) -> bytes:
    payload = text.encode()
    n = len(payload)
    if n < 126:
        header = struct.pack("!BB", 0x81, n)
    else:
        header = struct.pack("!BBH", 0x81, 126, n)
    return header + payload


def read_frame(rfile):
    """讀一個網頁送來的 WebSocket 文字訊框（瀏覽器送的訊框一定有遮罩）。"""
    head = rfile.read(2)
    if len(head) < 2:
        return None
    op, n = head[0] & 0x0F, head[1] & 0x7F
    if n == 126:
        n = struct.unpack("!H", rfile.read(2))[0]
    elif n == 127:
        n = struct.unpack("!Q", rfile.read(8))[0]
    mask = rfile.read(4) if head[1] & 0x80 else b"\0\0\0\0"
    data = bytes(b ^ mask[i % 4] for i, b in enumerate(rfile.read(n)))
    if op == 8:
        return None
    return data.decode("utf-8", "replace") if op == 1 else ""


def screen_status():
    return json.dumps({"evt": "screen", "online": SCREEN["online"],
                       "settingsRev": SCREEN["rev"], "boardRev": BOARD["rev"]})


def broadcast(text):
    for c in list(CLIENTS):
        c.send_text(text)


def fake_screen_receive(rev):
    """假螢幕：收到設定 0.3 秒後回 settingsAck。"""
    def ack():
        time.sleep(0.3)
        with LOCK:
            SCREEN["rev"] = rev
        print(f"假螢幕：套用設定 rev {rev}")
        broadcast(screen_status())
    threading.Thread(target=ack, daemon=True).start()


CARE = {"what": ""}
CARE_SEC = {"breath": 36, "shoulder": 45, "feet": 28, "hug": 12, "joy": 7, "rest": 180}


def fake_care(o):
    """假螢幕 2.4：網頁帶的練習，回報 run／pause／done／off。"""
    if not SCREEN["online"] or ARGS.old_screen:
        return
    def tell(stage):
        print(f"假螢幕：練習 {CARE['what']} {stage}")
        broadcast(json.dumps({"evt": "health", "care": stage, "what": CARE["what"]}))
    c = o["care"]
    CARE["id"] = CARE.get("id", 0) + 1       # 之前排的 done 作廢
    if c in ("pause", "resume", "stop"):
        tell({"pause": "pause", "resume": "run", "stop": "off"}[c])
        return
    CARE["what"] = c
    tell("run")
    if c in CARE_SEC:
        me = CARE["id"]
        threading.Timer(CARE_SEC[c], lambda: CARE["id"] == me and tell("done")).start()


def fake_screen_come_online(delay):
    def run():
        time.sleep(delay)
        with LOCK:
            SCREEN["online"] = True
            need = BOARD["settings"] is not None and BOARD["rev"] != SCREEN["rev"]
        print("假螢幕：上線（hello）")
        broadcast(screen_status())
        if need:
            print(f"假螢幕：板子補送設定 rev {BOARD['rev']}")
            fake_screen_receive(BOARD["rev"])
    threading.Thread(target=run, daemon=True).start()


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
        self.wlock = threading.Lock()
        CLIENTS.append(self)
        threading.Thread(target=self.reader, daemon=True).start()
        t0 = time.time()
        beats = 0
        last_phase = 0.0
        gsr = ARGS.gsr
        ready = None      # 戴好的時間（暖機完才開始算），之後照韌體：等穩定 10 秒 → 記錄 10 秒 → 完成
        base_v, total = 0.0, []
        try:
            while True:
                t = time.time() - t0
                phase = (t * ARGS.bpm / 60) % 1
                if phase < last_phase:
                    beats += 1
                last_phase = phase
                wave = math.sin(2 * math.pi * phase)
                ppg = 430 + 211 * wave + random.uniform(-4, 4)
                # 每 20 秒讓 GSR 上升一段，方便看到寵物變化
                target = ARGS.gsr * (3 if (t % 40) > 20 else 1)
                bpm = ARGS.bpm
                if ARGS.tense:
                    high = 30 < t < 75
                    target = ARGS.gsr - (0.15 if high else 0)
                    bpm += ARGS.tense if high else 0
                gsr += (target - gsr) * (1 - math.exp(-0.04))
                settle = max(0, math.ceil(ARGS.settle - (time.time() - STARTED)))
                worn = t > 3
                if BOARD.get("again") and not settle:
                    BOARD["again"], ready, total = False, t - 10, []
                if ready is None and worn and not settle:
                    ready, total = t, []
                since = t - ready if ready is not None else 0
                base = 0 if not worn else 1 if ready is None or since < 10 else 2 if since < 20 else 3
                if base == 2:
                    total.append(gsr)
                    base_v = sum(total) / len(total)
                diff = abs(gsr - base_v) if base == 3 else 0
                frame = {
                    "worn": int(worn), "base": base, "bv": round(base_v, 3) if base == 3 else 0,
                    "bp": min(100, int((since - 10) * 10)) if base >= 2 else 0, "hb": beats,
                    "t": int(t * 1000), "ppg": round(ppg, 1), "gsr": round(gsr, 4),
                    "pulse": 1 if wave > 0.8 else 0, "bpm": bpm, "beats": beats, "level": 2 if diff >= 0.10 else 1 if diff >= 0.04 else 0, "settle": settle,
                }
                if not self.send_text(json.dumps(frame)):
                    break
                time.sleep(0.04)
        finally:
            if self in CLIENTS:
                CLIENTS.remove(self)
            print("網頁已離線")

    def send_text(self, text):
        try:
            with self.wlock:
                self.wfile.write(ws_frame(text))
                self.wfile.flush()
            return True
        except (BrokenPipeError, ConnectionResetError, OSError, ValueError):
            return False

    def reader(self):
        try:
            while True:
                msg = read_frame(self.rfile)
                if msg is None:
                    break
                self.on_message(msg)
        except (OSError, ValueError, struct.error):
            pass

    def on_message(self, msg):
        try:
            o = json.loads(msg)
        except ValueError:
            return
        cmd = o.get("cmd")
        if cmd == "settings":
            with LOCK:
                BOARD["settings"], BOARD["rev"] = msg, int(o.get("rev", 0))
                online = SCREEN["online"]
            print(f"收到螢幕設定 rev {BOARD['rev']}（螢幕{'在線，轉發' if online else '未連線，先存起來'}）")
            self.send_text(json.dumps({"evt": "settingsSaved", "rev": BOARD["rev"], "screenOnline": online}))
            if online:
                fake_screen_receive(BOARD["rev"])
        elif cmd == "look":
            if not SCREEN["online"]:
                self.send_text(screen_status())
                return
            # 和 1.2 版螢幕程式一樣：沒有像素資料（例如恢復預設貝貝）就回 -1
            n = len(o.get("data", "")) // 4
            nxt = int(o.get("offset", 0)) + n if n else -1
            if nxt == 3 * 160 * 160:
                print("假螢幕：收到整套穿搭")
            broadcast(json.dumps({"evt": "lookAck", "id": o.get("id"), "next": nxt}))
        elif cmd == "health" and "care" in o:
            fake_care(o)
        elif cmd == "getScreen":
            self.send_text(screen_status())
        elif cmd == "baseline":
            BOARD["again"] = True
            print("網頁要求重新建立基準")


class Server(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    global ARGS
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=8080)
    p.add_argument("--settle", type=float, default=0, help="剛開機時指套還要幾秒才穩定（測倒數）")
    p.add_argument("--bpm", type=float, default=72)
    p.add_argument("--gsr", type=float, default=0.5)
    p.add_argument("--tense", type=float, default=0, metavar="BPM", help="第 30～75 秒模擬心率加快這麼多下、膚電也變化")
    p.add_argument("--old-screen", action="store_true", help="假螢幕是 2.3 以下的程式，不會帶練習")
    p.add_argument("--fake-screen", action="store_true", help="假裝有一塊圓形螢幕連著，收到設定就回 ack")
    p.add_argument("--fake-screen-after", type=float, metavar="秒", help="假螢幕過幾秒才上線")
    ARGS = p.parse_args()
    if ARGS.fake_screen or ARGS.fake_screen_after is not None:
        fake_screen_come_online(ARGS.fake_screen_after or 0)
    if not DATA.exists():
        raise SystemExit("找不到 data/，請先執行 python tools/build_web_data.py")
    print(f"模擬 ESP32：http://localhost:{ARGS.port}（Ctrl+C 結束）")
    Server(("", ARGS.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
