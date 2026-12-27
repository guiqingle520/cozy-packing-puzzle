// 「每日一箱」与「无尽随机收纳箱」100% 有解程序化关卡生成器
import { areCellsAdjacent, areShapesEquivalent, rotateCells } from "./geometry.js";

const DECOR_LABELS = {
  bow: "蝴蝶结丝带",
  plant: "多肉小盆栽",
  lamp: "暖黄小台灯",
  buckle: "黄铜卡扣",
  strap: "背包圆角",
};
const MAX_GENERATED_PIECE_CELLS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

// Mulberry32 确定性随机数生成器
function createRng(seedNum) {
  let a = seedNum >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * @param {Date} [now] 当前时刻
 * @returns {string} 北京时间日期键（YYYY-MM-DD）
 */
export function getTodayDateKey(now = new Date()) {
  return new Date(now.getTime() + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * @param {Date} [now] 当前时刻
 * @returns {number} 距下一次北京时间午夜的毫秒数
 */
export function millisecondsUntilDailyReset(now = new Date()) {
  const beijingTime = now.getTime() + BEIJING_OFFSET_MS;
  const nextMidnight = (Math.floor(beijingTime / DAY_MS) + 1) * DAY_MS;
  return nextMidnight - beijingTime;
}

/**
 * 从已完成的今天或昨天起算，沿日期键逐日向前查找。
 * @param {Object} [dailyMap] 按日期键存储的打卡记录
 * @param {string} [todayKey] 当前北京时间日期键
 * @returns {number} 连续打卡天数
 */
export function computeDailyStreak(dailyMap = {}, todayKey = getTodayDateKey()) {
  const cursor = new Date(`${todayKey}T00:00:00Z`);
  const dateKey = () => cursor.toISOString().slice(0, 10);
  const previousDay = () => cursor.setUTCDate(cursor.getUTCDate() - 1);

  if (!dailyMap[dateKey()]) previousDay();
  let streak = 0;
  while (dailyMap[dateKey()]) {
    streak++;
    previousDay();
  }
  return streak;
}

export function formatShortDate(dateKey) {
  const parts = dateKey.split("-");
  if (parts.length === 3) return `${parts[1]} / ${parts[2]}`;
  return dateKey;
}

// 8 套治愈系主题模板池（涵盖四季场景、音效氛围与专属物件池）
const DAILY_THEMES = [
  {
    key: "bento",
    title: "晨光手作便当",
    emoji: "🍙",
    weather: "cozy_day",
    ambient: "breeze",
    theme: {
      boxBg: "#e9d4b4",
      boxBorder: "#b58b5b",
      cellBg: "#f9efde",
      cellStroke: "#dac39e",
      ribbon: "#eb9d7f",
      label: "每日木便当",
    },
    intro: "清晨的阳光洒在料理台上，把今日份的元气美味整齐装进便当盒吧。",
    winTitle: "香气满满的一天",
    winStory: "便当盒扣好的瞬间，窗外的麻雀刚好落上枝头。带着亲手整理的小确幸出门，今天也一定会有好事发生。",
    decorPool: ["bow"],
    items: [
      { id: "onigiri", name: "海苔三角饭团", kind: "onigiri", color: "#fff5e1", accent: "#6e8f65" },
      { id: "sandwich", name: "鲜果三明治", kind: "sandwich", color: "#fde1dc", accent: "#e06d70" },
      { id: "tamago", name: "厚烧玉子卷", kind: "tamago", color: "#fae18e", accent: "#d89c3b" },
      { id: "sausage", name: "小章鱼香肠", kind: "sausage", color: "#f2a684", accent: "#c85b42" },
      { id: "baguette", name: "迷你黄油法棍", kind: "baguette", color: "#f0c98d", accent: "#b57d3c" },
      { id: "tart", name: "水果小蛋挞", kind: "tart", color: "#f8e29b", accent: "#d9923d" },
      { id: "jam", name: "迷你草莓酱", kind: "jam", color: "#f5c4c7", accent: "#c95b65" },
      { id: "roll", name: "抹茶小蛋卷", kind: "roll", color: "#cfe3be", accent: "#658f4f" },
      { id: "cookies", name: "杏仁小曲奇", kind: "cookies", color: "#f6df98", accent: "#c49234" },
      { id: "honey", name: "小熊蜂蜜瓶", kind: "honey", color: "#f6d18a", accent: "#c9852e" },
    ],
  },
  {
    key: "rain_desk",
    title: "听雨手账抽屉",
    emoji: "📓",
    weather: "rain",
    ambient: "rain",
    theme: {
      boxBg: "#d8cbb8",
      boxBorder: "#8c7762",
      cellBg: "#f6f0e4",
      cellStroke: "#cfc1ad",
      ribbon: "#8ebcd4",
      label: "听雨文具匣",
    },
    intro: "窗外下着温柔的小雨，伴着雨声把书桌抽屉里的文具宝贝收拾妥当吧。",
    winTitle: "雨声里的整齐角落",
    winStory: "抽屉推合发出温润的木头声响，每一卷胶带与钢笔都安安静静躺在原位。泡一杯热茶，正好写下半页心情。",
    decorPool: ["plant", "lamp"],
    items: [
      { id: "watercolor", name: "便携水彩盒", kind: "watercolor", color: "#cbe1ec", accent: "#5489a6" },
      { id: "notebook", name: "亚麻手账本", kind: "notebook", color: "#f2d6c4", accent: "#bd7451" },
      { id: "origami", name: "千纸鹤折纸", kind: "origami", color: "#f5e3a4", accent: "#c99c38" },
      { id: "penbox", name: "复古钢笔盒", kind: "penbox", color: "#d4dce8", accent: "#5b6f8f" },
      { id: "washi", name: "和纸胶带组", kind: "washi", color: "#e6d1eb", accent: "#966ba1" },
      { id: "ruler", name: "胡桃木直尺", kind: "ruler", color: "#d6e5c7", accent: "#6c9152" },
      { id: "scissors", name: "手账小剪刀", kind: "shears", color: "#ebd0ce", accent: "#b36260" },
      { id: "maple", name: "红枫叶书签", kind: "tags", color: "#f2b8a2", accent: "#bd5b3e" },
      { id: "postcard", name: "风景明信片", kind: "postcard", color: "#f2cfc0", accent: "#bd6d51" },
      { id: "starbook", name: "灵感速写本", kind: "starbook", color: "#d0d8eb", accent: "#54699e" },
    ],
  },
  {
    key: "cat_box",
    title: "橘猫呼噜纸箱",
    emoji: "🐱",
    weather: "cat",
    ambient: "purr",
    hasCat: true,
    theme: {
      boxBg: "#e8cfa9",
      boxBorder: "#ad8453",
      cellBg: "#fbf2e1",
      cellStroke: "#d8be98",
      ribbon: "#eb9d7f",
      label: "呼噜猫窝箱",
    },
    intro: "小橘猫又团在纸箱里打盹啦！轻轻绕开它，把心爱的小玩具塞满周围吧。",
    winTitle: "被猫咪认可的收纳",
    winStory: "小橘猫抖了抖毛茸茸的耳朵，把下巴垫在刚放好的软毯边继续呼噜呼噜。这一箱的温暖，刚好够做个甜甜的午梦。",
    decorPool: [],
    items: [
      { id: "wand", name: "羽毛逗猫棒", kind: "wand", color: "#cde3d0", accent: "#5e8f65" },
      { id: "catmat", name: "猫爪抓抓垫", kind: "catmat", color: "#f2d2a7", accent: "#b57c3f" },
      { id: "yarn", name: "粉色毛线团", kind: "yarn", color: "#f5ccd1", accent: "#c96e7d" },
      { id: "fish", name: "铃铛小鱼干", kind: "fish", color: "#c8dff0", accent: "#5a8ab0" },
      { id: "catnip", name: "猫薄荷方枕", kind: "catnip", color: "#d4e6c1", accent: "#6c9449" },
      { id: "blanket", name: "软糯午睡毯", kind: "blanket", color: "#e6d2ed", accent: "#9a6ea8" },
      { id: "mugset", name: "猫咪马克杯", kind: "teatin", color: "#fce0d6", accent: "#c96f5b" },
      { id: "bell", name: "黄铜小摇铃", kind: "lantern", color: "#f5e3ad", accent: "#bd8d31" },
      { id: "pouch", name: "零食小布袋", kind: "linen", color: "#cbdce8", accent: "#527c9e" },
    ],
  },
  {
    key: "garden",
    title: "晴日阳台花箱",
    emoji: "🌿",
    weather: "cozy_day",
    ambient: "breeze",
    theme: {
      boxBg: "#d6dec8",
      boxBorder: "#7a9064",
      cellBg: "#f4f7ee",
      cellStroke: "#bfcbae",
      ribbon: "#e8b95f",
      label: "晴日园艺托",
    },
    intro: "微风拂过绿叶，把花铲、种子和小花盆井井有条地收进木托盘里吧。",
    winTitle: "阳光与泥土的清香",
    winStory: "工具归位后，阳台看上去清爽极了。刚浇过水的小多肉挂着晶莹水珠，像是在悄悄对你说谢谢。",
    decorPool: ["buckle", "plant"],
    items: [
      { id: "watering", name: "马口铁喷壶", kind: "watering", color: "#c6dfe6", accent: "#518696" },
      { id: "pots", name: "红陶小花盆", kind: "pots", color: "#ecc4a7", accent: "#b86d48" },
      { id: "trowel", name: "木柄小花铲", kind: "trowel", color: "#d9e3c6", accent: "#6e8b4e" },
      { id: "seeds", name: "四季花种袋", kind: "seeds", color: "#f5e3ad", accent: "#c49639" },
      { id: "shears", name: "修枝园艺剪", kind: "shears", color: "#ebd0ce", accent: "#b36260" },
      { id: "soil", name: "松针营养土", kind: "soil", color: "#dfd0bd", accent: "#8a6d52" },
      { id: "tags", name: "手写植物牌", kind: "tags", color: "#f2dec0", accent: "#a87e45" },
      { id: "sunhat", name: "编织遮阳帽", kind: "sunhat", color: "#f9e4ad", accent: "#c49435" },
      { id: "gloves", name: "棉麻护手手套", kind: "fleece", color: "#d4e6c7", accent: "#628f4e" },
    ],
  },
  {
    key: "cafe",
    title: "暖香手冲咖啡盘",
    emoji: "☕",
    weather: "autumn_warm",
    ambient: "hearth",
    theme: {
      boxBg: "#d6c3ae",
      boxBorder: "#7a5e44",
      cellBg: "#f6eee2",
      cellStroke: "#cbb59d",
      ribbon: "#cf7d59",
      label: "暖香咖啡盘",
    },
    intro: "磨豆机转出醇厚香气，为自己布置一盘仪式感满满的午后咖啡角吧。",
    winTitle: "刚刚好的萃取时光",
    winStory: "热气袅袅升起，配一块酥脆的肉桂饼干。窗外云卷云舒，这一方小小的木托盘装下了整个下午的惬意。",
    decorPool: ["lamp", "bow"],
    items: [
      { id: "dripper", name: "陶瓷手冲杯", kind: "watercolor", color: "#e8eff5", accent: "#5c7d99" },
      { id: "beans", name: "烘焙咖啡豆", kind: "soil", color: "#d9c3b0", accent: "#785035" },
      { id: "kettle", name: "细口手冲壶", kind: "watering", color: "#d4dce8", accent: "#5a6e8f" },
      { id: "cinnamon", name: "焦糖肉桂卷", kind: "cinnamon", color: "#e6cdb0", accent: "#9e6b3f" },
      { id: "macaron", name: "法式马卡龙", kind: "macaron", color: "#ebd3ec", accent: "#9e6fa8" },
      { id: "candle", name: "琥珀香薰烛", kind: "lantern", color: "#f7e6b2", accent: "#c79a3a" },
      { id: "tangerine", name: "蜜渍小柑橘", kind: "tart", color: "#f7caa1", accent: "#d47d3b" },
      { id: "piping", name: "鲜奶油裱花", kind: "piping", color: "#d6e5ed", accent: "#5e8da8" },
      { id: "cakeknife", name: "甜点分切刀", kind: "cakeknife", color: "#fbe8d2", accent: "#c98b55" },
    ],
  },
  {
    key: "star_camp",
    title: "萤火星空行囊",
    emoji: "⛺",
    weather: "night",
    ambient: "night",
    theme: {
      boxBg: "#cbd4e0",
      boxBorder: "#5d6f8a",
      cellBg: "#f0f3f7",
      cellStroke: "#bec9d8",
      ribbon: "#f2cf6c",
      label: "观星登山包",
    },
    intro: "今晚有流星雨！避开背包卡扣，把观星与露营装备稳稳打包好吧。",
    winTitle: "向着银河出发",
    winStory: "拉上背包拉链，萤火虫在草尖一闪一闪。帐篷外的夜空澄澈如洗，每一件精心收纳的装备都派上了用场。",
    decorPool: ["strap", "buckle"],
    items: [
      { id: "lantern", name: "复古煤油灯", kind: "lantern", color: "#f7dfa0", accent: "#c9902e" },
      { id: "binoculars", name: "观星望远镜", kind: "binoculars", color: "#c5d6e6", accent: "#4e7094" },
      { id: "flashlight", name: "金属手电筒", kind: "flashlight", color: "#ebd3b2", accent: "#b58143" },
      { id: "sleepingbag", name: "羽绒睡袋卷", kind: "sleepingbag", color: "#d9cee8", accent: "#7e65a1" },
      { id: "thermos", name: "热饮保温壶", kind: "thermos", color: "#cde3e6", accent: "#4e8a94" },
      { id: "stool", name: "折叠露营凳", kind: "stool", color: "#e6cdb2", accent: "#9e7045" },
      { id: "mat", name: "防潮野餐垫", kind: "mat", color: "#d1e3c8", accent: "#638c56" },
      { id: "starbook", name: "四季星图册", kind: "starbook", color: "#d0d8eb", accent: "#54699e" },
      { id: "camera", name: "胶片相机包", kind: "camera", color: "#ebd3be", accent: "#9e6b43" },
    ],
  },
  {
    key: "beach",
    title: "海风假日皮箱",
    emoji: "🏖️",
    weather: "cozy_day",
    ambient: "breeze",
    theme: {
      boxBg: "#e2d4be",
      boxBorder: "#967a5c",
      cellBg: "#faf4e8",
      cellStroke: "#d8c6aa",
      ribbon: "#6fb3cf",
      label: "假日旅行箱",
    },
    intro: "海浪声就在不远处，把草帽、相机和贝壳瓶整整齐齐装进假日皮箱吧。",
    winTitle: "海风吹拂的假期",
    winStory: "皮箱轻轻合上，海鸥掠过晴朗的海岸线。所有关于夏天的蔚蓝记忆，都被妥帖地收藏进了这只箱子里。",
    decorPool: ["buckle"],
    items: [
      { id: "sunhat", name: "宽檐草帽盒", kind: "sunhat", color: "#f5e3ad", accent: "#c49435" },
      { id: "towel", name: "海蓝沙滩巾", kind: "towel", color: "#c5e2ee", accent: "#4c8ea8" },
      { id: "shells", name: "拾贝玻璃瓶", kind: "shells", color: "#f7d4d9", accent: "#cc707e" },
      { id: "sunscreen", name: "清爽防晒乳", kind: "sunscreen", color: "#fae4b8", accent: "#d4983d" },
      { id: "sandals", name: "海滩凉鞋袋", kind: "sandals", color: "#d4e6c7", accent: "#658f4f" },
      { id: "camera", name: "复古拍立得", kind: "camera", color: "#ebd3be", accent: "#9e6b43" },
      { id: "linen", name: "白亚麻衬衫", kind: "linen", color: "#e6eff5", accent: "#6286a1" },
      { id: "journal", name: "航海手账本", kind: "journal", color: "#e6d4ec", accent: "#8f659e" },
      { id: "fan", name: "清凉团扇", kind: "origami", color: "#fce0d6", accent: "#d16b5e" },
    ],
  },
  {
    key: "snow_trip",
    title: "初雪木屋行囊",
    emoji: "🎿",
    weather: "winter",
    ambient: "hearth",
    theme: {
      boxBg: "#ccd9e6",
      boxBorder: "#566e87",
      cellBg: "#f2f7fb",
      cellStroke: "#bdd0e0",
      ribbon: "#e07a6e",
      label: "初雪保暖箱",
    },
    intro: "松枝落满了软绵绵的白雪，把围巾、耳罩与热可可装满冬日行囊吧。",
    winTitle: "壁炉边的冬日暖意",
    winStory: "雪花在窗玻璃上凝成小小冰晶，屋里满是热可可的甜香。被温暖小物填满的冬天，一点儿也不觉得冷。",
    decorPool: ["strap", "bow"],
    items: [
      { id: "goggles", name: "防雾护目镜", kind: "camera", color: "#c9e3ed", accent: "#4b8ba6" },
      { id: "earmuff", name: "毛绒白耳罩", kind: "yarn", color: "#f5d4db", accent: "#c46c7f" },
      { id: "socks", name: "厚绒居家袜", kind: "fleece", color: "#f5ccd1", accent: "#bd6a78" },
      { id: "gloves", name: "滑雪厚手套", kind: "fleece", color: "#f7e4b2", accent: "#c29232" },
      { id: "cocoa", name: "热可可保温杯", kind: "honey", color: "#edd3bc", accent: "#9c6742" },
      { id: "scarf", name: "格纹羊毛围巾", kind: "towel", color: "#d4e6c7", accent: "#628f4e" },
      { id: "sweater", name: "雪花针织毛衣", kind: "blanket", color: "#e6d4ec", accent: "#8c629c" },
      { id: "musicbox", name: "雪夜八音盒", kind: "notebook", color: "#ecd0be", accent: "#ad704e" },
      { id: "chestnut", name: "热乎糖炒栗子", kind: "soil", color: "#dec3ad", accent: "#8c5c3e" },
    ],
  },
];

// 逆运算：求出局部形状 cells，使得 rotateCells(localCells, 0) 为原位，而打乱旋转后能还原
function normalizeBlock(worldCells) {
  let minX = Infinity;
  let minY = Infinity;
  for (const [x, y] of worldCells) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
  }
  return {
    x: minX,
    y: minY,
    cells: worldCells.map(([x, y]) => [x - minX, y - minY]),
  };
}

// 将可用网格 100% 严丝合缝切分为大小 2~4 格的连通多联骨牌
function partitionGrid(cols, rows, blocked, rng) {
  const blockedSet = new Set(blocked.map((b) => `${b.x},${b.y}`));
  const owner = Array.from({ length: rows }, () => Array(cols).fill(-1));
  for (const b of blocked) {
    owner[b.y][b.x] = -2;
  }

  const groups = [];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  // 遍历未分配格子，随机生长 2~4 格连通块
  const allCoords = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!blockedSet.has(`${x},${y}`)) allCoords.push([x, y]);
    }
  }
  // Fisher-Yates 洗牌起点
  for (let i = allCoords.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [allCoords[i], allCoords[j]] = [allCoords[j], allCoords[i]];
  }

  for (const [sx, sy] of allCoords) {
    if (owner[sy][sx] !== -1) continue;
    const gid = groups.length;
    const targetSize = rng() < 0.28 ? 2 : rng() < 0.76 ? 3 : 4;
    const cells = [[sx, sy]];
    owner[sy][sx] = gid;

    while (cells.length < targetSize) {
      const candidates = [];
      for (const [cx, cy] of cells) {
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && owner[ny][nx] === -1) {
            candidates.push([nx, ny]);
          }
        }
      }
      if (!candidates.length) break;
      const pick = candidates[Math.floor(rng() * candidates.length)];
      if (owner[pick[1]][pick[0]] === -1) {
        owner[pick[1]][pick[0]] = gid;
        cells.push(pick);
      }
    }
    groups.push(cells);
  }

  // 消除孤立 1 格块：优先并入合并后不超过 5 格的相邻最小分块
  for (let gid = 0; gid < groups.length; gid++) {
    if (groups[gid].length !== 1) continue;
    const [cx, cy] = groups[gid][0];
    let bestNeighbor = -1;
    let bestLen = Infinity;
    let fallbackNeighbor = -1;
    let fallbackLen = Infinity;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) {
        const ng = owner[ny][nx];
        if (ng >= 0 && ng !== gid && groups[ng].length > 0) {
          const nLen = groups[ng].length;
          if (nLen < MAX_GENERATED_PIECE_CELLS && nLen < bestLen) {
            bestLen = nLen;
            bestNeighbor = ng;
          }
          if (nLen < fallbackLen) {
            fallbackLen = nLen;
            fallbackNeighbor = ng;
          }
        }
      }
    }
    const chosen = bestNeighbor >= 0 ? bestNeighbor : fallbackNeighbor;
    if (chosen >= 0) {
      groups[chosen].push([cx, cy]);
      owner[cy][cx] = chosen;
      groups[gid] = [];
    }
  }

  return groups.filter((g) => g.length >= 2);
}

