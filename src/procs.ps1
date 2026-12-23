# Processos para o detalhe do painel do sistema (tipo gerenciador de tarefas). Só roda enquanto o
# detalhe está aberto. Uma linha JSON a cada 2 s: um objeto por processo.
# i: pid, n: nome, c: % do processador (já dividido pelos núcleos), m: memória privada,
# r/w: leitura e escrita por segundo, o: outras E/S por segundo (rede, quase sempre),
# g: % da placa de vídeo (o motor mais ocupado), gm: memória de vídeo, k: conexões TCP abertas.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$cores = [Environment]::ProcessorCount

while ($true) {
  $gpu = @{}
  foreach ($e in (Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine)) {
    if ($e.Name -match '^pid_(\d+)_') {
      $id = [int]$matches[1]
      $gpu[$id] = [math]::Max([double]$gpu[$id], [double]$e.UtilizationPercentage)
    }
  }
  $gmem = @{}
  foreach ($e in (Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory)) {
    if ($e.Name -match '^pid_(\d+)_') {
      $id = [int]$matches[1]
      $gmem[$id] = [double]$gmem[$id] + [double]$e.DedicatedUsage + [double]$e.SharedUsage
    }
  }
  $con = @{}
  foreach ($c in (Get-NetTCPConnection -State Established)) {
    $id = [int]$c.OwningProcess
    $con[$id] = [int]$con[$id] + 1
  }
  $rows = foreach ($x in (Get-CimInstance Win32_PerfFormattedData_PerfProc_Process)) {
    $id = [int]$x.IDProcess
    if ($id -eq 0 -or $x.Name -eq '_Total' -or $x.Name -eq 'Idle') { continue }
    [pscustomobject]@{
      i = $id; n = ($x.Name -replace '#\d+$', '')
      c = [math]::Round([double]$x.PercentProcessorTime / $cores, 1)
      m = [double]$x.WorkingSetPrivate
      r = [double]$x.IOReadBytesPersec; w = [double]$x.IOWriteBytesPersec; o = [double]$x.IOOtherBytesPersec
      g = [math]::Round([double]$gpu[$id], 1); gm = [double]$gmem[$id]; k = [int]$con[$id]
    }
  }
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject @($rows) -Compress))
  [Console]::Out.Flush()
  Start-Sleep -Seconds 2
}
