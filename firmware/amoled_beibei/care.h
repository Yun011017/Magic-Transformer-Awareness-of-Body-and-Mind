// 情緒陪伴流程：關心 → 選感受 → 角色回應 → 帶著做 → 問感覺 → 要不要再量一次
//
// - 角色只在訊號變化持續一段時間後，才主動靠過來問一次（care_rules.h）；沒有變化也可以點最下面有小愛心的狀態，自己打開
// - 感受由主人自己選，螢幕不猜是哪一種情緒；選了什麼只在這次使用，不儲存、不傳出去
// - 每一步都能離開；沒連網頁、沒接感測器也能走完
// 改了這裡的文字要重新產生字型（tools/make_amoled_font.py）
#pragma once

enum CareStage : uint8_t {
  CF_OFF,
  CF_ASK,       // 主動詢問：聊聊／略過
  CF_FEEL,      // 選感受，一頁三個
  CF_REPLY,     // 角色回應，提一個練習
  CF_RUN,       // 練習中
  CF_PAUSE,
  CF_AFTER,     // 現在跟剛才比呢？
  CF_WORSE,     // 更不舒服：停下所有節奏
  CF_AGAIN,     // 要再量一次嗎？
  CF_MEASURE,   // 重新量 10 秒
  CF_END,       // 一句話收尾
};

// ---------- 練習 ----------
// 秒數 0：等主人點「下一步」（或「完成」）
struct CareStep { const char *text; uint8_t sec; };
enum CarePractice : uint8_t { CP_BREATH, CP_SENSES, CP_SHOULDER, CP_HANDS, CP_FEET, CP_STRETCH, CP_WALK, CP_WATER, CP_TALK, CP_QUIET, CP_HUG, CP_JOY, CP_REST, CP_NONE };
enum : uint8_t { CPF_SILENT = 1, CPF_NO_AFTER = 2, CPF_OPEN = 4 };   // 調暗不出聲、結束後不問感覺、沒有時間限制
struct CarePlan { const char *name; const CareStep *steps; uint8_t n, loopFrom, rounds, flags; const char *next; };   // 從第 loopFrom 步開始重複 rounds 輪

const CareStep ST_SENSES[] = {{"找找看，看得到哪 5 樣東西？", 0}, {"摸摸看，4 樣東西是什麼感覺？", 0}, {"聽聽看，有哪 3 種聲音？", 0}, {"聞聞看，有哪 2 種味道？", 0}, {"嘴巴裡，現在是什麼味道？", 0}};
const CareStep ST_SHOULDER[] = {{"肩膀輕輕往上抬", 5}, {"慢慢放下來，鬆開", 10}};
const CareStep ST_HANDS[] = {{"可以先放下我，準備好再開始", 0}, {"雙手輕輕握拳", 5}, {"慢慢鬆開，讓手休息", 10}};
const CareStep ST_FEET[] = {{"兩隻腳踩在地面上", 8}, {"感覺腳底的重量", 8}, {"找找周圍的三種顏色", 12}};
const CareStep ST_STRETCH[] = {{"可以先放下我，坐著就好", 0}, {"雙手往上伸，慢慢拉長", 8}, {"往左邊彎一點點", 8}, {"往右邊彎一點點", 8}, {"放下來，動動肩膀", 6}};
const CareStep ST_WALK[] = {{"可以先放下我，慢慢走一小圈。回來再點完成", 0}};
const CareStep ST_WATER[] = {{"慢慢喝幾口水，喝好了再點完成", 0}};
const CareStep ST_TALK[] = {{"想一個信任的人，傳一句話給對方也可以", 0}};
const CareStep ST_QUIET[] = {{"我在這裡，安靜陪你", 0}};
const CareStep ST_HUG[] = {{"抱抱你，慢慢靠著我", 12}};
const CareStep ST_JOY[] = {{"太好了！我也好開心", 7}};
const CareStep ST_REST[] = {{"先坐著休息一下，等一下再量", 180}};
#define STEPS(a) a, sizeof(a) / sizeof(a[0])
const CarePlan CARE_PLANS[CP_NONE] = {
  {"一起呼吸", nullptr, 0, 0, 0, 0, nullptr},          // 節奏和輪數照「螢幕設定」
  {"五感練習", STEPS(ST_SENSES), 0, 1, 0, "下一步"},
  {"放鬆肩膀", STEPS(ST_SHOULDER), 0, 3, 0, nullptr},
  {"放鬆雙手", STEPS(ST_HANDS), 1, 3, 0, "開始"},
  {"感受腳底", STEPS(ST_FEET), 0, 1, 0, nullptr},
  {"坐著伸展", STEPS(ST_STRETCH), 0, 1, 0, "開始"},
  {"走一小圈", STEPS(ST_WALK), 0, 1, CPF_OPEN, "完成"},
  {"喝口水", STEPS(ST_WATER), 0, 1, CPF_OPEN, "完成"},
  {"找人聊聊", STEPS(ST_TALK), 0, 1, CPF_OPEN, "完成"},
  {"安靜陪伴", STEPS(ST_QUIET), 0, 1, CPF_SILENT | CPF_OPEN, nullptr},
  {"抱一下", STEPS(ST_HUG), 0, 1, 0, nullptr},
  {"一起慶祝", STEPS(ST_JOY), 0, 1, CPF_NO_AFTER, nullptr},
  {"先休息", STEPS(ST_REST), 0, 1, CPF_SILENT | CPF_NO_AFTER, nullptr},
};
#undef STEPS

