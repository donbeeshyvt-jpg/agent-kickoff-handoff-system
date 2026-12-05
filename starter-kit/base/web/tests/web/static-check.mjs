#!/usr/bin/env node
// 介面的靜態檢查（零依賴）。讀 HTML 和 CSS 檔，檢查「機械性、看原始碼就判斷得了」的問題，每一項印一行。
//
// 用法（在專案根目錄）：
//   node tests/web/static-check.mjs                 檢查 src/web/ 底下所有 .html 和 .css
//   node tests/web/static-check.mjs <檔或資料夾…>   只檢查指定的
//   node tests/web/static-check.mjs --strict        「要人工確認」的項目也當成沒過
//
// 每一行的開頭：[通過] / [沒過] / [人工]（這一項沒辦法自動判斷，要人看，不算通過）。
// 結束代碼：0 = 沒有「沒過」（有「人工」時最後會再提醒一次）；1 = 有「沒過」（或 --strict 時有「人工」）；2 = 用法錯誤。
//
// 這支只看原始碼，**不能取代**用鍵盤走一遍、用螢幕報讀器聽一遍、在各種寬度和深色模式下看一遍。
// 那些是美術檢查的工作（doc/skills/frontend-engineer/美術包/）。
//
// HTML 檢查：
//   H01 <html> 有 lang            H02 有 <title>                 H03 有 viewport，而且沒有禁止放大
//   H04 剛好一個 <h1>             H05 標題階層沒有跳級           H06 每個表單欄位有對應的 <label>
//   H07 每張圖有 alt              H08 第一個可以聚焦的是跳到主要內容的連結，目標存在
//   H09 剛好一個 <main>           H10 沒有正數的 tabindex        H11 id 不重複
//   H12 aria-describedby / aria-labelledby 指到的 id 都存在
// CSS 檢查：
//   S01 有處理 prefers-reduced-motion     S02 有處理 prefers-color-scheme
//   S03 拿掉焦點外框的地方都有替代樣式    S04 設計變數裡標了「對比：A / B >= 數字」的每一組，在每種外觀下都達到門檻
//   S05 每一條 :hover / :active 規則，在每種外觀下：變化後的字和底 >= 4.5；狀態變化（跟同一個元件的一般狀態比）>= 3
//       狀態變化取下面幾種裡最大的一個：底色換了（新底色對舊底色）、字色換了（新字色對舊字色）、
//       邊框色換了（新框對舊框）、多了底線（字色對新底色）。門檻 3 是借 WCAG 1.4.11（非文字 3:1）的數字，WCAG 本身沒有規定懸停要多明顯
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// ───────────── 小工具 ─────────────

const pass = (id, text) => ({ id, status: "pass", text });
const fail = (id, text) => ({ id, status: "fail", text });
const manual = (id, text) => ({ id, status: "manual", text });

function stripHtmlComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, "");
}

/** 把 <script>、<style> 的內容拿掉（標籤留著），避免裡面的字被當成標籤。 */
function stripRawText(html) {
  return html.replace(/<(script|style)\b([^>]*)>[\s\S]*?<\/\1\s*>/gi, "<$1$2></$1>");
}

/** 解析屬性。值沒有寫的屬性（例 hidden）回傳空字串。 */
export function parseAttrs(source) {
  const attrs = {};
  const re = /([^\s=\/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(source || ""))) {
    const name = m[1].toLowerCase();
    if (!(name in attrs)) attrs[name] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return attrs;
}

/** 依序列出每個標籤（開始和結束）：{ name, closing, attrs, index }。 */
export function scanTags(html) {
  const clean = stripRawText(stripHtmlComments(html));
  const tags = [];
  const re = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[^<>]*?)?)\s*\/?>/g;
  let m;
  while ((m = re.exec(clean))) tags.push({ name: m[2].toLowerCase(), closing: m[1] === "/", attrs: m[1] ? {} : parseAttrs(m[3]), index: m.index });
  return { tags, clean };
}

