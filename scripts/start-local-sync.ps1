$ErrorActionPreference = 'Stop'
$syncProject = Split-Path -Parent $PSScriptRoot
$syncStore = Join-Path $syncProject '.local-app'
$syncRunPath = Join-Path $syncStore 'sync-run.json'
$syncLogPath = Join-Path $syncStore 'sync.log'
$syncUtf8 = New-Object System.Text.UTF8Encoding $false
# Registro desta execução (.local-app/sync-run.json). A tarefa roda o lançador
# pelo conhost.exe --headless, que não abre janela mas devolve sempre 0 ao
# Agendador: o resultado real fica aqui. O resultado do ciclo continua no
# sync-status.json; este registro diz se a execução está em andamento, terminou
# com sucesso ou com falha (com o código de saída do ciclo). "running" de um
# lançador que já não existe é uma execução interrompida (abandonada).
function Write-SyncRun($record) {
  $temporary = $syncRunPath + '.tmp'
  [IO.File]::WriteAllText($temporary, ($record | ConvertTo-Json -Compress -Depth 4), $syncUtf8)
  if (Test-Path -LiteralPath $syncRunPath) { [IO.File]::Replace($temporary, $syncRunPath, [NullString]::Value) } else { [IO.File]::Move($temporary, $syncRunPath) }
}
function Add-SyncLog($record) {
  [IO.File]::AppendAllText($syncLogPath, ($record | ConvertTo-Json -Compress -Depth 4) + "`n", $syncUtf8)
}
function Test-SyncLauncher($record) {
  if (!$record.launcherPid -or !$record.launcherStartedAt) { return $false }
  $process = Get-Process -Id ([int]$record.launcherPid) -ErrorAction SilentlyContinue
  if (!$process) { return $false }
  try { $started = $process.StartTime.ToUniversalTime() } catch { return $true }
  return [Math]::Abs(($started - [DateTime]::Parse($record.launcherStartedAt).ToUniversalTime()).TotalSeconds) -lt 2
}

New-Item -ItemType Directory -Path $syncStore -Force | Out-Null
$syncSelf = Get-Process -Id $PID
$syncRun = [ordered]@{
  id = [guid]::NewGuid().ToString()
  state = 'running'
  startedAt = (Get-Date).ToUniversalTime().ToString('o')
  finishedAt = $null
  exitCode = $null
  launcherPid = $PID
  launcherStartedAt = $syncSelf.StartTime.ToUniversalTime().ToString('o')
  sync = $null
  message = $null
}
if (Test-Path -LiteralPath $syncRunPath) {
  $syncPrevious = $null
  try { $syncPrevious = Get-Content -LiteralPath $syncRunPath -Raw -Encoding UTF8 | ConvertFrom-Json } catch { }
  if ($syncPrevious -and $syncPrevious.state -eq 'running') {
    if (Test-SyncLauncher $syncPrevious) {
      # Outra execução em andamento: não sobrescreve o registro dela.
      Add-SyncLog ([ordered]@{ event = 'sync-run-skipped'; id = $syncRun.id; reason = 'running'; running = $syncPrevious.id; at = $syncRun.startedAt })
      exit 1
    }
    Add-SyncLog ([ordered]@{ event = 'sync-run'; id = $syncPrevious.id; state = 'abandoned'; startedAt = $syncPrevious.startedAt; detectedAt = $syncRun.startedAt })
  }
}
# Sem registrar o início, o ciclo não roda.
Write-SyncRun $syncRun

$syncCode = 1
try {
  $syncConfig = Get-Content -LiteralPath (Join-Path $syncStore 'sync-config.json') -Raw | ConvertFrom-Json
  $syncEntry = Join-Path $syncStore 'agent/scripts/sync-local.mjs'
  $env:LMU_INSTALLATION_PROJECT = $syncProject
  # Espera so o processo do ciclo. Start-Process -Wait espera tambem os
  # descendentes, e o ciclo pode deixar aberto o servidor da porta 5174: a
  # tarefa ficaria presa e os disparos seguintes seriam recusados.
  $syncProcess = Start-Process -FilePath $syncConfig.node -ArgumentList ('"' + $syncEntry + '"') -WorkingDirectory $syncProject -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $syncStore 'sync-launch.log') -RedirectStandardError (Join-Path $syncStore 'sync-launch-error.log')
  # No Windows PowerShell 5.1, sem abrir o Handle antes do fim o ExitCode vem vazio.
  $null = $syncProcess.Handle
  $syncProcess.WaitForExit()
  if ($null -ne $syncProcess.ExitCode) { $syncCode = [int]$syncProcess.ExitCode } else { $syncRun.message = 'O ciclo terminou sem código de saída.' }
} catch {
  $syncRun.message = 'O ciclo não iniciou: ' + $_.Exception.Message
}

$syncRun.finishedAt = (Get-Date).ToUniversalTime().ToString('o')
$syncRun.exitCode = $syncCode
$syncRun.state = $(if ($syncCode -eq 0) { 'succeeded' } else { 'failed' })
# Liga o resultado do ciclo a esta execução só se ele foi gravado durante ela:
# um sync-status.json antigo não vale para esta execução.
try {
  $syncStatus = Get-Content -LiteralPath (Join-Path $syncStore 'sync-status.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($syncStatus.checkedAt -and [DateTime]::Parse($syncStatus.checkedAt).ToUniversalTime() -ge [DateTime]::Parse($syncRun.startedAt).ToUniversalTime()) {
    $syncRun.sync = [ordered]@{ state = $syncStatus.state; checkedAt = $syncStatus.checkedAt }
  }
} catch { }
Write-SyncRun $syncRun
Add-SyncLog ([ordered]@{ event = 'sync-run'; id = $syncRun.id; state = $syncRun.state; exitCode = $syncCode; startedAt = $syncRun.startedAt; finishedAt = $syncRun.finishedAt; sync = $syncRun.sync; message = $syncRun.message })
exit $syncCode
