# Delite Util 技術リファレンス

AI エージェントおよび開発者向けの技術仕様メモです。利用者向けの概要は [`README.md`](README.md)、機能別の画面仕様は [`FEATURES.md`](FEATURES.md)、変更履歴は [`CHANGELOG.md`](CHANGELOG.md)、ライセンスは MIT（[`LICENSE`](LICENSE)）を参照してください。

## プロジェクト概要

- Manifest V3 準拠の Chromium 系拡張機能（素の JavaScript で実装、ビルド手順なし）
- 主対象サイト: `https://dlt.kitetu.com/`
- ページ輪郭機能（`page_outline`）は初期値オフ。オン時のみ、ツールバー操作を起点に任意の `http` / `https` ページへスクリプトを注入する
- 非公開・未文書化のエンドポイントと公式 UI の内部実装を利用する非公式拡張機能であり、デライト運営とは無関係
- バージョンおよび権限の正は [`manifest.json`](manifest.json)
- アクセス解析、広告、外部サーバー送信、リモートコード読み込みは行わない

## ファイル構成と実行コンテキスト

| ファイル | コンテキスト | 役割 |
| --- | --- | --- |
| `manifest.json` | MV3 | エントリポイント、権限、コンテンツスクリプト定義 |
| `content.js` | デライト上・`MAIN` world・`document_start` | XHR フック、公式 UI パッチ、自動引き入れ、吹き描き、削除ボタン、入力欄補助、重複警告 |
| `bridge.js` | デライト上・isolated world・`document_start` | `chrome.storage.local` の設定を `window.postMessage` で `content.js` へ中継し、`localStorage` へミラー |
| `background.js` | Service Worker | デライト宛て `fetch` プロキシ、ツールバー操作のルーティング、設定タブ遷移、ページ輪郭の切り替え・注入 |
| `page_outline.js` | 非デライト `http` / `https`・オンデマンド注入 | Shadow DOM によるページ輪郭バー、チップ、吹き描き、ページ輪郭の検索・作成 |
| `who_settings.js` / `who_settings.css` | `https://dlt.kitetu.com/who*` | `/who` ページ上の「Delite Util」設定タブ |
| `README.md` | リポジトリ | 利用者向けドキュメント |
| `README.ai.md` | リポジトリ | 本技術リファレンス |
| `FEATURES.md` | リポジトリ | 機能別の詳細仕様とスクリーンショット |
| `docs/images/` | リポジトリ | `FEATURES.md` で参照するスクリーンショット |
| `CHANGELOG.md` | リポジトリ | 変更履歴 |
| `LICENSE` | リポジトリ | MIT ライセンス |

`tools/`、`dist/`、`references/`、テストプロファイル、`registration.json`、`status.json`、`*.local.*` などは `.gitignore` で除外されている。ローカル専用のツールや認証情報を含み得るため、コミットしないこと。

## 設定ストレージと同期

設定は `chrome.storage.local` を正とし、`/who`、`bridge.js`、`background.js`、`page_outline.js` が参照する。

