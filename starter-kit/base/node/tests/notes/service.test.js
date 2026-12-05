// 基底模組（src/notes/）自己的測試。四類都有：正常、邊界、失敗、重複請求。
// 這份測的就是基底那個小功能；專案自己的功能，測試由副工程師照工單的測試計畫現寫，不要照抄這份的內容。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createNoteService, ERROR_CODES, NoteError, DEFAULT_LIMITS } from "../../src/notes/index.js";
import { fakeClock, fakeIds, spyStore } from "./helpers.js";

/** 每個測試都拿一個全新的服務，彼此不共用狀態。 */
function setup(extra = {}) {
  const store = extra.store || spyStore();
  const notes = createNoteService({ store, now: fakeClock(), newId: fakeIds(), ...extra, store });
  return { notes, store };
}

/** 斷言這個 Promise 會失敗，而且是指定代碼（和欄位）的 NoteError。 */
async function rejectsWith(promise, code, field) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof NoteError, `應該是 NoteError，實際是 ${err && err.name}`);
    assert.equal(err.code, code);
    if (field !== undefined) assert.equal(err.field, field);
    return true;
  });
}

describe("正常：新增、列出、查一筆、修改、刪除", () => {
  it("新增後回傳完整的筆記，時間和識別碼來自帶進去的產生器", async () => {
    const { notes } = setup();
    const note = await notes.create({ requestId: "r1", title: "  買牛奶  ", body: "兩瓶" });
    assert.deepEqual(note, {
      id: "note-1",
      title: "買牛奶",
      body: "兩瓶",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      version: 1,
    });
  });

  it("沒給內容時存成空字串", async () => {
    const { notes } = setup();
    const note = await notes.create({ requestId: "r1", title: "只有標題" });
    assert.equal(note.body, "");
  });

  it("列表照最後修改時間排，最新的在前面，並回傳總數", async () => {
    const { notes } = setup();
    await notes.create({ requestId: "r1", title: "第一筆" });
    await notes.create({ requestId: "r2", title: "第二筆" });
    await notes.update({ requestId: "r3", id: "note-1", body: "改過" });
    const page = await notes.list();
    assert.equal(page.total, 2);
    assert.deepEqual(page.items.map((n) => n.id), ["note-1", "note-2"]);
    assert.equal(page.limit, DEFAULT_LIMITS.listDefault);
    assert.equal(page.offset, 0);
  });

  it("列表可以分頁", async () => {
    const { notes } = setup();
    for (let i = 1; i <= 5; i++) await notes.create({ requestId: `r${i}`, title: `第 ${i} 筆` });
    const page = await notes.list({ limit: 2, offset: 2 });
    assert.equal(page.total, 5);
    assert.deepEqual(page.items.map((n) => n.title), ["第 3 筆", "第 2 筆"]);
  });

  it("查一筆拿到的是複本，改它不會改到存起來的資料", async () => {
    const { notes } = setup();
    await notes.create({ requestId: "r1", title: "原本的" });
    const copy = await notes.get("note-1");
    copy.title = "被外面改掉";
    assert.equal((await notes.get("note-1")).title, "原本的");
  });

  it("修改會加版本號、更新修改時間，不動建立時間", async () => {
    const { notes } = setup();
    await notes.create({ requestId: "r1", title: "舊標題" });
    const updated = await notes.update({ requestId: "r2", id: "note-1", title: "新標題", expectedVersion: 1 });
    assert.equal(updated.title, "新標題");
    assert.equal(updated.version, 2);
    assert.equal(updated.createdAt, "2026-01-01T00:00:00.000Z");
    assert.equal(updated.updatedAt, "2026-01-01T00:00:01.000Z");
  });

  it("刪除之後查不到，列表也少一筆", async () => {
    const { notes } = setup();
    await notes.create({ requestId: "r1", title: "要刪的" });
    assert.deepEqual(await notes.remove({ requestId: "r2", id: "note-1" }), { id: "note-1", removed: true });
    await rejectsWith(notes.get("note-1"), ERROR_CODES.NOT_FOUND);
    assert.equal((await notes.list()).total, 0);
  });
});

