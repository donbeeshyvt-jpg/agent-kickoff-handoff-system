# src/web/：網頁介面

> 這個檔是做什麼的：說明開工包附的網頁基底（純 HTML / CSS / JS，零依賴、不用框架和建置工具）放了什麼、怎麼打開看、怎麼跑測試和靜態檢查、設定檔要怎麼設。
> 誰維護：前端工程師（`frontend-engineer`）。
> 什麼時候更新：基底被改掉、換掉或刪掉；頁面、樣式檔、程式檔多了或改名；打開或檢查的方式改了。

## 裡面有什麼

| 檔 | 做什麼 |
|---|---|
| `index.html` | 示範頁：跳到主要內容的連結、地標（頁首 / 導覽 / 主要內容 / 頁尾）、標題階層、開頭的導讀、一張新增筆記的表單、一個可以切換「載入中 / 空的 / 錯誤 / 有資料」的清單、外觀三選一 |
| `styles/tokens.css` | 設計變數三層（原始 → 語意 → 元件）；淺色、深色兩套；對比檢查的標記 |
| `styles/base.css` | 重設、排版（中文內文字級、行高、行長）、版面和間距、焦點樣式、減少動態 |
| `styles/components.css` | 按鈕、表單欄位、提示、清單卡片、狀態區塊、主題切換 |
| `scripts/validate.js` | 表單的檢查規則（純函式，Node 也測得到） |
| `scripts/app.js` | 狀態切換、表單驗證、外觀切換、清單換樣子時報讀念的摘要。上半是邏輯（不碰畫面，Node 也測得到），下半是畫面 |
| `serve.mjs` | 本機看示範頁用的小伺服器（零依賴） |

每一樣的設計理由、變數清單、元件狀態，寫在 `docs/DESIGN_SYSTEM.md`。

## 怎麼打開看

- **直接雙擊 `index.html`**：看得到全部的文字、表單和清單。但網址是 `file://` 時，瀏覽器為了安全不讓頁面載入 ES 模組的程式，所以「切換清單的樣子」和「外觀」兩組按鈕不會出現，表單用瀏覽器內建的必填檢查。這是故意的：沒有程式，頁面也要能看、能用。
- **要看全部功能**：在專案根目錄跑

  ```
  node src/web/serve.mjs
  ```

  再用瀏覽器打開它印出來的網址（預設 `http://127.0.0.1:4173/`）。只綁本機，只送 `src/web/` 裡的檔。按 Ctrl + C 停止。埠被占用時給一個別的：`node src/web/serve.mjs 5000`。

## 怎麼跑測試和靜態檢查

在專案根目錄（需要 Node 18 以上，不用 `npm install`）：

```
node --test                              全部測試（含 tests/web/ 的三份）
node --test tests/web/validate.test.mjs  只跑表單檢查規則的測試
node --test tests/web/app.test.mjs       只跑示範頁邏輯的測試（清單狀態、報讀摘要、外觀三選一）
node tests/web/static-check.mjs          介面的靜態檢查（每一項印一行）
node tests/web/static-check.mjs --strict 「要人工確認」的也當成沒過
node tests/lint.mjs                      程式的語法和機械規則
npm run check                            上面全部一次跑完（有 npm 時）
```

`node --test` 不能給資料夾當參數（例 `node --test tests/web/` 會失敗）：給檔名，或給加引號的萬用字元（`node --test "tests/web/*.test.mjs"`）。

靜態檢查看的東西：`<html lang>`、`<title>`、viewport（不能禁止放大）、剛好一個 `<h1>`、標題不跳級、每個欄位有 `<label>`、圖有 `alt`、第一個可以聚焦的是跳到主要內容的連結、剛好一個 `<main>`、沒有正數的 `tabindex`、id 不重複、`aria-describedby` / `aria-labelledby` 指得到；CSS 有處理減少動態和深色模式、拿掉焦點外框的地方有替代樣式、`tokens.css` 裡標了「對比：A / B >= 數字」的每一組在淺色和深色都達到門檻；每一條改顏色或加底線的 `:hover` / `:active` 規則，變化後的字和底至少 4.5、跟一般狀態比的變化至少 3（只換一點點底色會被擋）。算不出來的（半透明、`oklch()`、`color-mix()`、變數找不到）印「要人工確認」，**不算通過**。

它只看原始碼。**用鍵盤走一遍、用螢幕報讀器聽一遍、在 320px 到最寬的各種寬度看一遍、深色模式看一遍、放大到 200% 看一遍**，是美術檢查的工作（`doc/skills/frontend-engineer/美術包/`），不能用這支取代。

## 效能（量過的數字）