// ---------- 感受（和計劃書第四節的表相同） ----------
enum CareMood : uint8_t { CM_LISTEN, CM_JOY, CM_NEAR };          // 歪頭聽、開心跳、靠近撒嬌
struct CareFeel { const char *name, *reply; CareMood mood; CarePractice pick[3]; };
const CareFeel CARE_FEELS[] = {
  {"興奮",       "想享受這一刻，還是慢下來？", CM_JOY, {CP_JOY, CP_BREATH, CP_QUIET}},
  {"緊張",       "一起鬆鬆肩膀，好嗎？", CM_LISTEN, {CP_SHOULDER, CP_BREATH, CP_HANDS}},
  {"擔心",       "一起找找周圍的東西，好嗎？", CM_LISTEN, {CP_SENSES, CP_BREATH, CP_FEET}},
  {"生氣",       "先停一下，晚點再回應", CM_LISTEN, {CP_QUIET, CP_HANDS, CP_WALK}},
  {"難過",       "想抱一下，還是我陪你坐著？", CM_NEAR, {CP_HUG, CP_QUIET, CP_TALK}},
  {"沒力氣",     "選一件小事就好", CM_NEAR, {CP_STRETCH, CP_WATER, CP_QUIET}},
  {"害怕",       "感覺腳踩著地面，我在這裡", CM_LISTEN, {CP_FEET, CP_SENSES, CP_TALK}},
  {"好累",       "先休息一下吧", CM_NEAR, {CP_REST, CP_WATER, CP_QUIET}},
  {"剛活動過",   "先休息，等一下再量", CM_LISTEN, {CP_REST, CP_WATER, CP_QUIET}},
  {"想慢下來",   "好，我們慢慢來", CM_LISTEN, {CP_BREATH, CP_SHOULDER, CP_SENSES}},
  {"想動一動",   "好啊，一起動一動", CM_JOY, {CP_STRETCH, CP_WALK, CP_HANDS}},
  {"想有人陪",   "我在這裡", CM_NEAR, {CP_QUIET, CP_HUG, CP_TALK}},
  {"都還好",     "那就好，想做點什麼嗎？", CM_JOY, {CP_JOY, CP_BREATH, CP_STRETCH}},
  {"說不上來",   "沒關係，不用說清楚", CM_LISTEN, {CP_QUIET, CP_BREATH, CP_SENSES}},
};
const int CARE_FEEL_N = sizeof(CARE_FEELS) / sizeof(CARE_FEELS[0]), CARE_PAGES = (CARE_FEEL_N + 2) / 3;

