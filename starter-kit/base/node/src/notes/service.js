// 筆記服務：新增、列出、查一筆、修改、刪除。
//
// 這個檔示範「一個模組該有的樣子」：
// 1. 對外介面清楚：只有 createNoteService 回傳的五個方法。
// 2. 輸入一律先檢查（validate.js），錯了丟有代碼的 NoteError。
// 3. 會改資料的三個動作（create / update / remove）都要帶請求識別碼（requestId）：
//    同一個識別碼、同樣的內容再送一次 → 不會再做一次，直接回第一次的結果（冪等）；
//    同一個識別碼、內容不一樣 → 丟 REQUEST_ID_REUSED（多半是呼叫端的錯）。
//    失敗的請求不記，修好再用同一個識別碼送就會做。
// 4. 不依賴全域狀態：時間（now）、識別碼產生器（newId）、存放處（store）都從參數帶進來，測試可以換成固定的。
// 5. 一次只處理一個改動（排隊），所以同時送進來的請求不會互相蓋掉；寫入失敗時整個改動都不算數。
import { randomUUID } from "node:crypto";
import { ERROR_CODES, NoteError } from "./errors.js";
import {
  checkBody,
  checkExpectedVersion,
  checkInputObject,
  checkListOptions,
  checkNoteId,
  checkRequestId,
  checkTitle,
  resolveLimits,
} from "./validate.js";
import { assertState, createMemoryStore } from "./stores.js";

/**
 * @typedef {{ id: string, title: string, body: string, createdAt: string, updatedAt: string, version: number }} Note
 */

/**
 * 建立筆記服務。
 * @param {object} [deps]
 * @param {{ read(): Promise<object>, write(state: object): Promise<void> }} [deps.store] 存放處；沒給用記憶體
 * @param {() => Date | string | number} [deps.now] 現在時間；沒給用系統時間
 * @param {() => string} [deps.newId] 產生筆記識別碼；沒給用 randomUUID
 * @param {Partial<typeof import("./validate.js").DEFAULT_LIMITS>} [deps.limits] 上限設定
 */
