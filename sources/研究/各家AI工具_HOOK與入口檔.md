# 各家 AI 寫程式工具:HOOK(自動執行專案腳本)與入口指示檔

- 查詢日期:**2026-11-19**(全部來源都是這一天當場抓官方文件 / 官方倉庫)
- 目的:做一個不綁任何一家工具的強制層 —— 同一支零依賴 Node 腳本,每家工具一個轉接器
- 標記規則
  - **已證實** = 2026-11-19 在官方文件上讀到(不是在本機實跑過)
  - **未證實** = 官方文件沒寫、互相矛盾、或只有第三方 / 未合併的 PR 提到;後面會寫矛盾點
  - 範例標「官方原樣」= 直接從官方頁面原文複製;標「依官方欄位組合」= 欄位名、事件名都查過,但整段是我組的,還沒實機跑
- 查詢工具的限制:抓網頁的工具對部分頁面只回摘要,長 JSON 範例不一定逐字;所以凡是「依官方欄位組合」的設定檔,上線前請用各家工具的 `/hooks` 指令或「把 stdin 整包寫到檔案」的診斷模式實測一次

---

## 0. 先看這幾件 2026 年的大變動(會直接影響轉接器要做幾個)

| 變動 | 內容 | 來源 |
|---|---|---|
| Windsurf 改名 | 2026-06-02 起 Windsurf 編輯器變成 **Devin Desktop**;舊代理 Cascade 是「legacy」,Devin Desktop 不再開新的 Cascade 對話;新對話用 **Devin Local**(跟 Devin CLI 同一套底層)。hooks 設定檔變成 `.devin/hooks.v1.json`,格式是 Claude Code 那一套 | https://docs.devin.ai/desktop/devin-desktop-faq.md 、 https://docs.devin.ai/desktop/cascade.md 、 https://docs.devin.ai/desktop/cascade/hooks |
| Gemini CLI 被取代 | 官方頁首公告:「Unpaid tier and Google One users: Gemini CLI was replaced by Antigravity CLI on June 18th, 2026.」新工具指令是 `agy`,hooks 設定檔、事件名、stdin 欄位**全部不一樣** | https://geminicli.com/docs/hooks/ 、 https://antigravity.google/docs/hooks |
| Roo Code 關閉 | 官方文件首頁:「The Roo Code Extension was shut down on May 15th.」(頁面最後更新 2026-05-15);推薦改用社群分支 ZooCode 或 Cline | https://roocodeinc.github.io/Roo-Code/ (docs.roocode.com 轉址到這裡) |
| Cline 文件改版 | 官方 Hooks 頁現在只剩一句「See details under SDK Plugins」;外掛(plugins)只適用 Cline SDK / CLI / Kanban,「not applicable on VSCode and JetBrains Extension for now」。舊的腳本檔 hooks 還在不在,官方已發布文件沒寫 | https://docs.cline.bot/customization/hooks.md 、 https://docs.cline.bot/customization/plugins.md |
| opencode 外掛 API 換代 | 目前官方文件是 V2 外掛 API(`Plugin.define({ id, setup(ctx) })`);V1 的 `tool.execute.before` 寫法在 V2 **不會執行** | https://opencode.ai/docs/build/plugins/migrate-v1 |
| VS Code 的 hooks | 還在 Preview;現在用「Copilot harness」(跟 Copilot CLI 同一種格式 `.github/hooks/*.json`);舊的「Local harness」已棄用,2027 年 2 月移除 | https://code.visualstudio.com/docs/copilot/customization/hooks |
| Claude Code 會直接讀 AGENTS.md | v2.1.277 起,專案沒有 CLAUDE.md 時直接讀 AGENTS.md | https://code.claude.com/docs/en/memory.md |

---

## 1. 總表

格子只用三種:**有(已證實)/ 沒有 / 未證實**。括號是補充。

| 工具 | 改檔前能擋 | 指令前能擋 | 對話開始能加內容 | 回合結束能擋 | 讀 AGENTS.md | 有子代理 |
|---|---|---|---|---|---|---|
| Claude Code | 有(已證實) | 有(已證實) | 有(已證實) | 有(已證實) | 有(已證實)(v2.1.277+,且專案沒有 CLAUDE.md 時;有 CLAUDE.md 就要寫 `@AGENTS.md`) | 有(已證實) |
| OpenAI Codex CLI | 有(已證實)(`apply_patch` 也對應 `Edit` / `Write`) | 有(已證實) | 有(已證實) | 有(已證實)(`Stop` 的 block = 叫它繼續做) | 有(已證實)(原生) | 有(已證實) |
| Cursor(編輯器) | 有(已證實)(`preToolUse` + matcher `Write`) | 有(已證實)(`beforeShellExecution`) | 有(已證實)(`additional_context`) | 有(已證實)(不是「擋」,是 `followup_message` 自動再送一輪) | 有(已證實) | 有(已證實) |
| Cursor CLI(`agent`) | 未證實(更新紀錄有寫 CLI 支援 hooks,但沒逐一列出事件) | 有(已證實)(更新紀錄提到 `beforeShellExecution`) | 未證實 | 未證實 | 有(已證實) | 有(已證實) |
| Gemini CLI | 有(已證實)(`BeforeTool`) | 有(已證實) | 有(已證實) | 有(已證實)(`AfterAgent` deny = 強制重做) | 未證實自動讀;要設 `context.fileName`(已證實) | 有(已證實) |
| Antigravity CLI / IDE / App | 有(已證實)(用 JSON `decision`;結束代碼的意義未證實) | 有(已證實) | 有(已證實)(`injectSteps`) | 有(已證實)(`Stop` 回 `decision: "continue"`) | 有(已證實)(原生) | 有(已證實) |
| GitHub Copilot CLI | 有(已證實) | 有(已證實) | 有(已證實) | 有(已證實)(`agentStop`) | 有(已證實) | 有(已證實) |
| GitHub Copilot cloud agent(原 coding agent) | 有(已證實) | 有(已證實) | 有(已證實)(每個工作一次) | 有(已證實) | 有(已證實) | 未證實(hooks 表說 `subagentStart` 會觸發,速查表卻寫 GitHub.com 不支援子代理) |
| VS Code agent mode(Copilot harness,Preview) | 有(已證實) | 有(已證實) | 有(已證實) | 有(已證實) | 有(已證實) | 有(已證實) |
| Devin Desktop / Devin CLI(原 Windsurf) | 有(已證實) | 有(已證實) | 有(已證實) | 有(已證實)(文件只給範例,沒明講效果) | 有(已證實)(官方推薦) | 有(已證實) |
| Windsurf 舊 Cascade | 未證實(舊 hooks 頁已轉址,現行文件只剩 `post_setup_worktree`) | 未證實 | 未證實 | 未證實 | 未證實 | 未證實 |
| Cline CLI / SDK(外掛) | 有(已證實)(`beforeTool` 回 `{ skip: true, reason }`) | 有(已證實) | 有(已證實)(`beforeRun` 的 `appendContext`) | 未證實 | 有(已證實) | 有(已證實)(CLI、Desktop) |
| Cline VS Code / JetBrains 擴充 | 未證實(官方已發布文件沒寫;未合併的文件 PR 說還讀 `.clinerules/hooks/`) | 未證實 | 未證實 | 未證實 | 有(已證實) | 沒有(官方:擴充不使用子代理) |
| Roo Code | 沒有(2026-05-15 已停止服務) | 沒有 | 沒有 | 沒有 | 沒有 | 沒有 |
| opencode(V2) | 有(已證實)(`permission` 的 `evaluate` hook 設 `effect = "deny"`) | 有(已證實)(同上) | 有(已證實)(`session` 的 `context` hook 每次送模型前加 system;沒有「對話開始」事件) | 未證實 | 有(已證實)(原生) | 有(已證實) |
| Aider | 沒有 | 沒有 | 沒有(只能用 `read:` 把檔案固定帶進去) | 沒有 | 沒有(要自己設 `read: AGENTS.md`) | 沒有 |
| Kiro(IDE + CLI) | 有(已證實) | 有(已證實) | 有(已證實)(Session Start 的 stdout) | 未證實 | 有(已證實) | 有(已證實) |
| Amp | 有(已證實)(外掛 `tool.call` 回 `reject-and-continue`) | 有(已證實) | 有(已證實)(`agent.start` 回 `message`) | 有(已證實)(`agent.end` 回 `continue`) | 有(已證實)(原生) | 有(已證實) |
| Qwen Code | 有(已證實) | 有(已證實) | 未證實 | 有(已證實)(`Stop` 可回 `decision`) | 未證實 | 有(已證實) |
| Kilo Code | 有(已證實)(外掛 `tool.execute.before` 丟 Error) | 有(已證實) | 有(已證實)(`experimental.chat.system.transform`,實驗性) | 未證實 | 有(已證實) | 有(已證實)(文件有 Custom Subagents 頁) |
| Factory Droid | 有(已證實) | 有(已證實) | 有(已證實) | 有(已證實) | 有(已證實) | 未證實(工具清單有 `Task`,沒查到子代理說明頁) |
| Augment Auggie CLI | 有(已證實) | 有(已證實) | 沒有(官方:SessionStart 的輸出不加進上下文) | 沒有(`Stop` 在背景跑,不能擋) | 有(已證實) | 未證實 |
| Crush(Charm) | 有(已證實) | 有(已證實) | 未證實 | 未證實 | 未證實 | 未證實 |

---

## 2. 給轉接器設計的重點(從上面資料整理出來的)

### 2.1 四個家族

| 家族 | 工具 | 轉接器做法 |
|---|---|---|
| A. Claude Code 格式(stdin JSON、`hook_event_name`、結束代碼 2 = 擋、`hookSpecificOutput`) | Claude Code、Codex CLI、Devin Desktop / CLI、Qwen Code、Factory Droid、Crush(設定檔是扁平的,但 stdin / 輸出相容) | 一個轉接器幾乎通吃,只差設定檔位置、工具名稱、專案根目錄變數 |
| B. 自己的格式,但一樣是「跑指令 + stdin JSON」 | Cursor、Copilot(CLI / cloud agent / VS Code)、Gemini CLI、Antigravity、Kiro、Auggie | 每家一個轉接器,把欄位名轉成共用格式 |
| C. 只能寫行程內外掛(TypeScript / JavaScript),沒有「跑指令」的 hook | opencode、Kilo Code、Amp、Cline CLI / SDK | 每家一個很薄的外掛檔,裡面去叫同一支 Node 腳本(或直接 import 共用邏輯) |
| D. 沒有 hooks | Aider、Roo Code(已停)、Cline 擴充(未證實) | 只能靠 git pre-commit、CI、和指示檔 |

### 2.2 最大公約數

- **擋的方式**:「結束代碼 2 + 把原因寫到 stderr」是最多家都認的寫法 —— Claude Code、Codex、Cursor、Gemini CLI、Copilot(`preToolUse`)、Devin、Qwen、Factory、Crush、Auggie(`PreToolUse`)都已證實;Kiro 是「任何非 0」都擋;**Antigravity 文件沒寫結束代碼的意義**,要用 stdout 的 `{"decision":"deny"}`。
- **stdout 一定要乾淨**:Gemini CLI(「must not print any plain text to stdout other than the final JSON」)、Copilot(多餘文字會讓回應失效)、Codex 的 `Stop` / `SubagentStop`(結束代碼 0 時 stdout 一定要是 JSON)。除錯訊息一律寫 stderr。
- **失敗時預設是放行(fail-open)**:腳本當掉、逾時、結束代碼 1,多數工具照樣執行動作。要「失敗就擋」:Claude Code 加 `"onFailure": "block"`(v2.1.295+)、Cursor 加 `"failClosed": true`、Factory 加 `"onFailure": "block"`;Copilot 的 `preToolUse` 非 0 本來就擋,但**逾時還是放行**。
- **逾時單位不一樣**:秒 = Claude Code、Codex、Cursor、Copilot(`timeoutSec`)、Devin、Antigravity、Kiro、Factory、Qwen;**毫秒** = Gemini CLI、Auggie。
- **專案根目錄**:見 2.4。Codex 沒有變數,官方範例用 `$(git rev-parse --show-toplevel)`。
- **重複觸發的坑**:Cursor、Devin、VS Code / Copilot 都會**順便讀 `.claude/settings.json` 的 hooks**(Cursor 和 Devin 是預設開)。如果同一個專案同時放了 `.claude/settings.json` 和 `.cursor/hooks.json`,同一個動作會被叫兩次,而且第二次拿到的 stdin 可能是另一家的形狀(Cursor 論壇有人回報:匯入的 Claude Code hooks 拿到 Cursor 形狀的 payload,gate 直接放行)。腳本要能認出「這次是誰叫我」並且同一個動作只算一次。
- **真正的 stdin 形狀要實測**:好幾家文件自己都說工具名稱和欄位會變(Devin 文件直接建議「先掛一個暫時的 PostToolUse hook 把 stdin 記下來」)。轉接器建議內建一個「把 stdin 原樣寫到檔案」的診斷模式。

### 2.3 欄位對照(只列已在官方文件看到的)