describe("邊界：空字串、剛好到上限、超過上限一個字、中文和表情符號的長度", () => {
  it("標題全是空白 = 空的，不接受", async () => {
    const { notes } = setup();
    await rejectsWith(notes.create({ requestId: "r1", title: "   " }), ERROR_CODES.INVALID_INPUT, "title");
    await rejectsWith(notes.create({ requestId: "r1", title: "" }), ERROR_CODES.INVALID_INPUT, "title");
  });

  it("標題剛好 100 個字可以，101 個字不行", async () => {
    const { notes } = setup();
    const ok = await notes.create({ requestId: "r1", title: "字".repeat(DEFAULT_LIMITS.titleMax) });
    assert.equal(ok.title.length, 100);
    await rejectsWith(notes.create({ requestId: "r2", title: "字".repeat(DEFAULT_LIMITS.titleMax + 1) }), ERROR_CODES.INVALID_INPUT, "title");
  });

  it("長度用「字」算：100 個表情符號可以（JavaScript 的長度是 200）", async () => {
    const { notes } = setup();
    const emoji = "\u{1F600}".repeat(100);
    assert.equal(emoji.length, 200);
    const note = await notes.create({ requestId: "r1", title: emoji });
    assert.equal(note.title, emoji);
  });

  it("內容剛好到上限可以，多一個字不行；錯誤裡有上限和現在的長度", async () => {
    const { notes } = setup({ limits: { bodyMax: 10 } });
    await notes.create({ requestId: "r1", title: "t", body: "一二三四五六七八九十" });
    await assert.rejects(notes.create({ requestId: "r2", title: "t", body: "一二三四五六七八九十一" }), (err) => {
      assert.equal(err.code, ERROR_CODES.INVALID_INPUT);
      assert.deepEqual(err.details, { max: 10, length: 11 });
      return true;
    });
  });

  it("內容可以有換行和 Tab，標題不行", async () => {
    const { notes } = setup();
    const note = await notes.create({ requestId: "r1", title: "清單", body: "第一行\n第二行\t縮排" });
    assert.equal(note.body, "第一行\n第二行\t縮排");
    await rejectsWith(notes.create({ requestId: "r2", title: "兩\n行" }), ERROR_CODES.INVALID_INPUT, "title");
  });

  it("筆記數剛好到上限後，再新增丟 LIMIT_REACHED", async () => {
    const { notes } = setup({ limits: { maxNotes: 2 } });
    await notes.create({ requestId: "r1", title: "1" });
    await notes.create({ requestId: "r2", title: "2" });
    await rejectsWith(notes.create({ requestId: "r3", title: "3" }), ERROR_CODES.LIMIT_REACHED);
    assert.equal((await notes.list()).total, 2);
  });

  it("列表 limit 的上下限：1 和 100 可以，0 和 101 不行", async () => {
    const { notes } = setup();
    await notes.list({ limit: 1 });
    await notes.list({ limit: DEFAULT_LIMITS.listMax });
    await rejectsWith(notes.list({ limit: 0 }), ERROR_CODES.INVALID_INPUT, "limit");
    await rejectsWith(notes.list({ limit: DEFAULT_LIMITS.listMax + 1 }), ERROR_CODES.INVALID_INPUT, "limit");
  });

  it("offset 超過總數時回空的清單，不是錯誤", async () => {
    const { notes } = setup();
    await notes.create({ requestId: "r1", title: "唯一一筆" });
    const page = await notes.list({ offset: 5 });
    assert.deepEqual(page.items, []);
    assert.equal(page.total, 1);
  });

  it("請求識別碼剛好 100 個字元可以，101 個不行", async () => {
    const { notes } = setup();
    await notes.create({ requestId: "a".repeat(100), title: "t" });
    await rejectsWith(notes.create({ requestId: "a".repeat(101), title: "t" }), ERROR_CODES.INVALID_INPUT, "requestId");
  });
});