| 論理キー | `chrome.storage.local` キー | `localStorage` キー | 既定値 | カテゴリ | 設定画面の項目名 |
| --- | --- | --- | --- | --- | --- |
| `enabled` | `dltUtilEnabled` | `dlt_util_enabled` | `true` | 全体 | Delite Util 全体 |
| `knm` | `dltUtilKnm` | `dlt_util_knm` | `true` | 描写 | 知名の自動引き入れ |
| `dln` | `dltUtilDln` | `dlt_util_dln` | `false` | 描写 | 描写の自動引き入れ |
| `copy_dln` | `dltUtilCopyDln` | `dlt_util_copy_dln` | `true` | 描写 | 描写の全コピー |
| `brace_tab` | `dltUtilBraceTab` | `dlt_util_brace_tab` | `true` | 描写 | 描写に {} を挿入 |
| `nameless` | `dltUtilNameless` | `dlt_util_nameless` | `true` | 描写 | 無名無描写 |
| `are_button` | `dltUtilAreButton` | `dlt_util_are_button` | `true` | 描写 | 「あれ」ボタン |
| `warn_duplicate` | `dltUtilWarnDuplicate` | `dlt_util_warn_duplicate` | `true` | 描写 | 同名輪郭の警告 |
| `link_field` | `dltUtilLinkField` | `dlt_util_link_field` | `true` | 引き入れ欄 | 前景・後景欄の文字列引き入れ |
| `prevent_self` | `dltUtilPreventSelf` | `dlt_util_prevent_self` | `true` | 引き入れ欄 | 自分自身を前景・後景に引き入れない |
| `field_hover_focus` | `dltUtilFieldHoverFocus` | `dlt_util_field_hover_focus` | `true` | 引き入れ欄 | 前景・後景欄のホバーフォーカス |
| `draw_form` | `dltUtilDrawForm` | `dlt_util_draw_form` | `true` | 描出フォーム | 描出フォームでの引き入れ |
| `draw_top` | `dltUtilDrawTop` | `dlt_util_draw_top` | `false` | 描出フォーム | 描出フォームを一番上に |
| `hover` | `dltUtilHover` | `dlt_util_hover` | `true` | ホバー | ホバーを吹き描きに置き換え |
| `delete_button` | `dltUtilDeleteButton` | `dlt_util_delete_button` | `true` | 輪郭の編集 | 輪郭の削除ボタン |
| `page_outline` | `dltUtilPageOutline` | - | `false` | ページ輪郭 | ページ輪郭を使う |
| `page_public` | `dltUtilPagePublic` | - | `false` | ページ輪郭 | ページ輪郭を公開する |

- `content.js` はページの `MAIN` world で動作し `chrome.storage` へ直接アクセスできないため、`bridge.js` が設定値を受け取って `localStorage`（`dlt_util_*`）へミラーし、`window.postMessage` で通知する。
- `bridge.js` は起動時に削除済み機能の残存キー（`dltUtilAiApiKey`、`dltUtilAiModel`、`dltUtilAiProvider`、`dltUtilAiGenerate`、`dltUtilRelationSync` および `dlt_util_relation_sync`）をクリーンアップする。

### 依存関係と独立性

- `enabled` は全機能のマスタースイッチであり、すべての機能および描出後のスクロール位置保持（`preserve_list_position_after_draw()`）を制御する。
- `are_button` の設定画面上の前提は `nameless` のみ（同一カテゴリ内）。`nameless` がオフの間はスイッチが無効化されるが保存値は保持され、再有効化時に復元される。なお、描出フォーム内の「あれ」ボタン表示には `draw_form` も必要。
- `page_public` の前提は `page_outline` のみ。`page_outline` がオフの間は保存値を保持したままスイッチが無効化される。
- `page_outline` は初期値オフであり、ページ輪郭機能全体のゲートになる。`page_outline.js` はオンかつツールバーが押されたときにだけ動的に注入される。
- 引き入れ欄の制御分担:
  - 通常の輪郭の欄: `link_field`
  - ページ輪郭のバー内の欄・ページ輪郭の吹き描き内の欄: `link_field`
  - 描出フォームの欄: `draw_form`（`link_field` とは独立）
  - サイト上の吹き描き内の欄: `hover`（`link_field` とは独立）
- `prevent_self` と `field_hover_focus` は全引き入れ欄に共通のポリシーであり、これらをオフにしても自動引き入れ機能自体は停止しない。

## 設定と実装の対応

