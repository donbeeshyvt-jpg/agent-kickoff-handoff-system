// 靜態檢查腳本（tests/web/static-check.mjs）本身的測試：
// 1. 給它故意有問題的小 HTML / CSS，確認每一種問題都抓得到；
// 2. 給它沒問題的小頁面，確認不會亂報；
// 3. 對開工包附的示範頁跑一次，確認全部通過（示範頁被改壞時這裡會紅）。
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkCss, checkHtml, contrastRatio, parseColor, parseCss, report, runChecks } from "./static-check.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const statusOf = (results, id) => results.filter((r) => r.id === id).map((r) => r.status);

const GOOD_HTML = `<!doctype html>
<html lang="zh-Hant">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>好的頁面</title></head>
<body>
  <a href="#main">跳到主要內容</a>
  <header><nav aria-label="主選單"><a href="/">首頁</a></nav></header>
  <main id="main">
    <h1>標題</h1>
    <h2>一節</h2>
    <h3>小節</h3>
    <h2>另一節</h2>
    <form>
      <label for="q">關鍵字</label><span id="q-hint">至少兩個字</span>
      <input id="q" name="q" aria-describedby="q-hint">
      <label>備註 <textarea name="note"></textarea></label>
      <input type="hidden" name="token" value="x">
      <button type="submit">找</button>
    </form>
    <img src="a.png" alt="">
  </main>
  <footer>頁尾</footer>
</body>
</html>`;

/** 故意有問題的頁面：每一項 H 檢查都犯一次。 */
const BAD_HTML = `<!doctype html>
<html>
<head><meta name="viewport" content="width=device-width, user-scalable=no"></head>
<body>
  <button type="button" tabindex="2">先出現的按鈕</button>
  <a href="#nowhere">跳到主要內容</a>
  <h2>沒有 h1 就開始</h2>
  <h4>跳級</h4>
  <form>
    <input id="email" name="email">
    <select name="kind"><option>一</option></select>
    <span id="dup">一</span><span id="dup">二</span>
    <input name="x" aria-describedby="not-here">
  </form>
  <img src="photo.jpg">
</body>
</html>`;

describe("HTML：有問題的每一項都抓得到", () => {
  const results = checkHtml(BAD_HTML, "bad.html");
  for (const [id, what] of [
    ["H01", "<html> 沒有 lang"],
    ["H02", "沒有 <title>"],
    ["H03", "禁止放大"],
    ["H04", "沒有 <h1>"],
    ["H05", "標題跳級"],
    ["H06", "欄位沒有 <label>"],
    ["H07", "圖沒有 alt"],
    ["H08", "第一個可以聚焦的不是跳到主要內容"],
    ["H09", "沒有 <main>"],
    ["H10", "正數的 tabindex"],
    ["H11", "id 重複"],
    ["H12", "aria-describedby 指到不存在的 id"],
  ]) {
    it(`${id}:${what}`, () => assert.deepEqual(statusOf(results, id), ["fail"]));
  }

  it("H06 會列出是哪幾個欄位", () => {
    const h06 = results.find((r) => r.id === "H06");
    assert.match(h06.text, /id="email"/);
    assert.match(h06.text, /name="kind"/);
  });

  it("H08：跳到主要內容的連結在最前面，但目標不存在也算沒過", () => {
    const html = GOOD_HTML.replace('<main id="main">', "<main>");
    assert.deepEqual(statusOf(checkHtml(html), "H08"), ["fail"]);
  });

  it("H01:lang 是空的也算沒過", () => {
    assert.deepEqual(statusOf(checkHtml(GOOD_HTML.replace('lang="zh-Hant"', 'lang=""')), "H01"), ["fail"]);
  });

  it("H04：兩個 <h1> 也算沒過", () => {
    assert.deepEqual(statusOf(checkHtml(GOOD_HTML.replace("<h2>一節</h2>", "<h1>一節</h1>")), "H04"), ["fail"]);
  });

  it("註解和 <script> 裡的標籤不算", () => {
    const html = GOOD_HTML.replace("</main>", '<!-- <h4>註解裡的</h4> --><script>const s = "<img src=x>";</script></main>');
    const r = checkHtml(html);
    assert.deepEqual(statusOf(r, "H05"), ["pass"]);
    assert.deepEqual(statusOf(r, "H07"), ["pass"]);
  });
});