const NOT_LABELLED_INPUT_TYPES = new Set(["hidden", "submit", "button", "reset", "image"]);

function isFocusable(tag) {
  const a = tag.attrs;
  if ("disabled" in a) return false;
  if (a.tabindex !== undefined && Number(a.tabindex) < 0) return false;
  if (a.tabindex !== undefined && Number(a.tabindex) >= 0) return true;
  if (tag.name === "a") return a.href !== undefined;
  if (tag.name === "input") return (a.type || "text").toLowerCase() !== "hidden";
  return ["button", "select", "textarea", "summary", "iframe"].includes(tag.name) || a.contenteditable !== undefined;
}

// ───────────── HTML ─────────────

/** 檢查一份 HTML，回傳每一項的結果。 */
export function checkHtml(html, file = "(HTML)") {
  const { tags, clean } = scanTags(html);
  const open = tags.filter((t) => !t.closing);
  const out = [];
  const name = (s) => `${file}:${s}`;

  // H01
  const htmlTag = open.find((t) => t.name === "html");
  if (!htmlTag) out.push(fail("H01", name("找不到 <html>")));
  else if (!htmlTag.attrs.lang || !htmlTag.attrs.lang.trim()) out.push(fail("H01", name("<html> 沒有 lang（繁體中文寫 lang=\"zh-Hant\"）")));
  else out.push(pass("H01", name(`<html> 有 lang(${htmlTag.attrs.lang})`)));

  // H02
  const title = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(clean);
  if (!title || !title[1].trim()) out.push(fail("H02", name("沒有 <title>，或 <title> 是空的")));
  else out.push(pass("H02", name(`有 <title>(${title[1].trim()})`)));

  // H03
  const viewport = open.find((t) => t.name === "meta" && (t.attrs.name || "").toLowerCase() === "viewport");
  if (!viewport) out.push(fail("H03", name("沒有 <meta name=\"viewport\">")));
  else {
    const content = (viewport.attrs.content || "").toLowerCase().replace(/\s+/g, "");
    const maxScale = /maximum-scale=([\d.]+)/.exec(content);
    if (!content.includes("width=device-width")) out.push(fail("H03", name("viewport 沒有 width=device-width")));
    else if (/user-scalable=(no|0)/.test(content) || (maxScale && Number(maxScale[1]) < 2)) out.push(fail("H03", name("viewport 禁止或限制了放大（user-scalable=no / maximum-scale 小於 2），使用者沒辦法把字放大")));
    else out.push(pass("H03", name("有 viewport(width=device-width)，沒有禁止放大")));
  }

  // H04
  const h1s = open.filter((t) => t.name === "h1").length;
  if (h1s === 1) out.push(pass("H04", name("剛好一個 <h1>")));
  else out.push(fail("H04", name(`<h1> 有 ${h1s} 個（要剛好一個）`)));

  // H05
  const levels = open.filter((t) => /^h[1-6]$/.test(t.name)).map((t) => Number(t.name[1]));
  const jumps = [];
  if (levels.length && levels[0] !== 1) jumps.push(`第一個標題是 h${levels[0]}，不是 h1`);
  for (let i = 1; i < levels.length; i++) if (levels[i] > levels[i - 1] + 1) jumps.push(`h${levels[i - 1]} 後面直接接 h${levels[i]}`);
  if (!levels.length) out.push(fail("H05", name("沒有任何標題")));
  else if (jumps.length) out.push(fail("H05", name(`標題階層跳級：${jumps.join(";")}`)));
  else out.push(pass("H05", name(`標題階層沒有跳級（${levels.map((l) => `h${l}`).join(" → ")}）`)));

  // H06
  const labelFor = new Set(open.filter((t) => t.name === "label" && t.attrs.for).map((t) => t.attrs.for));
  const unlabelled = [];
  let fieldCount = 0;
  let labelDepth = 0;
  for (const t of tags) {
    if (t.name === "label") {
      labelDepth += t.closing ? -1 : 1;
      continue;
    }
    if (t.closing) continue;
    const isField = (t.name === "input" && !NOT_LABELLED_INPUT_TYPES.has((t.attrs.type || "text").toLowerCase())) || t.name === "select" || t.name === "textarea";
    if (!isField) continue;
    fieldCount++;
    const ok = labelDepth > 0 || (t.attrs.id && labelFor.has(t.attrs.id));
    if (!ok) unlabelled.push(`<${t.name}${t.attrs.id ? ` id="${t.attrs.id}"` : ""}${t.attrs.name ? ` name="${t.attrs.name}"` : ""}>`);
  }
  if (unlabelled.length) out.push(fail("H06", name(`這些欄位沒有對應的 <label>（用 <label for="欄位的 id">，或把欄位包在 <label> 裡）：${unlabelled.join("、")}`)));
  else out.push(pass("H06", name(`每個表單欄位都有對應的 <label>（${fieldCount} 個欄位）`)));

  // H07
  const imgs = open.filter((t) => t.name === "img");
  const noAlt = imgs.filter((t) => !("alt" in t.attrs));
  if (noAlt.length) out.push(fail("H07", name(`有 ${noAlt.length} 張圖沒有 alt（裝飾圖寫 alt=""，有意義的圖寫它在說什麼）：${noAlt.map((t) => t.attrs.src || "（沒有 src）").join("、")}`)));
  else out.push(pass("H07", name(imgs.length ? `每張圖都有 alt（${imgs.length} 張）` : "沒有圖片（不用 alt）")));

  // H08
  const ids = open.filter((t) => t.attrs.id).map((t) => t.attrs.id);
  const bodyAt = open.findIndex((t) => t.name === "body");
  const first = open.slice(bodyAt + 1).find(isFocusable);
  if (!first) out.push(fail("H08", name("頁面上沒有任何可以聚焦的東西，也沒有跳到主要內容的連結")));
  else if (first.name !== "a" || !(first.attrs.href || "").startsWith("#") || first.attrs.href.length < 2) {
    out.push(fail("H08", name(`第一個可以聚焦的是 <${first.name}>，不是跳到主要內容的連結（<a href="#main">跳到主要內容</a> 要放在 <body> 的最前面）`)));
  } else if (!ids.includes(first.attrs.href.slice(1))) {
    out.push(fail("H08", name(`跳到主要內容的連結指到 ${first.attrs.href}，但頁面上沒有這個 id`)));
  } else out.push(pass("H08", name(`第一個可以聚焦的是跳到主要內容的連結（${first.attrs.href}），目標存在`)));

  // H09
  const mains = open.filter((t) => t.name === "main").length;
  if (mains === 1) out.push(pass("H09", name("剛好一個 <main>")));
  else out.push(fail("H09", name(`<main> 有 ${mains} 個（要剛好一個）`)));

  // H10
  const positive = open.filter((t) => t.attrs.tabindex !== undefined && Number(t.attrs.tabindex) > 0);
  if (positive.length) out.push(fail("H10", name(`有正數的 tabindex（會打亂鍵盤順序）：${positive.map((t) => `<${t.name} tabindex="${t.attrs.tabindex}">`).join("、")}`)));
  else out.push(pass("H10", name("沒有正數的 tabindex")));

  // H11
  const seen = new Set();
  const dup = new Set();
  for (const id of ids) (seen.has(id) ? dup : seen).add(id);
  if (dup.size) out.push(fail("H11", name(`id 重複：${[...dup].join("、")}（標籤和說明是靠 id 連的，重複會連錯）`)));
  else out.push(pass("H11", name(`id 沒有重複（${ids.length} 個）`)));

  // H12
  const broken = [];
  for (const t of open) {
    for (const attr of ["aria-describedby", "aria-labelledby"]) {
      if (t.attrs[attr] === undefined) continue;
      for (const ref of t.attrs[attr].split(/\s+/).filter(Boolean)) if (!seen.has(ref)) broken.push(`<${t.name}${t.attrs.id ? ` id="${t.attrs.id}"` : ""}> 的 ${attr} 指到 ${ref}`);
    }
  }
  if (broken.length) out.push(fail("H12", name(`指到不存在的 id:${broken.join("、")}`)));
  else out.push(pass("H12", name("aria-describedby / aria-labelledby 指到的 id 都存在")));

  return out;
}

