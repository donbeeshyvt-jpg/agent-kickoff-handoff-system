// 筆記模組的錯誤：一種錯誤類別 + 一組固定的錯誤代碼。
// 呼叫的人只看 `code` 決定怎麼處理，不要去比對 `message` 的文字（文字之後可能會改）。

/** 這個模組會丟出的全部錯誤代碼。新增代碼要同時改測試和 docs/CODE_INDEX.md。 */
export const ERROR_CODES = Object.freeze({
  /** 輸入不合法：少了欄位、型別不對、太長、格式不對。`field` 會寫是哪一欄。 */
  INVALID_INPUT: "INVALID_INPUT",
  /** 找不到這筆筆記。 */
  NOT_FOUND: "NOT_FOUND",
  /** 到了上限（例：筆記總數）。 */
  LIMIT_REACHED: "LIMIT_REACHED",
  /** 同一個請求識別碼被拿來送「內容不一樣」的請求。 */
  REQUEST_ID_REUSED: "REQUEST_ID_REUSED",
  /** 修改時帶的版本號跟現在的不一樣（別人先改過了）。 */
  VERSION_CONFLICT: "VERSION_CONFLICT",
  /** 識別碼產生器給了一個已經存在的識別碼。 */
  ID_COLLISION: "ID_COLLISION",
  /** 存放處讀不到、寫不進去，或存的資料壞了。 */
  STORE_FAILED: "STORE_FAILED",
});

/**
 * 筆記模組唯一的錯誤類別。
 * - `code`：上面 ERROR_CODES 其中一個。
 * - `field`：輸入錯誤時是哪一欄；其他錯誤是 undefined。
 * - `details`：補充資料（例：上限是多少、現在是多少）。只放可以給人看的值，不放個資。
 */
export class NoteError extends Error {
  /**
   * @param {string} code
   * @param {string} message 給人看的說明（繁體中文）
   * @param {{ field?: string, details?: Record<string, unknown>, cause?: unknown }} [extra]
   */
  constructor(code, message, extra = {}) {
    super(message, extra.cause === undefined ? undefined : { cause: extra.cause });
    if (!Object.values(ERROR_CODES).includes(code)) {
      throw new TypeError(`不認得的錯誤代碼：${code}`);
    }
    this.name = "NoteError";
    this.code = code;
    this.field = extra.field;
    this.details = extra.details ? { ...extra.details } : {};
  }

  /** 轉成可以安全回傳給呼叫端的物件（不含堆疊和 cause）。 */
  toJSON() {
    return { name: this.name, code: this.code, message: this.message, field: this.field, details: this.details };
  }
}

/** 判斷一個值是不是這個模組的錯誤，而且（有給的話）代碼對得上。 */
export function isNoteError(value, code) {
  return value instanceof NoteError && (code === undefined || value.code === code);
}
