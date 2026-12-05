// 紀錄的解析和「完不完整」的檢查（設計契約 §21.3）：質問紀錄、功能驗證紀錄、方法涵蓋表、完成複查、美術檢查，
// 加上迴圈判定紀錄表（docs/loops/LOOP_PORTFOLIO.md）和驗證方法選用表（docs/DEV_METHOD.md §5）。
// 節名和欄位名照 tools/kickoff/templates/ 的範本；這裡不改檔，只回問題清單。
import fs from "node:fs";
import path from "node:path";
import { exists, readText, mdSection, mdTables, noComments, halfPunct, samePunct, isHeading, walk } from "./core.mjs";

export const METHODS = ["Unit Tests|單元測試", "Functional Tests|功能測試", "Component Tests|元件測試", "Fuzz Tests|模糊測試", "Property Based Tests|性質導向測試", "Formal Verification|形式化驗證", "Static Analysis|靜態分析", "Mutation Tests|變異測試", "Coverage Tests|覆蓋率檢查", "Benchmark Tests|基準效能測試", "Contract Tests|契約測試", "Lint Tests|規則與程式品質檢查", "Acceptance Tests|驗收測試", "Regression Tests|回歸測試", "Smoke Tests|冒煙測試", "Usability Tests|易用性測試", "UI/UX Tests|介面與使用體驗測試", "Penetration Tests|滲透測試", "Threat Modeling|威脅建模", "Performance Tests|效能測試", "Integration Tests|整合測試", "Tap Compare|雙版本結果比對", "Load Tests|負載測試", "Shadowing|影子流量驗證", "Config Tests|設定測試", "Soak Tests|長時間穩定性測試", "Canarying|金絲雀發布", "Monitoring|發布期間監控", "Traffic Shaping|流量調整與分配", "Feature Flagging|功能旗標", "Exception Tracking|例外追蹤", "Teeing|流量分岔與診斷重播", "Profiling|執行效能剖析", "Logs/Events|日誌與事件", "Chaos Testing|混沌測試", "Monitoring|持續營運監控", "A/B Tests|A/B 實驗", "Tracing|分散式追蹤", "Dynamic Exploration|執行中動態探查", "Real User Monitoring|真實使用者監測", "Auditing|稽核", "Oncall Experience|值班與事故處理經驗"].map((s) => s.replace("|", "｜"));
export const FIVE = ["通過", "失敗", "結果不充分", "未執行", "不適用"];
export const UI_ASPECTS = ["觀眾視角", "容易閱讀", "版面間距", "設計風格一致", "導讀結構", "容易操作", "無障礙", "響應式", "狀態與回饋", "動效", "表單", "色彩與深色模式", "效能", "圖表"];
export const QUESTION_ASPECTS = ["使用者真正要的結果", "範圍與不做的事", "驗收條件能不能被證明", "失敗、重試、並行、恢復", "資料與權限", "介面與使用體驗", "驗證方法選得對不對", "迴圈判定", "風險與回復", "完成路線走不走得完"];
export const INDEPENDENCE = { subagent: "子代理", window: "另一個窗口", self: "自己" };
export const LOOP_HEADER = ["日期", "範圍", "（a）會重複發生", "（b）單次做完沒意義", "（c）要跨對話持續並自己驗證推進", "結論", "依據", "判定的窗口"];
export const METHOD_HEADER = ["編號", "方法", "選用", "原因", "用什麼工具"];
/** 表頭跟指令裡的常數一樣嗎（中文標點半形全形都認；例「（a）會重複發生」=「（a）會重複發生」） */
export const sameHeader = (header, want) => Array.isArray(header) && header.length === want.length && want.every((w, i) => samePunct(header[i], w));
const FUNCTIONAL = {
  "一、基本資料": ["功能名稱", "需求/問題編號", "程式版本或 Commit", "測試環境", "相關服務與版本", "執行人", "執行時間"],
  "二、需求與驗證範圍": ["使用者目標", "功能入口", "涉及角色與權限", "涉及資料與外部依賴", "本次納入範圍", "本次未納入範圍及原因"],
  "三、正確性判準": ["正常結果", "失敗時的預期結果", "不可違反的不變條件", "重試與重複請求的預期", "並行操作的預期", "資料提交、回滾與恢復規則"],
  "四、測試案例": ["案例 ID", "對應需求或風險", "採用方法", "前置條件", "初始資料", "輸入與操作步驟", "預期回應", "預期資料變化", "預期事件、日誌或告警", "實際結果", "證據位置", "清理方式"],
  "五、非功能驗證": ["工作負載與資料量", "效能指標及門檻", "觀察時間與最低樣本", "安全與權限檢查", "可用性與無障礙檢查", "故障注入與恢復驗證", "敏感資料遮蔽", "監控與通知鏈驗證"],
  "六、發布驗證": ["設定檢查結果", "部署後冒煙測試", "版本與資料相容性", "逐步發布方式", "停止或回滾條件", "回滾後資料處理方式", "發布觀察結果"],
  "七、結論": ["狀態", "狀態判定依據", "未解決問題", "剩餘風險", "修正責任人", "後續驗證項目", "新增的永久回歸測試"],
};

