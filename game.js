/**
 * 哞哞回家路 · 抖音小游戏
 * 定位：益智推理 · 治愈牧场
 * Slogan：顺序选对，送牛牛回家
 * 玩法：点击草垛最上方的牛牛，凑齐 3 只同款自动送回家；槽位挤满则失败
 * 说明：全部形象为原创 Canvas 矢量绘制，无任何外部图片/音频素材
 */

/* ================= 运行环境 ================= */
const T = typeof tt !== 'undefined' ? tt : null;
const sys = T && T.getSystemInfoSync
  ? T.getSystemInfoSync()
  : { screenWidth: 375, screenHeight: 667, pixelRatio: 2, statusBarHeight: 20 };

const W = sys.screenWidth || 375;
const H = sys.screenHeight || 667;
const DPR = Math.min(sys.pixelRatio || 1, 3);
const SAFE_TOP = sys.statusBarHeight || 24;

const canvas = T.createCanvas();
canvas.width = W * DPR;
canvas.height = H * DPR;
const ctx = canvas.getContext('2d');
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

const FONT = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';

/* ================= 布局 ================= */
const HUD_TOP = SAFE_TOP + 8;
// 右上角避开系统胶囊菜单（约 88px 宽 + 10px 边距）
const BTN_SOUND = { x: W - 186, y: HUD_TOP + 20, r: 15 };
const BTN_RESTART = { x: W - 138, y: HUD_TOP + 20, r: 15 };

// 道具排：画在草垛卡片顶部（提示 / 后退 / 清色）
const POW_W = 74;
const POW_H = 24;
const POW_GAP = 8;
const POW_Y = HUD_TOP + 62;
function powRect(i) {
  return { x: 16 + 12 + i * (POW_W + POW_GAP), y: POW_Y, w: POW_W, h: POW_H };
}

const RACK_CARD = { x: 16, y: H - 232, w: W - 32, h: 100 };

/* 激励视频广告位：在抖音开放平台「流量变现 > 激励视频」创建后填入，例如 'adunit-1a2b3c4d5e6f7890' */
const AD_UNIT_ID = '';

// 槽位上限会随"看视频扩容"动态变化（基础 5 格，最多 9 格）
let rackSlots = 5;

function slotSize() {
  return Math.min(56, Math.floor((RACK_CARD.w - 32 - (rackSlots - 1) * 8) / rackSlots));
}

function slotGap() {
  const n = Math.max(1, rackSlots - 1);
  return (RACK_CARD.w - 32 - slotSize() * rackSlots) / n;
}

function rackRadius() {
  return slotSize() * 0.34;
}

const STACK_CARD = {
  x: 16,
  y: HUD_TOP + 54,
  w: W - 32,
  h: RACK_CARD.y - (HUD_TOP + 54) - 14
};

const NPC_POS = { x: 62, y: H - 74 };
const BARN_POS = { x: W - 66, y: H - 80 };

function slotCenter(i) {
  const s = slotSize();
  return {
    x: RACK_CARD.x + 16 + s / 2 + i * (s + slotGap()),
    y: RACK_CARD.y + RACK_CARD.h / 2
  };
}

/* ================= 工具 ================= */
function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function easeOutCubic(t) {
  const p = 1 - t;
  return 1 - p * p * p;
}

function dist2(x1, y1, x2, y2) {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return dx * dx + dy * dy;
}

function roundRectPath(c, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function drawStar(cx, cy, outer, inner, points) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    const px = cx + Math.cos(a) * rr;
    const py = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

/* ================= 音频（InnerAudioContext 播放本地音频，WebAudio 合成兜底） ================= */
const AUDIO_FILES = {
  bgm: 'audio/bgm.wav',
  pop0: 'audio/pop0.wav',
  pop1: 'audio/pop1.wav',
  pop2: 'audio/pop2.wav',
  pop3: 'audio/pop3.wav',
  happy: 'audio/happy.wav',
  ding: 'audio/ding.wav',
  sad: 'audio/sad.wav'
};

// 各音效音量（整体偏轻，避免突兀）
const SFX_VOLUME = { pop0: 0.5, pop1: 0.5, pop2: 0.5, pop3: 0.5, happy: 0.68, ding: 0.5, sad: 0.45 };

const sfxPool = {};
let bgmAudio = null;

function createAudio(src, loop, volume) {
  if (!T || !T.createInnerAudioContext) return null;
  try {
    const a = T.createInnerAudioContext();
    a.src = src;
    a.loop = !!loop;
    a.volume = volume;
    a.autoplay = false;
    return a;
  } catch (e) {
    return null;
  }
}

// 播放音效；返回 false 表示需要走合成兜底
function playSfx(name) {
  if (!soundOn) return false;
  if (!T || !T.createInnerAudioContext) return false;
  try {
    let a = sfxPool[name];
    if (!a) {
      a = createAudio(AUDIO_FILES[name], false, SFX_VOLUME[name] == null ? 0.75 : SFX_VOLUME[name]);
      if (!a) return false;
      sfxPool[name] = a;
    }
    try { a.stop(); } catch (e1) { /* 忽略 */ }
    try { a.seek(0); } catch (e2) { /* 忽略 */ }
    try {
      a.play();
      return true;
    } catch (e3) {
      return false;
    }
  } catch (e) {
    return false;
  }
}

// 背景音乐：循环播放，首次触摸或启动时尝试
function startBgm() {
  if (!soundOn || !T || !T.createInnerAudioContext) return;
  if (!bgmAudio) {
    bgmAudio = createAudio(AUDIO_FILES.bgm, true, 0.3);
    if (!bgmAudio) return;
  }
  try { bgmAudio.play(); } catch (e) { /* 忽略 */ }
}

function pauseBgm() {
  if (!bgmAudio) return;
  try { bgmAudio.pause(); } catch (e) { /* 忽略 */ }
}

function bgmState() {
  if (!bgmAudio) return null;
  return typeof bgmAudio.paused === 'boolean' ? !bgmAudio.paused : 'unknown';
}

let audioCtx = null;
function getAudio() {
  if (!T || !T.createWebAudioContext) return null;
  if (audioCtx) return audioCtx;
  try {
    audioCtx = T.createWebAudioContext();
  } catch (e) {
    audioCtx = null;
  }
  return audioCtx;
}

const Sound = {
  // 点牛轻快“啵”～（本地 pop0-3.wav，按牛的种类变调，失败时合成兜底）
  pick(typeIdx) {
    if (!soundOn) return;
    if (playSfx('pop' + ((typeIdx | 0) % 4))) return;
    const ac = getAudio();
    if (!ac) return;
    try {
      const t0 = ac.currentTime;
      const base = [620, 700, 560, 660][typeIdx] || 620;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, t0);
      osc.frequency.exponentialRampToValueAtTime(base * 1.8, t0 + 0.09);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + 0.18);
    } catch (e) { /* 忽略音频异常 */ }
  },
  // 回家啦～：两声清脆上行
  chime() {
    if (!soundOn) return;
    if (playSfx('ding')) return;
    const ac = getAudio();
    if (!ac) return;
    try {
      const t0 = ac.currentTime;
      [784, 1046].forEach(function (f, i) {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t0 + i * 0.11);
        gain.gain.setValueAtTime(0.0001, t0 + i * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.12, t0 + i * 0.11 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.11 + 0.26);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(t0 + i * 0.11);
        osc.stop(t0 + i * 0.11 + 0.3);
      });
    } catch (e) { /* 忽略音频异常 */ }
  },
  // 失败提示
  sad() {
    if (!soundOn) return;
    if (playSfx('sad')) return;
    const ac = getAudio();
    if (!ac) return;
    try {
      const t0 = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(250, t0);
      osc.frequency.exponentialRampToValueAtTime(110, t0 + 0.5);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + 0.6);
    } catch (e) { /* 忽略音频异常 */ }
  },
  // 快乐特效音：三连消除专属音乐（本地 happy.wav，失败时合成兜底）
  happy() {
    if (!soundOn) return;
    if (playSfx('happy')) return;
    const ac = getAudio();
    if (!ac) return;
    try {
      const t0 = ac.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
        const d = i * 0.08;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0 + d);
        gain.gain.setValueAtTime(0.0001, t0 + d);
        gain.gain.exponentialRampToValueAtTime(0.13, t0 + d + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.22);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(t0 + d);
        osc.stop(t0 + d + 0.24);
      });
      // 亲亲 muah：短促上扬
      const pop = ac.createOscillator();
      const pg = ac.createGain();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(700, t0 + 0.3);
      pop.frequency.exponentialRampToValueAtTime(1400, t0 + 0.37);
      pg.gain.setValueAtTime(0.0001, t0 + 0.3);
      pg.gain.exponentialRampToValueAtTime(0.1, t0 + 0.315);
      pg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
      pop.connect(pg);
      pg.connect(ac.destination);
      pop.start(t0 + 0.3);
      pop.stop(t0 + 0.44);
    } catch (e) { /* 忽略音频异常 */ }
  }
};

/* ================= 原创奶牛形象（软萌牧场配色） ================= */
const COW_TYPES = [
  { id: 'pink', body: '#FFD2E1', patch: '#FFAFCC', ear: '#FFC3DA', muzzle: '#FFF4F7', horn: '#FFF3DE', acc: 'bow', accColor: '#FF7EB6' },
  { id: 'cream', body: '#FFEBC6', patch: '#FFD894', ear: '#FFE1AF', muzzle: '#FFF9EE', horn: '#FFF3DE', acc: 'bell', accColor: '#F4B53F' },
  { id: 'mint', body: '#CFEFDB', patch: '#A5E0B9', ear: '#C0E9CD', muzzle: '#F4FFF8', horn: '#FFF3DE', acc: 'flower', accColor: '#FF9BC0' },
  { id: 'sky', body: '#D3E8FF', patch: '#A6CBF4', ear: '#C2DDF9', muzzle: '#F5FAFF', horn: '#FFF3DE', acc: 'star', accColor: '#7FB0EE' },
  { id: 'lilac', body: '#E6DAFF', patch: '#C9B6F8', ear: '#DBCBFC', muzzle: '#F8F4FF', horn: '#FFF3DE', acc: 'bow', accColor: '#A98BF0' },
  { id: 'peach', body: '#FFD9C7', patch: '#FFB596', ear: '#FFCBAF', muzzle: '#FFF6F1', horn: '#FFF3DE', acc: 'star', accColor: '#FF8F6B' },
  { id: 'teal', body: '#C2EEEA', patch: '#8EDBD2', ear: '#B2E6E0', muzzle: '#F2FFFD', horn: '#FFF3DE', acc: 'flower', accColor: '#3FB3A8' },
  { id: 'holstein', body: '#EDEDF2', patch: '#6E5C68', ear: '#DEDEE6', muzzle: '#FFE9F0', horn: '#FFF3DE', acc: 'bell', accColor: '#F4B53F' }
];

