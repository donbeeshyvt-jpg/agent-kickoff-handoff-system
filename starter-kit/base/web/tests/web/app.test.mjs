// 網頁基底示範頁的邏輯（src/web/scripts/app.js 的上半）的測試：狀態怎麼變、清單換樣子時報讀念什麼、外觀三選一。
// 這份測的就是基底那一頁；專案自己的介面，測試由副工程師照工單的測試計畫現寫，不要照抄這份的內容。
// app.js 在 Node 裡 import 只會拿到上半的邏輯（下半要有 document 才會接上畫面）。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { LIST_STATES, THEME_MODES, formatDate, initialState, listSummary, reduce, themeFromStored } from "../../src/web/scripts/app.js";

const NOTES = [
  { id: "n2", title: "星期五前交月報", body: "", category: "work", createdAt: "2026-01-02T09:30:00" },
  { id: "n1", title: "買燈泡", body: "", category: "life", createdAt: "2026-01-01T18:05:00" },
];

describe("狀態怎麼變", () => {
  it("有資料就從「有資料」開始，沒有就從「空的」開始", () => {
    assert.equal(initialState(NOTES).list, "ready");
    assert.equal(initialState([]).list, "empty");
  });

  it("切換成四種樣子之一；不認得的樣子不理", () => {
    const s = initialState(NOTES);
    for (const list of LIST_STATES) assert.equal(reduce(s, { type: "show", list }).list, list);
    assert.equal(reduce(s, { type: "show", list: "不存在" }), s);
  });

  it("新增一筆：放在最上面、回到有資料、不改原本的物件", () => {
    const s = reduce(initialState(NOTES), { type: "show", list: "error" });
    const next = reduce(s, { type: "add", note: { title: "新的", body: "", category: "", createdAt: "2026-01-03T08:00:00" } });
    assert.equal(next.list, "ready");
    assert.equal(next.notes[0].title, "新的");
    assert.equal(next.notes.length, 3);
    assert.equal(s.notes.length, 2, "原本的狀態沒有被改");
  });

  it("日期寫成 年/月/日 時：分；看不懂的日期給空字串", () => {
    assert.equal(formatDate("2026-01-02T09:30:00"), "2026/01/02 09:30");
    assert.equal(formatDate("不是日期"), "");
  });
});

describe("清單換樣子時，報讀只念一行摘要（複查 A-8）", () => {
  const s = initialState(NOTES);

  it("每一種樣子各一句，不是整個清單", () => {
    assert.equal(listSummary(reduce(s, { type: "show", list: "loading" })), "正在讀取筆記…");
    assert.equal(listSummary(reduce(s, { type: "show", list: "empty" })), "還沒有筆記");
    assert.match(listSummary(reduce(s, { type: "show", list: "error" })), /^筆記讀不出來。.*重新讀取/);
    assert.equal(listSummary(s), "共 2 筆");
  });

  it("「有資料」但一筆都沒有，念的跟空的一樣（畫面上畫的也是空的）", () => {
    assert.equal(listSummary({ list: "ready", notes: [], nextId: 1 }), "還沒有筆記");
  });

  it("摘要裡沒有任何一則筆記的標題", () => {
    for (const list of LIST_STATES) {
      const text = listSummary(reduce(s, { type: "show", list }));
      for (const n of NOTES) assert.equal(text.includes(n.title), false, `${list}:${text}`);
    }
  });
});

describe("外觀三選一（複查 A-7）", () => {
  it("三個選項：跟著系統、淺色、深色", () => {
    assert.deepEqual([...THEME_MODES], ["system", "light", "dark"]);
  });

  it("存過的值只認 light / dark，其他（沒存過、亂寫的）一律跟著系統", () => {
    assert.equal(themeFromStored("light"), "light");
    assert.equal(themeFromStored("dark"), "dark");
    for (const v of [null, undefined, "", "system", "Dark", "blue"]) assert.equal(themeFromStored(v), "system");
  });
});
