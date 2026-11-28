param(
  [ValidateSet('status', 'apply', 'recreate', 'rollback')][string]$Mode = 'status',
  [string]$TaskName,
  [string]$BackupDirectory,
  [string]$Backup,
  [int]$WaitSeconds = 900
)
# Troca só a ação da tarefa de sincronização para o conhost.exe --headless,
# que roda o lançador start-local-sync.ps1 sem janela e sem tomar o foco.
# Ações anteriores reconhecidas: powershell.exe -File (abre um console visível
# a cada disparo) e wscript.exe com start-local-sync-hidden.js (o Microsoft
# Defender passou a tratar esse padrão como ameaça e apagou a tarefa).
# Gatilhos, usuário, configurações, diretório de trabalho e o lançador ficam
# como estão. Antes de mudar, exporta a definição inteira da tarefa;
# `-Mode rollback -Backup <xml>` a registra de volta.
# `-Mode recreate -Backup <xml>` registra de novo uma tarefa que deixou de
# existir, a partir de uma definição exportada, já com a ação nova.
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
if (!$TaskName) {
  $hash = [Security.Cryptography.SHA256]::Create()
  $digest = [BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($project))).Replace('-', '').Substring(0, 10)
  $TaskName = 'LMUP GitHub Sync ' + $digest
}
if (!$BackupDirectory) { $BackupDirectory = Join-Path $project '.local-app' }
$conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'

