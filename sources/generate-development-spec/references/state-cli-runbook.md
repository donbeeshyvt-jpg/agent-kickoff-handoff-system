# 狀態 CLI 4.2 操作手冊

## 導覽

- 固定邊界與 revision 紀律
- 從初始化到 ready 的合法順序
- Basis、路由與回答
- WU、EVD、VER、finding 與 trace
- G0–G6 證據組合
- Scope 變更與中斷續作

## 固定邊界與 revision 紀律

在目標專案根目錄執行。狀態固定為 `.spec-work/spec-state.json`，staged spec 固定為 `.spec-work/release/PROGRAM_SPEC.md`，公開輸出固定為根目錄 `PROGRAM_SPEC.md`。不得直接編輯 JSON。`init` 會建立 `.spec-work/.gitignore`；工作區不是祕密保管庫，仍禁止放 token、私鑰、憑證或未遮罩 production data。

先設定技能根並讀目前 revision：

~~~powershell
$STATE = ".spec-work/spec-state.json"
function Sync-Revision {
    $result = python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" show --state $STATE --compact | ConvertFrom-Json
    $script:snapshot = $result
    $script:REV = $result.revision
}
if (Test-Path -LiteralPath $STATE) {
    Sync-Revision
} else {
    $script:snapshot = $null
    $script:REV = $null
    Write-Output "尚未初始化；先執行 init，再呼叫 Sync-Revision。"
}
~~~

狀態存在後，每個 mutation 都加 `--expect-revision $REV`；成功後立刻呼叫 `Sync-Revision`。若 CAS 衝突，重讀狀態、比較新紀錄，再決定重試，不可移除 optimistic lock。compact 回應直接包含所有目前 WU、active EVD、目前 scope 的 VER、有效決策、缺口與下一步；需要完整歷史或原始欄位時才改用不加 `--compact` 的 `show`。新增實體時，回傳 JSON 的 `last_records[-1].payload.created_ids` 會列出本次自動建立的 FACT／UDEC／ADR／WU／EVD／VER／FND／HO ID。下列 `NNN`、日期、版本與 example URL 都是命令形狀示例，執行時必須換成本次真值，不可照抄。

## 合法生命週期

| 順序 | 工作 | 最低完成條件 |
|---:|---|---|
| 1 | init／G0 | 任務契約 FACT 或真實 UDEC |
| 2 | 研究／G1 | online 使用 current EVD；offline 使用 user UDEC |
| 3 | 任務架構／G2 | 十個由 user-authority UDEC 支持的 answer=true、blocking gap=0、ROLE-02 WU＋VER |
| 4 | 架構／G3 | accepted ADR、ROLE-06 WU＋VER；online 另含 EVD |
| 5 | 建模與驗收設計／G4 | ROLE-05、ROLE-10 WU＋VER；排程／Loop 另加 ROLE-03；trace 完整 |
| 6 | 紅隊／G5 | ROLE-08 WU＋VER；Medium 以上 finding 合法處置 |
| 7 | validation／G6 | staged spec 驗證、immutable snapshot、durable transaction 與 ready 原子發布 |

`G6` 不手動設 passed；只有 `ready` 成功時由工具提交。

## 初始化與 G0

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" init --project "PROJECT" --output "PROGRAM_SPEC.md" --implementation-mode "greenfield" --risk-level "medium"
Sync-Revision
~~~

先把原始 brief 的可觀察事實建立為 FACT。每個 support target 必須精確寫出值；不要讓一筆無關 FACT 支持所有欄位。

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" fact add --state $STATE --expect-revision $REV --summary "brief 明示只有 CLI、沒有 UI" --status active --source-id "USER-BRIEF-001" --relevant-flag "HAS_UI=false" --affected-id "GOAL-001"
Sync-Revision
~~~

以回傳的 `FACT-NNN` 通過 G0：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" gate --state $STATE --expect-revision $REV --id G0 --status passed --evidence "任務契約已建立" --basis-id "FACT-NNN"
Sync-Revision
~~~

## Basis、路由與回答

Basis 權限不得互換：FACT 支持本機／brief 事實；UDEC 支持偏好與授權；ASM 只支持低風險可逆假設；ADR 支持已完成取捨；EVD 支持當下外部主張。

真實使用者決策才可用 `--actor user`，並保存 `USER-*` 或 `CONV-*` 來源：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" user-decision add --state $STATE --actor user --expect-revision $REV --summary "使用者確認成功門檻" --rationale "原始訊息明示" --status accepted --source-id "USER-MSG-001" --relevant-dimension "ACCEPTANCE_AND_SUCCESS=true" --affected-id "GOAL-001"
Sync-Revision
~~~