// ───────────── CSS ─────────────

/** 拿出「對比：A / B >= 數字」的標記（要在拿掉註解之前做）。 */
export function readContrastMarks(css) {
  const marks = [];
  const re = /\/\*\s*對比\s*[:：]\s*(--[\w-]+)\s*\/\s*(--[\w-]+)\s*>=\s*([\d.]+)\s*\*\//g;
  let m;
  while ((m = re.exec(css))) marks.push({ fg: m[1], bg: m[2], min: Number(m[3]) });
  return marks;
}

/** 在最上層用逗號切開（括號裡的逗號不切）。 */
function splitTop(text, sep) {
  const parts = [];
  let depth = 0;
  let quote = "";
  let buf = "";
  for (const c of text) {
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === sep && depth === 0) {
      parts.push(buf);
      buf = "";
      continue;
    }
    buf += c;
  }
  parts.push(buf);
  return parts.map((s) => s.trim()).filter(Boolean);
}

/**
 * 把 CSS 拆成一條一條的規則：{ selector, decls: [[屬性，值]], media }。
 * @media / @supports / @layer / @container 裡的規則會帶著它們的條件；@keyframes、@font-face 裡的不算規則。
 */
export function parseCss(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  const stack = [];
  let buf = "";
  let quote = "";
  for (const c of text) {
    if (quote) {
      buf += c;
      if (c === quote) quote = "";
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      buf += c;
      continue;
    }
    if (c === "{") {
      const prelude = buf.trim();
      buf = "";
      if (prelude.startsWith("@")) {
        const group = /^@(media|supports|layer|container|scope|document)\b/i.test(prelude);
        stack.push({ type: group ? "group" : "skip", prelude });
      } else stack.push({ type: stack.some((s) => s.type === "skip") ? "skip" : "rule", prelude });
      continue;
    }
    if (c === "}") {
      const top = stack.pop();
      if (top && top.type === "rule") {
        const decls = splitTop(buf, ";")
          .map((d) => {
            const at = d.indexOf(":");
            return at > 0 ? [d.slice(0, at).trim().toLowerCase(), d.slice(at + 1).trim()] : null;
          })
          .filter(Boolean);
        const media = stack.filter((s) => s.type === "group").map((s) => s.prelude).join(" ") || null;
        rules.push({ selector: top.prelude, decls, media });
      }
      buf = "";
      continue;
    }
    if (c === ";" && (!stack.length || stack[stack.length - 1].type !== "rule")) {
      buf = "";
      continue;
    }
    buf += c;
  }
  return rules;
}