# Mesmos argumentos do instalador (install-local-sync.ps1).
function New-HeadlessArguments([string]$launcher) {
  return ('--headless "' + $powershell + '" -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "' + $launcher + '"')
}
function Get-SyncTask {
  $found = @(Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop)
  if ($found.Count -ne 1) { throw "Mais de uma tarefa chamada '$TaskName'. Nada foi alterado." }
  return $found[0]
}
# Qual mecanismo uma ação usa e qual lançador ela roda.
function Read-ActionParts([string]$execute, [string]$arguments) {
  $program = [IO.Path]::GetFileName([Environment]::ExpandEnvironmentVariables($execute)).ToLowerInvariant()
  if ($program -eq 'conhost.exe' -and $arguments -match '^--headless ".*\\powershell\.exe" .*-File "(?<path>[^"]+\\start-local-sync\.ps1)"$') {
    return [pscustomobject]@{ mode = 'headless'; launcher = $Matches.path }
  }
  if ($program -eq 'powershell.exe' -and $arguments -match '-File "(?<path>[^"]+\\start-local-sync\.ps1)"') {
    return [pscustomobject]@{ mode = 'console'; launcher = $Matches.path }
  }
  if ($program -eq 'wscript.exe' -and $arguments -match '"(?<path>[^"]+)\\start-local-sync-hidden\.js"') {
    return [pscustomobject]@{ mode = 'wscript'; launcher = Join-Path $Matches.path 'start-local-sync.ps1' }
  }
  throw 'A ação da tarefa não é a do sincronizador do LMUP. Nada foi alterado.'
}
function Read-SyncAction($task) {
  $actions = @($task.Actions)
  if ($actions.Count -ne 1) { throw 'A tarefa não tem exatamente uma ação. Nada foi alterado.' }
  $parts = Read-ActionParts $actions[0].Execute $actions[0].Arguments
  return [pscustomobject]@{ mode = $parts.mode; launcher = $parts.launcher; action = $actions[0] }
}
function Wait-NotRunning {
  $limit = (Get-Date).AddSeconds($WaitSeconds)
  while ((Get-SyncTask).State -eq 'Running') {
    if ((Get-Date) -gt $limit) { throw 'A tarefa continua em execução. Nada foi alterado; tente de novo depois do ciclo.' }
    Start-Sleep -Seconds 2
  }
}
# Definição da tarefa sem a ação (e sem a data de registro): o que precisa
# continuar igual.
function Get-Rest([string]$xmlText) {
  $document = New-Object Xml.XmlDocument
  $document.PreserveWhitespace = $false
  $document.LoadXml($xmlText)
  [void]$document.DocumentElement.RemoveChild($document.DocumentElement.Item('Actions'))
  return $document.OuterXml
}
function Save-Definition([string]$path, [string]$xmlText) {
  [IO.File]::WriteAllText($path, $xmlText, [Text.Encoding]::Unicode)
}
function Read-Backup {
  if (!$Backup -or !(Test-Path -LiteralPath $Backup -PathType Leaf)) { throw 'Informe em -Backup o XML exportado da tarefa.' }
  $saved = Get-Content -LiteralPath $Backup -Raw -Encoding Unicode
  $exec = ([xml]$saved).Task.Actions.Exec
  if (@($exec).Count -ne 1) { throw 'O backup não tem exatamente uma ação. Nada foi alterado.' }
  $parts = Read-ActionParts ([string]$exec.Command) ([string]$exec.Arguments)
  return [pscustomobject]@{ xml = $saved; parts = $parts; workingDirectory = [string]$exec.WorkingDirectory }
}
# Mesma definição, só com a ação trocada pelo conhost --headless.
function Set-HeadlessAction([string]$xmlText, [string]$launcher) {
  $document = New-Object Xml.XmlDocument
  $document.PreserveWhitespace = $true
  $document.LoadXml($xmlText)
  $exec = $document.Task.Actions.Exec
  $exec.Command = [string]$conhost
  $exec.Arguments = [string](New-HeadlessArguments $launcher)
  return $document.OuterXml
}
function Restore-Definition([string]$name, [string]$path, [string]$xmlText) {
  Register-ScheduledTask -TaskName $name -TaskPath $path -Xml $xmlText -Force | Out-Null
  $restored = Export-ScheduledTask -TaskName $name -TaskPath $path
  if ((Get-Rest $restored) -ne (Get-Rest $xmlText) -or ([xml]$restored).Task.Actions.OuterXml -ne ([xml]$xmlText).Task.Actions.OuterXml) {
    throw 'A definição registrada de volta difere da exportada.'
  }
}
function Assert-Headless([string]$name, [string]$path, [string]$launcher, [string]$workingDirectory) {
  $after = Read-SyncAction (Get-ScheduledTask -TaskName $name -TaskPath $path)
  if ($after.mode -ne 'headless' -or $after.launcher -ne $launcher -or $after.action.WorkingDirectory -ne $workingDirectory) { throw 'A nova ação não ficou como esperado.' }
}
function Assert-Prerequisites([string]$launcher) {
  if (!(Test-Path -LiteralPath $launcher -PathType Leaf)) { throw "Lançador ausente: $launcher. Nada foi alterado." }
  if (!(Test-Path -LiteralPath $conhost -PathType Leaf)) { throw "conhost.exe ausente: $conhost. Nada foi alterado." }
  if (!(Test-Path -LiteralPath $powershell -PathType Leaf)) { throw "powershell.exe ausente: $powershell. Nada foi alterado." }
}
function New-BackupPath {
  New-Item -ItemType Directory -Path $BackupDirectory -Force | Out-Null
  return Join-Path $BackupDirectory ('sync-task-antes-conhost-' + (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ') + '.xml')
}

if ($Mode -eq 'recreate') {
  if (@(Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue).Count) { throw "A tarefa '$TaskName' já existe; use -Mode apply. Nada foi alterado." }
  $saved = Read-Backup
  Assert-Prerequisites $saved.parts.launcher
  $savedTask = ([xml]$saved.xml).Task.RegistrationInfo
  $changedXml = Set-HeadlessAction $saved.xml $saved.parts.launcher
  Register-ScheduledTask -TaskName $TaskName -Xml $changedXml | Out-Null
  try {
    $registered = Export-ScheduledTask -TaskName $TaskName
    if ((Get-Rest $registered) -ne (Get-Rest $saved.xml)) { throw 'Além da ação, a definição registrada difere do backup.' }
    Assert-Headless $TaskName '\' $saved.parts.launcher $saved.workingDirectory
  } catch {
    $failure = $_
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    throw ('A tarefa recriada foi removida. Motivo: ' + $failure)
  }
  Write-Output ('Tarefa recriada com o conhost --headless a partir de ' + $Backup + ' (' + $savedTask.URI + ').')
  Write-Output 'Gatilhos, usuário e configurações conferidos contra o backup.'
  exit
}

$task = Get-SyncTask

if ($Mode -eq 'status') {
  $current = Read-SyncAction $task
  [pscustomobject]@{ task = $task.TaskName; state = [string]$task.State; mode = $current.mode; execute = $current.action.Execute; arguments = $current.action.Arguments; workingDirectory = $current.action.WorkingDirectory } | Format-List
  exit
}

if ($Mode -eq 'apply') {
  $current = Read-SyncAction $task
  Assert-Prerequisites $current.launcher
  if ($current.mode -eq 'headless') {
    Write-Output ('A tarefa já roda pelo conhost --headless: ' + $current.launcher)
    exit
  }
  Wait-NotRunning
  $task = Get-SyncTask
  $original = Export-ScheduledTask -TaskName $task.TaskName -TaskPath $task.TaskPath
  $backupPath = New-BackupPath
  Save-Definition $backupPath $original
  if ((Get-Content -LiteralPath $backupPath -Raw -Encoding Unicode) -ne $original) { throw 'O backup da tarefa não confere. Nada foi alterado.' }
  try {
    $action = New-ScheduledTaskAction -Execute $conhost -Argument (New-HeadlessArguments $current.launcher) -WorkingDirectory $current.action.WorkingDirectory
    Set-ScheduledTask -TaskName $task.TaskName -TaskPath $task.TaskPath -Action $action | Out-Null
    $changed = Export-ScheduledTask -TaskName $task.TaskName -TaskPath $task.TaskPath
    if ((Get-Rest $changed) -ne (Get-Rest $original)) { throw 'Além da ação, a definição da tarefa mudou.' }
    Assert-Headless $task.TaskName $task.TaskPath $current.launcher $current.action.WorkingDirectory
    # Só os testes usam: prova que uma falha depois da troca restaura a tarefa.
    if ($env:LMUP_TASK_ACTION_TEST_FAIL -eq 'after-set') { throw 'falha simulada depois da troca' }
  } catch {
    $failure = $_
    Restore-Definition $task.TaskName $task.TaskPath $original
    throw ('A tarefa original foi restaurada. Motivo: ' + $failure)
  }
  Write-Output ('Ação trocada para o conhost --headless: ' + $current.launcher)
  Write-Output ('Gatilhos, usuário e configurações conferidos. Backup da definição anterior: ' + $backupPath)
  exit
}

if ($Mode -eq 'rollback') {
  $saved = Read-Backup
  Wait-NotRunning
  Restore-Definition $task.TaskName $task.TaskPath $saved.xml
  Write-Output ('Definição anterior da tarefa restaurada de ' + $Backup)
}
