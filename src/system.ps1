# Dados do sistema que o Node não tem: uso da placa de vídeo, memória de vídeo, rede, frequência atual
# do processador, temperatura dos sensores do Windows e número de processos. Uma linha JSON a cada 2 s.
# Usa só classes CIM (os nomes não mudam com o idioma do Windows, ao contrário dos contadores).
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Get-Gpus {
  $list = @()
  $key = 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
  foreach ($k in (Get-ChildItem $key -ErrorAction SilentlyContinue)) {
    $p = Get-ItemProperty $k.PSPath -ErrorAction SilentlyContinue
    if (-not $p.DriverDesc) { continue }
    if ($p.DriverDesc -match 'Microsoft Basic|Remote Display|Virtual') { continue }
    $mem = $p.'HardwareInformation.qwMemorySize'
    if (-not $mem) { $mem = $p.'HardwareInformation.MemorySize' }
    if ($mem -is [byte[]]) { $mem = [BitConverter]::ToUInt32($mem, 0) }
    $list += [pscustomobject]@{ name = [string]$p.DriverDesc; vram = [double]$mem }
  }
  $list | Sort-Object vram -Descending
}

$gpus = @(Get-Gpus)
$main = $gpus | Select-Object -First 1

while ($true) {
  $out = @{ gpuName = $main.name; vramTotal = $main.vram }

  $eng = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine
  if ($eng) {
    # Soma dos motores 3D por placa (luid); vale a placa mais ocupada.
    $by = @{}
    foreach ($e in $eng) {
      if ($e.Name -notlike '*engtype_3D*') { continue }
      $luid = ($e.Name -split '_phys')[0] -replace '^pid_\d+_', ''
      $by[$luid] = [double]$by[$luid] + [double]$e.UtilizationPercentage
    }
    $vals = @($by.Values)
    $out.gpuUtil = if ($vals.Count) { [math]::Min(100, ($vals | Measure-Object -Maximum).Maximum) } else { 0 }
  }

  $mem = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory
  if ($mem) {
    $ded = [double](($mem | Measure-Object DedicatedUsage -Maximum).Maximum)
    # Placa integrada (Intel, AMD no processador): quase nada dedicado; vale a memória compartilhada.
    if ($ded -lt 268435456) {
      $out.vramUsed = [double](($mem | Measure-Object SharedUsage -Maximum).Maximum)
      $out.vramShared = $true
    } else { $out.vramUsed = $ded }
  }

  $net = Get-CimInstance Win32_PerfFormattedData_Tcpip_NetworkInterface
  if ($net) {
    $out.rx = [double](($net | Measure-Object BytesReceivedPersec -Sum).Sum)
    $out.tx = [double](($net | Measure-Object BytesSentPersec -Sum).Sum)
  }

  $cpu = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'"
  if ($cpu -and $cpu.ProcessorFrequency) {
    $out.mhz = [double]$cpu.ProcessorFrequency * [double]$cpu.PercentProcessorPerformance / 100
  }

  $tz = Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation
  if ($tz) {
    $k = ($tz | ForEach-Object { if ($_.HighPrecisionTemperature) { $_.HighPrecisionTemperature / 10 } else { $_.Temperature } } | Measure-Object -Maximum).Maximum
    if ($k -gt 200) { $out.temp = [math]::Round($k - 273.15, 1) }
  }

  $sys = Get-CimInstance Win32_PerfFormattedData_PerfOS_System
  if ($sys) { $out.procs = [int]$sys.Processes }

  [Console]::Out.WriteLine(($out | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
  Start-Sleep -Seconds 2
}