export function createNoteService(deps = {}) {
  const store = deps.store || createMemoryStore();
  const now = deps.now || (() => new Date());
  const newId = deps.newId || randomUUID;
  const limits = resolveLimits(deps.limits);
  if (typeof store.read !== "function" || typeof store.write !== "function") throw new TypeError("store 要有 read() 和 write()");
  if (typeof now !== "function") throw new TypeError("now 要是函式");
  if (typeof newId !== "function") throw new TypeError("newId 要是函式");

  // 排隊：每個動作接在上一個後面做。上一個失敗不影響下一個。
  let queue = Promise.resolve();
  function serial(task) {
    const run = queue.then(task, task);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  function timestamp() {
    const value = now();
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) throw new TypeError("now() 回傳的不是合法的時間");
    return date.toISOString();
  }

  async function load() {
    try {
      return assertState(await store.read(), "存放處");
    } catch (err) {
      if (err instanceof NoteError) throw err;
      throw new NoteError(ERROR_CODES.STORE_FAILED, "讀不到筆記資料", { cause: err });
    }
  }

  async function save(state) {
    try {
      await store.write(state);
    } catch (err) {
      if (err instanceof NoteError) throw err;
      throw new NoteError(ERROR_CODES.STORE_FAILED, "筆記資料寫不進去，這次的改動沒有存", { cause: err });
    }
  }

  function findNote(state, id) {
    const note = state.notes.find((n) => n.id === id);
    if (!note) throw new NoteError(ERROR_CODES.NOT_FOUND, "找不到這筆筆記", { field: "id", details: { id } });
    return note;
  }

  /**
   * 冪等的骨架：同一個請求識別碼只做一次。
   * @param {string} op 動作名稱
   * @param {string} requestId
   * @param {object} payload 決定「是不是同一個請求」的內容（已經檢查、整理過的）
   * @param {(state: object, at: string) => unknown} apply 真的去改狀態；回傳要給呼叫端的結果
   */
  function mutate(op, requestId, payload, apply) {
    const fingerprint = JSON.stringify([op, payload]);
    return serial(async () => {
      const state = await load();
      const seen = state.requests.find((r) => r.requestId === requestId);
      if (seen) {
        if (seen.fingerprint !== fingerprint) {
          throw new NoteError(ERROR_CODES.REQUEST_ID_REUSED, "這個請求識別碼已經用在別的請求上了；新的請求要用新的識別碼", {
            field: "requestId",
            details: { requestId, firstOp: seen.op },
          });
        }
        return structuredClone(seen.result);
      }
      const at = timestamp();
      const result = apply(state, at);
      state.requests.push({ requestId, op, fingerprint, result: structuredClone(result), at });
      if (state.requests.length > limits.requestMemory) state.requests.splice(0, state.requests.length - limits.requestMemory);
      await save(state);
      return structuredClone(result);
    });
  }

  return Object.freeze({
    /** 上限設定（唯讀），給呼叫端顯示「最多幾個字」用。 */
    limits,

    /**
     * 新增一筆筆記。
     * @param {{ requestId: string, title: string, body?: string }} input
     * @returns {Promise<Note>}
     */
    create(input) {
      try {
        checkInputObject(input, "新增筆記");
        const requestId = checkRequestId(input.requestId);
        const title = checkTitle(input.title, limits);
        const body = checkBody(input.body, limits);
        return mutate("create", requestId, { title, body }, (state, at) => {
          if (state.notes.length >= limits.maxNotes) {
            throw new NoteError(ERROR_CODES.LIMIT_REACHED, `最多只能存 ${limits.maxNotes} 筆筆記，先刪掉一些再新增`, { details: { max: limits.maxNotes } });
          }
          const id = newId();
          if (typeof id !== "string" || id.length === 0) throw new TypeError("newId() 要回傳非空字串");
          if (state.notes.some((n) => n.id === id)) {
            throw new NoteError(ERROR_CODES.ID_COLLISION, "產生的筆記識別碼跟已經有的重複了，這次沒有新增", { details: { id } });
          }
          const note = { id, title, body, createdAt: at, updatedAt: at, version: 1 };
          state.notes.push(note);
          return note;
        });
      } catch (err) {
        return Promise.reject(err);
      }
    },

    /**
     * 列出筆記，最新修改的在前面。
     * @param {{ limit?: number, offset?: number }} [options]
     * @returns {Promise<{ items: Note[], total: number, limit: number, offset: number }>}
     */
    list(options) {
      try {
        const { limit, offset } = checkListOptions(options, limits);
        return serial(async () => {
          const state = await load();
          const sorted = [...state.notes].sort((a, b) => (a.updatedAt === b.updatedAt ? a.id.localeCompare(b.id) : a.updatedAt < b.updatedAt ? 1 : -1));
          return { items: structuredClone(sorted.slice(offset, offset + limit)), total: sorted.length, limit, offset };
        });
      } catch (err) {
        return Promise.reject(err);
      }
    },

    /**
     * 查一筆。
     * @param {string} id
     * @returns {Promise<Note>}
     */
    get(id) {
      try {
        const noteId = checkNoteId(id);
        return serial(async () => structuredClone(findNote(await load(), noteId)));
      } catch (err) {
        return Promise.reject(err);
      }
    },

    /**
     * 修改標題或內容（至少給一樣）。帶 expectedVersion 時，版本對不上就不改（防止蓋掉別人的改動）。
     * @param {{ requestId: string, id: string, title?: string, body?: string, expectedVersion?: number }} input
     * @returns {Promise<Note>}
     */
    update(input) {
      try {
        checkInputObject(input, "修改筆記");
        const requestId = checkRequestId(input.requestId);
        const id = checkNoteId(input.id);
        const expectedVersion = checkExpectedVersion(input.expectedVersion);
        if (input.title === undefined && input.body === undefined) {
          throw new NoteError(ERROR_CODES.INVALID_INPUT, "要改什麼？標題（title）和內容（body）至少給一樣", { field: "input" });
        }
        const changes = {};
        if (input.title !== undefined) changes.title = checkTitle(input.title, limits);
        if (input.body !== undefined) changes.body = checkBody(input.body, limits);
        return mutate("update", requestId, { id, expectedVersion, ...changes }, (state, at) => {
          const note = findNote(state, id);
          if (expectedVersion !== undefined && note.version !== expectedVersion) {
            throw new NoteError(ERROR_CODES.VERSION_CONFLICT, "這筆筆記在你讀取之後被改過了；重新讀一次再改", {
              field: "expectedVersion",
              details: { expected: expectedVersion, current: note.version },
            });
          }
          Object.assign(note, changes, { updatedAt: at, version: note.version + 1 });
          return note;
        });
      } catch (err) {
        return Promise.reject(err);
      }
    },

    /**
     * 刪除一筆。同一個請求識別碼再送一次，回一樣的結果（不會說找不到）。
     * @param {{ requestId: string, id: string }} input
     * @returns {Promise<{ id: string, removed: true }>}
     */
    remove(input) {
      try {
        checkInputObject(input, "刪除筆記");
        const requestId = checkRequestId(input.requestId);
        const id = checkNoteId(input.id);
        return mutate("remove", requestId, { id }, (state) => {
          findNote(state, id);
          state.notes = state.notes.filter((n) => n.id !== id);
          return { id, removed: true };
        });
      } catch (err) {
        return Promise.reject(err);
      }
    },
  });
}
