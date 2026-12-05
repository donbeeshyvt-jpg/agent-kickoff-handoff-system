#!/usr/bin/env node
// kh:Agent AI 開工交接全系統的指令入口。用法：node tools/kickoff/kh.mjs <指令> [選項]
// 指令定義以技能的 references/01_設計契約.md §10 為準。門檻只做在這些指令和 git 檢查裡，跟用哪一家 AI 工具無關。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { die, say } from "./lib/core.mjs";

const TABLE = {
  init: ["setup", "init"],
  doctor: ["setup", "doctor"],
  hooks: ["setup", "hooks"],
  computer: ["setup", "computer"],
  baseline: ["setup", "baseline"],
  agent: ["agent", "agent"],
  window: ["window", "window"],
  skill: ["window", "skill"],
  spec: ["spec", "spec"],
  loop: ["loop", "loop"],
  order: ["order", "order"],
  dispatch: ["order", "dispatch"],
  test: ["order", "test"],
  gate: ["order", "gate"],
  review: ["review", "review"],
  todo: ["todo", "todo"],
  check: ["check", "check"],
  catchup: ["sync", "catchup"],
  submit: ["sync", "submit"],
  inbox: ["sync", "inbox"],
  receive: ["sync", "receive"],
  branch: ["sync", "branch"],
  push: ["sync", "push"],
  device: ["sync", "device"],
  memory: ["sync", "memory"],
  secrets: ["optional", "secrets"],
  notify: ["optional", "notify"],
  cloud: ["optional", "cloud"],
  "log-prompt": ["misc", "logPrompt"],
  selftest: ["misc", "selftest"],
};

