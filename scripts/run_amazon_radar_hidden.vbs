' Radar de Amazon MX sin ventana. Salida y errores: scripts\amazon_radar.log
' Uso: wscript scripts\run_amazon_radar_hidden.vbs [--once] [--debug]
Option Explicit
Dim shell, fso, folder, command, arg, code
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = fso.GetParentFolderName(folder)
command = "pythonw """ & folder & "\amazon_radar.py"" --log-file """ & folder & "\amazon_radar.log"""
For Each arg In WScript.Arguments
  command = command & " " & arg
Next
' 0 = oculto. True = espera, para que el Programador sepa que sigue corriendo y no abra otro.
' 75 = el radar se detecto colgado y se cerro: se vuelve a abrir.
Do
  code = shell.Run(command, 0, True)
  If code <> 75 Then Exit Do
  WScript.Sleep 60000
Loop
WScript.Quit code