| カテゴリ | 設定画面の項目名 | 主な変更・実装内容 |
| --- | --- | --- |
| 全体 | Delite Util 全体 | XHR フック、拡張 UI、公式関数パッチ、描出後の一覧位置保持 |
| 描写 | 知名の自動引き入れ | 知名内 `{...}` の検索・作成・前景引き入れ、波括弧除去、書き直し時の知名変更対応 |
| 描写 | 描写の自動引き入れ | `dln` 内 `{...}` の1段正規化、名前のみリンクの検索・作成・前景引き入れ |
| 描写 | 描写の全コピー | `.dln` 右端のコピーボタン、全選択、クリップボードコピー |
| 描写 | 描写に {} を挿入 | `textarea.src` 選択時の Tab キーによる `{}` / `｛｝` トグル |
| 描写 | 無名無描写 | 空欄または「無名無描写」での描出、書き直し空欄時のゼロ幅空白による削除回避 |
| 描写 | 「あれ」ボタン | 前景・後景欄右端のボタンによる無名無描写輪郭の作成・引き入れ |
| 描写 | 同名輪郭の警告 | 保存ボタン／Ctrl+Enter 時の同名確認と二段階クリック制御 |
| 引き入れ欄 | 前景・後景欄の文字列引き入れ | 通常の輪郭・ページ輪郭（バーおよび吹き描き内）での名前／`K#...` 解決 |
| 引き入れ欄 | 自分自身を前景・後景に引き入れない | 自分自身の知番の引き入れ除外 |
| 引き入れ欄 | 前景・後景欄のホバーフォーカス | 入力欄・リンクアイコンのホバーによるフォーカス制御 |
| 描出フォーム | 描出フォームでの引き入れ | `#drw` の引き入れ欄・公式チップ化・D&D・下書き保存復元・名前／`K#...` 解決 |
| 描出フォーム | 描出フォームを一番上に | 一覧ページ先頭への `#drw` 移動および復元 |
| ホバー | ホバーを吹き描きに置き換え | 吹き描き表示、公式ミニ抑止、サイト上吹き描き内欄、輪符コピー、編集無効化 |
| 輪郭の編集 | 輪郭の削除ボタン | 書き直し画面の「完了」横の二段階削除ボタン |
| ページ輪郭 | ページ輪郭を使う | ページ輪郭のオン・オフ制御、非デライトページへの動的注入・表示切替 |
| ページ輪郭 | ページ輪郭を公開する | ページ輪郭本体およびページ輪郭欄から新規作成する輪郭の `upub`（`0` / `14`）切り替え |

## 動作仕様・コントラクト

### ツールバー操作

- ポップアップは持たず、すべてのクリックを `chrome.action.onClicked` で処理する。
- デライト上のタブでは、現在のタブを `https://dlt.kitetu.com/who#dlt-util` へ遷移させて「Delite Util」タブを開く。
- `page_outline` がオフのときは、どのサイトからクリックしても現在のタブで上記設定 URL を開く。
- `page_outline` がオンのときは、デライト以外の `http` / `https` ページでページ輪郭の表示を切り替える（デライト上や非 HTTP ページでは設定 URL を開く）。
- `page_outline.js` は静的 `content_scripts` に含めず、`background.js` が `chrome.scripting.executeScript` で必要時に注入する。

### 通常の前景・後景欄

- Enter またはクリックで名前／`K#...` を解決して引き入れる。
- モバイル環境では、文字が入っていて未フォーカスの欄に対し、1回目のタップでフォーカス、2回目のタップで引き入れを実行する。
- 引き入れ処理中も入力欄は `disabled` にせず `aria-busy` と不透明度のみを変更し、フォーカスとモバイルキーボードを維持する。
- 同名候補が複数ある項目は「複数描出あり」と表示して欄に残し、解決できた項目だけを引き入れる。
- `prevent_self` がオンのときは自分自身の知番を除外する。
- `link_field` がオフのときは公式の欄処理に委ね、`{A}{B}` 等もそのまま渡して現在のタブでデライト検索ページを開く。

### 描出フォーム

- `draw_form` で制御され、`link_field` とは独立して名前／`K#...` を解決する。
- 解決した知番は公式の描出フォーム用チップとして追加され、`localStorage` へ下書き保存されてリロード後も復元される。
- 名前のみのドラッグデータもドロップ可能。
- `draw_form` がオフのときは公式の描出フォーム UI を置き換えない。

### ホバー・吹き描き