// ---------- 狀態 ----------
struct CareFlow {
  CareStage stage = CF_OFF;
  uint32_t at = 0;              // 進到這個畫面、或上次點按鈕的時間
  uint8_t page = 0, feel = 0, pick = 0;
  CarePractice what = CP_NONE;
  uint8_t step = 0, round = 0;
  uint8_t rounds = 0;           // 呼吸做幾輪；0 = 照「螢幕設定」（網頁帶的時候可以指定）
  bool web = false;             // 這次是網頁帶的：步驟變了要告訴網頁
  uint32_t stepAt = 0, held = 0;   // 這一步的開始時間；暫停時已經過了多久
  bool lost = false;            // 因為斷線才暫停
  uint32_t restUntil = 0;       // 剛活動過：先不判讀
  float before = 0, beforeBase = 0;   // 開始時的心率和當時的基準
  float got[10];
  uint8_t gotN = 0;
  uint32_t gotAt = 0;
  uint16_t endMs = 4500;
  char note[80] = "";
};
CareFlow care;
CareJudge judge;

bool careActive() { return care.stage != CF_OFF; }
bool careRunning() { return care.stage == CF_RUN || care.stage == CF_MEASURE; }
bool careQuiet() { return care.stage == CF_WORSE || ((care.stage == CF_RUN || care.stage == CF_PAUSE) && care.what < CP_NONE && (CARE_PLANS[care.what].flags & CPF_SILENT)); }

int breathRounds() { return care.rounds ? care.rounds : S.rounds; }

// 網頁用的練習名稱，順序和 CarePractice 相同
const char *CARE_KEYS[CP_NONE] = {"breath", "senses", "shoulder", "hands", "feet", "stretch", "walk", "water", "talk", "quiet", "hug", "joy", "rest"};
// 告訴網頁做到哪了。借用健康紀錄的訊息名稱，感測器板才會轉送（不必更新感測器板）
void careTell(const char *stage) {
  char out[96];
  snprintf(out, sizeof(out), "{\"evt\":\"health\",\"care\":\"%s\",\"what\":\"%s\"}", stage, care.what < CP_NONE ? CARE_KEYS[care.what] : "");
  ws.sendTXT(out);
  Serial.println(out);
}

void careGo(CareStage s, uint32_t now) {
  care.stage = s;
  care.at = now;
  static const char *NAMES[] = {"off", "ask", "feel", "reply", "run", "pause", "after", "worse", "again", "measure", "end"};
  Serial.printf("# care %s\n", NAMES[s]);   // 只記步驟，不記選了什麼感受
  // 只有網頁帶的那個練習才回報，做完就不再回報：之後選的感覺、自己點的練習都不傳出去
  if (care.web && s != CF_RUN && s != CF_PAUSE) { care.web = false; careTell(s == CF_AFTER || s == CF_END ? "done" : "off"); }
  else if (care.web) careTell(NAMES[s]);
}

void careMove(uint8_t clip, uint32_t now) { if (look.active) playMove(clip, now); }

// 打開流程時記下這時候的心率，最後才能前後比較
void careOpen(CareStage s, uint32_t now) {
  if (!judge.ready) care.before = 0;
  else { care.before = judge.nowBpm; care.beforeBase = judge.baseBpm; }
  care.page = care.rounds = 0;
  tapMsg = nullptr;
  gestureUp(now);
  careMove(CLIP_LISTEN_R, now);
  careGo(s, now);
}

void careClose(uint32_t now) {
  breathing = false;
  careGo(CF_OFF, now);
}

void careEnd(const char *text, bool happy, uint32_t now) {
  breathing = false;
  snprintf(care.note, sizeof(care.note), "%s", text);
  if (happy) { cheer(now, false); careMove(CLIP_ACT, now); }
  care.endMs = 4500;
  careGo(CF_END, now);
}

void careStart(CarePractice p, uint32_t now) {
  care.what = p;
  care.step = care.round = 0;
  care.stepAt = now;
  care.lost = false;
  breathing = p == CP_BREATH;
  breathStart = now;
  if (p == CP_HUG) careMove(CLIP_COY, now);
  else if (p == CP_JOY) cheer(now, false);
  else if (look.active) stopMove();
  if (p == CP_REST) care.restUntil = now + 180000;
  careGo(CF_RUN, now);
}

