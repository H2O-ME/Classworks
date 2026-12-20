// 数据层自检：`node src/utils/selfcheck.mjs`（无需测试框架，断言失败即退出码 1）
import { retryDelay } from "../api/board.js";
import {
  SUBJECTS,
  boardFromApi,
  formatDateKey,
  getFontSize,
  mergeRemote,
  resolveEditPermission,
  shiftDate,
  toGridItems,
  unusedSubjects,
} from "./board.js";
import { DEFAULT_ROSTER, getDefaultRoster, getPickWeight, parseRoster, pickRandomIndex, setRoster } from "./roster.js";

let failed = 0;
function check(name, condition) {
  if (condition) return;
  failed += 1;
  console.error(`✗ ${name}`);
}

// ── boardFromApi：空内容不进看板，updatedAt 原样带出 ──
const parsed = boardFromApi({
  语文: { content: "背古诗", updatedAt: 100 },
  数学: { content: "   ", updatedAt: 200 },
  英语: { content: "抄单词", updatedAt: 300 },
});
check("空内容被丢弃", !("数学" in parsed.board));
check("内容保留", parsed.board.语文 === "背古诗" && parsed.board.英语 === "抄单词");
check("时间戳保留", parsed.updatedAtMap.语文 === 100 && parsed.updatedAtMap.英语 === 300);

// ── toGridItems / unusedSubjects：固定学科顺序，与后端返回顺序无关 ──
const items = toGridItems({ 英语: "c", 语文: "a" });
check("学科顺序按固定表", items.map((item) => item.name).join(",") === "语文,英语");
check("未使用学科=4", unusedSubjects(items).length === 4);
check("拼音/未知学科不进网格", toGridItems({ 体育: "跑步" }).length === 0);

// ── 日期：本地时区分量，跨月跨年不能错一天 ──
check("当天格式", /^\d{8}$/.test(formatDateKey(new Date())));
check("跨月回退", shiftDate("20260301", -1) === "20260228");
check("闰年 2 月", shiftDate("20240229", 0) === "20240229");
check("跨年", shiftDate("20260101", -1) === "20251231");
check("URL 里传 yyyy-mm-dd 也能解析", formatDateKey("2026-03-01") === "20260301");

// ── 字号：档位到 px 的夹取 ──
check("字号下限", getFontSize(-99) === 12);
check("字号上限", getFontSize(99) === 40);
check("字号基准", getFontSize(0) === 16);

// ── 权限矩阵：口令验证通过 = 全科可写，否则只读 ──
{
  const board = { isBoard: true };
  const anon = { isBoard: false };

  check("口令通过：全科可写", SUBJECTS.every((subject) => resolveEditPermission(board, subject)));
  check("口令缺失/未验证：全科只读", SUBJECTS.every((subject) => !resolveEditPermission(anon, subject)));
}

// ── 加权抽签：weight=0 的名字永远抽不中，且不连续重复 ──
const roster = getDefaultRoster();
const zeroNames = roster.filter((name) => getPickWeight(name) === 0);
check("存在不可抽中的名字", zeroNames.length > 0);
let last = -1;
let violated = false;
for (let i = 0; i < 5000; i += 1) {
  const index = pickRandomIndex(roster, last);
  if (index < 0 || index >= roster.length) violated = true;
  if (roster[index] === zeroNames[0]) violated = true;
  if (index === last) violated = true;
  last = index;
}
check("5000 次抽取不落在 weight=0 / 不重复 / 不越界", !violated);
check("全员不可抽中返回 -1", pickRandomIndex(["田瀚文"]) === -1);
check("空名单返回 -1", pickRandomIndex([]) === -1);

// ── 重试退避：3s 起翻倍，60s 封顶 ──
check("首次重试 3s", retryDelay(0) === 3000 && retryDelay(1) === 3000);
check("第二次 6s", retryDelay(2) === 6000);
check("封顶 60s", retryDelay(20) === 60000);

