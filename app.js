/**
 * 星屑の観測者
 * ゲームロジック & 演出スクリプト
 */

// 画面に出す版（version.json・index.html の ?v= とそろえる）
const APP_VERSION = "1.16";

// --- 1. ゲームの初期データ定義 ---
const SAVE_KEY = "nagareboshi_idle_save";
const SAVE_VERSION = 3;

const INITIAL_STATE = {
  saveVersion: SAVE_VERSION,
  stardust: 0,
  totalStardust: 0,
  shards: 0,
  totalShardsEarned: 0, // これまでに獲得した破片の累計（生産ボーナスの計算用。使っても減らない）
  // 流星群のタイマー（ミリ秒）。読み込み直しても最初からにならないように保存する
  showerCountdown: -1, // 次の流星群まで（-1 は未設定）
  showerRemaining: 0,  // 開催中の残り
  soundEnabled: true,
  notation: "sci", // 数の表記: "sci"（科学的表記 1.23e15）/ "suffix"（単位 1.23Qa）

  // 技術強化のレベル
  tech: {
    net: 0,       // 星屑の網 (クリック効率)
    forecast: 0,  // 流星予報 (出現頻度)
    lens: 0,      // 観測用レンズ (移動速度低下)
    wide: 0,      // 広角視野 (同時出現数)
    lucky: 0,     // 幸運の兆し (レア流星率)
    drone: 0      // 捕獲ドローン (オートクリック)
  },

  // 設備のレベル
  equip: {
    binoculars: 0,
    telescope: 0,
    camera: 0,
    observatory: 0,
    orbit: 0
  },

  // 破片ショップのレベル（超新星爆発のあとも残る）
  shop: {
    craft: 0,     // 熟練の網（クリック効率）
    resonance: 0, // 設備の共鳴（自動収集）
    crystal: 0,   // 破片の結晶化（超新星で得る破片）
    memory: 0,    // 星屑の記憶（開始時の星屑）
    inherit: 0,   // 技術の継承（開始時の技術）
    call: 0,      // 流星群の呼び声（流星群の間隔・長さ）
    drone2: 0     // ドローンの改良（ドローンの間隔）
  },

  // 統計（データ初期化まで残る）
  stats: {
    common: 0,          // 捕まえた流れ星（レア度別。ドローンの分も含む）
    rare: 0,
    epic: 0,
    legendary: 0,
    drone: 0,           // そのうちドローンが捕まえた数
    prestiges: 0,       // 超新星爆発の回数
    showers: 0,         // 流星群に出会った回数
    allTimeStardust: 0, // これまでに集めた星屑の合計
    bestPrestige: 0,    // 一度の超新星爆発で得た破片の最高
    playTime: 0         // 遊んだ時間（ミリ秒、画面を開いていた間）
  },

  // 達成した実績 (ID: true)
  achievements: {},

  // 解放済みの星座 (ID: true)
  constellations: {
    ursamajor: false,
    orion: false,
    cassiopeia: false,
    cygnus: false,
    // 黄道十二星座
    aries: false,
    taurus: false,
    gemini: false,
    cancer: false,
    leo: false,
    virgo: false,
    libra: false,
    scorpius: false,
    sagittarius: false,
    capricornus: false,
    aquarius: false,
    pisces: false,
    // 隠された星座
    ophiuchus: false
  }
};

let state = JSON.parse(JSON.stringify(INITIAL_STATE));

// --- 2. 各種定数定義（アップグレード情報など） ---

// 技術強化のパラメータ
const TECH_INFO = {
  net: {
    name: "星屑の網",
    desc: "クリック時に得られる星屑の量を増やします。",
    baseCost: 10,
    costMult: 1.5,
    icon: "net",
    getEffect: (lv) => `クリック時の星屑 +${lv + 1}`
  },
  forecast: {
    name: "流星予報",
    desc: "流れ星が出現する頻度を高くします。",
    baseCost: 80,
    costMult: 1.6,
    maxLevel: 15, // 出現間隔 -75% で頭打ち
    icon: "forecast",
    getEffect: (lv) => `出現間隔 -${Math.min(75, lv * 5)}%`
  },
  lens: {
    name: "観測用レンズ",
    desc: "流れ星の移動速度を遅くし、クリックしやすくします。",
    baseCost: 50,
    costMult: 1.4,
    maxLevel: 10, // 速度 -50% で頭打ち
    icon: "lens",
    getEffect: (lv) => `流星の速度 -${Math.min(50, lv * 5)}%`
  },
  wide: {
    name: "広角視野",
    desc: "夜空に同時に流れる流れ星の最大数を増やします。",
    baseCost: 200,
    costMult: 2.2,
    icon: "wide",
    getEffect: (lv) => `最大同時出現数: ${1 + lv}個`
  },
  lucky: {
    name: "幸運の兆し",
    desc: "レア・エピック・レジェンダリーな流れ星の出現率を上げます。",
    baseCost: 150,
    costMult: 1.8,
    icon: "lucky",
    getEffect: (lv) => `レア出現率 +${lv * 20}%`
  },
  drone: {
    name: "流星捕獲ドローン",
    desc: "流れ星を自動で一定の確率でクリックしてくれます。",
    baseCost: 500,
    costMult: 2.0,
    maxLevel: 30, // 捕獲確率 90% で頭打ち
    icon: "drone",
    getEffect: (lv) => `2秒ごとに ${Math.min(90, lv * 3)}% の確率で自動捕獲`
  }
};

// 設備のパラメータ
const EQUIP_INFO = {
  binoculars: {
    name: "手動双眼鏡",
    desc: "手軽に空を眺め、自動で星屑を集めます。",
    baseCost: 15,
    costMult: 1.15,
    sps: 0.1,
    icon: "binoculars"
  },
  telescope: {
    name: "天体望遠鏡",
    desc: "より遠くの宇宙を観測し、星屑を収集します。",
    baseCost: 100,
    costMult: 1.15,
    sps: 1,
    icon: "telescope"
  },
  camera: {
    name: "自動追尾カメラ",
    desc: "夜空をデジタルで常時スキャンします。",
    baseCost: 1100,
    costMult: 1.15,
    sps: 8,
    icon: "camera"
  },
  observatory: {
    name: "私立天文台",
    desc: "ドーム型の施設から、本格的な天体観測を行います。",
    baseCost: 12000,
    costMult: 1.15,
    sps: 47,
    icon: "observatory"
  },
  orbit: {
    name: "軌道宇宙望遠鏡",
    desc: "大気の影響を受けない宇宙空間から大量の星屑を収集します。",
    baseCost: 130000,
    costMult: 1.15,
    sps: 260,
    icon: "satellite"
  }
};

// 破片ショップのパラメータ（値段は破片。超新星爆発のあとも残る）
const SHOP_INFO = {
  craft: {
    name: "熟練の網",
    desc: "流れ星を捕まえたときの星屑が増えます。",
    baseCost: 5,
    costMult: 2.2,
    icon: "net",
    getEffect: (lv) => `クリック効率 ×${formatMult(getShopEffect("craft", lv))}`
  },
  resonance: {
    name: "設備の共鳴",
    desc: "観測設備の自動収集が増えます。",
    baseCost: 5,
    costMult: 2.2,
    icon: "observatory",
    getEffect: (lv) => `自動収集 ×${formatMult(getShopEffect("resonance", lv))}`
  },
  crystal: {
    name: "破片の結晶化",
    desc: "超新星爆発で手に入る破片が増えます。",
    baseCost: 40,
    costMult: 3,
    maxLevel: 10,
    icon: "shard",
    getEffect: (lv) => `獲得する破片 +${Math.round((getShopEffect("crystal", lv) - 1) * 100)}%`
  },
  memory: {
    name: "星屑の記憶",
    desc: "超新星爆発のあと、星屑を持った状態で始めます。",
    baseCost: 10,
    costMult: 3,
    maxLevel: 8,
    icon: "sparkle",
    getEffect: (lv) => `開始時の星屑: ${formatNumber(getShopEffect("memory", lv))}`
  },
  inherit: {
    name: "技術の継承",
    desc: "超新星爆発のあと、流星予報・観測用レンズ・広角視野が上がった状態で始めます。",
    baseCost: 20,
    costMult: 4,
    maxLevel: 5,
    icon: "forecast",
    getEffect: (lv) => {
      const t = getShopEffect("inherit", lv);
      return `開始時 予報 Lv.${t.forecast} / レンズ Lv.${t.lens} / 広角 Lv.${t.wide}`;
    }
  },
  call: {
    name: "流星群の呼び声",
    desc: "流星群が来るまでの間隔が短くなり、長く続くようになります。",
    baseCost: 30,
    costMult: 3.5,
    maxLevel: 5,
    icon: "comet",
    getEffect: (lv) => `間隔 -${lv * 8}% / 長さ +${lv * 4}秒`
  },
  drone2: {
    name: "ドローンの改良",
    desc: "捕獲ドローンが動く間隔が短くなります。",
    baseCost: 25,
    costMult: 3,
    maxLevel: 4,
    icon: "drone",
    getEffect: (lv) => `${(getShopEffect("drone2", lv) / 1000).toFixed(2)}秒ごとに捕獲を試みる`
  }
};

// ショップの効果（lv を省くと今のレベル）
function getShopEffect(id, lv = state.shop[id]) {
  switch (id) {
    case "craft": return 1 + 0.5 * lv;
    case "resonance": return 1 + 0.25 * lv;
    case "crystal": return 1 + 0.2 * lv;
    case "memory": return lv > 0 ? 1000 * Math.pow(8, lv - 1) : 0;
    case "inherit": return { forecast: Math.min(15, lv * 3), lens: Math.min(10, lv * 2), wide: lv };
    case "call": return lv;
    case "drone2": return 2000 - 250 * lv; // ドローンの間隔（ミリ秒）
  }
  return 0;
}

// 倍率の表示（×1.5、×2 など）
function formatMult(x) {
  return Number.isInteger(x) ? String(x) : x.toFixed(2).replace(/0$/, "");
}

// 実績: 1 つ達成するごとに、自動収集とクリック効率が ACHIEVEMENT_BONUS ずつ上がる
const ACHIEVEMENT_BONUS = 0.02;

function totalCaught() {
  const st = state.stats;
  return st.common + st.rare + st.epic + st.legendary;
}

function restoredCount(filter = () => true) {
  return Object.keys(CONSTELLATIONS_INFO).filter(id => filter(CONSTELLATIONS_INFO[id]) && state.constellations[id]).length;
}

