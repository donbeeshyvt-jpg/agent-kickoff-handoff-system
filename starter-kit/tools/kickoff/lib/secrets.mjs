// 選配：age 金鑰、Discord 通知。
// 紅線：這裡的函式不印、不回傳私鑰內容；解密出來的值只留在記憶體；不產生新鑰匙。
import fs from "node:fs";
import path from "node:path";
import { P, exists, readText, run, homeKeyDir, safeName, computerName, maskEmail } from "./core.mjs";

export const SECRETS_DIR = () => P("doc", "secrets");
export const RECIPIENT_FILE = () => P("doc", "secrets", "age-recipient.txt");
export const webhookFile = (computer) => P("doc", "secrets", `discord-${safeName(computer)}.age`);

export class SecretError extends Error {}

/** 找 age 程式：PATH 上的，或 Windows 的 WinGet 安裝位置 */
export function findAge(name = "age") {
  if (run(name, ["--version"]).ok) return name;
  if (process.platform === "win32") {
    const pk = path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Packages");
    if (exists(pk))
      for (const d of fs.readdirSync(pk))
        if (d.startsWith("FiloSottile.age_"))
          for (const sub of ["age", ""]) {
            const p = path.join(pk, d, sub, `${name}.exe`);
            if (exists(p)) return p;
          }
  }
  return null;
}
/** 這台的私鑰檔：~/.kickoff/<slug>/ 裡「唯一一個」檔名結尾是 age-key.txt 的檔。找不到 / 有好幾個都丟錯，絕不自己產生 */
export function keyFile(cfg) {
  const dir = homeKeyDir(cfg);
  if (!exists(dir)) throw new SecretError(`這台還沒有金鑰資料夾：${dir}。請使用者把密碼管理器裡的 age 私鑰存成那個資料夾裡的 age-key.txt（窗口不讀、不貼這個檔）。`);
  const hits = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith("age-key.txt"));
  if (hits.length === 0) throw new SecretError(`${dir} 裡沒有檔名結尾是 age-key.txt 的檔。請使用者放進去；不要用任何方式產生新鑰匙。`);
  if (hits.length > 1) throw new SecretError(`${dir} 裡有 ${hits.length} 個 age-key.txt 結尾的檔，不知道用哪一把。請使用者只留一個。`);
  return path.join(dir, hits[0]);
}
/** 私鑰對應的公鑰（age-keygen -y 是「算出公鑰」，不是產生新鑰匙） */
export function publicKeyOf(file) {
  const kg = findAge("age-keygen");
  if (!kg) throw new SecretError("找不到 age-keygen（裝 age 會一起裝）。");
  const r = run(kg, ["-y", file]);
  if (!r.ok) throw new SecretError("私鑰檔讀不出公鑰：檔案可能壞了，或不是 age 私鑰。請使用者重新從密碼管理器貼一次。");
  return r.out.trim().split("\n").pop().trim();
}
export function recipient() {
  const t = readText(RECIPIENT_FILE());
  return t ? t.trim().split(/\r?\n/).filter((l) => l && !l.startsWith("#")).pop() : null;
}
export function encryptTo(file, text, rcpt) {
  const age = findAge();
  if (!age) throw new SecretError("找不到 age 程式。Windows:winget install FiloSottile.age;macOS:brew install age。");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const r = run(age, ["-r", rcpt, "-o", file], { input: text });
  if (!r.ok) throw new SecretError(`加密失敗：${r.err.split("\n")[0]}`);
}
/** 解密；內容只回到呼叫的地方，不印 */
export function decryptFile(cfg, file) {
  const age = findAge();
  if (!age) throw new SecretError("找不到 age 程式。");
  if (!exists(file)) throw new SecretError(`找不到加密檔：${path.basename(file)}（主電腦還沒設定，或這台還沒拉最新）。`);
  const r = run(age, ["-d", "-i", keyFile(cfg), file]);
  if (!r.ok) throw new SecretError("解不開：這台的私鑰跟加密用的公鑰不是同一把，或檔案壞了。跑 kh secrets check 看是哪一種，再問使用者。");
  return r.out;
}

const DISCORD = /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d{5,}\/[\w-]{20,}$/;
export const isWebhookUrl = (u) => DISCORD.test(u) || (process.env.KICKOFF_WEBHOOK_ALLOW_LOCAL === "1" && /^http:\/\/127\.0\.0\.1:\d+\//.test(u));

/** 發一則到某台電腦的頻道。沒啟用 / 沒設定 → 回 { sent:false, reason }，不丟錯（收發照常） */
export async function notify(cfg, text, to = computerName()) {
  if (!cfg.optional.discord) return { sent: false, reason: "沒啟用 Discord 通知（kickoff.config.json 的 optional.discord）" };
  if (!cfg.optional.age) return { sent: false, reason: "Discord 通知需要 optional.age 一起打開" };
  let url;
  try {
    url = decryptFile(cfg, webhookFile(to)).trim();
  } catch (e) {
    return { sent: false, reason: e instanceof SecretError ? e.message : "解不開" };
  }
  if (!isWebhookUrl(url)) return { sent: false, reason: "加密檔裡不是 Discord Webhook 網址，請主電腦重跑 kh notify setup" };
  const content = maskEmail(String(text)).slice(0, 1900);
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content, allowed_mentions: { parse: [] } }) });
    if (!res.ok) return { sent: false, reason: `Discord 回 ${res.status}` };
    return { sent: true };
  } catch {
    return { sent: false, reason: "連不到 Discord（網路？）" };
  }
}
export async function notifyAndSay(cfg, text, to, say) {
  const r = await notify(cfg, text, to);
  if (r.sent) say(`  ✓ 發了通知到 ${safeName(to || computerName())} 的頻道`);
  else if (cfg.optional.discord) say(`  ? 通知沒發：${r.reason}`);
  return r;
}
