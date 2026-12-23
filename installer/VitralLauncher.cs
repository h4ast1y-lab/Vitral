using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

namespace VitralLauncher
{
    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string missingDepsDir = null;
            string appDir = FindVitralDirectory(out missingDepsDir);

            if (appDir == null)
            {
                if (missingDepsDir != null)
                {
                    DialogResult choice = MessageBox.Show(
                        "O Vitral foi encontrado em:\n" + missingDepsDir +
                        "\n\nMas as dependências (Electron) ainda não estão instaladas nessa pasta.\n" +
                        "Deseja instalar as dependências agora (npm install)?",
                        "Vitral",
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Warning
                    );
                    if (choice == DialogResult.Yes && TryInstallDependencies(missingDepsDir))
                    {
                        appDir = missingDepsDir;
                    }
                    else
                    {
                        return 1;
                    }
                }
                else
                {
                    MessageBox.Show(
                        "Não foi possível encontrar a instalação do Vitral neste computador.\n\n" +
                        "Execute o VitralSetup.exe para baixar e instalar o Vitral automaticamente,\n" +
                        "ou coloque este Vitral.exe dentro da pasta do projeto.",
                        "Vitral não encontrado",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return 1;
                }
            }

            SaveInstallPath(appDir);

            string electronExe = GetElectronPath(appDir);
            StringBuilder argBuilder = new StringBuilder();
            argBuilder.Append(QuoteArg(appDir));
            if (args != null)
            {
                foreach (string a in args)
                {
                    if (!string.IsNullOrEmpty(a))
                    {
                        argBuilder.Append(' ').Append(QuoteArg(a));
                    }
                }
            }

            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = electronExe;
                psi.Arguments = argBuilder.ToString();
                psi.WorkingDirectory = appDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                Process.Start(psi);
                return 0;
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Não foi possível abrir o Vitral:\n" + ex.Message,
                    "Erro ao abrir o Vitral",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return 1;
            }
        }

        private static string FindVitralDirectory(out string missingDepsDir)
        {
            missingDepsDir = null;
            List<string> candidates = new List<string>();

            string baseDir = TrimTrailingSeparator(AppDomain.CurrentDomain.BaseDirectory);
            AddCandidate(candidates, baseDir);
            try
            {
                DirectoryInfo parent = Directory.GetParent(baseDir);
                if (parent != null) AddCandidate(candidates, parent.FullName);
            }
            catch { }

            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string savedFile = Path.Combine(appData, "vitral", "install-path.txt");
            if (File.Exists(savedFile))
            {
                try
                {
                    AddCandidate(candidates, File.ReadAllText(savedFile, Encoding.UTF8).Trim());
                }
                catch { }
            }

            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"Software\Vitral"))
                {
                    if (key != null)
                    {
                        object val = key.GetValue("InstallPath");
                        if (val is string) AddCandidate(candidates, ((string)val).Trim());
                    }
                }
            }
            catch { }

            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            AddCandidate(candidates, Path.Combine(localAppData, "Vitral"));
            AddCandidate(candidates, Path.Combine(userProfile, "Vitral"));
            AddCandidate(candidates, Path.Combine(userProfile, "Downloads", "VItral"));
            AddCandidate(candidates, Path.Combine(userProfile, "Downloads", "Vitral"));
            AddCandidate(candidates, Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Vitral"));

            foreach (string dir in candidates)
            {
                if (HasAppFiles(dir) && File.Exists(GetElectronPath(dir)))
                {
                    return dir;
                }
                if (missingDepsDir == null && HasAppFiles(dir))
                {
                    missingDepsDir = dir;
                }
            }

            return null;
        }

        private static bool HasAppFiles(string dir)
        {
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return false;
            return File.Exists(Path.Combine(dir, "main.js")) && File.Exists(Path.Combine(dir, "package.json"));
        }

        private static string GetElectronPath(string dir)
        {
            return Path.Combine(dir, "node_modules", "electron", "dist", "electron.exe");
        }

        private static void AddCandidate(List<string> list, string dir)
        {
            if (string.IsNullOrEmpty(dir)) return;
            string clean = TrimTrailingSeparator(dir);
            foreach (string existing in list)
            {
                if (string.Equals(existing, clean, StringComparison.OrdinalIgnoreCase)) return;
            }
            list.Add(clean);
        }

        private static string TrimTrailingSeparator(string path)
        {
            if (string.IsNullOrEmpty(path)) return path;
            return path.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        }

        private static void SaveInstallPath(string appDir)
        {
            try
            {
                string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "vitral");
                Directory.CreateDirectory(dir);
                File.WriteAllText(Path.Combine(dir, "install-path.txt"), appDir, Encoding.UTF8);
            }
            catch { }
        }

        private static bool TryInstallDependencies(string appDir)
        {
            string npmCmd = FindNpm(appDir);
            if (npmCmd == null)
            {
                MessageBox.Show(
                    "O Node.js/npm não foi encontrado neste computador.\n" +
                    "Execute o VitralSetup.exe para instalar tudo automaticamente.",
                    "Dependência ausente",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return false;
            }

            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = "cmd.exe";
                psi.Arguments = "/c \"\"" + npmCmd + "\" install --no-audit --no-fund\"";
                psi.WorkingDirectory = appDir;
                psi.UseShellExecute = true;
                string nodeDir = Path.GetDirectoryName(npmCmd);
                if (!string.IsNullOrEmpty(nodeDir))
                {
                    psi.UseShellExecute = false;
                    psi.EnvironmentVariables["PATH"] = nodeDir + ";" + (Environment.GetEnvironmentVariable("PATH") ?? "");
                }
                Process p = Process.Start(psi);
                p.WaitForExit();
                if (p.ExitCode != 0) return false;

                string electronExe = GetElectronPath(appDir);
                string installJs = Path.Combine(appDir, "node_modules", "electron", "install.js");
                if (!File.Exists(electronExe) && File.Exists(installJs) && !string.IsNullOrEmpty(nodeDir))
                {
                    ProcessStartInfo nsi = new ProcessStartInfo();
                    nsi.FileName = Path.Combine(nodeDir, "node.exe");
                    nsi.Arguments = QuoteArg(installJs);
                    nsi.WorkingDirectory = appDir;
                    nsi.UseShellExecute = false;
                    Process np = Process.Start(nsi);
                    np.WaitForExit();
                }
                return File.Exists(electronExe);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Falha ao executar npm install:\n" + ex.Message, "Erro", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return false;
            }
        }

        private static string FindNpm(string appDir)
        {
            string portable = Path.Combine(appDir, "runtime", "node", "npm.cmd");
            if (File.Exists(portable)) return portable;

            string programFiles = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "npm.cmd");
            if (File.Exists(programFiles)) return programFiles;

            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            foreach (string part in pathEnv.Split(';'))
            {
                if (string.IsNullOrWhiteSpace(part)) continue;
                try
                {
                    string candidate = Path.Combine(part.Trim(), "npm.cmd");
                    if (File.Exists(candidate)) return candidate;
                }
                catch { }
            }
            return null;
        }

        private static string QuoteArg(string value)
        {
            return "\"" + value.Replace("\"", "\\\"") + "\"";
        }
    }
}
