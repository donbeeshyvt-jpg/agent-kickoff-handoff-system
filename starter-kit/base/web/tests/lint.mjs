#!/usr/bin/env node
// 零依賴的程式檢查（Lint 的基本版）。開工包的基底附的，專案要更嚴格時，第一張相關的工單可以換成正式的 Lint 工具。
//
// 用法（在專案根目錄）：
//   node tests/lint.mjs              檢查 src/ 和 tests/ 底下所有 .js / .mjs / .cjs
//   node tests/lint.mjs src/notes    只檢查指定的資料夾或檔（可以給好幾個）
//
// 檢查什麼（每一項都是機械性的，不猜意思）：
//   語法     用 node --check 檢查每個檔能不能被 Node 讀懂
//   debugger 沒有留下 debugger;
//   .only    測試檔（檔名 *.test.js / *.test.mjs）沒有 it、test、describe 加上 .only 的寫法（會讓其他測試被跳過）
//   衝突記號 沒有合併衝突留下的 <<<<<<< / >>>>>>>
//   結尾換行 檔案最後有換行
//   行尾空白 每一行最後沒有多的空白
//
// 結束代碼：0 全部通過；1 有問題；2 用法錯誤（給的路徑不存在）。
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const EXT = new Set([".js", ".mjs", ".cjs"]);
const SKIP_DIRS = new Set(["node_modules", ".git"]);
const CONFLICT = /^(<{7}|>{7})( |$)/m;
const DEBUGGER = /^\s*debugger\s*;?\s*$/m;
const ONLY = /\b(?:it|test|describe)\.only\s*\(/;

function collect(target, out) {
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) continue;
      collect(path.join(target, entry.name), out);
    }
  } else if (EXT.has(path.extname(target))) out.push(target);
  return out;
}

function isTestFile(file) {
  return /\.test\.[cm]?js$/.test(file);
}

/** 檢查一個檔，回傳問題清單（每筆一句話）。 */
function lintFile(file, text) {
  const problems = [];
  const check = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (check.status !== 0) problems.push(`語法錯誤：${(check.stderr || "").trim().split(/\r?\n/).slice(0, 4).join(" / ")}`);
  if (DEBUGGER.test(text)) problems.push("留下了 debugger");
  if (isTestFile(file) && ONLY.test(text)) problems.push("有 .only（其他測試會被跳過）");
  if (CONFLICT.test(text)) problems.push("有合併衝突的記號");
  if (text.length > 0 && !text.endsWith("\n")) problems.push("檔案最後沒有換行");
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    if (/[ \t]+\r?$/.test(line)) problems.push(`第 ${i + 1} 行最後有多的空白`);
  });
  return problems;
}

function main(argv) {
  const targets = argv.length ? argv : ["src", "tests"].filter((d) => fs.existsSync(d));
  const missing = argv.filter((t) => !fs.existsSync(t));
  if (missing.length) {
    process.stderr.write(`找不到：${missing.join("、")}\n`);
    return 2;
  }
  const files = targets.flatMap((t) => collect(t, [])).sort();
  let bad = 0;
  for (const file of files) {
    const problems = lintFile(file, fs.readFileSync(file, "utf8"));
    if (problems.length) {
      bad++;
      for (const p of problems) process.stdout.write(`[沒過] ${file.split(path.sep).join("/")}:${p}\n`);
    }
  }
  if (bad) {
    process.stdout.write(`\n程式檢查：${files.length} 個檔，${bad} 個有問題。\n`);
    return 1;
  }
  process.stdout.write(`程式檢查：${files.length} 個檔全部通過（語法、debugger、.only、衝突記號、結尾換行、行尾空白）。\n`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
