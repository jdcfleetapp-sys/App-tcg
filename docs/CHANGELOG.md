# Changelog

Todo prompt o modificación aplicada al repo debe registrarse aquí con fecha, bloque, resumen y archivos tocados.

## 2026-12-17 — PWA instalable y rewrite de Vercel

- **Bloque:** Despliegue. Sin cambios de base de datos.
- **Resumen:** `vercel.json` reescribe cualquier ruta a `index.html` para que `/c/:share_slug` sobreviva al recargar. El manifiesto `Tracker TCG LATAM` queda en `public/manifest.webmanifest`, con iconos 192 y 512, `standalone` y el verde oscuro `#101410`. `index.html` enlaza el manifiesto, el `theme-color` y el modo de app de iOS, con el título en español.
- **Archivos tocados:**
  - `vercel.json`
  - `public/manifest.webmanifest`
  - `public/icons/icon-192.png`
  - `public/icons/icon-512.png`
  - `index.html`
  - `vite.config.ts`
  - `docs/ROADMAP.md`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Intercambios, historial y mercado separado

- **Bloque:** Ficha del Tracker, calculadora de cambios y mercado P2P.
- **Resumen:** La ficha deja un solo botón `Agregar a intercambio` (entra en Yo doy) y un puente al Mercado que solo aparece si hay copias activas, sin mezclar precios de usuarios con el oficial. La calculadora guarda el borrador en `localStorage`, compara lados con porcentaje y efectivo, cierra el trato en `trades` / `trade_items` y puede actualizar la carpeta. El historial copia un resumen o lo exporta en PNG. Mercado es la quinta pestaña: filtros, detalle con fotos de 1200 px, publicación con 1–4 WebP y borrado físico al marcar vendida. El almacenamiento pasa por `mediaStorage` (Supabase hoy, stub de R2).
- **Archivos tocados:**
  - `supabase/migrations/007_trades_and_market.sql`
  - `src/context/TradeContext.tsx`
  - `src/features/search/CardSheet.tsx`
  - `src/features/trade/`
  - `src/features/market/`
  - `src/features/binders/BinderBody.tsx`
  - `src/features/binders/useBinderQuotes.ts`
  - `src/services/market.ts`
  - `src/services/trades.ts`
  - `src/services/mediaStorage.ts`
  - `src/services/binders.ts`
  - `src/lib/imageCompression.ts`
  - `src/lib/conditions.ts`
  - `src/components/ConditionGuideModal.tsx`
  - `src/App.tsx`
  - `docs/DB_SCHEMA.md`
  - `docs/CHANGELOG.md`
  - `docs/ROADMAP.md`

## 2026-12-17 — Pulido visual de navbar, ficha y holo

- **Bloque:** Layout y CSS.
- **Resumen:** El reflejo holo queda en opacidad 0.35 en reposo y 0.55 al mover el puntero, con menos saturación para no blanquear cartas claras. El navbar centra su contenido en `max-w-7xl` y cambia el toggle `MXN | USD` por un menú `MXN ▾`. La ficha separa Idioma, Condición y Variante en pills, deja la moneda junto a los precios (sincronizada con el menú global) y jerarquiza Agregar, Editar y Yo doy / Yo recibo. El layout principal reserva `pb-36` para la barra inferior.
- **Archivos tocados:**
  - `src/styles/holo-card.css`
  - `src/App.tsx`
  - `src/features/search/CardSheet.tsx`
  - `docs/ROADMAP.md`
  - `docs/CHANGELOG.md`

## 2026-12-17 — MCP de Supabase aislado al proyecto

- **Bloque:** Configuración local de Cursor.
- **Resumen:** `.cursor/mcp.json` apunta al MCP remoto oficial de Supabase con el `project_ref` de `VITE_SUPABASE_URL` (`ouvqxykjvgbqqvdwcvcq`). La sesión OAuth queda acotada a este proyecto.
- **Archivos tocados:**
  - `.cursor/mcp.json`
  - `docs/CHANGELOG.md`

## 2026-12-16 — Ficha integrada y fuente de precio

- **Bloque:** Navbar, ficha de carta y `tcgcsv-prices`.
- **Resumen:** La barra queda `sticky top-0 z-50` y la ficha deja de taparla: se abre debajo, con `← Volver a resultados`. Arriba van la carta y los datos; abajo, `Historial y métricas de precio` con tabs `7D | 30D | 90D | 1A` y el hueco de la gráfica de Fase 2. La ficha marca `Fuente: TCGCSV` o `Fuente: TCGdex`. En Base Set el matcher sigue uniendo `Base Set` y `Base Set (Shadowless)` y ahora conserva `1ª Edición Holo` aunque el feed no traiga mercado (no usa el 100000).
- **Archivos tocados:**
  - `src/App.tsx`
  - `src/features/search/CardSheet.tsx`
  - `supabase/functions/tcgcsv-prices/match.ts`
  - `src/services/tcgdex.ts`
  - `docs/ROADMAP.md`
  - `docs/CHANGELOG.md`

## 2026-12-16 — Idioma y moneda

- **Bloque:** Fase 1. Preferencia global y ajuste en la ficha.
- **Resumen:** `ES-LATAM` / `EN` y `MXN` / `USD` quedan en `localStorage` y en la barra. La ficha abre con esa preferencia y puede cambiar idioma, moneda y condición solo para esa carta; la opción activa va en lima con texto oscuro. Los tres niveles salen del motor en MXN y, si la moneda es USD, se dividen entre `usdToMxn`. Carpetas y la calculadora de cambios usan la moneda de la barra.
- **Archivos tocados:**
  - `src/context/PreferencesContext.tsx`
  - `src/App.tsx`
  - `src/engine/priceEngine.ts`
  - `src/features/search/CardSheet.tsx`
  - `src/features/binders/BinderBody.tsx`
  - `src/features/trade/TradePanel.tsx`
  - `docs/ROADMAP.md`
  - `docs/CHANGELOG.md`