// ── 多设备轮询合并：远端更新才采纳，待发科不动，远端清空要跟进 ──
{
  const dateKey = "20261104|";
  const base = { local: { 语文: "旧", 数学: "甲" }, localAt: { 语文: 100, 数学: 100 } };

  // 远端更新语文 → 采纳
  const r1 = mergeRemote({ ...base, remote: { 语文: "新" }, remoteAt: { 语文: 200 }, pendingKeys: [], dateKey });
  check("轮询: 远端更新的科被采纳", r1?.board.语文 === "新" && r1.updatedAtMap.语文 === 200);
  check("轮询: 无 pending 时数学保留", r1?.board.数学 === "甲");

  // 语文有待发改动 → 唯一的远端变化被跳过，整体无变化返回 null（不动 board）
  const r2 = mergeRemote({ ...base, remote: { 语文: "远端" }, remoteAt: { 语文: 200 }, pendingKeys: ["20261104|语文"], dateKey });
  check("轮询: 待发的科不被远端覆盖（整体无变化返回 null）", r2 === null);

  // 待发科跳过、其余科照常合并
  const r2b = mergeRemote({
    local: { 语文: "旧", 数学: "甲" },
    localAt: { 语文: 100, 数学: 100 },
    remote: { 语文: "远端", 数学: "乙" },
    remoteAt: { 语文: 200, 数学: 200 },
    pendingKeys: ["20261104|语文"],
    dateKey,
  });
  check("轮询: 待发科跳过但其他科照常采纳", r2b?.board.语文 === "旧" && r2b.board.数学 === "乙");

  // 远端时间戳更旧 → 不动，且无变化返回 null
  const r3 = mergeRemote({ ...base, remote: { 语文: "远端" }, remoteAt: { 语文: 50 }, pendingKeys: [], dateKey });
  check("轮询: 远端更旧不覆盖且无变化返回 null", r3 === null);

  // 远端清空数学（remote 无、远端时间戳更大）→ 跟进删除
  const r4 = mergeRemote({
    local: { 语文: "旧", 数学: "甲" },
    localAt: { 语文: 100, 数学: 100 },
    remote: { 语文: "旧" },
    remoteAt: { 语文: 100, 数学: 300 },
    pendingKeys: [],
    dateKey,
  });
  check("轮询: 远端清空的科被跟进删除", r4 && !("数学" in r4.board) && r4.board.语文 === "旧");

  // 真实数据流：后端把数学清空后回的是 { content: "", updatedAt }，要经过 boardFromApi 再进 mergeRemote。
  // 踩过的坑：boardFromApi 把空学科的时间戳一起丢了，mergeRemote 永远等不到「远端已清空」，
  // 上面那条手工构造入参的断言照样通过 —— 另一台设备清掉的作业在这一台永远删不掉。
  const cleared = boardFromApi({ 语文: { content: "旧", updatedAt: 100 }, 数学: { content: "", updatedAt: 300 } });
  const r5 = mergeRemote({ ...base, remote: cleared.board, remoteAt: cleared.updatedAtMap, pendingKeys: [], dateKey });
  check("轮询: 后端清空的学科经 boardFromApi 后仍能被删掉", r5 && !("数学" in r5.board) && r5.board.语文 === "旧");
  check("空内容仍不进看板", !("数学" in cleared.board));
}

// ── 字号档位：旧格式 { display: { fontSizeLevel } } 必须能读回来 ──
// 换架构后把键拍平成 fontLevel，若不兼容旧格式，老师原来调好的字号会被重置成 16px。
{
  const map = new Map();
  globalThis.window = { localStorage: { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)) } };
  const { getFontLevel } = await import("./settings.js");

  map.clear();
  check("无存储时字号为 0", getFontLevel() === 0);

  map.set("classworks:settings", JSON.stringify({ display: { fontSizeLevel: 9 } }));
  check("旧格式 display.fontSizeLevel 被读出", getFontLevel() === 9);
  check("旧档位 9 换算成 25px", getFontSize(getFontLevel()) === 25);

  map.set("classworks:settings", JSON.stringify({ fontLevel: 3 }));
  check("新格式 fontLevel 优先", getFontLevel() === 3);

  // 新外观设置：行距/字距/段距 + 越界夹取 + 非法 JSON 回落
  const { getAppearance, setAppearance, LIMITS } = await import("./settings.js");
  map.set("classworks:settings", JSON.stringify({ fontLevel: 3, lineHeight: 2.0, letterSpacing: 0.05, paragraphGap: 1.2 }));
  const app1 = getAppearance();
  check("外观: 四项都能读回", app1.fontLevel === 3 && app1.lineHeight === 2.0 && app1.letterSpacing === 0.05 && app1.paragraphGap === 1.2);

  map.set("classworks:settings", JSON.stringify({ lineHeight: 99, letterSpacing: -5, paragraphGap: "abc" }));
  const app2 = getAppearance();
  check("外观: 越界夹取到上下限", app2.lineHeight === LIMITS.lineHeight.max && app2.letterSpacing === LIMITS.letterSpacing.min);
  check("外观: 非法数值回落默认", app2.paragraphGap === LIMITS.paragraphGap.def);

  map.clear();
  setAppearance({ lineHeight: 1.5 });
  check("外观: 写入可读回且默认兜底", getAppearance().lineHeight === 1.5 && Number.isFinite(getAppearance().fontLevel));

  map.set("classworks:settings", "not json");
  check("非法 JSON 回落 0", getFontLevel() === 0);

  // 强调色：预设里选一个，写进全站的 --brand-rgb
  const { ACCENTS, applyAccent } = await import("./settings.js");
  map.set("classworks:settings", JSON.stringify({ accent: "amber" }));
  check("强调色: 能读回", getAppearance().accent === "amber");
  map.set("classworks:settings", JSON.stringify({ accent: "nope" }));
  check("强调色: 未知值回落默认", getAppearance().accent === ACCENTS[0].id);
  const written = {};
  globalThis.document = { documentElement: { style: { setProperty: (key, value) => { written[key] = value; } } } };
  applyAccent("amber");
  delete globalThis.document;
  check("强调色: 写入全站 --brand-rgb", written["--brand-rgb"] === ACCENTS.find((item) => item.id === "amber").rgb);
}

