# Minimiza só os cartões do Vitral (janelas do electron presas ao Progman) e, 1,5 s depois,
# conta quantos continuam minimizados. Não mexe em nenhuma outra janela.
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class M {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
}
"@
$ids = @(Get-Process electron -ErrorAction SilentlyContinue | ForEach-Object Id)
$cards = New-Object System.Collections.ArrayList
[M]::EnumWindows({ param($h, $p)
  $pid0 = 0; [void][M]::GetWindowThreadProcessId($h, [ref]$pid0)
  if ($ids -contains $pid0 -and [M]::IsWindowVisible($h)) {
    $owner = [M]::GetWindow($h, 4)
    if ($owner -ne [IntPtr]::Zero) {
      $oc = New-Object Text.StringBuilder 100; [void][M]::GetClassName($owner, $oc, 100)
      if ($oc.ToString() -eq 'Progman') { [void]$cards.Add($h) }
    }
  }
  return $true }, [IntPtr]::Zero) | Out-Null
$fg = [M]::GetForegroundWindow()
foreach ($h in $cards) { [void][M]::ShowWindow($h, 6) }  # SW_MINIMIZE
Start-Sleep -Milliseconds 150
$right = @($cards | Where-Object { [M]::IsIconic($_) }).Count
Start-Sleep -Milliseconds 1350
$after = @($cards | Where-Object { [M]::IsIconic($_) }).Count
"cartões: $($cards.Count); minimizados logo depois: $right; minimizados 1,5 s depois: $after"
"foco mudou para um cartão: $($cards -contains [M]::GetForegroundWindow()) (antes: $($cards -contains $fg))"
