# Ordem (de cima para baixo) das janelas visíveis do Vitral e do Progman.
# -Bottom: antes de listar, manda os cartões (presos ao Progman) para o fundo, mantendo a ordem entre eles.
param([switch]$Bottom)
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class Z {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
$ids = @(Get-Process electron -ErrorAction SilentlyContinue | ForEach-Object Id)
function List {
  $rows = New-Object System.Collections.ArrayList
  $i = 0
  [Z]::EnumWindows({ param($h, $p)
    $script:i++
    if ([Z]::IsWindowVisible($h)) {
      $pid0 = 0; [void][Z]::GetWindowThreadProcessId($h, [ref]$pid0)
      $c = New-Object Text.StringBuilder 100; [void][Z]::GetClassName($h, $c, 100)
      $t = New-Object Text.StringBuilder 100; [void][Z]::GetWindowText($h, $t, 100)
      $owner = [Z]::GetWindow($h, 4)
      $oc = New-Object Text.StringBuilder 100; if ($owner -ne [IntPtr]::Zero) { [void][Z]::GetClassName($owner, $oc, 100) }
      if ($ids -contains $pid0 -or $c.ToString() -eq 'Progman') {
        [void]$rows.Add([pscustomobject]@{ z = $script:i; h = $h; cls = $c.ToString(); title = $t.ToString(); owner = $oc.ToString() })
      }
    }
    return $true }, [IntPtr]::Zero) | Out-Null
  $rows
}
$all = List
if ($Bottom) {
  $cards = @($all | Where-Object { $_.owner -eq 'Progman' })
  foreach ($c in $cards) { [void][Z]::SetWindowPos($c.h, [IntPtr]1, 0, 0, 0, 0, 0x1 -bor 0x2 -bor 0x10 -bor 0x200) }
  $all = List
}
$all | ForEach-Object { '{0,4}  {1,-24} {2,-10} dona={3}' -f $_.z, $_.cls, $_.title, $_.owner }
