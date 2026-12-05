// 測試共用的小工具：固定的時間、固定的識別碼、會失敗的存放處。
// 這些都是「從參數帶進去」的東西，所以測試不用改系統時間、不用碰真的檔案。
import { createMemoryStore } from "../../src/notes/index.js";

/** 每呼叫一次往後一秒的時鐘，從 2026-01-01T00:00:00Z 開始。 */
export function fakeClock(start = "2026-01-01T00:00:00.000Z") {
  let t = new Date(start).getTime();
  const clock = () => {
    const d = new Date(t);
    t += 1000;
    return d;
  };
  return clock;
}

/** 依序產生 note-1、note-2… 的識別碼產生器。 */
export function fakeIds(prefix = "note-") {
  let n = 0;
  return () => `${prefix}${++n}`;
}

/** 包一層記憶體存放處，記下寫了幾次；`failNextWrites` 設成 n 就讓接下來 n 次寫入失敗。 */
export function spyStore(initial) {
  const inner = createMemoryStore(initial);
  const spy = {
    writes: 0,
    failNextWrites: 0,
    async read() {
      return inner.read();
    },
    async write(state) {
      if (spy.failNextWrites > 0) {
        spy.failNextWrites--;
        throw new Error("模擬的磁碟錯誤");
      }
      spy.writes++;
      return inner.write(state);
    },
  };
  return spy;
}