describe("HTML：沒有問題的頁面不會亂報", () => {
  it("十二項全部通過", () => {
    const results = checkHtml(GOOD_HTML, "good.html");
    assert.equal(results.length, 12);
    assert.deepEqual(results.filter((r) => r.status !== "pass"), []);
  });
});

const GOOD_CSS = `
:root {
  /* 對比：--color-text / --color-bg >= 4.5 */
  --ref-black: #111111;
  --ref-white: #fafafa;
  --color-text: var(--ref-black);
  --color-bg: var(--ref-white);
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) { --color-text: var(--ref-white); --color-bg: var(--ref-black); }
}
:focus-visible { outline: 3px solid blue; }
.box:focus { outline: none; }
.box:focus-visible { outline: 3px solid blue; }
@media (prefers-reduced-motion: no-preference) { .box { transition: color 100ms; } }
@keyframes spin { to { transform: rotate(1turn); } }
.btn { background: var(--color-bg); color: var(--color-text); }
.btn:hover { text-decoration-line: underline; }
.btn:active { background: var(--color-text); color: var(--color-bg); }
`;

/** 懸停只換一點點底色（白 → 很淺的灰）：跟複查找到的次要按鈕問題同一種 */
const WEAK_HOVER_CSS = `
:root {
  --surface: #ffffff;
  --sunken: #ecebe6;
  --text: #1b1b19;
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --surface: #1b1b19; --sunken: #222220; --text: #ecebe6; } }
@media (prefers-reduced-motion: reduce) { * { transition: none; } }
.btn { background: var(--surface); color: var(--text); border: 1px solid var(--text); }
.btn:hover { background: var(--sunken); }
`;

