// 表單的檢查規則。全部是純函式：不碰畫面（document）、不讀時間、不改傳進來的值。
// 所以可以直接在 Node 用 node:test 測（tests/web/validate.test.mjs），瀏覽器和測試用的是同一份。
//
// 錯誤訊息的寫法：
// - 空的欄位用「要做什麼」的句子：「輸入標題」。
// - 其他錯誤講清楚哪裡不對、要怎樣才對：「標題最多 60 個字，現在 72 個字」。
// - 不寫「請」「無效」「錯誤」「抱歉」這類字；欄位旁和上方摘要用同一句。

/** 表單的上限。介面上的「最多幾個字」也從這裡讀，兩邊才不會不一樣。 */
export const FORM_LIMITS = Object.freeze({
  titleMax: 60,
  bodyMax: 500,
});

/** 分類的選項（值 → 給人看的名字）。空字串 = 沒選（選填）。 */
export const CATEGORIES = Object.freeze({
  "": "不分類",
  work: "工作",
  life: "生活",
  idea: "點子",
});

/** 用「字」算長度：一個中文字、一個英文字母、一個表情符號都是 1。 */
export function countChars(text) {
  let n = 0;
  for (const _ of String(text)) n++;
  return n;
}

/**
 * 檢查標題。
 * @param {unknown} value
 * @param {{ max?: number }} [options]
 * @returns {{ ok: true, value: string } | { ok: false, code: "required" | "too_long" | "bad_char", message: string }}
 */
export function validateTitle(value, options = {}) {
  const max = options.max ?? FORM_LIMITS.titleMax;
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length === 0) return { ok: false, code: "required", message: "輸入標題" };
  const length = countChars(text);
  if (length > max) return { ok: false, code: "too_long", message: `標題最多 ${max} 個字，現在 ${length} 個字` };
  if (/[\u0000-\u001F\u007F]/.test(text)) return { ok: false, code: "bad_char", message: "標題只能有一行" };
  return { ok: true, value: text };
}

/**
 * 檢查內容（選填）。
 * @param {unknown} value
 * @param {{ max?: number }} [options]
 * @returns {{ ok: true, value: string } | { ok: false, code: "too_long", message: string }}
 */
export function validateBody(value, options = {}) {
  const max = options.max ?? FORM_LIMITS.bodyMax;
  const text = typeof value === "string" ? value : "";
  const length = countChars(text);
  if (length > max) return { ok: false, code: "too_long", message: `內容最多 ${max} 個字，現在 ${length} 個字` };
  return { ok: true, value: text };
}

/**
 * 檢查分類（選填，只能是選項裡的值）。
 * @param {unknown} value
 * @returns {{ ok: true, value: string } | { ok: false, code: "unknown", message: string }}
 */
export function validateCategory(value) {
  const key = typeof value === "string" ? value : "";
  if (!Object.prototype.hasOwnProperty.call(CATEGORIES, key)) return { ok: false, code: "unknown", message: "從清單裡選一個分類" };
  return { ok: true, value: key };
}

/** 欄位的順序（錯誤摘要照這個順序列，跟畫面上的順序一樣）。 */
export const FIELD_ORDER = Object.freeze(["title", "body", "category"]);

/** 欄位給人看的名字（錯誤摘要用）。 */
export const FIELD_LABELS = Object.freeze({ title: "標題", body: "內容", category: "分類" });

/**
 * 檢查整張表單。
 * @param {{ title?: unknown, body?: unknown, category?: unknown }} values
 * @returns {{ valid: boolean, values: { title: string, body: string, category: string }, errors: Array<{ field: string, label: string, message: string }> }}
 */
export function validateNoteForm(values = {}) {
  const results = {
    title: validateTitle(values.title),
    body: validateBody(values.body),
    category: validateCategory(values.category),
  };
  const errors = FIELD_ORDER.filter((f) => !results[f].ok).map((f) => ({ field: f, label: FIELD_LABELS[f], message: results[f].message }));
  return {
    valid: errors.length === 0,
    values: {
      title: results.title.ok ? results.title.value : "",
      body: results.body.ok ? results.body.value : "",
      category: results.category.ok ? results.category.value : "",
    },
    errors,
  };
}

/**
 * 字數提示的文字。還沒到上限：「還可以打 N 個字」；超過：「超過 N 個字」。
 * @param {string} text
 * @param {number} max
 * @returns {{ text: string, over: boolean, remaining: number }}
 */
export function describeCount(text, max) {
  const remaining = max - countChars(text);
  if (remaining >= 0) return { text: `還可以打 ${remaining} 個字`, over: false, remaining };
  return { text: `超過 ${-remaining} 個字`, over: true, remaining };
}

/**
 * 什麼時候該顯示某一欄的錯誤：送出過一次之後一律顯示；還沒送出時，只在那一欄「打過字又離開」之後顯示。
 * 打字的當下不跳錯（不打擾）；已經顯示的錯誤，改對了就馬上拿掉。
 * @param {{ submitted: boolean, touched: boolean, hasError: boolean, showing: boolean, event: "input" | "blur" | "submit" }} s
 * @returns {boolean} 要不要顯示錯誤
 */
export function shouldShowError(s) {
  if (!s.hasError) return false;
  if (s.event === "submit" || s.submitted) return true;
  if (s.event === "blur") return s.touched;
  // 打字中：原本就在顯示的錯誤留著（直到改對），原本沒顯示的不要跳出來
  return s.showing;
}