const MAX_RANDOM_SEED = 1e9;

/**
 * 生成每日一箱或随机挑战关卡
 * @param {object} opts
 * @param {"daily"|"random"} opts.mode
 * @param {string} [opts.dateKey] 例如 "2026-12-25"
 * @param {number} [opts.seed] 随机模式自定义数字种子
 */
export function generateCozyLevel({ mode = "daily", dateKey = getTodayDateKey(), seed = null } = {}) {
  const isDaily = mode === "daily";
  const resolvedSeed = isDaily
    ? null
    : (Number.isInteger(seed) && seed >= 0 ? seed : Math.floor(Math.random() * MAX_RANDOM_SEED));
  const seedKey = isDaily ? `daily:${dateKey}` : `random:${resolvedSeed}`;
  const rng = createRng(hashString(seedKey));

  const tmpl = DAILY_THEMES[Math.floor(rng() * DAILY_THEMES.length)];
  const sizeOptions = [
    { cols: 5, rows: 4 },
    { cols: 5, rows: 5 },
    { cols: 6, rows: 4 },
  ];
  const { cols, rows } = sizeOptions[Math.floor(rng() * sizeOptions.length)];

  // 生成 1~2 个合理且不割裂棋盘的障碍格
  const blocked = [];
  if (tmpl.hasCat) {
    const cx = 1 + Math.floor(rng() * Math.max(1, cols - 3));
    const cy = 1 + Math.floor(rng() * Math.max(1, rows - 2));
    blocked.push(
      { x: cx, y: cy, kind: "cat_head", label: "睡着的小橘猫" },
      { x: cx + 1, y: cy, kind: "cat_body", label: "睡着的小橘猫" }
    );
  } else if (tmpl.decorPool.length > 0) {
    const corners = [
      [0, 0],
      [cols - 1, 0],
      [0, rows - 1],
      [cols - 1, rows - 1],
    ];
    const c1 = corners[Math.floor(rng() * corners.length)];
    const kind1 = tmpl.decorPool[Math.floor(rng() * tmpl.decorPool.length)];
    blocked.push({ x: c1[0], y: c1[1], kind: kind1, label: DECOR_LABELS[kind1] || "固定装饰" });
    if (cols * rows >= 24 && rng() > 0.4) {
      const opp = [cols - 1 - c1[0], rows - 1 - c1[1]];
      const kind2 = tmpl.decorPool[Math.floor(rng() * tmpl.decorPool.length)];
      blocked.push({ x: opp[0], y: opp[1], kind: kind2, label: DECOR_LABELS[kind2] || "固定装饰" });
    }
  }

  let rawGroups = partitionGrid(cols, rows, blocked, rng);
  // 限制物件数不超过主题物件池上限（合并时优先选合并后不超过 5 格的相邻最小块）
  while (rawGroups.length > tmpl.items.length) {
    rawGroups.sort((a, b) => a.length - b.length);
    const small = rawGroups.shift();
    const candidates = rawGroups
      .map((g, i) => ({ i, size: g.length + small.length, adj: areCellsAdjacent(small, g) }))
      .filter((c) => c.adj)
      .sort((a, b) => a.size - b.size);
    const target = candidates.find((c) => c.size <= MAX_GENERATED_PIECE_CELLS) || candidates[0];
    if (target) {
      rawGroups[target.i].push(...small);
    } else {
      rawGroups.push(small);
      break;
    }
  }

  // 若仍存在因连续合并超过 5 格的超大块，将其按相邻小块尽量拆分或重切分（保底不死循环）
  for (let attempt = 0; attempt < 12; attempt++) {
    if (rawGroups.every((g) => g.length <= MAX_GENERATED_PIECE_CELLS)) break;
    const retryGroups = partitionGrid(cols, rows, blocked, rng);
    if (retryGroups.length <= tmpl.items.length && retryGroups.every((g) => g.length <= MAX_GENERATED_PIECE_CELLS)) {
      rawGroups = retryGroups;
      break;
    }
  }

  // 洗牌主题物件池
  const pool = [...tmpl.items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const pieces = [];
  const worldMap = new Map();

  rawGroups.forEach((wCells, idx) => {
    const meta = pool[idx % pool.length];
    const norm = normalizeBlock(wCells);
    // 仅从与解朝向不同形的角度中抽取初始旋转（完全对称形状保持 0°）
    const distinctRots = [1, 2, 3].filter((rot) => !areShapesEquivalent(norm.cells, rot, 0));
    const initRot = distinctRots.length > 0
      ? distinctRots[Math.floor(rng() * distinctRots.length)]
      : 0;
    const pieceId = `${meta.id}_${idx + 1}`;
    worldMap.set(pieceId, wCells);

    pieces.push({
      id: pieceId,
      baseId: meta.id,
      name: meta.name,
      color: meta.color,
      accent: meta.accent,
      kind: meta.kind,
      cells: norm.cells,
      initRot,
      solution: { x: norm.x, y: norm.y, rot: 0 },
    });
  });

  // 基于标准解真实位置，生成 1~2 条 100% 可满足的「生活小叮嘱」软规则！
  const rules = [];
  if (tmpl.hasCat) {
    const catCells = blocked.map((b) => [b.x, b.y]);
    const adjToCat = pieces.filter((p) => areCellsAdjacent(worldMap.get(p.id), catCells));
    if (adjToCat.length > 0) {
      const pick = adjToCat[Math.floor(rng() * adjToCat.length)];
      rules.push({
        type: "near_blocked",
        a: pick.id,
        target: "cat",
        text: `陪它打盹：${pick.name}贴着小橘猫`,
      });
    }
  }

  const nearPairs = [];
  const apartPairs = [];
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length; j++) {
      const adj = areCellsAdjacent(worldMap.get(pieces[i].id), worldMap.get(pieces[j].id));
      if (adj) nearPairs.push([pieces[i], pieces[j]]);
      else apartPairs.push([pieces[i], pieces[j]]);
    }
  }

  if (rules.length === 0 && nearPairs.length > 0) {
    const [pA, pB] = nearPairs[Math.floor(rng() * nearPairs.length)];
    rules.push({
      type: "near",
      a: pA.id,
      b: pB.id,
      text: `顺手搭配：${pA.name}紧挨${pB.name}`,
    });
  }
  if (apartPairs.length > 0 && rules.length < 2) {
    const [pA, pB] = apartPairs[Math.floor(rng() * apartPairs.length)];
    rules.push({
      type: "apart",
      a: pA.id,
      b: pB.id,
      text: `分区整理：${pA.name}不紧挨${pB.name}`,
    });
  }

  // 校验标准解完整性：无越界、无障碍冲突、无重叠、无空洞且满足全部软规则
  const blockedSet = new Set(blocked.map((b) => `${b.x},${b.y}`));
  const occupied = new Set();
  for (const p of pieces) {
    const solCells = rotateCells(p.cells, p.solution.rot);
    for (const [cx, cy] of solCells) {
      const wx = p.solution.x + cx;
      const wy = p.solution.y + cy;
      const key = `${wx},${wy}`;
      if (wx < 0 || wy < 0 || wx >= cols || wy >= rows || blockedSet.has(key) || occupied.has(key)) {
        throw new Error(`Invalid generated solution for ${p.id} at ${key}`);
      }
      occupied.add(key);
    }
  }
  const expectedCount = cols * rows - blockedSet.size;
  if (occupied.size !== expectedCount) {
    throw new Error(`Generated board has gaps: ${occupied.size}/${expectedCount}`);
  }

  return {
    id: isDaily ? `daily-${dateKey}` : `random-${resolvedSeed}`,
    isGenerated: true,
    genMode: mode,
    dateKey: isDaily ? dateKey : null,
    seed: resolvedSeed,
    chapter: isDaily ? "每日一箱" : "随心禅模式",
    title: tmpl.title,
    date: isDaily ? formatShortDate(dateKey) : "自由时光",
    emoji: tmpl.emoji,
    weather: tmpl.weather,
    ambient: tmpl.ambient,
    theme: tmpl.theme,
    intro: tmpl.intro,
    winTitle: tmpl.winTitle,
    winStory: tmpl.winStory,
    cols,
    rows,
    blocked,
    rules,
    pieces,
  };
}