describe("CSS：有問題的每一項都抓得到", () => {
  it("S01、S02：沒有處理減少動態和深色模式", () => {
    const r = checkCss([{ path: "a.css", text: ":root { --x: #fff; } .a { color: red; }" }]);
    assert.deepEqual(statusOf(r, "S01"), ["fail"]);
    assert.deepEqual(statusOf(r, "S02"), ["fail"]);
  });

  it("S03：拿掉焦點外框卻沒有替代樣式（含逗號分開的選擇器、outline: 0）", () => {
    const r = checkCss([{ path: "a.css", text: GOOD_CSS + "\n.a:focus, .b:focus { outline: 0; }\n*:focus { outline: none; }" }]);
    const s03 = r.find((x) => x.id === "S03");
    assert.equal(s03.status, "fail");
    assert.match(s03.text, /\.a:focus/);
    assert.match(s03.text, /\.b:focus/);
    assert.match(s03.text, /\*:focus/);
    assert.doesNotMatch(s03.text, /\.box:focus/, "有寫 :focus-visible 替代的不應該被報");
  });

  it("S03：同一條規則用 box-shadow 替代的不算沒過", () => {
    const r = checkCss([{ path: "a.css", text: GOOD_CSS + "\n.c:focus { outline: none; box-shadow: 0 0 0 3px blue; }" }]);
    assert.deepEqual(statusOf(r, "S03"), ["pass"]);
  });

  it("S04：對比不夠就沒過，而且淺色、深色兩種外觀都會算", () => {
    const low = GOOD_CSS.replace("--ref-black: #111111", "--ref-black: #999999");
    const r = checkCss([{ path: "a.css", text: low }]);
    const s04 = r.filter((x) => x.id === "S04");
    assert.equal(s04.length, 2, "預設一組、深色一組");
    assert.deepEqual(s04.map((x) => x.status), ["fail", "fail"]);
    assert.match(s04[1].text, /prefers-color-scheme: dark/);
  });

  it("S04：顏色看不懂（例 oklch、color-mix）、半透明、變數找不到 → 印「要人工確認」，不是通過", () => {
    const css = `:root {
      /* 對比：--a / --bg >= 4.5 */
      /* 對比：--b / --bg >= 4.5 */
      /* 對比：--c / --bg >= 4.5 */
      /* 對比：--d / --bg >= 4.5 */
      --bg: #ffffff;
      --a: oklch(0.3 0.1 250);
      --b: color-mix(in oklab, black 80%, white);
      --c: rgba(0, 0, 0, 0.5);
    }
    @media (prefers-color-scheme: dark) { :root { } }
    @media (prefers-reduced-motion: reduce) { * { transition: none; } }`;
    const s04 = checkCss([{ path: "a.css", text: css }]).filter((x) => x.id === "S04");
    assert.deepEqual(s04.map((x) => x.status), ["manual", "manual", "manual", "manual"]);
    for (const x of s04) assert.match(x.text, /這一組沒辦法自動算[,，]要人工確認/);
    assert.match(s04[3].text, /找不到 --d/);
  });

  it("S04：沒有任何對比標記 → 要人工確認", () => {
    const s04 = checkCss([{ path: "a.css", text: "@media (prefers-color-scheme: dark) {} @media (prefers-reduced-motion: reduce) {}" }]).filter((x) => x.id === "S04");
    assert.deepEqual(s04.map((x) => x.status), ["manual"]);
  });

  it("S05：懸停只換一點點底色（淺色 1.19、深色 1.08）→ 兩種外觀都沒過，而且印出數字", () => {
    const s05 = checkCss([{ path: "a.css", text: WEAK_HOVER_CSS }]).filter((x) => x.id === "S05");
    assert.deepEqual(s05.map((x) => x.status), ["fail", "fail"], "預設一組、深色一組");
    assert.match(s05[0].text, /\.btn:hover/);
    assert.match(s05[0].text, /狀態變化 = 1\.19\(底色\)/);
    assert.match(s05[1].text, /狀態變化 = 1\.08\(底色\)/);
    assert.match(s05[1].text, /prefers-color-scheme: dark/);
  });

  it("S05：同樣的懸停加上底線 → 通過（底線的對比 = 字對新底色）", () => {
    const fixed = WEAK_HOVER_CSS.replace(".btn:hover { background: var(--sunken); }", ".btn:hover { background: var(--sunken); text-decoration-line: underline; }");
    const s05 = checkCss([{ path: "a.css", text: fixed }]).filter((x) => x.id === "S05");
    assert.deepEqual(s05.map((x) => x.status), ["pass", "pass"]);
    assert.match(s05[0].text, /\(底線\)/);
  });

  it("S05：換了明顯的邊框色也算狀態變化", () => {
    const css = WEAK_HOVER_CSS.replace(".btn:hover { background: var(--sunken); }", ".btn:hover { border-color: var(--surface); }");
    const s05 = checkCss([{ path: "a.css", text: css }]).filter((x) => x.id === "S05");
    assert.deepEqual(s05.map((x) => x.status), ["pass", "pass"]);
    assert.match(s05[0].text, /\(邊框\)/);
  });

  it("S05：按下時字和底的對比不夠 → 沒過", () => {
    // 按下時底色換成深字的顏色，字卻換成另一個深灰：底色變化夠大，但字讀不到
    const css = WEAK_HOVER_CSS.replace(".btn:hover { background: var(--sunken); }", ".btn:active { background: var(--text); color: #333333; }");
    const active = checkCss([{ path: "a.css", text: css }]).filter((x) => x.id === "S05" && x.text.includes(":active"));
    assert.equal(active[0].status, "fail");
    assert.match(active[0].text, /變化後的字只有/);
  });

  it("S05：找不到一般狀態、顏色看不懂、沒有任何懸停樣式 → 要人工確認，不是通過", () => {
    const noBase = checkCss([{ path: "a.css", text: WEAK_HOVER_CSS.replace(".btn { background: var(--surface); color: var(--text); border: 1px solid var(--text); }", "") }]).filter((x) => x.id === "S05");
    assert.deepEqual([...new Set(noBase.map((x) => x.status))], ["manual"]);
    assert.match(noBase[0].text, /找不到一般狀態/);
    const unknown = checkCss([{ path: "a.css", text: WEAK_HOVER_CSS.replace("--sunken: #ecebe6;", "--sunken: oklch(0.9 0 0);") }]).filter((x) => x.id === "S05");
    assert.equal(unknown[0].status, "manual");
    const none = checkCss([{ path: "a.css", text: ":root { --a: #fff; } @media (prefers-color-scheme: dark) {} @media (prefers-reduced-motion: reduce) {}" }]).filter((x) => x.id === "S05");
    assert.deepEqual(none.map((x) => x.status), ["manual"]);
  });

  it("S05：只改底線粗細（連結的 a:hover）不算要比的狀態，不會亂報", () => {
    const css = GOOD_CSS + "\na { color: var(--color-text); text-decoration-line: underline; }\na:hover { text-decoration-thickness: 2px; }";
    const s05 = checkCss([{ path: "a.css", text: css }]).filter((x) => x.id === "S05");
    assert.equal(s05.some((x) => x.text.includes("a:hover")), false);
  });
});