## 2026-12-16 — TCGCSV como fuente de precios

- **Bloque:** Fase 1, Bloque C (parte 1). Sin migraciones nuevas.
- **Resumen:** `tcgcsv-prices` identifica el grupo por `setNameEn`, y en `base1` / Base Set consulta también `Base Set (Shadowless)`. La ficha usa ese mercado si el caché no tiene `variants_pricing.source = 'tcgcsv'` de menos de 24 h; si no hay coincidencia, sigue con TCGdex. En EN el MXN es `marketUsd × usdToMxn`. Prueba directa contra TCGCSV de `base1-4`: Ilimitada Holo 991.32 USD y Shadowless Holo 1632.93 USD. `1ª Edición Holo` no trae mercado (mid/low/high en 100000, el marcador de “sin precio”), así que no se muestra un MXN inventado. El deploy al proyecto remoto quedó pendiente: la CLI no tiene `SUPABASE_ACCESS_TOKEN`.
- **Archivos tocados:**
  - `supabase/functions/tcgcsv-prices/index.ts`
  - `src/services/tcgdex.ts`
  - `docs/ROADMAP.md`
  - `docs/DB_SCHEMA.md`
  - `docs/CHANGELOG.md`

## 2026-12-15 — HoloCard y Bloque A de carpetas

- **Bloque:** Fase 1 Bloque A (portafolio rápido) y efecto `<HoloCard/>` de Fase 2. Sin cambios de SQL.
- **Resumen:** Carta holográfica en la ficha (glare, holo, reverse, prism y normal, con puntero en el DOM y sin re-render). Carpeta activa en `localStorage`, alta rápida con `+` / stepper `- 1 +` en el grid y en la ficha, y vista de carpeta en pestañas Resumen (MXN, ganancia/pérdida, top 3, link público) y Cartas (filtros gratis). Si no hay carpetas, la primera carta crea `Principal`.
- **Archivos tocados:**
  - `src/components/HoloCard.tsx`
  - `src/styles/holo-card.css`
  - `src/context/activeBinder.tsx`
  - `src/features/binders/binderEdits.ts`
  - `src/features/binders/ActiveBinderBar.tsx`
  - `src/features/binders/BinderBody.tsx`
  - `src/features/binders/BindersPanel.tsx`
  - `src/features/binders/PublicBinder.tsx`
  - `src/features/search/SearchPanel.tsx`
  - `src/features/search/CardSheet.tsx`
  - `docs/ROADMAP.md`
  - `docs/CHANGELOG.md`

## 2026-12-15 — Roadmap: explorador, landing, PRO y Multi-TCG

- **Bloque:** Documentación (`docs/ROADMAP.md`). Sin cambios de código.
- **Resumen:** Explorador Visual de Sets en Fase 1 Bloque B (progreso `X/Y` y `%`, valor del set en MXN, filtro de idioma y buscador). En Fase 2: Landing Page pública (`/`) con Showcase de Creadores LATAM, y Plan PRO freemium. Nueva Fase 4: Hub Multi-TCG (One Piece, Yu-Gi-Oh!, Magic, Lorcana, Digimon, Dragon Ball).
- **Archivos tocados:**
  - `docs/ROADMAP.md`
  - `docs/CHANGELOG.md`

## 2026-12-15 — Fase 0 + Fase 1 base

- **Bloque:** Infraestructura (Fase 0, cerrada) y MVP core (Fase 1, base ya en el repo; pulido A/B/C sigue abierto en `docs/ROADMAP.md`).
- **Resumen:** Repo en `D:\app-tcg` con cliente Supabase, RLS y Auth Google. Motor de precios en MXN (`priceEngine.ts`) y tipo de cambio (`fx.ts`). Buscador unificado EN + ES con filtro anti-TCG Pocket y ficha con precios en MXN. Estructura inicial de carpetas (`/c/:share_slug`), cambios y escáner (`scan-card`). Migraciones `001`–`004`: perfiles, carpetas, cartas, caché de precios, producto cerrado, escritura autenticada del caché, variante en `binder_cards`, historial diario `card_price_history` y mapa `variants_pricing`. En el mismo árbol ya están `005` (cuota diaria `scan_quota`) y `006` (caché `tcgcsv_groups_cache`), más las Edge Functions `scan-card` y `tcgcsv-prices`. Esta entrada abre `docs/` (roadmap, esquema y este registro).
- **Archivos tocados:**
  - `supabase/migrations/001_init.sql`
  - `supabase/migrations/002_card_prices_cache_authenticated_write.sql`
  - `supabase/migrations/003_variants_and_history.sql`
  - `supabase/migrations/004_cache_variants.sql`
  - `supabase/migrations/005_scan_quota.sql`
  - `supabase/migrations/006_tcgcsv_groups_cache.sql`
  - `supabase/functions/scan-card/index.ts`
  - `supabase/functions/tcgcsv-prices/index.ts`
  - `supabase/functions/tcgcsv-prices/match.ts`
  - `src/lib/supabase.ts`
  - `src/engine/priceEngine.ts`
  - `src/engine/priceEngine.test.ts`
  - `src/services/fx.ts`
  - `src/services/tcgdex.ts`
  - `src/services/cardVariants.ts`
  - `src/services/binders.ts`
  - `src/features/search/`
  - `src/features/binders/`
  - `src/features/trade/`
  - `src/features/scanner/`
  - `docs/ROADMAP.md`
  - `docs/DB_SCHEMA.md`
  - `docs/CHANGELOG.md`