/* ================= 状态 ================= */
const ST = { READY: 'ready', PLAYING: 'playing', OVER: 'over', WIN: 'win' };

let state = ST.READY;
let stateAt = 0;
let level = 1;
let unlocked = 1;
let cattle = [];         // 全场牛牛（羊了个羊式层叠）
let herdBase = null;     // 草甸底座
let rack = [];
let home = 0;
let total = 0;
let score = 0;
let steps = 0;
let animT = 0;
let pending = null;
let hearts = [];
let floats = [];
let touchStart = null;
let lastTs = 0;
let soundOn = true;
let recordBest = 0;
let celebration = null;   // 三连亲亲动画
let reviveCount = 0;      // 本局看广告扩容次数
let adShowing = false;    // 广告播放中暂停游戏
let adLoading = false;
let rewardedAd = null;
let adReward = null;      // 这次广告看完要给什么奖励：revive / undo / color
let undoSnap = null;      // 上一步的快照（看广告后退用）
let hintUsed = 0;         // 本关已用提示次数（每关 1 次）
let hintCow = -1;         // 当前高亮的牛牛索引
let hintUntil = 0;        // 高亮截止时间
let lastBlockedAt = -999; // 上次"点被压住的牛牛"提示时间
let dangerCount = 0;      // 槽位濒满次数（结算星级用）
let overAt = 0;           // 槽位挤满时刻（夸张特效计时）

try {
  const lv = parseInt(T && T.getStorageSync ? T.getStorageSync('moo_lv2') : '', 10);
  if (lv >= 1) unlocked = lv;
  const snd = T && T.getStorageSync ? T.getStorageSync('moo_snd') : '';
  if (snd === '0') soundOn = false;
  const rb = parseInt(T && T.getStorageSync ? T.getStorageSync('moo_best') : '', 10);
  if (rb > 0) recordBest = rb;
} catch (e) { /* 存储异常忽略 */ }
level = unlocked; // 从已解锁的关卡继续

function setState(s) {
  state = s;
  stateAt = animT;
}

function persist(key, value) {
  try {
    if (T && T.setStorageSync) T.setStorageSync(key, value);
  } catch (e) { /* 忽略存储异常 */ }
}

function vibrate(heavy) {
  try {
    if (T && T.vibrateShort) T.vibrateShort({ type: heavy ? 'heavy' : 'light' });
  } catch (e) { /* 部分机型不支持 */ }
}

/* ================= 关卡（槽位恒定 6 格，难度只靠规则本身） =================
 * 羊了个羊式层叠：cols×rows 是最底层网格，每往上一层四边各收一格，中心对齐 → 半格错位。
 *
 * 【底层规则，恒定不变】
 *   1. 槽位永远 6 格，不随关卡变化（同款游戏都是固定槽位）
 *   2. 3 只同色立即消除；手里最多同时压 5 只，第 6 只进来就输
 *   3. 所以手里最多同时存在 5 种颜色（每种 1 只）或 3 种（2+2+1）
 *
 * 【难度来源，全部来自规则本身】
 *   A. 颜色种类 T：露出来的牛牛越可能是"手里没有的颜色"，越被迫开新颜色去囤
 *   B. 遮挡深度：层数越深，同时露在外面的越少，可选余地越小
 *   C. 牛牛总数：要消除的次数越多，容错次数越少
 *
 * 【为什么前两关只用 2 种颜色】
 *   T 种颜色时，手里最坏情况是每种各囤 2 只 = 2T 只。
 *   2T ≤ 5（即 T=2）时，第 6 格永远等不到，数学上不可能输 → 真正的 100% 通过。
 *   T=3 时 2T=6 刚好塞满，乱点就会输，所以教学关不用 3 色。
 *
 * 【通过率均为蒙特卡洛实测，每关 400 局】
 */
const LEVELS = [
  // 第 1 关：12 只，2 色，数学上不可能输
  { slots: 6, stars: 2, label: '轻松热身', cols: 3, rows: 3, layers: 2, types: 2, scatter: 1 },
  // 第 2 关：21 只，2 色，同样不可能输
  { slots: 6, stars: 3, label: '轻松热身', cols: 5, rows: 3, layers: 2, types: 2, scatter: 1 },
  // 第 3 关：39 只，7 色 4 层，同色全部错开；不靠道具实测 1% 通过
  { slots: 6, stars: 4, label: '小心，难度增加了哦', cols: 5, rows: 4, layers: 4, types: 7, scatter: 4 },
  // 第 4 关：54 只
  { slots: 6, stars: 5, label: '小心，难度增加了哦', cols: 5, rows: 5, layers: 4, types: 7, scatter: 4 },
  // 第 5 关：66 只
  { slots: 6, stars: 5, label: '小心，难度增加了哦', cols: 5, rows: 6, layers: 4, types: 7, scatter: 4 },
  // 第 6 关：84 只
  { slots: 6, stars: 5, label: '小心，难度增加了哦', cols: 6, rows: 6, layers: 4, types: 7, scatter: 4 }
];

unlocked = clamp(unlocked || 1, 1, LEVELS.length);
level = unlocked;

function rnd(n) { return (Math.random() * n) | 0; }

// o 是否压住 c（在更上层，且圆面重叠足够多）
function covers(o, c) {
  if (o.layer <= c.layer) return false;
  const dx = o.x - c.x;
  const dy = o.y - c.y;
  const lim = (o.r + c.r) * 0.85;
  return dx * dx + dy * dy < lim * lim;
}

// 重算每只牛牛是否可以被拿
function refreshFree() {
  for (let i = 0; i < cattle.length; i++) {
    const c = cattle[i];
    if (c.gone) { c.free = false; continue; }
    let cov = false;
    for (let j = 0; j < cattle.length; j++) {
      const o = cattle[j];
      if (o === c || o.gone) continue;
      if (covers(o, c)) { cov = true; break; }
    }
    c.free = !cov;
  }
}

// 按剥离顺序铺色。
// 规则（这才是"有逻辑"的难度来源）：
//   1. 绝不主动凑三连 —— 只有槽位快满、不得不消的时候才消
//   2. 错开：最近 scatter 个位置里出现过的颜色一律不用
//      → 露在表面的牛牛颜色全都不一样，必须挖开才凑得齐
//   3. 仍然保证"照着剥离顺序玩槽位不会爆"，所以关卡永远可解
function assignTypes(order, typeCount, slots, scatter) {
  const maxHeld = slots - 1; // 手里最多同时压几只
  const triples = order.length / 3;
  const pool = new Array(typeCount).fill(0);
  for (let i = 0; i < triples; i++) pool[i % typeCount] += 3;

  const held = new Array(typeCount).fill(0);
  let heldTotal = 0;
  let heldKinds = 0;
  const recent = []; // 最近 scatter 个位置用过的颜色

  const inWindow = function (t) { return recent.indexOf(t) >= 0; };

  for (let i = 0; i < order.length; i++) {
    let pick = -1;

    // 槽位已经压满：必须消掉一组，否则必输
    if (heldTotal >= maxHeld) {
      for (let t = 0; t < typeCount && pick < 0; t++) {
        if (held[t] === 2 && pool[t] > 0) pick = t;
      }
    }

    if (pick < 0) {
      // 还能不能开新颜色：留一格余量，保证压满时手里一定有"对子"可消
      const canOpen = heldTotal + 1 <= maxHeld - 1 && heldKinds + 1 <= maxHeld - 1;
      const fresh = [];
      const same = [];
      for (let t = 0; t < typeCount; t++) {
        if (pool[t] <= 0) continue;
        if (held[t] > 0) same.push(t);
        else if (canOpen) fresh.push(t);
      }
      const freshOut = fresh.filter(function (t) { return !inWindow(t); });
      const sameOut = same.filter(function (t) { return !inWindow(t); });

      if (freshOut.length) pick = freshOut[rnd(freshOut.length)];
      else if (sameOut.length) pick = sameOut[rnd(sameOut.length)];
      else if (fresh.length) pick = fresh[rnd(fresh.length)];
      else if (same.length) pick = same[rnd(same.length)];
    }

    // 兜底：优先补手里已有的颜色
    if (pick < 0) {
      for (let t = 0; t < typeCount && pick < 0; t++) {
        if (held[t] > 0 && pool[t] > 0) pick = t;
      }
    }
    if (pick < 0) {
      for (let t = 0; t < typeCount && pick < 0; t++) {
        if (pool[t] > 0) pick = t;
      }
    }

    order[i].type = pick;
    pool[pick]--;
    if (held[pick] === 0) heldKinds++;
    held[pick]++;
    heldTotal++;
    if (held[pick] >= 3) {
      heldTotal -= 3;
      heldKinds--;
      held[pick] = 0;
    }

    recent.push(pick);
    if (recent.length > scatter) recent.shift();
  }
}

