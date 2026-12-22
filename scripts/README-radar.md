# Radar local de Amazon MX

Corre en Windows con IP residencial. Copia `.env.radar.example` a `.env.radar` y completa `SUPABASE_SERVICE_ROLE_KEY`.

```bat
pip install -r scripts/requirements-radar.txt
python -m playwright install chromium
scripts\run_amazon_radar.bat --once
```

Sin `--once`, el lanzador deja el radar en ciclo cada `RADAR_INTERVAL_SECONDS`.