const ACHIEVEMENTS = [
  { id: "catch1", name: "はじめての流れ星", desc: "流れ星を 1 つ捕まえる", check: () => totalCaught() >= 1 },
  { id: "catch100", name: "星降る夜", desc: "流れ星を 100 個捕まえる", check: () => totalCaught() >= 100 },
  { id: "catch1000", name: "流星の狩人", desc: "流れ星を 1,000 個捕まえる", check: () => totalCaught() >= 1000 },
  { id: "catch10000", name: "星の収集家", desc: "流れ星を 10,000 個捕まえる", check: () => totalCaught() >= 10000 },
  { id: "rare50", name: "青い軌跡", desc: "レアの流れ星を 50 個捕まえる", check: () => state.stats.rare >= 50 },
  { id: "epic25", name: "黄金の尾", desc: "エピックの流れ星を 25 個捕まえる", check: () => state.stats.epic >= 25 },
  { id: "legend1", name: "虹色の奇跡", desc: "レジェンダリーの流れ星を捕まえる", check: () => state.stats.legendary >= 1 },
  { id: "legend25", name: "奇跡の常連", desc: "レジェンダリーの流れ星を 25 個捕まえる", check: () => state.stats.legendary >= 25 },
  { id: "drone100", name: "頼れる相棒", desc: "ドローンが流れ星を 100 個捕まえる", check: () => state.stats.drone >= 100 },
  { id: "dust1m", name: "ひと握りの星屑", desc: "これまでに星屑を 1M 集める", check: () => state.stats.allTimeStardust >= 1e6 },
  { id: "dust1b", name: "星屑の山", desc: "これまでに星屑を 1B 集める", check: () => state.stats.allTimeStardust >= 1e9 },
  { id: "dust1t", name: "星屑の海", desc: "これまでに星屑を 1T 集める", check: () => state.stats.allTimeStardust >= 1e12 },
  { id: "dust1qa", name: "銀河の砂", desc: "これまでに星屑を 1Qa 集める", check: () => state.stats.allTimeStardust >= 1e15 },
  { id: "equip100", name: "観測網", desc: "観測設備を合わせて 100 台そろえる", check: () => Object.values(state.equip).reduce((a, b) => a + b, 0) >= 100 },
  { id: "prestige1", name: "はじめての超新星", desc: "超新星爆発を起こす", check: () => state.stats.prestiges >= 1 },
  { id: "prestige5", name: "輪廻する星", desc: "超新星爆発を 5 回起こす", check: () => state.stats.prestiges >= 5 },
  { id: "prestige20", name: "宇宙の鼓動", desc: "超新星爆発を 20 回起こす", check: () => state.stats.prestiges >= 20 },
  { id: "shower1", name: "流星群との出会い", desc: "流星群に出会う", check: () => state.stats.showers >= 1 },
  { id: "shower10", name: "流星群の追っかけ", desc: "流星群に 10 回出会う", check: () => state.stats.showers >= 10 },
  { id: "shop10", name: "工房の常連", desc: "破片の工房の強化を合わせて Lv.10 にする", check: () => Object.values(state.shop).reduce((a, b) => a + b, 0) >= 10 },
  { id: "const4", name: "北の空の物語", desc: "北天の星座をすべて復元する", check: () => restoredCount(c => c.group === "north") >= 4 },
  { id: "zodiac", name: "黄道をめぐる者", desc: "黄道十二星座をすべて復元する", check: () => restoredCount(c => c.group === "zodiac") >= 12 },
  { id: "allconst", name: "夜空の修復者", desc: "すべての星座を復元する", check: () => restoredCount() >= Object.keys(CONSTELLATIONS_INFO).length }
];

function getAchievementCount() {
  return ACHIEVEMENTS.filter(a => state.achievements[a.id]).length;
}

function getAchievementMultiplier() {
  return 1 + getAchievementCount() * ACHIEVEMENT_BONUS;
}

// まだの実績を調べ、達成したものに印を付けて知らせる
function checkAchievements() {
  const newly = ACHIEVEMENTS.filter(a => !state.achievements[a.id] && a.check());
  if (newly.length === 0) return;
  newly.forEach(a => { state.achievements[a.id] = true; });
  sound.playAchievement();
  if (newly.length === 1) {
    showToast(`実績「${newly[0].name}」を達成！ 生産 +${Math.round(ACHIEVEMENT_BONUS * 100)}%`);
  } else {
    showToast(`実績を ${newly.length} 個達成！ 生産 +${Math.round(newly.length * ACHIEVEMENT_BONUS * 100)}%`);
  }
  unseenAchievements += newly.length;
  saveGame();
}

// 「観測記録」タブを開くまで、新しく達成した実績の数をタブに出す
let unseenAchievements = 0;

// 星座の形を中心座標と相対オフセット（-1〜1）から配置する
// 既存の4星座と重ならない夜空の空き区画に置くためのヘルパー
function placeStars(cx, cy, offsets, sx = 0.045, sy = 0.055) {
  return offsets.map(([dx, dy]) => ({ x: cx + dx * sx, y: cy + dy * sy }));
}

// 星座の効果の種類
//   sps: 自動収集 / click: クリック効率 / spawn: 流れ星の発生確率
//   rare: レア流れ星の出現率 / all: 自動収集とクリック効率の両方
// 効果は「1 + value」倍で掛け合わされる
const CONSTELLATION_EFFECT_LABELS = {
  sps: "自動収集",
  click: "クリック効率",
  spawn: "発生確率",
  rare: "レア率",
  all: "全生産"
};

// 星座のグループ（星座タブでの見出し）
const CONSTELLATION_GROUPS = {
  north: "北天の星座",
  zodiac: "黄道十二星座",
  hidden: "隠された星座"
};

// 星座のパラメータとビジュアル配置（キャンバスに対する相対座標 x: 0~1, y: 0~1）
const CONSTELLATIONS_INFO = {
  // --- 北天の星座 ---
  ursamajor: {
    name: "おおぐま座 (北斗七星)",
    group: "north",
    cost: 5000,
    currency: "stardust",
    effect: { type: "sps", value: 0.15 },
    stars: [
      { x: 0.15, y: 0.15 },
      { x: 0.18, y: 0.18 },
      { x: 0.22, y: 0.19 },
      { x: 0.25, y: 0.22 },
      { x: 0.24, y: 0.28 },
      { x: 0.29, y: 0.29 },
      { x: 0.31, y: 0.23 }
    ],
    lines: [
      [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]
    ]
  },
  orion: {
    name: "オリオン座",
    group: "north",
    cost: 20000,
    currency: "stardust",
    effect: { type: "click", value: 0.20 },
    stars: [
      { x: 0.75, y: 0.20 }, // ベテルギウス (左上)
      { x: 0.85, y: 0.22 }, // ベラトリックス (右上)
      { x: 0.79, y: 0.32 }, // 三つ星左
      { x: 0.80, y: 0.33 }, // 三つ星中
      { x: 0.81, y: 0.34 }, // 三つ星右
      { x: 0.77, y: 0.45 }, // サイフ (左下)
      { x: 0.83, y: 0.44 }  // リゲル (右下)
    ],
    lines: [
      [0, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6], [5, 6]
    ]
  },
  cassiopeia: {
    name: "カシオペヤ座",
    group: "north",
    cost: 100000,
    currency: "stardust",
    effect: { type: "spawn", value: 0.10 },
    stars: [
      { x: 0.20, y: 0.50 },
      { x: 0.23, y: 0.43 },
      { x: 0.27, y: 0.47 },
      { x: 0.31, y: 0.42 },
      { x: 0.35, y: 0.48 }
    ],
    lines: [
      [0, 1], [1, 2], [2, 3], [3, 4]
    ]
  },
  cygnus: {
    name: "はくちょう座",
    group: "north",
    cost: 5, // 破片が通貨
    currency: "shard",
    effect: { type: "rare", value: 0.15 },
    stars: [
      { x: 0.60, y: 0.75 }, // デネブ (尾)
      { x: 0.65, y: 0.70 }, // 胴体中央
      { x: 0.72, y: 0.63 }, // 頭部
      { x: 0.58, y: 0.65 }, // 左翼端
      { x: 0.62, y: 0.68 }, // 左翼中間
      { x: 0.68, y: 0.72 }, // 右翼中間
      { x: 0.72, y: 0.74 }  // 右翼端
    ],
    lines: [
      [0, 1], [1, 2], [1, 4], [4, 3], [1, 5], [5, 6]
    ]
  },

  // --- 黄道十二星座 ---
  aries: {
    name: "おひつじ座",
    group: "zodiac",
    cost: 2e7,
    currency: "stardust",
    effect: { type: "click", value: 0.15 },
    stars: placeStars(0.45, 0.18, [[-1, 0.4], [0, 0], [0.6, -0.1], [1, 0.3]]),
    lines: [[0, 1], [1, 2], [2, 3]]
  },
  taurus: {
    name: "おうし座",
    group: "zodiac",
    cost: 3e9,
    currency: "stardust",
    effect: { type: "sps", value: 0.15 },
    stars: placeStars(0.60, 0.20, [[0, 0.5], [-0.35, 0], [-1, -0.8], [0.35, 0], [1, -0.6]]),
    lines: [[0, 1], [1, 2], [0, 3], [3, 4]]
  },
  gemini: {
    name: "ふたご座",
    group: "zodiac",
    cost: 8000,
    currency: "shard",
    effect: { type: "rare", value: 0.10 },
    stars: placeStars(0.92, 0.22, [[-0.4, -1], [0.3, -0.9], [-0.5, 0], [0.4, 0.05], [-0.6, 0.9], [0.5, 1]], 0.035),
    lines: [[0, 1], [0, 2], [2, 4], [1, 3], [3, 5]]
  },
  cancer: {
    name: "かに座",
    group: "zodiac",
    cost: 2e11,
    currency: "stardust",
    effect: { type: "spawn", value: 0.10 },
    stars: placeStars(0.92, 0.40, [[0, 0], [-0.7, -0.8], [0.7, -0.6], [0, 0.9]], 0.035),
    lines: [[0, 1], [0, 2], [0, 3]]
  },
  leo: {
    name: "しし座",
    group: "zodiac",
    cost: 1e12,
    currency: "stardust",
    effect: { type: "all", value: 0.10 },
    stars: placeStars(0.50, 0.38, [[-0.6, 0.6], [-0.6, 0], [-0.4, -0.6], [-0.8, -0.9], [0.5, -0.1], [1, 0.5], [0.4, 0.6]]),
    lines: [[0, 1], [1, 2], [2, 3], [1, 4], [4, 5], [5, 6], [6, 0]]
  },
  virgo: {
    name: "おとめ座",
    group: "zodiac",
    cost: 60000,
    currency: "shard",
    effect: { type: "sps", value: 0.25 },
    stars: placeStars(0.64, 0.50, [[0.2, 1], [0, 0.2], [-0.6, -0.2], [-1, -0.7], [0.6, -0.1], [1, -0.6], [0.3, -0.8]]),
    lines: [[0, 1], [1, 2], [2, 3], [1, 4], [4, 5], [4, 6]]
  },
  libra: {
    name: "てんびん座",
    group: "zodiac",
    cost: 5e12,
    currency: "stardust",
    effect: { type: "click", value: 0.30 },
    stars: placeStars(0.82, 0.58, [[0, -0.9], [-0.7, -0.2], [0.7, -0.1], [-0.5, 0.8], [0.6, 0.7]]),
    lines: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 4]]
  },
  scorpius: {
    name: "さそり座",
    group: "zodiac",
    cost: 8e12,
    currency: "stardust",
    effect: { type: "rare", value: 0.20 },
    stars: placeStars(0.88, 0.78, [[-1, -0.9], [-0.8, -0.5], [-0.6, -0.1], [-0.3, 0.3], [0, 0.6], [0.4, 0.9], [0.8, 0.8], [1, 0.4], [0.8, 0.1], [-1, -0.3]]),
    lines: [[0, 1], [9, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8]]
  },
  sagittarius: {
    name: "いて座",
    group: "zodiac",
    cost: 200000,
    currency: "shard",
    effect: { type: "spawn", value: 0.15 },
    stars: placeStars(0.47, 0.62, [[-1, 0.1], [-0.4, -0.3], [-0.4, 0.6], [0.1, -0.9], [0.5, -0.3], [0.5, 0.6], [1, 0.1]]),
    lines: [[0, 1], [0, 2], [1, 2], [1, 3], [3, 4], [1, 4], [2, 5], [4, 5], [4, 6], [5, 6]]
  },
  capricornus: {
    name: "やぎ座",
    group: "zodiac",
    cost: 2e13,
    currency: "stardust",
    effect: { type: "sps", value: 0.30 },
    stars: placeStars(0.36, 0.76, [[-1, -0.6], [-0.5, 0.4], [0.2, 0.9], [1, -0.2], [0.4, -0.4]]),
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]]
  },
  aquarius: {
    name: "みずがめ座",
    group: "zodiac",
    cost: 3e13,
    currency: "stardust",
    effect: { type: "click", value: 0.40 },
    stars: placeStars(0.20, 0.66, [[-1, -0.7], [-0.3, -0.4], [0.3, -0.6], [0.8, -0.2], [0.1, 0.2], [-0.2, 0.8], [0.5, 0.9]]),
    lines: [[0, 1], [1, 2], [2, 3], [1, 4], [4, 5], [4, 6]]
  },
  pisces: {
    name: "うお座",
    group: "zodiac",
    cost: 600000,
    currency: "shard",
    effect: { type: "all", value: 0.15 },
    stars: placeStars(0.08, 0.45, [[-0.2, 1], [-0.5, 0.2], [-0.8, -0.6], [-0.6, -1], [0.3, 0.6], [0.8, 0.3], [1, -0.1]], 0.035),
    lines: [[0, 1], [1, 2], [2, 3], [0, 4], [4, 5], [5, 6]]
  },

  // --- 隠された星座（黄道十二星座をすべて復元すると出現） ---
  ophiuchus: {
    name: "へびつかい座",
    group: "hidden",
    hidden: true,
    cost: 700000,
    currency: "shard",
    effect: { type: "all", value: 0.50 },
    color: "#f472b6", // 隠し星座は特別な色で描く
    stars: placeStars(0.10, 0.86, [[0, -1], [-0.7, -0.4], [0.7, -0.4], [-0.8, 0.5], [0.8, 0.6], [0, 1]]),
    lines: [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 5]]
  }
};