逐一分類 `CURRENT_RESEARCH`、`EXISTING_SYSTEM`、`HAS_UI`、`HAS_DATA`、`HAS_API`、`SENSITIVE`、`HIGH_SCALE`、`NEEDS_SCHEDULE` 與三個 `LOOP_*`。`NEEDS_LOOP` 由三個 Loop 條件至少兩項 true 衍生，未知不算 true；`HIGH_RISK` 由 risk_level 衍生，不用任意 basis 強改。

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" route --state $STATE --expect-revision $REV --name HAS_UI --value false --reason "只有逐行 CLI" --basis-id "FACT-NNN"
Sync-Revision
~~~

十個完整性 answer 都必須引用精確 `DIMENSION=true` 的 basis：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" answer --state $STATE --expect-revision $REV --name ACCEPTANCE_AND_SUCCESS --value true --basis-id "UDEC-NNN" --note "數值門檻與驗收者已確認"
Sync-Revision
~~~

十個維度都由可追溯至 `USER-*`／`CONV-*` 的 accepted UDEC 支持為 true、blocking gap 歸零，且 ROLE-02 的任務架構與需求契約 WU 有不同角色記錄的 passed VER 後，G2 必須同時引用兩者：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" gate --state $STATE --expect-revision $REV --id G2 --status passed --evidence "需求維度與阻塞缺口已封閉" --basis-id "WU-NNN" --basis-id "VER-NNNN"
Sync-Revision
~~~

## Online 與 offline 研究

Online 模式先查官方來源，再記 EVD；同一 `SRC-NNN` 最終也要出現在規格第 25 章。

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" evidence --state $STATE --expect-revision $REV --source-id "SRC-001" --claim "官方規格支持 ADR-001 的契約能力" --url "https://example.org/official" --authority official_source --official-domain "example.org" --checked-at "YYYY-MM-DD" --version "VERSION" --limitation "只支持此主張" --affected-id "ADR-001" --relevant-flag "CURRENT_RESEARCH=true"
Sync-Revision
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" route --state $STATE --expect-revision $REV --name CURRENT_RESEARCH --value true --reason "本次已查官方來源" --basis-id "EVD-NNNN"
Sync-Revision
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" gate --state $STATE --expect-revision $REV --id G1 --status passed --evidence "本次研究完成" --basis-id "EVD-NNNN"
Sync-Revision
~~~

Offline 只能由真實 user UDEC 支持 `CURRENT_RESEARCH=false`；high／critical 不得 ready。規格使用 `research_as_of=not-current`，且有開工前阻塞重驗。

## WU 與三種 VER

先建立工作，再驗證，再標 completed。EVD 可以作 input evidence，但不能取代 VER。

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" work-unit add --state $STATE --expect-revision $REV --role ROLE-02 --objective "建立任務架構與需求契約" --affected-id "GOAL-001"
Sync-Revision
~~~

`command` 保存真實命令與 exit code：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" verification --state $STATE --expect-revision $REV --work-unit "WU-NNN" --kind command --command "實際執行的檢查命令" --exit-code 0 --summary "命令通過且輸出符合門檻" --affected-id "GOAL-001"
Sync-Revision
~~~

`inspection` 用於內容／架構走查，必須由不同於 WU owner 的 ROLE 記錄：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" verification --state $STATE --actor ROLE-10 --expect-revision $REV --work-unit "WU-NNN" --kind inspection --result passed --summary "逐項核對需求契約、使用者 authority 與完整性矩陣，無阻塞缺口" --affected-id "GOAL-001"
Sync-Revision
~~~

inspection 必須明示 `--result passed|failed`，不得把 finding 隱藏在成功摘要。`manual` 只供真實使用者簽署：使用 `--actor user --manual-accepted`，不可讓代理代簽。VER 成功後：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" work-unit update --state $STATE --expect-revision $REV --id "WU-NNN" --status completed
Sync-Revision
~~~

## ADR、trace 與條件角色

Accepted ADR 保存候選、後果、推翻條件與 SRC：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" decision --state $STATE --expect-revision $REV --summary "採用模組化架構" --rationale "符合限制且最低複雜度" --status accepted --source-id "SRC-001" --alternative "替代方案與未選原因" --consequence "主要取捨" --revisit-when "推翻條件" --affected-id "ADR-001"
Sync-Revision
~~~

