// 網頁基底的表單檢查規則（src/web/scripts/validate.js）的測試：正常、邊界、失敗。
// 這份測的就是基底那張示範表單；專案自己的介面，測試由副工程師照工單的測試計畫現寫，不要照抄這份的內容。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CATEGORIES,
  FORM_LIMITS,
  countChars,
  describeCount,
  shouldShowError,
  validateBody,
  validateCategory,
  validateNoteForm,
  validateTitle,
} from "../../src/web/scripts/validate.js";

describe("正常", () => {
  it("標題去掉頭尾空白後回傳", () => {
    assert.deepEqual(validateTitle("  買燈泡  "), { ok: true, value: "買燈泡" });
  });

  it("內容可以不填、可以換行", () => {
    assert.deepEqual(validateBody(""), { ok: true, value: "" });
    assert.deepEqual(validateBody(undefined), { ok: true, value: "" });
    assert.deepEqual(validateBody("第一行\n第二行"), { ok: true, value: "第一行\n第二行" });
  });

  it("分類可以不選，或選清單裡的值", () => {
    for (const key of Object.keys(CATEGORIES)) assert.deepEqual(validateCategory(key), { ok: true, value: key });
  });

  it("整張表單都對：valid 是 true，沒有錯誤，值已經整理過", () => {
    const r = validateNoteForm({ title: " 月報 ", body: "三張圖", category: "work" });
    assert.equal(r.valid, true);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.values, { title: "月報", body: "三張圖", category: "work" });
  });

  it("字數提示：還沒到上限", () => {
    assert.deepEqual(describeCount("一二三", 10), { text: "還可以打 7 個字", over: false, remaining: 7 });
  });
});

describe("邊界", () => {
  it("標題剛好到上限可以，多一個字不行", () => {
    assert.equal(validateTitle("字".repeat(FORM_LIMITS.titleMax)).ok, true);
    const r = validateTitle("字".repeat(FORM_LIMITS.titleMax + 1));
    assert.equal(r.ok, false);
    assert.equal(r.code, "too_long");
    assert.equal(r.message, `標題最多 ${FORM_LIMITS.titleMax} 個字，現在 ${FORM_LIMITS.titleMax + 1} 個字`);
  });

  it("內容剛好到上限可以，多一個字不行", () => {
    assert.equal(validateBody("a".repeat(FORM_LIMITS.bodyMax)).ok, true);
    assert.equal(validateBody("a".repeat(FORM_LIMITS.bodyMax + 1)).code, "too_long");
  });

  it("長度用「字」算：表情符號算一個字", () => {
    assert.equal(countChars("\u{1F600}\u{1F600}"), 2);
    assert.equal(validateTitle("\u{1F600}".repeat(FORM_LIMITS.titleMax)).ok, true);
  });

  it("上限可以從參數換", () => {
    assert.equal(validateTitle("一二三", { max: 2 }).code, "too_long");
    assert.equal(validateBody("一二三", { max: 3 }).ok, true);
  });

  it("字數提示：剛好到上限是 0，超過寫超過幾個字", () => {
    assert.deepEqual(describeCount("一二", 2), { text: "還可以打 0 個字", over: false, remaining: 0 });
    assert.deepEqual(describeCount("一二三", 2), { text: "超過 1 個字", over: true, remaining: -1 });
  });

  it("什麼時候顯示錯誤：打字當下不跳錯，離開欄位或送出後才顯示，改對了馬上拿掉", () => {
    const base = { submitted: false, touched: true, hasError: true, showing: false };
    assert.equal(shouldShowError({ ...base, event: "input" }), false, "打字中、原本沒顯示 → 不跳");
    assert.equal(shouldShowError({ ...base, event: "blur" }), true, "打過字又離開 → 顯示");
    assert.equal(shouldShowError({ ...base, touched: false, event: "blur" }), false, "沒打過字就離開 → 不顯示");
    assert.equal(shouldShowError({ ...base, showing: true, event: "input" }), true, "已經顯示的，還沒改對 → 留著");
    assert.equal(shouldShowError({ ...base, showing: true, hasError: false, event: "input" }), false, "改對了 → 拿掉");
    assert.equal(shouldShowError({ ...base, touched: false, event: "submit" }), true, "送出 → 一律顯示");
    assert.equal(shouldShowError({ ...base, submitted: true, event: "input" }), true, "送出過之後 → 一律顯示");
  });
});

describe("失敗", () => {
  it("標題空的、全是空白、不是字串：要做什麼的句子「輸入標題」", () => {
    for (const v of ["", "   ", undefined, null, 42]) {
      const r = validateTitle(v);
      assert.equal(r.ok, false);
      assert.equal(r.code, "required");
      assert.equal(r.message, "輸入標題");
    }
  });

  it("標題有換行：只能有一行", () => {
    const r = validateTitle("兩\n行");
    assert.equal(r.code, "bad_char");
  });

  it("分類不是清單裡的值", () => {
    assert.equal(validateCategory("不存在").code, "unknown");
    assert.equal(validateCategory("toString").code, "unknown", "物件內建的屬性名稱不能被當成選項");
  });

  it("整張表單有錯：錯誤照畫面順序列，每一筆有欄位、名字、訊息", () => {
    const r = validateNoteForm({ title: "", body: "a".repeat(FORM_LIMITS.bodyMax + 1), category: "x" });
    assert.equal(r.valid, false);
    assert.deepEqual(
      r.errors.map((e) => [e.field, e.label]),
      [
        ["title", "標題"],
        ["body", "內容"],
        ["category", "分類"],
      ],
    );
    for (const e of r.errors) assert.ok(e.message.length > 0);
  });

  it("錯誤訊息不用「請」「無效」「錯誤」「抱歉」這類字", () => {
    const messages = [validateTitle("").message, validateTitle("字".repeat(999)).message, validateTitle("a\nb").message, validateBody("a".repeat(9999)).message, validateCategory("x").message];
    for (const m of messages) assert.doesNotMatch(m, /請|無效|錯誤|抱歉|不合法/);
  });

  it("沒給任何值：只有標題是錯的（其他欄位選填）", () => {
    const r = validateNoteForm();
    assert.deepEqual(r.errors.map((e) => e.field), ["title"]);
  });
});
