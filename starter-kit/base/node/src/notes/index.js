// 筆記模組的對外入口。別的程式只從這裡 import，不要直接 import 裡面的檔（裡面的檔之後可以自由改）。
//
// 用法：
//   import { createNoteService, createJsonFileStore } from "./src/notes/index.js";
//   const notes = createNoteService({ store: createJsonFileStore("doc/data/scratch/<窗口 id>/notes.json") });
//   const note = await notes.create({ requestId: "req-001", title: "買牛奶" });
//
// 這是開工包附的「基底範例」。第一張工單可以改它、換掉它，或整個刪掉。
export { createNoteService } from "./service.js";
export { createMemoryStore, createJsonFileStore, emptyState, STATE_SCHEMA } from "./stores.js";
export { NoteError, ERROR_CODES, isNoteError } from "./errors.js";
export { DEFAULT_LIMITS, countChars } from "./validate.js";