// 星座の効果の表示テキスト（例: "自動収集 +15%"）
function getConstellationBonusText(info) {
  return `${CONSTELLATION_EFFECT_LABELS[info.effect.type]} +${Math.round(info.effect.value * 100)}%`;
}

// 隠し星座が姿を現しているか（黄道十二星座をすべて復元済み）
function isConstellationRevealed(id) {
  if (!CONSTELLATIONS_INFO[id].hidden) return true;
  return Object.keys(CONSTELLATIONS_INFO)
    .filter(key => CONSTELLATIONS_INFO[key].group === "zodiac")
    .every(key => state.constellations[key]);
}

// 復元済み星座の効果を掛け合わせた倍率（type: sps / click / spawn / rare）
function getConstellationMultiplier(type) {
  let mult = 1.0;
  Object.keys(CONSTELLATIONS_INFO).forEach(id => {
    if (!state.constellations[id]) return;
    const effect = CONSTELLATIONS_INFO[id].effect;
    const applies = effect.type === type || (effect.type === "all" && (type === "sps" || type === "click"));
    if (applies) mult *= 1 + effect.value;
  });
  return mult;
}

// --- 2.5 SVG アイコン ---
// 形はここにまとめる（viewBox 0 0 24 24、線は文字色 currentColor）
const ICON_PATHS = {
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18"/><path d="M8 13h8M8 16h5"/>',
  // 技術強化
  net: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.5"/><path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1"/>',
  forecast: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12l6-6"/><circle cx="16" cy="15" r="0.8" fill="currentColor"/>',
  lens: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.2 15.2 21 21"/><path d="M8 8.2a3 3 0 0 1 2.6-1.4"/>',
  wide: '<path d="M12 20 3.5 6M12 20l8.5-14"/><path d="M5.6 9.6a11 11 0 0 1 12.8 0"/><circle cx="12" cy="20" r="1" fill="currentColor"/>',
  lucky: '<circle cx="8.8" cy="8.8" r="3.3"/><circle cx="15.2" cy="8.8" r="3.3"/><circle cx="8.8" cy="15.2" r="3.3"/><circle cx="15.2" cy="15.2" r="3.3"/><path d="M14.5 14.5 20 21"/>',
  drone: '<rect x="8.5" y="10" width="7" height="4.5" rx="1.5"/><path d="M8.5 12H5V9M15.5 12H19V9M2.5 8.5h5M16.5 8.5h5M10 14.5l-1.5 3M14 14.5l1.5 3"/>',
  // 観測設備
  binoculars: '<circle cx="6.5" cy="15.5" r="4"/><circle cx="17.5" cy="15.5" r="4"/><path d="M10.5 15.5h3M4 12.2 6 5h3.5v8M20 12.2 18 5h-3.5v8"/>',
  telescope: '<path d="m3 12 13.5-6.5 2 4.3L5 16.3z"/><path d="m16.5 5.5 3-1.4 2 4.3-3 1.4"/><path d="M10.5 14.5 7 21M11.5 14l3.5 7"/>',
  camera: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><circle cx="12" cy="13.5" r="3.8"/><path d="M8.5 7 10 4h4l1.5 3"/>',
  observatory: '<path d="M4 20v-8a8 8 0 0 1 16 0v8"/><path d="M2 20h20"/><path d="M11 4.1v7.4h2V4.1"/><path d="M8 20v-4h8v4"/>',
  satellite: '<rect x="9" y="9" width="6" height="6" rx="1" transform="rotate(45 12 12)"/><path d="m3 7 4-4 3 3-4 4zM14 18l4-4 3 3-4 4z"/><path d="M8.5 8.5l1.5 1.5M14 14l1.5 1.5"/>',
  // そのほか
  comet: '<circle cx="16.5" cy="7.5" r="3.5"/><path d="M14 10 4 20M12.2 7.2 6 13.4M16.8 11.8 10.6 18"/>',
  shard: '<path d="M7 3h10l4.5 6L12 21 2.5 9z"/><path d="M2.5 9h19M12 21 8.5 9 12 3l3.5 6z"/>',
  nova: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2v4.5M12 17.5V22M2 12h4.5M17.5 12H22M4.9 4.9l3.2 3.2M15.9 15.9l3.2 3.2M4.9 19.1l3.2-3.2M15.9 8.1l3.2-3.2"/>',
  warning: '<path d="M10.3 3.9 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4.5"/><circle cx="12" cy="17" r="0.6" fill="currentColor"/>',
  question: '<circle cx="12" cy="12" r="9.5"/><path d="M9.2 9.3a2.9 2.9 0 0 1 5.6 1c0 1.9-2.8 2.7-2.8 2.7"/><circle cx="12" cy="17" r="0.6" fill="currentColor"/>',
  sparkle: '<path d="M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5"/><path d="M12 14v4M8.5 21h7M9.5 18h5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>'
};

// 星座のアイコン: 星の並びと結ぶ線をそのまま小さく描く（夜空での見た目と同じ形になる）
const constellationIconCache = {};
function constellationIcon(id) {
  if (constellationIconCache[id]) return constellationIconCache[id];
  const info = CONSTELLATIONS_INFO[id];
  // 星座の座標は画面に対する割合なので、横長の画面（16:9）に近い縦横比に直してから収める
  const pts = info.stars.map(st => ({ x: st.x * 1.6, y: st.y }));
  const xs = pts.map(p => p.x);
  const ys = pts.map(p => p.y);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1;
  const pad = 3.5;
  const scale = (24 - pad * 2) / span;
  const offX = pad + ((24 - pad * 2) - (Math.max(...xs) - minX) * scale) / 2;
  const offY = pad + ((24 - pad * 2) - (Math.max(...ys) - minY) * scale) / 2;
  const at = (p) => [(offX + (p.x - minX) * scale).toFixed(2), (offY + (p.y - minY) * scale).toFixed(2)];
  const lines = info.lines.map(([a, b]) => {
    const [x1, y1] = at(pts[a]);
    const [x2, y2] = at(pts[b]);
    return `M${x1} ${y1}L${x2} ${y2}`;
  }).join("");
  const dots = pts.map(p => {
    const [x, y] = at(p);
    return `<circle cx="${x}" cy="${y}" r="1.5" fill="currentColor" stroke="none"/>`;
  }).join("");
  const svg = `<svg class="icon const-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="0.9" stroke-linecap="round" aria-hidden="true"><path d="${lines}" opacity="0.6"/>${dots}</svg>`;
  constellationIconCache[id] = svg;
  return svg;
}

function icon(name, extraClass = "") {
  return `<svg class="icon ${extraClass}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ""}</svg>`;
}

// HTML の <span data-icon="名前"> に中身を入れる
function fillIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach(el => {
    if (!el.firstChild) el.innerHTML = icon(el.dataset.icon);
  });
}
fillIcons();

// --- 3. 効果音マネージャー (Web Audio API: 完全無料、オフライン動作) ---
class SoundManager {
  constructor() {
    this.ctx = null;
  }

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
  }

  playTone(freq, type, duration, volume = 0.15, delay = 0) {
    if (!state.soundEnabled) return;
    this.init();

    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type; // 'sine', 'triangle', 'sawtooth', 'square'
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime + delay);

    gain.gain.setValueAtTime(volume, this.ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + delay + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(this.ctx.currentTime + delay);
    osc.stop(this.ctx.currentTime + delay + duration);
  }

  // 通常クリック音：澄んだ高いチャイム
  playCommon() {
    this.playTone(880, 'sine', 0.25, 0.1); // A5
  }

  // レアクリック音：少し高音の二重奏
  playRare() {
    this.playTone(1046.50, 'sine', 0.3, 0.12, 0); // C6
    this.playTone(1318.51, 'sine', 0.3, 0.08, 0.05); // E6
  }

  // エピッククリック音：アルペジオ
  playEpic() {
    const tones = [587.33, 783.99, 987.77, 1174.66]; // D5, G5, B5, D6
    tones.forEach((freq, idx) => {
      this.playTone(freq, 'sine', 0.4, 0.08, idx * 0.05);
    });
  }

  // レジェンダリークリック音：魔法のようなきらめき音
  playLegendary() {
    const tones = [523.25, 659.25, 783.99, 1046.50, 1318.51, 1567.98]; // C5~G6
    tones.forEach((freq, idx) => {
      this.playTone(freq, 'sine', 0.5, 0.06, idx * 0.04);
    });
  }

  // 購入音：心地よい上昇音
  playBuy() {
    this.playTone(523.25, 'triangle', 0.15, 0.08, 0); // C5
    this.playTone(659.25, 'triangle', 0.18, 0.08, 0.06); // E5
  }

  // 星座復元音：神秘的な和音
  playConstellation() {
    const notes = [261.63, 329.63, 392.00, 523.25, 659.25]; // C4, E4, G4, C5, E5
    notes.forEach((freq, idx) => {
      this.playTone(freq, 'sine', 1.0, 0.08, idx * 0.08);
    });
  }

  // プレステージ（超新星爆発）音：ダイナミックな下降＆余韻
  playPrestige() {
    this.playTone(150, 'sawtooth', 1.2, 0.15, 0);
    this.playTone(75, 'sine', 1.5, 0.2, 0.2);
  }

  // 実績の達成音：明るい三和音
  playAchievement() {
    [783.99, 987.77, 1174.66].forEach((freq, idx) => {
      this.playTone(freq, 'triangle', 0.35, 0.07, idx * 0.06);
    });
  }

  // 流星群の到来音：高音へ駆け上がるきらめき
  playMeteorShower() {
    const tones = [659.25, 783.99, 987.77, 1318.51, 1567.98, 1975.53]; // E5~B6
    tones.forEach((freq, idx) => {
      this.playTone(freq, 'triangle', 0.6, 0.06, idx * 0.07);
    });
  }
}

const sound = new SoundManager();

// --- 4. ビジュアル・エフェクト & Canvas マネージャー ---
const canvas = document.getElementById("space-canvas");
const ctx = canvas.getContext("2d");

let stars = [];           // 背景の瞬く星々
let shootingStars = [];   // 現在流れている流れ星
let particles = [];       // クリック時の飛び散る火花
let floatingTexts = [];   // 獲得星屑のふわふわテキスト

// 画面の大きさ（CSS ピクセル）。描画はこの座標で行い、canvas 自体は端末の画素数で持つ
let viewW = window.innerWidth;
let viewH = window.innerHeight;

// Canvasのリサイズ対応（高解像度の画面でもくっきり描けるよう devicePixelRatio を掛ける）
function resizeCanvas() {
  const prevW = viewW;
  const prevH = viewH;
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 画面の大きさが変わったら、背景の星を作り直す（広げたときに星のない所ができないように）
  if (stars.length > 0 && (prevW !== viewW || prevH !== viewH)) stars = [];
  if (stars.length === 0) {
    const count = Math.floor((viewW * viewH) / 4000);
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * viewW,
        y: Math.random() * viewH,
        size: Math.random() * 1.5 + 0.5,
        baseAlpha: Math.random() * 0.7 + 0.3,
        alpha: 0,
        twinkleSpeed: 0.01 + Math.random() * 0.02,
        twinklePhase: Math.random() * Math.PI * 2
      });
    }
  }
}
window.addEventListener("resize", () => {
  resizeCanvas();
  updateSkyTarget();
});
resizeCanvas();

