# Ponte com os controles de mídia do Windows (GSMTC).
# Escreve uma linha JSON por ciclo no stdout com o que está tocando
# e aceita comandos pelo stdin: toggle | next | prev
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() |
  Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } |
  Select-Object -First 1

function Await($op, [Type]$type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  # Sem resposta em 3 s, volta vazio: ler Result de uma tarefa que não terminou espera para sempre.
  try { if ($task.Wait(3000)) { $task.Result } } catch {}
}

$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
function Get-Manager {
  Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
}
$mgr = Get-Manager

$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput())
$pending = $reader.ReadLineAsync()
$last = ''

while ($true) {
  if ($null -eq $mgr) { $mgr = Get-Manager }
  if ($pending.IsCompleted) {
    $cmd = $pending.Result
    if ($null -eq $cmd) { break }
    $s = if ($mgr) { $mgr.GetCurrentSession() }
    if ($s) {
      switch ($cmd.Trim()) {
        'toggle' { $null = Await ($s.TryTogglePlayPauseAsync()) ([bool]) }
        'next'   { $null = Await ($s.TrySkipNextAsync()) ([bool]) }
        'prev'   { $null = Await ($s.TrySkipPreviousAsync()) ([bool]) }
      }
    }
    $pending = $reader.ReadLineAsync()
  }

  $s = if ($mgr) { $mgr.GetCurrentSession() }
  if ($s) {
    $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    # O player não respondeu agora: o cartão continua com o que já mostrava.
    if ($null -eq $p) { Start-Sleep -Milliseconds 500; continue }
    $o = [ordered]@{
      title  = [string]$p.Title
      artist = [string]$p.Artist
      status = $s.GetPlaybackInfo().PlaybackStatus.ToString()
      app    = [string]$s.SourceAppUserModelId
    }
  } else {
    $o = [ordered]@{ title = ''; artist = ''; status = 'Closed'; app = '' }
  }
  $json = $o | ConvertTo-Json -Compress
  if ($json -ne $last) { [Console]::Out.WriteLine($json); [Console]::Out.Flush(); $last = $json }
  Start-Sleep -Milliseconds 500
}
