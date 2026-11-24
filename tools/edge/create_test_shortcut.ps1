$ErrorActionPreference = 'Stop'

$edgeCandidates = @(
  (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
  (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe')
)
$edge = $edgeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $edge) { throw 'msedge.exe が見つかりません。' }

$root = Join-Path $env:LOCALAPPDATA 'DliteAutomation'
$profile = Join-Path $root 'TestAccountProfile'
$extension = Join-Path $root 'extension'
if (-not (Test-Path -LiteralPath $profile)) { throw "テスト用プロファイルが見つかりません: $profile" }
if (-not (Test-Path -LiteralPath $extension)) { throw "拡張機能が見つかりません: $extension" }

$arguments = @(
  "--user-data-dir=`"$profile`"",
  "--disable-extensions-except=`"$extension`"",
  "--load-extension=`"$extension`"",
  '--no-first-run',
  '--no-default-browser-check',
  '--new-window',
  'https://dlt.kitetu.com/?kw=%26'
) -join ' '

$desktop = [Environment]::GetFolderPath('Desktop')
$targets = @(
  (Join-Path $desktop 'Delite Util テスト用Edge.lnk'),
  (Join-Path $root 'Delite Util テスト用Edge.lnk')
)

$ws = New-Object -ComObject WScript.Shell
foreach ($path in $targets) {
  $lnk = $ws.CreateShortcut($path)
  $lnk.TargetPath = $edge
  $lnk.Arguments = $arguments
  $lnk.WorkingDirectory = $root
  $lnk.IconLocation = "$edge,0"
  $lnk.Description = 'Delite Util のテスト用プロファイルで Edge を開く'
  $lnk.Save()
  Write-Output "created: $path"
}