- `hover` で制御される。サイト上では吹き描き内の入力欄も `hover` に従うが、ページ輪郭の吹き描き内の入力欄は `link_field` を参照する。
- 吹き描き内の `.drg.in` / `.drg.out` ボタンで、基準輪郭とホバー対象輪郭の関係を引き入れ・引き外しする。ページ輪郭では変更後にバーの関係一覧・件数を更新し、対象階層の吹き描きを閉じる（親階層があれば再読み込みする）。
- チップの `{}` コピーは `hover` の一部として動作する。サイト上では公式の PC 向けチップコピーは独立して残るが、吹き描き内の見出しコピーおよびモバイルでのチップタップコピー、ならびにページ輪郭での輪符コピーは `hover` に連動する。
- ページ輪郭はホストの `data-dlite-theme` 属性でデライトのライト／ダークテーマに追従する。取得した公式 CSS 内の `:root` と `body.drk` セレクタ（変数定義だけでなく暗色用アイコン反転・グラデーション・配色・コピー表示色を含む）をすべて Shadow DOM の `:host([data-dlite-theme="dark"])` 等へ書き換えて適用し、再表示時やウィンドウ復帰時にテーマを再同期する。
- ページ輪郭の吹き描きにおける `.shdw.btm` は公式仕様に合わせて位置を固定したまま `.mxmz` / `.mnmz` を切り替え、展開時は `.dln` に `.xpd` を付与する。`.shdw.top` はスクロール位置に応じた上部グラデーションのみを担当し、スクロール可能な描写には下部余白 24px を確保する。
- ページ輪郭の吹き描きでは見出し・チップとも `{}` の1回目クリックでコピーし（チップではクリック時にプレビュー表示も開始）、`cpd` / `seld` を付与して公式風のチップを表示する。また見出し・チップの知名クリックは検索遷移せず知名のみ（`data-src`）をコピーし、`K#` 記号クリックで知番のみをコピーする。
- ページ輪郭のホバー状態は公式に準拠する（見出し知名ホバーで `.knm.seld`、見出し／チップの `{}` ホバーで `.seld` と「クリックでコピー」、チップ知名ホバーで `.knm.seld` と `.mini_b`、見出し `K#` 記号ホバーで「クリックでコピー」）。
- 吹き描き内の輪郭は編集不可とする。サイト側では `content.js` が Ctrl/⌘+ダブルクリックおよびタッチダブルタップの公式編集導線を抑止し、ページ輪郭側では編集案内を表示しない。
- ドラッグペイロードは公式と同等（`application/json` に `{ikon, kno_fg, kno_bg}`、`text/plain` に `ikon`）。通常アンカーはネイティブドラッグを使い、見出し知名と `{}` ノブは mousedown 時に `draggable` を付与する。吹き描き内の前景・後景欄へのドロップにも対応する。
- 子ホバーを開いた際、`position_panel` が再計算のために `max-height` を一時解除しても、親パネル外側の `scrollTop` を退避・復元する。
- 入れ子ホバーはサイト側・ページ輪郭側とも段数制限なし。
- ページ輪郭の吹き描き閉じ判定はサイトに合わせ、パネル外へ出てから一定時間後（吹き描き 400 ms、公式ミニ 220 ms）にポインタ位置を再検査し、パネルやミニの上にカーソルが戻っていれば閉じない。子パネルを閉じるときも別チップの保留中ホバーは取り消さない。

### ページ輪郭

- `page_outline` で制御され、初期値はオフ。`page_outline.js` はオン時のツールバー操作でオンデマンド注入される。
- オーバーレイを表示した時点で `ensurePageOutline()` が実行され、ページタイトル（空ならホスト名または正規化 URL）を `『...』` とした知名、および正規化 URL を持つ既存輪郭を検索し、なければ作成する。
- URL の変化は 500 ms 間隔（および `popstate`）で監視し、パスやクエリが変わった（SPA 遷移など）場合はオーバーレイを閉じる（ハッシュのみの変更は維持）。検索中・表示中に旧 URL のページ輪郭を誤採用しないよう URL 一致を検証する。
- バー上のチップはデライトの JSON 関係エンドポイントの応答（最大 10 件の `oln`）を表示し、件数表示には API が返す総件数 `cnt`（自分自身を除外補正したもの）を用いる。
- ページ輪郭のリンクアイコン（`⇒`）はデライトの前景一覧（`/?bg=...`）／後景一覧（`/?fg=...`）を指す。PC の通常クリックでは入力欄を開き（`Shift`+クリックで無名無描写引き入れ）、モバイルでは欄表示済みの再タップで一覧へ遷移する。
- `link_field` がオフのときは、入力文字列（`K#...` を含まない場合）を加工せずデライトの検索・新規描出画面を**新しいタブ**で開く（通常輪郭での現在タブ遷移と異なる）。
- モバイルでは欄外タップでフォーカスだけを外し入力欄を閉じないが、デスクトップでは外側ポインタ押下で欄を閉じる。
- `page_public` は `pageUpub()` を通じて `ensurePageOutline()`、`createOutlineByName()`、`createNamelessTarget()` に適用される。

