# Radar local de Amazon MX

Corre en Windows con IP residencial y Google Chrome instalado. Copia `.env.radar.example` a `.env.radar` y completa `SUPABASE_SERVICE_ROLE_KEY`. El perfil local queda en `.radar-chrome-profile`.

```bat
pip install -r scripts/requirements-radar.txt
python -m playwright install chromium
scripts\run_amazon_radar.bat --once
```

Sin `--once`, el lanzador deja el radar en ciclo cada `RADAR_INTERVAL_SECONDS`.

## Sin ventana, al iniciar sesión

`run_amazon_radar_hidden.vbs` corre el radar con `pythonw`, sin consola. Escribe en `scripts/amazon_radar.log`, que rota al llegar a 1 MB y guarda 2 anteriores (`.log.1` y `.log.2`).

Para crear la tarea del Programador de Windows, pega esto en PowerShell desde la raíz del repo:

```powershell
$vbs = (Resolve-Path scripts\run_amazon_radar_hidden.vbs).Path
$action = New-ScheduledTaskAction -Execute wscript.exe -Argument "`"$vbs`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -Hidden -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName "Kardexia Radar Amazon" -Action $action -Trigger $trigger -Settings $settings
```

A mano, en el Programador de tareas: **Crear tarea** → General: marca **Oculto** → Desencadenadores: **Al iniciar sesión** → Acciones: programa `wscript.exe`, argumentos la ruta completa del `.vbs` entre comillas → Configuración: quita el límite de tiempo y elige **No iniciar una instancia nueva**.

```powershell
Start-ScheduledTask -TaskName "Kardexia Radar Amazon"      # iniciar ahora
Get-Content scripts\amazon_radar.log -Tail 20 -Encoding UTF8 # ver qué hizo

# detener: la tarea solo cierra el lanzador, así que después hay que cerrar el radar
Stop-ScheduledTask -TaskName "Kardexia Radar Amazon"
Get-CimInstance Win32_Process -Filter "Name='pythonw.exe'" | Where-Object CommandLine -match 'amazon_radar\.py' | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
```

## Reinicio automático

Si el radar pasa 15 minutos sin avanzar, lo anota en el log, cierra su Chrome y termina con el código 75. `run_amazon_radar_hidden.vbs` y `run_amazon_radar.bat` reconocen ese código y lo vuelven a abrir al minuto. Con `--once` no se reinicia. El tiempo suspendido de la PC no cuenta.

`run_amazon_radar.bat` escribe en la consola; con `--log-file scripts\amazon_radar.log` la manda al archivo.

Con el radar apagado, las ofertas siguen visibles con su último precio: solo caducan cuando vuelve a escanear y no las encuentra (36 h `hot`, 72 h `normal`).