// ── 口令校验：只有后端明确的 401 才算口令错，其余一律「暂时问不到后端」并自动补验 ──
// 踩过的坑：CDN 回源 521/522 时口令是对的，验一次失败就永远只读、还一声不吭。
{
  const calls = [];
  // 假 fetch：按状态码回应。body 为 undefined 时模拟 CDN 回源失败的 HTML 报错页（json() 解析失败）
  const reply = (status, body) => () => ({
    ok: status === 200,
    status,
    json: async () => {
      if (body === undefined) throw new SyntaxError("Unexpected token <");
      return body;
    },
  });
  let respond = reply(522);
  globalThis.fetch = async (url) => {
    calls.push(url);
    return respond();
  };
  const store = new Map();
  // 占位口令，不是任何环境的可用凭据
  globalThis.window = {
    location: { search: "?key=selfcheck-placeholder", pathname: "/", hash: "" },
    history: { replaceState() {}, state: null },
    sessionStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
  };
  const { useAuth, verifyBoardToken } = await import("../composables/useAuth.js");
  const auth = useAuth();
  const ok = () => reply(200, { ok: true });

  check("口令校验: 522 不丢口令，先按只读", (await verifyBoardToken()) === "none" && Boolean(auth.token.value) && !auth.isBoard.value);
  check("口令校验: 522 标记为「暂时问不到后端」", auth.verifyNotice.value === "unreachable");

  respond = reply(200);
  check("口令校验: 200 但不是 { ok: true } 不算通过", (await verifyBoardToken()) === "none" && !auth.isBoard.value);

  respond = ok();
  check("口令校验: 后端确认后解锁并撤掉提示", (await verifyBoardToken()) === "ok" && auth.isBoard.value && auth.verifyNotice.value === "");

  // 自动补验：失败后不靠任何外部触发，退避计时器到点自己再问一次
  const sent = calls.length;
  respond = reply(522);
  await verifyBoardToken();
  respond = ok();
  await new Promise((resolve) => setTimeout(resolve, retryDelay(1) + 300));
  check("口令校验: 退避到点自动补验并解锁", calls.length === sent + 2 && auth.isBoard.value);

  respond = reply(401, { error: "白板口令无效" });
  check("口令校验: 只有 401 才丢口令", (await verifyBoardToken()) === "invalid" && !auth.token.value && auth.verifyNotice.value === "invalid");
  check("口令校验: 没口令不再发请求", (await verifyBoardToken()) === "none" && calls.length === sent + 3);
}

// ── 点名名单：设置页可改（存本机），按行解析、去空、去重，空名单回落内置 ──
{
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } };
  check("名单: 按行解析、去空白、去重", parseRoster(" 张三 \n\n李四\r\n张三\n").join(",") === "张三,李四");
  check("名单: 没存过用内置名单", getDefaultRoster().join(",") === DEFAULT_ROSTER.join(","));
  setRoster("甲\n乙\n甲");
  check("名单: 自定义名单生效", getDefaultRoster().join(",") === "甲,乙");
  setRoster("   \n");
  check("名单: 存成空名单回落内置", getDefaultRoster().join(",") === DEFAULT_ROSTER.join(","));
  setRoster(DEFAULT_ROSTER.join("\n"));
  check("名单: 与内置一致时不留存储", !store.has("classworks:roster"));
}

if (failed) {
  console.error(`\n${failed} 项失败`);
  process.exit(1);
}
console.log("✓ 数据层自检全部通过");