describe("失敗：不合法的輸入、找不到、版本衝突、存放處壞掉", () => {
  it("沒給參數、參數不是物件", async () => {
    const { notes } = setup();
    await rejectsWith(notes.create(), ERROR_CODES.INVALID_INPUT, "input");
    await rejectsWith(notes.create(null), ERROR_CODES.INVALID_INPUT, "input");
    await rejectsWith(notes.create([]), ERROR_CODES.INVALID_INPUT, "input");
  });

  it("沒給請求識別碼，或格式不對", async () => {
    const { notes } = setup();
    await rejectsWith(notes.create({ title: "t" }), ERROR_CODES.INVALID_INPUT, "requestId");
    await rejectsWith(notes.create({ requestId: "有中文", title: "t" }), ERROR_CODES.INVALID_INPUT, "requestId");
    await rejectsWith(notes.create({ requestId: 123, title: "t" }), ERROR_CODES.INVALID_INPUT, "requestId");
  });

  it("標題、內容型別不對", async () => {
    const { notes } = setup();
    await rejectsWith(notes.create({ requestId: "r1", title: 42 }), ERROR_CODES.INVALID_INPUT, "title");
    await rejectsWith(notes.create({ requestId: "r1", title: "t", body: ["不是字串"] }), ERROR_CODES.INVALID_INPUT, "body");
  });

  it("修改時標題和內容都沒給", async () => {
    const { notes } = setup();
    await notes.create({ requestId: "r1", title: "t" });
    await rejectsWith(notes.update({ requestId: "r2", id: "note-1" }), ERROR_CODES.INVALID_INPUT);
  });

  it("查、改、刪不存在的筆記都丟 NOT_FOUND", async () => {
    const { notes } = setup();
    await rejectsWith(notes.get("沒有這筆"), ERROR_CODES.NOT_FOUND);
    await rejectsWith(notes.update({ requestId: "r1", id: "沒有這筆", title: "t" }), ERROR_CODES.NOT_FOUND);
    await rejectsWith(notes.remove({ requestId: "r2", id: "沒有這筆" }), ERROR_CODES.NOT_FOUND);
  });

  it("版本號對不上就不改，錯誤裡寫期望和現在的版本", async () => {
    const { notes } = setup();
    await notes.create({ requestId: "r1", title: "原本" });
    await notes.update({ requestId: "r2", id: "note-1", title: "別人先改了" });
    await assert.rejects(notes.update({ requestId: "r3", id: "note-1", title: "我的改動", expectedVersion: 1 }), (err) => {
      assert.equal(err.code, ERROR_CODES.VERSION_CONFLICT);
      assert.deepEqual(err.details, { expected: 1, current: 2 });
      return true;
    });
    assert.equal((await notes.get("note-1")).title, "別人先改了");
  });

  it("識別碼產生器給了重複的識別碼：丟 ID_COLLISION，不會蓋掉舊的", async () => {
    const { notes } = setup({ newId: () => "same" });
    await notes.create({ requestId: "r1", title: "第一筆" });
    await rejectsWith(notes.create({ requestId: "r2", title: "第二筆" }), ERROR_CODES.ID_COLLISION);
    assert.equal((await notes.get("same")).title, "第一筆");
  });

  it("寫入失敗：丟 STORE_FAILED，資料沒變，請求也沒被記住（用同一個識別碼重送會成功）", async () => {
    const store = spyStore();
    const { notes } = setup({ store });
    store.failNextWrites = 1;
    await rejectsWith(notes.create({ requestId: "r1", title: "第一次寫不進去" }), ERROR_CODES.STORE_FAILED);
    assert.equal((await notes.list()).total, 0);
    const note = await notes.create({ requestId: "r1", title: "第一次寫不進去" });
    assert.equal(note.title, "第一次寫不進去");
    assert.equal((await notes.list()).total, 1);
  });

  it("存放處讀出來的資料格式不對：丟 STORE_FAILED", async () => {
    const broken = { read: async () => ({ schema: 999 }), write: async () => {} };
    const { notes } = setup({ store: broken });
    await rejectsWith(notes.list(), ERROR_CODES.STORE_FAILED);
  });

  it("建立服務時給錯的設定：丟 TypeError（這是寫程式的人的錯）", () => {
    assert.throws(() => createNoteService({ limits: { titleMax: 0 } }), TypeError);
    assert.throws(() => createNoteService({ limits: { 不存在的設定: 1 } }), TypeError);
    assert.throws(() => createNoteService({ store: {} }), TypeError);
    assert.throws(() => createNoteService({ now: "現在" }), TypeError);
  });

  it("錯誤轉成 JSON 時只有代碼、訊息、欄位、補充資料", async () => {
    const { notes } = setup();
    const err = await notes.get("沒有").catch((e) => e);
    assert.deepEqual(Object.keys(err.toJSON()).sort(), ["code", "details", "field", "message", "name"]);
  });
});

