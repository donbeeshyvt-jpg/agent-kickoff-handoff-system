// 筆記模組的輸入檢查。全部是純函式：同樣的輸入一定得到同樣的結果，不讀時間、不讀檔、不改傳進來的物件。
// 檢查不過就丟 NoteError(INVALID_INPUT),`field` 寫是哪一欄。
import { ERROR_CODES, NoteError } from "./errors.js";

/** 預設上限。建立服務時可以傳 `limits` 蓋掉其中幾個（只能調小或調大，不能拿掉）。 */
export const DEFAULT_LIMITS = Object.freeze({
  /** 標題最多幾個字（用「字」算，中文、英文、表情符號都算一個）。 */
  titleMax: 100,
  /** 內容最多幾個字。 */
  bodyMax: 10000,
  /** 最多存幾筆筆記。 */
  maxNotes: 1000,
  /** 列表一次最多回幾筆。 */
  listMax: 100,
  /** 列表沒指定時回幾筆。 */
  listDefault: 20,
  /** 最多記住幾個處理過的請求識別碼（超過就忘掉最舊的）。 */
  requestMemory: 1000,
});

/** 請求識別碼：英數和 . _ : -,1 到 100 個字元。 */
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,100}$/;
/** 標題不能有的字元：控制字元（含換行、Tab）。\u0000-\u001F 是 C0 控制字元，\u007F 是 DEL。 */
const TITLE_FORBIDDEN = /[\u0000-\u001F\u007F]/;
/** 內容不能有的字元：控制字元，但換行（\n）、歸位（\r）、Tab(\t)可以。 */
const BODY_FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/** 用「字」算長度：一個中文字、一個英文字母、一個表情符號都是 1（不是 JavaScript 的 UTF-16 長度）。 */
export function countChars(text) {
  let n = 0;
  for (const _ of text) n++;
  return n;
}

function invalid(field, message, details) {
  return new NoteError(ERROR_CODES.INVALID_INPUT, message, { field, details });
}

/** 合併上限設定：沒給的用預設值；給了不是正整數的就丟錯（這是寫程式的人的錯，用 TypeError）。 */
export function resolveLimits(overrides = {}) {
  const limits = { ...DEFAULT_LIMITS };
  for (const [key, value] of Object.entries(overrides)) {
    if (!(key in DEFAULT_LIMITS)) throw new TypeError(`不認得的上限設定：${key}`);
    if (!Number.isInteger(value) || value < 1) throw new TypeError(`上限 ${key} 要是正整數，現在是 ${String(value)}`);
    limits[key] = value;
  }
  if (limits.listDefault > limits.listMax) throw new TypeError("listDefault 不能比 listMax 大");
  return Object.freeze(limits);
}

/** 檢查請求識別碼。回傳原值。 */
export function checkRequestId(value) {
  if (typeof value !== "string") throw invalid("requestId", "少了請求識別碼（requestId），或它不是字串");
  if (!REQUEST_ID_PATTERN.test(value)) {
    throw invalid("requestId", "請求識別碼只能用英數和 . _ : -，長度 1 到 100", { length: value.length });
  }
  return value;
}

/** 檢查筆記識別碼（查詢、修改、刪除用）。回傳原值。 */
export function checkNoteId(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 200) {
    throw invalid("id", "筆記識別碼（id）要是 1 到 200 個字元的字串");
  }
  return value;
}

/** 檢查標題：去掉頭尾空白後不能是空的，不能超過上限，不能有控制字元。回傳去掉頭尾空白的標題。 */
export function checkTitle(value, limits) {
  if (typeof value !== "string") throw invalid("title", "標題（title）要是字串");
  const title = value.trim();
  if (title.length === 0) throw invalid("title", "標題不能是空的");
  const length = countChars(title);
  if (length > limits.titleMax) {
    throw invalid("title", `標題最多 ${limits.titleMax} 個字，現在 ${length} 個字`, { max: limits.titleMax, length });
  }
  if (TITLE_FORBIDDEN.test(title)) throw invalid("title", "標題不能有換行或其他控制字元");
  return title;
}

/** 檢查內容：可以是空字串；不能超過上限；只允許換行、歸位、Tab 這三種控制字元。回傳原值（內容不去空白，照使用者打的存）。 */
export function checkBody(value, limits) {
  if (value === undefined) return "";
  if (typeof value !== "string") throw invalid("body", "內容（body）要是字串");
  const length = countChars(value);
  if (length > limits.bodyMax) {
    throw invalid("body", `內容最多 ${limits.bodyMax} 個字，現在 ${length} 個字`, { max: limits.bodyMax, length });
  }
  if (BODY_FORBIDDEN.test(value)) throw invalid("body", "內容有不能存的控制字元");
  return value;
}

/** 檢查期望的版本號（修改時用來防止蓋掉別人的改動）。沒給就是 undefined。 */
export function checkExpectedVersion(value) {
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || value < 1) throw invalid("expectedVersion", "期望的版本號（expectedVersion）要是正整數");
  return value;
}

/** 檢查列表的參數。回傳 { limit, offset }。 */
export function checkListOptions(options, limits) {
  if (options === undefined || options === null) return { limit: limits.listDefault, offset: 0 };
  if (typeof options !== "object" || Array.isArray(options)) throw invalid("options", "列表的參數要是物件");
  const limit = options.limit === undefined ? limits.listDefault : options.limit;
  const offset = options.offset === undefined ? 0 : options.offset;
  if (!Number.isInteger(limit) || limit < 1 || limit > limits.listMax) {
    throw invalid("limit", `一次最多列 ${limits.listMax} 筆，limit 要是 1 到 ${limits.listMax} 的整數`, { max: limits.listMax });
  }
  if (!Number.isInteger(offset) || offset < 0) throw invalid("offset", "offset 要是 0 或正整數");
  return { limit, offset };
}

/** 確認傳進來的是一個物件（不是 null、不是陣列）。 */
export function checkInputObject(input, what) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw invalid("input", `${what}的參數要是物件`);
  }
  return input;
}
