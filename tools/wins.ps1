# Lista as janelas visíveis dos processos electron.exe: título, posição, minimizada e dona.
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class W {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
}
"@
$ids = @(Get-Process electron -ErrorAction SilentlyContinue | ForEach-Object Id)
$out = New-Object System.Collections.ArrayList
[W]::EnumWindows({ param($h, $p)
  $pid0 = 0; [void][W]::GetWindowThreadProcessId($h, [ref]$pid0)
  if ($ids -contains $pid0 -and [W]::IsWindowVisible($h)) {
    $t = New-Object Text.StringBuilder 200; [void][W]::GetWindowText($h, $t, 200)
    $r = New-Object W+RECT; [void][W]::GetWindowRect($h, [ref]$r)
    $owner = [W]::GetWindow($h, 4)
    $oc = New-Object Text.StringBuilder 100; if ($owner -ne [IntPtr]::Zero) { [void][W]::GetClassName($owner, $oc, 100) }
    [void]$out.Add(('{0,-28} x={1,5} y={2,5} w={3,5} h={4,4} min={5} dona={6}' -f $t.ToString(), $r.L, $r.T, ($r.R-$r.L), ($r.B-$r.T), [W]::IsIconic($h), $oc.ToString()))
  }
  return $true }, [IntPtr]::Zero) | Out-Null
$out
