# Changelog

Todo prompt o modificación aplicada al repo debe registrarse aquí con fecha, bloque, resumen y archivos tocados.

## 2026-12-17 — Explorador de sets al estilo Collectr

- **Bloque:** Fase 1, Bloque B.
- **Resumen:** El explorador pasa a un grid denso, con `Expansiones Pokémon`, buscador y eras sin barra nativa. Las pestañas `ES-LATAM` y `EN` escriben la preferencia global, así que nombres y fotos siguen a la barra. Cada carta prueba `low.webp` y `low.png` del idioma activo y, en español, la versión en inglés antes del placeholder. `SET_NAMES_LATAM` acepta `logoUrl` local. La caché del catálogo es `app_tcg_sets_v3`.
- **Archivos tocados:**
  - `src/data/setNamesLatam.ts`
  - `src/services/sets.ts`
  - `src/features/sets/SetExplorer.tsx`
  - `src/features/sets/SetDetailView.tsx`
  - `src/features/sets/SetLogo.tsx`
  - `src/features/search/CardImage.tsx`
  - `docs/ROADMAP.md`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Explorador de sets: cards, logos y fotos

- **Bloque:** Explorador visual de expansiones.
- **Resumen:** Las expansiones quedan en cards de la misma altura, con badge de código si el logo no existe. El catálogo une `EN` y `ES` (sin TCG Pocket) y, si el logo o la foto en español fallan, prueba la versión en inglés antes del placeholder. La caché del catálogo pasó a `app_tcg_sets_v2`.
- **Archivos tocados:**
  - `src/services/sets.ts`
  - `src/features/sets/SetExplorer.tsx`
  - `src/features/sets/SetDetailView.tsx`
  - `src/features/search/CardImage.tsx`
  - `src/features/search/SearchPanel.tsx`
  - `src/index.css`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Explorador visual de expansiones

- **Bloque:** Fase 1, Bloque B.
- **Resumen:** Buscar tiene el cambio `Cartas | Expansiones`. El explorador agrupa las series de TCGdex (sin TCG Pocket), guarda el catálogo 24 h y usa nombres `ES-LATAM` cuando difieren de España (`sv09`, `me02`, `me02.5`, `me05`, `30th-c`). Cada expansión muestra logo, progreso de cartas únicas y valor en la moneda activa. El detalle ordena por número, filtra `Todas | Tengo | Faltan` y suma o quita copias en la carpeta activa. La fecha de lanzamiento sale al abrir el set, porque el listado de TCGdex no la trae.
- **Archivos tocados:**
  - `src/data/setNamesLatam.ts`
  - `src/services/sets.ts`
  - `src/features/sets/SetExplorer.tsx`
  - `src/features/sets/SetDetailView.tsx`
  - `src/features/sets/index.ts`
  - `src/features/search/SearchPanel.tsx`
  - `docs/ROADMAP.md`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Escáner: enfoque, linterna y disparo más quieto

- **Bloque:** Cámara y lote del escáner.
- **Resumen:** La cámara pide Full HD y enfoque continuo cuando el teléfono lo permite. Hay linterna si existe torch, y tocar el marco vuelve a enfocar. Auto arranca apagado. Al activarlo espera 1,2 s y solo dispara si el marco tiene contraste. Un mismo `card_id` resuelto por Auto en 5 s no se agrega otra vez; el disparo manual sí permite copias.
- **Archivos tocados:**
  - `src/features/scanner/ScannerPanel.tsx`
  - `src/features/scanner/camera.ts`
  - `src/features/scanner/crop.ts`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Escáner: cuota ilimitada para cuentas de prueba

- **Bloque:** Límite diario del escáner.
- **Resumen:** `scan-card` lee `SCAN_UNLIMITED_EMAILS`. Si la sesión está autenticada y el correo está en esa lista, no consume `consume_scan_quota` y responde `unlimited: true` con `remaining: null`. El escáner no muestra `Quedan X lecturas` para esas cuentas.
- **Archivos tocados:**
  - `supabase/functions/scan-card/index.ts`
  - `src/features/scanner/matchScan.ts`
  - `src/features/scanner/ScannerPanel.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Revisar lote: solo cartas válidas y cambiar coincidencia

- **Bloque:** Revisión del lote escaneado.
- **Resumen:** Revisar lote ya no lista lecturas fallidas ni cartas sin coincidencia. Cada carta válida se puede quitar con `×`. Si trae badge `Revisar` o hay otra versión en el catálogo, `Revisar` y `Cambiar` abren la comparación de la foto contra los resultados alternativos sin salir del lote.
- **Archivos tocados:**
  - `src/features/scanner/ScannerPanel.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Escáner: esquina más amplia, anti-ráfaga y cuota