// 練習做完（或主人按結束）
void careFinish(bool done, uint32_t now) {
  bool noAfter = CARE_PLANS[care.what].flags & CPF_NO_AFTER;
  if (care.web && !done) { care.web = false; careTell("off"); }   // 在螢幕上按了結束
  breathing = false;
  if (done && care.what == CP_BREATH) breathDoneUntil = now + 5000;   // 健康紀錄用這個數完成的呼吸練習
  if (noAfter) { careEnd(care.what == CP_REST ? "休息好了，想量的時候再放上手指" : "記得這個好心情喔", care.what == CP_JOY, now); return; }
  careGo(CF_AFTER, now);
}

void carePause(uint32_t now) {
  care.held = now - (breathing ? breathStart : care.stepAt);
  breathing = false;
  careGo(CF_PAUSE, now);
}
void careResume(uint32_t now) {
  care.lost = false;
  care.stepAt = breathStart = now - care.held;
  breathing = care.what == CP_BREATH;
  careGo(CF_RUN, now);
}

void careNext(uint32_t now) {
  const CarePlan &p = CARE_PLANS[care.what];
  if (++care.step >= p.n) {
    if (++care.round >= p.rounds) { careFinish(true, now); return; }
    care.step = p.loopFrom;
  }
  care.stepAt = now;
}

// 感測器斷線：要計時的練習先暫停，讓主人決定要不要繼續
void careLost(uint32_t now) {
  if (care.stage == CF_ASK) careClose(now);
  else if (care.stage == CF_MEASURE) careEnd("感測器斷線了，這次先不比較", false, now);
  else if (care.stage == CF_RUN && (care.what == CP_BREATH || CARE_PLANS[care.what].steps[care.step].sec) && !(CARE_PLANS[care.what].flags & CPF_NO_AFTER)) { carePause(now); care.lost = true; }
}

// ---------- 按鈕 ----------
enum CareBtnId : uint8_t { CB_TALK, CB_SKIP, CB_F0, CB_F1, CB_F2, CB_PREV, CB_NEXT, CB_BACK, CB_GO, CB_OTHER, CB_NO, CB_STEP, CB_PAUSE, CB_RESUME, CB_STOP,
                           CB_BETTER, CB_SAME, CB_WORSE, CB_PASS, CB_QUIET, CB_LEAVE, CB_AGAIN, CB_DONE };
struct CareBtn { int16_t x, y, w, h; const char *label; CareBtnId id; bool main; };
#define CARE_NOT_NOW_MS 600000  // 說了「現在不用」：至少 10 分鐘不再主動問

int careButtons(CareBtn *b) {
  int n = 0;
  auto add = [&](int x, int y, int w, int h, const char *s, CareBtnId id, bool main = false) { b[n++] = {(int16_t)x, (int16_t)y, (int16_t)w, (int16_t)h, s, id, main}; };
  auto pair = [&](const char *s1, CareBtnId i1, const char *s2, CareBtnId i2, int y = 356) { add(CX - 136, y, 130, 52, s1, i1, true); add(CX + 6, y, 130, 52, s2, i2); };
  const CareFeel &f = CARE_FEELS[care.feel];
  switch (care.stage) {
    case CF_ASK: add(CX - 118, 324, 236, 64, "好，陪我", CB_TALK, true); add(CX - 65, 400, 130, 42, "現在不用", CB_SKIP); break;
    case CF_FEEL:
      for (int i = 0; i < 3 && care.page * 3 + i < CARE_FEEL_N; i++) add(CX - 130, 114 + i * 71, 260, 60, CARE_FEELS[care.page * 3 + i].name, (CareBtnId)(CB_F0 + i));
      add(CX - 130, 334, 84, 54, "<", CB_PREV); add(CX + 46, 334, 84, 54, ">", CB_NEXT);
      add(CX - 52, 400, 104, 42, "返回", CB_BACK);
      break;
    case CF_REPLY: pair(CARE_PLANS[f.pick[care.pick]].name, CB_GO, "換一個", CB_OTHER, 342); add(CX - 60, 402, 120, 42, "先不用", CB_NO); break;
    case CF_RUN: {
      const CarePlan &p = CARE_PLANS[care.what];
      if (p.steps && !p.steps[care.step].sec) { if (p.next) pair(p.next, CB_STEP, "結束", CB_STOP); else add(CX - 65, 356, 130, 52, "結束", CB_STOP); }
      else if (p.flags & CPF_NO_AFTER) add(CX - 65, 356, 130, 52, "結束", CB_STOP);
      else { add(CX - 136, 356, 130, 52, "暫停", CB_PAUSE); add(CX + 6, 356, 130, 52, "結束", CB_STOP); }
      break;
    }
    case CF_PAUSE: pair("繼續", CB_RESUME, "結束", CB_STOP, 342); if (!care.lost) add(CX - 60, 402, 120, 42, "換一個", CB_OTHER); break;
    case CF_AFTER:
      add(CX - 142, 326, 138, 50, "舒服一些", CB_BETTER); add(CX + 4, 326, 138, 50, "差不多", CB_SAME);
      add(CX - 122, 384, 138, 50, "更不舒服", CB_WORSE); add(CX + 24, 384, 98, 50, "跳過", CB_PASS);
      break;
    case CF_WORSE: pair("安靜陪伴", CB_QUIET, "離開", CB_LEAVE); break;
    case CF_AGAIN: pair("再量一次", CB_AGAIN, "不用了", CB_DONE); break;
    case CF_MEASURE: add(CX - 65, 356, 130, 52, "結束", CB_DONE); break;
    default: break;
  }
  return n;
}

