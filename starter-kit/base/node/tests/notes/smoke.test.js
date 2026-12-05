// 冒煙測試：只走最短的核心流程（從對外入口 import → 新增 → 列出），確認模組「活著」。
// 用預設的設定（系統時間、隨機識別碼、記憶體存放處），所以只看形狀，不看確切的值。
import { it } from "node:test";
import assert from "node:assert/strict";
import * as notesModule from "../../src/notes/index.js";

it("冒煙：對外入口可以 import，用預設設定新增一筆再列出來", async () => {
  for (const name of ["createNoteService", "createMemoryStore", "createJsonFileStore", "NoteError", "ERROR_CODES"]) {
    assert.ok(name in notesModule, `對外入口少了 ${name}`);
  }
  const notes = notesModule.createNoteService();
  const note = await notes.create({ requestId: "smoke-1", title: "冒煙" });
  assert.match(note.id, /^[0-9a-f-]{36}$/);
  assert.ok(!Number.isNaN(Date.parse(note.createdAt)));
  const page = await notes.list();
  assert.equal(page.total, 1);
});