- **Bloque:** Lectura y disparo automático.
- **Resumen:** El zoom de esquina cubre el 50% inferior izquierdo, con un margen para leer el número aunque la carta no llene el marco. Si el número no coincide, la sugerencia prioriza PS y rareza visual juntos (una Special Illustration Rare de 300 PS queda delante de una ex regular). En Auto, cada disparo espera 2,5 s y un cambio real de carta antes de volver a disparar. La píldora queda arriba del marco, el carrusel se desplaza a la carta nueva y un 429 apaga Auto sin meter una tarjeta rota al lote.
- **Archivos tocados:**
  - `src/features/scanner/crop.ts`
  - `src/features/scanner/matchScan.ts`
  - `src/features/scanner/ScannerPanel.tsx`
  - `supabase/functions/scan-card/index.ts`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Escáner a pantalla completa con lote

- **Bloque:** Captura, lectura y alta de cartas.
- **Resumen:** El escáner ocupa la pantalla, recorta el video al marco `2.5/3.5` y manda a Gemini la carta (hasta 960px) más un zoom del 35% inferior izquierdo. El número solo se acepta si se lee con seguridad; si no, los candidatos se ordenan por PS, primer ataque y rareza visual, y la bandeja marca `Revisar`. La cámara sigue abierta para escanear en lote, `Siguiente` abre la revisión (idioma, condición, variante y cantidad) y agrega el lote a la carpeta activa. La cámara se apaga al salir o al pasar a revisar.
- **Archivos tocados:**
  - `src/features/scanner/ScannerPanel.tsx`
  - `src/features/scanner/crop.ts`
  - `src/features/scanner/matchScan.ts`
  - `src/App.tsx`
  - `supabase/functions/scan-card/index.ts`
  - `docs/CHANGELOG.md`
  - `docs/ROADMAP.md`

## 2026-12-17 — Escáner: número nulo y lista de candidatos

- **Bloque:** Lectura y coincidencia del escáner.
- **Resumen:** Si el número de la esquina está borroso, Gemini devuelve `number: null` en lugar de inventar dígitos. La función responde `{ name, number, setCode }`. La ficha solo se abre sola cuando ese número existe y el `localId` coincide (`004` y `4`, solo la parte antes de `/`). Si `Victini 11` no trae resultados, se busca solo el nombre y se muestra la lista con `Leí "Victini (11)" · Elige la carta correcta:` y `Escanear otra`.
- **Archivos tocados:**
  - `supabase/functions/scan-card/index.ts`
  - `src/features/scanner/ScannerPanel.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Escáner: no abrir una carta distinta

- **Bloque:** Resultados del escáner.
- **Resumen:** La ficha se abre sola solo si el nombre y el número coinciden (`004` y `4` cuentan como el mismo). Si el número leído no está en TCGdex, no se abre el primer resultado: se avisa `Leí "Greninja ex (148/128)", pero no encontré ese número exacto` y se listan candidatos con miniatura, nombre, expansión y número, más `Escanear otra`.
- **Archivos tocados:**
  - `src/features/scanner/ScannerPanel.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Escáner: errores reales y candidatos del catálogo

- **Bloque:** Lectura de cartas y búsqueda.
- **Resumen:** Un fallo de red, la cuota (`429`) o un error del servidor ya no se muestran como falta de luz. Si Gemini lee nombre y número pero TCGdex no tiene esa carta, la pantalla muestra lo leído, candidatos por nombre y el botón `Buscar "…" en el catálogo`. `scan-card` registra el modelo, el status de Gemini y el JSON extraído, sin la foto, y limpia el prefijo `data:image` del base64. El modelo pasa a `gemini-3.5-flash-lite` (`gemini-2.5-flash-lite` responde 404) y se quita `thinkingBudget: 0`, que Gemini rechazaba con 400.
- **Archivos tocados:**
  - `supabase/functions/scan-card/index.ts`
  - `src/features/scanner/ScannerPanel.tsx`
  - `src/features/search/SearchPanel.tsx`
  - `src/App.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Escáner: visor, disparo manual y estabilidad

- **Bloque:** UX del escáner en móvil.
- **Resumen:** El visor queda en `max-h` de `55dvh` y se encoge si la barra inferior no deja sitio, para que la ayuda y los botones se vean completos. `Escanear ahora` dispara a mano en cualquier momento. El auto compara frames de `48×48` en gris con un umbral más holgado; el marco pasa a amarillo con movimiento y a verde con una barra durante los `0.7 s` quietos. El interruptor `Auto` queda discreto y sigue encendido por defecto.
- **Archivos tocados:**
  - `src/features/scanner/ScannerPanel.tsx`
  - `docs/CHANGELOG.md`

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