void careAskAgain(uint32_t now) {
  // 有開始時的數字、手指還放著，才問要不要再量
  if (care.before > 0 && mode != CONNECTING && fingerOn(now)) careGo(CF_AGAIN, now);
  else careEnd("謝謝你陪自己一下", true, now);
}

void carePress(CareBtnId id, uint32_t now) {
  const CareFeel &f = CARE_FEELS[care.feel];
  care.at = now;
  switch (id) {
    case CB_TALK: careGo(CF_FEEL, now); break;
    case CB_F0: case CB_F1: case CB_F2:
      care.feel = care.page * 3 + (id - CB_F0);
      care.pick = 0;
      if (CARE_FEELS[care.feel].pick[0] == CP_REST) care.restUntil = now + 180000;   // 剛活動過、好累：先不判讀
      careGo(CF_REPLY, now);
      if (CARE_FEELS[care.feel].mood == CM_JOY) cheer(now, false);
      else careMove(CARE_FEELS[care.feel].mood == CM_NEAR ? CLIP_COY : CLIP_LISTEN_L, now);
      break;
    case CB_PREV: care.page = (care.page + CARE_PAGES - 1) % CARE_PAGES; break;
    case CB_NEXT: care.page = (care.page + 1) % CARE_PAGES; break;
    case CB_GO: careStart(f.pick[care.pick], now); break;
    case CB_OTHER:
      if (care.stage == CF_PAUSE) { care.pick = (care.pick + 1) % 3; careGo(CF_REPLY, now); }
      else care.pick = (care.pick + 1) % 3;
      break;
    case CB_STEP: careNext(now); break;
    case CB_PAUSE: carePause(now); break;
    case CB_RESUME: careResume(now); break;
    case CB_STOP: careFinish(false, now); break;
    case CB_BETTER: cheer(now, false); careAskAgain(now); humSing(now, false); break;   // 替你開心，哼一句
    case CB_SAME: careAskAgain(now); break;
    case CB_SKIP: care.restUntil = max(care.restUntil, now + CARE_NOT_NOW_MS); careClose(now); break;
    case CB_WORSE: if (look.active) stopMove(); careGo(CF_WORSE, now); break;
    case CB_QUIET: careStart(CP_QUIET, now); break;
    case CB_AGAIN: care.gotN = 0; care.gotAt = now; judge.clear(); careGo(CF_MEASURE, now); break;
    case CB_DONE: careEnd("謝謝你陪自己一下", true, now); break;
    default: careClose(now); break;   // 返回、先不用、跳過、離開
  }
}

bool careEntryHit(int16_t x, int16_t y) {
  return y >= 404 && abs(x - CX) <= 100;      // 最下面那一格狀態
}

