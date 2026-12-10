# ASTRA - start everything for trading, in order, skipping what is already running.
#   -Mode paper : 1 MetaTrader 5, 2 MetaTrader link (read-only), 3 Binance account link,
#                 4 Binance testnet link (play money), 6 ASTRA
#   -Mode real  : 1 MetaTrader 5, 2 MetaTrader link LIVE (you type LIVE in its red window),
#                 3 Binance account link, 5 Binance LIVE link (you type its key), 6 ASTRA
# It only OPENS windows. It never arms a bot, places an order or types a code for you: every
# real-money gate (typing LIVE, the Binance live key, the session codes in ASTRA) stays yours.
param([ValidateSet('paper', 'real')][string]$Mode = 'paper', [switch]$DryRun)   # -DryRun: only say what it would open

$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $PSScriptRoot
# ASTRA's one Binance switch (Settings -> Markets): ASTRA copies it to launch-auto.json; off = no Binance link opens
$DataDir = if ($env:ASTRA_DATA_DIR) { $env:ASTRA_DATA_DIR } else { Join-Path $HOME 'astra-data' }
$BnOn = $true
try { $auto = Get-Content -Raw -Path (Join-Path $DataDir 'launch-auto.json') -ErrorAction Stop | ConvertFrom-Json; if ($auto.binance -eq $false) { $BnOn = $false } } catch { }
$MT5 = 'C:\Program Files\JustMarkets MetaTrader 5\terminal64.exe'

