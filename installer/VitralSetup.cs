using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

namespace VitralSetup
{
    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            ConfigureTls();

            string cliDir = null;
            bool silent = false;
            bool noShortcuts = false;
            bool noLaunch = false;

            if (args != null)
            {
                foreach (string a in args)
                {
                    if (string.Equals(a, "--silent", StringComparison.OrdinalIgnoreCase)) silent = true;
                    else if (string.Equals(a, "--no-shortcuts", StringComparison.OrdinalIgnoreCase)) noShortcuts = true;
                    else if (string.Equals(a, "--no-launch", StringComparison.OrdinalIgnoreCase)) noLaunch = true;
                    else if (a.StartsWith("--dir=", StringComparison.OrdinalIgnoreCase)) cliDir = a.Substring(6).Trim('"');
                }
            }

            if (silent)
            {
                string target = string.IsNullOrWhiteSpace(cliDir) ? SetupEngine.DefaultInstallDir() : Path.GetFullPath(cliDir);
                SetupOptions opts = new SetupOptions();
                opts.InstallDir = target;
                opts.CreateDesktopShortcut = !noShortcuts;
                opts.CreateStartMenuShortcut = !noShortcuts;
                opts.LaunchWhenDone = !noLaunch;

                try
                {
                    SetupEngine.Run(opts, delegate(int pct, string msg)
                    {
                        Console.WriteLine("[" + pct + "%] " + msg);
                    }, delegate(string log)
                    {
                        Console.WriteLine(log);
                    });
                    return 0;
                }
                catch (Exception ex)
                {
                    Console.Error.WriteLine("ERRO: " + ex.Message);
                    return 1;
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SetupForm(cliDir, !noShortcuts, !noLaunch));
            return 0;
        }