const COLON = "[:：]";
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 全形斜線和半形斜線當成同一個字（範本的「需求／問題編號」） */
const loose = (label) => esc(label).replace(/\//g, "[/／]");
const blank = (s) => !s || /^[\s—–\-]*$/.test(s);
const firstTable = (sec) => mdTables(sec || "")[0] || { header: [], rows: [] };
const sectionsMissing = (text, names) => names.filter((n) => mdSection(text, n, 2) == null);
/** 一節裡「欄位：值」的每一次出現；值可以寫在同一行，也可以寫在下面幾行（到下一個欄位或空行為止） */
function fieldValues(sec, label, allLabels) {
  const lines = String(sec || "").split(/\r?\n/);
  const head = new RegExp(`^\\s*${loose(label)}\\s*${COLON}\\s*(.*)$`);
  const other = new RegExp(`^\\s*(?:${allLabels.map(loose).join("|")})\\s*${COLON}`);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = head.exec(lines[i]);
    if (!m) continue;
    let v = m[1].trim();
    for (let j = i + 1; !v && j < lines.length && lines[j].trim() && !other.test(lines[j]) && !/^#/.test(lines[j]); j++) v = lines[j].trim();
    out.push(v);
  }
  return out;
}
/** 「標籤：值」（標籤只比開頭，給標籤後面有括號說明的欄位用）；沒有這一行回 null */
function prefixed(sec, prefix) {
  for (const l of String(sec || "").split(/\r?\n/)) {
    if (!halfPunct(l.trim()).startsWith(halfPunct(prefix))) continue;
    const m = new RegExp(`${COLON}\\s*(.*)$`).exec(l.trim().slice(prefix.length));
    if (m) return m[1].trim();
  }
  return null;
}
function wayProblem(sec, label, independence) {
  const v = prefixed(sec, label);
  if (blank(v)) return [`「${label}」沒填（只能填：子代理 / 另一個窗口 / 自己）`];
  if (!Object.values(INDEPENDENCE).includes(v)) return [`「${label}」只能填 子代理 / 另一個窗口 / 自己，現在是「${v}」`];
  return [];
}

// ---------- 質問紀錄 ----------
/** 一般題的「狀態」只認這三種（整格完全相等），加上「接受風險：APPROVED-<數字>」（冒號全形半形都收） */
export const QUESTION_STATES = ["未回覆", "已回覆", "已解決"];
export const RISK_STATE = /^接受風險[:：](APPROVED-\d+)$/;
/** 「沒有題」那一列「問題」那一格只認這四種（整格完全相等） */
export const NONE_QUESTION = ["", "—", "-", "沒有題"];
/**
 * 「沒有題」那一列「看過哪些地方」：那一格寫的檔名或路徑，至少一個在專案裡找得到。
 * 先拿掉網址（任何「<字母>://」開頭到下一個空白的那一段，http、https、ftp 都是），
 * 再用空白和標點切開；每一段去掉「./」開頭、「#…」「:行號」結尾、結尾的句點之後，有「/」的當路徑、
 * 結尾是副檔名（.md、.json…）的當檔名，其他的不看。路徑照專案根目錄的相對路徑找；只寫檔名的在專案裡找同名的檔
 * （.git、node_modules 不算）。找不找得到由呼叫的人給（placeExists；review.mjs 用 projectPlaceExists）。
 */
export const SEEN_URL = /[A-Za-z][A-Za-z0-9+.-]*:\/\/\S*/g;
const SEEN_SPLIT = /[\s，。、；：「」『』（）()［］[\]【】<>`'"|*!?？！,;]+/u;
/** 那一格裡像檔名或路徑的每一段（網址不算） */
export function seenCandidates(cell) {
  const out = [];
  for (let s of String(cell ?? "").replace(SEEN_URL, " ").split(SEEN_SPLIT)) {
    s = s.replace(/^\.\//, "").replace(/#.*$/, "").replace(/:\d+(?:-\d+)?$/, "").replace(/\.+$/, "");
    if (!s || /^[./]+$/.test(s)) continue;
    if (s.includes("/") || /[^./]\.[A-Za-z][A-Za-z0-9]{0,7}$/.test(s)) out.push(s);
  }
  return [...new Set(out)];
}
/** 列出資料夾底下的檔；.git、node_modules 不分大小寫都跳過，不往裡面走 */
function walkSkipCI(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if ([".git", "node_modules"].includes(e.name.toLowerCase())) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkSkipCI(full));
    else if (e.isFile()) out.push(full);
  }
  return out;
}
/** 專案裡找不找得到這一段：有「/」照根目錄的相對路徑找（不能是絕對路徑、不能用 .. 跑到專案外面）；只寫檔名的找同名的檔 */
export function projectPlaceExists(root) {
  let names = null;
  return (seg) => {
    const s = String(seg || "");
    if (s.includes("/")) {
      const r = s.replace(/\/+$/, "");
      // 寫路徑的也排除 .git、node_modules 底下的（跟只寫檔名的同一條）
      if (!r || r.startsWith("/") || /^[A-Za-z]:/.test(r) || r.split("/").some((x) => ["..", ".git", "node_modules"].includes(x.toLowerCase()))) return false;
      return exists(path.join(root, ...r.split("/")));
    }
    // .git、node_modules 不分大小寫都不算（寫路徑的那一種也一樣）
    if (!names) names = new Set(walkSkipCI(root).map((f) => path.basename(f)));
    return names.has(s);
  };
}
/** 規劃師回覆的五種處理方式（驗證包 10）；「不改」要寫原因（不改：原因） */
export const REPLY_ACTIONS = ["改", "補說明", "等使用者", "之後再處理", "不改"];
/** 一節裡的「### 第 N 輪」小段：[{ n, text }]（照出現的順序）；沒有分輪（舊格式）回 [] */
export function roundsOf(sec) {
  const lines = String(sec || "").split(/\r?\n/);
  const out = [];
  for (const l of lines) {
    const m = /^###\s*第\s*(\d+)\s*輪/.exec(l.trim());
    if (m) out.push({ n: +m[1], lines: [] });
    else if (out.length) out[out.length - 1].lines.push(l);
  }
  return out.map((r) => ({ n: r.n, text: r.lines.join("\n") }));
}
/**
 * approvalExists(id)：docs/REQUEST_LOG.md 批准表有沒有這一列（APPROVED-NNN）。嚴重度高 / 中的題目狀態寫「接受風險」時，
 * 那一題要引用得到一列批准（使用者接受風險的原話在那裡）才算解決；沒給就當成都找不到（比照方法涵蓋表「必做填不適用要有批准」的做法）。
 */
export const QUESTION_SECTIONS = ["質問清單", "涵蓋的面向", "規劃師的回覆和改了哪裡", "還沒解決的", "結論"];
/** 質問清單那張表的表頭（範本 templates/質問紀錄.md） */
export const QUESTION_LIST_HEADER = ["編號", "針對哪一段", "問題", "為什麼問（看到的依據）", "嚴重度", "狀態"];
/** placeExists(段)：「沒有題」那一列寫的檔名或路徑在專案裡找不找得到（沒給就當成都找不到） */
export function checkQuestioning(text, { result, independence, round = null, approvalExists = () => false, placeExists = () => false } = {}) {
  const t = noComments(text);
  const p = sectionsMissing(t, QUESTION_SECTIONS).map((n) => `少了「## ${n}」這一節`);
  // 範本的每一節只能出現一次（同名的第二節，裡面的題、結論指令看不到）
  const lines = t.split(/\r?\n/);
  for (const n of QUESTION_SECTIONS) {
    const c = lines.filter((l) => isHeading(l, n, 2)).length;
    if (c > 1) p.push(`「## ${n}」這一節出現了 ${c} 次：每一節只能有一個（第 2 輪起的題、回覆接在同一節的表下面；「還沒解決的」「結論」在同一節裡加「### 第 N 輪」）`);
  }
  // 質問清單只能有一張表（題目都寫在同一張；有第二張表，第二張裡的題指令看不到）
  const listTables = mdTables(mdSection(t, "質問清單") || "");
  // 「## 質問清單」那一節以外（一級標題「# 質問清單」、改了名字的節、別的節）出現質問清單那張表的表頭 → 擋
  const qHead = (tb) => sameHeader(tb.header, QUESTION_LIST_HEADER);
  const outside = mdTables(t).filter(qHead).length - listTables.filter(qHead).length;
  if (outside > 0) p.push(`題目只能寫在「## 質問清單」那一節的那一張表裡：那一節以外有 ${outside} 張表頭是「| ${QUESTION_LIST_HEADER.join(" | ")} |」的表（一級標題「# 質問清單」、改了名字的節、別的節都算以外）`);
  if (listTables.length > 1) p.push(`質問清單只能有一張表，題目都寫在同一張（現在有 ${listTables.length} 張）`);
  const listRows = (listTables[0] || { rows: [] }).rows;
  // 真的一題都沒有：質問清單只有一列、「編號」那一格整格就是「沒有題」。不要求嚴重度和狀態，
  // 但「為什麼問（看到的依據）」那一格要寫看過哪些地方；沒寫就擋。這不是放鬆：原本要硬湊一題，現在要寫明看過哪裡。
  // 只認編號那一格：「問題」那一格以「沒有題」開頭的（例：「沒有題庫來源，數字從哪裡來？」）是一般的題，照一般的規則查嚴重度和狀態
  const isNone = (r) => (r[0] || "").trim() === "沒有題";
  const noneRows = listRows.filter(isNone);
  if (noneRows.length) {
    const others = listRows.filter((r) => !isNone(r) && r.some((c) => !blank(c)));
    if (noneRows.length > 1 || others.length) p.push("質問清單寫了「沒有題」，就只能有這一列（有題就照一般的寫法逐題寫，不要再留「沒有題」那一列）");
    // 「看過哪些地方」至少要有一個檔名（有副檔名，例 .md）或路徑（有 /）；只寫「看過了」「全部」不算
    // 寫的檔名或路徑至少一個在專案裡找得到
    const cands = seenCandidates(noneRows[0][3] || "");
    if (!cands.length) p.push("質問清單寫了「沒有題」，但「為什麼問（看到的依據）」那一格沒寫看過哪些地方：至少要寫一個專案裡真的有的檔名（例：PROGRAM_SPEC.md）或路徑（照專案根目錄的相對路徑，例：docs/features/001-x/），前後用空白或標點隔開；網址不算。每個面向讀了哪幾個檔、哪幾章；寫不出來就是沒問過，不能用「沒有題」");
    else if (!cands.some((c) => placeExists(c))) p.push(`質問清單寫了「沒有題」，但「為什麼問（看到的依據）」那一格寫的 ${cands.join("、")} 在專案裡都找不到（路徑照專案根目錄的相對路徑找，只寫檔名的找專案裡同名的檔；.git、node_modules 不算）：至少要有一個是專案裡真的有的檔或資料夾`);
    // 「沒有題」那一列：嚴重度和狀態兩格要空著（或 — / -）；「問題」那一格只能是空的、—、-，或整格就是「沒有題」
    const noneProblem = (r) => !blank((r[4] || "").trim()) || !blank((r[5] || "").trim()) || !NONE_QUESTION.includes((r[2] || "").trim());
    if (noneRows.some(noneProblem)) p.push("質問清單「沒有題」那一列不能填嚴重度和狀態；有題就給編號、照一般的寫法寫（「問題」那一格只能空著、寫「—」「-」，或整格寫「沒有題」）");
  }
  const qs = listRows.filter((r) => !isNone(r) && (!blank(r[2]) || !blank(r[1]) || !blank(r[3]) || !blank(r[4])));
  if (!qs.length && !noneRows.length) p.push("質問清單一題都沒有（至少一題；每題要有：針對哪一段、問題、為什麼問、嚴重度、狀態；真的一題都沒有，寫一列「沒有題」並寫看過哪些地方）");
  for (const r of qs) {
    const id = r[0] || "（沒編號）";
    if (blank(r[2])) p.push(`${id}：沒寫問題`);
    if (!["高", "中", "低"].includes(r[4])) p.push(`${id}：嚴重度只能是 高 / 中 / 低，現在是「${r[4] || ""}」`);
    // 狀態只認四種寫法（整格完全相等）；接受風險的批准編號只從「狀態」這一格找，而且要在批准表找得到
    const st = (r[5] || "").trim();
    const risk = RISK_STATE.exec(st);
    if (risk) {
      if (!approvalExists(risk[1])) p.push(`${id}：狀態寫「接受風險」引用的 ${risk[1]} 在 docs/REQUEST_LOG.md 的批准表找不到${result === "pass" && ["高", "中"].includes(r[4]) ? "，不能交 pass" : ""}`);
    } else if (st.startsWith("接受風險")) p.push(`${id}：狀態寫了「接受風險」，但沒有引用使用者接受風險的批准：只能寫成「接受風險：APPROVED-NNN」（寫在「狀態」這一格、後面不加別的字；那一列在 docs/REQUEST_LOG.md 的批准表、Source 欄有他的原話），現在是「${st}」`);
    else if (!QUESTION_STATES.includes(st)) p.push(`${id}：狀態只能是 ${QUESTION_STATES.join(" / ")} / 接受風險：APPROVED-NNN（整格就是其中一種，後面不加別的字），現在是「${st}」`);
  }
  const cover = firstTable(mdSection(t, "涵蓋的面向")).rows;
  for (const a of QUESTION_ASPECTS) {
    const row = cover.find((r) => samePunct(r[0], a));
    if (!row) p.push(`「涵蓋的面向」少了「${a}」這一列`);
    else if (blank(row[1])) p.push(`「涵蓋的面向」的「${a}」沒寫（問了哪幾題，或這次為什麼不用問）`);
  }
  // 規劃師的回覆：表有「處理」欄（新範本）時，每一列有回覆的都要填五種處理方式之一；舊範本沒有這一欄就不查
  const replies = firstTable(mdSection(t, "規劃師的回覆和改了哪裡"));
  const actAt = replies.header.findIndex((h) => samePunct(h, "處理"));
  if (actAt >= 0)
    for (const r of replies.rows.filter((x) => x.some((c) => !blank(c)))) {
      const a = halfPunct((r[actAt] || "").trim());
      // 整格完全等於四種之一，或「不改：<原因>」（冒號全形半形都收）；「改不了」「改？」這種開頭一樣的不算
      // 五種裡只有「不改」帶原因（範本、驗證包 10 §15 的格式「不改：<原因>」）；原因要有一個文字或數字，空的、「-」「—」不算
      const ok = REPLY_ACTIONS.some((s) => (s === "不改" ? /^不改\s*:\s*\S/.test(a) && /[\p{L}\p{N}]/u.test(a.replace(/^不改\s*:/, "")) : a === s));
      if (!ok) p.push(`${r[0] || "（沒編號）"}：規劃師回覆的「處理」只能是 ${REPLY_ACTIONS.slice(0, 4).join(" / ")} / 不改：原因（原因要寫字，只寫「-」「—」不算），現在是「${r[actAt] || ""}」`);
    }
  // 「還沒解決的」「結論」分輪寫（### 第 N 輪；舊輪的留著）：指令看最後一段。舊格式（沒有分輪）照舊看整節
  let end = mdSection(t, "結論") || "";
  const endRounds = roundsOf(end);
  if (endRounds.length) {
    const last = endRounds[endRounds.length - 1];
    if (round && last.n !== round) p.push(`「結論」最後一段是「第 ${last.n} 輪」，這一次交的是第 ${round} 輪：在「還沒解決的」「結論」兩節各加一段「### 第 ${round} 輪」寫這一輪的（舊輪的留著，不要改掉）`);
    end = last.text;
    if (round && !roundsOf(mdSection(t, "還沒解決的") || "").some((r) => r.n === round)) p.push(`「還沒解決的」沒有「### 第 ${round} 輪」這一段（這一輪沒有還沒解決的，也要寫一段說「沒有」）`);
  }
  const verdict = prefixed(end, "結論");
  if (!["通過", "要修改"].includes(verdict)) p.push(`結論只能填 通過 / 要修改，現在是「${verdict || ""}」`);
  else if (result && (result === "pass") !== (verdict === "通過")) p.push(`紀錄的結論是「${verdict}」，但指令的 --result 是 ${result}；兩邊要一樣`);
  p.push(...wayProblem(end, "質問的方式", independence));
  // 高和中沒解決都不能交 pass（舊格式的紀錄一樣查）。唯一的例外：狀態寫明是使用者接受風險，而且那一題引用得到批准表的一列（APPROVED-NNN）。低不擋
  if (result === "pass")
    for (const r of qs) {
      if (!["高", "中"].includes(r[4])) continue;
      // 狀態寫法不對、接受風險引用的批准找不到，上面已經擋了；這裡擋「未回覆」「已回覆」
      const st = (r[5] || "").trim();
      if (["未回覆", "已回覆"].includes(st)) p.push(`${r[0]}：嚴重度「${r[4]}」而且還沒解決（狀態 ${st}），不能交 pass`);
    }
  return p;
}

// ---------- 功能驗證紀錄 ----------
/** 範本「七、結論」的「狀態：」照使用者原文列著五個選項；五個都還在（用 ／ / 、 隔開）= 還沒填。只剩一個 = 填了 */
export function statusUnfilled(value) {
  const parts = String(value || "").split(/[／/、,，\s]+/).map((s) => s.trim()).filter(Boolean);
  return FIVE.every((s) => parts.includes(s));
}
export function checkFunctional(text, { result } = {}) {
  const t = noComments(text);
  const p = [];
  let status = "";
  for (const [name, labels] of Object.entries(FUNCTIONAL)) {
    const sec = mdSection(t, name);
    if (sec == null) {
      p.push(`少了「## ${name}」這一節`);
      continue;
    }
    const counts = [];
    for (const label of labels) {
      const vals = fieldValues(sec, label, labels);
      counts.push(vals.length);
      if (!vals.length) p.push(`${name}：少了「${label}：」這個欄位`);
      else if (vals.some(blank)) p.push(`${name}：「${label}」沒填（不適用就寫「不適用：原因」）`);
      if (name === "七、結論" && label === "狀態") status = vals[0] || "";
    }
    if (name === "四、測試案例" && counts[0] > 0 && new Set(counts).size > 1) p.push("四、測試案例：每個案例都要有完整的十二個欄位（從「案例 ID」到「清理方式」），現在各欄位的數量不一樣");
  }
  if (statusUnfilled(status)) p.push(`七、結論：「狀態」還沒填：範本列著五個選項（${FIVE.join("／")}），把不要的四個刪掉，只留一個`);
  else if (!FIVE.includes(status)) p.push(`七、結論的狀態只能是 ${FIVE.join(" / ")}，現在是「${status}」`);
  else if (result === "pass" && status !== "通過") p.push(`功能驗證紀錄的狀態是「${status}」，不能交 pass（有條件通過 = 不通過）`);
  return p;
}

// ---------- 方法涵蓋表 ----------
/** mustDo:docs/DEV_METHOD.md 標「必做」的方法編號。回 { problems, executed（真的有做的編號） } */
export function checkCoverage(text, { result, mustDo = new Set(), approvalExists = () => false } = {}) {
  const t = noComments(text);
  const p = [];
  const rows = mdTables(t).flatMap((tb) => (tb.header[0] === "編號" ? tb.rows : [])).filter((r) => /^\d+$/.test(r[0]));
  const seen = new Map();
  for (const r of rows) seen.set(+r[0], (seen.get(+r[0]) || 0) + 1);
  const miss = [];
  for (let n = 1; n <= 42; n++) if (!seen.has(n)) miss.push(n);
  if (miss.length) p.push(`四十二列要都在，少了編號：${miss.join("、")}`);
  const dup = [...seen].filter(([, c]) => c > 1).map(([n]) => n);
  if (dup.length) p.push(`編號重複：${dup.join("、")}`);
  const extra = [...seen.keys()].filter((n) => n < 1 || n > 42);
  if (extra.length) p.push(`編號只有 1 ~ 42，多了：${extra.join("、")}`);
  const executed = [];
  for (const r of rows) {
    const n = +r[0];
    const st = r[2] || "";
    if (!FIVE.includes(st)) {
      p.push(`第 ${n} 項：狀態只能是 ${FIVE.join(" / ")}，現在是「${st}」`);
      continue;
    }
    if (["未執行", "不適用"].includes(st) && blank(r[3])) p.push(`第 ${n} 項：「${st}」一定要在「依據 / 證據位置」寫原因`);
    if (mustDo.has(n) && st === "結果不充分") p.push(`第 ${n} 項在 docs/DEV_METHOD.md 標「必做」，不能是「結果不充分」`);
    // 必做的方法填「未執行」或「不適用」，都要使用者當下同意這次不做（依據欄引用批准表找得到的 APPROVED-NNN）
    if (mustDo.has(n) && (st === "未執行" || st === "不適用")) {
      const ap = (/APPROVED-\d{3}/.exec(r[3] || "") || [])[0];
      if (!ap || !approvalExists(ap)) p.push(`第 ${n} 項在 docs/DEV_METHOD.md 標「必做」，不能是「${st}」（除非使用者當下同意這次不做：依據欄寫上 docs/REQUEST_LOG.md 找得到的 APPROVED-NNN${ap ? `;${ap} 在批准表找不到` : ""}）`);
    }
    if (result === "pass" && st === "失敗") p.push(`第 ${n} 項是「失敗」，不能交 pass`);
    if (["通過", "失敗", "結果不充分"].includes(st)) executed.push(n);
  }
  return { problems: p, executed };
}

// ---------- 完成複查 ----------
const DEFECT_STATES = ["待處理", "已處理", "另開工單", "接受"];
function defectRows(sec, { sevAt, descAt, evidenceAt, stateAt, name }) {
  const p = [];
  const rows = firstTable(sec).rows.filter((r) => r.some((c) => !blank(c)));
  const open = [];
  for (const r of rows) {
    if (r.some((c) => c.includes("沒有發現"))) {
      if (blank(r[evidenceAt])) p.push(`${name}：「沒有發現」那一列的「證據位置」要寫看了什麼才這樣說`);
      continue;
    }
    const id = r[0] || "（沒編號）";
    if (!["高", "中", "低"].includes(r[sevAt])) p.push(`${name} ${id}：嚴重度只能是 高 / 中 / 低，現在是「${r[sevAt] || ""}」`);
    if (blank(r[descAt])) p.push(`${name} ${id}：沒寫描述`);
    if (!DEFECT_STATES.some((s) => (r[stateAt] || "").startsWith(s))) p.push(`${name} ${id}：狀態只能是 待處理 / 已處理 / 另開工單（寫編號）/ 接受（附使用者原話），現在是「${r[stateAt] || ""}」`);
    else if (["高", "中"].includes(r[sevAt]) && r[stateAt].startsWith("待處理")) open.push(id);
  }
  return { rows, problems: p, open };
}
export function checkDoneReview(text, { ui = false, result, independence } = {}) {
  const t = noComments(text);
  const p = sectionsMissing(t, ["內部缺陷", "美術缺陷", "優化建議", "結論"]).map((n) => `少了「## ${n}」這一節`);
  const inner = defectRows(mdSection(t, "內部缺陷"), { sevAt: 1, descAt: 2, evidenceAt: 4, stateAt: 6, name: "內部缺陷" });
  if (!inner.rows.length) p.push("內部缺陷的表至少一列（真的沒有，就寫「沒有發現」那一列，並在證據位置寫看了什麼）");
  p.push(...inner.problems);
  const artSec = mdSection(t, "美術缺陷") || "";
  const art = defectRows(artSec, { sevAt: 1, descAt: 3, evidenceAt: 5, stateAt: 7, name: "美術缺陷" });
  if (ui) {
    if (!art.rows.length) p.push("這張是介面工單：美術缺陷的表至少一列（真的沒有，就寫「沒有發現」那一列）");
    p.push(...art.problems);
  } else if (!art.rows.length && !artSec.includes("不適用")) p.push("這張不是介面工單：美術缺陷那一節寫「不適用：沒有介面」");
  const end = mdSection(t, "結論") || "";
  const verdict = prefixed(end, "結果");
  if (!["pass", "defects"].includes(verdict)) p.push(`結論的「結果」只能填 pass / defects，現在是「${verdict || ""}」`);
  else if (result && verdict !== result) p.push(`紀錄的結果是 ${verdict}，但指令的 --result 是 ${result}；兩邊要一樣`);
  p.push(...wayProblem(end, "複查的方式", independence));
  const open = [...inner.open, ...(ui ? art.open : [])];
  if (result === "pass" && open.length) p.push(`還有嚴重度 高 / 中、狀態是「待處理」的缺陷（${open.join("、")}），結果一定是 defects`);
  return p;
}

// ---------- 美術檢查 ----------
export function checkUiReview(text, { result, independence } = {}) {
  const t = noComments(text);
  const p = sectionsMissing(t, ["檢查的範圍", "各面向", "缺陷", "結論"]).map((n) => `少了「## ${n}」這一節`);
  const scope = mdSection(t, "檢查的範圍") || "";
  for (const f of ["看了哪些畫面", "看了哪些狀態", "看了哪些寬度", "用什麼看"]) if (blank(prefixed(scope, f))) p.push(`檢查的範圍：「${f}」沒填`);
  const rows = firstTable(mdSection(t, "各面向")).rows;
  let defects = 0;
  for (const a of UI_ASPECTS) {
    const r = rows.find((x) => samePunct(x[0], a));
    if (!r) {
      p.push(`各面向少了「${a}」這一列`);
      continue;
    }
    const v = ["通過", "有缺陷", "不適用"].find((s) => (r[1] || "").startsWith(s));
    if (!v) p.push(`「${a}」的結論只能是 通過 / 有缺陷 / 不適用，現在是「${r[1] || ""}」`);
    if (blank(r[2])) p.push(`「${a}」的「看了什麼」沒寫（不適用就寫原因）`);
    if (v === "有缺陷") defects++;
  }
  const end = mdSection(t, "結論") || "";
  const verdict = prefixed(end, "結果");
  if (!["pass", "defects"].includes(verdict)) p.push(`結論的「結果」只能填 pass / defects，現在是「${verdict || ""}」`);
  else if (result && verdict !== result) p.push(`紀錄的結果是 ${verdict}，但指令的 --result 是 ${result}；兩邊要一樣`);
  p.push(...wayProblem(end, "檢查的方式", independence));
  if (result === "pass" && defects) p.push(`有 ${defects} 個面向是「有缺陷」，不能交 pass`);
  return p;
}

// ---------- 迴圈判定紀錄（docs/loops/LOOP_PORTFOLIO.md 的「## 迴圈判定紀錄」） ----------
export function readLoopDecisions(text) {
  const sec = mdSection(noComments(text || ""), "迴圈判定紀錄");
  if (sec == null) return { found: false, rows: [], problems: ["找不到「## 迴圈判定紀錄」這一節"] };
  const tb = mdTables(sec).find((x) => samePunct(x.header[0], "日期"));
  if (!tb) return { found: false, rows: [], problems: [`「迴圈判定紀錄」底下沒有表（表頭：| ${LOOP_HEADER.join(" | ")} |）`] };
  const problems = [];
  const rows = tb.rows.filter((r) => r.some((c) => !blank(c))).map((r) => ({ date: r[0], scope: (r[1] || "").replace(/`/g, ""), a: r[2], b: r[3], c: r[4], result: (r[5] || "").replace(/`/g, ""), basis: r[6], window: r[7] }));
  for (const r of rows) if (!["loop", "schedule", "none"].includes(r.result)) problems.push(`範圍 ${r.scope}：結論只能是 loop / schedule / none，現在是「${r.result}」`);
  return { found: true, rows, problems };
}

// ---------- 驗證方法選用表（docs/DEV_METHOD.md 的「## 5. 驗證方法選用表」） ----------
export function readMethodChoices(text) {
  const sec = mdSection(noComments(text || ""), "5.");
  const tb = sec == null ? null : mdTables(sec).find((x) => x.header[0] === "編號");
  if (!tb) return { found: false, rows: [], mustDo: new Set(), problems: [`找不到「## 5. 驗證方法選用表」的表（表頭：| ${METHOD_HEADER.join(" | ")} |）`] };
  const rows = tb.rows.filter((r) => /^\d+$/.test(r[0])).map((r) => ({ no: +r[0], name: r[1], choice: r[2], reason: r[3], tool: r[4] }));
  const problems = [];
  const nums = rows.map((r) => r.no);
  const miss = [];
  for (let n = 1; n <= 42; n++) if (!nums.includes(n)) miss.push(n);
  if (miss.length) problems.push(`選用表要四十二列，少了編號：${miss.join("、")}`);
  if (new Set(nums).size !== nums.length) problems.push("選用表的編號有重複");
  for (const r of rows) if (!["必做", "視情況", "不採用"].includes(r.choice)) problems.push(`第 ${r.no} 項：「選用」只能是 必做 / 視情況 / 不採用，現在是「${r.choice || ""}」`);
  return { found: true, rows, mustDo: new Set(rows.filter((r) => r.choice === "必做").map((r) => r.no)), problems };
}

// ---------- 方法卡（doc/skills/product-manager/驗證包/；每張卡「## N. 英文名｜中文名」，裡面有「### 子代理派工文字」） ----------
export function methodCards(dir) {
  const cards = {};
  if (!exists(dir)) return cards;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".md")).sort()) {
    const lines = (readText(path.join(dir, f)) || "").split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const m = /^## (\d+)\.\s*(.+)$/.exec(lines[i]);
      if (!m || !m[2].includes("｜")) continue;
      let end = i + 1;
      while (end < lines.length && !/^## /.test(lines[end])) end++;
      const body = lines.slice(i + 1, end);
      const at = body.findIndex((l) => /^### 子代理派工文字/.test(l));
      let text = "";
      if (at >= 0) {
        let e = at + 1;
        while (e < body.length && !/^### /.test(body[e])) e++;
        const sec = body.slice(at + 1, e);
        // 派工文字 = 這一節底下第一個程式碼區塊；沒有程式碼區塊就用整節的字
        const open = sec.findIndex((l) => /^\s*(```|~~~)/.test(l));
        const close = open < 0 ? -1 : sec.findIndex((l, i) => i > open && /^\s*(```|~~~)\s*$/.test(l));
        text = (open >= 0 && close > open ? sec.slice(open + 1, close) : sec).join("\n").trim();
      }
      cards[+m[1]] = { title: m[2].trim(), file: f, dispatch: text };
    }
  }
  return cards;
}