function Say([string]$t, [string]$c = 'Gray') { Write-Host ('  ' + $t) -ForegroundColor $c }
function PortUp([int]$p) {
  $c = New-Object System.Net.Sockets.TcpClient
  try { $a = $c.BeginConnect('127.0.0.1', $p, $null, $null); return ($a.AsyncWaitHandle.WaitOne(400) -and $c.Connected) } catch { return $false } finally { $c.Close() }
}
function Mt5Health() { try { return Invoke-RestMethod -TimeoutSec 4 -Uri 'http://127.0.0.1:8644/health' } catch { return $null } }
function Open([string]$bat) { if ($DryRun) { Say ('   (dry run: would open ' + $bat + ')') DarkGray; return }; Start-Process -FilePath (Join-Path $Root $bat) -WorkingDirectory $Root | Out-Null }
# MetaTrader 5 itself confirms it is open and logged in to JustMarkets (bridge\mt5_ready.py attaches, answers
# yes / no and lets go; it never prints the account number). The MetaTrader link only works after that:
# opened earlier it stops with "no account is logged in" and stays stopped.
function Mt5Ready() {
  $probe = Join-Path $Root 'bridge\mt5_ready.py'; $out = $null
  if (Get-Command py -ErrorAction SilentlyContinue) { $out = & py -3 $probe 2>$null }
  elseif (Get-Command python -ErrorAction SilentlyContinue) { $out = & python $probe 2>$null }
  else { return [pscustomobject]@{ ok = $false; why = 'python' } }
  try { return (@($out)[-1] | ConvertFrom-Json) } catch { return [pscustomobject]@{ ok = $false; why = 'answer' } }
}
function JmOk($r) { return [bool]($r -and $r.ok -and $r.loggedIn -and $r.connected -and $r.jm) }
function WaitJM() {
  if ($DryRun) { Say '   (dry run: would wait for MetaTrader 5 to log in to JustMarkets)' DarkGray; return $true }
  $r = Mt5Ready
  if ($r.why -eq 'package' -or $r.why -eq 'python') { return $true }   # the link's own start file installs the package, or says how to get Python
  if (JmOk $r) { Say '   MetaTrader 5 is logged in to JustMarkets' Green; return $true }
  Say '   waiting for MetaTrader 5 to open and log in to JustMarkets (up to 6 minutes) ...' DarkGray
  for ($i = 0; $i -lt 90; $i++) {
    Start-Sleep -Seconds 4; $r = Mt5Ready
    if (JmOk $r) { Say '   MetaTrader 5 is logged in to JustMarkets' Green; return $true }
    if ($i % 5 -eq 4) { Say ('   ... still waiting' + $(if ($r.ok -and $r.loggedIn -and -not $r.jm) { ': logged in, but not to a JustMarkets account' } elseif ($r.ok -and $r.loggedIn) { ': logged in, connecting to the server' } elseif ($r.why -eq 'other') { ': the MetaTrader 5 that is open is not the JustMarkets one' } else { '' })) DarkGray }
  }
  Say '   MetaTrader 5 did not confirm a JustMarkets login in 6 minutes.' Yellow
  return $false
}
# close the READ-ONLY link ($reopen) and any read-only link window whose link has stopped. Never the LIVE one.
function TidyLink([bool]$reopen) {
  if ($DryRun) { if ($reopen) { Say '   (dry run: would close the read-only MetaTrader link)' DarkGray }; return }
  if ($reopen) {
    Get-CimInstance Win32_Process -Filter "Name='python.exe' or Name='py.exe'" | Where-Object { $_.CommandLine -match 'astra_mt5\.py' -and $_.CommandLine -notmatch 'enable-trading' } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 700
  }
  Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" | Where-Object { $_.CommandLine -match 'START-MT5-Bridge\.bat' } | ForEach-Object {
    $k = @(Get-CimInstance Win32_Process -Filter ('ParentProcessId=' + $_.ProcessId) | Where-Object { $_.Name -match '^(py|python)\.exe$' })
    if ($k.Count -eq 0) { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
  for ($i = 0; $i -lt 20 -and (PortUp 8644); $i++) { Start-Sleep -Milliseconds 250 }
}
function LinkUp($x) { return [bool]($x -and ($x.trading -or $x.account)) }
function WaitFor([scriptblock]$ok, [int]$sec, [string]$what) {
  if ($DryRun) { Say ('   (dry run: would wait for ' + $what + ')') DarkGray; return $true }
  for ($i = 0; $i -lt $sec; $i++) { if (& $ok) { return $true }; if ($i % 10 -eq 0) { Say ('... waiting for ' + $what) DarkGray }; Start-Sleep -Seconds 1 }
  return $false
}

$Host.UI.RawUI.WindowTitle = 'ASTRA - start everything (' + $(if ($Mode -eq 'real') { 'REAL MONEY' } else { 'paper' }) + ')'
Write-Host ''
if ($Mode -eq 'real') { Say 'ASTRA - START EVERYTHING FOR REAL-MONEY TRADING' Red } else { Say 'ASTRA - START EVERYTHING FOR PAPER TRADING' Cyan }
Say '=================================================' DarkGray
Write-Host ''

# 1  MetaTrader 5 (JustMarkets)
$term = Get-Process terminal64 -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*JustMarkets MetaTrader 5*' }
if ($term) { Say '1  MetaTrader 5 ............ already open' Green }
elseif (Test-Path $MT5) { Say '1  MetaTrader 5 ............ opening' Yellow; if (-not $DryRun) { Start-Process -FilePath $MT5 -WorkingDirectory (Split-Path $MT5) | Out-Null; Start-Sleep -Seconds 8 } }
else { Say ('1  MetaTrader 5 ............ NOT FOUND at ' + $MT5 + ' - open it yourself') Red }

# 2  the MetaTrader link (read-only for paper, the LIVE one for real money)
$h = Mt5Health
if ($Mode -eq 'paper') {
  if (LinkUp $h) { Say ('2  MetaTrader link .......... already running' + $(if ($h.trading) { ' (the LIVE one - paper works with it too)' } else { '' })) Green }
  else {
    # smart start: MetaTrader first, then the link - opened, or reopened when it started too early
    Say '2  MetaTrader link .......... waits for MetaTrader 5 to log in first' Yellow
    $jm = WaitJM
    if (LinkUp (Mt5Health)) { Say '2  MetaTrader link .......... connected' Green }
    elseif (-not $jm) { Say '2  MetaTrader link .......... not opened: it stops at once without a logged-in MetaTrader. Log in, then press Open beside it in ASTRA (Settings -> Start & links).' Yellow }
    else {
      if (PortUp 8644) {
        if (-not (WaitFor { LinkUp (Mt5Health) } 30 'the running MetaTrader link to connect')) { Say '2  MetaTrader link .......... reopening: it was running without its MetaTrader' Yellow; TidyLink $true }
      } else { TidyLink $false }
      if (LinkUp (Mt5Health)) { Say '2  MetaTrader link .......... connected' Green }
      elseif (PortUp 8644) { Say '   The old link did not close: close its window ("ASTRA - MT5 Bridge"), then run this again.' Red }
      else { Say '2  MetaTrader link .......... opening (read-only, cannot trade)' Yellow; Open 'START-MT5-Bridge.bat' }
    }
  }
} else {
  if ($h -and $h.trading) { Say '2  MetaTrader link LIVE ..... already running with trading ON' Green }
  # the LIVE link needs MetaTrader logged in too; opened earlier it would only stop. Asked BEFORE the
  # read-only link is closed, so a missing login never leaves you with neither link.
  elseif (-not (WaitJM)) { Say '2  MetaTrader link LIVE ..... not opened: log in to MetaTrader 5 first, then run this again' Yellow }
  else {
    if ($h -or (PortUp 8644)) {
      Say '2  The READ-ONLY MetaTrader link is running. The LIVE link takes its place,' Yellow
      Say '   so the read-only one has to close first (window "ASTRA - MT5 Bridge").' Yellow
      $k = if ($DryRun) { 'n' } else { Read-Host '   Close the read-only link now? Type Y and press Enter (anything else: I will close it myself)' }
      if ($k -match '^[Yy]') {
        Get-CimInstance Win32_Process -Filter "Name='python.exe' or Name='py.exe'" | Where-Object { $_.CommandLine -match 'astra_mt5\.py' -and $_.CommandLine -notmatch 'enable-trading' } |
          ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
      }
      if (-not (WaitFor { -not (PortUp 8644) } 120 'the read-only link to close')) { Say '   It is still open. Close it, then run this again.' Red; Read-Host '   Press Enter to finish'; exit 1 }
    }
    Say '2  MetaTrader link LIVE ..... opening: TYPE  LIVE  IN THE RED WINDOW' Red
    Open 'START-LIVE-TRADING.bat'
  }
}

if (-not $BnOn) {
  Say '3-5 Binance links ........ skipped: Binance is switched off in ASTRA (Settings -> Markets)' DarkGray
} else {
# 3  Binance account link (read-only: balances, orders, fills)
if (PortUp 8645) { Say '3  Binance account link .... already running' Green } else { Say '3  Binance account link .... opening (read-only)' Yellow; Open 'START-BINANCE-LINK.bat' }

if ($Mode -eq 'paper') {
  # 4  Binance testnet (play money)
  if (PortUp 8646) { Say '4  Binance testnet link .... already running' Green } else { Say '4  Binance testnet link .... opening (play money; it remembers its key)' Yellow; Open 'START-BINANCE-TESTNET.bat' }
} else {
  # 5  Binance LIVE (real money)
  if (PortUp 8647) { Say '5  Binance LIVE link ....... already running' Green } else { Say '5  Binance LIVE link ....... opening: TYPE YOUR BINANCE TRADING KEY IN ITS WINDOW' Red; Open 'START-BINANCE-LIVE.bat' }
}
}

# wait for the MetaTrader link so ASTRA finds it at once
$okLink = WaitFor { $x = Mt5Health; $x -and ($Mode -eq 'paper' -or $x.trading) } $(if ($Mode -eq 'real') { 180 } else { 60 }) $(if ($Mode -eq 'real') { 'the LIVE MetaTrader link (type LIVE in the red window)' } else { 'the MetaTrader link' })
if (-not $okLink) { Say '   The MetaTrader link is not answering yet; ASTRA will connect when it does.' Yellow }

# 6  ASTRA
$astra = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.CommandLine -match 'TRADINGVIEW\\node_modules\\electron\\dist\\electron\.exe"\s+\.\s*$' }
if ($astra) { Say ('6  ASTRA ................... already open' + $(if (@($astra).Count -gt 1) { ' - ' + @($astra).Count + ' COPIES: close the extra window(s)' } else { '' })) $(if (@($astra).Count -gt 1) { 'Red' } else { 'Green' }) }
else { Say '6  ASTRA ................... opening' Yellow; if (-not $DryRun) { Start-Process -FilePath (Join-Path $Root 'START-ASTRA-DESKTOP.bat') -WorkingDirectory $Root -WindowStyle Minimized | Out-Null } }

Write-Host ''
if (-not $BnOn) {
  if ($Mode -eq 'real') { Say 'Still yours to do in ASTRA: arm the bots you want in LIVE, as always.' Red }
} elseif ($Mode -eq 'real') {
  Say 'Still yours to do in ASTRA (Settings -> Binance):' Red
  Say '  - type the six-digit SESSION CODE shown in the Binance LIVE window into the Binance live ticket' Red
  Say '  - arm the bots you want in LIVE, as always' Red
} else {
  Say 'For the Binance testnet copy: type the testnet window''s six-digit SESSION CODE into ASTRA' Cyan
  Say '(Settings -> Binance -> testnet ticket).' Cyan
}
Write-Host ''
if ($DryRun) { exit 0 }
Say 'Done. This window closes by itself in 30 seconds.' DarkGray
Start-Sleep -Seconds 30