ROLE-06 的競案 WU 完成後，online G3 同時引用該 WU、其 passed VER、accepted ADR 與直接支持選型的 current EVD；offline 則以核准離線模式的 UDEC 取代 EVD：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" gate --state $STATE --expect-revision $REV --id G3 --status passed --evidence "競案、選型、後果與推翻條件均已驗證" --basis-id "WU-NNN" --basis-id "VER-NNNN" --basis-id "ADR-NNN" --basis-id "EVD-NNNN"
Sync-Revision
~~~

G4 最低角色為 ROLE-05（按領域、資料、API、安全、UI、維運等需要可建立多個透鏡 WU）與 ROLE-10（證據驗收／測試設計）；`NEEDS_SCHEDULE` 或 `NEEDS_LOOP` 另要求 ROLE-03。每個被要求的 WU 與其 passed VER 都放進 gate basis；其他角色成果可加入，但不能取代最低角色。

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" trace --state $STATE --expect-revision $REV --goals 1 --requirements 1 --tests 1 --slices 1 --fully-traced true --evidence "validator 與人工反向追溯均無孤兒"
Sync-Revision
~~~

G4 逐一加入 ROLE-05、ROLE-10 與條件 ROLE-03 的 completed WU 及各自 passed VER；下例只展示最低兩組，若路由要求 ROLE-03，必須依同一形式追加，不能借用其他角色證據：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" gate --state $STATE --expect-revision $REV --id G4 --status passed --evidence "模型、條件角色與雙向追溯均已驗證" --basis-id "WU-101" --basis-id "VER-0101" --basis-id "WU-102" --basis-id "VER-0102"
Sync-Revision
~~~

## Findings 與 G5

每個 finding 至少有 severity、affected IDs、理由、required change 與 verification。Resolved finding 的 WU／VER 都直接包含 FND 與相交 affected IDs，`--verified-change` 必須等於原 required change。Medium 若不修正，只能由 user UDEC 加控制與未到期期限接受；High／Critical 不可 accept-risk。

ROLE-08 的獨立紅隊審查 WU 完成且所有 Medium 以上 finding 合法處置後，G5 同時引用審查 WU 與其 VER。

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" gate --state $STATE --expect-revision $REV --id G5 --status passed --evidence "獨立反方審查完成且所有 Medium+ finding 已修正或依法接受" --basis-id "WU-NNN" --basis-id "VER-NNNN" --basis-id "FND-NNNN"
Sync-Revision
~~~

若審查沒有 finding，就不要虛構 FND；只引用 ROLE-08 WU 與其 passed VER。若有 finding，先保留 failed VER、建立 FND、由修正 WU 產生直接 passed VER 並 resolve，再通過 G5。

## Checkpoint、scope 變更與 ready

階段切換或即將中斷立即 checkpoint：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" checkpoint --state $STATE --expect-revision $REV --stage modeling --next-action "執行 WU-NNN 的逐 ID 契約" --draft ".spec-work/draft/PROGRAM_SPEC.md" --note "已完成前置 gate"
Sync-Revision
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" resume --state $STATE
~~~

方向改變只能用 `reopen-scope`；列出最早受影響 WU，工具會沿 DAG 失效下游 VER，並重開相關 finding。

最終切到 validation，把唯一草稿放入固定 release 目錄。Online 先用 `--strict-current` 執行 validator；offline 不可加。最後執行：

~~~powershell
python -B -X utf8 "$env:SKILL_ROOT/scripts/state_manager.py" ready --state $STATE --expect-revision $REV --spec ".spec-work/release/PROGRAM_SPEC.md" --release-dir ".spec-work/release" --max-age-days 0
Sync-Revision
~~~

POSIX shell 使用同一參數契約：

~~~sh
"$PYTHON" -B -X utf8 "$SKILL_ROOT/scripts/state_manager.py" ready --state "$STATE" --expect-revision "$REV" --spec ".spec-work/release/PROGRAM_SPEC.md" --release-dir ".spec-work/release" --max-age-days 0
~~~

ready 拒絕 symlink／junction／reparse／mount ancestor 與多重硬連結，並使用 release journal、前一版狀態／輸出備份、原子替換與發布後五方 SHA-256 比對。狀態提交、輸出替換或發布後驗證失敗會回滾；程序中斷時，下次 `show`／`resume`／mutation 會先調和未完成 journal。ready 失敗時依 errors 修正同一 staged 規格或狀態契約；不可手改 status、跳過 G0–G5、複製驗證後內容，或加入第二公開檔。