照前端工程師 `美術包/13-效能.md` 能量的量。在系統暫存資料夾的複本上，用 `serve.mjs` 打開，在 AI 工具內建的瀏覽器裡量（量到的是本機、不壓縮、不快取 `cache-control: no-store` 的條件）。

| 項目 | 量到的 | 說明 |
|---|---|---|
| 檔案大小（沒壓縮） | `index.html` 8.9 KB;`tokens.css` 14.6 KB、`components.css` 9.0 KB、`base.css` 6.4 KB;`app.js` 14.2 KB、`validate.js` 5.3 KB；合計 58.4 KB | 大半是註解。沒有第三方程式、沒有框架 |
| 請求數 | 6 個（1 個 HTML、3 個樣式檔、2 個程式檔） | `<head>` 寫了空的網站圖示，不會多一個 `/favicon.ico` 的 404。正式上線想少兩個請求，可以把三個樣式檔合成一個 |
| 擋住第一次繪製的 | 3 個樣式檔（在 `<head>`）；程式是 `type="module"`，本來就延後執行，不擋 | 防閃白的那一小段行內程式只讀一個 localStorage 值 |
| 圖片 | 沒有 | 之後加圖照設計系統第 9 節：寫 `width` / `height`、首屏以外 `loading="lazy"` |
| 字型 | 不載入網頁字型，用系統字（含繁中常見字型） | 沒有字型下載，也就沒有換字造成的跳動（`13` R13-04） |
| 會造成版面位移的寫法 | 頁面打開時沒有：沒有圖片、沒有網頁字型、沒有程式插進來的橫幅；有程式時第一次畫的清單跟 HTML 裡寫好的一樣 | 按按鈕之後 500 毫秒內的變化不算位移（`13` §3） |
| 唯一會在操作之後才移動的地方 | 按「重新讀取」之後 1.2 秒，清單從錯誤區塊（187px 高）換成兩張卡片（272px 高），下面的段落往下移 85px | 讀取中已經撐住原本的高度（不會先縮再撐）；讀完內容真的變多，往下推是內容本身。真的專案要照 `13` R13-10 替清單預留高度，或讓清單在最下面 |
| LCP、CLS、TBT 的數值 | **沒有量到**：量的時候瀏覽器面板在背景，瀏覽器不回報繪製和位移的紀錄；也沒有用手機條件（網路、處理器降速）量 | 美術檢查時要在手機條件下實際量三次（`19` 階段 6），這一列不能拿來當通過的證據 |

## 設定檔要怎麼設

`kickoff.config.json`:

```json
"paths": { "src": ["src"], "tests": ["tests"], "ui": ["src/web/**"] },
"checks": { "test": "node --test", "build": "", "lint": "node tests/lint.mjs && node tests/web/static-check.mjs" }
```

- `paths.ui` 設成 `["src/web/**"]`：工單的 `scope_src` 碰到這裡，那張工單就一定是介面工單（`ui: true`），由前端工程師當 `lead`，而且要過美術檢查。開工時用 `new-project.mjs --base web`（或 `node+web`）複製基底，`paths.ui` 會自動設好；沒有的話由總控手動設。
- 介面放到別的資料夾時，`paths.ui`、`docs/DEV_METHOD.md` 第 2 節、這份說明一起改。

## 第一張介面工單可以怎麼處理它

改它、換掉它、直接刪掉，三種都可以，由規劃師在工單寫清楚；一樣要走完整流程（副工程師先寫會失敗的測試、前端工程師實作、副工程師驗收、美術檢查、產品經理複查）。

- 留下來的通常是：`styles/tokens.css` 的三層結構和對比標記、`base.css` 的排版和焦點樣式、`serve.mjs`、`tests/web/static-check.mjs`。
- 換掉配色或字體：改 `tokens.css` 的原始層和語意層，同時改 `docs/DESIGN_SYSTEM.md` 第 3、4 節，跑一次靜態檢查確認對比。
- 改用框架或建置工具：要先有工單、寫 `docs/DECISION_LOG.md`、使用者同意（會新增依賴）。

## 不要做的事

- 不在元件樣式裡直接寫色碼或刻度以外的間距；用 `tokens.css` 的變數。
- 不拿掉焦點外框而不給替代樣式；不用正數的 `tabindex`。
- 不用佔位字當標籤；不在使用者打字的當下跳錯。
- 截圖、設計稿、量到的數字不放這裡：設計稿和做畫面時自己截的圖放 `doc/data/design/`（一張工單一個資料夾 `doc/data/design/WO-NNNN/`）；美術檢查的紀錄是 `doc/data/reviews/WO-NNNN/美術檢查.md`，它的截圖和量測放 `doc/data/design/reviews/WO-NNNN/`。