function buildLevel(lv) {
  const cfg = LEVELS[clamp(lv, 1, LEVELS.length) - 1];

  const areaX = STACK_CARD.x + 12;
  const areaY = STACK_CARD.y + 10;
  const areaW = STACK_CARD.w - 24;
  const areaH = STACK_CARD.h - 20;

  // 牛牛越少，单只画得越大，教学关看着更饱满
  const cap = cfg.cols <= 3 ? 92 : (cfg.cols <= 4 ? 76 : 64);
  const cell = Math.min(areaW / cfg.cols, areaH / cfg.rows, cap);
  const R = Math.max(14, Math.round(cell * 0.5 - 3));
  const cx = areaX + areaW / 2;
  const cy = areaY + areaH / 2;

  // 逐层铺位置：最底层最大，越往上越小，层间自然错开半格
  const pos = [];
  for (let L = 0; L < cfg.layers; L++) {
    const c = cfg.cols - L;
    const r = cfg.rows - L;
    if (c < 1 || r < 1) break;
    for (let gy = 0; gy < r; gy++) {
      for (let gx = 0; gx < c; gx++) {
        pos.push({
          layer: L,
          r: R,
          x: cx - (c * cell) / 2 + (gx + 0.5) * cell,
          y: cy - (r * cell) / 2 + (gy + 0.5) * cell
        });
      }
    }
  }
  while (pos.length % 3 !== 0) pos.pop(); // 总数必须是 3 的倍数

  // 求剥离顺序：每次从"当前没被压住"的里取层最高、最靠上的
  const remain = pos.slice();
  const order = [];
  while (remain.length) {
    let bi = 0;
    let found = false;
    for (let i = 0; i < remain.length; i++) {
      const c = remain[i];
      let cov = false;
      for (let j = 0; j < remain.length; j++) {
        if (j === i) continue;
        if (covers(remain[j], c)) { cov = true; break; }
      }
      if (cov) continue;
      if (!found ||
        c.layer > remain[bi].layer ||
        (c.layer === remain[bi].layer && (c.y < remain[bi].y ||
          (c.y === remain[bi].y && c.x < remain[bi].x)))) {
        bi = i;
        found = true;
      }
    }
    order.push(remain[bi]);
    remain.splice(bi, 1);
  }

  assignTypes(order, cfg.types, cfg.slots, cfg.scatter == null ? 4 : cfg.scatter);

  cattle = [];
  for (let i = 0; i < order.length; i++) {
    const p = order[i];
    cattle.push({ x: p.x, y: p.y, r: p.r, layer: p.layer, type: p.type, rank: i, gone: false, free: false });
  }
  refreshFree();

  // 草甸底座
  herdBase = {
    x: cx,
    y: cy + (cfg.rows * cell) / 2 - 4,
    rx: Math.min(areaW * 0.48, cfg.cols * cell * 0.52),
    ry: 15
  };

  rack = [];
  home = 0;
  total = cattle.length;
  score = 0;
  steps = 0;
  pending = null;
  hearts = [];
  floats = [];
  celebration = null;
  rackSlots = cfg.slots;
  reviveCount = 0;
  adShowing = false;
  hintUsed = 0;
  hintCow = -1;
  hintUntil = 0;
  dangerCount = 0;
  overAt = 0;
  undoSnap = null;
}

/* ================= 流程 ================= */
function startGame() {
  buildLevel(level);
  setState(ST.PLAYING);
  prepareAd();
}

function retryLevel() {
  buildLevel(level);
  setState(ST.PLAYING);
}

function nextLevel() {
  level = Math.min(LEVELS.length, level + 1);
  buildLevel(level);
  setState(ST.PLAYING);
}

function pickCow(c) {
  if (!c || c.gone) return;
  takeSnapshot(); // 记下这一步之前的样子，供"看广告后退"用
  c.gone = true;
  c.free = false;
  steps++;

  // 同色相邻分组插入（经典手感）
  let idx = rack.length;
  for (let i = rack.length - 1; i >= 0; i--) {
    if (rack[i].type === c.type) {
      idx = i + 1;
      break;
    }
  }
  rack.splice(idx, 0, {
    type: c.type,
    x: c.x,
    y: c.y,
    fromX: c.x,
    fromY: c.y,
    born: animT,
    wiggle: 0
  });

  refreshFree(); // 上层被拿走后，下层可能有牛牛露出来了
  const cow = c;
  Sound.pick(cow.type);
  vibrate(false);

  const same = rack.filter(function (c) { return c.type === cow.type; });
  if (same.length >= 3) {
    // 情侣牛牛亲亲 + 快乐特效音
    const group = same.slice(0, 3);
    group[0].role = 'kissL';
    group[1].role = 'kissR';
    group[2].role = 'cheer';
    celebration = { cows: group, at: animT };
    pending = { type: 'clear', cows: group, at: animT + 980 };
    Sound.happy();
  } else if (rack.length >= rackSlots) {
    pending = { type: 'lose', at: animT + 420 };
  } else if (rack.length === rackSlots - 1) {
    dangerCount++; // 槽位只剩 1 格，记录“惊险时刻”
  }
}

function unlockNext() {
  const next = Math.min(LEVELS.length, level + 1);
  if (next > unlocked) {
    unlocked = next;
    persist('moo_lv2', String(unlocked));
  }
}

function spawnHearts(cx, cy, count, spread) {
  for (let i = 0; i < count; i++) {
    hearts.push({
      x: cx + (Math.random() - 0.5) * spread,
      y: cy + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 46,
      vy: -58 - Math.random() * 52,
      size: 9 + Math.random() * 9,
      born: animT,
      rot: (Math.random() - 0.5) * 0.7
    });
  }
}

function addFloat(text, x, y, color) {
  floats.push({ text: text, x: x, y: y, born: animT, color: color || 'rgba(255,255,255,0.96)' });
}

function resolvePending() {
  if (!pending || animT < pending.at) return;
  const p = pending;
  pending = null;

  if (p.type === 'clear') {
    rack = rack.filter(function (c) { return p.cows.indexOf(c) === -1; });
    celebration = null;
    home += 3;
    score += 10;
    const c = slotCenter(Math.max(0, Math.min(rack.length, rackSlots - 1)));
    spawnHearts(c.x, c.y - 10, 7, 120);
    addFloat('回家啦 +10', W / 2, RACK_CARD.y - 26, '#FF6FA5');
    Sound.chime();
    vibrate(false);
    if (home >= total) {
      pending = { type: 'win', at: animT + 620 };
    }
  } else if (p.type === 'lose') {
    setState(ST.OVER);
    overAt = animT;
    Sound.sad();
    vibrate(true);
  } else if (p.type === 'win') {
    if (score > recordBest) {
      recordBest = score;
      persist('moo_best', String(recordBest));
    }
    unlockNext();
    setState(ST.WIN);
    for (let i = 0; i < 3; i++) {
      spawnHearts(W / 2 + (i - 1) * 70, RACK_CARD.y - 20, 6, 60);
    }
    Sound.chime();
  }
}

/* ================= 激励视频广告（槽位满时扩容复活） ================= */
function toast(text) {
  addFloat(text, W / 2, RACK_CARD.y - 30, '#FF6FA5');
  try {
    if (T && T.showToast) T.showToast({ title: text, icon: 'none' });
  } catch (e) { /* 忽略 */ }
}

function prepareAd() {
  if (!T || !T.createRewardedVideoAd) return;
  if (!AD_UNIT_ID) return;
  if (rewardedAd || adLoading) return;
  try {
    rewardedAd = T.createRewardedVideoAd({ adUnitId: AD_UNIT_ID });
    rewardedAd.onError(function () {
      adLoading = false;
      adShowing = false;
      adReward = null;
      if (soundOn) startBgm();
    });
    rewardedAd.onClose(function (res) {
      adShowing = false;
      if (soundOn) startBgm();
      const finished = !res || res.isEnded === undefined || res.isEnded;
      const kind = adReward;
      adReward = null;
      if (finished) grantAdReward(kind);
      else toast('看完视频才能拿到奖励哦～');
    });
    adLoading = true;
    const lp = rewardedAd.load();
    if (lp && lp.then) {
      lp.then(function () { adLoading = false; }).catch(function () { adLoading = false; });
    } else {
      adLoading = false;
    }
  } catch (e) {
    rewardedAd = null;
    adLoading = false;
  }
}

function showRewardedAd(onReady) {
  adShowing = true;
  pauseBgm(); // 广告期间降低干扰
  let sp = null;
  try {
    sp = rewardedAd.show();
  } catch (e) {
    adShowing = false;
    toast('广告播放失败，稍后再试～');
    return;
  }
  if (sp && sp.catch) {
    sp.catch(function () {
      adShowing = false;
      if (!onReady) {
        toast('广告还没准备好，稍后再试～');
        return;
      }
      prepareAd();
      if (rewardedAd) {
        // 先加载再重试一次
        try {
          const lp = rewardedAd.load();
          if (lp && lp.then) {
            lp.then(function () { showRewardedAd(false); }).catch(function () {
              toast('广告还没准备好，稍后再试～');
            });
          }
        } catch (e2) { /* 忽略 */ }
      }
    });
  }
}

function tryAdRevive() {
  if (reviveCount >= 2) {
    retryLevel();
    return;
  }
  if (!AD_UNIT_ID) {
    toast('广告位还没开通，先重新开始吧');
    return;
  }
  if (!T || !T.createRewardedVideoAd) {
    toast('当前环境不支持广告，先重新开始吧');
    return;
  }
  prepareAd();
  if (!rewardedAd) {
    toast('广告还没准备好，稍后再试～');
    return;
  }
  adReward = 'revive';
  showRewardedAd(true);
}

// 广告奖励统一入口：expansion(扩容) / undo(后退) / color(清色)
function grantAdReward(kind) {
  if (kind === 'revive') reviveSlot();
  else if (kind === 'undo') doUndo();
  else if (kind === 'color') doClearColor();
}

function requestAd(kind) {
  if (!AD_UNIT_ID) return false;         // 未接广告位：由调用方走免费试用
  prepareAd();
  if (!rewardedAd) {
    toast('广告正在加载，稍后再点一次');
    return false;
  }
  adReward = kind;
  showRewardedAd(false);
  return true;
}

function reviveSlot() {
  if (state !== ST.OVER) return;
  reviveCount++;
  rackSlots = Math.min(9, rackSlots + 2);
  pending = null;
  setState(ST.PLAYING);
  addFloat('槽位 +2，继续加油！', W / 2, RACK_CARD.y - 26, '#FF6FA5');
  spawnHearts(W / 2, RACK_CARD.y - 6, 7, 130);
  Sound.chime();
  vibrate(false);
}

/* ================= 道具：后退一步 / 清掉一个颜色 ================= */
function takeSnapshot() {
  undoSnap = {
    gone: cattle.map(function (c) { return c.gone; }),
    rack: rack.map(function (c) { return { type: c.type, x: c.x, y: c.y }; }),
    home: home,
    score: score,
    steps: steps
  };
}

function doUndo() {
  if (!undoSnap) {
    addFloat('已经是最开始那一步了', W / 2, RACK_CARD.y - 26, '#C88A2A');
    return;
  }
  if (pending) {
    addFloat('等这一步结算完再后退', W / 2, RACK_CARD.y - 26, '#C88A2A');
    return;
  }
  for (let i = 0; i < cattle.length; i++) cattle[i].gone = undoSnap.gone[i];
  rack = undoSnap.rack.map(function (c) {
    return { type: c.type, x: c.x, y: c.y, fromX: c.x, fromY: c.y, born: animT - 400, wiggle: 0 };
  });
  home = undoSnap.home;
  score = undoSnap.score;
  steps = undoSnap.steps;
  undoSnap = null;
  refreshFree();
  hintCow = -1;
  celebration = null;
  Sound.pick(1);
  addFloat('后退了一步', W / 2, RACK_CARD.y - 26, '#6E9BC4');
}

