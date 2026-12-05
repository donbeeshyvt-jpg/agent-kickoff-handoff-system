// 設備登記表 doc/_設備.md
import { P, readText, writeText, mdTable, mdTableAppend, cell } from "./core.mjs";

export const DEVICES_FILE = () => P("doc", "_設備.md");
const HEADER = "名字";

/** 讀表；每列 { name, role, first, confirmed, note, main, retired } */
export function readDevices() {
  const text = readText(DEVICES_FILE()) || "";
  const { rows } = mdTable(text, HEADER);
  return rows.map((r) => ({
    name: (r[0] || "").replace(/`/g, "").trim(),
    role: r[1] || "",
    first: r[2] || "",
    confirmed: r[3] || "",
    note: r[4] || "",
    main: /主電腦/.test(r[1] || ""),
    retired: /停用/.test(r[4] || ""),
  })).filter((d) => d.name);
}
/** 不分大小寫找設備 */
export function findDevice(name) {
  const want = String(name || "").trim().toLowerCase();
  return readDevices().find((d) => d.name.toLowerCase() === want) || null;
}
export function addDevice({ name, main, first = "—", confirmed, note = "" }) {
  const text = readText(DEVICES_FILE());
  if (text == null) return false;
  const out = mdTableAppend(text, HEADER, [cell(name), main ? "主電腦" : "別台", cell(first), cell(confirmed), cell(note)]);
  if (!out) return false;
  writeText(DEVICES_FILE(), out);
  return true;
}
/** 改某一台的某一欄（0 名字 1 主/別 2 第一次送 3 確認 4 備註）；fn(舊值) → 新值 */
export function updateDevice(name, col, fn) {
  const text = readText(DEVICES_FILE());
  if (text == null) return false;
  const want = String(name).trim().toLowerCase();
  let hit = false;
  const lines = text.split(/\r?\n/).map((line) => {
    if (!/^\s*\|.*\|\s*$/.test(line)) return line;
    const cells = line.trim().slice(1, -1).split("|").map((s) => s.trim());
    if (cells[0].replace(/`/g, "").toLowerCase() !== want || cells.length < 5) return line;
    hit = true;
    cells[col] = cell(fn(cells[col]));
    return `| ${cells.join(" | ")} |`;
  });
  if (hit) writeText(DEVICES_FILE(), lines.join("\n"));
  return hit;
}
/** kh submit 做的 commit 訊息第一行：<前綴>(<主題>): <電腦名> · <窗口1+窗口2…>（m[1] 主題、m[2] 電腦名、m[3] 窗口） */
export const submitSubjectRe = (prefix) => new RegExp(`^${String(prefix).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\(([a-z0-9][a-z0-9-]*)\\): (.+?) · (.+)$`);
/**
 * 這條分支是哪台電腦送的：看 kh submit 做的 commit 訊息第一行（subjects：這條分支在主線以外的 commit 訊息第一行，新的在前）。
 * 分支名由使用者取、之後也可以改名（kh branch），所以電腦名不靠分支名；找不到 kh submit 的 commit 才退回去看舊格式的分支名。
 */
export function deviceOf(branch, subjects, prefix) {
  const re = submitSubjectRe(prefix);
  for (const s of subjects || []) {
    const m = re.exec(s);
    if (!m) continue;
    const device = findDevice(m[2].trim());
    return { device, name: device ? device.name : m[2].trim(), from: "commit" };
  }
  const old = deviceOfBranch(branch, prefix);
  return old ? { ...old, from: "branch" } : null;
}
/** 從分支名取出電腦名（另一種格式）：<prefix>/<電腦名>-<MMDD>-<主題>；電腦名本身可能有 -，所以拿表上的名字去比 */
export function deviceOfBranch(branch, prefix) {
  const m = new RegExp(`^(?:origin/)?${prefix}/(.+)$`).exec(branch);
  if (!m) return null;
  const rest = m[1].toLowerCase();
  const devices = readDevices().sort((a, b) => b.name.length - a.name.length);
  for (const d of devices) {
    const n = d.name.toLowerCase().replace(/\s+/g, "-");
    if (rest.startsWith(`${n}-`)) return { device: d, name: d.name, tail: rest.slice(n.length + 1) };
  }
  const g = /^(.+?)-(\d{4})-(.+)$/.exec(rest);
  return { device: null, name: g ? g[1] : rest, tail: g ? `${g[2]}-${g[3]}` : "" };
}
