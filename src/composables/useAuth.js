// 身份与权限：URL 口令（?key=）是唯一身份来源。所有读写都在这里，组件只读 canEdit()。
import { computed, reactive } from "vue";
// 相对路径带扩展名：selfcheck 要在 Node 里直接 import 本文件，对验证/重试做行为断言
import { BoardApiError, checkBoardToken, retryDelay } from "../api/board.js";
import { resolveEditPermission } from "../utils/board.js";

// 白板令牌只放 sessionStorage：关掉浏览器即失效，冰点还原后必须重新从 URL 注入
const BOARD_KEY = "classworks:board-token";

// boardVerified 默认 false：口令没经后端确认前一律按只读处理（fail closed）。
// 踩过的坑：只凭「URL 里有个 key」就解锁全科编辑，?key=see 这类手误会让 UI 假可写。
// verifyNotice 是校验结论，页面据此提示："" 还没结论/已通过，"invalid" 后端明确拒绝，
// "unreachable" 暂时问不到后端（断网 / CDN 回源 521·522 / 限流 429）。
const state = reactive({ boardToken: "", boardVerified: false, verifyNotice: "" });

let retryTimer = null;
let tries = 0;
let inflight = null;

// 白板免密令牌：讲台快捷方式 ?key=<令牌>，出现即接管
function initAuth() {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  const fromUrl = (params.get("key") || "").trim();
  if (fromUrl) {
    state.boardToken = fromUrl.slice(0, 128);
    try {
      window.sessionStorage.setItem(BOARD_KEY, state.boardToken);
    } catch (error) {
      console.warn("保存白板令牌失败:", error);
    }
    // 令牌在地址栏明文会被学生看到，立即抹掉（路由还会再 replaceState 一次，见 main.js）
    params.delete("key");
    const search = params.toString();
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`,
    );
  } else {
    try {
      state.boardToken = window.sessionStorage.getItem(BOARD_KEY) || "";
    } catch {
      state.boardToken = "";
    }
  }
}

initAuth();

export function stripKeyFromUrl() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has("key")) return;
  url.searchParams.delete("key");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

// 口令是坏的：立刻丢掉，别让它继续冒充白板权限
function dropBoardToken() {
  clearTimeout(retryTimer);
  state.boardToken = "";
  state.boardVerified = false;
  state.verifyNotice = "invalid";
  try {
    window.sessionStorage.removeItem(BOARD_KEY);
  } catch (error) {
    console.warn("清除白板令牌失败:", error);
  }
}

// 进页面时向后端确认白板口令。认证通过前 isBoard 一直是 false —— 宁可按只读，
// 也不能让一个手打错的 key 把全科编辑放出来。
// 返回 "ok" | "invalid" | "none"：invalid = 后端明确拒绝（401）；none = 没口令，或暂时
// 问不到后端。后者口令保留，由这里退避重试到有明确结论为止。
async function attemptVerify() {
  try {
    const result = await checkBoardToken(state.boardToken);
    // 只认后端明确的 { ok: true }：CDN/反代回的 200 HTML 页不算验证通过
    if (result?.ok !== true) throw new BoardApiError("后端返回异常", 502);
    state.boardVerified = true;
    state.verifyNotice = "";
    tries = 0;
    return "ok";
  } catch (error) {
    if (error.status === 401) {
      dropBoardToken();
      return "invalid";
    }
    state.boardVerified = false;
    state.verifyNotice = "unreachable";
    // 一次没问到不等于口令错：ESA 回源抖动是分钟级的，验一次 522 就撒手的话，
    // 口令正确的白板会被静默降级成只读，而且之后轮询再通也没人补验。
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => verifyBoardToken(), retryDelay(++tries));
    return "none";
  }
}

export async function verifyBoardToken() {
  if (!state.boardToken) return "none";
  // 显式调用 = 外部观察到「网络好像通了」，不等退避计时器，立刻补验。
  // 上一次还在路上时共用同一个请求（进页面时 load 完成转 idle 会再触发一次）。
  clearTimeout(retryTimer);
  if (!inflight) inflight = attemptVerify().finally(() => { inflight = null; });
  return inflight;
}

// 写接口回 401 且当前是白板身份：说明口令已被服务端否掉，立刻降级为只读
export function revokeBoardToken() {
  if (state.boardToken) dropBoardToken();
}

export function useAuth() {
  // 关键：验证通过才算白板身份。只要有 key 就解锁是之前的安全漏洞。
  const isBoard = computed(() => Boolean(state.boardToken) && state.boardVerified);
  return {
    isBoard,
    canEdit: (subject) => resolveEditPermission({ isBoard: isBoard.value }, subject),
    token: computed(() => state.boardToken),
    verifyNotice: computed(() => state.verifyNotice),
    verifyBoardToken,
    revokeBoardToken,
  };
}