const NAMED = { white: "#ffffff", black: "#000000" };

/** 把顏色字串轉成 { r, g, b, a }（0~255、0~1）。看不懂就回 null。 */
export function parseColor(value) {
  const v = String(value).trim().toLowerCase();
  if (NAMED[v]) return parseColor(NAMED[v]);
  if (v === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((x) => x + x).join("");
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  m = /^rgba?\(\s*([^)]*)\)$/.exec(v);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const ch = (p) => (p.endsWith("%") ? (parseFloat(p) / 100) * 255 : parseFloat(p));
    const alpha = parts[3] === undefined ? 1 : parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    const c = { r: ch(parts[0]), g: ch(parts[1]), b: ch(parts[2]), a: alpha };
    return Object.values(c).some(Number.isNaN) ? null : c;
  }
  m = /^hsla?\(\s*([^)]*)\)$/.exec(v);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const hue = (((parseFloat(parts[0]) % 360) + 360) % 360) / 360;
    const s = parseFloat(parts[1]) / 100;
    const l = parseFloat(parts[2]) / 100;
    const alpha = parts[3] === undefined ? 1 : parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    if ([hue, s, l, alpha].some(Number.isNaN)) return null;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = (t) => {
      t = (t + 1) % 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return { r: f(hue + 1 / 3) * 255, g: f(hue) * 255, b: f(hue - 1 / 3) * 255, a: alpha };
  }
  return null;
}