describe("CSS：沒有問題的樣式不會亂報", () => {
  it("五項全部通過", () => {
    const r = checkCss([{ path: "good.css", text: GOOD_CSS }]);
    assert.deepEqual(r.filter((x) => x.status !== "pass"), []);
    assert.deepEqual([...new Set(r.map((x) => x.id))], ["S01", "S02", "S03", "S04", "S05"]);
  });

  it("@keyframes 裡的 to { } 不會被當成規則", () => {
    assert.equal(parseCss(GOOD_CSS).some((x) => x.selector === "to"), false);
  });
});

describe("對比的算法", () => {
  it("黑對白是 21，同色是 1", () => {
    assert.equal(Math.round(contrastRatio(parseColor("#000"), parseColor("#ffffff")) * 100) / 100, 21);
    assert.equal(Math.round(contrastRatio(parseColor("#777777"), parseColor("#777777")) * 100) / 100, 1);
  });

  it("跟已知的值對得上：#767676 對白約 4.54", () => {
    const r = contrastRatio(parseColor("#767676"), parseColor("white"));
    assert.ok(r > 4.53 && r < 4.55, `算出來是 ${r}`);
  });

  it("看得懂 hex、rgb()、hsl() 三種寫法，看不懂的回 null", () => {
    assert.deepEqual(parseColor("#0f0"), { r: 0, g: 255, b: 0, a: 1 });
    assert.deepEqual(parseColor("rgb(10 20 30 / 50%)"), { r: 10, g: 20, b: 30, a: 0.5 });
    const h = parseColor("hsl(0, 100%, 50%)");
    assert.deepEqual([Math.round(h.r), Math.round(h.g), Math.round(h.b)], [255, 0, 0]);
    assert.equal(parseColor("oklch(0.5 0.1 200)"), null);
  });
});

describe("整合和結束代碼", () => {
  it("有沒過 → 結束代碼 1；只有要人工確認 → 0，加 --strict 變 1", () => {
    assert.equal(report(runChecks({ html: [{ path: "bad.html", text: BAD_HTML }], css: [{ path: "a.css", text: GOOD_CSS }] })).code, 1);
    const manualOnly = runChecks({ html: [{ path: "good.html", text: GOOD_HTML }], css: [{ path: "a.css", text: GOOD_CSS.replace("#111111", "oklch(0.2 0 0)") }] });
    assert.equal(report(manualOnly).code, 0);
    assert.equal(report(manualOnly, { strict: true }).code, 1);
    assert.match(report(manualOnly).text, /要人工確認/);
  });

  it("沒有 HTML 或沒有 CSS 檔 → 沒過", () => {
    assert.equal(report(runChecks({ html: [], css: [] })).code, 1);
  });

  it("每一項印一行，開頭是 [通過] / [沒過] / [人工]", () => {
    const { text } = report(runChecks({ html: [{ path: "bad.html", text: BAD_HTML }], css: [{ path: "a.css", text: GOOD_CSS }] }));
    const lines = text.split("\n").filter((l) => /^\[/.test(l));
    assert.ok(lines.length >= 16);
    for (const l of lines) assert.match(l, /^\[(通過|沒過|人工)\] [HS]\d\d /);
  });

  it("命令列：對開工包附的示範頁（src/web/）跑，全部通過、結束代碼 0", () => {
    const r = spawnSync(process.execPath, [path.join(here, "static-check.mjs")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /沒過 0 項/);
  });

  it("命令列：給不存在的路徑 → 結束代碼 2", () => {
    const r = spawnSync(process.execPath, [path.join(here, "static-check.mjs"), path.join(here, "沒有這個資料夾")], { encoding: "utf8" });
    assert.equal(r.status, 2);
  });
});
