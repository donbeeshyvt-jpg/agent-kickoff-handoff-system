# Conversation Log

> **這個檔是做什麼的**：記下使用者說過的話，讓新接手的窗口知道對話進行到哪。分兩塊：最上面的 Active Summary（人整理的現況），下面的 Log Entries（自動記的原話）。
> **誰維護**：Log Entries 由指令自動加（總控收到交代用 `kh todo add`，它會一起記；其他窗口直接收到使用者的話用 `kh log-prompt`），不要手改；Active Summary 由總控（`control`）維護。
> **什麼時候更新**：Log Entries 在使用者交代事情的那一回合就加一筆（不管用的是哪一家 AI 工具，都是窗口自己下指令）；Active Summary 在每個有實質進展的回合結束時更新。
>
> - 指令加的項目長這樣：`### YYYY-MM-DD HH:MM:SS — CONV-NNN(<窗口 id>)`，下面是使用者那句話（太長會截短）。這種登記指令（`kh todo add`、`kh log-prompt` 這類）**只寫檔，不會當下提交**。正式運作之後，這個檔（整個檔，連同總控改過的 Active Summary）由 `kh` 自己在主電腦下一次送分支、收分支、推主線、工單 `done` 的時候登記進主線（提交訊息開頭是半形冒號的 `紀錄:`），不跟著分支走；**任何人（包括總控）都不可以手動在主線提交它**，提交檢查會擋。開工階段（版本定位之前）還沒有主電腦、指令不會登記，才由總控限定路徑直接提交（只提交這幾個登記的檔），收到登記之後盡快提交；沒提交之前，這些登記只在這台電腦的工作資料夾裡。
> - `kh log-prompt` 帶 `--question` 時（使用者是回答總控問的題目），這一筆除了使用者原話，還會多記三行：「回答的題目」「當時的選項」「怎麼問的」；使用者原話那一行照舊只放他的原字。沒帶 `--question` 就只記原話。
> - Email 會自動遮成 `•••@•••`。金鑰、密碼不要貼進對話。
> - 總控：`node tools/kickoff/kh.mjs todo add --text "<使用者原話>" --window control`（同時進交辦清單）。其他窗口：`node tools/kickoff/kh.mjs log-prompt "<使用者的話>" --window <id>`，再寫進回報單交給總控登記交辦。

Last updated: {{DATE}}

## Active Summary
<!-- 總控維護。保持四行、十行以內。舊的內容直接蓋掉，歷史在下面的 Log Entries 和 REQUEST_LOG。 -->

最新方向 / Latest direction：（開工包剛建立）等使用者開始開工訪談。
最近修正 / Recent corrections：（還沒有）
未決問題 / Open questions：（還沒有）
最近批准 / Recent approvals（APPROVED-NNN refs）：（還沒有）

## Log Entries
<!-- kh todo add 和 kh log-prompt 會把新的項目加在這一節最後。不要手改舊的項目。 -->