        private static void ConfigureTls()
        {
            try
            {
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)12288;
            }
            catch
            {
                try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; }
                catch { }
            }
        }
    }

    internal sealed class SetupOptions
    {
        public string InstallDir;
        public bool CreateDesktopShortcut;
        public bool CreateStartMenuShortcut;
        public bool LaunchWhenDone;
    }

    internal sealed class SetupForm : Form
    {
        private readonly TextBox _dirBox;
        private readonly Button _browseBtn;
        private readonly CheckBox _desktopChk;
        private readonly CheckBox _startMenuChk;
        private readonly CheckBox _launchChk;
        private readonly ProgressBar _progress;
        private readonly Label _statusLbl;
        private readonly TextBox _logBox;
        private readonly Button _installBtn;
        private readonly Button _closeBtn;
        private bool _running = false;
        private bool _finished = false;

        public SetupForm(string initialDir, bool shortcutsDefault, bool launchDefault)
        {
            Text = "Instalador do Vitral";
            ClientSize = new Size(580, 440);
            MinimumSize = new Size(520, 400);
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            Font = new Font("Segoe UI", 9.5f);
            BackColor = Color.FromArgb(24, 23, 34);
            ForeColor = Color.FromArgb(236, 234, 244);

            try
            {
                Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
            }
            catch { }

            Label title = new Label();
            title.Text = "Vitral — Instalação Completa";
            title.Font = new Font("Segoe UI", 14f, FontStyle.Bold);
            title.Location = new Point(22, 18);
            title.AutoSize = true;
            Controls.Add(title);

            Label subtitle = new Label();
            subtitle.Text = "Baixa automaticamente o Vitral do GitHub, garante o Node.js e instala todas as dependências.";
            subtitle.ForeColor = Color.FromArgb(176, 173, 194);
            subtitle.Location = new Point(22, 48);
            subtitle.Size = new Size(536, 22);
            Controls.Add(subtitle);

            Label dirLbl = new Label();
            dirLbl.Text = "Pasta de instalação:";
            dirLbl.Location = new Point(22, 82);
            dirLbl.AutoSize = true;
            Controls.Add(dirLbl);

            _dirBox = new TextBox();
            _dirBox.Text = string.IsNullOrWhiteSpace(initialDir) ? SetupEngine.DefaultInstallDir() : initialDir;
            _dirBox.Location = new Point(22, 104);
            _dirBox.Size = new Size(432, 26);
            _dirBox.BackColor = Color.FromArgb(35, 33, 49);
            _dirBox.ForeColor = Color.White;
            _dirBox.BorderStyle = BorderStyle.FixedSingle;
            Controls.Add(_dirBox);

            _browseBtn = new Button();
            _browseBtn.Text = "Procurar…";
            _browseBtn.Location = new Point(462, 102);
            _browseBtn.Size = new Size(96, 28);
            _browseBtn.FlatStyle = FlatStyle.Flat;
            _browseBtn.BackColor = Color.FromArgb(48, 45, 66);
            _browseBtn.ForeColor = Color.White;
            _browseBtn.Click += OnBrowse;
            Controls.Add(_browseBtn);

            _desktopChk = new CheckBox();
            _desktopChk.Text = "Criar atalho na Área de Trabalho";
            _desktopChk.Checked = shortcutsDefault;
            _desktopChk.Location = new Point(22, 140);
            _desktopChk.AutoSize = true;
            Controls.Add(_desktopChk);

            _startMenuChk = new CheckBox();
            _startMenuChk.Text = "Criar atalho no Menu Iniciar";
            _startMenuChk.Checked = shortcutsDefault;
            _startMenuChk.Location = new Point(260, 140);
            _startMenuChk.AutoSize = true;
            Controls.Add(_startMenuChk);

            _launchChk = new CheckBox();
            _launchChk.Text = "Abrir o Vitral ao concluir";
            _launchChk.Checked = launchDefault;
            _launchChk.Location = new Point(22, 166);
            _launchChk.AutoSize = true;
            Controls.Add(_launchChk);

            _statusLbl = new Label();
            _statusLbl.Text = "Pronto para instalar.";
            _statusLbl.ForeColor = Color.FromArgb(196, 193, 214);
            _statusLbl.Location = new Point(22, 200);
            _statusLbl.Size = new Size(536, 20);
            Controls.Add(_statusLbl);

            _progress = new ProgressBar();
            _progress.Location = new Point(22, 224);
            _progress.Size = new Size(536, 18);
            _progress.Minimum = 0;
            _progress.Maximum = 100;
            Controls.Add(_progress);

            _logBox = new TextBox();
            _logBox.Multiline = true;
            _logBox.ReadOnly = true;
            _logBox.ScrollBars = ScrollBars.Vertical;
            _logBox.Location = new Point(22, 252);
            _logBox.Size = new Size(536, 128);
            _logBox.BackColor = Color.FromArgb(16, 15, 24);
            _logBox.ForeColor = Color.FromArgb(200, 198, 215);
            _logBox.BorderStyle = BorderStyle.FixedSingle;
            _logBox.Font = new Font("Consolas", 8.5f);
            Controls.Add(_logBox);

            _installBtn = new Button();
            _installBtn.Text = "Instalar";
            _installBtn.Location = new Point(358, 394);
            _installBtn.Size = new Size(102, 32);
            _installBtn.FlatStyle = FlatStyle.Flat;
            _installBtn.BackColor = Color.FromArgb(139, 124, 246);
            _installBtn.ForeColor = Color.White;
            _installBtn.FlatAppearance.BorderSize = 0;
            _installBtn.Click += OnInstall;
            Controls.Add(_installBtn);

            _closeBtn = new Button();
            _closeBtn.Text = "Fechar";
            _closeBtn.Location = new Point(468, 394);
            _closeBtn.Size = new Size(90, 32);
            _closeBtn.FlatStyle = FlatStyle.Flat;
            _closeBtn.BackColor = Color.FromArgb(48, 45, 66);
            _closeBtn.ForeColor = Color.White;
            _closeBtn.Click += delegate { Close(); };
            Controls.Add(_closeBtn);

            FormClosing += delegate(object s, FormClosingEventArgs e)
            {
                if (_running) e.Cancel = true;
            };
        }

        private void OnBrowse(object sender, EventArgs e)
        {
            using (FolderBrowserDialog dlg = new FolderBrowserDialog())
            {
                dlg.Description = "Escolha a pasta onde o Vitral será instalado:";
                dlg.SelectedPath = _dirBox.Text;
                if (dlg.ShowDialog(this) == DialogResult.OK)
                {
                    _dirBox.Text = dlg.SelectedPath;
                }
            }
        }

        private async void OnInstall(object sender, EventArgs e)
        {
            if (_finished)
            {
                Close();
                return;
            }
            if (_running) return;

            string dir = (_dirBox.Text ?? "").Trim();
            if (string.IsNullOrEmpty(dir))
            {
                MessageBox.Show(this, "Informe uma pasta de instalação válida.", "Vitral", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            _running = true;
            _installBtn.Enabled = false;
            _browseBtn.Enabled = false;
            _dirBox.Enabled = false;
            _desktopChk.Enabled = false;
            _startMenuChk.Enabled = false;
            _launchChk.Enabled = false;
            _closeBtn.Enabled = false;
            _logBox.Clear();

            SetupOptions opts = new SetupOptions();
            opts.CreateDesktopShortcut = _desktopChk.Checked;
            opts.CreateStartMenuShortcut = _startMenuChk.Checked;
            opts.LaunchWhenDone = _launchChk.Checked;

            try
            {
                // Caminho inválido (ex.: "C:\a:b") lança aqui: dentro do try, a janela avisa e se destrava.
                opts.InstallDir = Path.GetFullPath(dir);
                await Task.Run(delegate
                {
                    SetupEngine.Run(opts, UpdateProgress, AppendLog);
                });
                _finished = true;
                _installBtn.Text = "Concluir";
                _installBtn.Enabled = true;
                _closeBtn.Enabled = true;
                MessageBox.Show(
                    this,
                    "Vitral instalado com sucesso em:\n" + opts.InstallDir + "\n\nVocê pode reabri-lo a qualquer momento pelo Vitral.exe ou pelos atalhos criados.",
                    "Instalação concluída",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information
                );
            }
            catch (Exception ex)
            {
                AppendLog("ERRO: " + ex.Message);
                _statusLbl.Text = "Falha na instalação.";
                _installBtn.Enabled = true;
                _browseBtn.Enabled = true;
                _dirBox.Enabled = true;
                _desktopChk.Enabled = true;
                _startMenuChk.Enabled = true;
                _launchChk.Enabled = true;
                _closeBtn.Enabled = true;
                MessageBox.Show(
                    this,
                    "Ocorreu um erro durante a instalação:\n\n" + ex.Message,
                    "Erro na instalação",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
            }
            finally
            {
                _running = false;
            }
        }

        private void UpdateProgress(int percent, string status)
        {
            if (InvokeRequired)
            {
                BeginInvoke(new Action<int, string>(UpdateProgress), percent, status);
                return;
            }
            if (percent < 0) percent = 0;
            if (percent > 100) percent = 100;
            _progress.Value = percent;
            _statusLbl.Text = status;
        }

        private void AppendLog(string line)
        {
            if (string.IsNullOrEmpty(line)) return;
            if (InvokeRequired)
            {
                BeginInvoke(new Action<string>(AppendLog), line);
                return;
            }
            _logBox.AppendText(line + Environment.NewLine);
        }
    }

    internal static class SetupEngine
    {
        private const string RepoZipUrl = "https://github.com/h4ast1y-lab/DeskBetter/archive/refs/heads/main.zip";
        private const string NodeIndexUrl = "https://nodejs.org/dist/index.json";

        public static string DefaultInstallDir()
        {
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            return Path.Combine(localAppData, "Vitral");
        }

        public static void Run(SetupOptions opts, Action<int, string> onProgress, Action<string> onLog)
        {
            string installDir = opts.InstallDir;
            Directory.CreateDirectory(installDir);

            onProgress(5, "Encerrando instâncias antigas na pasta de destino...");
            StopExistingVitral(installDir, onLog);

            string tempZip = Path.Combine(Path.GetTempPath(), "vitral-src-" + Guid.NewGuid().ToString("N") + ".zip");
            try
            {
                onProgress(10, "Baixando código do Vitral no GitHub...");
                onLog("Baixando: " + RepoZipUrl);
                DownloadFile(RepoZipUrl, tempZip, delegate(int dlPct)
                {
                    onProgress(10 + (dlPct * 20) / 100, "Baixando projeto do GitHub (" + dlPct + "%)...");
                });

                onProgress(32, "Extraindo arquivos do Vitral...");
                ExtractRepoZip(tempZip, installDir, onLog);
            }
            finally
            {
                try { if (File.Exists(tempZip)) File.Delete(tempZip); } catch { }
            }

            onProgress(40, "Instalando executável Vitral.exe...");
            string launcherExe = Path.Combine(installDir, "Vitral.exe");
            WriteEmbeddedResource("Vitral.exe", launcherExe, onLog);

            onProgress(45, "Verificando Node.js e npm...");
            string nodeDir = EnsureNodeJs(installDir, onProgress, onLog);

            onProgress(65, "Instalando dependências (Electron e Koffi)...");
            RunNpmInstall(installDir, nodeDir, onLog);

            string electronExe = Path.Combine(installDir, "node_modules", "electron", "dist", "electron.exe");
            string electronInstallJs = Path.Combine(installDir, "node_modules", "electron", "install.js");
            if (!File.Exists(electronExe) && File.Exists(electronInstallJs))
            {
                onProgress(78, "Baixando binário do Electron...");
                RunNodeScript(installDir, nodeDir, electronInstallJs, onLog);
            }

            if (!File.Exists(electronExe))
            {
                throw new InvalidOperationException("A instalação terminou, mas o Electron não foi encontrado em " + electronExe);
            }

            onProgress(92, "Registrando instalação e criando atalhos...");
            SaveInstallLocation(installDir);

            if (opts.CreateDesktopShortcut)
            {
                string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                CreateShortcut(Path.Combine(desktop, "Vitral.lnk"), launcherExe, installDir, "Abrir o Vitral");
                onLog("Atalho criado na Área de Trabalho.");
            }
            if (opts.CreateStartMenuShortcut)
            {
                string programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                CreateShortcut(Path.Combine(programs, "Vitral.lnk"), launcherExe, installDir, "Abrir o Vitral");
                onLog("Atalho criado no Menu Iniciar.");
            }

            onProgress(100, "Vitral instalado com sucesso!");
            onLog("Instalação concluída em: " + installDir);

            if (opts.LaunchWhenDone && File.Exists(launcherExe))
            {
                onLog("Abrindo o Vitral...");
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = launcherExe;
                psi.WorkingDirectory = installDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                Process.Start(psi);
            }
        }

        private static void StopExistingVitral(string installDir, Action<string> onLog)
        {
            string normalized = Path.GetFullPath(installDir).TrimEnd('\\') + "\\";
            string[] names = new string[] { "electron", "vitral-vigia" };
            foreach (string name in names)
            {
                try
                {
                    foreach (Process p in Process.GetProcessesByName(name))
                    {
                        try
                        {
                            string path = p.MainModule != null ? p.MainModule.FileName : "";
                            if (!string.IsNullOrEmpty(path) && path.StartsWith(normalized, StringComparison.OrdinalIgnoreCase))
                            {
                                onLog("Encerrando processo ativo: " + p.ProcessName + " (" + p.Id + ")");
                                p.Kill();
                                p.WaitForExit(4000);
                            }
                        }
                        catch { }
                        finally { p.Dispose(); }
                    }
                }
                catch { }
            }
        }

        private static void DownloadFile(string url, string destination, Action<int> onPercent)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.UserAgent = "VitralSetup/1.0";
            req.AllowAutoRedirect = true;
            req.Timeout = 30000;
            req.ReadWriteTimeout = 60000;

            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            {
                long total = resp.ContentLength;
                byte[] buffer = new byte[65536];
                long readTotal = 0;
                int lastPct = -1;

                using (Stream input = resp.GetResponseStream())
                using (FileStream output = File.Create(destination))
                {
                    int read;
                    while ((read = input.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        output.Write(buffer, 0, read);
                        readTotal += read;
                        if (total > 0 && onPercent != null)
                        {
                            int pct = (int)((readTotal * 100L) / total);
                            if (pct != lastPct)
                            {
                                lastPct = pct;
                                onPercent(pct);
                            }
                        }
                    }
                }
            }
        }

        private static string DownloadText(string url)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.UserAgent = "VitralSetup/1.0";
            req.AllowAutoRedirect = true;
            req.Timeout = 30000;

            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            using (Stream input = resp.GetResponseStream())
            using (StreamReader reader = new StreamReader(input, Encoding.UTF8))
            {
                return reader.ReadToEnd();
            }
        }

        private static void ExtractRepoZip(string zipPath, string installDir, Action<string> onLog)
        {
            string fullRoot = Path.GetFullPath(installDir);
            if (!fullRoot.EndsWith("\\")) fullRoot += "\\";
            string selfExe = "";
            try { selfExe = Path.GetFullPath(Assembly.GetExecutingAssembly().Location); } catch { }

            int count = 0;
            using (ZipArchive archive = ZipFile.OpenRead(zipPath))
            {
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    string entryPath = entry.FullName.Replace('/', '\\');
                    int slash = entryPath.IndexOf('\\');
                    if (slash < 0) continue;
                    string rel = entryPath.Substring(slash + 1).TrimStart('\\');
                    if (string.IsNullOrEmpty(rel)) continue;

                    string target = Path.GetFullPath(Path.Combine(fullRoot, rel));
                    if (!target.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase)) continue;

                    if (entry.FullName.EndsWith("/"))
                    {
                        Directory.CreateDirectory(target);
                        continue;
                    }

                    if (!string.IsNullOrEmpty(selfExe) && string.Equals(target, selfExe, StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }

                    // Reinstalar por cima não desfaz os temas que a pessoa mudou no editor.
                    if (rel.StartsWith("themes\\", StringComparison.OrdinalIgnoreCase) && File.Exists(target)) continue;

                    Directory.CreateDirectory(Path.GetDirectoryName(target));
                    try
                    {
                        entry.ExtractToFile(target, true);
                        count++;
                    }
                    catch (IOException)
                    {
                        // Ignora arquivo bloqueado se for o proprio instalador em uso
                        if (!target.EndsWith("VitralSetup.exe", StringComparison.OrdinalIgnoreCase)) throw;
                    }
                }
            }
            onLog("Extraídos " + count + " arquivos do repositório.");
        }

        private static void WriteEmbeddedResource(string resourceName, string targetPath, Action<string> onLog)
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream s = asm.GetManifestResourceStream(resourceName))
            {
                if (s == null) return;
                using (FileStream fs = File.Create(targetPath))
                {
                    s.CopyTo(fs);
                }
                onLog("Launcher gravado em: " + targetPath);
            }
        }

        private static string EnsureNodeJs(string installDir, Action<int, string> onProgress, Action<string> onLog)
        {
            string existing = FindValidNodeDir(installDir);
            if (existing != null)
            {
                onLog("Node.js encontrado em: " + existing);
                return existing;
            }

            onLog("Node.js >= 22 não encontrado no sistema. Baixando Node.js LTS portátil...");
            onProgress(48, "Consultando versão LTS do Node.js...");

            string json = DownloadText(NodeIndexUrl);
            JavaScriptSerializer serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = int.MaxValue;
            object[] releases = serializer.Deserialize<object[]>(json);

            bool isArm64 = string.Equals(Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE"), "ARM64", StringComparison.OrdinalIgnoreCase)
                || string.Equals(Environment.GetEnvironmentVariable("PROCESSOR_ARCHITEW6432"), "ARM64", StringComparison.OrdinalIgnoreCase);
            string wantedFileTag = isArm64 ? "win-arm64-zip" : "win-x64-zip";
            string archSuffix = isArm64 ? "win-arm64" : "win-x64";

            string chosenVersion = null;
            if (releases != null)
            {
                foreach (object item in releases)
                {
                    Dictionary<string, object> obj = item as Dictionary<string, object>;
                    if (obj == null) continue;
                    object ltsObj;
                    if (!obj.TryGetValue("lts", out ltsObj) || ltsObj == null) continue;
                    if (ltsObj is bool && !(bool)ltsObj) continue;

                    object filesObj;
                    if (!obj.TryGetValue("files", out filesObj)) continue;
                    ArrayList files = filesObj as ArrayList;
                    if (files == null) continue;

                    bool hasZip = false;
                    foreach (object f in files)
                    {
                        if (string.Equals(f as string, wantedFileTag, StringComparison.OrdinalIgnoreCase))
                        {
                            hasZip = true;
                            break;
                        }
                    }
                    if (!hasZip) continue;

                    chosenVersion = obj["version"] as string;
                    if (!string.IsNullOrEmpty(chosenVersion)) break;
                }
            }

            if (string.IsNullOrEmpty(chosenVersion))
            {
                throw new InvalidOperationException("Não foi possível localizar o pacote LTS do Node.js para Windows.");
            }

            string nodeZipUrl = "https://nodejs.org/dist/" + chosenVersion + "/node-" + chosenVersion + "-" + archSuffix + ".zip";
            string tempNodeZip = Path.Combine(Path.GetTempPath(), "vitral-node-" + Guid.NewGuid().ToString("N") + ".zip");
            string runtimeDir = Path.Combine(installDir, "runtime");
            string nodeTargetDir = Path.Combine(runtimeDir, "node");

            try
            {
                onLog("Baixando Node.js " + chosenVersion + ": " + nodeZipUrl);
                DownloadFile(nodeZipUrl, tempNodeZip, delegate(int pct)
                {
                    onProgress(50 + (pct * 12) / 100, "Baixando Node.js " + chosenVersion + " (" + pct + "%)...");
                });

                onProgress(63, "Extraindo Node.js portátil...");
                if (Directory.Exists(nodeTargetDir)) Directory.Delete(nodeTargetDir, true);
                Directory.CreateDirectory(runtimeDir);
                // Sobra de uma extração interrompida: o .NET não extrai por cima de arquivos que já existem.
                string extracted = Path.Combine(runtimeDir, "node-" + chosenVersion + "-" + archSuffix);
                if (Directory.Exists(extracted)) Directory.Delete(extracted, true);
                ZipFile.ExtractToDirectory(tempNodeZip, runtimeDir);

                if (!Directory.Exists(extracted))
                {
                    throw new DirectoryNotFoundException("Pasta extraída do Node.js não encontrada: " + extracted);
                }
                Directory.Move(extracted, nodeTargetDir);
            }
            finally
            {
                try { if (File.Exists(tempNodeZip)) File.Delete(tempNodeZip); } catch { }
            }

            if (!File.Exists(Path.Combine(nodeTargetDir, "npm.cmd")))
            {
                throw new FileNotFoundException("npm.cmd não encontrado após extrair Node.js em " + nodeTargetDir);
            }

            onLog("Node.js portátil pronto em: " + nodeTargetDir);
            return nodeTargetDir;
        }

        private static string FindValidNodeDir(string installDir)
        {
            List<string> dirs = new List<string>();
            dirs.Add(Path.Combine(installDir, "runtime", "node"));
            dirs.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs"));
            dirs.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "nodejs"));

            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            foreach (string part in pathEnv.Split(';'))
            {
                if (!string.IsNullOrWhiteSpace(part)) dirs.Add(part.Trim());
            }

            foreach (string d in dirs)
            {
                try
                {
                    string nodeExe = Path.Combine(d, "node.exe");
                    string npmCmd = Path.Combine(d, "npm.cmd");
                    if (!File.Exists(nodeExe) || !File.Exists(npmCmd)) continue;
                    if (GetNodeMajorVersion(nodeExe) >= 22) return d;
                }
                catch { }
            }
            return null;
        }

        private static int GetNodeMajorVersion(string nodeExe)
        {
            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = nodeExe;
            psi.Arguments = "-v";
            psi.UseShellExecute = false;
            psi.RedirectStandardOutput = true;
            psi.CreateNoWindow = true;
            using (Process p = Process.Start(psi))
            {
                string outText = p.StandardOutput.ReadToEnd().Trim();
                p.WaitForExit(3000);
                if (outText.StartsWith("v", StringComparison.OrdinalIgnoreCase)) outText = outText.Substring(1);
                int dot = outText.IndexOf('.');
                string majorStr = dot > 0 ? outText.Substring(0, dot) : outText;
                int major;
                return int.TryParse(majorStr, out major) ? major : 0;
            }
        }

        private static void RunNpmInstall(string installDir, string nodeDir, Action<string> onLog)
        {
            string npmCmd = Path.Combine(nodeDir, "npm.cmd");
            onLog("Executando npm install em " + installDir + "...");

            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = "cmd.exe";
            psi.Arguments = "/c \"\"" + npmCmd + "\" install --no-audit --no-fund\"";
            psi.WorkingDirectory = installDir;
            psi.UseShellExecute = false;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.CreateNoWindow = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;
            psi.EnvironmentVariables["PATH"] = nodeDir + ";" + (Environment.GetEnvironmentVariable("PATH") ?? "");
            psi.EnvironmentVariables["npm_config_update_notifier"] = "false";

            using (Process p = new Process())
            {
                p.StartInfo = psi;
                p.OutputDataReceived += delegate(object s, DataReceivedEventArgs ev)
                {
                    if (!string.IsNullOrWhiteSpace(ev.Data)) onLog(ev.Data);
                };
                p.ErrorDataReceived += delegate(object s, DataReceivedEventArgs ev)
                {
                    if (!string.IsNullOrWhiteSpace(ev.Data)) onLog(ev.Data);
                };
                p.Start();
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                p.WaitForExit();
                if (p.ExitCode != 0)
                {
                    throw new InvalidOperationException("npm install falhou com código " + p.ExitCode + ".");
                }
            }
        }

        private static void RunNodeScript(string installDir, string nodeDir, string scriptPath, Action<string> onLog)
        {
            string nodeExe = Path.Combine(nodeDir, "node.exe");
            onLog("Executando: " + nodeExe + " " + scriptPath);

            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = nodeExe;
            psi.Arguments = "\"" + scriptPath + "\"";
            psi.WorkingDirectory = installDir;
            psi.UseShellExecute = false;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.CreateNoWindow = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;
            psi.EnvironmentVariables["PATH"] = nodeDir + ";" + (Environment.GetEnvironmentVariable("PATH") ?? "");

            using (Process p = new Process())
            {
                p.StartInfo = psi;
                p.OutputDataReceived += delegate(object s, DataReceivedEventArgs ev)
                {
                    if (!string.IsNullOrWhiteSpace(ev.Data)) onLog(ev.Data);
                };
                p.ErrorDataReceived += delegate(object s, DataReceivedEventArgs ev)
                {
                    if (!string.IsNullOrWhiteSpace(ev.Data)) onLog(ev.Data);
                };
                p.Start();
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                p.WaitForExit();
                if (p.ExitCode != 0)
                {
                    throw new InvalidOperationException("Falha ao baixar o binário do Electron (código " + p.ExitCode + ").");
                }
            }
        }

        private static void SaveInstallLocation(string installDir)
        {
            try
            {
                string appDataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "vitral");
                Directory.CreateDirectory(appDataDir);
                File.WriteAllText(Path.Combine(appDataDir, "install-path.txt"), installDir, Encoding.UTF8);
            }
            catch { }

            try
            {
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Software\Vitral"))
                {
                    if (key != null) key.SetValue("InstallPath", installDir);
                }
            }
            catch { }
        }

        private static void CreateShortcut(string shortcutPath, string targetPath, string workingDir, string description)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(shortcutPath));
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            object shell = Activator.CreateInstance(shellType);
            try
            {
                object shortcut = shellType.InvokeMember(
                    "CreateShortcut",
                    BindingFlags.InvokeMethod,
                    null,
                    shell,
                    new object[] { shortcutPath }
                );
                Type scType = shortcut.GetType();
                scType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { targetPath });
                scType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { workingDir });
                scType.InvokeMember("Description", BindingFlags.SetProperty, null, shortcut, new object[] { description });
                scType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { targetPath + ",0" });
                scType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
                Marshal.FinalReleaseComObject(shortcut);
            }
            finally
            {
                Marshal.FinalReleaseComObject(shell);
            }
        }
    }
}