const HELP = `kh <指令> [選項]      （在專案根目錄執行：node tools/kickoff/kh.mjs …）

--window 是「誰在執行」：角色不對會被擋；正式運作（phase = running）時，那個窗口還要有有效的認領。
  還在開工（phase = kickoff）時，標了 [--window …] 的可以不帶；沒有方括號的（會把「是誰」寫進紀錄的指令：order new / set / note、
  dispatch、test、review、todo add / set / done / review、window claim、submit）任何階段都要帶。
  只有 submit 和 log-prompt 的 --window 是「這件事是哪個窗口做的」。
別台電腦（不是主電腦）不記交辦：todo add / set / done 只在主電腦跑；使用者在別台交代的事寫進 submit 的 --todo，由主電腦的總控合併時登記。
--said 是使用者「當下」同意的原話；上一次的同意不能拿來這次用（kh submit 的 --said 是「使用者怎麼交代這件事的原話」）。
--dry-run（預演）不寫任何東西、不記紀錄，所以不要求 --said；正式執行照舊一定要。
結束代碼：0 成功；1 檢查沒過或被擋（會印為什麼和下一步）；2 用法錯誤。

開工
  init [--dry-run] [--window control]      照設定檔補齊窗口資料夾、doc/data、.gitignore、.gitattributes（開工包的文字檔固定 LF）、版本表；
                                           舊設定檔（schema 1）升級、沒有模型層級欄位（modelTiers、每個窗口的 tier）的補上、
                                           總控的可改範圍沒有 doc/data/specs/開工訪談.md 的補上（只補這一個檔），都先印會改什麼；
                                           開工階段（phase = kickoff）還沒有 doc/data/specs/開工訪談.md 時，從範本建一份（已經有的不覆蓋）
  doctor                                   探測環境：node、git、python、gh、age、rclone（選配沒開也列出來）、標記檔、設備表、git 檢查、薄殼入口檔、
                                           每個窗口最近一次認領、AI 工具的記憶資料夾、金鑰；modelTiers 三個都沒填時提醒一行（不影響門檻）；
                                           規劃師的可改範圍還有 docs/TASKS.md 時提醒一行（由總控登記；kh init 不自動拿掉）
  agent list                               內建哪幾家 AI 工具的薄殼入口檔（資料在 tools/kickoff/agents.json）；每一家的記憶資料夾在哪、可以用哪個環境變數改
  agent add <工具代號> [--dry-run] [--window control]     幫那一家產生薄殼（內容只有「先讀 AGENTS.md」），登記進 agentTools
  agent remove <工具代號> [--window control]
  hooks install [--window control]         在每個倉庫裝提交檢查、推送檢查、合併前檢查、合併後檢查
  computer setup --name <名字> [--main --said "…"] [--no-agent-memory | --agent-memory] [--dry-run]
                                           會把共用記憶複製到 AI 工具自己的記憶資料夾（在專案外面；正式執行前印出路徑）
                                           --dry-run：只印會寫哪些檔（包含專案外面的每一個路徑），什麼都不寫、不記紀錄，不用 --said
                                           --no-agent-memory：這台不接 AI 工具的記憶資料夾（標記檔記 agentMemory: false；之後 memory sync、
                                           catchup 都跳過那一段）。共用記憶以 doc/skills/_shared/記憶/ 為準，不影響任何門檻
                                           --agent-memory：明講要接（設成不接的電腦帶它重跑就改回接，不要手改標記檔）；兩個都沒帶時
                                           維持這台現在的設定；兩個一起給是用法錯誤。專案路徑有英數以外的字、第一次綁定又兩個都沒帶 → 擋
                                           （AI 工具的記憶資料夾名稱可能跟別的專案撞在一起），要明講接不接
  computer check
  baseline --tag <標籤> --said "…" [--window control]                版本定位（主電腦；九個前提缺一不可，缺哪個列哪個）
  baseline --tag <標籤> --dry-run [--window control]                 預演：逐項看九個前提，不寫任何東西、不記紀錄，不用 --said
                                           前提 6：基底附的 docs/DEV_METHOD.md 第一行的 kickoff:dev-method-base 標記還在就沒過
                                           前提 7：doc/data/specs/開工訪談.md 有「待確認」的列、狀態不是「已確認」「待確認」的列、少了範本的哪一題、
                                           找不到有「題號」「使用者原話」「狀態」的題目表，就沒過（列出題號）；
                                           「已確認」的列，「使用者原話」要寫成「他的原字」（CONV-NNN）：編號在 docs/CONVERSATION_LOG.md 找得到、
                                           整格只能是「他的原字」（CONV-NNN）一段或好幾段（段與段之間只用「、」或空白），「」裡的字等於那一筆使用者說的那一段整段（只抄一部分不算；只比對他說的字，--question 記的題目、
                                           --options 記的選項不算；先用 kh log-prompt 記他的回答，照紀錄裡記下來的字整句抄），少一件就算還沒確認；
                                           「待確認的項目」那一節，有字的列「收掉了沒」要寫「已確認：「他的原字」（CONV-NNN）」，原話照上一條查，
                                           那一節找不到有「收掉了沒」欄的表也算還沒收掉；範本有這一節、專案那一份整節刪掉也算還沒確認；
                                           沒有這個檔：開工包有範本（tools/kickoff/templates/開工訪談.md）就沒過，範本也沒有（很舊的專案）才只提醒

窗口
  window list                              列窗口和每個窗口最近一次認領
  window claim <id> --window <id> [--session "<這個對話的名字>"]
                                           認領並印出開工簡報（開工第一件事；對話被壓縮、接續、換工具接手之後再跑一次；沒有預演，
                                           不認得的選項會擋）。簡報印必讀清單每一份的大小、交接跟工單現況對不上的地方、
                                           其他窗口在這台的哪個對話；--session 記下這個對話的名字（總控開的窗口照開工那一句帶）
  window open --to <id,id|all> --said "…" --window control      總控自己開窗口（先問使用者一次，他同意了才跑）：印每個窗口的對話名字、
                                           開工那一句、模型怎麼選，記下這次同意；指令不會自己開對話，對話由 AI 工具開（工具不能開就給使用者貼）
  window open --to <id,id|all> --dry-run --window control       預演：印要問使用者的那一題和每個窗口的開工那一句，不寫任何東西、不用 --said
  window add --id <id> --name <名稱> --roles "<戴哪幾個人格，或「領域專責」>" --edit "<glob,glob>" [--personas "<1~12，逗號分開>"]
             [--tier strong|mid|light（建議層級，沒帶是 mid；不影響門檻）] [--dry-run] [--window control]
  skill bump <id|_shared/away|_shared/人格> --to vX.Y --note "<改了什麼>" [--window <擁有它的窗口；共用的是 control-assistant>]

規劃（規劃師）
  spec doctor                              這台有沒有 Python 3.11 以上、規格工具跑不跑得起來
  spec run [--window planner] -- <規格狀態工具的參數>      執行 tools/spec/scripts/state_manager.py（每個子指令看規格包的操作手冊）
                                           跑完比對狀態：範圍指紋變了、已經完成的工作單元變成舊輸入 → 印警告和怎麼修
  spec run --yes-reopen-all [--window planner] -- reopen-scope …     重開範圍：全部的工作單元、審查發現、研究證據、閘門都重來；
                                           沒帶 --yes-reopen-all 只印說明、不跑（結束代碼 1）
  spec run --yes-stale-units [--window planner] -- user-decision|fact|assumption|decision|route|answer …
                                           已經有走查完成的工作單元時做會改範圍指紋的登記（這六個子指令）：它們會變成舊輸入、要重新驗過；
                                           沒帶 --yes-stale-units 只列出是哪幾個、不跑（結束代碼 1）。同一批要登記的先備齊、一次登記完才走查
                                           --yes-reopen-all、--yes-stale-units 後面不接值；--help 不擋；讀不到規格狀態檔印一行「這一項沒檢查」
  spec kb [--window planner] -- <知識庫查詢的參數>         執行 tools/spec/scripts/query_knowledge.py
                                           （run 和 kb 的標準輸出只有工具自己的輸出；-- 後面原樣轉交；結束代碼照工具的）
  spec kb-build -- --check                 檢查內建知識庫（任何窗口都可以）
  spec kb-build --said "…" [--window control] -- <參數>     重建內建知識庫（會改 tools/spec/assets/，只有總控）
  spec status                              目前在哪一段、哪些閘門過了、缺什麼、規格門檻過了沒；有舊輸入的已完成工作單元就列出來；
                                           已經發布但正在改版（狀態不是 ready）印「規格重開中」、規格門檻算沒過。門檻沒過結束代碼 1
                                           規格草稿已經在了、範圍的三個面向還有沒登記使用者回答的 → 多印一行提醒（不改結束代碼）
                                           還有開著的審查發現 → 多印一行（閘門照樣顯示通過，發布會被擋）；狀態檔記的專案位置跟現在不一樣 → 印一行怎麼辦
  spec verify [--staged] [--all] [--offline --said "…"] [--window planner]    驗證根目錄的 PROGRAM_SPEC.md（驗證腳本 + 結構檢查），結果寫 doc/data/specs/verify.json
                                           --staged：驗等待發布的 .spec-work/release/PROGRAM_SPEC.md，不寫 verify.json；有舊輸入的已完成工作單元算沒過
                                           沒過時畫面印前 40 項，完整清單寫 doc/data/scratch/planner/verify-problems-<時間>.txt；--all 全部印在畫面上
                                           （規格門檻和 kh check C02 的待澄清標記：只要出現 NEEDS CLARIFICATION 就算，沒有例外，一律擋。
                                            不分大小寫，NEEDS 的 S 可有可無；兩個字中間夾空白、換行、連字號、底線或什麼都沒有，
                                            或夾最多 8 個不是英文字母的字元（例 . /；&nbsp; 這類 HTML 空白當成空白），寫成全形英文、夾零寬字元，
                                            包在粗體、反引號、刪除線、HTML 標籤（<b>、<br>、<span>）、HTML 註解、程式碼區塊、表格裡，
                                            用數字實體（&#NNN;、&#xHH;）、其他具名實體、組合用的附加符號隔開，前面有沒有否定詞，都一樣算。
                                            kh check C02 查 docs/features/ 底下每一份 spec.md、plan.md、tasks.md。
                                            要寫「已經沒有待澄清的事」請寫「沒有待澄清的標記」，不要寫出那個英文詞）
                                           --offline：不帶嚴格新鮮度檢查；一定要 --said（使用者同意離線的原話），記進 docs/ENTROPY_LOG.md
  spec verify --lite --said "…" [--all] [--window planner]   這台沒有 Python：精簡驗證 doc/data/specs/PROGRAM_SPEC.draft.md（章節要齊、每章要有實際內容、至少三條需求而且都在追溯表、要有迴圈判定、測試策略和完成定義不能空），通過就複製成根目錄的 PROGRAM_SPEC.md
  spec snapshot save|restore [--window planner]            換電腦接著做規格：把 .spec-work/ 存進 / 還原自 doc/data/specs/_spec-work-snapshot/
                                           規格工具的狀態檔記了專案的絕對路徑：另一台要把專案放在一樣的路徑；路徑不一樣時 restore 會擋
  loop decide --scope project|<feature 資料夾名> --a yes|no|unknown --b yes|no|unknown --c yes|no|unknown
              --result loop|schedule|none --note "<依據>" [--window planner]
  loop new --title "…" --pattern LP-NN [--window planner]
  loop list
  loop set LOOP-NNN --status approved --approved APPROVED-NNN --said "…" --window control      上線（一律 L1）
  loop set LOOP-NNN --status paused --note "<原因>" --window control                           暫停（往安全的方向，不用批准）
  loop set LOOP-NNN --status retired --said "…" --window control                              退役
  loop level LOOP-NNN --to L2|L3 --approved APPROVED-NNN --said "…" --window control

工單與關卡
  order new --title "<標題>" --feature <NNN-slug> --window planner [--type feature|fix|chore] [--spec-refs "FR-001,FR-002"] [--ui [true|false]]
            [--manual | --no-manual] [--src "<glob,glob>"] [--tests "<glob,glob>"] [--lead <窗口 id>] [--support <窗口 id>] [--slug <檔名用的英文短名>]
                                           --manual / --no-manual：檔頭 manual（有沒有人工檢查的步驟）；沒帶就跟著 ui（介面工單預設 true）
  order list [--status <狀態>] [--json]
  order show WO-NNNN
  order set WO-NNNN --status proposed --window planner                       draft → proposed（每一節、規格門檻、迴圈門檻都過才行）
  order set WO-NNNN --status approved --approved APPROVED-NNN --said "…" --window control     要有質問通過、對得上「已開單」的交辦、REQUEST_LOG 那一列
  order set WO-NNNN --status accepted --said "…" --window control            reviewed → accepted（要有完成複查通過）
  order set WO-NNNN --status done --window control [--said "…"]              accepted → done（主電腦；改動已經合併進主線；對應的交辦自動結案，
                                           結案的交辦上還開著的派工紀錄不關，印出來，等總控核對後 kh dispatch --received D-NNNN）
                                           使用者同意合併的原話從 kh receive 的合併 commit 帶；找不到才要 --said
  order set WO-NNNN --status draft --window control|planner                  proposed → draft（退回重寫）
  order set WO-NNNN --status proposed --window control --note "<原因>"        批准後退回重新規劃（舊的批准和證據全部作廢）
  order set WO-NNNN --status blocked|cancelled --window control --note "<原因>"     解除 blocked:--status <被擋之前的狀態>
  order set WO-NNNN --status rework --note "<缺什麼測試>" --window control     verified → rework（驗收通過之後才發現測試有缺口、程式是對的：
                                           退回補測試；之後派副工程師補測試 → 主工程師用同一條指令重跑綠 → 重新驗收、完成複查）
  order note WO-NNNN --window <id> --text "<內容>"                           （正式運作時那個窗口要有有效的認領）
  dispatch WO-NNNN --to <窗口 id> [--tier strong|mid|light] --window control     照工單現在的狀態派這一棒（派錯對象會擋，並說該派給誰）
                                           記在工單的證據裡，沒有 D 編號、不用 --received；同一棒還沒跑關卡指令又派一次會提醒
                                           rules.tddGate 是 false 時，approved 的工單也可以直接派給 lead 做綠
                                           rework 時可以派給 support「補測試」（複查或驗收發現測試漏了；不跑關卡指令，補完再派 lead 做綠）
  dispatch WO-NNNN --withdraw --to <窗口 id> --note "<原因>" --window control   撤回派給那個窗口、還沒做的這一棒（例：改到別台電腦做）；簡報不再列「已經派給你還沒做」
  dispatch --task "<要做的事>" --to <窗口 id> [--todo T-NNNN] [--tier strong|mid|light] [--replaces D-NNNN] --window control
                                           不需要工單的派工（那筆交辦變成「已派工」；已開單的分類不改）
                                           --todo:rules.todoGate 開著時必填（別台電腦不記交辦，不用給）
                                           每一次派工都記一筆派工紀錄（D-NNNN，含派工文字全文）；對方的開工簡報【派給你還沒回報的】看得到。
                                           同一筆交辦又派出新的一次：舊的不會自動關掉（派給同一個窗口也一樣），每一筆都要核對後記已收到
                                           （kh todo list、總控的簡報會列出來）；kh todo done / 改成不做只在剩一筆、只派給一個窗口時一起關
                                           --replaces D-NNNN：明講新的這一次取代哪一筆（要是同一筆交辦、同一個窗口、還開著的；不是就擋）；
                                           被取代的那一筆記「被 D-MMMM 取代」關掉，對方簡報裡新的那一筆開頭印「這一筆取代 D-NNNN」
  dispatch --received T-NNNN|D-NNNN --from <窗口 id> --window control         核對完那個窗口的回報、沒有下一棒要派時，關掉那一筆派工紀錄
                                           用 T-NNNN 收：那個窗口在這筆交辦上開著的派工不只一筆 → 擋，列出每一筆，請用 --received D-NNNN 逐筆收
                                           同一筆交辦還有別的開著的派工紀錄：列出來（D-NNNN → 哪個窗口），等那幾筆也收了才印下一步；
                                           全部收完：交辦是「已派工」印 kh todo done，是「已開單」印「工單全部 done 會自動結案，不用 kh todo done」
                                           （dispatch --task 印的下一步一律是「核對後記已收到：kh dispatch --received D-NNNN …」）
                                           --tier：建議誰來跑（最強 / 中階 / 輕量），印在派工單和對方的簡報；不放行也不擋任何門檻。
                                           只有 --tier light 會擋：派給產品經理的任何一棒、工單的質問 / 美術檢查 / 完成複查 / 獨立驗收；
                                           寫紅、實作、補測試要那張工單的工單質問已經通過才可以 light
  test red|green|verify WO-NNNN --window <id> -- <測試指令>                  紅：工單的 support；綠：工單的 lead；驗收：工單的 support
                                           rules.tddGate 是 true（預設）：綠要有紅的證據；false：不檢查紅，證據記「沒有先紅」
  test verify WO-NNNN --window <support> --manual-pass <人工檢查紀錄檔> -- <測試指令>   人工檢查通過：檔要在 doc/data/test-evidence/WO-NNNN/、不是空的；
                                           指令把檔名和雜湊記進證據；一定要跟自動測試的驗收一起下
  test verify WO-NNNN --window <support> --manual-fail "<哪一步沒過、看到什麼>"   人工檢查沒過（不執行測試指令，工單變 rework）
                                           manual: true 的工單：--manual-pass 和 --manual-fail 都沒帶就擋；完成複查也要有人工檢查通過的紀錄
  review start <plan|WO-NNNN> --kind plan|order|ui|done --window <id>        從範本產生這一關的紀錄檔（已經有的不覆蓋）
                                           plan：最新那一份 PLAN 在就一律接著它（印「接著 PLAN-NNN，下一輪是第 N 輪」），不管上一輪是不是通過
  review start plan --kind plan --new --reason "<為什麼要另開一份>" --window product-manager     另開一份新的 PLAN（例：版本定位之後重新規劃）
  review dispatch <plan|WO-NNNN> --methods <編號，編號…> --window product-manager     印出每一項方法的子代理派工文字，記下選了哪幾項
  review submit <plan|WO-NNNN> --kind plan|order|ui|done --result pass|changes|defects --independence subagent|window|self --window <id>
                                           plan / order:pass|changes;ui / done:pass|defects。美術檢查的人不能是工單的 lead
                                           質問紀錄有嚴重度「高」或「中」還沒解決的，不能交 pass；寫「接受風險」的要引用得到批准表的 APPROVED-NNN
                                           質問清單只能有一張表；一般題的「狀態」整格只能是 未回覆 / 已回覆 / 已解決 / 接受風險：APPROVED-NNN（編號要在批准表找得到）
                                           真的一題都沒有：質問清單只寫一列、「編號」那一格整格寫「沒有題」，「問題」那一格只能空著、—、- 或整格「沒有題」，
                                           嚴重度和狀態空著，「為什麼問（看到的依據）」至少寫一個專案裡找得到的檔名或路徑（路徑照根目錄的相對路徑找，
                                           只寫檔名的找同名的檔；網址不算；寫了但都找不到、沒寫都擋）
                                           範本的每一節（質問清單、涵蓋的面向、規劃師的回覆和改了哪裡、還沒解決的、結論）只能出現一次；
                                           規劃師回覆的「處理」整格只能是 改 / 補說明 / 等使用者 / 之後再處理 / 不改：原因
                                           plan / order 每一輪另外要兩個附件（質問紀錄旁邊的 規則對照-第N輪.md、人工檢查走查-第N輪.md）：各要有一張表頭照
                                           產品經理驗證包 10-開工前質問.md §18.1 / §18.2 的表、至少一列每一格都有字（程式碼區塊、HTML 註解裡的表不算；開工前質問這一輪審的
                                           不是根目錄發布的那一份（審規格草稿）時，人工檢查走查收自己一行、一字不差的 §18.2 那一句代替那張表；確認發布版那一輪、
                                           專案裡已經有 proposed 以後的工單時、工單質問不收）；跟整個專案交過的任何一個附件（所有 PLAN、所有工單質問）一模一樣也擋；
                                           這一輪的質問紀錄跟整個專案交過的任何一份質問紀錄一模一樣也擋；質問清單那張表只能寫在「## 質問清單」那一節；不管結論都查
  review submit plan --kind plan … [--spec-file <這一輪審的檔> [--release-candidate]] --window product-manager
                                           記 reviewedFile、reviewedHash、matchesPublished（審的就是根目錄發布的 PROGRAM_SPEC.md 才是 true）。
                                           沒帶 --spec-file 當成審的是根目錄的 PROGRAM_SPEC.md；根目錄也沒有規格時交 pass 會擋（交 changes 不擋）。
                                           matchesPublished 是 false 的通過，
                                           要在規劃師發布之後同一份 PLAN 再交一輪確認發布版，才能給使用者確認和版本定位。
                                           這一輪除了確認發布版跟審過的那一份一樣，前幾輪沒審過的（迴圈判定、通用開發法、feature 文件、
                                           第一批工單、完成路線）要照十個面向審完
                                           --release-candidate（跟 --spec-file 一起用，後面不接值）：這一輪是提前做的確認發布版那一輪，審的是發布候選；
                                           人工檢查走查一定要那張表；之後發布的那一份跟這一輪審的一字不差（雜湊一樣）就算數，不用發布後再交；
                                           差一個字照舊發布後再交一輪
                                           這一輪審的那一份（--spec-file 指的檔，沒帶時是根目錄的 PROGRAM_SPEC.md）是空的或只有空白：不管結論都擋
                                           正式運作時要有總控派給產品經理的派工紀錄（上一輪交出之後派的）；開工階段不檢查
  gate bypass --window control --for <窗口 id> --reason "…" --said "…"
                                           逃生口：在 docs/ENTROPY_LOG.md 記一筆 ENTROPY-NNN（附原話）；「帶著那一筆 ENTROPY 的那一個 commit」
                                           放行提交檢查第 ③ 項（改了程式但找不到工單）。沒有限時；其他門檻都不放行
  check [--json] [--ci]                    一致性檢查 C01 ~ C25（--ci：跳過只跟這台電腦有關的項目）
                                           開工階段另外提醒（不擋）：開工訪談還有待確認的項目；規格重開中

交辦清單
  todo add --text "<使用者原話>" --window control                            當回合就加一筆（同時記進 docs/CONVERSATION_LOG.md）。add / set / done 只在主電腦
  todo set T-NNNN --as answered|order|task|dropped [--order WO-NNNN（可以重複給或用逗號分開）] [--to <窗口 id>] [--note "…"] [--said "…"] --window control
                                           order 要 --order；task 要 --to；dropped 要 --said。還沒完成之前可以改分類，每次改記一筆歷程
  todo done T-NNNN --note "<怎麼確認做完的>" --window control
                                           還開著的派工紀錄不只一筆（不管幾個窗口），或還有開著的、這筆交辦派給不只一個窗口：擋
                                           （先逐筆 kh dispatch --received D-NNNN）；只剩一筆、只派給一個窗口的一起關（印出關了哪一筆）。
                                           --as dropped、--as answered 也一樣
  todo list [--open] [--json]
  todo review --window control-assistant   核對一遍，印出要提醒總控的清單（含開了一天以上還沒收的派工紀錄）

分支、合併、多電腦
  catchup [--window control]               拉最新、列出主線合了什麼、清掉已合併的本機分支、還原共用記憶
  submit --topic <主題> --window <做這件事的窗口；好幾個用逗號分開> --said "…" --what "…" --checks "…"
         [--todo "<對應的交辦和工單、還沒做完的>"] [--memory "<要記進共用記憶的規矩>"] [--only code|notes] [--paths "<glob,glob>"] [--branch <分支名>] [--dry-run]
                                           分支名：--branch（使用者這次取的）→ 對到的工單上記的（kh branch name）→ 預設 <專案代號>-<第一個窗口 id>/<主題>；
                                           使用者取的名字已經有了就停下來問，預設的才自動加 -2、-3
                                           主電腦和別台都用。開分支、限定路徑 commit、（有遠端）推分支、（有 gh）開 PR、切回主線。
                                           --said 是「使用者怎麼交代這件事的原話」；--dry-run 可以先不給。
                                           開工階段（還沒做設備綁定）送不了分支：各窗口交回的檔由總控限定路徑直接提交到主線，版本定位之後才走分支
                                           會擋：清單裡有那個窗口不該改的路徑；它的 交接.md 跟它最後一次關卡指令時一樣（內容沒改）
                                           先預演一次提交檢查（--dry-run 也會）：會被擋就什麼都不做（不開分支、主線不多登記 commit）
  branch name WO-NNNN [--to <分支名> --said "…"] --window control
                                           開單後幫工單取分支名：不帶 --to 印建議（<專案代號>-<角色 id>/<工單編號>）和要問使用者的那一題；
                                           帶 --to 記在工單檔頭 branch，之後 kh submit 送這張工單的檔就用這個名字
  branch rename --from <舊> --to <新> --said "…" [--repo code|notes] [--dry-run] [--window control]
                                           分支改名：本機和遠端一起改（遠端 = 推新名字、刪舊名字；舊名字開的 PR 要重開），工單上記的名字跟著改
  inbox [--json]                           列出等著合併的分支（遠端的和本機的）；不是 kh submit 送的 commit 會印警告
                                           主線以外還沒合併的分支都列（分支名由使用者取，kh 認的是 kh submit 寫的 commit 訊息；是哪台電腦送的也從那裡看）
  receive --branch <分支> [--repo code|notes] --said "…" [--push] [--dry-run] [--window control]     主電腦：對設備表 → 合併 → 對整段改動重跑提交檢查 → 檢查 →（同意才）推 → 刪分支
  push --repo code --said "…" [--window control]                            主電腦：推程式倉庫的主線（備份）。--said 必填
  push --repo notes [--said "…"] [--window control]                         主電腦：推筆記倉庫的主線。rules.autoPushNotes 開著時 --said 可以不給
  device list
  device add --name <名字> --said "…" [--note "…"] [--window control]
  device retire --name <名字> --said "…" [--window control]
  memory sync [--check] [--window control-assistant]   （這台設定不接 AI 工具的記憶資料夾時跳過，印一行說明）

選配
  secrets check
  notify setup [--dir <資料夾>] [--keep（不刪原本沒加密的網址檔）]
  notify send "<訊息>" [--to <電腦名>]
  cloud setup --folder "<這台的雲端同步資料夾>" | push <路徑> [--dry-run] | pull [--dry-run] | ls [路徑] | status

其他
  log-prompt "<使用者的話>" | --text-file <檔> [--window <id>]   把使用者的話記進 docs/CONVERSATION_LOG.md（總控收到交代用 todo add，它會一起記）；
                                           長的、有路徑或引號的原話放進檔再 --text-file（不在命令列重打）；記完印回記下的原話，逐字對一次
             [--question "<問他的題目原文>" [--options "<選項一> / <選項二> / …"] [--asked-by "<誰問的、怎麼問的>"]]
                                           他在回答一題時帶 --question：對話紀錄另外記「回答的題目」「當時的選項」「怎麼問的」三行；
                                           --window control 時那筆交辦直接記成「已回答」（note 帶回答的題目），不用再 todo set。
                                           沒帶 --question：照舊加一筆「未分類」的交辦，由總控分類
  selftest [--kit] [--keep]                在暫存資料夾建假專案把整套流程跑一遍；--kit：只檢查開工包本身齊不齊
  help
`;

const [cmd, ...rest] = process.argv.slice(2);
if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") {
  say(HELP);
  process.exit(cmd ? 0 : 2);
}
const hit = TABLE[cmd];
if (!hit) die(`沒有這個指令：${cmd}（kh help 看全部指令）`, 2);
const modFile = path.join(path.dirname(fileURLToPath(import.meta.url)), "cmd", `${hit[0]}.mjs`);
if (!fs.existsSync(modFile)) die(`kh ${cmd} 這個指令還沒裝上（找不到 tools/kickoff/cmd/${hit[0]}.mjs）。從開工包把 tools/kickoff/ 整個複製回來。`, 1);
try {
  const mod = await import(`./cmd/${hit[0]}.mjs`);
  const code = await mod[hit[1]](rest);
  process.exit(typeof code === "number" ? code : 0);
} catch (e) {
  die(`指令出錯了：${e?.stack || e}`, 1);
}