describe("重複請求：同一個請求識別碼只生效一次", () => {
  it("新增送兩次：只多一筆，第二次回一樣的結果，也沒有多寫一次", async () => {
    const store = spyStore();
    const { notes } = setup({ store });
    const first = await notes.create({ requestId: "dup-1", title: "只要一筆" });
    const writesAfterFirst = store.writes;
    const second = await notes.create({ requestId: "dup-1", title: "只要一筆" });
    assert.deepEqual(second, first);
    assert.equal((await notes.list()).total, 1);
    assert.equal(store.writes, writesAfterFirst);
  });

  it("同時送出兩個一樣的請求（不等第一個做完）：還是只多一筆", async () => {
    const { notes } = setup();
    const [a, b] = await Promise.all([
      notes.create({ requestId: "dup-2", title: "同時送" }),
      notes.create({ requestId: "dup-2", title: "同時送" }),
    ]);
    assert.deepEqual(a, b);
    assert.equal((await notes.list()).total, 1);
  });

  it("同一個識別碼、內容不一樣：丟 REQUEST_ID_REUSED，不會做第二個", async () => {
    const { notes } = setup();
    await notes.create({ requestId: "dup-3", title: "第一個" });
    await rejectsWith(notes.create({ requestId: "dup-3", title: "第二個" }), ERROR_CODES.REQUEST_ID_REUSED, "requestId");
    assert.equal((await notes.list()).total, 1);
  });

  it("同一個識別碼拿去做別的動作：也丟 REQUEST_ID_REUSED", async () => {
    const { notes } = setup();
    await notes.create({ requestId: "dup-4", title: "t" });
    await rejectsWith(notes.update({ requestId: "dup-4", id: "note-1", title: "x" }), ERROR_CODES.REQUEST_ID_REUSED);
  });

  it("修改送兩次：版本只加一次", async () => {
    const { notes } = setup();
    await notes.create({ requestId: "r1", title: "t" });
    await notes.update({ requestId: "dup-5", id: "note-1", body: "改一次" });
    const again = await notes.update({ requestId: "dup-5", id: "note-1", body: "改一次" });
    assert.equal(again.version, 2);
    assert.equal((await notes.get("note-1")).version, 2);
  });

  it("刪除送兩次：第二次回一樣的結果，不會說找不到", async () => {
    const { notes } = setup();
    await notes.create({ requestId: "r1", title: "t" });
    const first = await notes.remove({ requestId: "dup-6", id: "note-1" });
    const second = await notes.remove({ requestId: "dup-6", id: "note-1" });
    assert.deepEqual(second, first);
  });

  it("標題頭尾空白不同，整理後一樣：算同一個請求", async () => {
    const { notes } = setup();
    const a = await notes.create({ requestId: "dup-7", title: "一樣" });
    const b = await notes.create({ requestId: "dup-7", title: "  一樣  " });
    assert.deepEqual(a, b);
  });

  it("失敗的請求不記住：輸入錯了先被擋，修好之後用同一個識別碼可以成功", async () => {
    const { notes } = setup();
    await rejectsWith(notes.create({ requestId: "dup-8", title: "" }), ERROR_CODES.INVALID_INPUT);
    const note = await notes.create({ requestId: "dup-8", title: "修好了" });
    assert.equal(note.title, "修好了");
  });

  it("記住的請求有上限：超過就忘掉最舊的", async () => {
    const { notes } = setup({ limits: { requestMemory: 2 } });
    await notes.create({ requestId: "old", title: "1" });
    await notes.create({ requestId: "mid", title: "2" });
    await notes.create({ requestId: "new", title: "3" });
    // "old" 已經被忘掉，用同一個識別碼送不一樣的內容不會被當成重用
    const again = await notes.create({ requestId: "old", title: "4" });
    assert.equal(again.title, "4");
    assert.equal((await notes.list()).total, 4);
  });
});
