using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Windows.Forms;

[assembly: AssemblyTitle("鲸屿")]
[assembly: AssemblyDescription("小屿的江南水院")]
[assembly: AssemblyProduct("鲸屿独立版")]
[assembly: AssemblyVersion("1.15.0.0")]

internal static class IslandLauncher
{
    [STAThread]
    private static int Main(string[] args)
    {
        bool headless = args.Length == 1 && args[0] == "--no-open";
        string app = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app");
        var options = new ProcessStartInfo(
            Path.Combine(app, "runtime", "node.exe"), "lib/standalone.js --no-open")
        {
            WorkingDirectory = app, UseShellExecute = false, CreateNoWindow = true,
            WindowStyle = ProcessWindowStyle.Hidden, RedirectStandardOutput = true
        };
        options.EnvironmentVariables.Remove("NODE_OPTIONS");
        options.EnvironmentVariables.Remove("NODE_PATH");
        Process child = null;
        try
        {
            if (!File.Exists(Path.Combine(app, "鲸屿-江南水院-3D.html")))
                throw new FileNotFoundException();
            child = Process.Start(options);
            var address = child.StandardOutput.ReadLineAsync();
            if (!address.Wait(15000) || address.Result == null ||
                !Regex.IsMatch(address.Result, @"\Ahttp://127\.0\.0\.1:[0-9]{1,5}/[a-f0-9-]{36}/index\.html\z"))
                throw new InvalidOperationException();
            if (headless) Console.WriteLine(address.Result);
            else Process.Start(new ProcessStartInfo(address.Result) { UseShellExecute = true });
            return 0;
        }
        catch (Exception)
        {
            try { if (child != null && !child.HasExited) child.Kill(); }
            catch (SystemException) { }
            if (!headless)
                MessageBox.Show("水院暂时打不开。请完整解压鲸屿独立版，保留旁边的 app 文件夹，并检查默认浏览器。",
                    "鲸屿", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 1;
        }
        finally
        {
            if (child != null) child.Dispose();
        }
    }
}