// --- 星座と流れ星を描く「見えている夜空」の範囲 ---
// スマホではパネルが画面の大部分を覆うので、パネルに隠れていない所に星座を描く。
// パネルの開け閉めで急に動かないよう、毎フレーム少しずつ目標の範囲へ近づける
let sky = { x: 0, y: 0, w: viewW, h: viewH };
let skyTarget = { ...sky };

function updateSkyTarget() {
  const panel = document.getElementById("control-panel");
  const header = document.querySelector("header");
  skyTarget = { x: 0, y: 0, w: viewW, h: viewH };
  if (!panel || !header || panel.classList.contains("hidden")) return;
  // 開け閉めの途中は transform で動いているので、transform の影響を受けない offset で測る
  const pr = { left: panel.offsetLeft, top: panel.offsetTop, width: panel.offsetWidth, height: panel.offsetHeight };
  const top = Math.min(header.getBoundingClientRect().bottom, viewH * 0.3);
  if (pr.width >= viewW * 0.8) {
    // パネルが下いっぱい（スマホ縦）: ヘッダーとパネルの間
    skyTarget = { x: 0, y: top, w: viewW, h: Math.max(120, pr.top - top) };
  } else if (pr.height >= viewH * 0.8) {
    // パネルが右いっぱい（スマホ横）: パネルの左側
    skyTarget = { x: 0, y: top, w: Math.max(160, pr.left), h: viewH - top };
  }
}

function stepSky(f) {
  const k = 1 - Math.pow(0.85, f);
  ["x", "y", "w", "h"].forEach(key => {
    sky[key] += (skyTarget[key] - sky[key]) * k;
    if (Math.abs(skyTarget[key] - sky[key]) < 0.5) sky[key] = skyTarget[key];
  });
}

// 星座の相対座標（0〜1）を画面の座標にする
function skyPoint(star) {
  return { x: sky.x + star.x * sky.w, y: sky.y + star.y * sky.h };
}

// --- パーティクルクラス (エフェクト用) ---
class Particle {
  constructor(x, y, color) {
    this.x = x;
    this.y = y;
    this.vx = (Math.random() - 0.5) * 8;
    this.vy = (Math.random() - 0.5) * 8 - 2; // 上方向へ飛び散りやすく
    this.size = Math.random() * 3 + 1;
    this.color = color;
    this.alpha = 1;
    this.decay = 0.02 + Math.random() * 0.02;
    this.gravity = 0.08;
  }

  // f: 60fps の 1 フレームを 1 とした経過時間（画面のリフレッシュレートに左右されないように）
  update(f) {
    this.x += this.vx * f;
    this.y += this.vy * f;
    this.vy += this.gravity * f; // 重力効果
    this.vx *= Math.pow(0.98, f); // 空気抵抗
    this.alpha -= this.decay * f;
  }

  draw() {
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.shadowBlur = 10;
    ctx.shadowColor = this.color;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// --- 浮遊テキストクラス ---
class FloatingText {
  constructor(x, y, text, color) {
    this.x = x;
    this.y = y;
    this.text = text;
    this.color = color;
    this.vy = -1.2;
    this.alpha = 1;
    this.decay = 0.015;
  }

  update(f) {
    this.y += this.vy * f;
    this.alpha -= this.decay * f;
  }

  draw() {
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.font = "bold 16px 'Outfit', 'Nagareboshi JP', sans-serif";
    ctx.fillStyle = this.color;
    ctx.shadowBlur = 4;
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.textAlign = "center";
    ctx.fillText(this.text, this.x, this.y);
    ctx.restore();
  }
}

// --- 流れ星クラス (ゲームの主役) ---
class ShootingStar {
  // forcedRarity: "legendary" を指定するとレジェンダリー確定（流星群の開幕演出用）
  constructor(forcedRarity = null) {
    // 画面外の左上・右上から流す
    const startFromLeft = Math.random() > 0.5;
    this.size = Math.random() * 2 + 1.5;

    // 見えている夜空の上の方から流す（スマホ縦ではパネルの上の範囲）
    const startY = skyTarget.y + Math.random() * (skyTarget.h * 0.45);
    if (startFromLeft) {
      this.x = skyTarget.x - 50 - Math.random() * 100;
      this.y = startY;
      this.angle = Math.PI / 6 + (Math.random() * Math.PI / 12); // 30度付近
    } else {
      this.x = skyTarget.x + skyTarget.w + 50 + Math.random() * 100;
      this.y = startY;
      this.angle = Math.PI * 5/6 - (Math.random() * Math.PI / 12); // 150度付近
    }

    // レア度の判定
    let luckyBonus = 1 + (state.tech.lucky * 0.2); // 幸運の兆しボーナス
    // 星座のボーナス（はくちょう座・ふたご座など）: レア率アップ
    luckyBonus *= getConstellationMultiplier("rare");
    // 流星群の開催中はレア率アップ
    if (isMeteorShowerActive()) {
      luckyBonus *= METEOR_SHOWER.rareMult;
    }
    const roll = forcedRarity === "legendary" ? 0 : Math.random() * 100;

    // 発生倍率を加味した抽選
    if (roll < 0.1 * luckyBonus) {
      this.rarity = "legendary";
      this.color = "#ec4899"; // レジェンダリー：虹色/ピンク
      this.baseSpeed = 1.5; // 非常にゆっくり
      this.size = 6.0;
    } else if (roll < 1.0 * luckyBonus) {
      this.rarity = "epic";
      this.color = "#eab308"; // エピック：ゴールド
      this.baseSpeed = 3.5;  // 遅め
      this.size = 4.5;
    } else if (roll < 6.0 * luckyBonus) {
      this.rarity = "rare";
      this.color = "#3b82f6"; // レア：ブルー
      this.baseSpeed = 7.0;  // 少し速い
      this.size = 3.0;
    } else {
      this.rarity = "common";
      this.color = "#ffffff"; // コモン：ホワイト
      this.baseSpeed = 5.0;  // 普通
    }

    // 移動速度の減衰（観測用レンズの効果）
    const speedReduction = 1 - (Math.min(10, state.tech.lens) * 0.05); // 最大-50%
    this.speed = this.baseSpeed * (0.8 + Math.random() * 0.4) * speedReduction;

    this.vx = Math.cos(this.angle) * this.speed;
    this.vy = Math.sin(this.angle) * this.speed;

    this.tail = [];
    this.tailLength = this.rarity === "legendary" ? 45 : (this.rarity === "epic" ? 30 : 15);
    // 流星群の開催中は尾を長くして派手に
    if (isMeteorShowerActive()) this.tailLength = Math.round(this.tailLength * 1.6);
    this.dead = false;
    this.hue = 0; // レジェンダリーの虹色変化用

    // 当たり判定用（当たり判定は少し広めに）
    this.clickRadius = this.size * 5 + 25;
  }

  // 画面外へ抜けたかどうか
  isOffscreen() {
    return (this.vx > 0 && this.x > viewW + 100) ||
           (this.vx < 0 && this.x < -100) ||
           this.y > viewH + 100;
  }

  // f: 60fps の 1 フレームを 1 とした経過時間
  // 尾は「何フレーム分」ではなく「何ミリ秒前までの位置」で持つ（120Hz の画面でも長さが変わらない）
  update(f) {
    const maxAge = this.tailLength * FRAME_MS;
    while (this.tail.length > 0 && gameClock - this.tail[0].t > maxAge) this.tail.shift();

    // 画面外に抜けたら尾が消えるのを待って死亡判定
    if (this.isOffscreen()) {
      if (this.tail.length === 0) this.dead = true;
      return;
    }

    // 尾の軌跡を記録
    this.tail.push({ x: this.x, y: this.y, t: gameClock });

    this.x += this.vx * f;
    this.y += this.vy * f;

    // レジェンダリーの色相更新
    if (this.rarity === "legendary") {
      this.hue = (this.hue + 2 * f) % 360;
      this.color = `hsl(${this.hue}, 100%, 70%)`;
    }
  }

  draw() {
    if (this.tail.length < 2) return;

    // 尾（テール）の描画
    ctx.save();
    for (let i = 1; i < this.tail.length; i++) {
      const p1 = this.tail[i - 1];
      const p2 = this.tail[i];
      const progress = i / this.tail.length;

      ctx.globalAlpha = progress * 0.4;
      ctx.strokeStyle = this.color;
      ctx.lineWidth = this.size * progress;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    // 流星の核（頭部）
    ctx.globalAlpha = 1.0;
    ctx.shadowBlur = 15;
    ctx.shadowColor = this.color;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 押した位置までの距離。頭だけでなく、少し前（TAIL_HIT_MS ミリ秒前）までに通った尾の上も当たりにする
  // （速く動く星は、押した瞬間には頭が先へ進んでいて、尾の上を押しがちなため）
  distanceTo(cx, cy) {
    let bx = this.x, by = this.y;
    for (const p of this.tail) {
      if (gameClock - p.t <= TAIL_HIT_MS) { bx = p.x; by = p.y; break; }
    }
    // 線分（尾の一部〜頭）と点の距離
    const dx = this.x - bx, dy = this.y - by;
    const len2 = dx * dx + dy * dy;
    const k = len2 > 0 ? Math.max(0, Math.min(1, ((cx - bx) * dx + (cy - by) * dy) / len2)) : 1;
    return Math.hypot(bx + dx * k - cx, by + dy * k - cy);
  }

  // クリック判定（extra: 指で触るときは少し広く取る）
  checkClick(cx, cy, extra = 0) {
    return this.distanceTo(cx, cy) <= this.clickRadius + extra;
  }
}

// --- 5. ゲームロジック・数値計算 ---

// 累計ボーナス倍率（星座と流星の破片から計算）
// 破片1個あたりの生産ボーナス（累計獲得数で計算。使っても減らない）
const SHARD_BONUS_PER_SHARD = 0.1;

function getGlobalMultiplier() {
  return 1.0 + state.totalShardsEarned * SHARD_BONUS_PER_SHARD;
}

// 自動収集効率(SPS)の倍率
function getSPSMultiplier() {
  return getGlobalMultiplier() * getConstellationMultiplier("sps") * getShopEffect("resonance") * getAchievementMultiplier();
}

// クリック効率の倍率
function getClickMultiplier() {
  return getGlobalMultiplier() * getConstellationMultiplier("click") * getShopEffect("craft") * getAchievementMultiplier();
}

// 星屑を手に入れる（今回の累計とこれまでの合計にも足す）
function addStardust(amount) {
  state.stardust += amount;
  state.totalStardust += amount;
  state.stats.allTimeStardust += amount;
}

// 流れ星発生率の倍率
function getSpawnRateMultiplier() {
  return getConstellationMultiplier("spawn");
}

// 星屑クリック獲得量計算
function getClickValue() {
  const baseValue = 1 + state.tech.net;
  return Math.round(baseValue * getClickMultiplier());
}

// 自動収集(SPS)計算
function getSPS() {
  let totalSPS = 0;
  Object.keys(state.equip).forEach(key => {
    const level = state.equip[key];
    const spsPerLevel = EQUIP_INFO[key].sps;
    totalSPS += level * spsPerLevel;
  });
  return totalSPS * getSPSMultiplier();
}

// 数値のフォーマット化
// 1000 未満はそのまま（端数は小数 1 桁）。1000 以上は設定に合わせて
// 科学的表記（1.23e15）か単位（1.23Qa）。単位が足りなくなったら科学的表記にする
const NUMBER_SUFFIXES = ["", "K", "M", "B", "T", "Qa", "Qi"];

function formatSci(num) {
  return num.toExponential(2).replace("e+", "e");
}

function formatNumber(num) {
  if (num === 0) return "0";
  if (!Number.isFinite(num)) return String(num);
  if (num < 1000) {
    // 設備が0.1などの端数を持つので、適宜小数を残す
    if (num % 1 === 0) return num.toString();
    const t = num.toFixed(1);
    if (Number(t) < 1000) return t;
  }
  if (typeof state === "undefined" || state.notation !== "suffix") return formatSci(num);

  let i = Math.floor(Math.log10(num) / 3);
  let value = Number((num / Math.pow(10, i * 3)).toFixed(2));
  // 999,999 が「1000K」にならないよう、繰り上がったら次の単位にする
  if (value >= 1000) { i += 1; value = Number((num / Math.pow(10, i * 3)).toFixed(2)); }
  if (i >= NUMBER_SUFFIXES.length) return formatSci(num);
  return value + NUMBER_SUFFIXES[i];
}

// --- 6. イベント処理とクリックハンドリング ---

// 流れ星をクリックしたときの獲得処理
// byDrone: ドローンが捕まえたとき true
function harvestStar(star, x, y, byDrone = false) {
  // 1. 効果音
  if (star.rarity === "common") sound.playCommon();
  else if (star.rarity === "rare") sound.playRare();
  else if (star.rarity === "epic") sound.playEpic();
  else if (star.rarity === "legendary") sound.playLegendary();

  // 2. 星屑の獲得
  let clickVal = getClickValue();
  let mult = 1;
  let shardGain = 0;

  if (star.rarity === "rare") mult = 5;
  else if (star.rarity === "epic") {
    mult = 25;
    shardGain = 1;
  } else if (star.rarity === "legendary") {
    mult = 100;
    // 3〜5個のランダムな破片
    shardGain = Math.floor(Math.random() * 3) + 3;
  }

  const finalStardust = clickVal * mult;
  addStardust(finalStardust);
  state.shards += shardGain;
  state.stats[star.rarity] += 1;
  if (byDrone) state.stats.drone += 1;
  state.totalShardsEarned += shardGain;

  // 3. パーティクル生成
  const pCount = star.rarity === "legendary" ? 40 : (star.rarity === "epic" ? 25 : 12);
  for (let i = 0; i < pCount; i++) {
    particles.push(new Particle(star.x, star.y, star.color));
  }

  // 4. 浮遊テキスト
  let label = `+${formatNumber(finalStardust)} ✦`;
  if (shardGain > 0) {
    label += `  破片 +${shardGain}`;
  }
  floatingTexts.push(new FloatingText(star.x, star.y, label, star.color));

  // 5. 死亡フラグ
  star.dead = true;

  // UI更新
  updateUI();
  saveGame();
}

// 指で触るときに当たり判定を広げる量（ピクセル）
const TOUCH_EXTRA_RADIUS = 14;
// 流れ星の尾のうち、何ミリ秒前までに通った所を押しても捕まえられるか
const TAIL_HIT_MS = 300;

// 画面全体のクリック/タップ検知
// click ではなく pointerdown で受ける（タップの反応が遅れず、動いている星に当てやすい）
window.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse" && e.button !== 0) return; // 右クリックなどでは捕まえない
  // UIパネルやヘッダーなど、UI要素上でのクリックは無視
  if (e.target.closest('.interactive')) return;
  sound.init();

  const cx = e.clientX;
  const cy = e.clientY;

  // 画面上の流れ星を走査してクリック判定
  let hit = false;
  // 当たった星のうち、押した位置にいちばん近いものを 1 つだけ捕まえる
  const extra = e.pointerType === "touch" ? TOUCH_EXTRA_RADIUS : 0;
  let best = null;
  let bestDist = Infinity;
  shootingStars.forEach(star => {
    if (star.dead || !star.checkClick(cx, cy, extra)) return;
    const d = star.distanceTo(cx, cy);
    if (d < bestDist) { best = star; bestDist = d; }
  });
  if (best) {
    harvestStar(best, cx, cy);
    hit = true;
  }

  // 空をクリックしたときの小さなエフェクト
  if (!hit) {
    // 星屑が飛び散る
    for (let i = 0; i < 3; i++) {
      particles.push(new Particle(cx, cy, "rgba(255, 255, 255, 0.3)"));
    }
  }
});

// --- 6.5 流星群イベント（たまに訪れる派手なボーナスタイム） ---
const METEOR_SHOWER = {
  minInterval: 10 * 60 * 1000, // 次の流星群までの最短（ミリ秒）
  maxInterval: 15 * 60 * 1000, // 次の流星群までの最長（ミリ秒）
  duration: 30 * 1000,         // 継続時間（ミリ秒）
  spawnMult: 6,                // 出現ペースの倍率
  extraStars: 8,               // 同時出現数の追加
  rareMult: 3                  // レア率の倍率
};

let showerCountdown = randomShowerInterval(); // 次の流星群までの残り時間
let showerRemaining = 0;                      // 開催中の残り時間（0なら非開催）
let showerGlow = 0;                           // 夜空の発光の強さ（0〜1でフェード）
let showerHue = 260;                          // 夜空の発光色（色相が移り変わる）
let showerLastSec = -1;

// 破片ショップ「流星群の呼び声」: 1 レベルごとに間隔 -8%・長さ +4 秒
function randomShowerInterval() {
  const base = METEOR_SHOWER.minInterval + Math.random() * (METEOR_SHOWER.maxInterval - METEOR_SHOWER.minInterval);
  return base * (1 - 0.08 * getShopEffect("call"));
}

function getShowerDuration() {
  return METEOR_SHOWER.duration + 4000 * getShopEffect("call");
}

function isMeteorShowerActive() {
  return showerRemaining > 0;
}

// resumeMs: 読み込み直したときに、開催中だった流星群を続きから再開する（演出とレジェンダリーは出さない）
function startMeteorShower(resumeMs = 0) {
  showerRemaining = resumeMs > 0 ? resumeMs : getShowerDuration();
  showerLastSec = -1;
  document.getElementById("meteor-badge").classList.add("show");
  if (resumeMs > 0) return;
  state.stats.showers += 1;
  setText(document.querySelector(".meteor-banner-sub"), `${Math.round(getShowerDuration() / 1000)}秒間、夜空に流れ星が降りそそぐ！`);
  sound.playMeteorShower();

  // 画面フラッシュ＋中央の大きなタイトル
  const banner = document.getElementById("meteor-banner");
  const flash = document.getElementById("meteor-flash");
  [banner, flash].forEach(el => {
    el.classList.remove("show");
    void el.offsetWidth; // アニメーションを再始動させる
    el.classList.add("show");
  });

  // 開幕の目玉：レジェンダリーが必ず1つ流れる
  shootingStars.push(new ShootingStar("legendary"));
  // すぐに次々と流れ始めるようスポナーを満タンにする
  spawnTimer = Infinity;
}

function endMeteorShower() {
  showerRemaining = 0;
  showerCountdown = randomShowerInterval();
  document.getElementById("meteor-badge").classList.remove("show");
  showToast("流星群が過ぎ去りました。また夜空を見上げましょう。");
}

function handleMeteorShower(deltaTime) {
  if (isMeteorShowerActive()) {
    showerRemaining -= deltaTime;
    if (showerRemaining <= 0) {
      endMeteorShower();
    } else {
      // 残り秒数が変わったときだけ表示を更新
      const sec = Math.ceil(showerRemaining / 1000);
      if (sec !== showerLastSec) {
        showerLastSec = sec;
        setText(document.getElementById("meteor-badge-time"), `残り ${sec}秒`);
      }
    }
  } else {
    showerCountdown -= deltaTime;
    if (showerCountdown <= 0) startMeteorShower();
  }

  // 夜空の発光をなめらかにフェードイン・アウト
  const target = isMeteorShowerActive() ? 1 : 0;
  showerGlow += (target - showerGlow) * Math.min(1, deltaTime / 600);
  showerHue = (showerHue + deltaTime * 0.03) % 360;
}

// 流星群中の夜空の発光（オーロラ風に色が移り変わる）
function drawMeteorShowerGlow() {
  if (showerGlow < 0.01) return;

  const pulse = 0.85 + 0.15 * Math.sin(performance.now() / 400);
  const a = showerGlow * pulse;

  ctx.save();
  // 上空からの大きな光
  const g1 = ctx.createRadialGradient(
    viewW * 0.5, -viewH * 0.1, 0,
    viewW * 0.5, -viewH * 0.1, viewH * 1.1
  );
  g1.addColorStop(0, `hsla(${showerHue}, 90%, 65%, ${0.35 * a})`);
  g1.addColorStop(0.5, `hsla(${(showerHue + 60) % 360}, 90%, 55%, ${0.12 * a})`);
  g1.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, viewW, viewH);

  // 横に流れるオーロラの帯
  const bandY = viewH * (0.25 + 0.05 * Math.sin(performance.now() / 1500));
  const g2 = ctx.createLinearGradient(0, bandY - 120, 0, bandY + 120);
  g2.addColorStop(0, "rgba(0, 0, 0, 0)");
  g2.addColorStop(0.5, `hsla(${(showerHue + 120) % 360}, 100%, 60%, ${0.12 * a})`);
  g2.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, bandY - 120, viewW, 240);
  ctx.restore();
}