// 點一下；回傳 true 表示這一下由流程處理
bool careTap(int16_t x, int16_t y, uint32_t now) {
  if (!careActive()) {
    if (!careEntryHit(x, y)) return false;
    careOpen(CF_FEEL, now);
    return true;
  }
  if (care.stage == CF_END) { careClose(now); return true; }
  if (care.stage == CF_ASK && inBeibei(x, y)) { carePress(CB_TALK, now); return true; }   // 牠靠過來問，摸牠就是「好」
  CareBtn b[8];
  int n = careButtons(b);
  for (int i = 0; i < n; i++)
    if (x >= b[i].x - 4 && x < b[i].x + b[i].w + 4 && y >= b[i].y - 5 && y < b[i].y + b[i].h + 5) { carePress(b[i].id, now); break; }
  return true;                  // 流程中點其他地方不做事，才不會誤觸
}

// 網頁帶的練習：{"cmd":"health","care":"shoulder"}，care 是 CARE_KEYS 其中一個，或 "pause"、"resume"、"stop"；
// 呼吸可以加 "rounds":3。回報 {"evt":"health","care":"run"／"pause"／"done"／"off","what":"shoulder"}，不能做時回 "no"
bool careFromWeb(const char *json, uint32_t now) {
  const char *k = strstr(json, "\"care\":\"");
  if (!k) return false;
  k += 8;
  auto is = [&](const char *name) { size_t n = strlen(name); return !strncmp(k, name, n) && k[n] == '"'; };
  if (is("stop")) { if (care.web) careClose(now); else careTell("off"); return true; }
  if (is("pause")) { if (care.web && care.stage == CF_RUN) carePause(now); return true; }
  if (is("resume")) { if (care.web && care.stage == CF_PAUSE) careResume(now); return true; }
  for (int i = 0; i < CP_NONE; i++) if (is(CARE_KEYS[i])) {
    if (packStage != PACK_IDLE || (packId && now - packAt < 3000)) { careTell("no"); return true; }   // 正在同步角色：先不要換畫面
    care.web = false;
    wake(now);
    careOpen(CF_REPLY, now);
    care.feel = 9; care.pick = 0;               // 9：想慢下來（暫停後「換一個」用）
    care.rounds = constrain((int)jsonNum(json, "\"rounds\":", 0), 0, 10);
    care.web = true;
    careStart((CarePractice)i, now);
    return true;
  }
  careTell("no");
  return true;
}