/** WCAG 的相對亮度。 */
function luminance({ r, g, b }) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** 兩個不透明顏色的對比值（1 到 21）。 */
export function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** 解開 var(--x)，最多解 20 層。解不開回 { value: null, reason }。 */
function resolveVar(name, vars, depth = 0) {
  if (depth > 20) return { value: null, reason: `${name} 互相指來指去，解不開` };
  if (!(name in vars)) return { value: null, reason: `找不到 ${name} 的值` };
  const raw = vars[name].trim();
  const m = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(raw);
  if (!m) return { value: raw };
  const inner = resolveVar(m[1], vars, depth + 1);
  if (inner.value === null && m[2] !== undefined) return { value: m[2].trim() };
  return inner;
}

/** 找出「外觀情境」：預設（：root）和每一段會改設計變數的 :root / [data-theme] 規則。 */
function themeContexts(rules) {
  const isBase = (r) => !r.media && /^(:root|html)$/.test(r.selector.trim());
  const base = {};
  for (const r of rules.filter(isBase)) for (const [p, v] of r.decls) if (p.startsWith("--")) base[p] = v;
  const contexts = [{ name: "預設（：root）", vars: base }];
  for (const r of rules) {
    if (isBase(r)) continue;
    if (!/:root|\[data-theme/.test(r.selector)) continue;
    const own = r.decls.filter(([p]) => p.startsWith("--"));
    if (!own.length) continue;
    const vars = { ...base };
    for (const [p, v] of own) vars[p] = v;
    contexts.push({ name: `${r.media ? `${r.media} ` : ""}${r.selector}`, vars });
  }
  return contexts;
}

const OUTLINE_GONE = /^(none|0|0px)(\s|$)/i;

/** 檢查所有 CSS（合在一起看，因為焦點樣式可能寫在不同的檔）。 */
export function checkCss(files) {
  const out = [];
  const all = files.map((f) => f.text).join("\n");
  const rules = files.flatMap((f) => parseCss(f.text).map((r) => ({ ...r, file: f.path })));
  const label = files.map((f) => f.path).join("、") || "（沒有 CSS）";

  // S01、S02
  if (/@media[^{]*prefers-reduced-motion/i.test(all)) out.push(pass("S01", `${label}：有處理 prefers-reduced-motion`));
  else out.push(fail("S01", `${label}：沒有處理 prefers-reduced-motion（要求減少動態的人會看到全部的動畫）`));
  if (/@media[^{]*prefers-color-scheme/i.test(all)) out.push(pass("S02", `${label}：有處理 prefers-color-scheme`));
  else out.push(fail("S02", `${label}：沒有處理 prefers-color-scheme（系統是深色時頁面還是淺色）`));

  // S03
  const sets = (r, props, test) => r.decls.some(([p, v]) => props.includes(p) && test(v));
  const visibleRing = (r) => sets(r, ["outline", "outline-style", "outline-width"], (v) => !OUTLINE_GONE.test(v)) || sets(r, ["box-shadow"], (v) => !/^none$/i.test(v));
  const focusVisibleRules = rules.filter((r) => r.selector.includes(":focus-visible") && !r.selector.includes(":not(:focus-visible)") && visibleRing(r));
  const removed = [];
  for (const r of rules) {
    if (!sets(r, ["outline", "outline-style", "outline-width"], (v) => OUTLINE_GONE.test(v))) continue;
    const replaced = sets(r, ["box-shadow"], (v) => !/^none$/i.test(v)) || sets(r, ["border", "border-color", "border-width", "border-bottom", "border-block-end", "text-decoration", "background", "background-color"], () => true);
    for (const sel of splitTop(r.selector, ",")) {
      if (replaced) continue;
      if (sel.includes(":not(:focus-visible)") && focusVisibleRules.length) continue;
      const baseSel = sel.replace(/:focus(?!-)/g, "").trim();
      const hasVisible = focusVisibleRules.some((fr) => splitTop(fr.selector, ",").some((s) => s.replace(/:focus-visible/g, "").trim() === baseSel));
      if (hasVisible) continue;
      removed.push(`${r.file} 的「${sel}」`);
    }
  }
  if (removed.length) out.push(fail("S03", `拿掉了焦點外框，卻沒有替代樣式：${removed.join("、")}（同一條規則加 box-shadow，或另外寫一條同一個元件的 :focus-visible 外框）`));
  else out.push(pass("S03", `${label}：拿掉焦點外框的地方都有替代樣式`));

  // S04
  const marks = readContrastMarks(all);
  if (!marks.length) {
    out.push(manual("S04", `${label}：沒有找到「對比：A / B >= 數字」的標記，這一項沒辦法自動算，要人工確認文字和背景的對比`));
    out.push(...checkStates(rules));
    return out;
  }
  for (const ctx of themeContexts(rules)) {
    for (const mk of marks) {
      const pair = `對比 ${ctx.name}:${mk.fg} / ${mk.bg}`;
      const fg = resolveVar(mk.fg, ctx.vars);
      const bg = resolveVar(mk.bg, ctx.vars);
      const reason = fg.value === null ? fg.reason : bg.value === null ? bg.reason : null;
      if (reason) {
        out.push(manual("S04", `${pair}：這一組沒辦法自動算，要人工確認（${reason}）`));
        continue;
      }
      const a = parseColor(fg.value);
      const b = parseColor(bg.value);
      if (!a || !b) {
        out.push(manual("S04", `${pair}：這一組沒辦法自動算，要人工確認（看不懂的顏色寫法：${!a ? fg.value : bg.value}）`));
        continue;
      }
      if (a.a < 1 || b.a < 1) {
        out.push(manual("S04", `${pair}：這一組沒辦法自動算，要人工確認（有半透明的顏色，實際對比要看底下疊的是什麼）`));
        continue;
      }
      const ratio = contrastRatio(a, b);
      const shown = (Math.floor(ratio * 100) / 100).toFixed(2);
      if (ratio >= mk.min) out.push(pass("S04", `${pair} = ${shown}（門檻 ${mk.min}）`));
      else out.push(fail("S04", `${pair} = ${shown}，不到門檻 ${mk.min}（${fg.value} 在 ${bg.value} 上）`));
    }
  }
  out.push(...checkStates(rules));
  return out;
}

const STATE_TEXT_MIN = 4.5;
const STATE_CHANGE_MIN = 3;
const STATE_PSEUDO = /:(hover|active)\b/g;

/** 一條規則裡某個屬性最後寫的值（後面的蓋前面的）。 */
function lastDecl(rule, props) {
  let v;
  for (const [p, val] of rule.decls) if (props.includes(p)) v = val;
  return v;
}

/** 邊框的顏色：border-color，或 border 簡寫裡的 var(--x) / 顏色。 */
function borderColorOf(rule) {
  const direct = lastDecl(rule, ["border-color"]);
  if (direct !== undefined) return direct;
  const short = lastDecl(rule, ["border"]);
  if (short === undefined) return undefined;
  const m = /var\(\s*--[\w-]+\s*(?:,[^)]*)?\)|#[0-9a-f]{3,8}\b|(?:rgb|hsl)a?\([^)]*\)/i.exec(short);
  return m ? m[0] : undefined;
}

/** 把一個樣式值換成顏色；回 { color } 或 { reason }。 */
function colorOf(value, vars) {
  const v = String(value).trim();
  const m = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(v);
  let raw = v;
  if (m) {
    const r = resolveVar(m[1], vars);
    if (r.value === null) {
      if (m[2] === undefined) return { reason: r.reason };
      raw = m[2].trim();
    } else raw = r.value;
  }
  const c = parseColor(raw);
  if (!c) return { reason: `看不懂的顏色寫法：${raw}` };
  if (c.a < 1) return { reason: `有半透明的顏色（${raw}），實際對比要看底下疊的是什麼` };
  return { color: c };
}

const underlined = (rule) => /\bunderline\b/.test(lastDecl(rule, ["text-decoration", "text-decoration-line"]) || "");

/**
 * S05：懸停、按下的狀態夠不夠明顯。只算「有改顏色或加底線」的 :hover / :active 規則；
 * 要找得到同一個元件的一般狀態（把 :hover / :active 拿掉之後一模一樣的選擇器，沒有包在 @media 裡）。
 */
function checkStates(rules) {
  const out = [];
  const contexts = themeContexts(rules);
  const plain = rules.filter((r) => !r.media);
  let found = 0;
  for (const r of rules) {
    for (const sel of splitTop(r.selector, ",")) {
      if (!/:(hover|active)\b/.test(sel)) continue;
      const setsBg = lastDecl(r, ["background", "background-color"]);
      const setsColor = lastDecl(r, ["color"]);
      const setsBorder = borderColorOf(r);
      const addsLine = underlined(r);
      if (setsBg === undefined && setsColor === undefined && setsBorder === undefined && !addsLine) continue;
      found++;
      const baseSel = sel.replace(STATE_PSEUDO, "").trim();
      const bases = plain.filter((x) => splitTop(x.selector, ",").some((s) => s.trim() === baseSel));
      if (!bases.length) {
        out.push(manual("S05", `狀態：${sel}：找不到一般狀態的規則「${baseSel}」，沒辦法比，要人工確認`));
        continue;
      }
      const pick = (fn) => bases.map(fn).filter((v) => v !== undefined).pop();
      const base = {
        bg: pick((x) => lastDecl(x, ["background", "background-color"])),
        color: pick((x) => lastDecl(x, ["color"])),
        border: pick((x) => borderColorOf(x)),
        line: bases.some(underlined),
      };
      for (const ctx of contexts) {
        const where = `狀態 ${ctx.name}:${sel}`;
        const bgValue = setsBg ?? base.bg;
        const textValue = setsColor ?? base.color;
        if (bgValue === undefined || textValue === undefined) {
          out.push(manual("S05", `${where}：找不到這個狀態的底色或字色（一般狀態「${baseSel}」也沒寫），要人工確認`));
          continue;
        }
        const bg = colorOf(bgValue, ctx.vars);
        const text = colorOf(textValue, ctx.vars);
        if (!bg.color || !text.color) {
          out.push(manual("S05", `${where}：這一組沒辦法自動算，要人工確認（${bg.reason || text.reason}）`));
          continue;
        }
        const textRatio = contrastRatio(text.color, bg.color);
        const changes = [];
        const problems = [];
        const compare = (label, now, before) => {
          if (now === undefined || before === undefined) return;
          const a = colorOf(now, ctx.vars);
          const b = colorOf(before, ctx.vars);
          if (!a.color || !b.color) problems.push(a.reason || b.reason);
          else changes.push([label, contrastRatio(a.color, b.color)]);
        };
        if (setsBg !== undefined) compare("底色", setsBg, base.bg);
        if (setsColor !== undefined) compare("字色", setsColor, base.color);
        if (setsBorder !== undefined) compare("邊框", setsBorder, base.border);
        if (addsLine && !base.line) changes.push(["底線", textRatio]);
        const best = changes.reduce((m, c) => (c[1] > m[1] ? c : m), ["", 0]);
        const shown = (n) => (Math.floor(n * 100) / 100).toFixed(2);
        const detail = `字 / 底 = ${shown(textRatio)}（門檻 ${STATE_TEXT_MIN}）；狀態變化 = ${changes.length ? `${shown(best[1])}(${best[0]})` : "沒有"}（門檻 ${STATE_CHANGE_MIN}）`;
        if (!changes.length && problems.length) {
          out.push(manual("S05", `${where}：狀態變化沒辦法自動算，要人工確認（${problems.join(";")}）`));
          continue;
        }
        const bad = [];
        if (textRatio < STATE_TEXT_MIN) bad.push(`變化後的字只有 ${shown(textRatio)}`);
        if (best[1] < STATE_CHANGE_MIN) bad.push(`跟一般狀態幾乎分不出來（${changes.length ? `${best[0]}只差 ${shown(best[1])}` : "沒有找到一般狀態可以比"}）；只換一點點底色不夠，加底線、加粗框或換明顯的底色`);
        if (bad.length) out.push(fail("S05", `${where}:${detail}。${bad.join(";")}`));
        else out.push(pass("S05", `${where}:${detail}`));
      }
    }
  }
  if (!found) out.push(manual("S05", "沒有找到改顏色或加底線的 :hover / :active 規則；有可以按的東西時，懸停和按下的樣子要人工確認"));
  return out;
}

// ───────────── 整合和命令列 ─────────────

/** 檢查一組檔。html、css 都是 [{ path, text }]。 */
export function runChecks({ html = [], css = [] }) {
  const results = [];
  if (!html.length) results.push(fail("H00", "沒有找到任何 .html 檔"));
  for (const f of html) results.push(...checkHtml(f.text, f.path));
  if (!css.length) results.push(fail("S00", "沒有找到任何 .css 檔"));
  else results.push(...checkCss(css));
  return results;
}

/** 把結果排成要印的文字和結束代碼。 */
export function report(results, { strict = false } = {}) {
  const mark = { pass: "[通過]", fail: "[沒過]", manual: "[人工]" };
  const lines = results.map((r) => `${mark[r.status]} ${r.id} ${r.text}`);
  const n = (s) => results.filter((r) => r.status === s).length;
  lines.push("");
  lines.push(`靜態檢查：通過 ${n("pass")} 項、沒過 ${n("fail")} 項、要人工確認 ${n("manual")} 項。`);
  if (n("manual")) lines.push(`「要人工確認」的不算通過：美術檢查時要有人看過並留證據${strict ? "（--strict：這次當成沒過）" : ""}。`);
  lines.push("這支只看原始碼；鍵盤、螢幕報讀器、各種寬度、深色模式還是要人走一遍。");
  const code = n("fail") || (strict && n("manual")) ? 1 : 0;
  return { text: lines.join("\n") + "\n", code };
}

function collect(target, out) {
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    for (const e of fs.readdirSync(target, { withFileTypes: true })) if (e.name !== "node_modules" && !e.name.startsWith(".")) collect(path.join(target, e.name), out);
  } else if (/\.(html?|css)$/i.test(target)) out.push(target);
  return out;
}

function main(argv) {
  const strict = argv.includes("--strict");
  const targets = argv.filter((a) => a !== "--strict");
  const here = path.dirname(fileURLToPath(import.meta.url));
  const roots = targets.length ? targets : [path.resolve(here, "..", "..", "src", "web")];
  const missing = roots.filter((t) => !fs.existsSync(t));
  if (missing.length) {
    process.stderr.write(`找不到：${missing.join("、")}\n用法：node tests/web/static-check.mjs [檔或資料夾…] [--strict]\n`);
    return 2;
  }
  const files = roots.flatMap((t) => collect(t, [])).sort();
  const show = (f) => path.relative(process.cwd(), f).split(path.sep).join("/") || f;
  const read = (f) => ({ path: show(f), text: fs.readFileSync(f, "utf8") });
  const { text, code } = report(runChecks({ html: files.filter((f) => /\.html?$/i.test(f)).map(read), css: files.filter((f) => /\.css$/i.test(f)).map(read) }), { strict });
  process.stdout.write(text);
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
