// 基底模組的 JSON 檔存放處測試。大部分用假的檔案系統（從參數帶進去），最後一個用真的磁碟走一次來回。
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createJsonFileStore, createNoteService, emptyState, ERROR_CODES, NoteError } from "../../src/notes/index.js";
import { fakeClock, fakeIds } from "./helpers.js";

/** 只放在記憶體的假檔案系統，做 createJsonFileStore 會用到的五個方法。 */
function fakeFs(files = {}) {
  const data = new Map(Object.entries(files).map(([k, v]) => [path.resolve(k), v]));
  const enoent = (p) => Object.assign(new Error(`ENOENT: ${p}`), { code: "ENOENT" });
  const api = {
    data,
    failRename: false,
    async readFile(p) {
      if (!data.has(p)) throw enoent(p);
      return data.get(p);
    },
    async writeFile(p, text) {
      data.set(p, text);
    },
    async rename(from, to) {
      if (api.failRename) throw Object.assign(new Error("EPERM"), { code: "EPERM" });
      if (!data.has(from)) throw enoent(from);
      data.set(to, data.get(from));
      data.delete(from);
    },
    async rm(p) {
      data.delete(p);
    },
    async mkdir() {},
  };
  return api;
}

const FILE = "data/notes.json";

describe("JSON 檔存放處", () => {
  it("檔案不存在：當成空的", async () => {
    const store = createJsonFileStore(FILE, { fs: fakeFs() });
    assert.deepEqual(await store.read(), emptyState());
  });

  it("寫進去再讀出來一樣；寫完不留暫存檔", async () => {
    const vfs = fakeFs();
    const store = createJsonFileStore(FILE, { fs: vfs, tempSuffix: () => "t" });
    const state = { ...emptyState(), notes: [{ id: "a", title: "t", body: "", createdAt: "x", updatedAt: "x", version: 1 }] };
    await store.write(state);
    assert.deepEqual(await store.read(), state);
    assert.deepEqual([...vfs.data.keys()], [path.resolve(FILE)]);
  });

  it("檔案不是 JSON：丟 STORE_FAILED，而且不會蓋掉它", async () => {
    const vfs = fakeFs({ [FILE]: "{ 這不是 JSON" });
    const store = createJsonFileStore(FILE, { fs: vfs });
    await assert.rejects(store.read(), (err) => err instanceof NoteError && err.code === ERROR_CODES.STORE_FAILED);
    assert.equal(vfs.data.get(path.resolve(FILE)), "{ 這不是 JSON");
  });

  it("檔案是 JSON 但格式不對：丟 STORE_FAILED", async () => {
    const store = createJsonFileStore(FILE, { fs: fakeFs({ [FILE]: JSON.stringify({ notes: "錯的" }) }) });
    await assert.rejects(store.read(), (err) => err.code === ERROR_CODES.STORE_FAILED);
  });

  it("改名失敗：丟 STORE_FAILED，原本的檔不變，暫存檔清掉", async () => {
    const original = JSON.stringify(emptyState());
    const vfs = fakeFs({ [FILE]: original });
    const store = createJsonFileStore(FILE, { fs: vfs, tempSuffix: () => "t" });
    vfs.failRename = true;
    await assert.rejects(store.write({ ...emptyState(), notes: [] }), (err) => err.code === ERROR_CODES.STORE_FAILED);
    assert.equal(vfs.data.get(path.resolve(FILE)), original);
    assert.equal(vfs.data.has(path.resolve(`${FILE}.tmp-t`)), false);
  });

  it("沒給檔案位置：TypeError", () => {
    assert.throws(() => createJsonFileStore(""), TypeError);
  });

  it("接上服務：重開服務（同一個檔）資料還在，重複請求也還記得", async () => {
    const vfs = fakeFs();
    const open = () => createNoteService({ store: createJsonFileStore(FILE, { fs: vfs }), now: fakeClock(), newId: fakeIds() });
    await open().create({ requestId: "r1", title: "重開之後還在" });
    const reopened = open();
    assert.equal((await reopened.list()).total, 1);
    await reopened.create({ requestId: "r1", title: "重開之後還在" });
    assert.equal((await reopened.list()).total, 1);
  });

  describe("真的磁碟（用系統暫存資料夾，測完刪掉）", () => {
    let dir;
    after(async () => {
      if (dir) await fs.rm(dir, { recursive: true, force: true });
    });

    it("寫進去、讀出來、蓋過去都正常", async () => {
      dir = await fs.mkdtemp(path.join(os.tmpdir(), "notes-base-"));
      const file = path.join(dir, "sub", "notes.json");
      const notes = createNoteService({ store: createJsonFileStore(file), now: fakeClock(), newId: fakeIds() });
      await notes.create({ requestId: "r1", title: "第一筆" });
      await notes.update({ requestId: "r2", id: "note-1", title: "改過" });
      const onDisk = JSON.parse(await fs.readFile(file, "utf8"));
      assert.equal(onDisk.notes[0].title, "改過");
      assert.deepEqual((await fs.readdir(path.dirname(file))).sort(), ["notes.json"]);
    });
  });
});