// 每次迴圈：判讀訊號、推進練習
void careTick(uint32_t now) {
  bool on = mode != CONNECTING && fingerOn(now);
  bool ok = on && sig.settle == 0 && now - lastFrameAt < 1500 && (!sig.lastBeatAt || now - sig.lastBeatAt < 4000);
  if (care.restUntil && now >= care.restUntil) care.restUntil = 0;
  // 示範訊號不觸發關心；練習中、剛活動過也先不判讀
  // 正在表演、剛碰過螢幕、正在同步角色時不插話
  bool watch = mode == LIVE && !careActive() && !care.restUntil && !gig.on && now - lastTouchAt > 4000 && packStage == PACK_IDLE && !(packAt && now - packAt < 5000);
  CareReason r = judge.tick(now, sig.bpm, sig.gsr, ok, sig.collecting, sig.hasBaseline, sig.baseGsr, S.careBpm ? S.bpmHigh : 0, watch && S.careBpm, watch && S.careBreath);
  if (watch && r != CARE_NONE && !petHeld()) {
    judge.markAsked(now);
    snprintf(care.note, sizeof(care.note), "%s", r == CARE_BPM ? "心跳比剛才快一點" : "你的身體有一點變化");   // 只說量到的，不猜心情
    careOpen(CF_ASK, now);
    careMove(CLIP_COY, now);                    // 靠過來
    Serial.printf("# care reason %d, dBPM %.1f, dGSR %.3f V\n", r, judge.dBpm, judge.dGsr);
    wake(now);
  }
  uint32_t e = now - care.at;
  switch (care.stage) {
    case CF_ASK: if (e > 40000) careClose(now); break;                        // 沒回答就不打擾
    case CF_FEEL: case CF_REPLY: case CF_PAUSE: case CF_AFTER: case CF_WORSE: case CF_AGAIN: if (e > 60000) careClose(now); break;
    case CF_END: if (e > care.endMs) careClose(now); break;
    case CF_RUN: {
      const CarePlan &p = CARE_PLANS[care.what];
      if (care.what == CP_BREATH) { if (now - breathStart >= breathCycle() * breathRounds()) careFinish(true, now); }
      else if (p.steps[care.step].sec) { if (now - care.stepAt >= p.steps[care.step].sec * 1000UL) careNext(now); }
      else if (e > (p.flags & CPF_OPEN ? 900000UL : 180000UL)) careClose(now);   // 走開了就自己收起來
      break;
    }
    case CF_MEASURE:
      if (ok && sig.bpm > 0 && now - care.gotAt >= 1000 && care.gotN < 10) { care.got[care.gotN++] = sig.bpm; care.gotAt = now; }
      if (care.gotN >= 10) {
        char s[80];
        // 中途重建過基準，就不是同樣的條件了
        if (judge.baseBpm != care.beforeBase) snprintf(s, sizeof(s), "量測條件不一樣了，這次先不比較");
        else snprintf(s, sizeof(s), "心跳剛才 %d，現在 %d。舒不舒服，你的感覺最準", (int)lroundf(care.before), (int)lroundf(careMedian<10>(care.got, 10)));
        careEnd(s, true, now);
        care.endMs = 9000;        // 數字多留一下
      } else if (e > 60000) careEnd("訊號不太穩，這次先不比較", false, now);
      break;
    default: break;
  }
}

// 這一刻要說的話；nullptr：沒有流程，照平常的台詞
const char *careText(uint32_t now) {
  switch (care.stage) {
    case CF_OFF: return nullptr;
    case CF_ASK: return "我陪你一下，好嗎？";   // 畫面上的字在 drawCareAsk()
    case CF_END: return care.note;
    case CF_FEEL: return "現在的感覺是？";
    case CF_REPLY: return CARE_FEELS[care.feel].reply;
    case CF_PAUSE: return care.lost ? "感測器斷線了，要在這裡繼續嗎？" : "先停在這裡，不急";
    case CF_AFTER: return "現在跟剛才比呢？";
    case CF_WORSE: return "停下來就好，自然呼吸。也可以找信任的人陪你";
    case CF_AGAIN: return "要再量一次嗎？不量也可以";
    case CF_MEASURE: return fingerOn(now) ? "正在量測，放鬆就好" : "手指輕放，先別用力";
    default: return CARE_PLANS[care.what].steps ? CARE_PLANS[care.what].steps[care.step].text : nullptr;
  }
}

// ---------- 畫面 ----------
void careLabel(int cx, int cy, const char *s, RGB c) { drawText(BB_FONT_S, cx - textWidth(BB_FONT_S, s) / 2, cy - BB_FONT_S.h / 2, s, c); }