// --- 7. スポナー (流れ星の自動生成) ---
// 流れ星の基本出現間隔（ミリ秒）
const BASE_SPAWN_INTERVAL = 4000;

// 起動直後すぐに最初の流れ星が流れるよう、タイマーを満タンにしておく
let spawnTimer = BASE_SPAWN_INTERVAL;

function handleSpawning(deltaTime) {
  spawnTimer += deltaTime;

  // 流れ星予報のレベルに応じた出現インターバル
  // 初期値: 4秒間隔、レベルごとに最大75%間隔短縮（最短1秒）
  const forecastReduction = Math.min(0.75, state.tech.forecast * 0.05);
  const baseInterval = BASE_SPAWN_INTERVAL * (1 - forecastReduction);
  let interval = baseInterval / getSpawnRateMultiplier();
  let maxStars = 1 + state.tech.wide;

  // 流星群の開催中は出現ペースと同時出現数がアップ
  if (isMeteorShowerActive()) {
    interval /= METEOR_SHOWER.spawnMult;
    maxStars += METEOR_SHOWER.extraStars;
  }

  if (spawnTimer >= interval) {
    spawnTimer = 0;

    if (shootingStars.length < maxStars) {
      shootingStars.push(new ShootingStar());
    }
  }
}

// 自動捕獲ドローンの処理（2秒ごとに一定確率で実行）
let droneTimer = 0;
function handleDrone(deltaTime) {
  if (state.tech.drone <= 0) return;

  droneTimer += deltaTime;
  if (droneTimer >= getShopEffect("drone2")) {
    droneTimer = 0;

    // 画面上に流れ星が存在する場合（画面外へ抜けた星は対象外）
    const targets = shootingStars.filter(s => !s.dead && !s.isOffscreen());
    if (targets.length > 0) {
      const probability = Math.min(0.90, state.tech.drone * 0.03); // レベルごとに3%
      if (Math.random() < probability) {
        // ランダムに1つ捕獲
        const targetIdx = Math.floor(Math.random() * targets.length);
        const star = targets[targetIdx];

        // 捕獲位置は流れ星の座標
        harvestStar(star, star.x, star.y, true);

        // ドローンによる捕獲があった場合、ドローン用の浮遊テキスト
        floatingTexts.push(new FloatingText(star.x, star.y - 20, "ドローンが捕獲", "#7f5af0"));
      }
    }
  }
}

// --- 8. アップグレード・星座・プレステージ処理 (UI/システム連携) ---

// まとめ買いの単位（1 / 10 / "max"）
let buyAmount = 1;

// まとめ買いの購入数と合計コストを計算
// amount が "max" のときは所持星屑で買える最大数（1つも買えない場合は1つ分のコストを返す）
// maxLevel があればそれを超えない
// have: 支払いに使う通貨の所持数（星屑以外で払うときに渡す）
function getBulkPurchase(info, level, amount = buyAmount, have = state.stardust) {
  const remaining = info.maxLevel !== undefined ? Math.max(0, info.maxLevel - level) : Infinity;
  const unitCost = (lv) => Math.round(info.baseCost * Math.pow(info.costMult, lv));

  let count = 0;
  let cost = 0;
  while (count < remaining) {
    if (amount !== "max" && count >= amount) break;
    const next = unitCost(level + count);
    if (amount === "max" && cost + next > have) break;
    cost += next;
    count++;
  }

  if (amount === "max" && count === 0 && remaining > 0) {
    return { count: 1, cost: unitCost(level) };
  }
  return { count, cost };
}

