#!/usr/bin/env node
// 本機看示範頁用的小伺服器（零依賴，只用 Node 內建的 node:http）。
//
// 為什麼需要它：直接雙擊 index.html（網址是 file://）時，瀏覽器為了安全不讓頁面載入 ES 模組的程式，
// 所以文字、表單、清單看得到，但切換清單樣子和外觀的按鈕不會出現。用這支伺服器打開就全部能用。
//
// 用法（在專案根目錄）：
//   node src/web/serve.mjs            打開 http://127.0.0.1:4173/
//   node src/web/serve.mjs 5000       換一個埠
//
// 只綁本機（127.0.0.1），只送 src/web/ 裡面的檔，不會送出這個資料夾以外的東西。按 Ctrl + C 停止。
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[2] || 4173);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
};

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  process.stderr.write("埠要是 1 到 65535 的整數\n");
  process.exit(2);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.resolve(ROOT, "." + rel);
    // 擋掉 ../ 這類想跑出 src/web/ 的請求
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" }).end("不能讀這個資料夾以外的檔");
      return;
    }
    const body = await fs.readFile(file);
    res.writeHead(200, { "content-type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "cache-control": "no-store" }).end(body);
  } catch (err) {
    const notFound = err && (err.code === "ENOENT" || err.code === "EISDIR");
    res.writeHead(notFound ? 404 : 500, { "content-type": "text/plain; charset=utf-8" }).end(notFound ? "找不到這個檔" : "伺服器出錯了");
  }
});

server.listen(PORT, "127.0.0.1", () => {
  process.stdout.write(`示範頁：http://127.0.0.1:${PORT}/（按 Ctrl + C 停止）\n`);
});
