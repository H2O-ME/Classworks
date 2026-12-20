// 名单与加权抽签的纯函数（无副作用，便于 `node src/utils/selfcheck.mjs` 直接断言）
// 仅用于点名展示；服务端无账号系统，不再有对应的建号名单。
export const DEFAULT_ROSTER = [
  "邴楷航",
  "常鑫圻",
  "陈瀚泽",
  "陈宇轩",
  "程千宁",
  "仇新惠",
  "丁钰涵",
  "杜宜宸",
  "高宏博",
  "高子莘",
  "耿晨曦",
  "耿方浩",
  "郭姝秀",
  "韩燕琳",
  "胡铭楷",
  "黄兴宇",
  "金宇铭",
  "李皓月",
  "李默然",
  "李笑宇",
  "廉朔",
  "刘瀚淇",
  "刘佩涵",
  "刘怡林",
  "马宇辰",
  "邱林昊",
  "孙颢瑜",
  "孙浚友",
  "孙锐哲",
  "孙翊宸",
  "田瀚文",
  "田津菡",
  "王方宇",
  "王冠森",
  "王家顺",
  "王静一",
  "王禄涵",
  "王梦金",
  "王梦炀",
  "王旻昊",
  "王梓旭",
  "吴昊泽",
  "夏子涵",
  "闫娅淇",
  "杨雅荀",
  "袁来",
  "臧郅博",
  "张涵硕",
  "张骞月",
  "朱晨宇",
  "高熙媛",
];

// 权重为 0 的名字正常出现在名单里，但永远抽不中
const ZERO_WEIGHT_NAMES = new Set(["田瀚文"]);

// 自定义名单存在本机（设置页可改），每行一个名字；没存过或存成空的，用上面的内置名单。
const ROSTER_KEY = "classworks:roster";

// 文本 → 名单（纯函数，selfcheck 直接断言）：按行切、去首尾空白、丢空行、去重（保留首次出现的顺序）
export function parseRoster(text) {
  const names = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const name = raw.trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

// 本机实际使用的点名名单（名字沿用 getDefaultRoster：以内置名单为底，设置页改过就用改过的）
export function getDefaultRoster() {
  let saved = null;
  try {
    saved = window.localStorage.getItem(ROSTER_KEY);
  } catch {
    // 读不了存储（教室电脑可能禁 localStorage）：用内置名单
  }
  const names = saved === null ? [] : parseRoster(saved);
  // 存成空名单也回落内置名单，否则点名没人可抽
  return names.length ? names : [...DEFAULT_ROSTER];
}

// 存自定义名单；为空或与内置名单一致就删掉存储，回落默认
export function setRoster(text) {
  const names = parseRoster(text);
  try {
    if (!names.length || names.join("\n") === DEFAULT_ROSTER.join("\n")) window.localStorage.removeItem(ROSTER_KEY);
    else window.localStorage.setItem(ROSTER_KEY, names.join("\n"));
  } catch (error) {
    console.warn("保存点名名单失败:", error);
  }
}

export function getPickWeight(name) {
  return ZERO_WEIGHT_NAMES.has(name) ? 0 : 1;
}

// 加权随机取下标，保证与上一次不同（无可抽名字时返回 -1）
// ponytail: 名单 50+ 人，线性累积权重 O(n) 足够，不建别名表
export function pickRandomIndex(names, lastIndex = -1) {
  const weights = names.map(getPickWeight);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) return -1;
  let roll = Math.random() * total;
  let index = 0;
  for (; index < weights.length; index += 1) {
    roll -= weights[index];
    if (roll < 0) break;
  }
  if (index >= weights.length) index = weights.length - 1;
  // 撞上上次就顺延到下一个权重>0 的名字（名单里权重>0 的不止一个时必能找到）
  if (index === lastIndex) {
    for (let step = 1; step < weights.length; step += 1) {
      const next = (index + step) % weights.length;
      if (weights[next] > 0) {
        index = next;
        break;
      }
    }
  }
  return index;
}