function doClearColor() {
  if (pending) return;
  const cnt = new Array(COW_TYPES.length).fill(0);
  for (let i = 0; i < rack.length; i++) cnt[rack[i].type]++;
  let best = -1;
  let bc = 0;
  for (let t = 0; t < cnt.length; t++) {
    if (cnt[t] > bc) { bc = cnt[t]; best = t; }
  }
  if (best < 0) {
    addFloat('槽位里还没有牛牛', W / 2, RACK_CARD.y - 26, '#C88A2A');
    return;
  }

  // 这个颜色整局清空（槽里 + 场上），因为每种颜色总数都是 3 的倍数，
  // 清完不会把剩下局面变成死局
  rack = rack.filter(function (c) { return c.type !== best; });
  let removed = 0;
  for (let i = 0; i < cattle.length; i++) {
    const c = cattle[i];
    if (!c.gone && c.type === best) { c.gone = true; removed++; }
  }
  total = Math.max(0, total - removed - bc);
  refreshFree();
  hintCow = -1;
  undoSnap = null; // 清色后局面变了，不再允许回退到清色之前
  Sound.chime();
  spawnHearts(W / 2, RACK_CARD.y - 6, 6, 120);
  addFloat('清掉了一种颜色 -' + (removed + bc) + ' 只', W / 2, RACK_CARD.y - 26, '#7FA86A');

  if (home >= total) {
    pending = { type: 'win', at: animT + 300 };
  }
}

function overButtons() {
  const cy = STACK_CARD.y + STACK_CARD.h * 0.42;
  return {
    primary: { x: W / 2 - 105, y: cy + 54, w: 210, h: 52 },
    secondary: { x: W / 2 - 72, y: cy + 118, w: 144, h: 36 }
  };
}

