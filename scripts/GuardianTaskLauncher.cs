using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Text.RegularExpressions;

internal static class GuardianTaskLauncher
{
    private static int Main()
    {
        // Remove only the launcher executable token, preserving PowerShell's raw arguments.
        string arguments = Regex.Replace(Environment.CommandLine, @"^\s*(?:""[^""]*""|\S+)\s*", "");
        var start = new ProcessStartInfo
        {
            FileName = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
            Arguments = arguments,
            WorkingDirectory = Environment.CurrentDirectory,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        try
        {
            using (Process child = Process.Start(start))
            {
                child.WaitForExit();
                return child.ExitCode;
            }
        }
        catch (Win32Exception error)
        {
            return error.NativeErrorCode == 0 ? 1 : error.NativeErrorCode;
        }
    }
}