| 工具 | session 識別碼 | 工作目錄 | 工具名稱 | 改檔工具的檔案路徑 | 終端機指令 | 使用者訊息 |
|---|---|---|---|---|---|---|
| Claude Code | `session_id` | `cwd` | `tool_name` | `tool_input.file_path`(Write / Edit / Read,一定是絕對路徑) | `tool_input.command`(Bash / PowerShell) | `prompt` |
| Codex CLI | `session_id`(另有 `turn_id`) | `cwd` | `tool_name` | 未證實(官方只說 `apply_patch` 用 `tool_input.command`,沒說裡面是不是整段 patch 文字) | `tool_input.command` | `prompt` |
| Cursor | `conversation_id`(`sessionStart` 另有 `session_id`) | `cwd`(`preToolUse`、`beforeShellExecution`);另有 `workspace_roots` | `tool_name` | `afterFileEdit` / `beforeReadFile` 是頂層 `file_path`;`preToolUse` 的 `tool_input` 欄位未證實 | `beforeShellExecution` 是頂層 `command` | `beforeSubmitPrompt` 的 `prompt` |
| Gemini CLI | `session_id` | `cwd` | `tool_name` | 未證實(`tool_input` 裡的欄位這次查的頁面沒列) | 未證實 | `prompt`(`BeforeAgent`) |
| Antigravity | `conversationId` | 沒有頂層 cwd;用 `workspacePaths` | `toolCall.name` | `toolCall.args.TargetFile`(`write_to_file`) | `toolCall.args.CommandLine`、`toolCall.args.Cwd`(`run_command`) | `lastUserInput` |
| Copilot(camelCase 事件名) | `sessionId` | `cwd` | `toolName` | 未證實(`toolArgs` 內容沒列;官方 `modifiedArgs` 範例用 `path`) | 未證實 | `prompt` |
| Copilot(PascalCase 事件名) | `session_id` | `cwd` | `tool_name` | 未證實(`tool_input`) | 未證實 | `prompt` |
| Devin Desktop / CLI | `session_id`(另有每輪的 `prompt_id`) | 未證實(文件沒列 `cwd`) | `tool_name` | 未證實 | `tool_input.command`(`exec`) | `prompt` |
| Kiro | `session_id` | `cwd` | `tool_name` | 未證實(`tool_input`) | 未證實 | 環境變數 `USER_PROMPT` |
| Qwen Code | `session_id` | `cwd` | `tool_name` | 未證實(`tool_input`) | 未證實 | `prompt` |
| Factory Droid | `session_id` | `cwd` | `tool_name` | `tool_input.file_path`(`Create` / `Edit`) | `tool_input.command`(`Execute`) | `prompt` |
| Auggie | `conversation_id` | `cwd`;另有 `workspace_roots` | `tool_name` | `PostToolUse` 的 `file_changes[].path`;`PreToolUse` 的 `tool_input` 欄位未證實 | 未證實 | `user_prompt` |
| Crush | `session_id` | `cwd` | `tool_name` | 環境變數 `CRUSH_TOOL_INPUT_FILE_PATH` | 環境變數 `CRUSH_TOOL_INPUT_COMMAND` | 沒有對應事件 |

### 2.4 工具名稱、專案根目錄變數

| 工具 | 改檔工具 | 終端機工具 | 讀檔工具 | 專案根目錄變數 |
|---|---|---|---|---|
| Claude Code | `Edit`、`Write`、`NotebookEdit` | `Bash`、`PowerShell` | `Read`(另有 `Glob`、`Grep`) | `CLAUDE_PROJECT_DIR` |
| Codex CLI | `apply_patch`(matcher 也可寫 `Edit`、`Write`) | `Bash`(`exec_command` 也算 `Bash`) | 未證實 | 沒有;官方範例用 `$(git rev-parse --show-toplevel)` |
| Cursor | `Write`(matcher;Claude 的 `Edit` 也對應到 `Write`)、`Delete` | `Shell` | `Read`(另有 `Grep`) | `CURSOR_PROJECT_DIR`,別名 `CLAUDE_PROJECT_DIR` |
| Gemini CLI | 未證實 | `run_shell_command` | `read_file` | `GEMINI_PROJECT_DIR`,別名 `CLAUDE_PROJECT_DIR`;另有 `GEMINI_CWD`、`GEMINI_SESSION_ID` |
| Antigravity | `write_to_file`、`replace_file_content`、`multi_replace_file_content` | `run_command` | `view_file`、`list_dir`、`find_by_name` | 未證實(文件沒列環境變數) |
| Copilot | `edit`、`create` | `bash`、`powershell`(cloud agent 沒有 `powershell`) | `view`(另有 `glob`、`grep`) | 未證實(hook 可設 `cwd`、`env`) |
| Devin Desktop / CLI | `write`、`edit`、`apply_patch`、`notebook_edit` | `exec` | `read`(另有 `grep`、`glob`) | `DEVIN_PROJECT_DIR` |
| Kiro | 分類標籤 `write` | 分類標籤 `shell` | 分類標籤 `read`(內建工具 ID 例:`read_file`) | 未證實(指令在專案根目錄執行) |
| Qwen Code | `write_file`(其他未證實;也接受 `Write` 等 Claude 名稱) | `run_shell_command`(也接受 `Bash`) | `read_file`(也接受 `Read`) | `QWEN_PROJECT_DIR`,別名 `CLAUDE_PROJECT_DIR`、`GEMINI_PROJECT_DIR` |
| Factory Droid | `Edit`、`Create`、`ApplyPatch`(`Write` 是 `Create` 的別名) | `Execute`(`Bash` 是別名) | `Read` | `FACTORY_PROJECT_DIR`,別名 `DROID_PROJECT_DIR`、`CLAUDE_PROJECT_DIR`(是 Droid 的工作目錄,不一定是倉庫根) |
| Auggie | `edit`、`write` | `bash` | `read` | `AUGMENT_PROJECT_DIR` |
| Crush | `edit`、`write`、`multiedit` | `bash` | `view` | `CRUSH_PROJECT_DIR`,別名 `CLAUDE_PROJECT_DIR` |
| opencode V2(權限 action) | `edit`(涵蓋 edit、write、patch) | `shell` | `read` | 外掛裡用 `ctx.location.directory`、`ctx.location.project.directory` |
| Kilo Code(外掛) | `write`(其他未證實) | `bash` | `read` | 外掛參數 `directory`、`worktree` |
| Amp(外掛) | `edit_file`、`create_file`、`apply_patch` | `Bash`(用 `amp.helpers.shellCommandFromToolCall(event)` 判斷) | 未證實 | 未證實 |

---

## 3. Claude Code(Anthropic)

來源(2026-11-19):https://code.claude.com/docs/en/hooks.md 、 https://code.claude.com/docs/en/memory.md 、 https://code.claude.com/docs/en/sub-agents.md

### A. 設定檔

- 專案:`.claude/settings.json`(可提交)、`.claude/settings.local.json`(不提交)
- 使用者:`~/.claude/settings.json`;另有組織管理設定、外掛的 `hooks/hooks.json`、技能 / 子代理的 frontmatter

依官方欄位組合(用官方說的「exec 形式」:有 `args` 就不經過 shell,路徑不用加引號,空白和中文也沒問題):

```json
{
  "hooks": {
    "SessionStart": [
      { "matcher": "startup|resume|clear|compact",
        "hooks": [ { "type": "command", "command": "node", "args": ["${CLAUDE_PROJECT_DIR}/scripts/gate.mjs", "claude", "session-start"], "timeout": 30 } ] }
    ],
    "UserPromptSubmit": [
      { "hooks": [ { "type": "command", "command": "node", "args": ["${CLAUDE_PROJECT_DIR}/scripts/gate.mjs", "claude", "prompt"] } ] }
    ],
    "PreToolUse": [
      { "matcher": "Edit|Write|NotebookEdit",
        "hooks": [ { "type": "command", "command": "node", "args": ["${CLAUDE_PROJECT_DIR}/scripts/gate.mjs", "claude", "pre-edit"], "onFailure": "block" } ] },
      { "matcher": "Bash|PowerShell",
        "hooks": [ { "type": "command", "command": "node", "args": ["${CLAUDE_PROJECT_DIR}/scripts/gate.mjs", "claude", "pre-command"], "onFailure": "block" } ] }
    ],
    "PostToolUse": [
      { "matcher": "Edit|Write|NotebookEdit",
        "hooks": [ { "type": "command", "command": "node", "args": ["${CLAUDE_PROJECT_DIR}/scripts/gate.mjs", "claude", "post-edit"] } ] }
    ],
    "Stop": [
      { "hooks": [ { "type": "command", "command": "node", "args": ["${CLAUDE_PROJECT_DIR}/scripts/gate.mjs", "claude", "stop"] } ] }
    ],
    "PreCompact": [
      { "matcher": "manual|auto",
        "hooks": [ { "type": "command", "command": "node", "args": ["${CLAUDE_PROJECT_DIR}/scripts/gate.mjs", "claude", "pre-compact"] } ] }
    ]
  }
}
```

