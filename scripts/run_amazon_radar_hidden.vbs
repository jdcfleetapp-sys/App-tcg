' Radar de Amazon MX sin ventana. Salida y errores: scripts\amazon_radar.log
' Uso: wscript scripts\run_amazon_radar_hidden.vbs [--once] [--debug]
Option Explicit
Dim shell, fso, folder, command, arg
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = fso.GetParentFolderName(folder)
command = "pythonw """ & folder & "\amazon_radar.py"" --log-file """ & folder & "\amazon_radar.log"""
For Each arg In WScript.Arguments
  command = command & " " & arg
Next
' 0 = oculto. True = espera, para que el Programador sepa que sigue corriendo y no abra otro.
WScript.Quit shell.Run(command, 0, True)