function inRect(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/* ================= 提示：挑一只"现在就能拿、且最该拿"的牛牛 ================= */
function findHintCow() {
  const rackCount = new Array(COW_TYPES.length).fill(0);
  for (let i = 0; i < rack.length; i++) rackCount[rack[i].type]++;

  let best = -1;
  let bestScore = -1e9;
  for (let i = 0; i < cattle.length; i++) {
    const c = cattle[i];
    if (c.gone || !c.free) continue;

    let s = 0;
    if (rackCount[c.type] === 2) s += 1000;       // 直接凑齐三只
    else if (rackCount[c.type] === 1) s += 300;    // 差一只
    else if (rack.length >= rackSlots - 1) s -= 900; // 槽位快满，别再开新颜色

    // 同色里"露在外面的"越多越好拿
    let visible = 0;
    for (let j = 0; j < cattle.length; j++) {
      const o = cattle[j];
      if (!o.gone && o.free && o.type === c.type) visible++;
    }
    s += Math.min(visible, 6) * 12;
    s += c.layer * 4; // 同分优先拿上层的，避免继续压着下面

    if (s > bestScore) { bestScore = s; best = i; }
  }
  return best;
}

function useHint() {
  if (hintUsed >= 1) {
    addFloat('提示用完啦～靠你自己了', W / 2, RACK_CARD.y - 26, '#FF6FA5');
    return;
  }
  hintUsed = 1;
  const idx = findHintCow();
  if (idx >= 0) {
    hintCow = idx;
    hintUntil = animT + 4200;
    Sound.chime();
    addFloat('提示：先拿这只牛牛', W / 2, RACK_CARD.y - 26, '#C88A2A');
    return;
  }
  addFloat('没有能拿的牛牛了…重开一局吧～', W / 2, RACK_CARD.y - 26, '#D9534F');
}

/* ================= 输入 ================= */
function onTouchStart(e) {
  const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
  if (!t) return;
  touchStart = { x: t.clientX, y: t.clientY };
}

function onTouchEnd(e) {
  if (!touchStart) return;
  const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
  const sx = touchStart.x;
  const sy = touchStart.y;
  touchStart = null;
  if (!t) return;
  if (dist2(t.clientX, t.clientY, sx, sy) > 24 * 24) return;
  handleTap(sx, sy);
}

function handleTap(x, y) {
  const settled = animT - stateAt > 380;
  startBgm(); // 首次交互后启动背景音乐（规避自动播放限制）

  if (state === ST.READY) {
    startGame();
    return;
  }
  if (state === ST.OVER) {
    if (!settled) return;
    const btns = overButtons();
    if (inRect(x, y, btns.primary)) {
      if (reviveCount >= 2) retryLevel();
      else tryAdRevive();
      return;
    }
    if (inRect(x, y, btns.secondary)) {
      retryLevel();
      return;
    }
    return;
  }
  if (state === ST.WIN) {
    if (!settled) return;
    if (level < LEVELS.length) nextLevel();
    else retryLevel();
    return;
  }

  // PLAYING
  if (pending) return;

  // 道具排：提示 / 后退 / 清色
  for (let i = 0; i < 3; i++) {
    if (inRect(x, y, powRect(i))) {
      usePower(i);
      return;
    }
  }
  if (dist2(x, y, BTN_SOUND.x, BTN_SOUND.y) <= (BTN_SOUND.r + 9) * (BTN_SOUND.r + 9)) {
    soundOn = !soundOn;
    persist('moo_snd', soundOn ? '1' : '0');
    if (soundOn) {
      startBgm();
      Sound.pick(0);
    } else {
      pauseBgm();
    }
    return;
  }
  if (dist2(x, y, BTN_RESTART.x, BTN_RESTART.y) <= (BTN_RESTART.r + 9) * (BTN_RESTART.r + 9)) {
    retryLevel();
    return;
  }
  // 先找"没被压住"的牛牛，重叠时取层最高的
  let hit = null;
  for (let i = 0; i < cattle.length; i++) {
    const c = cattle[i];
    if (c.gone || !c.free) continue;
    const rr = c.r + 3;
    if (dist2(x, y, c.x, c.y) <= rr * rr) {
      if (!hit || c.layer > hit.layer) hit = c;
    }
  }
  if (hit) {
    pickCow(hit);
    return;
  }

  // 点到被压住的：给个轻提示，不扣任何东西
  for (let i = cattle.length - 1; i >= 0; i--) {
    const c = cattle[i];
    if (c.gone) continue;
    if (dist2(x, y, c.x, c.y) <= c.r * c.r) {
      if (animT - lastBlockedAt > 600) {
        lastBlockedAt = animT;
        addFloat('被压住啦，先拿上面的', x, y - 14, 'rgba(150,110,125,0.95)');
      }
      return;
    }
  }
}

/* ================= 更新 ================= */
function update(dt) {
  animT += dt;
  if (adShowing) return; // 广告播放期间暂停游戏

  // 槽位牛牛位置缓动
  for (let i = 0; i < rack.length; i++) {
    const c = rack[i];
    const target = slotCenter(i);
    const p = clamp((animT - c.born) / 300, 0, 1);
    if (p < 1) {
      const e = easeOutCubic(p);
      c.x = c.fromX + (target.x - c.fromX) * e;
      c.y = c.fromY + (target.y - c.fromY) * e - Math.sin(Math.PI * p) * 30;
    } else {
      const k = Math.min(1, dt / 90);
      c.x += (target.x - c.x) * k;
      c.y += (target.y - c.y) * k;
    }
  }

  for (let i = hearts.length - 1; i >= 0; i--) {
    if (animT - hearts[i].born > 1100) hearts.splice(i, 1);
  }
  for (let i = floats.length - 1; i >= 0; i--) {
    if (animT - floats[i].born > 950) floats.splice(i, 1);
  }

  resolvePending();
}

/* ================= 绘制：背景与装饰 ================= */
function drawCloud(x, y, s, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath(); ctx.arc(x, y, 15 * s, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 17 * s, y + 4 * s, 11 * s, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x - 17 * s, y + 5 * s, 10 * s, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#FFF6FA');
  sky.addColorStop(0.5, '#FFEAF2');
  sky.addColorStop(1, '#FFE4E0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // 远山
  ctx.fillStyle = 'rgba(190, 230, 196, 0.5)';
  ctx.beginPath();
  ctx.ellipse(W * 0.2, H * 0.78, W * 0.62, H * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(W * 0.92, H * 0.8, W * 0.6, H * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();

  // 草地
  const grass = ctx.createLinearGradient(0, H * 0.72, 0, H);
  grass.addColorStop(0, 'rgba(178, 226, 180, 0.55)');
  grass.addColorStop(1, 'rgba(158, 216, 162, 0.75)');
  ctx.fillStyle = grass;
  ctx.fillRect(0, H * 0.72, W, H * 0.28);

  // 云朵（缓慢漂移）
  drawCloud(58 + Math.sin(animT * 0.00012) * 12, H * 0.115, 1.05, 0.85);
  drawCloud(W - 74 + Math.sin(animT * 0.00016 + 2) * 10, H * 0.155, 0.8, 0.7);
  drawCloud(W * 0.46 + Math.sin(animT * 0.0001 + 4) * 14, H * 0.075, 0.66, 0.55);

  // 底部小野花
  const flowers = [
    { x: 22, y: H - 30, c: '#FFC6DC' },
    { x: W - 24, y: H - 24, c: '#FFE3A8' },
    { x: W * 0.5 - 96, y: H - 20, c: '#CDE7FF' },
    { x: W * 0.5 + 108, y: H - 28, c: '#D6F5D9' }
  ];
  flowers.forEach(function (f) {
    ctx.fillStyle = f.c;
    for (let i = 0; i < 5; i++) {
      const a = (Math.PI * 2 * i) / 5;
      ctx.beginPath();
      ctx.arc(f.x + Math.cos(a) * 3.4, f.y + Math.sin(a) * 3.4, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#FFF1B8';
    ctx.beginPath();
    ctx.arc(f.x, f.y, 2, 0, Math.PI * 2);
    ctx.fill();
  });
}

/* ================= 绘制：奶牛 ================= */
function drawAccessory(type, r) {
  if (type.acc === 'bow') {
    const bx = -r * 0.66;
    const by = -r * 0.74;
    ctx.fillStyle = type.accColor;
    ctx.beginPath();
    ctx.ellipse(bx - r * 0.15, by, r * 0.17, r * 0.12, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(bx + r * 0.15, by, r * 0.17, r * 0.12, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx, by, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (type.acc === 'bell') {
    ctx.strokeStyle = 'rgba(122, 90, 104, 0.35)';
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, r * 0.64);
    ctx.lineTo(r * 0.42, r * 0.64);
    ctx.stroke();
    ctx.fillStyle = type.accColor;
    ctx.beginPath();
    ctx.arc(0, r * 0.72, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (type.acc === 'flower') {
    const fx = r * 0.64;
    const fy = -r * 0.68;
    ctx.fillStyle = type.accColor;
    for (let i = 0; i < 5; i++) {
      const a = (Math.PI * 2 * i) / 5;
      ctx.beginPath();
      ctx.arc(fx + Math.cos(a) * r * 0.11, fy + Math.sin(a) * r * 0.11, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#FFE9A8';
    ctx.beginPath();
    ctx.arc(fx, fy, r * 0.065, 0, Math.PI * 2);
    ctx.fill();
  } else if (type.acc === 'star') {
    ctx.fillStyle = type.accColor;
    drawStar(r * 0.62, -r * 0.72, r * 0.18, r * 0.07, 4);
  }
}

function drawCow(x, y, r, typeIdx, opt) {
  const type = COW_TYPES[typeIdx] || COW_TYPES[0];
  opt = opt || {};
  const sc = opt.scale === undefined ? 1 : opt.scale;
  const alpha = opt.alpha === undefined ? 1 : opt.alpha;
  const rot = opt.rot || 0;
  const blink = !!opt.blink;
  const happyEye = !!opt.happyEye;
  const dizzy = !!opt.dizzy;
  const simple = !!opt.simple; // 被压住的牛牛只画脸，避免耳朵牛角在堆里变成噪点

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(sc, sc);

  // 影子
  ctx.fillStyle = 'rgba(122, 90, 104, 0.12)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.98, r * 0.82, r * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!simple) {
    // 耳朵
    ctx.fillStyle = type.ear;
    ctx.beginPath();
    ctx.ellipse(-r * 0.78, -r * 0.42, r * 0.3, r * 0.22, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(r * 0.78, -r * 0.42, r * 0.3, r * 0.22, 0.5, 0, Math.PI * 2);
    ctx.fill();

    // 小角
    ctx.fillStyle = type.horn;
    ctx.beginPath();
    ctx.ellipse(-r * 0.52, -r * 0.74, r * 0.13, r * 0.17, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(r * 0.52, -r * 0.74, r * 0.13, r * 0.17, -0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // 身体
  ctx.fillStyle = type.body;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // 花斑
  ctx.fillStyle = type.patch;
  ctx.beginPath();
  ctx.ellipse(-r * 0.34, -r * 0.32, r * 0.34, r * 0.25, -0.5, 0, Math.PI * 2);
  ctx.fill();

  // 口鼻
  ctx.fillStyle = type.muzzle;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.44, r * 0.46, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(122, 90, 104, 0.55)';
  ctx.beginPath();
  ctx.arc(-r * 0.13, r * 0.42, Math.max(0.8, r * 0.045), 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(r * 0.13, r * 0.42, Math.max(0.8, r * 0.045), 0, Math.PI * 2);
  ctx.fill();

  // 眼睛
  if (simple) {
    // 被压住的牛牛不画眼睛，堆里更干净，也一眼看出"还拿不了"
  } else if (dizzy) {
    // 转圈圈 X_X 眼
    ctx.strokeStyle = '#422F38';
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.lineCap = 'round';
    [-1, 1].forEach(function (sgn) {
      const ex = sgn * r * 0.24;
      const ey = -r * 0.04;
      const s2 = r * 0.1;
      ctx.beginPath();
      ctx.moveTo(ex - s2, ey - s2);
      ctx.lineTo(ex + s2, ey + s2);
      ctx.moveTo(ex + s2, ey - s2);
      ctx.lineTo(ex - s2, ey + s2);
      ctx.stroke();
    });
  } else if (happyEye) {
    // 开心的弯弯眼 ^ ^
    ctx.strokeStyle = '#422F38';
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-r * 0.24, -r * 0.02, r * 0.12, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 0.24, -r * 0.02, r * 0.12, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else if (blink) {
    ctx.strokeStyle = '#4E3B44';
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, -r * 0.02);
    ctx.lineTo(-r * 0.15, -r * 0.02);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r * 0.15, -r * 0.02);
    ctx.lineTo(r * 0.35, -r * 0.02);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#422F38';
    ctx.beginPath();
    ctx.arc(-r * 0.24, -r * 0.04, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(r * 0.24, -r * 0.04, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(-r * 0.21, -r * 0.08, r * 0.035, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(r * 0.27, -r * 0.08, r * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }

  // 腮红
  ctx.fillStyle = 'rgba(255, 143, 175, 0.45)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.52, r * 0.22, r * 0.14, r * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(r * 0.52, r * 0.22, r * 0.14, r * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!simple) drawAccessory(type, r);

  ctx.restore();
}

function cowBlink(seed) {
  return (animT * 0.001 + seed) % 4.2 < 0.14;
}

/* ================= 绘制：HUD ================= */
function drawIconCircle(b) {
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(226, 167, 190, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.stroke();
}

function drawHud() {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = 'rgba(122, 90, 104, 0.55)';
  ctx.font = '10px ' + FONT;
  ctx.fillText('回家', 20, HUD_TOP + 10);
  ctx.fillStyle = '#5B4A52';
  ctx.font = 'bold 20px ' + FONT;
  ctx.fillText(home + '/' + total, 20, HUD_TOP + 33);

  ctx.fillStyle = 'rgba(122, 90, 104, 0.55)';
  ctx.font = '10px ' + FONT;
  ctx.fillText('得分', 118, HUD_TOP + 10);
  ctx.fillStyle = '#5B4A52';
  ctx.font = 'bold 18px ' + FONT;
  ctx.fillText(String(score), 118, HUD_TOP + 32);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(122, 90, 104, 0.5)';
  ctx.font = '11px ' + FONT;
  ctx.fillText('第 ' + level + ' 关', STACK_CARD.x + STACK_CARD.w - 14, STACK_CARD.y + 22);
  ctx.textAlign = 'left';

  // 声音开关
  drawIconCircle(BTN_SOUND);
  ctx.strokeStyle = '#B97A93';
  ctx.fillStyle = '#B97A93';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(BTN_SOUND.x - 6, BTN_SOUND.y - 3);
  ctx.lineTo(BTN_SOUND.x - 2, BTN_SOUND.y - 3);
  ctx.lineTo(BTN_SOUND.x + 2.5, BTN_SOUND.y - 7);
  ctx.lineTo(BTN_SOUND.x + 2.5, BTN_SOUND.y + 7);
  ctx.lineTo(BTN_SOUND.x - 2, BTN_SOUND.y + 3);
  ctx.lineTo(BTN_SOUND.x - 6, BTN_SOUND.y + 3);
  ctx.closePath();
  ctx.fill();
  if (soundOn) {
    ctx.beginPath();
    ctx.arc(BTN_SOUND.x + 4, BTN_SOUND.y, 5.5, -0.8, 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(BTN_SOUND.x + 4.5, BTN_SOUND.y, 9, -0.7, 0.7);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#D67C90';
    ctx.beginPath();
    ctx.moveTo(BTN_SOUND.x + 4, BTN_SOUND.y - 5);
    ctx.lineTo(BTN_SOUND.x + 12, BTN_SOUND.y + 5);
    ctx.moveTo(BTN_SOUND.x + 12, BTN_SOUND.y - 5);
    ctx.lineTo(BTN_SOUND.x + 4, BTN_SOUND.y + 5);
    ctx.stroke();
  }

  // 重新开始
  drawIconCircle(BTN_RESTART);
  ctx.strokeStyle = '#B97A93';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(BTN_RESTART.x, BTN_RESTART.y, 7, -0.6, Math.PI * 1.45);
  ctx.stroke();
  ctx.fillStyle = '#B97A93';
  ctx.beginPath();
  ctx.moveTo(BTN_RESTART.x + 7.6, BTN_RESTART.y - 7.4);
  ctx.lineTo(BTN_RESTART.x + 2.2, BTN_RESTART.y - 6.4);
  ctx.lineTo(BTN_RESTART.x + 7.2, BTN_RESTART.y - 1.6);
  ctx.closePath();
  ctx.fill();
}

/* ================= 绘制：道具排（提示 / 后退 / 清色） ================= */
function powEnabled(i) {
  if (state !== ST.PLAYING || pending) return false;
  if (i === 0) return hintUsed < 1;
  if (i === 1) return !!undoSnap;
  return rack.length > 0;
}

function drawPowerRow() {
  const labels = ['提示', '后退', '清色'];
  for (let i = 0; i < 3; i++) {
    const r = powRect(i);
    const on = powEnabled(i);
    roundRectPath(ctx, r.x, r.y, r.w, r.h, r.h / 2);
    ctx.fillStyle = on ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.5)';
    ctx.fill();
    ctx.strokeStyle = on ? 'rgba(224, 164, 188, 0.9)' : 'rgba(224, 164, 188, 0.32)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const cxx = r.x + 14;
    const cyy = r.y + r.h / 2;
    ctx.lineWidth = 1.5;
    if (i === 0) {
      // 小灯泡
      ctx.fillStyle = on ? '#F2C14E' : 'rgba(242, 193, 78, 0.35)';
      ctx.strokeStyle = on ? '#B9788F' : 'rgba(185, 120, 143, 0.4)';
      ctx.beginPath();
      ctx.arc(cxx, cyy - 1.6, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cxx - 2.6, cyy + 4);
      ctx.lineTo(cxx + 2.6, cyy + 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cxx - 1.8, cyy + 6.4);
      ctx.lineTo(cxx + 1.8, cyy + 6.4);
      ctx.stroke();
    } else if (i === 1) {
      // 后退箭头
      ctx.strokeStyle = on ? '#B9788F' : 'rgba(185, 120, 143, 0.4)';
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.arc(cxx, cyy, 5, -0.5, Math.PI * 1.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cxx - 5.6, cyy - 5.4);
      ctx.lineTo(cxx - 1.2, cyy - 4.6);
      ctx.lineTo(cxx - 4.8, cyy - 0.8);
      ctx.closePath();
      ctx.fill();
    } else {
      // 三个色点 + 一道斜杠
      ctx.fillStyle = on ? '#C9A0B4' : 'rgba(201, 160, 180, 0.4)';
      ctx.beginPath(); ctx.arc(cxx - 3.2, cyy + 1.8, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cxx + 1, cyy - 2.8, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cxx + 3.6, cyy + 2.6, 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = on ? '#D9534F' : 'rgba(217, 83, 79, 0.35)';
      ctx.beginPath();
      ctx.moveTo(cxx - 5.2, cyy - 5.6);
      ctx.lineTo(cxx + 5.2, cyy + 5.6);
      ctx.stroke();
    }

    ctx.font = '11px ' + FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = on ? '#7A5A68' : 'rgba(122, 90, 104, 0.45)';
    ctx.fillText(labels[i], r.x + 24, cyy + 0.5);

    // 需要看广告的给个小播放标
    if (i > 0 && AD_UNIT_ID) {
      ctx.fillStyle = on ? 'rgba(242, 161, 78, 0.95)' : 'rgba(242, 161, 78, 0.35)';
      const tx = r.x + r.w - 9;
      ctx.beginPath();
      ctx.moveTo(tx - 2.6, cyy - 3.6);
      ctx.lineTo(tx + 2.6, cyy);
      ctx.lineTo(tx - 2.6, cyy + 3.6);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.textAlign = 'left';
}

function usePower(i) {
  if (!powEnabled(i)) {
    if (i === 0) useHint();
    else if (i === 1) addFloat('还没有可以后退的步骤', W / 2, RACK_CARD.y - 26, '#C88A2A');
    else addFloat('槽位里还没有牛牛', W / 2, RACK_CARD.y - 26, '#C88A2A');
    return;
  }
  if (i === 0) {
    useHint();
    return;
  }
  // 后退 / 清色都必须看完激励视频才发放
  const kind = i === 1 ? 'undo' : 'color';
  if (!AD_UNIT_ID) {
    toast('广告位还没开通，暂时用不了');
    return;
  }
  if (!T || !T.createRewardedVideoAd) {
    toast('当前环境不支持广告');
    return;
  }
  requestAd(kind);
}

/* ================= 绘制：卡片 / 草垛 / 槽位 ================= */
function drawCard(rect, radius) {
  ctx.save();
  ctx.shadowColor = 'rgba(180, 120, 145, 0.18)';
  ctx.shadowBlur = 14;
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, radius || 20);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.fill();
  ctx.restore();
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, radius || 20);
  ctx.strokeStyle = 'rgba(226, 167, 190, 0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawHerd() {
  const canPick = state === ST.PLAYING && !pending;

  // 草甸底座
  if (herdBase) {
    ctx.save();
    ctx.fillStyle = 'rgba(163, 220, 167, 0.45)';
    ctx.beginPath();
    ctx.ellipse(herdBase.x, herdBase.y, herdBase.rx, herdBase.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 严格按层号从最底层往上画，上层才会压住下层
  let maxLayer = 0;
  for (let i = 0; i < cattle.length; i++) if (cattle[i].layer > maxLayer) maxLayer = cattle[i].layer;

  for (let L = 0; L <= maxLayer; L++) {
  for (let i = 0; i < cattle.length; i++) {
    const c = cattle[i];
    if (c.gone || c.layer !== L) continue;

    const bob = c.free ? Math.sin(animT / 520 + i * 0.9) * 1.6 : 0;
    const cy2 = c.y + bob;

    if (c.free) {
      // 能拿的：脚下垫一张白色圆片 + 投影，像一张"浮起来"的牌
      ctx.beginPath();
      ctx.arc(c.x, cy2 + 4, c.r + 7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(126, 88, 108, 0.22)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(c.x, cy2, c.r + 6, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 214, 120, 0.95)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    } else {
      // 被压住的：先铺一层浅底，再盖白纱褪色，和能拿的拉开明暗
      ctx.beginPath();
      ctx.arc(c.x, cy2 + 2.5, c.r + 3.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(120, 86, 102, 0.12)';
      ctx.fill();
    }

    drawCow(c.x, cy2, c.r, c.type, {
      alpha: 1,
      simple: !c.free,
      blink: c.free && cowBlink(i * 1.3)
    });

    if (!c.free) {
      // 被压住的：压一层冷调暗纱，跟"白底托起来的"能拿牛牛形成强对比
      ctx.beginPath();
      ctx.arc(c.x, cy2, c.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(46, 42, 86, 0.22)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(70, 58, 104, 0.40)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  }

  // 可拿的牛牛给一圈光，避免玩家分不清哪只能点
  if (canPick) {
    const pulse = 0.5 + Math.sin(animT / 380) * 0.18;
    for (let i = 0; i < cattle.length; i++) {
      const c = cattle[i];
      if (c.gone || !c.free) continue;
      const bob = Math.sin(animT / 520 + i * 0.9) * 1.6;
      // 外圈柔光
      ctx.beginPath();
      ctx.arc(c.x, c.y + bob, c.r + 7, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 226, 140, ' + (pulse * 0.5).toFixed(2) + ')';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c.x, c.y + bob, c.r + 3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 240, 170, ' + pulse.toFixed(2) + ')';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }
}

function drawRack() {
  // 小标签：实时显示槽位占用
  const leftSlots = rackSlots - rack.length;
  const danger = state === ST.PLAYING && !pending && leftSlots <= 1;
  ctx.fillStyle = danger ? 'rgba(214, 76, 76, 0.9)' : 'rgba(122, 90, 104, 0.45)';
  ctx.font = '10px ' + FONT;
  ctx.textAlign = 'left';
  ctx.fillText(
    '牛牛槽位 ' + rack.length + '/' + rackSlots + (danger ? ' · 快满了！' : ''),
    RACK_CARD.x + 4, RACK_CARD.y - 8
  );

  drawCard(RACK_CARD, 22);

  // 濒满时红色脉冲警示
  if (danger) {
    roundRectPath(ctx, RACK_CARD.x, RACK_CARD.y, RACK_CARD.w, RACK_CARD.h, 22);
    ctx.strokeStyle = 'rgba(222, 84, 84, ' + (0.4 + 0.35 * Math.abs(Math.sin(animT / 260))).toFixed(2) + ')';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  const ss = slotSize();
  for (let i = 0; i < rackSlots; i++) {
    const c = slotCenter(i);
    const occupied = i < rack.length;
    roundRectPath(ctx, c.x - ss / 2, c.y - ss / 2, ss, ss, 14);
    ctx.fillStyle = occupied ? 'rgba(255, 255, 255, 0.9)' : 'rgba(255, 255, 255, 0.5)';
    ctx.fill();
    if (!occupied) {
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(226, 167, 190, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  const rr = rackRadius();
  const popcorn = state === ST.OVER && overAt > 0 && animT - overAt < 900;
  for (let i = 0; i < rack.length; i++) {
    const c = rack[i];
    let rot = 0;
    let scale = 1;
    let dx = 0;
    let dy = 0;
    let happy = false;
    let dizzy = false;

    if (c.role && celebration) {
      // 情侣牛牛亲亲动画
      const p = clamp((animT - celebration.at) / 900, 0, 1);
      if (c.role === 'kissL' || c.role === 'kissR') {
        const dir = c.role === 'kissL' ? 1 : -1;
        dx += dir * Math.sin(Math.PI * Math.min(1, p * 1.1)) * 14;
        rot = dir * 0.24 * Math.min(1, p * 1.5);
        scale = 1 + Math.sin(Math.PI * p) * 0.06;
        happy = p > 0.3;
      } else {
        dy -= Math.abs(Math.sin(p * Math.PI * 2)) * 9 * (1 - p * 0.4);
        rot = Math.sin(p * Math.PI * 4) * 0.06;
        happy = true;
      }
    } else if (c.wiggle) {
      rot = Math.sin(animT * 0.03 + i) * 0.16;
      scale = 1 + Math.sin(animT * 0.03) * 0.06;
    }

    if (popcorn) {
      // “挤爆”瞬间：槽位里的牛牛像爆米花一样弹飞、转圈、晕眼
      const t = (animT - overAt) / 900;
      const hop = Math.sin(Math.min(1, t * 2.4) * Math.PI);
      dy -= hop * (24 + i * 7);
      rot += (i % 2 === 0 ? 1 : -1) * t * 5.5;
      scale = 1 + Math.sin(t * 20 + i) * 0.1;
      dizzy = animT - overAt > 260;
    }

    drawCow(c.x + dx, c.y + dy, rr, c.type, {
      scale: scale,
      rot: rot,
      happyEye: happy,
      dizzy: dizzy,
      blink: !happy && !dizzy && cowBlink(i * 1.3 + 2)
    });
  }
}

function heartPath(cx, cy, s) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.92);
  ctx.bezierCurveTo(cx - s * 1.45, cy - s * 0.18, cx - s * 0.72, cy - s * 1.12, cx, cy - s * 0.4);
  ctx.bezierCurveTo(cx + s * 0.72, cy - s * 1.12, cx + s * 1.45, cy - s * 0.18, cx, cy + s * 0.92);
  ctx.closePath();
}

function drawKissMark(cx, cy, sc) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sc, sc);
  ctx.fillStyle = '#FF7EAE';
  // 上唇
  ctx.beginPath();
  ctx.ellipse(0, -2.2, 5.4, 2.6, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  // 下唇
  ctx.beginPath();
  ctx.ellipse(0, 1.8, 5.4, 2.4, 0, 0, Math.PI);
  ctx.fill();
  ctx.restore();
}

function drawCelebration() {
  if (!celebration) return;
  const p = clamp((animT - celebration.at) / 900, 0, 1);
  if (p <= 0.3) return;

  const c1 = celebration.cows[0];
  const c2 = celebration.cows[1];
  const mx = (c1.x + c2.x) / 2;
  const cy = RACK_CARD.y + RACK_CARD.h / 2;
  const q = clamp((p - 0.3) / 0.65, 0, 1);

  // 亲亲印记
  if (q > 0.2) {
    drawKissMark(mx, cy - 14, 0.9 + q * 0.3);
  }

  // 冒爱心
  const s = 9 + easeOutCubic(q) * 10;
  const hy = cy - 40 - q * 20;
  ctx.save();
  ctx.globalAlpha = 1 - q * 0.3;
  heartPath(mx, hy, s);
  ctx.fillStyle = '#FF6FA5';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();
  heartPath(mx - 24 - q * 10, hy + 10 - q * 6, 5.5);
  ctx.fillStyle = 'rgba(255, 157, 190, 0.9)';
  ctx.fill();
  heartPath(mx + 25 + q * 10, hy + 8 - q * 4, 4.5);
  ctx.fill();
  ctx.restore();
}

/* ================= 绘制：牛棚与陪伴 NPC ================= */
function drawBarn() {
  const x = BARN_POS.x;
  const y = BARN_POS.y;
  const w = 56;
  const h = 38;

  // 影子
  ctx.fillStyle = 'rgba(122, 90, 104, 0.1)';
  ctx.beginPath();
  ctx.ellipse(x, y + h * 0.52, w * 0.52, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // 房体
  roundRectPath(ctx, x - w / 2, y - h / 2 + 6, w, h, 7);
  ctx.fillStyle = '#F8CDCB';
  ctx.fill();

  // 屋顶
  ctx.fillStyle = '#D98A8A';
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 5, y - h / 2 + 8);
  ctx.lineTo(x, y - h / 2 - 12);
  ctx.lineTo(x + w / 2 + 5, y - h / 2 + 8);
  ctx.closePath();
  ctx.fill();

  // 门
  roundRectPath(ctx, x - 10, y + 2, 20, h / 2 + 4, 8);
  ctx.fillStyle = '#FFF4E8';
  ctx.fill();

  // 爱心窗
  ctx.fillStyle = '#FF9FBE';
  const hx = x + 16;
  const hy = y - 4;
  ctx.beginPath();
  ctx.arc(hx - 3, hy, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(hx + 3, hy, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(hx - 6.4, hy + 1.6);
  ctx.lineTo(hx, hy + 8);
  ctx.lineTo(hx + 6.4, hy + 1.6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(122, 90, 104, 0.45)';
  ctx.font = '10px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillText('牛棚', x, y + h / 2 + 18);
  ctx.textAlign = 'left';
}

function drawNpc() {
  const bob = Math.sin(animT / 520) * 2;
  const x = NPC_POS.x;
  const y = NPC_POS.y + bob;

  // 影子
  ctx.fillStyle = 'rgba(122, 90, 104, 0.1)';
  ctx.beginPath();
  ctx.ellipse(x, y + 24, 20, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 毛团边
  ctx.fillStyle = '#FFE9C4';
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * 2 * i) / 8;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * 19, y + Math.sin(a) * 19, 6.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // 身体
  ctx.fillStyle = '#FFF3DA';
  ctx.beginPath();
  ctx.arc(x, y, 21, 0, Math.PI * 2);
  ctx.fill();

  // 叶芽
  ctx.strokeStyle = '#7CC58B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 1, y - 20);
  ctx.quadraticCurveTo(x + 2, y - 30, x + 10, y - 33);
  ctx.stroke();
  ctx.fillStyle = '#8ED69B';
  ctx.beginPath();
  ctx.ellipse(x + 13, y - 34, 7, 4.6, -0.5, 0, Math.PI * 2);
  ctx.fill();

  // 眼睛
  const blink = cowBlink(0.6);
  if (blink) {
    ctx.strokeStyle = '#5B4A52';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - 9, y - 2);
    ctx.lineTo(x - 3, y - 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 3, y - 2);
    ctx.lineTo(x + 9, y - 2);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#4E3B44';
    ctx.beginPath();
    ctx.arc(x - 6, y - 2, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 6, y - 2, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(x - 5, y - 3, 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 7, y - 3, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // 腮红与嘴
  ctx.fillStyle = 'rgba(255, 143, 175, 0.42)';
  ctx.beginPath();
  ctx.ellipse(x - 12, y + 6, 4, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x + 12, y + 6, 4, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#B98596';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(x, y + 5, 3, 0.25 * Math.PI, 0.75 * Math.PI);
  ctx.stroke();
}

function npcLine() {
  if (state === ST.WIN) return '全部到家啦！好耶～';
  if (state === ST.OVER) return '再想想顺序吧～';
  if (state === ST.READY) return '我们一起送牛牛回家吧！';
  if (pending && pending.type === 'clear') return '回家啦～';
  if (rack.length >= 4) return '槽位快满啦！';
  if (rack.length >= 2) return '凑齐 3 只同款试试～';
  return '顺序选对哦～';
}

function drawBubble() {
  const text = npcLine();
  ctx.font = '11px ' + FONT;
  const tw = ctx.measureText(text).width;
  const w = tw + 22;
  const h = 28;
  let x = NPC_POS.x + 26;
  let y = NPC_POS.y - 58 + Math.sin(animT / 520) * 2;
  if (x + w > W - 10) x = W - 10 - w;

  roundRectPath(ctx, x, y, w, h, 13);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(226, 167, 190, 0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 尾巴
  ctx.beginPath();
  ctx.moveTo(x + 14, y + h - 1);
  ctx.lineTo(x + 8, y + h + 7);
  ctx.lineTo(x + 22, y + h - 1);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fill();

  ctx.fillStyle = '#7A5A68';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

/* ================= 绘制：特效与浮字 ================= */
function drawHearts() {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < hearts.length; i++) {
    const hp = hearts[i];
    const k = clamp((animT - hp.born) / 1100, 0, 1);
    const x = hp.x + hp.vx * k;
    const y = hp.y + hp.vy * k;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.translate(x, y);
    ctx.rotate(hp.rot * k);
    ctx.fillStyle = '#FF7EAE';
    ctx.font = 'bold ' + hp.size.toFixed(0) + 'px ' + FONT;
    ctx.fillText('♥', 0, 0);
    ctx.restore();
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function drawFloats() {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < floats.length; i++) {
    const f = floats[i];
    const k = clamp((animT - f.born) / 950, 0, 1);
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = f.color;
    ctx.font = 'bold 14px ' + FONT;
    ctx.fillText(f.text, f.x, f.y - k * 30);
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

/* ================= 绘制：覆盖层 ================= */
function drawPillButton(x, y, w, h, text, colors) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, colors[0]);
  g.addColorStop(1, colors[1]);
  ctx.save();
  ctx.shadowColor = 'rgba(255, 126, 182, 0.35)';
  ctx.shadowBlur = 16;
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 17px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function starsText(n) {
  let s = '';
  for (let i = 0; i < 5; i++) s += i < n ? '★' : '☆';
  return s;
}

// 结算星级：无广告 + 从没濒临满槽 = 3 星
function winStars() {
  if (reviveCount > 0) return 1;
  if (dangerCount === 0) return 3;
  return 2;
}

function drawRuleRow(cx, y, icon, text) {
  ctx.fillStyle = 'rgba(255, 240, 246, 0.95)';
  ctx.beginPath();
  ctx.arc(cx, y - 4, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#E5679E';
  ctx.font = 'bold 12px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(icon, cx, y - 3.5);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#7A5A68';
  ctx.font = '12px ' + FONT;
  ctx.fillText(text, cx + 17, y);
}

function levelTag() {
  const cfg = LEVELS[clamp(level, 1, LEVELS.length) - 1];
  return '第 ' + level + ' 关 · ' + (cfg.label || '轻松热身');
}

function drawOverlay() {
  if (state === ST.PLAYING) return;
  // “挤爆”漫画特效期间先不弹面板
  if (state === ST.OVER && overAt > 0 && animT - overAt < 1150) return;

  ctx.fillStyle = 'rgba(90, 60, 75, 0.38)';
  ctx.fillRect(0, 0, W, H);

  const cy = STACK_CARD.y + STACK_CARD.h * 0.42;
  const cfg = LEVELS[clamp(level, 1, LEVELS.length) - 1];

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  if (state === ST.READY) {
    // 标题
    ctx.fillStyle = '#E5679E';
    ctx.font = 'bold 30px ' + FONT;
    ctx.fillText('哞哞回家路', W / 2, cy - 122);

    // slogan 胶囊
    ctx.font = '12px ' + FONT;
    const sw = ctx.measureText('顺序选对，送牛牛回家').width + 26;
    roundRectPath(ctx, W / 2 - sw / 2, cy - 108, sw, 24, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.fill();
    ctx.fillStyle = '#C75D90';
    ctx.textBaseline = 'middle';
    ctx.fillText('顺序选对，送牛牛回家', W / 2, cy - 95.5);
    ctx.textBaseline = 'alphabetic';

    // 醒目的白色玩法面板
    const panelX = 30;
    const panelW = W - 60;
    const panelY = cy - 72;
    const panelH = 178;
    ctx.save();
    ctx.shadowColor = 'rgba(180, 120, 145, 0.25)';
    ctx.shadowBlur = 18;
    roundRectPath(ctx, panelX, panelY, panelW, panelH, 18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
    ctx.fill();
    ctx.restore();
    roundRectPath(ctx, panelX, panelY, panelW, panelH, 18);
    ctx.strokeStyle = 'rgba(226, 167, 190, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#E5679E';
    ctx.font = 'bold 13px ' + FONT;
    ctx.fillText('怎么玩', panelX + 16, panelY + 24);

    drawRuleRow(panelX + 22, panelY + 52, '①', '只能拿最上面露出来的牛 · 顺序决定解法');
    drawRuleRow(panelX + 22, panelY + 82, '②', '同色 3 只凑齐 → 自动送回家');
    drawRuleRow(panelX + 22, panelY + 112, '③', '槽位塞满会失败 · 可看视频扩容或用道具');

    // 难度提示条（羊了个羊式坦白）
    roundRectPath(ctx, panelX + 10, panelY + 132, panelW - 20, 30, 15);
    ctx.fillStyle = 'rgba(255, 226, 122, 0.65)';
    ctx.fill();
    ctx.fillStyle = '#9A6B24';
    ctx.font = 'bold 11px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚠ 前两关轻松热身 · 第 3 关起难度增加', W / 2, panelY + 147.5);
    ctx.textBaseline = 'alphabetic';

    drawPillButton(W / 2 - 95, panelY + panelH + 18, 190, 52, '开始烧脑', ['#FFB6D3', '#FF7EB6']);

    ctx.fillStyle = 'rgba(122, 90, 104, 0.55)';
    ctx.font = '11px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(levelTag(), W / 2, panelY + panelH + 96);
  } else if (state === ST.OVER) {
    ctx.fillStyle = 'rgba(122, 90, 104, 0.55)';
    ctx.font = '12px ' + FONT;
    ctx.fillText(levelTag(), W / 2, cy - 88);

    ctx.fillStyle = '#D96B78';
    ctx.font = 'bold 28px ' + FONT;
    ctx.fillText('槽位挤满啦…', W / 2, cy - 40);

    ctx.fillStyle = '#7A5A68';
    ctx.font = '14px ' + FONT;
    ctx.fillText('已经有 ' + home + '/' + total + ' 只牛牛回家了', W / 2, cy - 6);
    ctx.font = '12px ' + FONT;
    ctx.fillText('顺序错会卡死，这就是烧脑的地方', W / 2, cy + 18);

    const btns = overButtons();
    drawPillButton(
      btns.primary.x, btns.primary.y, btns.primary.w, btns.primary.h,
      reviveCount >= 2 ? '再来一局' : '▶ 看个视频 · 槽位 +2',
      ['#FFB6D3', '#FF7EB6']
    );
    roundRectPath(ctx, btns.secondary.x, btns.secondary.y, btns.secondary.w, btns.secondary.h, btns.secondary.h / 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(226, 167, 190, 0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#B97A93';
    ctx.font = 'bold 13px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('先不扩容 · 重新开始', btns.secondary.x + btns.secondary.w / 2, btns.secondary.y + btns.secondary.h / 2 + 0.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = 'rgba(122, 90, 104, 0.4)';
    ctx.font = '11px ' + FONT;
    ctx.textAlign = 'center';
    const note = reviveCount >= 2
      ? '本局扩容次数已用完'
      : (AD_UNIT_ID ? '扩容是可选福利 · 不看不影响慢慢钻研' : '广告位待开通，可在开放平台创建后填入');
    ctx.fillText(note, W / 2, cy + 176);
  } else if (state === ST.WIN) {
    ctx.fillStyle = 'rgba(122, 90, 104, 0.55)';
    ctx.font = '12px ' + FONT;
    ctx.fillText(levelTag(), W / 2, cy - 88);

    ctx.fillStyle = '#E5679E';
    ctx.font = 'bold 28px ' + FONT;
    ctx.fillText('全部到家啦！', W / 2, cy - 44);

    // 通关星级
    ctx.fillStyle = '#F2B33D';
    ctx.font = 'bold 22px ' + FONT;
    ctx.fillText(starsText(winStars()), W / 2, cy - 8);

    // 夸夸玩家
    const stars = winStars();
    const praise = stars === 3
      ? '太厉害了！你找到了正确顺序！'
      : (stars === 2 ? '顺序掌握得不错，稳稳通关～' : '惊险通关！下次试试一步不错～');
    ctx.fillStyle = '#C75D90';
    ctx.font = 'bold 14px ' + FONT;
    ctx.fillText(praise, W / 2, cy + 18);

    ctx.fillStyle = '#7A5A68';
    ctx.font = '12px ' + FONT;
    ctx.fillText('送回家 ' + total + ' 只 · 本局得分 ' + score, W / 2, cy + 40);

    drawPillButton(
      W / 2 - 95, cy + 62, 190, 54,
      level < LEVELS.length ? '下一关' : '再来一局',
      ['#FFB6D3', '#FF7EB6']
    );

    ctx.fillStyle = 'rgba(122, 90, 104, 0.4)';
    ctx.font = '11px ' + FONT;
    ctx.fillText('点击屏幕任意位置继续', W / 2, cy + 140);
  }
  ctx.textAlign = 'left';
}

/* ================= 绘制：主渲染 ================= */
function drawOverFx() {
  if (state !== ST.OVER || !overAt) return;
  const t = animT - overAt;
  if (t > 1150) return;
  const p = clamp(t / 1150, 0, 1);
  const cx = W / 2;
  const cy = RACK_CARD.y + RACK_CARD.h / 2;

  ctx.save();
  // 漫画放射线
  const rays = 18;
  for (let i = 0; i < rays; i++) {
    const a = (Math.PI * 2 * i) / rays + p * 0.7;
    const inner = 26 + p * 92;
    const outer = inner + 50;
    ctx.strokeStyle = 'rgba(' + (i % 2 === 0 ? '255, 196, 64' : '255, 126, 182') + ',' + (0.6 * (1 - p)).toFixed(2) + ')';
    ctx.lineWidth = 5 * (1 - p) + 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner * 0.55);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer * 0.55);
    ctx.stroke();
  }

  // “挤爆啦!!”漫画大字
  const s = 1 + Math.sin(Math.PI * Math.min(1, p * 1.6)) * 0.35;
  ctx.translate(cx, RACK_CARD.y - 34 - Math.sin(p * Math.PI) * 10);
  ctx.rotate(-0.06 + Math.sin(p * 14) * 0.02);
  ctx.scale(s, s);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px ' + FONT;
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#FFFFFF';
  ctx.strokeText('挤爆啦!!', 0, 0);
  ctx.fillStyle = '#FF5D7E';
  ctx.fillText('挤爆啦!!', 0, 0);
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function render() {
  const shaking = state === ST.OVER && overAt > 0 && animT - overAt < 650;
  if (shaking) {
    ctx.save();
    const k = 6 * (1 - (animT - overAt) / 650);
    ctx.translate((Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
  }
  drawBackground();
  drawCard(STACK_CARD, 24);
  drawHerd();
  drawPowerRow();
  drawHintHighlight();
  drawRack();
  drawCelebration();
  drawBarn();
  drawNpc();
  drawBubble();
  drawHearts();
  drawFloats();
  drawHud();
  drawOverFx();
  drawOverlay();
  if (shaking) ctx.restore();

  // 底部提示：动态策略文案
  if (state === ST.PLAYING) {
    const left = rackSlots - rack.length;
    let txt = '每一步都会影响后续 · 先想清楚再点';
    let color = 'rgba(122, 90, 104, 0.42)';
    if (pending) {
      txt = '同色 3 只凑齐就回家～';
    } else if (left <= 1) {
      txt = '⚠ 只剩 ' + Math.max(0, left) + ' 个空位，再错一步就挤满！';
      color = 'rgba(210, 80, 80, 0.85)';
    }
    ctx.fillStyle = color;
    ctx.font = '10px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(txt, W / 2, H - 14);
    ctx.textAlign = 'left';
  }
}

/* ================= 绘制：提示高亮 ================= */
function drawHintHighlight() {
  if (hintCow < 0 || animT > hintUntil) return;
  const p = cattle[hintCow];
  if (!p || p.gone) return;
  const pulse = 0.5 + Math.sin(animT / 160) * 0.35;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 197, 66, ' + (0.5 + pulse * 0.45).toFixed(2) + ')';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r + 9 + pulse * 3, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#D89A2B';
  ctx.font = 'bold 12px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('先拿这只', p.x, p.y - p.r - 18);

  ctx.fillStyle = '#F2B33D';
  ctx.beginPath();
  ctx.moveTo(p.x - 5, p.y - p.r - 14);
  ctx.lineTo(p.x + 5, p.y - p.r - 14);
  ctx.lineTo(p.x, p.y - p.r - 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.textAlign = 'left';
}

/* ================= 主循环 ================= */
const raf = typeof requestAnimationFrame === 'function'
  ? requestAnimationFrame
  : function (cb) { return setTimeout(function () { cb(Date.now()); }, 16); };

function frame(ts) {
  if (!lastTs) lastTs = ts;
  const dt = Math.min(120, ts - lastTs);
  lastTs = ts;
  update(dt);
  render();
  raf(frame);
}

/* ================= 事件绑定与启动 ================= */
if (T) {
  if (T.onTouchStart) T.onTouchStart(onTouchStart);
  if (T.onTouchEnd) T.onTouchEnd(onTouchEnd);
  if (T.onHide) T.onHide(function () { pauseBgm(); });
  if (T.onShow) T.onShow(function () { if (soundOn) startBgm(); });
}

buildLevel(level);
setState(ST.READY);
raf(frame);

/* ================= 调试探针（供自动化验证读取运行状态） ================= */
function mooDebugState() {
  return {
    state: state,
    level: level,
    levels: LEVELS.length,
    slotsPerLevel: LEVELS.map(function (l) { return l.slots; }),
    layouts: LEVELS.map(function (l) {
      return { cols: l.cols, rows: l.rows, layers: l.layers, types: l.types };
    }),
    unlocked: unlocked,
    home: home,
    total: total,
    score: score,
    steps: steps,
    slots: rackSlots,
    revives: reviveCount,
    undoReady: !!undoSnap,
    powOn: [powEnabled(0), powEnabled(1), powEnabled(2)],
    powRect: [powRect(0), powRect(1), powRect(2)],
    adUnit: !!AD_UNIT_ID,
    adShowing: adShowing,
    celebrating: !!celebration,
    hintUsed: hintUsed,
    hintPile: hintCow,
    hintActive: hintCow >= 0 && animT <= hintUntil,
    dangerCount: dangerCount,
    audio: {
      sfx: Object.keys(sfxPool),
      bgm: !!bgmAudio,
      bgmPlaying: bgmState()
    },
    rack: rack.map(function (c) { return c.type; }),
    pending: pending ? pending.type : null,
    piles: (function () {
      const free = [];
      const byLayer = {};
      let remaining = 0;
      let coveredAt = null;
      for (let i = 0; i < cattle.length; i++) {
        const c = cattle[i];
        if (c.gone) continue;
        remaining++;
        byLayer[c.layer] = (byLayer[c.layer] || 0) + 1;
        if (c.free) {
          free.push({ x: Math.round(c.x), y: Math.round(c.y), r: c.r, type: c.type, layer: c.layer, rank: c.rank });
        } else if (!coveredAt) {
          coveredAt = { x: Math.round(c.x), y: Math.round(c.y) };
        }
      }
      return { total: cattle.length, remaining: remaining, free: free, layers: byLayer, coveredAt: coveredAt };
    })(),
    w: W,
    h: H,
    safeTop: SAFE_TOP,
    sound: soundOn,
    best: recordBest
  };
}
if (typeof globalThis !== 'undefined') globalThis.__mooDebug = mooDebugState;
if (T) {
  T.__mooDebug = mooDebugState;
  T.__mooAdReward = reviveSlot; // QA 钩子：模拟"广告看完"发放扩容（仅调试用）
  T.__mooSetLevel = function (n) { // QA 钩子：直接跳到指定关卡（仅调试用）
    level = clamp(n | 0, 1, LEVELS.length);
    buildLevel(level);
    setState(ST.PLAYING);
  };
  // QA 钩子：模拟"广告看完"发放指定道具奖励（仅调试用）
  T.__mooGrant = function (kind) { grantAdReward(kind); };
  // QA 钩子：不渲染的快速对局模拟，用于实测每关通过率
  T.__mooSim = {
    build: function (n) {
      level = clamp(n | 0, 1, LEVELS.length);
      buildLevel(level);
      setState(ST.PLAYING);
    },
    free: function () {
      const out = [];
      for (let i = 0; i < cattle.length; i++) {
        const c = cattle[i];
        if (!c.gone && c.free) out.push(c);
      }
      return out;
    },
    rack: function () { return rack.map(function (c) { return c.type; }); },
    slots: function () { return rackSlots; },
    state: function () { return state; },
    pending: function () { return !!pending; },
    home: function () { return home; },
    total: function () { return total; },
    pick: function (c) { pickCow(c); },
    settle: function () { animT += 6000; resolvePending(); }
  };
}