官方原樣(shell 形式的寫法):

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Write|Edit",
        "hooks": [
          {
            "type": "command",
            "command": "${CLAUDE_PROJECT_DIR}/.claude/hooks/run-tests-async.sh",
            "args": [],
            "async": true
          }
        ]
      }
    ]
  }
}
```

### B. 事件(挑跟強制層有關的;完整清單有 30 多個)

| 事件 | 什麼時候 | 能不能擋 | 怎麼擋 |
|---|---|---|---|
| `SessionStart` | 對話開始或接續;matcher:`startup`、`resume`、`clear`、`compact`、`fork` | 不能 | — |
| `UserPromptSubmit` | 使用者送出訊息、Claude 處理之前 | 能 | 結束代碼 2,或 `{"decision":"block","reason":"…"}` |
| `PreToolUse` | 工具執行前 | 能 | 結束代碼 2,或 `hookSpecificOutput.permissionDecision: "deny"`(可選值 `allow` / `deny` / `ask` / `defer`) |
| `PostToolUse` | 工具成功之後 | 不能撤銷;`decision: "block"` 是把 `reason` 回給 Claude | — |
| `Stop` | Claude 回完話(使用者中斷不觸發;API 錯誤改觸發 `StopFailure`) | 能(= 不讓它停) | 結束代碼 2,或 `{"decision":"block","reason":"…"}`;連續 8 次後會被強制結束 |
| `SubagentStop` | 子代理做完 | 能 | 同 `Stop` |
| `PreCompact` | 壓縮前;matcher:`manual`、`auto` | 能 | 結束代碼 2,或 `{"decision":"block"}` |
| `PostCompact`、`SessionEnd`、`Notification`、`SubagentStart`、`InstructionsLoaded` | — | 不能 | — |

結束代碼:0 = 成功(stdout 是單一 JSON 物件就當 JSON 解讀,不然當純文字);2 = 擋(stderr 是原因);其他 = 不擋的錯誤,動作照做。官方原話:「If your hook is meant to enforce a policy, use `exit 2`.」

官方原樣(`PreToolUse` 擋下):

```json
{
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "deny",
    "permissionDecisionReason": "Destructive command blocked by hook"
  }
}
```

官方原樣(`Stop` 不讓它停):

```json
{
  "decision": "block",
  "reason": "Must be provided when Claude is blocked from stopping"
}
```

### C. stdin

共用欄位:`session_id`、`prompt_id`、`transcript_path`、`cwd`、`scratchpad_dir`、`permission_mode`、`effort`、`hook_event_name`;在子代理裡多 `agent_id`、`agent_type`。

官方原樣(`PreToolUse`,Bash):

```json
{
  "session_id": "abc123",
  "prompt_id": "550e8400-e29b-41d4-a716-446655440000",
  "transcript_path": "/home/user/.claude/projects/.../transcript.jsonl",
  "cwd": "/home/user/my-project",
  "scratchpad_dir": "/tmp/claude-1000/-home-user-my-project/abc123/scratchpad",
  "permission_mode": "default",
  "hook_event_name": "PreToolUse",
  "tool_name": "Bash",
  "tool_input": {
    "command": "npm test",
    "description": "Run test suite",
    "timeout": 120000,
    "run_in_background": false
  },
  "tool_use_id": "toolu_01ABC123..."
}
```

- `Write`:`tool_input.file_path`、`content`;`Edit`:`file_path`、`old_string`、`new_string`、`replace_all`;`Read`:`file_path`、`offset`、`limit`。官方:Write、Edit、Read 的路徑一定是絕對路徑
- `Bash` / `PowerShell`:`tool_input.command`
- `UserPromptSubmit`:`prompt`
- `SessionStart`:`source`、`model`
- `Stop`:`stop_hook_active`(已經因為 stop hook 在續跑時是 `true`,要檢查避免無限迴圈)、`last_assistant_message`、`background_tasks`、`session_crons`
- `PreCompact`:`trigger`、`custom_instructions`

### D. 把文字加進上下文

- `SessionStart`、`UserPromptSubmit`:結束代碼 0 時,**純文字 stdout 直接加進上下文**;也可以回 `hookSpecificOutput.additionalContext`
- 任何事件都能回 `hookSpecificOutput.additionalContext`(上限 10,000 字元)
- `PreCompact`:結束代碼 0 的 stdout 會變成「壓縮摘要要注意什麼」的指示

官方原樣:

```json
{
  "hookSpecificOutput": {
    "hookEventName": "SessionStart",
    "additionalContext": "Current branch: feat/auth-refactor\nUncommitted changes: src/auth.ts, src/login.tsx\nActive issue: #4211 Migrate to OAuth2",
    "sessionTitle": "auth-refactor"
  }
}
```

### E. 指令寫法

- 可以直接寫 `node <路徑>`。兩種形式:
  - **exec 形式**(有 `args`):不經過 shell,參數原樣傳,路徑不用引號。Windows 上執行檔要是真的 `.exe`(`node` 可以;`npm`、`npx` 這類 `.cmd` 不行)
  - **shell 形式**(沒有 `args`):交給 `sh -c` / Git Bash / PowerShell;路徑變數要用雙引號包,例:`"command": "node \"${CLAUDE_PROJECT_DIR}\"/scripts/format.js --fix"`
- 專案根目錄:`CLAUDE_PROJECT_DIR`(設定檔裡寫 `${CLAUDE_PROJECT_DIR}`)
- Windows:`shell` 欄位可選 `"bash"`(預設)或 `"powershell"`;沒裝 Git Bash 時預設 PowerShell。沒 Git Bash 又用 shell 形式,`PreToolUse` hook 失敗可能把工具擋住。PowerShell 裡 `${CLAUDE_PROJECT_DIR}` 會被改寫成 `${env:CLAUDE_PROJECT_DIR}`,只在雙引號字串裡有效
- 逾時:`timeout` 單位秒;`command` 預設 600 秒,`UserPromptSubmit` 上預設 30 秒,`SessionEnd` 全部共用 1.5 秒。逾時不會擋 `PreToolUse`,除非設 `"onFailure": "block"`(v2.1.295+)
- 信任:互動模式要先接受該資料夾的「workspace trust」對話框,之前任何設定檔的 hooks 都不跑;`-p` 或 SDK 模式**不問、直接當作信任**。關掉全部:`"disableAllHooks": true`

### F. 版本

文件沒寫 hooks 從哪一版開始、也沒標實驗;個別欄位有版本:`onFailure` 要 v2.1.295+。

### G. 指示檔

- 自動讀:`./CLAUDE.md` 或 `./.claude/CLAUDE.md`、`CLAUDE.local.md`、`.claude/rules/*.md`、`~/.claude/CLAUDE.md`
- **AGENTS.md**(v2.1.277+):預設「`claude-md-or-agents-md`」—— 工作目錄和上層都沒有 `CLAUDE.md` / `.claude/CLAUDE.md` / `CLAUDE.local.md` 時才讀 `AGENTS.md`(也讀 `.claude/AGENTS.md`)。設定「Project instructions」改成 `claude-md-and-agents-md` 就兩個都讀
- 專案已經有 CLAUDE.md 時:在 CLAUDE.md 裡寫一行 `@AGENTS.md`(官方說 Windows 不要用符號連結,用這個 import)。import 最多 4 層
- 注意:官方說「用 `SessionStart` hook 把 AGENTS.md 印出來」的舊做法現在要拿掉,不然會重複

### H. 子代理

- 叫 subagents;定義檔 `.claude/agents/*.md`(專案)、`~/.claude/agents/`(個人),YAML frontmatter:`name`、`description`、`tools`、`model`、`hooks`、`memory`、`background`、`isolation` 等
- 啟動:Claude 用 `Agent` 工具(v2.1.63 前叫 `Task`,舊名還能用);使用者可以直接講「用 code-reviewer 子代理…」、`@agent-<名字>`、`claude --agent <名字>`、`claude --agents '{…}'`
- 內建:`Explore`、`Plan`、`general-purpose`;可以背景跑;預設最多往下三層

### I. 本機長期記憶

- 自動記憶:`~/.claude/projects/<project>/memory/`,索引 `MEMORY.md`(每次對話載入前 200 行或 25KB)。`<project>` 從 git 倉庫算出來,同一個倉庫的 worktree 和子資料夾共用;不在 git 裡就用專案根目錄。可用 `autoMemoryDirectory` 改位置、`autoMemoryEnabled` 關掉
- 子代理記憶:`~/.claude/agent-memory/<agent-name>/`(user)、`.claude/agent-memory/<agent-name>/`(project)、`.claude/agent-memory-local/<agent-name>/`(local)

---

## 4. OpenAI Codex CLI

來源(2026-11-19):https://learn.chatgpt.com/docs/hooks.md (developers.openai.com/codex/hooks 會 308 轉到這裡)、 https://learn.chatgpt.com/docs/agent-configuration/agents-md.md 、 https://learn.chatgpt.com/docs/agent-configuration/subagents.md 、 https://learn.chatgpt.com/docs/customization/memories.md 、 https://learn.chatgpt.com/docs/config-file/config-advanced.md

### A. 設定檔

- 專案(要是「受信任的專案」才載入):`.codex/hooks.json`,或 `.codex/config.toml` 裡的 `[hooks]`
- 使用者:`$CODEX_HOME/hooks.json`(預設 `~/.codex/hooks.json`;Windows 是 `%USERPROFILE%\.codex\hooks.json`)
- 系統:`/etc/codex/hooks.json`;Windows `%ProgramData%\OpenAI\Codex\hooks.json`
- 同一層同時有 `hooks.json` 和 `[hooks]` 會兩個都載入並警告,官方建議一層只用一種

官方頁面範例(查詢工具轉述,欄位取自官方 PreToolUse 範例):

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "/usr/bin/python3 \"$(git rev-parse --show-toplevel)/.codex/hooks/pre_tool_use_policy.py\"",
            "timeout": 30,
            "statusMessage": "Checking Bash command"
          }
        ]
      }
    ]
  }
}
```

官方頁面範例(TOML 寫法):

```toml
[[hooks.PreToolUse]]
matcher = "^Bash$"

[[hooks.PreToolUse.hooks]]
type = "command"
command = '/usr/bin/python3 "$(git rev-parse --show-toplevel)/.codex/hooks/pre_tool_use_policy.py"'
timeout = 30
statusMessage = "Checking Bash command"
```

依官方欄位組合(強制層用):

```json
{
  "hooks": {
    "SessionStart": [ { "hooks": [ { "type": "command", "command": "node \"$(git rev-parse --show-toplevel)/scripts/gate.mjs\" codex session-start", "timeout": 30 } ] } ],
    "UserPromptSubmit": [ { "hooks": [ { "type": "command", "command": "node \"$(git rev-parse --show-toplevel)/scripts/gate.mjs\" codex prompt", "timeout": 30 } ] } ],
    "PreToolUse": [ { "matcher": "^(Bash|apply_patch)$", "hooks": [ { "type": "command", "command": "node \"$(git rev-parse --show-toplevel)/scripts/gate.mjs\" codex pre-tool", "timeout": 30 } ] } ],
    "PostToolUse": [ { "matcher": "^apply_patch$", "hooks": [ { "type": "command", "command": "node \"$(git rev-parse --show-toplevel)/scripts/gate.mjs\" codex post-edit", "timeout": 60 } ] } ],
    "Stop": [ { "hooks": [ { "type": "command", "command": "node \"$(git rev-parse --show-toplevel)/scripts/gate.mjs\" codex stop", "timeout": 60 } ] } ],
    "PreCompact": [ { "hooks": [ { "type": "command", "command": "node \"$(git rev-parse --show-toplevel)/scripts/gate.mjs\" codex pre-compact", "timeout": 30 } ] } ]
  }
}
```

### B. 事件

| 事件 | 什麼時候 | 能不能擋 | 怎麼擋 |
|---|---|---|---|
| `SessionStart` | 對話或子代理開始(`source`:startup、resume、clear、compact、fork) | 不能擋開始 | — |
| `UserPromptSubmit` | 訊息送出前 | 能 | `decision: "block"` 或結束代碼 2 |
| `PreToolUse` | 工具呼叫前 | 能 | `hookSpecificOutput.permissionDecision: "deny"`、舊寫法 `decision: "block"`、或結束代碼 2(`ask` 還不支援) |
| `PermissionRequest` | 跳核准提示前 | 能 | `hookSpecificOutput.decision.behavior`:`allow` / `deny` |
| `PostToolUse` | 工具有輸出之後 | 只能回饋 | `decision: "block"`、`continue: false`、或結束代碼 2(把工具結果換成回饋) |
| `PreCompact` / `PostCompact` | 壓縮前 / 後(`trigger`:manual、auto) | 能 | `continue: false` |
| `Stop` | 回合結束 | 能(= 叫它繼續) | `decision: "block"`(`reason` 變成新的續跑提示)或結束代碼 2 |
| `SubagentStart` / `SubagentStop` | 子代理開始 / 結束 | `SubagentStop` 能 | 同 `Stop` |
| `SessionEnd`、`Interrupt`、`PreModelRequest`、`PostModelRequest` | — | 不能 | — |

注意:`Stop`、`SubagentStop` 結束代碼 0 時 stdout **一定要是 JSON**,純文字無效。`PreToolUse`、`PermissionRequest` 不接受 `continue`、`stopReason`、`suppressOutput`(回了會讓那次 hook 失敗)。

沒被 `PreToolUse` 蓋到的:雲端工具(例 `WebSearch`)、`write_stdin`、「some specialized tool paths can opt out」。官方原話:工具 hooks 是「a useful guardrail, not a complete enforcement boundary」。

### C. stdin

- 共用:`session_id`、`transcript_path`、`cwd`、`hook_event_name`、`model`
- `PreToolUse`:`turn_id`、`tool_name`、`tool_use_id`、`tool_input`、`permission_mode`;`PostToolUse` 多 `tool_response`
- `UserPromptSubmit`:`turn_id`、`prompt`、`permission_mode`
- `SessionStart`:`source`、`permission_mode`
- `Stop`:`turn_id`、`stop_hook_active`、`last_assistant_message`、`permission_mode`
- `PreCompact`:`turn_id`、`trigger`
- 工具名稱(matcher 是正規表示式):終端機 = `Bash`(`exec_command` 也算);改檔 = `apply_patch`(也對應 `Edit`、`Write`);MCP = `mcp__server__tool`;`spawn_agent` 也對應 `Agent`
- `tool_input`:官方原話「`Bash` and `apply_patch` use `tool_input.command`」。**`apply_patch` 的 `command` 裡是不是整段 patch 文字、怎麼拿到檔案路徑:未證實**

### D. 加進上下文

- `SessionStart`、`UserPromptSubmit`:純文字 stdout 會「added as extra developer context」;或 `hookSpecificOutput.additionalContext`
- 超過約 2,500 token 的輸出會存檔並換成預覽(`additionalContextLimit` 可調)

### E. 指令寫法

- `command` 是 shell 指令字串,可以寫 `node …`。指令的工作目錄 = 對話的 `cwd`(可能是子資料夾),**沒有專案根目錄變數**;官方建議用 `$(git rev-parse --show-toplevel)`,不要寫相對路徑
- Windows:有 `commandWindows`(TOML 是 `command_windows`)可以另寫 Windows 專用指令。**Windows 上用哪個 shell 跑:未證實(官方頁沒寫)**
- 逾時:`timeout` 單位秒,預設 600;`SessionEnd`、`Interrupt` 預設 1 秒、最多 3 秒
- 信任:兩層 —— (1) 專案要受信任,`.codex/` 才載入;(2) 每個非管理的 hook 要先審過、信任才會跑,信任綁 hook 的雜湊,改了就要重審。CLI 用 `/hooks` 管理;`--dangerously-bypass-hook-trust` 可單次跳過

### F. 版本

官方頁沒寫版本,也沒標實驗;預設開啟。關掉:`config.toml` 的 `[features]` 設 `hooks = false`(舊名 `codex_hooks` 是棄用別名)。

### G. 指示檔

原生讀 `AGENTS.md`:先 `~/.codex/AGENTS.md`(或 `AGENTS.override.md`),再從專案根一路到目前資料夾,每層 `AGENTS.override.md` 優先於 `AGENTS.md`;合併上限 `project_doc_max_bytes`(預設 32 KiB);別的檔名用 `project_doc_fallback_filenames`。

### H. 子代理

- 叫 subagents,預設開啟(`[agents]` 的 `enabled`)
- 啟動:直接講「spawn two agents」「delegate this work in parallel」;CLI 用 `/subagents` 切換和查看
- 內建:`default`、`worker`、`explorer`;自訂放 `.codex/agents/`(專案)或 `~/.codex/agents/`,一個 TOML 一個代理,必填 `name`、`description`、`developer_instructions`

### I. 本機長期記憶

- 叫 memories,**預設關**;開:`[features]` 設 `memories = true`
- 位置:`$CODEX_HOME/memories_v2/`(新的 Codex home 預設),已經有 `$CODEX_HOME/memories/` 就繼續用舊的
- 是整台機器共用,文件沒寫按專案分

---

## 5. Cursor(編輯器 + Cursor CLI)

來源(2026-11-19):https://cursor.com/docs/hooks 、 https://cursor.com/docs/reference/third-party-hooks 、 https://cursor.com/docs/rules 、 https://cursor.com/docs/subagents 、 https://cursor.com/docs/cli/using 、 https://cursor.com/docs/cli/changelog

### A. 設定檔

- 專案:`<專案根>/.cursor/hooks.json`;使用者:`~/.cursor/hooks.json`;企業:Windows `C:\ProgramData\Cursor\hooks.json`、macOS `/Library/Application Support/Cursor/hooks.json`、Linux `/etc/cursor/hooks.json`
- 優先順序:Enterprise → Team → Project → User

官方頁面範例(查詢工具轉述):

```json
{
  "version": 1,
  "hooks": {
    "sessionStart": [{ "command": ".cursor/hooks/session-init.sh" }],
    "beforeShellExecution": [
      { "command": ".cursor/hooks/guard-shell.sh", "matcher": "curl|wget" }
    ],
    "afterFileEdit": [{ "command": ".cursor/hooks/format.sh" }],
    "stop": [{ "command": ".cursor/hooks/audit.sh", "loop_limit": 5 }]
  }
}
```

依官方欄位組合:

```json
{
  "version": 1,
  "hooks": {
    "sessionStart":         [{ "command": "node scripts/gate.mjs cursor session-start" }],
    "beforeSubmitPrompt":   [{ "command": "node scripts/gate.mjs cursor prompt" }],
    "preToolUse":           [{ "command": "node scripts/gate.mjs cursor pre-tool", "matcher": "Write|Delete", "failClosed": true }],
    "beforeShellExecution": [{ "command": "node scripts/gate.mjs cursor pre-shell", "failClosed": true }],
    "afterFileEdit":        [{ "command": "node scripts/gate.mjs cursor post-edit" }],
    "preCompact":           [{ "command": "node scripts/gate.mjs cursor pre-compact" }],
    "stop":                 [{ "command": "node scripts/gate.mjs cursor stop", "loop_limit": 5 }]
  }
}
```

### B. 事件

| 事件 | 什麼時候 | 能不能擋 | 怎麼擋 |
|---|---|---|---|
| `sessionStart` | 新對話建立 | 不能(`continue: false` 也不擋) | — |
| `beforeSubmitPrompt` | 按送出後、送後端前 | 能 | `{"continue": false, "user_message": "…"}` |
| `preToolUse` | 任何工具執行前 | 能 | `permission`:`allow` / `deny`(`ask` 收但不執行) |
| `beforeShellExecution` | 終端機指令執行前 | 能 | `permission`:`allow` / `deny` / `ask` |
| `beforeMCPExecution` | MCP 工具前 | 能 | 同上 |
| `beforeReadFile` | 讀檔前 | 能 | `allow` / `deny` |
| `afterFileEdit` | 改檔後 | 不能 | — |
| `postToolUse`、`postToolUseFailure`、`afterShellExecution` | 之後 | 不能 | — |
| `preCompact` | 壓縮前 | 不能(只觀察) | — |
| `stop` | 代理迴圈結束 | 不能擋,但能自動再送一輪 | 回 `followup_message`(非空就當下一則使用者訊息送出;`loop_limit` 預設 5,`null` 不限) |
| `subagentStart` / `subagentStop` | 子代理前 / 後 | `subagentStart` 能(`ask` 當 `deny`) | `permission` |
| `sessionEnd`、`afterAgentResponse`、`afterAgentThought`、`workspaceOpen` | — | 不能 | — |

沒有專門的「改檔前」事件,要用 `preToolUse` + matcher `Write`。

結束代碼:0 = 用 stdout 的 JSON(權限類 hook 的 JSON 壞掉或不合格式 → **擋**);2 = 擋(等於 `permission: "deny"`,官方說是為了跟 Claude Code 相容);其他 = hook 失敗、**動作照做**,除非該 hook 設了 `"failClosed": true`。

輸出欄位:`permission`、`user_message`(給使用者看)、`agent_message`(擋下時回給代理)、`continue`、`updated_input`、`additional_context`、`followup_message`、`env`。

### C. stdin

- 共用:`conversation_id`、`generation_id`、`model`、`model_id`、`model_params`、`hook_event_name`、`cursor_version`、`workspace_roots`、`user_email`、`transcript_path`(**注意有 `user_email`,記錄 stdin 時要遮掉**)
- `preToolUse`:`tool_name`、`tool_input`、`tool_use_id`、`cwd`、`agent_message`
- `beforeShellExecution`:`command`、`cwd`、`sandbox`
- `afterFileEdit`:`file_path`、`edits`(每筆 `old_string`、`new_string`)
- `beforeReadFile`:`file_path`、`content`、`attachments`
- `beforeSubmitPrompt`:`prompt`、`attachments`
- `sessionStart`:`session_id`、`is_background_agent`、`composer_mode`
- `stop`:`status`(`completed` / `aborted` / `error`)、`loop_count`
- `preCompact`:`trigger`、`context_usage_percent`、`context_tokens`、`message_count` 等
- matcher 的工具名稱:`Shell`、`Read`、`Write`、`Grep`、`Delete`、`Task`、`MCP:<tool_name>`。`beforeShellExecution` 的 matcher 是比對整段指令文字
- **`preToolUse` 裡 `Write` 的 `tool_input` 有哪些欄位:未證實**(官方只給 Shell 的例子 `{ "command": "npm install", "working_directory": "/project" }`)

### D. 加進上下文

`additional_context`,支援 `sessionStart`、`postToolUse`、`postToolUseFailure`。

### E. 指令寫法

- 可以寫 `node …`、`bun run …`、`python3 …`。專案 hooks 的工作目錄 = **專案根目錄**,所以路徑寫 `.cursor/hooks/…` 這種相對於根的寫法(官方說不要寫 `./hooks/…`)
- 環境變數:`CURSOR_PROJECT_DIR`(一定有)、`CLAUDE_PROJECT_DIR`(別名,一定有)、`CURSOR_VERSION`、`CURSOR_USER_EMAIL`、`CURSOR_TRANSCRIPT_PATH`
- Windows:桌面版「runs hook commands through PowerShell」,JSON 用管線送進去;PowerShell 腳本從 `$input` 讀,其他程式讀 stdin
- 逾時:`timeout` 單位秒;預設值官方只寫「platform default」,**數字未證實**
- 第一次使用要不要核准:**未證實**(官方 hooks 頁沒寫)
- 路徑有空白或中文:官方沒寫;因為工作目錄就是專案根,用相對路徑可以避開

### F. 版本 / 範圍

- hooks 頁沒寫版本,也沒標 beta
- **Cursor CLI**:CLI 更新紀錄有寫(2026-01:加入 session start / end、stop、pre-compaction、子代理生命週期 hooks,讀 Claude Code `settings.json` 的 hooks;2026-05-20:hooks 可以從 stdin 收 payload;v2026.10.28 提到 `beforeShellExecution`)。但沒有一頁把 CLI 支援的事件列完整 → 個別事件標未證實
- **Cloud agents**:會跑倉庫裡的指令型 hooks,但不跑 `sessionStart`、`sessionEnd`、MCP 類、Tab 類、`workspaceOpen`,也不跑使用者層的 `~/.cursor/hooks.json`
- **第三方 hooks**:Cursor 會讀 `.claude/settings.local.json`、`.claude/settings.json`、`~/.claude/settings.json` 的 hooks(設定「Include Third-Party Plugins, Skills, and Other Configs」,**預設開**)。對照:`PreToolUse`→`preToolUse`、`PostToolUse`→`postToolUse`、`UserPromptSubmit`→`beforeSubmitPrompt`、`Stop`→`stop`、`SubagentStop`→`subagentStop`、`SessionStart`→`sessionStart`、`SessionEnd`→`sessionEnd`、`PreCompact`→`preCompact`;工具名 `Bash`→`Shell`、`Edit`→`Write`、`Write`→`Write`。不支援 `Notification`、`PermissionRequest`、`Glob`

### G. 指示檔

- `.cursor/rules/*.mdc`(frontmatter:`description`、`globs`、`alwaysApply`);官方:純 `.md` 放在 `.cursor/rules` 會被忽略
- `AGENTS.md`:專案根和子資料夾都讀(巢狀,越近越優先)。不用另外設定
- CLI:官方原話「The CLI also reads `AGENTS.md` and `CLAUDE.md` at the project root」
- 優先順序:Team Rules → Project Rules → User Rules

### H. 子代理 / 背景代理

- subagents:`.cursor/agents/*.md`(也讀 `.claude/agents/`、`.codex/agents/`);frontmatter `name`、`description`、`model`、`readonly`、`is_background`;內建 `Explore`、`Browser`
- 啟動:代理自己決定、或在訊息裡打 `/名字`、或直接講名字;可以一次開好幾個。背景子代理的輸出在 `~/.cursor/subagents/`
- Cloud Agent(雲端背景代理):CLI 裡訊息前面加 `&` 就丟到雲端,之後在 cursor.com/agents 接

### I. 本機長期記憶

**未證實**。官方文件索引裡沒有 Memories 頁;第三方說 2.1.x 起 Memories 介面已拿掉、併進 Rules。目前官方的長期脈絡就是 Rules 和 AGENTS.md。

---

## 6. Gemini CLI 和接手它的 Antigravity CLI

### 6.1 Gemini CLI

來源(2026-11-19):https://geminicli.com/docs/hooks/ 、 https://geminicli.com/docs/hooks/reference/ 、 https://geminicli.com/docs/cli/gemini-md/ 、 https://geminicli.com/docs/core/subagents/ 、 https://geminicli.com/docs/tools/memory/

狀態:官方每頁頁首都有「Unpaid tier and Google One users: Gemini CLI was replaced by Antigravity CLI on June 18th, 2026.」以及「Gemini CLI has not been optimized for Gemini 4 Argon.」

**A. 設定檔**:`.gemini/settings.json`(專案)、`~/.gemini/settings.json`(使用者)、`/etc/gemini-cli/settings.json`(系統)。

依官方欄位組合(matcher 用 `*`,由腳本自己看 `tool_name`,因為改檔工具的名稱這次沒查到):

```json
{
  "hooks": {
    "SessionStart": [ { "hooks": [ { "name": "gate-session", "type": "command", "command": "node \"$GEMINI_PROJECT_DIR/scripts/gate.mjs\" gemini session-start", "timeout": 30000 } ] } ],
    "BeforeAgent":  [ { "hooks": [ { "name": "gate-prompt",  "type": "command", "command": "node \"$GEMINI_PROJECT_DIR/scripts/gate.mjs\" gemini prompt", "timeout": 30000 } ] } ],
    "BeforeTool":   [ { "matcher": "*", "hooks": [ { "name": "gate-pre-tool", "type": "command", "command": "node \"$GEMINI_PROJECT_DIR/scripts/gate.mjs\" gemini pre-tool", "timeout": 30000 } ] } ],
    "AfterTool":    [ { "matcher": "*", "hooks": [ { "name": "gate-post-tool", "type": "command", "command": "node \"$GEMINI_PROJECT_DIR/scripts/gate.mjs\" gemini post-tool", "timeout": 60000 } ] } ],
    "AfterAgent":   [ { "hooks": [ { "name": "gate-stop", "type": "command", "command": "node \"$GEMINI_PROJECT_DIR/scripts/gate.mjs\" gemini stop", "timeout": 60000 } ] } ],
    "PreCompress":  [ { "hooks": [ { "name": "gate-pre-compact", "type": "command", "command": "node \"$GEMINI_PROJECT_DIR/scripts/gate.mjs\" gemini pre-compact", "timeout": 30000 } ] } ]
  }
}
```

**B. 事件**

| 事件 | 什麼時候 | 能不能擋 |
|---|---|---|
| `SessionStart` | 啟動、接續、`/clear` | 不能(「Startup is never blocked」) |
| `BeforeAgent` | 訊息送出後、規劃前 | 能:`decision: "deny"` 或結束代碼 2 → 整輪中止,使用者訊息丟掉(不進歷史) |
| `BeforeTool` | 工具執行前 | 能:`decision: "deny"`(別名 `"block"`)或結束代碼 2;原因以「tool error」回給代理 |
| `AfterTool` | 工具執行後 | 能把結果藏起來 |
| `AfterAgent` | 每輪最後回覆之後 | 能:deny = 退回這次回覆、強制重做,`reason` 當新提示送回去 |
| `BeforeModel`、`AfterModel`、`BeforeToolSelection` | 模型呼叫前後 | 部分能 |
| `PreCompress` | 壓縮前 | 不能(只通知) |
| `SessionEnd`、`Notification` | — | 不能 |

結束代碼:0 = stdout 當 JSON;2 = 擋,stderr 是原因;其他 = 警告,繼續。

**C. stdin**:共用 `session_id`、`transcript_path`、`cwd`、`hook_event_name`、`timestamp`;`BeforeTool`:`tool_name`、`tool_input`、`mcp_context`、`original_request_name`;`BeforeAgent`:`prompt`;`AfterAgent`:`prompt`、`prompt_response`、`stop_hook_active`;`SessionStart`:`source`(`startup` / `resume` / `clear`);`PreCompress`:`trigger`。工具名:頁面只出現 `read_file`、`run_shell_command`;MCP 是 `mcp_<server>_<tool>`。**改檔工具名稱和 `tool_input` 欄位:未證實**。

**D. 加進上下文**:`hookSpecificOutput.additionalContext` —— `SessionStart` 是「Injected as the first turn in history」;`BeforeAgent` 是「appended to the prompt for this turn only」。**純文字 stdout 不行**(只能印最後那個 JSON)。`BeforeTool` 還能用 `hookSpecificOutput.tool_input` 改參數。

**E. 指令寫法**:`type` 只有 `"command"`;環境變數 `GEMINI_PROJECT_DIR`、`GEMINI_CWD`、`GEMINI_SESSION_ID`、`GEMINI_PLANS_DIR`、別名 `CLAUDE_PROJECT_DIR`;`timeout` 單位**毫秒**,預設 60000;專案 hooks 會被記指紋,名稱或指令變了(例如 `git pull` 之後)會當成新的、執行前警告。Windows 用哪個 shell、`$GEMINI_PROJECT_DIR` 怎麼展開:**未證實**。

**F. 版本**:Google 開發者部落格說 v0.26.0 起預設開啟(次級確認:更新紀錄鏡像寫 v0.26.0 是 2026-01-27)。官方 hooks 頁本身沒寫版本。

**G. 指示檔**:預設 `GEMINI.md`(`~/.gemini/GEMINI.md`、工作區和上層、工具碰到的資料夾)。要讀 AGENTS.md:

```json
{
  "context": {
    "fileName": ["AGENTS.md", "GEMINI.md"]
  }
}
```

也可以在 `GEMINI.md` 裡用 `@./路徑.md` 引入。`/memory show`、`/memory reload`。

**H. 子代理**:預設開;`.gemini/agents/*.md`、`~/.gemini/agents/*.md`;內建 `codebase_investigator`、`cli_help`、`generalist`、`browser_agent`(預設關);以同名工具給主代理用,或 `@名字` 指定;子代理不能再叫子代理。

**I. 記憶**:跨專案偏好寫在 `~/.gemini/GEMINI.md`;文件提到「per-project private memory folder」但**沒給路徑(未證實)**;Auto Memory 標了實驗符號。

### 6.2 Antigravity(App / IDE / CLI,指令 `agy`)

來源(2026-11-19):https://antigravity.google/docs/hooks 、 https://antigravity.google/docs/rules 、 https://antigravity.google/docs/subagents 、 https://antigravity.google/docs/features?tab=cli 、 https://antigravity.google/docs/cli/gcli-migration/

**A. 設定檔**:工作區 `.agents/hooks.json`;全域 `~/.gemini/config/hooks.json`;外掛裡的 `hooks.json`(只有 CLI)。官方:寫在 `~/.gemini/antigravity-cli/settings.json` 的 hooks **不會載入**。**`.gemini/settings.json` 的舊 Gemini CLI hooks 會不會被讀:未證實**(遷移指南沒提 hooks)。

官方頁面範例(查詢工具轉述;最外層是「hook 的名字」):

```json
{
  "my-linter-hook": {
    "PostToolUse": [
      { "matcher": "run_command",
        "hooks": [ { "type": "command", "command": "./scripts/lint.sh", "timeout": 10 } ] }
    ]
  }
}
```

依官方欄位組合:

```json
{
  "gate": {
    "SessionStart": [ { "hooks": [ { "type": "command", "command": "node ./scripts/gate.mjs antigravity session-start", "timeout": 30 } ] } ],
    "PreToolUse":   [ { "matcher": "run_command|write_to_file|replace_file_content|multi_replace_file_content",
                        "hooks": [ { "type": "command", "command": "node ./scripts/gate.mjs antigravity pre-tool", "timeout": 30 } ] } ],
    "PostToolUse":  [ { "matcher": "write_to_file|replace_file_content|multi_replace_file_content",
                        "hooks": [ { "type": "command", "command": "node ./scripts/gate.mjs antigravity post-edit", "timeout": 60 } ] } ],
    "Stop":         [ { "hooks": [ { "type": "command", "command": "node ./scripts/gate.mjs antigravity stop", "timeout": 60 } ] } ]
  }
}
```

**B. 事件**(只有六個):`SessionStart`(第一次呼叫模型前,只能 `injectSteps`)、`PreToolUse`(能擋)、`PostToolUse`(回 `{}`)、`PreInvocation`(模型呼叫前,可 `terminationBehavior: "terminate"`)、`PostInvocation`(可 `force_continue` / `terminate`)、`Stop`(回 `decision: "continue"` 就再進迴圈)。**沒有使用者送出訊息的事件**(最接近是 `PreInvocation`,stdin 有 `lastUserInput`);**沒有壓縮前事件**。

`PreToolUse` 的 `decision` 可選:`allow`、`auto_approve`、`deny`、`ask`、`force_ask`、`deny_unless_prior_grant`;另有 `reason`、`overwrite`(合併進 `toolCall.args`)、`permissionOverrides`。

**結束代碼 0 / 2 / 其他各代表什麼、stderr 怎麼處理、JSON 壞掉怎麼辦:未證實(官方頁完全沒寫)** → 轉接器對這家只能靠 stdout JSON。

**C. stdin**。官方頁面範例(查詢工具轉述):

```json
{
  "toolCall": {
    "name": "run_command",
    "args": {
      "CommandLine": "npm test",
      "Cwd": "/workspace/project",
      "WaitMsBeforeAsync": 5000
    }
  },
  "stepIdx": 19,
  "conversationId": "ec33ebf9-0cba-4100-8142-c61503f6c587",
  "workspacePaths": ["/workspace/project"],
  "transcriptPath": "~/.gemini/antigravity/brain/ec33ebf9-0cba-4100-8142-c61503f6c587/.system_generated/logs/transcript.jsonl",
  "artifactDirectoryPath": "~/.gemini/antigravity/brain/ec33ebf9-0cba-4100-8142-c61503f6c587",
  "modelName": "gemini-3.6-flash-medium"
}
```

`write_to_file` 的參數:`TargetFile`、`CodeContent`。`Stop`:`executionNum`、`terminationReason`、`error`、`fullyIdle`。

**D. 加進上下文**:`injectSteps`(`SessionStart`、`PreInvocation`、`PostInvocation`)。官方頁面範例:

```json
{
  "injectSteps": [
    {
      "systemMessage": {
        "systemMessage": "Environment initialized for workspace /workspace/project"
      }
    }
  ]
}
```

項目種類:`systemMessage`(物件)、`userMessage`(字串)、`ephemeralMessage`(字串)、`errorMessage`(物件,不送模型)。**沒有 `additionalContext` 這個欄位**。

**E. 指令寫法**:`type` 只有 `"command"`(可省略);`timeout` 單位秒,預設 30;官方例子用 `./scripts/lint.sh` 相對路徑,但**工作目錄是哪裡、有沒有環境變數、Windows 注意事項、要不要信任核准:全部未證實**。CLI 用 `/hooks` 看載入了哪些。

**F. 版本**:頁面沒寫版本,頁首有一個沒解釋的「Hooks2-0」標籤。

**G. 指示檔**:每層資料夾(工作區往上到倉庫根)讀 `AGENTS.md` 或 `GEMINI.md`、`.agents/AGENTS.md` 或 `.agents/GEMINI.md`、`.agents/rules/*.md`(要有 frontmatter `trigger`:`always_on` / `model_decision` / `glob` / `manual`,不然「silently discards the rule」)、舊的 `.agent/rules/*.md`。全域:`~/.gemini/AGENTS.md`、`~/.gemini/GEMINI.md`、`~/.gemini/config/AGENTS.md`、`~/.gemini/config/GEMINI.md`、`~/.gemini/config/rules/*.md`。每個檔超過 24,000 位元組會被截掉。兩者誰優先:官方說是「cumulative」全部合併。**原生讀 AGENTS.md,不用設定**。

**H. 子代理**:主代理用 `invoke_subagent` 工具;內建 `research`、`browser`、`self`;自訂 `.agents/agents/<名字>.md` 或 `.agents/agents/<名字>/agent.md`,全域 `~/.gemini/config/agents/`;CLI 可以用 `@名字` 直接對子代理講話、`/agents` 面板;非同步平行跑;最多 10 層。

**I. 記憶**:**未證實**(查到的頁面沒有記憶 / knowledge 的存放路徑;只知道對話資料在 `~/.gemini/antigravity/brain/<conversationId>/`)。

---

## 7. GitHub Copilot(Copilot CLI、cloud agent、VS Code agent mode)

來源(2026-11-19):https://docs.github.com/en/copilot/reference/hooks-configuration 、 https://docs.github.com/en/copilot/concepts/agents/cloud-agent/about-hooks 、 https://code.visualstudio.com/docs/copilot/customization/hooks 、 https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions 、 https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-custom-instructions 、 https://docs.github.com/en/copilot/reference/customization-cheat-sheet 、 https://docs.github.com/en/copilot/reference/custom-agents-configuration 、 https://docs.github.com/en/copilot/concepts/agents/copilot-memory

三個介面共用同一種格式;coding agent 現在文件叫「Copilot cloud agent」。

### A. 設定檔

- 倉庫:`.github/hooks/*.json`(三個介面都讀)
- Copilot CLI 另外讀:`~/.copilot/hooks/*.json`(或 `$COPILOT_HOME/hooks/`)、`.github/copilot/settings.json` / `.github/copilot/settings.local.json` / `~/.copilot/settings.json` 裡的 `hooks`
- VS Code 頁面另外說:倉庫的 `.claude/settings.json`、`.claude/settings.local.json` **也會被讀**
- cloud agent:只讀複製下來的倉庫裡的 `.github/hooks/*.json`,在 Linux 沙箱跑,只認 `bash` 或 `command` 欄位

官方頁面範例(查詢工具轉述):

```json
{
  "version": 1,
  "hooks": {
    "preToolUse": [
      {
        "type": "command",
        "bash": "./scripts/check.sh",
        "powershell": "./scripts/check.ps1",
        "cwd": "scripts",
        "env": { "LOG_LEVEL": "info" },
        "timeoutSec": 30
      }
    ]
  }
}
```

依官方欄位組合(`command` 是跨平台的備用欄位):

```json
{
  "version": 1,
  "hooks": {
    "sessionStart":        [ { "type": "command", "command": "node scripts/gate.mjs copilot session-start", "timeoutSec": 30 } ],
    "userPromptSubmitted": [ { "type": "command", "command": "node scripts/gate.mjs copilot prompt", "timeoutSec": 30 } ],
    "preToolUse":          [ { "type": "command", "matcher": "bash|powershell|edit|create", "command": "node scripts/gate.mjs copilot pre-tool", "timeoutSec": 30 } ],
    "postToolUse":         [ { "type": "command", "matcher": "edit|create", "command": "node scripts/gate.mjs copilot post-edit", "timeoutSec": 30 } ],
    "agentStop":           [ { "type": "command", "command": "node scripts/gate.mjs copilot stop", "timeoutSec": 30 } ],
    "preCompact":          [ { "type": "command", "command": "node scripts/gate.mjs copilot pre-compact", "timeoutSec": 30 } ]
  }
}
```

### B. 事件

| 事件 | 會處理的輸出 | cloud agent | 能不能擋 |
|---|---|---|---|
| `sessionStart` | `additionalContext` | 有(每個工作一次) | 不能 |
| `userPromptSubmitted` | 指令型 hook 的輸出被丟掉(`modifiedPrompt` 只有 SDK hook 有效) | 有 | **不能** |
| `preToolUse` | `permissionDecision`、`permissionDecisionReason`、`modifiedArgs` | 有(`ask` 當 `deny`) | 能 |
| `permissionRequest` | `behavior`、`message`、`interrupt` | 沒有(只有 CLI) | 能 |
| `postToolUse` | `modifiedResult`、`additionalContext` | 有 | 不能撤銷 |
| `agentStop` | `decision`、`reason` | 有 | 能(`{"decision":"block","reason":"…"}`) |
| `subagentStart` / `subagentStop` | `additionalContext` / `decision`、`reason` | 有 | `subagentStop` 能 |
| `preCompact` | 沒有(只通知) | 只有 `auto` | 不能 |
| `sessionEnd`、`errorOccurred`、`notification`、`postToolUseFailure`、`userPromptTransformed` | — | — | 不能 |

結束代碼:0 = stdout 當 JSON;2 = `preToolUse`、`permissionRequest` 擋下(就算 stdout 寫 `allow`);其他非 0 = 記錄後繼續,**但 `preToolUse` 例外,非 0 一律擋**;逾時 = 記錄後繼續(`preToolUse` 也一樣放行)。

官方頁面範例(擋下):

```json
{
  "permissionDecision": "deny",
  "permissionDecisionReason": "Writes to production config are blocked."
}
```

### C. stdin

事件名的大小寫決定 payload 形狀:
- **camelCase**(例 `preToolUse`):欄位 camelCase,`timestamp` 是毫秒數字。共用 `sessionId`、`timestamp`、`cwd`;`preToolUse`:`toolName`、`toolArgs`;`userPromptSubmitted`:`prompt`;`sessionStart`:`source`(`startup` / `resume` / `new`)、`initialPrompt`;`agentStop`:`transcriptPath`、`stopReason`、`stop_hook_active`;`preCompact`:`transcriptPath`、`trigger`、`customInstructions`
- **PascalCase**(例 `PreToolUse`):跟 VS Code 相容的 snake_case(`session_id`、`hook_event_name`、`tool_name`、`tool_input`),`timestamp` 是 ISO 8601

matcher 的工具名:`bash`、`powershell`(cloud agent 沒有)、`edit`、`create`、`view`、`glob`、`grep`、`task`、`web_fetch`、`ask_user`;正規表示式,會被包成 `^(?:PATTERN)$`。

**`toolArgs` 裡檔案路徑和指令的欄位名:未證實**(官方沒列;`modifiedArgs` 範例是 `{ "path": "src/index.ts" }`)。

### D. 加進上下文

`sessionStart` 回 `{ "additionalContext": "…" }`(頂層欄位,不是包在 `hookSpecificOutput` 裡);`postToolUse`、`subagentStart`、`notification` 也可以。`sessionStart` 另有 `type: "prompt"`(送一段文字或斜線指令)。

### E. 指令寫法

- 欄位:`bash`、`powershell`(各平台專用)、`command`(跨平台備用)、`exec` + `args`(只有 CLI,不經過 shell)、`cwd`、`env`、`timeoutSec`(預設 30;`timeout` 是別名)、`matcher`
- VS Code 官方例子:`"command": "node .github/hooks/log-tool-use.cjs"` —— 可以直接寫 `node`
- 專案根目錄變數:**未證實**(沒查到專用變數;可以設 `cwd`)
- 路徑有空白或中文:官方沒寫;CLI 可用 `exec` + `args` 避開引號問題
- 官方建議 hook 盡量 5 秒內跑完
- 信任 / 核准:**未證實**(VS Code 頁只說 hooks 是可執行的程式碼、使用前要審)

### F. 版本 / 狀態

- VS Code:Preview(頁面日期 2026-11-18);Local harness 已棄用,2027 年 2 月移除;舊設定 `chat.hookFilesLocations`、`chat.useHooks`、`chat.useClaudeHooks` 只對 Local harness 有效
- 速查表:hooks 在 VS Code = Preview,GitHub.com 和 Copilot CLI = 支援,Visual Studio / JetBrains / Eclipse / Xcode = 不支援
- 版本號:沒寫

### G. 指示檔

- `.github/copilot-instructions.md`(整個倉庫)、`.github/instructions/**/NAME.instructions.md`(frontmatter `applyTo`)
- `AGENTS.md`:倉庫任何位置,官方原話「the nearest `AGENTS.md` file in the directory tree will take precedence」
- 也接受倉庫根的單一 `CLAUDE.md` 或 `GEMINI.md`
- Copilot CLI 另外讀:`$HOME/.copilot/copilot-instructions.md`、`$HOME/.copilot/instructions/**/*.instructions.md`、`.claude/CLAUDE.md`、`COPILOT_CUSTOM_INSTRUCTIONS_DIRS` 列的資料夾;`/instructions` 可以看和開關
- 不用特別設定就讀 AGENTS.md

### H. 子代理 / 背景代理

- 自訂代理:`.github/agents/AGENT-NAME.md`(檔名去掉 `.md` 或 `.agent.md` 當識別);frontmatter `name`、`description`、`tools`、`model`、`target`、`disable-model-invocation`、`user-invocable`、`mcp-servers`
- 子代理:主代理用 `agent` 工具(別名 `custom-agent`、`Task`)叫另一個自訂代理。速查表:VS Code 和 Copilot CLI 支援,GitHub.com 寫不支援
- Copilot CLI:`/agent` 選代理、`--agent`、`--fleet`、`/tasks`(看、停、丟背景)
- cloud agent 本身就是在雲端背景跑的代理

### I. 本機長期記憶

- Copilot Memory:分「倉庫層級的事實」和「使用者層級的偏好」,在倉庫設定 / 使用者設定裡看和刪,預設 90 天過期。**是不是存在本機:文件沒寫,看描述是存在 GitHub 那邊;沒有查到本機記憶資料夾**
- Copilot CLI 的家目錄是 `~/.copilot`(`COPILOT_HOME` 可改)

---

## 8. Windsurf(Cascade)→ Devin Desktop / Devin Local / Devin CLI

來源(2026-11-19):https://docs.devin.ai/cli/extensibility/hooks/overview.md 、 https://docs.devin.ai/cli/extensibility/hooks/lifecycle-hooks.md 、 https://docs.devin.ai/cli/extensibility/rules.md 、 https://docs.devin.ai/cli/subagents.md 、 https://docs.devin.ai/desktop/cascade/hooks 、 https://docs.devin.ai/desktop/cascade.md 、 https://docs.devin.ai/desktop/devin-desktop-faq.md (docs.windsurf.com 會 307 轉到 docs.devin.ai)

### A. 設定檔

- 專案(從工作目錄往上找到倉庫根):`.devin/hooks.v1.json`(推薦;**整個檔就是 hooks 物件,外面沒有 `"hooks"` 這層**)、`.devin/config.json` 和 `.devin/config.local.json`(放在 `"hooks"` 鍵下)、**`.claude/settings.json` 和 `.claude/settings.local.json`**(`read_config_from.claude` 預設開)
- 使用者:`~/.config/devin/config.json`(Windows:`%APPDATA%\devin\config.json`)、`~/.claude.json`、`~/.claude/settings.json`

官方頁面範例:

```json
{
  "PreToolUse": [
    {
      "matcher": "exec",
      "hooks": [
        {
          "type": "command",
          "command": "./scripts/check-command.sh"
        }
      ]
    }
  ]
}
```

依官方欄位組合:

```json
{
  "SessionStart":     [ { "hooks": [ { "type": "command", "command": "node \"$DEVIN_PROJECT_DIR/scripts/gate.mjs\" devin session-start", "timeout": 30 } ] } ],
  "UserPromptSubmit": [ { "hooks": [ { "type": "command", "command": "node \"$DEVIN_PROJECT_DIR/scripts/gate.mjs\" devin prompt", "timeout": 30 } ] } ],
  "PreToolUse":       [ { "matcher": "^(exec|write|edit|apply_patch|notebook_edit)$",
                          "hooks": [ { "type": "command", "command": "node \"$DEVIN_PROJECT_DIR/scripts/gate.mjs\" devin pre-tool", "timeout": 30 } ] } ],
  "PostToolUse":      [ { "matcher": "^(write|edit|apply_patch)$",
                          "hooks": [ { "type": "command", "command": "node \"$DEVIN_PROJECT_DIR/scripts/gate.mjs\" devin post-edit", "timeout": 60 } ] } ],
  "Stop":             [ { "hooks": [ { "type": "command", "command": "node \"$DEVIN_PROJECT_DIR/scripts/gate.mjs\" devin stop", "timeout": 60 } ] } ],
  "PostCompaction":   [ { "hooks": [ { "type": "command", "command": "node \"$DEVIN_PROJECT_DIR/scripts/gate.mjs\" devin post-compact", "timeout": 30 } ] } ]
}
```

### B. 事件

`PreToolUse`(能擋,可用 `updatedInput` 改參數)、`PostToolUse`、`PermissionRequest`、`UserPromptSubmit`、`Stop`、`PostCompaction`(壓縮**之後**)、`SessionStart`(本機:代理會等 hook,「a `block` decision refuses the session」)、`SessionEnd`(雲端不觸發)。**沒有壓縮前事件**。

- 結束代碼:0 = 成功;2 = 擋;其他 = 錯誤,記錄後不擋(逾時、輸出讀不懂也算錯誤)
- 輸出:`decision`(`"approve"` / `"block"`)、`reason`、`hookSpecificOutput.hookEventName`、`hookSpecificOutput.additionalContext`、`hookSpecificOutput.updatedInput`。**文件沒有 `permissionDecision`、`continue`**
- `Stop`:官方範例是 `{"decision": "block", "reason": "..."}`,並警告條件一直不滿足會讓代理繞圈 —— 意思是 block 會讓它繼續,但文件沒直接講
- `UserPromptSubmit` 能不能退回訊息:**未證實**

### C. stdin

`hook_event_name`、`session_id`、`prompt_id`(每輪一個,第一則訊息前沒有)、`tool_name`、`tool_input`(`exec`:`command`、`shell_id`)、`tool_response`(`success`、`output`、`error`)、`prompt`、`source`(`startup` / `resume`)、`stop_hook_active`、`summary`(`PostCompaction`)、`reason`(`SessionEnd`)。**`cwd` 文件沒列(未證實);改檔工具的路徑欄位沒列(未證實)**。

工具名(matcher 是正規表示式,不是 glob):`read`、`write`、`edit`、`apply_patch`、`notebook_read`、`notebook_edit`、`grep`、`glob`、`exec`、`get_output`、`write_to_process`、`kill_shell`、`webfetch`、`run_subagent`、`read_subagent` 等;MCP 是 `mcp__<server>__<tool>`。官方說名稱會因模式和模型不同,建議先掛暫時的 `PostToolUse` 把 stdin 記下來確認。

### D. 加進上下文

`hookSpecificOutput.additionalContext`,支援 `UserPromptSubmit`、`SessionStart`、`PostToolUse`。

### E. 指令寫法

`type`:`"command"` 或 `"prompt"`;環境變數 `DEVIN_PROJECT_DIR`(自動設成專案根);`timeout` 單位秒,**預設值未寫**;工作區在 Restricted Mode 時 hooks 不載入也不跑;`/hooks` 可以看載入了哪些和來源檔。**Windows 用哪個 shell:未證實**(官方例子都是 `sh -c`、`python3`、`./scripts/*.sh`)。

### F. 版本

沒寫版本、沒標實驗。

### 舊 Cascade hooks(`.windsurf/hooks.json`)

**未證實**。舊網址 `docs.windsurf.com/windsurf/cascade/hooks` 轉到 Devin Desktop 的新頁,新頁講的是 `.devin/hooks.v1.json`。現行文件只在 Cascade(legacy)頁留一個 `post_setup_worktree`(設定在 `.windsurf/hooks.json`,變數 `$ROOT_WORKSPACE_PATH`)。以前的 `pre_write_code`、`pre_run_command`、`pre_user_prompt` 等事件在現行官方文件已經查不到,而且 Devin Desktop 不再開新的 Cascade 對話。JetBrains 的 Windsurf 外掛文件還有 Cascade 的章節,但 hooks 那頁查不到(404)。

### G. 指示檔

- 專案根:`AGENTS.md`(官方推薦)、`AGENTS.local.md`(個人、不提交)、`AGENT.md`、`.windsurfrules`、`CLAUDE.md`
- `.devin/rules/*.md`、`.devin/global_rules.md`(優先);`.windsurf/rules/*.md`、`.windsurf/global_rules.md`(相容用);`.cursor/rules/*.md` 和 `*.mdc`
- 全域:`~/.config/devin/AGENTS.md`(Windows:`%APPDATA%\devin\AGENTS.md`)、`~/.claude/CLAUDE.md`、`~/.devin/rules/*.md`
- 子資料夾的檔案在代理碰到那個資料夾時才載入
- 開關:`read_config_from` 的 `agents_standard`、`cursor`、`windsurf`、`claude`
- 原生讀 AGENTS.md

### H. 子代理

預設開;內建 `subagent_explore`(唯讀)、`subagent_general`(會改檔);自訂放 `.devin/agents/` 或 `.agents/agents/`(標實驗),全域 `~/.config/devin/agents/`(Windows:`%APPDATA%\devin\agents\`);工具 `run_subagent`、`read_subagent`;直接講「research … in a subagent」;可前景可背景(Ctrl+B 丟背景);預設不能再往下叫。

### I. 記憶

Devin Local 把舊的「memories 和 workflows」換成「rules 和 skills」(官方 FAQ);沒有查到本機記憶資料夾。舊 Cascade 的資料在 `~/.codeium/windsurf/` 底下(FAQ 提到這個路徑還留著;記憶的確切子路徑未證實)。

---

## 9. Cline / Roo Code

### 9.1 Cline

來源(2026-11-19):https://docs.cline.bot/customization/hooks.md 、 https://docs.cline.bot/sdk/plugins.md 、 https://docs.cline.bot/customization/plugins.md 、 https://docs.cline.bot/sdk/guides/writing-plugins.md 、 https://docs.cline.bot/customization/cline-rules.md 、 https://docs.cline.bot/features/subagents.md 、 https://github.com/cline/cline/pull/14964 (未合併)、 https://github.com/cline/cline/issues/14186

**現況有兩套,而且官方已發布文件只講其中一套:**

**(1) SDK 外掛(官方文件有寫;只適用 Cline SDK、CLI、Kanban;官方原話「not applicable on VSCode and JetBrains Extension for now」)**

- A. 位置:專案 `.cline/plugins/`、全域 `~/.cline/plugins/`;`cline plugin install <來源>`(檔案網址、git、npm、本機路徑);沒有 `cline.plugins` 設定時自動找 `.ts`、`.js`
- B. hooks(寫在外掛物件的 `hooks` 裡):`beforeRun`、`afterRun`、`beforeModel`、`afterModel`、`beforeTool`、`afterTool`、`onEvent`
  - 擋工具:`beforeTool` 回 `{ skip: true, reason }`(原因會回給模型);要改成需要核准:回 `{ policy: { autoApprove: false } }`
  - **回合結束能不能擋(`afterRun`):未證實**;沒有使用者送出訊息、壓縮前的專用 hook
- C. 輸入:每個 hook 有 `snapshot`(代理 id、對話 id、輪次、訊息、用量);`beforeTool`:`tool`、`toolCall`、`input`(官方例子用 `context.toolCall.name`、`context.input`);`ctx.cwd`、`ctx.session?.sessionId`、`ctx.workspaceInfo`。**內建工具名稱和 `input` 欄位:未證實**
- D. 加上下文:`appendContext`(`beforeRun`、`beforeTool`、`afterTool` 可用);`beforeModel` 可改 `messages`、`tools`、`options`
- E. 限制:只能寫 TS / JS 模組,**沒有「跑指令」的 hook**;每個外掛在 worker thread 裡跑;hook 逾時 3 秒、匯入和 setup 4 秒;`hookErrorMode` 預設 `"ignore"`(出錯就放行),可設 `"throw"`;連續失敗 5 次外掛會被標成 failed;單檔外掛只能 import Node 內建模組和 `@cline/*`

官方頁面範例(觀察用的外掛):

```ts
import type { AgentPlugin } from "@cline/sdk"

const plugin: AgentPlugin = {
  name: "audit-logger",
  manifest: { capabilities: ["hooks"] },
  setup() {},
  hooks: {
    beforeRun() {
      console.log("[audit] run started")
    },
    beforeTool(context) {
      console.log(`[audit] ${context.toolCall.name}`, context.input)
    },
  },
}

export default plugin
```

**(2) 腳本檔 hooks(官方已發布文件現在沒有任何說明 → 全部未證實)**

- 只有一個還沒合併的官方倉庫文件 PR(#14964,2026-10-09 開)提到:資料夾 `.cline/hooks/`、`.clinerules/hooks/`、`~/.cline/hooks/`、`~/Documents/Cline/Hooks/`;事件 `TaskStart`、`TaskResume`、`TaskCancel`、`SessionShutdown`、`UserPromptSubmit`、`PreToolUse`、`PostToolUse`;VS Code 擴充的 payload 是 `preToolUse.toolName`、`preToolUse.parameters`(跟 CLI 形狀不同);回覆欄位 `contextModification`(CLI 也收 `context`);VS Code 設定 Settings > Features > Advanced > Hooks,預設開
- 同一個 PR 列的已知問題:CLI 和 Desktop 的 `UserPromptSubmit` 看不到使用者送的訊息;`TaskCancel` 不會跑;Windows 上 CLI 的 `.ps1` hooks 在非阻擋事件不會跑;用 Claude Code / Codex CLI 當供應商時 `PreToolUse`、`PostToolUse` 不會跑;「單一 hook 開關」是靠拿掉執行權限,Windows 無效
- 第三方資料說 v3.36 剛推出時只支援 macOS 和 Linux
- **結論:Cline 擴充上的強制層不能當作可靠,要靠 git pre-commit / CI 補**

**G. 指示檔**:工作區 `.clinerules/` 或 `.cline/rules/`;全域 `~/Documents/Cline/Rules`(也看 `~/.cline/rules`、`~/Cline/Rules`);自動偵測 `AGENTS.md`、`~/.agents/AGENTS.md`、`.cursorrules`、`.windsurfrules`;條件規則 frontmatter 只有 `paths`。原生讀 AGENTS.md。(issue #14186:SDK 把 `.clinerules` 標成 `DEPRECATED_CONFIG_DIR`;擴充 v4.1.20 起也讀 `.cline/rules`)

**H. 子代理**:工具 `spawn_agent`,Act 和 Plan 模式預設開;直接講「Use subagents to …」;官方原話「Subagents are available in the Cline CLI and Cline Desktop」「The VS Code and JetBrains extensions don't use them」;子代理可以再開子代理,但拿不到 MCP 工具。

**I. 記憶**:Memory Bank 是「a structured documentation system for maintaining context across sessions」—— 一套放在專案裡的文件做法,不是工具內建的記憶資料夾。

### 9.2 Roo Code

來源(2026-11-19):https://roocodeinc.github.io/Roo-Code/

**已停止服務**:「The Roo Code Extension was shut down on May 15th.」(頁面最後更新 2026-05-15)。文件導覽沒有 Hooks。替代:社群分支 ZooCode( https://github.com/Zoo-Code-Org/Zoo-Code/ )或 Cline。A～I 全部不適用;ZooCode 有沒有 hooks 沒查。

---

## 10. opencode

來源(2026-11-19):https://opencode.ai/docs/plugins/ 、 https://opencode.ai/docs/build/plugins 、 https://opencode.ai/docs/build/plugins/server 、 https://opencode.ai/docs/build/plugins/migrate-v1 、 https://opencode.ai/docs/rules/ 、 https://opencode.ai/docs/agents/ 、 https://opencode.ai/docs/permissions/

**沒有「設定檔寫一行指令」的 hooks,只有外掛。**目前文件是 V2 API。

### A. 位置和格式

- 專案:`.opencode/plugins/` 裡的 `.ts`、`.js` 檔或套件資料夾(自動載入);全域:`~/.config/opencode/plugins/`;或 `opencode.json(c)` 的 `plugins` 陣列(V1 的鍵名是 `plugin`,會自動轉)
- 專案根旁邊的 `plugins/` 不會自動被找到,要放 `.opencode/` 底下

依官方片段組合(`permission` 的 `evaluate` 用來擋、`session` 的 `context` 用來加規矩):

```ts
import { Plugin } from "@opencode/plugin"

export default Plugin.define({
  id: "gate",
  async setup(ctx) {
    // 擋:規則判定是 allow 或 ask 之後、動作執行前
    await ctx.permission.hook("evaluate", (event) => {
      // event.action 例:"edit"、"shell";event.resources 是路徑或指令;event.sessionID
      if (/* 共用邏輯說不行 */ false) {
        event.effect = "deny"
        event.message = "被專案規則擋下:…"
      }
    })
    // 每次送模型前加一段 system 文字
    await ctx.session.hook("context", (event) => {
      event.system.push({ type: "text", text: "專案規矩:…" })
    })
  },
})
```

### B. 可用的 hook(V2)

| 位置 | 名稱 | 用途 | 能不能擋 |
|---|---|---|---|
| `ctx.tool.hook` | `execute.before`、`execute.after` | 看或改工具輸入 / 結果(事件欄位:`tool`、`input`;after 有 `status`、`result`、`error`) | **未證實**(官方只寫「Inspect or replace tool input before execution」;遷移頁的註解寫「inspect or block」但沒說怎麼做;丟 Error 會怎樣沒寫) |
| `ctx.permission.hook` | `evaluate` | 權限判定 | **能**:`event.effect = "deny"`、`event.message = "…"`;設定檔裡寫死的 `deny` 不會進這個 hook |
| `ctx.session.hook` | `prompt` | 使用者訊息進來時(`event.prompt` 有 `text`、`files`、`agents`、`skills`) | **不能**(官方:「do not expose a typed rejection API」) |
| `ctx.session.hook` | `context` | 每次送模型前(`sessionID`、`system`、`messages`、`tools`、`options`) | 不適用 |
| `ctx.session.hook` | `compaction` | 壓縮那次模型呼叫(可設 `event.result = { summary }` 跳過模型) | 不適用 |
| `ctx.shell.hook` | `create.before` | 改指令、`cwd`、`timeout`、`shell`、`env` | 未證實 |
| `ctx.event.subscribe` | 事件串流 | 只訂閱 | 不能 |

- **沒有「對話開始」事件**(文件沒有 `session.created`);**回合結束能不能擋:未證實**
- V1 → V2 對照(官方):`tool.execute.before`→`ctx.tool.hook("execute.before")`、`chat.message`→`ctx.session.hook("prompt")`、`chat.params` 和 `experimental.chat.system.transform`→`ctx.session.hook("context")`、`permission.ask`→`ctx.permission.hook("evaluate")`、`experimental.session.compacting`→`ctx.session.hook("compaction")`、`shell.env`→`ctx.shell.hook("create.before")`。V2 每個 hook 只收一個可改的事件物件
- V1 的實作在 V2 不會跑;V1 物件形式的入口在 opencode `1.18.29` 起支援

### C. 輸入

`PermissionEvaluation`(官方型別):`sessionID`、`agent?`、`action`、`resources`、`metadata?`、`source?`、`effect`(`"allow"` / `"ask"` / `"deny"`)、`message?`。權限 action(V2):`read`、`edit`(涵蓋 edit、write、patch)、`glob`、`grep`、`shell`、`subagent`、`skill`、`question`、`webfetch`、`websearch`、`external_directory`;MCP 是 `<server>_<tool>`。V1 的名稱是 `permission`、`bash`、`task`。

### D. 加進上下文

`ctx.session.hook("context", …)` 裡 `event.system.push({ type: "text", text })`;只影響那一次送出的請求,不改存下來的歷史。

### E. 限制

- 只能寫 TS / JS;外掛裡要叫外部 Node 腳本的話,**官方沒有說明啟動子行程的方法,也沒寫執行環境是什麼(未證實)** → 比較穩的做法是把共用邏輯做成可以直接 `import` 的模組
- 專案位置:`ctx.location.directory`、`ctx.location.project.directory`、`ctx.location.project.canonical`
- 改了外掛檔,受監看的設定資料夾會自動重新載入
- 信任 / 核准:沒查到

### F. 版本

文件沒寫 V2 的發布日;只知道 V1 物件入口從 `1.18.29` 起支援。GUI 部分標實驗。

### G. 指示檔

原生讀 `AGENTS.md`(工作區和每層上層資料夾,到家目錄為止)、全域 `~/.config/opencode/AGENTS.md`;某層沒有 `AGENTS.md` 就讀該層的 `CLAUDE.md`;沒有全域 AGENTS.md 就讀 `~/.claude/CLAUDE.md`。`opencode.jsonc` 的 `instructions` 陣列可以加檔案、glob、網址。關掉 Claude 相容:`OPENCODE_DISABLE_CLAUDE_CODE_PROMPT=1`。

### H. 子代理

內建 `general`、`explore`(subagent);主代理用 `subagent` 工具啟動(V1 叫 `task`);直接講「Use the reviewer subagent to …」;自訂 `.opencode/agents/<名字>.md`(frontmatter `description`、`mode: subagent`、`model`、`permissions`)或設定檔的 `agents`;子代理一定在背景、在自己的子對話裡跑。

### I. 記憶

沒有查到專案記憶資料夾(外掛有 `ctx.storage` 可以存自己的資料)。

---

## 11. Aider

來源(2026-11-19):https://aider.chat/docs/config/options.html 、 https://aider.chat/docs/usage/conventions.html

- A～F. **沒有 hooks**(選項頁沒有任何「改檔前 / 指令前跑腳本、可以擋」的機制)。替代方法:
  - `--lint-cmd`(環境變數 `AIDER_LINT_CMD`)+ `--auto-lint`(預設 `True`):改完自動跑 lint
  - `--test-cmd`(`AIDER_TEST_CMD`)+ `--auto-test`(預設 `False`):改完自動跑測試
  - `--git-commit-verify`(`AIDER_GIT_COMMIT_VERIFY`,**預設 `False`** —— 也就是 Aider 預設用 `--no-verify` 提交,會跳過 git pre-commit hooks;要強制層生效一定要打開)
  - `--load`:啟動時跑一個檔案裡的 `/` 指令;`--notifications-command`:通知時跑指令(不能擋)
  - 都是「之後」才跑,不能在動作前擋下
- G. 指示檔:不會自動讀任何檔(選項頁和 conventions 頁都沒提 AGENTS.md)。做法是 `.aider.conf.yml`:

```yaml
read: [AGENTS.md, CONVENTIONS.md]
```

  (官方原樣是 `read: CONVENTIONS.md` 和 `read: [CONVENTIONS.md, anotherfile.txt]`;也可以 `/read CONVENTIONS.md` 或 `aider --read CONVENTIONS.md`)
- H. 子代理:沒有(查的兩頁都沒有)
- I. 記憶:沒有查到

---

## 12. 其他有 hooks 的工具

### 12.1 Kiro(AWS;IDE + CLI)

來源(2026-11-19):https://kiro.dev/docs/hooks/ 、 https://kiro.dev/docs/hooks/types/ 、 https://kiro.dev/docs/hooks/actions/ 、 https://kiro.dev/docs/steering/ 、 https://kiro.dev/docs/custom-agents/subagents/

- A. 專案 `.kiro/hooks/<id>.json`(檔名隨意);全域 `~/.kiro/hooks/`(CLI V3)。官方頁面格式:

```json
{ "version": "v1", "hooks": [{ "name": "...", "trigger": "PostFileSave", "matcher": "...", "action": { "type": "command", "command": "..." } }] }
```

  必填 `version`、`hooks`、`hooks[].name`、`hooks[].trigger`、`hooks[].action.type`;選填 `description`、`matcher`、`timeout`、`enabled`、`confirm`
- B. 觸發:Prompt Submit(IDE 能擋、**CLI 不能擋**)、Agent Stop、Session Start(CLI V3;CLI 2.x 叫 Agent Spawn)、Session End、Pre Compaction(結束代碼 2 取消;CLI V3 3.1.0+)、Post Compaction、Pre Tool Use(能擋,可回 `hookSpecificOutput.updatedInput`)、Permission Request(CLI V3 3.4.0+)、Post Tool Use、File Create / Save / Delete(只算代理改的)、Pre / Post Task Execution、Manual。**JSON 裡 `trigger` 的確切字串只確認到 `PostFileSave`、`Stop`、`PreToolUse`、`PostToolUse`,其他未證實**
- 擋的方式(Shell Command 動作):結束代碼 0 → stdout 加進代理上下文;**任何非 0** → stderr 送給代理,而且 Pre Tool Use 會擋下工具、Prompt Submit 會擋下訊息。Agent Stop 能不能擋:未證實
- C. stdin:`hook_event_name`、`cwd`、`session_id`、`tool_name`、`tool_input`;Prompt Submit 的訊息在環境變數 `USER_PROMPT`。matcher:工具 ID、分類 `read` / `write` / `shell` / `web` / `spec`、`@mcp`、`@<server>`、萬用字元、正規表示式
- D. Session Start 結束代碼 0 的 stdout 加進上下文;動作 `type: "agent"` 是直接塞一段提示進對話
- E. 指令在專案根目錄跑;`timeout` 秒,預設 60,`0` = 不限
- G. Steering:`.kiro/steering/*.md`、`~/.kiro/steering/`;官方:AGENTS.md「are always included」,可放工作區根或 `~/.kiro/steering/`
- H. 子代理:內建 context gathering、general purpose 等;自訂在 `.kiro/agents/`;直接講「Use the code-reviewer agent to …」;工具名 `invoke_sub_agent`;**子代理裡 hook 觸發是各自獨立的**
- I. 記憶:沒查

### 12.2 Amp(Sourcegraph)

來源(2026-11-19):https://ampcode.com/docs/plugin-api 、 https://ampcode.com/docs/customize/agents-md 、 https://ampcode.com/docs/models-and-subagents

- A. 只有外掛:專案 `.amp/plugins/`、系統 `~/.config/amp/plugins/`;用 Bun 執行;存檔後在指令面板跑 `plugins: reload`
- B. 事件(`amp.on(event, (event, ctx) => …)`):`session.start`、`agent.start`、`agent.end`、`tool.call`、`tool.result`
  - 擋工具:`tool.call` 回 `{ action: 'reject-and-continue', message: '…' }`(放行是 `{ action: 'allow' }`)
  - 回合結束:`agent.end` 回 `{ action: 'continue', userMessage: '…' }` 再跑一輪
- C. `event.tool`、`event.input`(`Record<string, unknown>`,欄位沒列)、`event.thread.id`;判斷終端機指令用 `amp.helpers.shellCommandFromToolCall(event)`
- D. `agent.start` 回 `{ message: { content, display: true } }`
- E. `amp.$` 可以跑 shell 指令(回 `exitCode`、`stdout`、`stderr`)→ 外掛裡可以叫 `node scripts/gate.mjs`
- F. 是不是實驗、要不要信任:頁面沒寫(未證實)
- G. 原生讀 `AGENTS.md`(工作目錄和上層到 `$HOME`、子樹在讀到檔案時載入、`$HOME/.config/amp/AGENTS.md`);某層沒有 AGENTS.md 就用 `AGENT.md` 或 `CLAUDE.md`
- H. 子代理:Task(自動或直接要求);外掛可以定義自訂子代理

### 12.3 Qwen Code

來源(2026-11-19):https://qwenlm.github.io/qwen-code-docs/en/users/features/hooks/ 、 https://qwenlm.github.io/qwen-code-docs/en/users/features/sub-agents/ 、 https://qwenlm.github.io/qwen-code-docs/en/users/configuration/settings/

- A. `.qwen/settings.json`(專案)、`~/.qwen/settings.json`;結構跟 Claude Code 一樣(`hooks` → 事件 → `{ matcher, hooks: [...] }`);`disableAllHooks: true` 可全關
- B. 事件:`PreToolUse`、`PostToolUse`、`PostToolUseFailure`、`PostToolBatch`、`PermissionRequest`、`PermissionDenied`、`UserPromptSubmit`、`UserPromptExpansion`、`SessionStart`、`SessionEnd`、`Stop`、`StopFailure`、`SubagentStart`、`SubagentStop`、`PreCompact`、`PostCompact`、`Notification`、`InstructionsLoaded`、`FileChanged` 等。結束代碼 2 = 擋,stderr 回給模型;`PreToolUse` 用 `permissionDecision`(`allow` / `deny` / `ask`);`UserPromptSubmit`、`Stop`、`SubagentStop` 用 `decision`
- C. `session_id`、`transcript_path`、`cwd`、`hook_event_name`、`timestamp`、`permission_mode`;`tool_name`、`tool_input`、`tool_use_id`;`prompt`
- D. `hookSpecificOutput.additionalContext`(`SessionStart` 是否會注入:這次讀到的段落沒寫,未證實)
- E. 環境變數 `QWEN_PROJECT_DIR`、`CLAUDE_PROJECT_DIR`、`GEMINI_PROJECT_DIR`;逾時秒,指令型預設 60(寫 1000 以上會被當毫秒);專案 hooks 要先核准那份設定、或資料夾被信任才會跑
- G. 預設 `QWEN.md`(另有 `.qwen/QWEN.local.md`);`context.fileName` 可改;AGENTS.md 是否預設讀:未證實
- H. 子代理:`.qwen/agents/`、`~/.qwen/agents/`;內建 Explore 等;預設在背景跑

### 12.4 Kilo Code

來源(2026-11-19):https://kilo.ai/docs/automate/extending/plugins 、 https://kilo.ai/docs/customize/agents-md

- 只有外掛(opencode V1 那種寫法):`.kilo/plugin/`(舊 `.kilocode/plugin/`)、`~/.config/kilo/plugin/`、`kilo.json` 的 `plugin` 陣列;CLI 和 VS Code 擴充都適用
- 擋工具(官方頁面範例):

```ts
"tool.execute.before": async (input, output) => {
  if (input.tool === "read" && String(output.args.filePath).includes(".env")) {
    throw new Error("reading .env files is blocked")
  }
},
```

- `input.tool` 例:`read`、`write`、`bash`;`output.args.filePath`、`output.args.command`
- 其他 hook:`chat.message`、`permission.ask`、`shell.env`、`experimental.chat.system.transform`、`experimental.session.compacting`(往 `output.context` 加內容);事件 `session.created`、`session.idle`、`session.compacted`、`file.edited` 等
- 外掛函式參數有 `$`、`directory`、`worktree` → 可以叫外部腳本
- 指示檔:原生 `AGENTS.md`(根目錄 + 子資料夾)、`kilo.jsonc` 的 `instructions`;memory bank(`.kilo/rules/memory-bank/`)已棄用,改用 AGENTS.md

### 12.5 Factory Droid

來源(2026-11-19):https://docs.factory.com/reference/hooks-reference.md 、 https://docs.factory.com/cli/configuration/agents-md.md

- 設定:`.factory/settings.json`(`hooks` 鍵下)、`.factory/hooks.json`(直接以事件為鍵)、`~/.factory/`;Claude Code 相容格式
- 事件:`PreToolUse`(結束代碼 2 或 `permissionDecision: "deny"`)、`PostToolUse`、`UserPromptSubmit`(能擋)、`Stop`(能擋 = 繼續做)、`PreCompact`(只有手動壓縮能擋)、`SessionStart`(不能擋;純文字 stdout 或 `additionalContext` 會加進上下文)、`SessionEnd`、`SubagentStop`、`Notification`
- stdin:`session_id`、`transcript_path`、`cwd`、`permission_mode`、`hook_event_name`、`message_id`、`tool_name`、`tool_input`(`Execute` 的 `command`;`Create` / `Edit` 的 `file_path`)、`prompt`
- 工具名:`Execute`、`Read`、`Edit`、`Create`、`ApplyPatch`、`Task` 等;Claude 名稱有別名(`Bash`→`Execute`、`Write`→`Create`、`Agent`→`Task`)
- `timeout` 秒,預設 60;`onFailure: "block"`;TUI 會先問資料夾信任,`droid exec` 不問;hooks 改了會自動重新載入、不用再核准
- 指示檔:原生 `AGENTS.md`(也讀 `CLAUDE.md`)

### 12.6 Augment Auggie CLI

來源(2026-11-19):https://docs.augmentcode.com/cli/hooks 、 https://docs.augmentcode.com/cli/rules (文件標「Auggie 1.x.x, prerelease」)

- 設定:`<工作區>/.augment/settings.json`、`.augment/settings.local.json`、`~/.augment/settings.json`、系統 `/etc/augment/settings.json`(Windows:`C:\ProgramData\Augment\settings.json`)
- **只有 `PreToolUse` 能擋**(結束代碼 2,或 `hookSpecificOutput.permissionDecision: "deny"`;目前只支援 `deny`);`PostToolUse` 可加 `additionalContext`;`Stop`、`SessionStart`、`SessionEnd`、`PromptSubmit`、`Notification` 都在背景跑、不能擋;**`SessionStart` 的輸出不會加進上下文**
- stdin:`hook_event_name`、`cwd`、`conversation_id`、`workspace_roots`、`tool_name`、`tool_input`、`user_prompt`;`PostToolUse` 有 `file_changes`(`path`、`changeType`、`content`、`oldContent`)
- 工具名:`bash`、`read`、`edit`、`write`、`grep`、`find`
- 指令:`command`(經過 shell)或 `command` + `args`(不經過 shell);`${VAR}` 會展開;`timeout` **毫秒**,預設 60000;環境變數 `AUGMENT_PROJECT_DIR`;Windows 上 `.ps1`、`.sh` 不會自動執行,要把直譯器寫進指令
- 也收 Cursor 風格的事件名(`beforeShellExecution` 等)
- 指示檔:`AGENTS.md` 或 `CLAUDE.md`(兩個都有就用 AGENTS.md)、`.augment/rules/`、`.augment-guidelines`

### 12.7 Crush(Charm)

來源(2026-11-19):https://raw.githubusercontent.com/charmbracelet/crush/main/docs/hooks/README.md

- 設定在 `crushrc` / `.crushrc` 用 `hook add <Event> --command "..." [--matcher "..."] [--timeout N]`,或 JSON 的 `"hooks"` 物件(扁平:每個事件一個 `{ matcher, command }` 陣列)
- 13 個事件:`PreToolUse`、`PostToolUse`、`PostToolUseFailure`、`PermissionRequest`、`PermissionResult`、`SessionStart`、`SessionEnd`、`TurnStart`、`TurnEnd`、`StopFailure`、`Interrupt`、`PreCompact`、`PostCompact`
- 結束代碼 2 = 擋(只在 `PreToolUse`、`PreCompact`);**49 = 整輪停掉**;stdout JSON:`decision`(`allow` / `deny`)、`halt`、`reason`、`context`、`updated_input`
- stdin:`event`、`hook_event_name`、`session_id`、`cwd`、`tool_name`、`tool_input`;環境變數 `CRUSH_PROJECT_DIR`、`CLAUDE_PROJECT_DIR`、`CRUSH_TOOL_INPUT_COMMAND`、`CRUSH_TOOL_INPUT_FILE_PATH`
- 用內建的 POSIX shell 跑,Windows 不需要 Git Bash / WSL;`timeout` 預設 30 秒
- 工具和回合事件只對最上層代理觸發,子代理不觸發

---

## 13. 未證實項目總整理

| # | 項目 | 為什麼未證實 |
|---|---|---|
| 1 | Codex:`apply_patch` 的 `tool_input.command` 內容、怎麼拿到被改的檔案路徑 | 官方只寫「`Bash` and `apply_patch` use `tool_input.command`」 |
| 2 | Codex:Windows 上 hook 指令用哪個 shell 跑;`$(git rev-parse --show-toplevel)` 在 Windows 能不能用 | 官方頁只提到有 `commandWindows` 這個覆寫欄位 |
| 3 | Codex:hooks 從哪一版開始 | 官方頁沒寫版本 |
| 4 | Cursor:`preToolUse` 裡 `Write` 的 `tool_input` 欄位 | 官方只給 Shell 的例子 |
| 5 | Cursor:`timeout` 預設幾秒;專案 hooks 第一次要不要核准 | 官方只寫「platform default」;信任沒提 |
| 6 | Cursor CLI:完整支援哪些事件 | 只有更新紀錄零散提到;論壇有人回報匯入的 Claude Code hooks 在 Windows 被用錯的 shell 執行、payload 形狀不對而放行 |
| 7 | Cursor:Memories 現況 | 官方文件索引沒有這頁;第三方說併進 Rules |
| 8 | Gemini CLI:改檔工具名稱、`tool_input` 欄位、Windows 的 shell | 這次查的頁面只出現 `read_file`、`run_shell_command` |
| 9 | Gemini CLI:每個專案的私人記憶資料夾路徑 | 文件提到但沒給路徑 |
| 10 | Antigravity:結束代碼的意義、stderr、JSON 壞掉的處理、工作目錄、環境變數、Windows、信任 | 官方 hooks 頁完全沒寫 |
| 11 | Antigravity:會不會讀 `.gemini/settings.json` 裡舊的 Gemini CLI hooks | 遷移指南沒提 hooks;第三方文章的路徑互相矛盾(`.agents/config.json`、`~/.antigravity/config.json`、`~/.gemini/antigravity-cli/hooks.json`),以官方的 `.agents/hooks.json`、`~/.gemini/config/hooks.json` 為準 |
| 12 | Antigravity:記憶 / knowledge 的存放路徑 | 沒查到 |
| 13 | Copilot:`toolArgs` / `tool_input` 裡的欄位名(檔案路徑、指令);專案根目錄變數;信任機制 | 官方 hooks 參考頁沒列 |
| 14 | Copilot cloud agent:有沒有子代理 | hooks 表說 `subagentStart` 在 cloud agent 會觸發;速查表卻寫 GitHub.com 不支援子代理 |
| 15 | Copilot Memory 存在哪 | 文件沒寫是不是本機 |
| 16 | Devin:stdin 有沒有 `cwd`;改檔工具的路徑欄位;`timeout` 預設值;Windows 的 shell;`UserPromptSubmit` 能不能退回訊息;`Stop` 的 block 效果 | 官方頁沒列 / 只有範例沒有說明 |
| 17 | Windsurf 舊 Cascade hooks(`.windsurf/hooks.json`、`pre_write_code` 等)現在還能不能用 | 舊頁已轉址;現行文件只剩 `post_setup_worktree`;Cascade 已是 legacy |
| 18 | Cline:腳本檔 hooks(`.clinerules/hooks/`、`.cline/hooks/`)在各產品的支援情況、Windows 支援 | 官方已發布文件只剩一句指向 SDK Plugins;細節只在未合併的 PR #14964 和第三方 issue 裡,而且那個 PR 自己列了一堆已知問題 |
| 19 | Cline 外掛:內建工具名稱、`input` 欄位、`afterRun` 能不能讓它繼續 | 官方頁沒列 |
| 20 | opencode V2:`execute.before` 裡丟 Error 能不能擋;有沒有回合結束的 hook;外掛的執行環境、怎麼啟動子行程 | 官方 server 外掛頁沒寫 |
| 21 | Kiro:`trigger` 的完整 JSON 字串清單;Agent Stop 能不能擋;`tool_input` 欄位 | 官方 types 頁用的是顯示名稱 |
| 22 | Qwen Code:`SessionStart` 輸出會不會進上下文;預設讀不讀 AGENTS.md | 讀到的段落沒涵蓋(頁面很長、後半沒讀完) |
| 23 | Amp:外掛是不是實驗性、要不要信任 | 頁面沒寫 |
| 24 | Aider:會不會自動讀 AGENTS.md | 查的兩頁都沒提,只確認可以用 `read:` 設定 |
| 25 | 幾乎每一家:路徑有空白或中文時的官方寫法 | 只有 Claude Code 明講(exec 形式不用引號、shell 形式用雙引號);其他家沒寫。建議:腳本放在專案根的相對路徑 + 讓工具的工作目錄是專案根(Cursor、Kiro 已證實是),或用不經過 shell 的 `exec` / `args` 形式(Claude Code、Copilot CLI、Auggie 有) |

---

## 14. 來源清單(全部 2026-11-19 查詢)

**Claude Code**
- https://code.claude.com/docs/en/hooks.md
- https://code.claude.com/docs/en/memory.md
- https://code.claude.com/docs/en/sub-agents.md

**OpenAI Codex**
- https://learn.chatgpt.com/docs/hooks.md (從 https://developers.openai.com/codex/hooks 轉址)
- https://learn.chatgpt.com/docs/agent-configuration/agents-md.md
- https://learn.chatgpt.com/docs/agent-configuration/subagents.md
- https://learn.chatgpt.com/docs/customization/memories.md
- https://learn.chatgpt.com/docs/config-file/config-advanced.md
- https://learn.chatgpt.com/llms.txt

**Cursor**
- https://cursor.com/docs/hooks (也可從 https://cursor.com/docs/agent/hooks 進)
- https://cursor.com/docs/reference/third-party-hooks
- https://cursor.com/docs/rules
- https://cursor.com/docs/subagents
- https://cursor.com/docs/cli/overview 、 https://cursor.com/docs/cli/using 、 https://cursor.com/docs/cli/changelog
- https://cursor.com/llms.txt
- (非官方、只當線索)https://forum.cursor.com/t/cursor-agent-imported-claude-code-plugin-hooks-get-a-cursor-shaped-payload-so-pretooluse-gates-fail-open/173171

**Gemini CLI / Antigravity**
- https://geminicli.com/docs/hooks/ 、 https://geminicli.com/docs/hooks/reference/
- https://geminicli.com/docs/cli/gemini-md/ 、 https://geminicli.com/docs/core/subagents/ 、 https://geminicli.com/docs/tools/memory/
- https://developers.googleblog.com/en/tailor-gemini-cli-to-your-workflow-with-hooks/ (v0.26.0 預設開啟;經搜尋結果引用,沒有直接開頁)
- https://antigravity.google/docs/hooks 、 https://antigravity.google/docs/rules 、 https://antigravity.google/docs/subagents
- https://antigravity.google/docs/features?tab=cli 、 https://antigravity.google/docs/cli/gcli-migration/

**GitHub Copilot / VS Code**
- https://docs.github.com/en/copilot/reference/hooks-configuration
- https://docs.github.com/en/copilot/concepts/agents/cloud-agent/about-hooks
- https://code.visualstudio.com/docs/copilot/customization/hooks
- https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions
- https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-custom-instructions
- https://docs.github.com/en/copilot/reference/customization-cheat-sheet
- https://docs.github.com/en/copilot/reference/custom-agents-configuration
- https://docs.github.com/en/copilot/concepts/agents/copilot-cli/comparing-cli-features
- https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference
- https://docs.github.com/en/copilot/concepts/agents/copilot-memory

**Windsurf / Devin**
- https://docs.devin.ai/desktop/cascade/hooks (從 https://docs.windsurf.com/windsurf/cascade/hooks 轉址)
- https://docs.devin.ai/cli/extensibility/hooks/overview.md 、 https://docs.devin.ai/cli/extensibility/hooks/lifecycle-hooks.md
- https://docs.devin.ai/cli/extensibility/rules.md 、 https://docs.devin.ai/cli/subagents.md
- https://docs.devin.ai/desktop/cascade.md 、 https://docs.devin.ai/desktop/devin-desktop-faq.md
- https://docs.devin.ai/llms.txt 、 https://docs.devin.ai/_llms/en/desktop.txt

**Cline / Roo Code**
- https://docs.cline.bot/customization/hooks.md 、 https://raw.githubusercontent.com/cline/cline/main/docs/customization/hooks.mdx
- https://docs.cline.bot/sdk/plugins.md 、 https://docs.cline.bot/customization/plugins.md 、 https://docs.cline.bot/sdk/guides/writing-plugins.md
- https://docs.cline.bot/customization/cline-rules.md 、 https://docs.cline.bot/features/subagents.md 、 https://docs.cline.bot/llms.txt
- https://github.com/cline/cline/pull/14964 (未合併的文件 PR)、 https://github.com/cline/cline/issues/14186
- https://roocodeinc.github.io/Roo-Code/ (從 https://docs.roocode.com/ 轉址)

**opencode**
- https://opencode.ai/docs/plugins/ 、 https://opencode.ai/docs/build/plugins 、 https://opencode.ai/docs/build/plugins/server 、 https://opencode.ai/docs/build/plugins/migrate-v1
- https://opencode.ai/docs/rules/ 、 https://opencode.ai/docs/agents/ 、 https://opencode.ai/docs/permissions/

**Aider**
- https://aider.chat/docs/config/options.html 、 https://aider.chat/docs/usage/conventions.html

**其他**
- Kiro:https://kiro.dev/docs/hooks/ 、 https://kiro.dev/docs/hooks/types/ 、 https://kiro.dev/docs/hooks/actions/ 、 https://kiro.dev/docs/hooks/examples/ 、 https://kiro.dev/docs/steering/ 、 https://kiro.dev/docs/custom-agents/subagents/
- Amp:https://ampcode.com/manual 、 https://ampcode.com/docs/plugin-api 、 https://ampcode.com/docs/customize/agents-md 、 https://ampcode.com/docs/models-and-subagents
- Qwen Code:https://qwenlm.github.io/qwen-code-docs/en/users/features/hooks/ 、 https://qwenlm.github.io/qwen-code-docs/en/users/features/sub-agents/ 、 https://qwenlm.github.io/qwen-code-docs/en/users/configuration/settings/
- Kilo Code:https://kilo.ai/docs/automate/extending/plugins 、 https://kilo.ai/docs/customize/agents-md
- Factory Droid:https://docs.factory.com/reference/hooks-reference.md 、 https://docs.factory.com/cli/configuration/agents-md.md
- Augment Auggie:https://docs.augmentcode.com/cli/hooks 、 https://docs.augmentcode.com/cli/rules
- Crush:https://raw.githubusercontent.com/charmbracelet/crush/main/docs/hooks/README.md
