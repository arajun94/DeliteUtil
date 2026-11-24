# Windows Edge 自動操作

Windows 側の Python + Playwright で、**専用プロファイルの Microsoft Edge** を操作するための開発用ハーネスです。通常の Edge プロファイルには触れません。

## 前提

- Windows に Microsoft Edge がインストールされている
- Windows 側の Python 3.11 以降
- Windows 側に Playwright がインストール済み

```powershell
python -m pip install --user playwright
```

`channel="msedge"` を使うため、Playwright 用のブラウザ本体は不要です。

## 初回セットアップ

WSL 側で拡張機能とスクリプトを Windows にコピーします。

```bash
cd /home/arajun/dlt_util
bash tools/edge/sync.sh
```

次に、WSL から Windows Python でログイン用スクリプトを起動します。

```bash
powershell.exe -NoProfile -Command "python C:\Users\arajun\AppData\Local\DliteAutomation\edge_automation.py login"
```

表示された Edge ウィンドウでデライトに手動でログインしてください。ログインを検出するとスクリプトは終了します（最大10分待機）。

- 専用プロファイル: `C:\Users\arajun\AppData\Local\DliteAutomation\TestAccountProfile`
- ステータス: `C:\Users\arajun\AppData\Local\DliteAutomation\status.json`

ログインセッションは専用プロファイルに保存されます。通常の Edge の Cookie やプロファイルは使用しません。

**テスト用アカウントの資格情報は `references/test-account.local.md`（スキル側のローカル秘密ファイル）に保存されています。テスト用輪郭は必ず `upub=14`（未公開）で描出してください。**

## 状態確認

```bash
powershell.exe -NoProfile -Command "python C:\Users\arajun\AppData\Local\DliteAutomation\edge_automation.py check --url https://dlt.kitetu.com/"
```

以下を JSON で出力します。

- 現在の URL
- ログイン中の ego（`#ego[data-kno]`）
- 拡張機能の有効状態（`localStorage.dlt_util_enabled`）
- ページタイトル

## テスト用輪郭の描出（必ず未公開）

```bash
powershell.exe -NoProfile -Command "python C:\Users\arajun\AppData\Local\DliteAutomation\edge_automation.py draw"
```

- 作成フォームで `upub_14` を選択
- ネットワークレベルで `POST /?fmt=stt` を検査し、`upub=14` 以外の作成リクエストは**中断**します
- 成功時は新しい輪郭の知番・知名・描写を JSON で出力し、`status.json` に保存します
- テスト用の非機密な内容だけを使用してください

## 書き直し画面の削除ボタンの自動テスト

輪郭ページで書き直し画面を開き、「完了」横の削除ボタンを2回クリックします。

```bash
powershell.exe -NoProfile -Command "python C:\Users\arajun\AppData\Local\DliteAutomation\edge_automation.py edit-delete --url https://dlt.kitetu.com/KNo.CA3F/<ID>"
```

- 公式の `btn.sv` コンポーネントを複製した削除ボタンが `.dlt-util-delete` として注入されることを確認
- 1回目で「本当に削除」、2回目で公式の `.udrw` / `rdrw(true)` フローを実行
- 実行後の `?fmt=JSON` が **404** なら削除成功
- 結果は `status.json` にも保存

## テスト用Edgeのショートカット

デスクトップに、テスト用プロファイルと拡張機能を指定して Edge を開くショートカットを作成します。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\Users\arajun\AppData\Local\DliteAutomation\create_test_shortcut.ps1
```

- デスクトップと `%LOCALAPPDATA%\DliteAutomation` に `Delite Util テスト用Edge.lnk` を作成します
- プロファイル: `TestAccountProfile`
- 拡張機能: `extension`
- 起動URL: `https://dlt.kitetu.com/?kw=%26`（自分の輪郭一覧）
- ショートカットを実行すると、テスト用プロファイルの Edge が別ウィンドウで開きます
- プロファイルの作成・ログインは `manual_open.py` などで事前に行ってください

## 注意

- テスト用プロファイルでは `edge://extensions` の「開発者モード」をオンにしてください。オフのままだとアンパック拡張が無効になり、content script が動作しません。
- 拡張機能を変更したら、毎回 `bash tools/edge/sync.sh` で Windows 側へコピーし、Edge を再起動してください。アンパック拡張は自動リロードされません。
- `background.js` を変更した場合、Edge を再起動しても古いサービスワーカーが残ることがあります。その場合は `edge://extensions` で拡張機能を再読み込みするか、テスト用プロファイルの `Default/Service Worker` を退避してから再起動してください。
- 専用プロファイルにはデライトのログイン Cookie が保存されます。ローカルPC外には共有しないでください。
- このディレクトリは拡張機能本体には含まれません（`manifest.json` から参照されません）。
- Playwright の `channel="msedge"` は Windows のシステム Edge を起動します。WSL 側の Chromium ではありません。