// 主動關心：角色靠過來、螢幕邊緣暖暖地亮起來，三句話和一顆大按鈕從下面跳出來
const RGB CARE_WARM = {0xff, 0x9a, 0x8c};
void drawCareAsk(uint32_t now) {
  float k = min(1.0f, (now - care.at) / 450.0f), rise = 1 - (1 - k) * (1 - k) * (1 - k), glow = 0.72f + 0.28f * sinf(t * 1.6f);
  if (!S.eco) for (int i = 0; i < 9; i++) ringLine(CX, CX, 232 - i * 4, 232 - i * 4, 4, CARE_WARM, (int)(24 * rise * glow * (1 - i / 9.0f)));
  else ringLine(CX, CX, 228, 228, 3, CARE_WARM, 28);

  char hi[sizeof(S.nick) + 24];
  if (S.nick[0]) snprintf(hi, sizeof(hi), "%s，我在這裡", S.nick); else strcpy(hi, "我在這裡");
  const char *line[3] = {hi, care.note, "我陪你一下，好嗎？"};
  int w = 0;
  for (auto s : line) w = max(w, textWidth(BB_FONT_S, s));
  int y = 44 - (int)((1 - rise) * 40);
  shadeRoundRect(CX - w / 2 - 22, y, w + 44, 116, 30, PANEL, (int)(24 * rise));
  for (int i = 0; i < 3; i++) careLabel(CX, y + 25 + i * 33, line[i], i == 1 ? TEXT_DIM : WHITE_);

  CareBtn b[8];
  careButtons(b);
  int down = (int)((1 - rise) * 150), puff = (int)lroundf(2 + 2 * sinf(t * 3.2f));   // 輕輕脈動，吸引目光但不閃
  const CareBtn &a = b[0], &no = b[1];
  int cy = a.y + a.h / 2 + down, tw = textWidth(BB_FONT_S, a.label);
  shadeRoundRect(a.x - puff - 5, a.y - puff - 5 + down, a.w + puff * 2 + 10, a.h + puff * 2 + 10, 42, CARE_WARM, 9);
  shadeRoundRect(a.x - puff, a.y - puff + down, a.w + puff * 2, a.h + puff * 2, 36, mix(PANEL, CARE_WARM, 0.78f), 31);
  heart(a.x + a.w / 2 - tw / 2 - 16, cy - 3, 10 + puff / 2, c565(WHITE_));
  drawText(BB_FONT_S, a.x + a.w / 2 - tw / 2 + 10, cy - BB_FONT_S.h / 2, a.label, WHITE_);
  shadeRoundRect(no.x, no.y + down, no.w, no.h, 21, PANEL, 20);
  careLabel(no.x + no.w / 2, no.y + no.h / 2 + down, no.label, TEXT_DIM);
}

void drawCare(uint32_t now, RGB col) {
  if (care.stage == CF_ASK) return drawCareAsk(now);
  CareBtn b[8];
  int n = careButtons(b);
  for (int i = 0; i < n; i++) {
    const CareBtn &k = b[i];
    shadeRoundRect(k.x, k.y, k.w, k.h, 26, k.main ? mix(PANEL, col, 0.5f) : mix(PANEL, WHITE_, 0.14f), k.main ? 30 : 27);
    int cx = k.x + k.w / 2, cy = k.y + k.h / 2;
    if (k.id == CB_PREV || k.id == CB_NEXT) {
      int d = k.id == CB_PREV ? -1 : 1;
      gfx->fillTriangle(cx + d * 9, cy, cx - d * 7, cy - 11, cx - d * 7, cy + 11, c565(WHITE_));
    } else careLabel(cx, cy, k.label, WHITE_);
  }
  char s[16];
  if (care.stage == CF_FEEL) {
    snprintf(s, sizeof(s), "%d/%d", care.page + 1, CARE_PAGES);
    careLabel(CX, 361, s, TEXT_DIM);
  }
  float p = -1;
  if (care.stage == CF_RUN && care.what == CP_BREATH) {
    p = (now - breathStart) / (float)(breathCycle() * breathRounds());
    snprintf(s, sizeof(s), "%d/%d", min<int>(breathRounds(), (now - breathStart) / breathCycle() + 1), breathRounds());
  } else if (care.stage == CF_RUN) {
    const CarePlan &q = CARE_PLANS[care.what];
    if (q.steps[care.step].sec) p = (now - care.stepAt) / (q.steps[care.step].sec * 1000.0f);
    *s = 0;
    if (q.rounds > 1 && care.step >= q.loopFrom) snprintf(s, sizeof(s), "%d/%d", care.round + 1, q.rounds);
    else if (q.n > 1) snprintf(s, sizeof(s), "%d/%d", care.step + 1, q.n);
  } else if (care.stage == CF_MEASURE) { p = care.gotN / 10.0f; *s = 0; }
  else return;
  if (*s) { shadeRoundRect(CX - 32, 414, 64, 30, 15, PANEL, 18); careLabel(CX, 429, s, TEXT_DIM); }
  p = min(1.0f, p);
  if (p > 0.01f) gfx->fillArc(CX, CX, 232, 225, 270, 270 + 359.9f * p, c565(mix(col, WHITE_, 0.2f)));   // 外圈計時
}