// 技術が最大レベルに達しているか（maxLevel 未設定は上限なし）
function isTechMaxed(id) {
  const max = TECH_INFO[id].maxLevel;
  return max !== undefined && state.tech[id] >= max;
}

// 購入したカードを一瞬光らせる（トーストの代わりの購入フィードバック）
function flashCard(card) {
  card.classList.remove("purchased");
  void card.offsetWidth; // アニメーションを再始動させる
  card.classList.add("purchased");
}

// 技術購入
function buyTech(id) {
  if (isTechMaxed(id)) return;
  const { count, cost } = getBulkPurchase(TECH_INFO[id], state.tech[id]);
  if (count > 0 && state.stardust >= cost) {
    state.stardust -= cost;
    state.tech[id] += count;
    sound.playBuy();
    flashCard(techCards[id].card);
    updateUI();
    saveGame();
  }
}

// 設備購入
function buyEquip(id) {
  const { count, cost } = getBulkPurchase(EQUIP_INFO[id], state.equip[id]);
  if (count > 0 && state.stardust >= cost) {
    state.stardust -= cost;
    state.equip[id] += count;
    sound.playBuy();
    flashCard(equipCards[id].card);
    updateUI();
    saveGame();
  }
}

// 破片ショップの購入（1 つずつ。値段は破片）
function buyShop(id) {
  const info = SHOP_INFO[id];
  const level = state.shop[id];
  if (info.maxLevel !== undefined && level >= info.maxLevel) return;
  const { count, cost } = getBulkPurchase(info, level, 1, state.shards);
  if (count > 0 && state.shards >= cost) {
    state.shards -= cost;
    state.shop[id] += count;
    sound.playBuy();
    flashCard(shopCards[id].card);
    updateUI();
    saveGame();
  }
}

// 星座の復元
function restoreConstellation(id) {
  const info = CONSTELLATIONS_INFO[id];
  if (state.constellations[id]) return; // 既に復元済み
  if (!isConstellationRevealed(id)) return; // まだ姿を現していない隠し星座

  if (info.currency === "stardust") {
    if (state.stardust >= info.cost) {
      state.stardust -= info.cost;
      state.constellations[id] = true;
      triggerConstellationRestore(id);
    }
  } else if (info.currency === "shard") {
    if (state.shards >= info.cost) {
      state.shards -= info.cost;
      state.constellations[id] = true;
      triggerConstellationRestore(id);
    }
  }
}

// 星座復元演出の開始
function triggerConstellationRestore(id) {
  const info = CONSTELLATIONS_INFO[id];
  sound.playConstellation();

  // 黄道十二星座の最後の1つを復元した瞬間、隠し星座が姿を現す
  const hiddenRevealed = info.group === "zodiac" &&
    Object.keys(CONSTELLATIONS_INFO).some(key => CONSTELLATIONS_INFO[key].hidden && isConstellationRevealed(key) && !state.constellations[key]);
  if (hiddenRevealed) {
    showToast(`十二星座がそろった…！ 夜空に隠された星座が姿を現しました。`);
  } else {
    showToast(`星座「${info.name}」が夜空に復元されました！`);
  }

  // その星座の各星の位置に華やかなエフェクトを発生させる
  const color = info.color || "#ffd700";
  info.stars.forEach(star => {
    const { x: px, y: py } = skyPoint(star);
    for (let i = 0; i < 15; i++) {
      particles.push(new Particle(px, py, color));
    }
  });

  updateUI();
  saveGame();
}

// 超新星爆発（プレステージ）時の獲得破片数計算
// 超新星爆発（プレステージ）の獲得量の設定
// 獲得破片 = base × (今回の累計星屑 / threshold) ^ exponent
const PRESTIGE = {
  threshold: 1e6, // 超新星爆発に必要な今回の累計星屑
  base: 15,
  exponent: 0.5
};

function getPrestigeGain() {
  if (state.totalStardust < PRESTIGE.threshold) return 0;
  return Math.floor(PRESTIGE.base * Math.pow(state.totalStardust / PRESTIGE.threshold, PRESTIGE.exponent) * getShopEffect("crystal"));
}

// プレステージ実行
async function performPrestige() {
  if (getPrestigeGain() <= 0) return;

  const ok = await showConfirm({
    icon: "nova",
    title: "超新星爆発を起こしますか？",
    message: "集めた星屑・観測技術・設備はすべてリセットされますが、流星の破片を獲得し、今後より高効率でスタートできます。星座・破片の工房・実績はそのまま残ります。",
    okText: `爆発させる (破片 +${getPrestigeGain()})`
  });

  // 確認中も星屑は増え続けるため、獲得数は確定時点で計算し直す
  const gain = getPrestigeGain();
  if (ok && gain > 0) {
    sound.playPrestige();

    // 破片の追加
    state.shards += gain;
    state.totalShardsEarned += gain;

    state.stats.prestiges += 1;
    state.stats.bestPrestige = Math.max(state.stats.bestPrestige, gain);

    // リセット処理（stardust、tech、equipを初期化。星座・破片・ショップ・統計・実績・音声は維持）
    // 破片ショップの「星屑の記憶」「技術の継承」の分だけ、最初から持った状態で始める
    state.stardust = getShopEffect("memory");
    state.totalStardust = 0;
    state.tech = JSON.parse(JSON.stringify(INITIAL_STATE.tech));
    Object.assign(state.tech, getShopEffect("inherit"));
    state.equip = JSON.parse(JSON.stringify(INITIAL_STATE.equip));

    // プレステージ特別エフェクト（画面全体に白いフラッシュと大量のパーティクル）
    for (let i = 0; i < 150; i++) {
      particles.push(new Particle(
        Math.random() * viewW,
        Math.random() * viewH,
        Math.random() > 0.5 ? "#00ffff" : "#ffffff"
      ));
    }

    showToast(`超新星爆発完了！破片を ${gain} 個手に入れました。`);

    updateUI();
    saveGame();
  }
}

// --- 9. UI のバインディング & 動的アップデート ---

// トースト通知を表示
let toastTimer = null;
function showToast(text) {
  const toast = document.getElementById("toast");
  toast.innerText = text;
  toast.classList.add("show");

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, 3000);
}

// 確認ダイアログ（ブラウザ標準の confirm の代わり）。OKなら true で解決する
const confirmModal = document.getElementById("confirm-modal");
let confirmResolve = null;

function showConfirm({ icon: iconName = "sparkle", title, message, okText = "OK", cancelText = "やめる", danger = false }) {
  document.getElementById("confirm-icon").innerHTML = icon(iconName);
  document.getElementById("confirm-title").textContent = title;
  document.getElementById("confirm-message").textContent = message;
  const okBtn = document.getElementById("confirm-ok");
  okBtn.textContent = okText;
  okBtn.classList.toggle("danger", danger);
  document.getElementById("confirm-cancel").textContent = cancelText;

  confirmModal.classList.add("show");
  document.getElementById("confirm-cancel").focus();

  return new Promise(resolve => {
    confirmResolve = resolve;
  });
}

function closeConfirm(result) {
  if (!confirmResolve) return;
  confirmModal.classList.remove("show");
  confirmResolve(result);
  confirmResolve = null;
}

document.getElementById("confirm-ok").addEventListener("click", () => closeConfirm(true));
document.getElementById("confirm-cancel").addEventListener("click", () => closeConfirm(false));
// 背景（ダイアログの外側）クリックやEscキーでキャンセル
confirmModal.addEventListener("click", (e) => {
  if (e.target === confirmModal) closeConfirm(false);
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeConfirm(false);
});

// まとめ買い切り替えボタン（技術強化・観測設備の両タブで共通の設定）
document.querySelectorAll(".buy-amount-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const value = btn.dataset.amount;
    buyAmount = value === "max" ? "max" : Number(value);
    document.querySelectorAll(".buy-amount-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.amount === value);
    });
    updateUI();
  });
});

// タブの切り替え処理
const tabButtons = document.querySelectorAll(".tab-btn");
const tabPanes = document.querySelectorAll(".tab-pane");

tabButtons.forEach(btn => {
  btn.addEventListener("click", () => {
    tabButtons.forEach(b => b.classList.remove("active"));
    tabPanes.forEach(p => p.classList.remove("active"));

    btn.classList.add("active");
    const targetId = btn.getAttribute("data-tab");
    document.getElementById(targetId).classList.add("active");
    if (targetId === "record-tab" && unseenAchievements > 0) {
      unseenAchievements = 0;
      renderAchievements();
    }

    sound.init(); // ユーザーの初回UI操作に合わせてAudioContextの初期化を試みる
  });
});

// UI表示切り替え（観測モード）
const controlPanel = document.getElementById("control-panel");
const viewModeBtn = document.getElementById("view-mode-btn");
const restoreUiBtn = document.getElementById("restore-ui-btn");

viewModeBtn.addEventListener("click", () => {
  controlPanel.classList.add("hidden");
  restoreUiBtn.classList.add("show");
  updateSkyTarget();
});

restoreUiBtn.addEventListener("click", () => {
  controlPanel.classList.remove("hidden");
  restoreUiBtn.classList.remove("show");
  updateSkyTarget();
});

// 音声切り替え
const soundToggle = document.getElementById("sound-toggle");
soundToggle.addEventListener("change", (e) => {
  state.soundEnabled = e.target.checked;
  saveGame();
});

// 数の表記の切り替え
const notationButtons = document.querySelectorAll("[data-notation]");
notationButtons.forEach(btn => btn.addEventListener("click", () => {
  if (state.notation === btn.dataset.notation) return;
  state.notation = btn.dataset.notation;
  saveGame();
  updateUI();
}));

