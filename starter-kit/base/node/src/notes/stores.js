// 筆記的存放處。服務只認兩個方法：
//   read()        → Promise<狀態>（拿到的是複本，改它不會影響存放處）
//   write(狀態)   → Promise<void>（整份寫進去；寫失敗要丟錯，不能只寫一半）
// 這裡附兩種：放記憶體的（測試、示範用）和放一個 JSON 檔的（單機小工具夠用）。
// 要換成資料庫：照同樣兩個方法寫一個新的，服務不用改。
import nodeFs from "node:fs/promises";
import path from "node:path";
import { ERROR_CODES, NoteError } from "./errors.js";

/** 狀態的格式版本。格式改了就加一，並在 readState 裡寫怎麼從舊版轉過來。 */
export const STATE_SCHEMA = 1;

/** 一份空的狀態。 */
export function emptyState() {
  return { schema: STATE_SCHEMA, notes: [], requests: [] };
}

/** 檢查讀進來的狀態長得對不對。不對就丟 STORE_FAILED（不要猜著修，資料壞了要讓人知道）。 */
export function assertState(state, where) {
  const ok =
    state !== null &&
    typeof state === "object" &&
    state.schema === STATE_SCHEMA &&
    Array.isArray(state.notes) &&
    Array.isArray(state.requests) &&
    state.notes.every((n) => n && typeof n.id === "string" && typeof n.title === "string" && typeof n.body === "string" && Number.isInteger(n.version)) &&
    state.requests.every((r) => r && typeof r.requestId === "string" && typeof r.fingerprint === "string");
  if (!ok) throw new NoteError(ERROR_CODES.STORE_FAILED, `存放的資料格式不對（${where}），沒有動它；請先確認那份資料`, { details: { where } });
  return state;
}

/** 放在記憶體的存放處。`initial` 可以給一份起始狀態（測試用）。 */
export function createMemoryStore(initial) {
  let saved = structuredClone(initial === undefined ? emptyState() : assertState(initial, "記憶體的起始狀態"));
  return {
    kind: "memory",
    async read() {
      return structuredClone(saved);
    },
    async write(state) {
      saved = structuredClone(assertState(state, "要寫進記憶體的狀態"));
    },
  };
}

/**
 * 放在一個 JSON 檔的存放處。
 * - 檔案不存在：當成空的（第一次用）。
 * - 檔案壞了（不是 JSON、格式不對）：丟 STORE_FAILED,**不會蓋掉它**。
 * - 寫入：先寫到同一個資料夾的暫存檔，再改名蓋過去。改名在同一個磁碟上是一次完成的，所以不會留下寫一半的檔。
 * @param {string} filePath 檔案位置
 * @param {{ fs?: typeof nodeFs, tempSuffix?: () => string }} [options] fs 可以換成假的（測試用）
 */
export function createJsonFileStore(filePath, options = {}) {
  if (typeof filePath !== "string" || filePath.length === 0) throw new TypeError("createJsonFileStore 要給檔案位置");
  const fs = options.fs || nodeFs;
  const tempSuffix = options.tempSuffix || (() => `${process.pid}-${Date.now()}`);
  const target = path.resolve(filePath);

  return {
    kind: "json-file",
    filePath: target,
    async read() {
      let text;
      try {
        text = await fs.readFile(target, "utf8");
      } catch (err) {
        if (err && err.code === "ENOENT") return emptyState();
        throw new NoteError(ERROR_CODES.STORE_FAILED, "讀不到筆記檔", { details: { reason: err && err.code }, cause: err });
      }
      let state;
      try {
        state = JSON.parse(text);
      } catch (err) {
        throw new NoteError(ERROR_CODES.STORE_FAILED, "筆記檔不是正確的 JSON，沒有動它；請先確認那個檔", { cause: err });
      }
      return assertState(state, "筆記檔");
    },
    async write(state) {
      assertState(state, "要寫進筆記檔的狀態");
      const temp = `${target}.tmp-${tempSuffix()}`;
      try {
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(temp, JSON.stringify(state, null, 2) + "\n", "utf8");
        await fs.rename(temp, target);
      } catch (err) {
        // 暫存檔清掉；清不掉也不要蓋過原本的錯誤
        await fs.rm(temp, { force: true }).catch(() => {});
        throw new NoteError(ERROR_CODES.STORE_FAILED, "筆記檔寫不進去，這次的改動沒有存", { details: { reason: err && err.code }, cause: err });
      }
    },
  };
}