### 輪郭の削除ボタン

- `delete_button` で制御される（オン・オフ対象は拡張機能が追加するボタンのみ）。
- 公式の保存ボタン（`.sv`）を複製し `.udrw` を付与した二段階確認ボタン。フォーカス時も公式の `.sv:focus` の青背景に上書きされないよう赤系配色を強制する。
- デライト公式の「知名・描写を両方空にして保存する削除フロー」はこれとは独立して利用可能（`nameless` がオフのときに動作）。

## デライトとの連携仕様

- 新規作成・複数関係引き入れ: `POST /?fmt=stt`（`ego`, `knm`, `dln`, `upub`, `fg_drg_in`, `bg_drg_in`）
- 単一関係変更: `POST /KNo.OWNER/ID`（`drg_in` / `drg_out`）
- 輪郭・関係取得: `GET /KNo.OWNER/ID?fg` / `?bg` / `?fmt=JSON`
- 名前検索: `GET /?kw=...&fmt=JSON`
- 主な公式セレクタ: `.bln`, `.mg`, `.oln`, `.ikon`, `.drg_in`, `.sgn_bg`, `.sv`, `.udrw`, `button.drg`, `.mini`
- `MAIN` world から参照する公式グローバル: `ae`, `ae.DG`, `ae.KNEST`, `ae.oln`, `ae.bln`
- ページ輪郭用公式アセット: 公式 CSS・HTML・SVG アイコンスプライトはリポジトリに同梱せず、実行時に `dltFetch` 経由でデライトから取得して Shadow DOM に展開する。

## テストとローカル開発ツール

- `tools/edge/` はローカル専用（`.gitignore` 対象）で、Edge 自動操作・専用テストプロファイル・ログイン／確認／描出／削除コマンド等を含む。
- テスト用アカウント情報、プロファイル、`registration.json`、`status.json`、`references/*.local.*` は絶対にコミットしない。
- **テスト用輪郭の公開防止手順**:
  - テスト輪郭は必ず未公開（`upub=14`）で作成する。
  - アドホックな Playwright テストを実行する前に、テストプロファイルの公式描出フォーム既定値 `Aejs_DG_upub__<ego>` を `"14"` に設定する（未設定だと公式フォームが公開輪郭を作成するおそれがある）。
  - テスト終了後はログアウト状態から自輪郭の公開状態を監査し、公開状態のテスト輪郭が残っていれば `POST /KNo...` に `upub=14` を送って非公開へ戻す。ローカルの `tools/edge/private_outlines.py --fix` でこれらを一括実行できる。
- ページ輪郭のテスト時は、初期値がオフのため `dltUtilPageOutline` を明示的に有効化する。
- 基本のローカル確認コマンド:
  - `node --check background.js bridge.js content.js page_outline.js who_settings.js`
  - `python3 -m json.tool manifest.json`
  - 設定画面・引き入れ欄・ページ輪郭・吹き描きボタン等の Playwright スモークテスト

## 公開・セキュリティ上の留意点

- 追跡対象ソースコード内に API キー、パスワード、Cookie、秘密鍵等のハードコードはない。
- `manifest.json` はページ輪郭機能の任意ページ動作・通信のため `http://*/*` および `https://*/*` のホスト権限を要求している（機能自体は初期オフ、スクリプトもオンデマンド注入）。
- `content.js` は公式 `ae` オブジェクト取得のため静的な `window.eval("typeof ae !== 'undefined' ? ae : null")` を含む。リモートコードではないが、ストア審査で確認対象になり得る。
- 取得したデライト HTML は `script` / `style` / `iframe` / `object` / `embed` および `on*` / `javascript:` 属性を除去したうえで DOM に挿入している（`srcset` やインライン `style` 等を含むサニタイズ境界は継続確認対象）。
- 本拡張機能は非公式・非提携であり、[`README.md`](README.md) に免責事項を明記している。ライセンスは MIT（[`LICENSE`](LICENSE)）。