function syncNotationButtons() {
  notationButtons.forEach(btn => {
    const on = btn.dataset.notation === state.notation;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

// データ初期化
const resetBtn = document.getElementById("reset-game-btn");
resetBtn.addEventListener("click", async () => {
  const ok = await showConfirm({
    icon: "warning",
    title: "観測データを消去しますか？",
    message: "星座の復元状況や流星の破片も含め、完全に最初からになります。この操作は取り消せません。",
    okText: "消去する",
    danger: true
  });
  if (ok) {
    // 流星群・タイマー・画面上の流れ星などもまとめて最初に戻すため、読み込み直す
    resetting = true;
    [SAVE_KEY, SAVE_KEY + "_corrupted"].forEach(key => {
      try { localStorage.removeItem(key); } catch (e) { }
    });
    location.reload();
  }
});

// プレステージボタンの紐付け
document.getElementById("prestige-btn").addEventListener("click", performPrestige);

// カードのDOM参照キャッシュ
// 毎回 innerHTML で作り直すとクリック中の要素が差し替わって購入が空振りするため、
// カードは初回だけ生成し、以降は数値・状態だけを書き換える
const techCards = {};
const shopCards = {};
const achievementCards = {};
const equipCards = {};
const constCards = {};

// 値が変わったときだけ書き換える（不要な再描画を避ける）
function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function setHTML(el, html) {
  if (el.dataset.html !== html) {
    el.innerHTML = html;
    el.dataset.html = html;
  }
}

// 技術強化・設備で共通のカードを生成
// currency: "stardust"（星屑で払う）か "shard"（破片で払う）
function createUpgradeCard(container, info, onClick, currency = "stardust") {
  const card = document.createElement("div");
  card.className = "upgrade-card";
  card.addEventListener("click", onClick);

  card.innerHTML = `
    <div class="upgrade-icon">${icon(info.icon)}</div>
    <div class="upgrade-details">
      <div class="upgrade-title-row">
        <span class="upgrade-name">${info.name}</span>
        <span class="upgrade-level"></span>
      </div>
      <span class="upgrade-desc">${info.desc}</span>
      <span class="upgrade-effect"></span>
    </div>
    <div class="upgrade-cost-btn">
      <span class="cost-label"></span>
      <div class="cost-value-container">
        <span class="cost-val"></span>
        ${currency === "shard" ? `<span class="cost-coin coin-shard">${icon("shard")}</span>` : `<span class="cost-coin" style="color: var(--color-stardust);">✦</span>`}
      </div>
    </div>
  `;
  container.appendChild(card);

  return {
    card,
    currency,
    level: card.querySelector(".upgrade-level"),
    effect: card.querySelector(".upgrade-effect"),
    costBtn: card.querySelector(".upgrade-cost-btn"),
    costLabel: card.querySelector(".cost-label"),
    cost: card.querySelector(".cost-val")
  };
}

// カードの表示内容を更新（purchase: まとめ買いの {count, cost}、isMax: 最大レベル到達で購入不可）
function updateUpgradeCard(refs, levelText, effectText, purchase, isMax = false) {
  const have = refs.currency === "shard" ? state.shards : state.stardust;
  const canAfford = !isMax && have >= purchase.cost;
  refs.card.classList.toggle("disabled", !canAfford && !isMax);
  refs.card.classList.toggle("maxed", isMax);
  refs.costBtn.classList.toggle("maxed", isMax);
  refs.cost.classList.toggle("cant-afford", !canAfford && !isMax);
  setText(refs.level, levelText);
  setText(refs.effect, effectText);
  const costName = refs.currency === "shard" ? "必要破片" : "必要星屑";
  setText(refs.costLabel, purchase.count > 1 ? `${costName} ×${purchase.count}` : costName);
  if (isMax) setHTML(refs.cost, `${icon("check")}MAX`);
  else setText(refs.cost, formatNumber(purchase.cost));
}

// 技術強化リストの更新
function renderTechList() {
  const container = document.getElementById("tech-list");

  Object.keys(TECH_INFO).forEach(id => {
    const info = TECH_INFO[id];
    if (!techCards[id]) {
      techCards[id] = createUpgradeCard(container, info, () => buyTech(id));
    }
    const level = state.tech[id];
    const isMax = isTechMaxed(id);
    const levelText = isMax ? `Lv.${level} (MAX)` : `Lv.${level}`;
    updateUpgradeCard(techCards[id], levelText, info.getEffect(level), getBulkPurchase(info, level), isMax);
  });
}

// 設備リストの更新
function renderEquipList() {
  const container = document.getElementById("equip-list");
  const spsMult = getSPSMultiplier();

  Object.keys(EQUIP_INFO).forEach(id => {
    const info = EQUIP_INFO[id];
    if (!equipCards[id]) {
      equipCards[id] = createUpgradeCard(container, info, () => buyEquip(id));
    }
    const level = state.equip[id];
    const effectText = `自動収集: +${formatNumber(info.sps * spsMult)}/秒 (合計: +${formatNumber(level * info.sps * spsMult)}/秒)`;
    updateUpgradeCard(equipCards[id], `保有数: ${level}`, effectText, getBulkPurchase(info, level));
  });
}

// 星座グリッドの更新
function renderConstellationList() {
  const container = document.getElementById("constellation-list");

  let lastGroup = null;

  Object.keys(CONSTELLATIONS_INFO).forEach(id => {
    const info = CONSTELLATIONS_INFO[id];

    if (!constCards[id]) {
      // グループが変わる位置に見出しを入れる
      if (info.group !== lastGroup) {
        const heading = document.createElement("div");
        heading.className = "const-group-title";
        heading.textContent = CONSTELLATION_GROUPS[info.group];
        container.appendChild(heading);
      }

      const card = document.createElement("div");
      card.className = "constellation-card";
      // 復元済み・未出現の場合は restoreConstellation 側で弾かれる
      card.addEventListener("click", () => restoreConstellation(id));

      card.innerHTML = `
        <div class="const-star-icon"></div>
        <div class="const-name"></div>
        <div class="const-bonus"></div>
        <div class="const-progress"><div class="const-progress-fill"></div></div>
        <div class="const-btn"></div>
      `;
      container.appendChild(card);
      constCards[id] = {
        card,
        icon: card.querySelector(".const-star-icon"),
        name: card.querySelector(".const-name"),
        bonus: card.querySelector(".const-bonus"),
        progress: card.querySelector(".const-progress"),
        progressFill: card.querySelector(".const-progress-fill"),
        btn: card.querySelector(".const-btn")
      };
    }
    lastGroup = info.group;

    const { card, icon, name, bonus, progress, progressFill, btn } = constCards[id];

    // 姿を現していない隠し星座は正体を伏せる
    const revealed = isConstellationRevealed(id);
    card.classList.toggle("const-hidden", !revealed);
    if (!revealed) {
      setHTML(icon, window.icon("question"));
      setText(name, "？？？");
      setText(bonus, "十二星座がそろうとき、姿を現す");
      setHTML(btn, "未発見");
      card.classList.remove("active-const");
      card.classList.add("cant-afford");
      progress.classList.remove("show");
      return;
    }
    setHTML(icon, constellationIcon(id));
    setText(name, info.name);
    setText(bonus, getConstellationBonusText(info));

    const isUnlocked = state.constellations[id];

    let have = 0;
    let costCoin = "";
    if (info.currency === "stardust") {
      have = state.stardust;
      costCoin = `<span style="color: var(--color-stardust);">✦</span>`;
    } else if (info.currency === "shard") {
      have = state.shards;
      costCoin = `<span class="coin-shard">${window.icon("shard")}</span>`;
    }
    const canAfford = have >= info.cost;

    // 復元までの進み具合（所持数 / コスト）をバーで表示
    progress.classList.toggle("show", !isUnlocked);
    if (!isUnlocked) {
      const pct = `${Math.min(100, (have / info.cost) * 100).toFixed(1)}%`;
      if (progressFill.style.width !== pct) progressFill.style.width = pct;
      progress.title = `${formatNumber(Math.floor(have))} / ${formatNumber(info.cost)}`;
    }

    card.classList.toggle("active-const", isUnlocked);
    card.classList.toggle("cant-afford", !isUnlocked && !canAfford);
    setHTML(btn, isUnlocked ? `${window.icon("check")}復元済み` : `復元: ${formatNumber(info.cost)} ${costCoin}`);
  });
}

// 破片ショップの更新
function renderShopList() {
  const container = document.getElementById("shop-list");
  Object.keys(SHOP_INFO).forEach(id => {
    const info = SHOP_INFO[id];
    if (!shopCards[id]) {
      shopCards[id] = createUpgradeCard(container, info, () => buyShop(id), "shard");
    }
    const level = state.shop[id];
    const isMax = info.maxLevel !== undefined && level >= info.maxLevel;
    // 効果は今の値と、次のレベルの値を 2 行で出す
    const effect = isMax ? info.getEffect(level)
      : level === 0 ? `次: ${info.getEffect(1)}`
      : `${info.getEffect(level)}
次: ${info.getEffect(level + 1)}`;
    updateUpgradeCard(shopCards[id], isMax ? `Lv.${level} (MAX)` : `Lv.${level}`, effect, getBulkPurchase(info, level, 1, state.shards), isMax);
  });
}

// 遊んだ時間の表示（例: 3時間12分）
function formatDuration(ms) {
  const min = Math.floor(ms / 60000);
  if (min < 60) return `${min}分`;
  return `${Math.floor(min / 60)}時間${min % 60}分`;
}

// 統計の行（ラベル, 値を返す関数）
const STATS_ROWS = [
  ["捕まえた流れ星", () => formatNumber(totalCaught())],
  ["　レア / エピック", () => `${formatNumber(state.stats.rare)} / ${formatNumber(state.stats.epic)}`],
  ["　レジェンダリー", () => formatNumber(state.stats.legendary)],
  ["　ドローンが捕まえた数", () => formatNumber(state.stats.drone)],
  ["これまでに集めた星屑", () => formatNumber(Math.floor(state.stats.allTimeStardust))],
  ["これまでに得た破片", () => formatNumber(state.totalShardsEarned)],
  ["超新星爆発の回数", () => `${state.stats.prestiges}回`],
  ["一度に得た破片の最高", () => formatNumber(state.stats.bestPrestige)],
  ["流星群に出会った回数", () => `${state.stats.showers}回`],
  ["次の流星群まで", () => isMeteorShowerActive() ? "開催中！" : `約${Math.max(1, Math.ceil(showerCountdown / 60000))}分`],
  ["復元した星座", () => `${restoredCount()} / ${Object.keys(CONSTELLATIONS_INFO).length}`],
  ["遊んだ時間", () => formatDuration(state.stats.playTime)]
];
const statsCells = [];

function renderStats() {
  const container = document.getElementById("stats-list");
  if (statsCells.length === 0) {
    STATS_ROWS.forEach(([label]) => {
      const row = document.createElement("div");
      row.className = "stats-row" + (label.startsWith("　") ? " sub" : "");
      const name = document.createElement("span");
      name.textContent = label.trim();
      const value = document.createElement("span");
      value.className = "stats-value";
      row.append(name, value);
      container.appendChild(row);
      statsCells.push(value);
    });
  }
  STATS_ROWS.forEach(([, getValue], i) => setText(statsCells[i], getValue()));
}

// 実績の一覧の更新
function renderAchievements() {
  const container = document.getElementById("achievement-list");
  ACHIEVEMENTS.forEach(a => {
    if (!achievementCards[a.id]) {
      const card = document.createElement("div");
      card.className = "achievement-card";
      card.innerHTML = `<div class="achievement-icon"></div><div class="achievement-text"><div class="achievement-name"></div><div class="achievement-desc"></div></div>`;
      card.querySelector(".achievement-name").textContent = a.name;
      card.querySelector(".achievement-desc").textContent = a.desc;
      container.appendChild(card);
      achievementCards[a.id] = { card, icon: card.querySelector(".achievement-icon") };
    }
    const done = !!state.achievements[a.id];
    const refs = achievementCards[a.id];
    refs.card.classList.toggle("done", done);
    setHTML(refs.icon, icon(done ? "trophy" : "lock"));
  });
  const count = getAchievementCount();
  setText(document.getElementById("achievement-summary"), `${count} / ${ACHIEVEMENTS.length}（生産 +${Math.round(count * ACHIEVEMENT_BONUS * 100)}%）`);
  setText(document.getElementById("record-badge"), unseenAchievements > 0 ? String(unseenAchievements) : "");
}

// UIの全体更新
function updateUI() {
  checkAchievements();
  document.getElementById("stardust-val").innerText = formatNumber(Math.floor(state.stardust));
  document.getElementById("stardust-per-sec").innerText = `毎秒 +${formatNumber(getSPS())}`;
  document.getElementById("shard-val").innerText = formatNumber(state.shards);

  // 破片ボーナス表示 (+10% / 累計獲得1破片)
  const shardBonusPct = Math.round(state.totalShardsEarned * SHARD_BONUS_PER_SHARD * 100);
  document.getElementById("shard-bonus").innerText = `ボーナス +${formatNumber(shardBonusPct)}%`;
  setText(document.getElementById("prestige-shard-effect"), `生産力 +${Math.round(SHARD_BONUS_PER_SHARD * 100)}%`);

  // プレステージ関連の数値更新
  // 破片の獲得量は「今回の累計星屑」で決まるため、所持数ではなく累計を表示
  document.getElementById("prestige-current-stardust").innerText = formatNumber(Math.floor(state.totalStardust));
  const gain = getPrestigeGain();
  document.getElementById("prestige-gain-shards").innerText = `+${gain}`;

  const prestigeBtn = document.getElementById("prestige-btn");
  if (gain > 0) {
    prestigeBtn.removeAttribute("disabled");
    prestigeBtn.innerText = `超新星爆発を起こす (破片 +${gain})`;
  } else {
    prestigeBtn.setAttribute("disabled", "true");
    prestigeBtn.innerText = `超新星爆発 (今回の累計星屑 ${formatNumber(PRESTIGE.threshold)} 以上で可能)`;
  }

  soundToggle.checked = state.soundEnabled;
  syncNotationButtons();

  // タブごとのレンダリング
  renderTechList();
  renderEquipList();
  renderConstellationList();
  renderShopList();
  renderStats();
  renderAchievements();
}

// --- 10. メインループ & 描画処理 ---

let lastTime = 0;
let spsAccumulator = 0;

// UI更新の間引き（毎フレームではなく一定間隔で反映）
const UI_UPDATE_INTERVAL = 100; // ミリ秒
let uiDirty = false;
let statsTimer = 0;
let uiTimer = 0;

// 60fps の 1 フレームの長さ。動きはこれを 1 とした倍率で進める
const FRAME_MS = 1000 / 60;
// これより長い間フレームが止まっていたら（タブを裏に回した・スリープなど）、その間は進めない
const MAX_FRAME_GAP = 500;
// ゲーム内の時計（止まっていた時間を含まない）。流れ星の尾の長さに使う
let gameClock = 0;

function gameLoop(timestamp) {
  if (!lastTime) lastTime = timestamp;
  let deltaTime = timestamp - lastTime;
  lastTime = timestamp;
  if (deltaTime > MAX_FRAME_GAP) {
    // 別のタブや最小化で止まっていた間は、自動収集の分だけをまとめて足す（流れ星や時計は進めない）
    const away = Math.floor((getSPS() * deltaTime) / 1000);
    if (away > 0) { addStardust(away); uiDirty = true; }
  }
  if (deltaTime < 0 || deltaTime > MAX_FRAME_GAP) deltaTime = 0;
  gameClock += deltaTime;
  state.stats.playTime += deltaTime;
  const f = deltaTime / FRAME_MS;

  // --- A. 更新処理 (Update) ---

  // 自動収集(SPS)の加算処理
  const sps = getSPS();
  spsAccumulator += (sps * deltaTime) / 1000;
  if (spsAccumulator >= 1) {
    const integerGain = Math.floor(spsAccumulator);
    addStardust(integerGain);
    spsAccumulator -= integerGain;
    uiDirty = true;
  }

  uiTimer += deltaTime;
  statsTimer += deltaTime;
  if (statsTimer >= 1000) {
    statsTimer = 0;
    uiDirty = true;
  }
  if (uiDirty && uiTimer >= UI_UPDATE_INTERVAL) {
    uiTimer = 0;
    uiDirty = false;
    updateUI();
  }

  // 流星群イベントの処理（スポナーより先に開催状態を更新）
  handleMeteorShower(deltaTime);

  // 流れ星スポナーの処理
  handleSpawning(deltaTime);

  // 自動捕獲ドローンの処理
  handleDrone(deltaTime);

  // 流れ星の更新
  for (let i = shootingStars.length - 1; i >= 0; i--) {
    const star = shootingStars[i];
    star.update(f);
    if (star.dead) {
      shootingStars.splice(i, 1);
    }
  }

  // パーティクルの更新
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.update(f);
    if (p.alpha <= 0) {
      particles.splice(i, 1);
    }
  }

  // 浮遊テキストの更新
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.update(f);
    if (ft.alpha <= 0) {
      floatingTexts.splice(i, 1);
    }
  }

  stepSky(f);

  // --- B. 描画処理 (Draw) ---
  ctx.clearRect(0, 0, viewW, viewH);

  // 0. 流星群の開催中は夜空をうっすら明るくする
  drawMeteorShowerGlow();

  // 1. 星背景の描画（瞬き）
  stars.forEach(star => {
    star.twinklePhase += star.twinkleSpeed * f;
    // サイン波を使って明滅させる
    star.alpha = star.baseAlpha * (0.6 + 0.4 * Math.sin(star.twinklePhase));

    ctx.save();
    ctx.globalAlpha = star.alpha;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // 2. 解放済み星座の描画（狭い夜空では星を小さく）
  const constStarRadius = Math.max(2.2, Math.min(4, Math.min(sky.w, sky.h) / 110));
  Object.keys(CONSTELLATIONS_INFO).forEach(id => {
    if (!state.constellations[id]) return;

    const info = CONSTELLATIONS_INFO[id];

    ctx.save();
    // 星座の主星を結ぶ線を淡く描画
    ctx.strokeStyle = "rgba(0, 255, 255, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.shadowBlur = 8;
    ctx.shadowColor = "rgba(0, 255, 255, 0.5)";

    info.lines.forEach(pair => {
      const s1 = info.stars[pair[0]];
      const s2 = info.stars[pair[1]];
      const p1 = skyPoint(s1);
      const p2 = skyPoint(s2);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    });

    // 星座の主星を描画（隠し星座などは専用の色）
    const starColor = info.color || "#ffd700";
    info.stars.forEach(star => {
      ctx.fillStyle = starColor;
      ctx.shadowColor = starColor;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      const p = skyPoint(star);
      ctx.arc(p.x, p.y, constStarRadius, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  });

  // 3. 流れ星の描画
  shootingStars.forEach(star => star.draw());

  // 4. パーティクルの描画
  particles.forEach(p => p.draw());

  // 5. 浮遊テキストの描画
  floatingTexts.forEach(ft => ft.draw());

  // 次フレームの予約
  requestAnimationFrame(gameLoop);
}

// --- 11. セーブ & ロード管理 ---

// データ初期化でページを読み込み直す間に、古い状態を書き戻さないためのフラグ
let resetting = false;

function saveGame() {
  if (resetting) return;
  state.showerCountdown = Math.round(showerCountdown);
  state.showerRemaining = Math.round(showerRemaining);
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch (e) {
    console.error("セーブに失敗しました", e);
  }
}

// 数値の項目を、壊れた値（NaN・負の数・文字列など）なら既定値に戻す
function sanitizeNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function sanitizeState() {
  state.showerCountdown = Number.isFinite(Number(state.showerCountdown)) ? Number(state.showerCountdown) : -1;
  state.showerRemaining = Math.min(getShowerDuration(), sanitizeNumber(state.showerRemaining));
  ["stardust", "totalStardust", "shards", "totalShardsEarned"].forEach(key => {
    state[key] = sanitizeNumber(state[key]);
  });
  ["tech", "equip"].forEach(group => {
    Object.keys(INITIAL_STATE[group]).forEach(key => {
      state[group][key] = Math.floor(sanitizeNumber(state[group][key]));
    });
  });
  Object.keys(INITIAL_STATE.constellations).forEach(key => {
    state.constellations[key] = state.constellations[key] === true;
  });
  ["shop", "stats"].forEach(group => {
    Object.keys(INITIAL_STATE[group]).forEach(key => {
      state[group][key] = sanitizeNumber(state[group][key]);
    });
    // 定義にない項目は捨てる
    Object.keys(state[group]).forEach(key => {
      if (!(key in INITIAL_STATE[group])) delete state[group][key];
    });
  });
  Object.keys(SHOP_INFO).forEach(id => {
    const max = SHOP_INFO[id].maxLevel;
    state.shop[id] = Math.floor(max !== undefined ? Math.min(max, state.shop[id]) : state.shop[id]);
  });
  const achieved = {};
  ACHIEVEMENTS.forEach(a => { if (state.achievements[a.id] === true) achieved[a.id] = true; });
  state.achievements = achieved;
  state.soundEnabled = state.soundEnabled !== false;
  state.notation = state.notation === "suffix" ? "suffix" : "sci";
  state.saveVersion = SAVE_VERSION;
}

function loadGame() {
  state = JSON.parse(JSON.stringify(INITIAL_STATE));
  let savedData = null;
  try {
    savedData = localStorage.getItem(SAVE_KEY);
  } catch (e) {
    console.error(e);
  }
  if (!savedData) return;

  let parsed;
  try {
    parsed = JSON.parse(savedData);
    if (!parsed || typeof parsed !== "object") throw new Error("invalid save");
  } catch (e) {
    // 壊れたデータは消さずに別のキーへ退避し、初期状態で始める
    console.error("セーブデータの読み込みに失敗しました", e);
    try { localStorage.setItem(SAVE_KEY + "_corrupted", savedData); } catch (err) { }
    setTimeout(() => showToast("セーブデータが壊れていたため、最初から始めます。"), 0);
    return;
  }

  // 初期値とマージ（新しい項目が増えても古いセーブを読めるように、1 段目のオブジェクトはキーごとに）
  Object.keys(INITIAL_STATE).forEach(key => {
    const base = INITIAL_STATE[key];
    if (base !== null && typeof base === "object") {
      state[key] = Object.assign(JSON.parse(JSON.stringify(base)), parsed[key] || {});
    } else if (parsed[key] !== undefined) {
      state[key] = parsed[key];
    }
  });

  // 累計獲得破片数が無い旧セーブ：所持数＋星座に使った分から復元
  if (parsed.totalShardsEarned === undefined) {
    let spent = 0;
    Object.keys(CONSTELLATIONS_INFO).forEach(id => {
      const info = CONSTELLATIONS_INFO[id];
      if (info.currency === "shard" && state.constellations[id]) spent += info.cost;
    });
    state.totalShardsEarned = sanitizeNumber(state.shards) + spent;
  }

  // 統計が無い旧セーブ: これまでに集めた星屑は、少なくとも今回の累計ぶんはある
  if (!parsed.stats) state.stats.allTimeStardust = sanitizeNumber(state.totalStardust);

  sanitizeState();
  showToast("天体データをロードしました。");
}

// 定期オートセーブ (10秒ごと)
setInterval(saveGame, 10000);

// タブを閉じる・裏に回すときにもセーブ（直近の進行を失わないため）
window.addEventListener("pagehide", saveGame);
window.addEventListener("beforeunload", saveGame);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") saveGame();
});

// --- 11.5 版の表示と変更の記録 ---
const versionBtn = document.getElementById("version-btn");
const changelogModal = document.getElementById("changelog-modal");
versionBtn.textContent = `v${APP_VERSION}`;

// 変更の記録は version.json にまとめてある（file:// で開いたときなど、読めなければ版だけ出す）
async function openChangelog() {
  const list = document.getElementById("changelog-list");
  list.textContent = "読み込み中…";
  changelogModal.classList.add("show");
  document.getElementById("changelog-close").focus();
  try {
    const res = await fetch(`version.json?v=${APP_VERSION}`, { cache: "no-cache" });
    const data = await res.json();
    list.textContent = "";
    data.history.forEach(entry => {
      const block = document.createElement("section");
      block.className = "changelog-entry";
      const head = document.createElement("div");
      head.className = "changelog-head";
      head.textContent = `v${entry.version}`;
      const date = document.createElement("span");
      date.className = "changelog-date";
      date.textContent = entry.date;
      head.appendChild(date);
      const ul = document.createElement("ul");
      entry.changes.forEach(change => {
        const li = document.createElement("li");
        li.textContent = change;
        ul.appendChild(li);
      });
      block.append(head, ul);
      list.appendChild(block);
    });
  } catch (e) {
    list.textContent = `いまの版は v${APP_VERSION} です。変更の記録を読み込めませんでした。`;
  }
}

function closeChangelog() {
  changelogModal.classList.remove("show");
}

versionBtn.addEventListener("click", openChangelog);
document.getElementById("changelog-close").addEventListener("click", closeChangelog);
changelogModal.addEventListener("click", (e) => {
  if (e.target === changelogModal) closeChangelog();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeChangelog();
});

// --- 12. ゲームの起動 ---
loadGame();
// 保存してあった流星群のタイマーを戻す
if (state.showerRemaining > 0) {
  startMeteorShower(state.showerRemaining);
} else if (state.showerCountdown >= 0) {
  showerCountdown = Math.min(state.showerCountdown, METEOR_SHOWER.maxInterval);
}
updateSkyTarget();
sky = { ...skyTarget };
updateUI();
requestAnimationFrame(gameLoop);

// ホーム画面に追加して使えるよう、サービスワーカーを登録する（file:// では動かないので http(s) のときだけ）
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(e => console.error("サービスワーカーの登録に失敗しました", e));
  });
}
