# Roadmap — Kardexia (`app-tcg`)
Tracker de cartas Pokémon TCG *zero-friction* y *mobile-first* en **MXN**, diseñado para competir directamente con Collectr en México y LATAM mediante precios reales de mercado, soporte bilingüe (`EN / ES-LATAM`), carpetas compartibles y escaneo rápido con cámara.

## Stack y Reglas Base
- **Frontend:** React, TypeScript, Vite, Tailwind CSS (PWA listo para móvil).
- **Backend / DB:** Supabase (Auth Google, PostgreSQL, RLS, Edge Functions).
- **Catálogo e Imágenes:** `TCGdex` (búsqueda unificada `EN + ES` y catálogo japonés `JA`, filtro estricto anti-TCG Pocket).
- **Precios y Variantes:** `TCGCSV` (espejo diario gratuito de TCGplayer) + fallback `TCGdex` + caché 24h.
- **Escáner IA:** Gemini 3.5 Flash-Lite en `scan-card` (carta recortada + zoom de esquina, cuota diaria). Sin `thinkingBudget`.
- **Motor de Precios (`priceEngine.ts`):** Moneda **MXN**, idiomas **`EN`** / **`ES-LATAM`** / **`JP`**, condiciones (`NM` a `DMG`) y 3 niveles (**Intercambio 100%**, **Efectivo 85%**, **Tienda 115%**).

## Roadmap oficial

Orden de trabajo vigente. Las fases de abajo quedan como historial y detalle; si algo no coincide, manda esta lista.

1. **Web Core & Seguridad (Completado):** `kardexia.app`, Google OAuth PKCE, Olas 1–2 (`026`–`027`), rutas protegidas (`/mercado`, `/escanear`, `/carpetas`, `/cambios`) y CSP activa.
2. **Sprint 2A (Completado, `028`):** Watchlist visible con match en Mercado, filtro Estado/Ciudad y tipos de entrega, telemetría de vistas/clics para vendedores.
3. **Sprint 2B (Completado, `029`):** fix de CORS en Workbox, banner y logo de tienda independientes de la foto personal, panel Admin de estadísticas (`get_admin_stats` + Vercel Web Analytics) y campana de notificaciones (`announcements` globales/notas de versión + `user_notifications` personales, preparada para push en Expo).
4. **Sprint 2C (En curso, `031`, antes de Expo): Monetización v1.** Suscripción única `Kardexia PRO` ($79 MXN/mes) con Stripe Checkout + webhook, límites dinámicos, retiro por reembolso o disputa y activación manual en Admin (cortesías y SPEI). Visible solo para administradores hasta `VITE_PRO_PUBLIC=true`, con llaves reales. Falta resolver la facturación RESICO.
   - **Pack Pre-Lanzamiento (Completado):** página de carpeta en una foto (PRO), importador de colecciones por CSV o lista pegada, y `Cuánto pagaste` con `Usar precio de hoy`.
   - **Pagos móviles, servidor listo (Completado, `033`):** PRO desde Stripe, App Store, Google Play o cortesía con una sola fuente (`pro_access`), `revenuecat-webhook` cerrado hasta tener su secreto y bloqueo de cobro doble. Falta con Expo: productos en las tiendas, proyecto de RevenueCat, `REVENUECAT_WEBHOOK_AUTH`, `Purchases.logIn(auth.users.id)` y mencionar las tiendas en Términos y Privacidad. Contrato en `docs/DB_SCHEMA.md` (`033`).
5. **Expo v1.0 (Android + iOS):** App nativa compartiendo el backend Supabase, cámara nativa, push notifications y Sign in with Apple.
6. **Landing Page (`/`):** Portada comercial en `kardexia.app` ya con Web + App estables.
7. **v1.1 (Web + App):**
   - **Pre-grading (Web y App Expo):** modo `Pre-grading` dentro de `Escáner` + accesos desde `Carpetas` y panel `Gradeadas`; medidor geométrico de centrado (frente/reverso vs. PSA/CGC/BGS), revisión asistida con IA de esquinas/bordes/superficie y calculadora de ROI con `graded-prices`, compartiendo motor y Edge Function entre Web y Expo.
   - **Tracker de Producto Cerrado híbrido MX/US:** catálogo por expansión/idioma con valuación híbrida (prioridad mediana MX de radar/tiendas y fallback etiquetado `Ref. mercado US`).
   - **Directorio de Tiendas** (pestaña dedicada en `/mercado`).
8. **v1.2 (Expansión):** publicaciones destacadas y CSV para tiendas, Preventas, Accesorios, Playsets y vitrina P2P local.

## Fase 0: Setup e Infraestructura ✅ COMPLETADA
- [x] Repo inicializado en `D:\app-tcg`, Supabase conectado, RLS y Google OAuth activos.

## Fase 1: MVP Core ✅ COMPLETADA
### Ya implementado (base)
- [x] Motor de precios (`priceEngine.ts`) y tipo de cambio (`fx.ts`).
- [x] Buscador unificado `EN + ES` con filtro anti-TCG Pocket y ficha responsiva con etiqueta `MXN`.
- [x] Migraciones base (`003_variants_and_history.sql`, `004_cache_variants.sql`).
- [x] Estructura inicial de Carpetas (`/c/:share_slug`), Cambios y Escáner (`scan-card`).
- [x] Escáner a pantalla completa: marco de carta, lote continuo, zoom de esquina y alta del lote en la carpeta activa.
- [x] Selectores de idioma (`ES-LATAM` / `EN`) y moneda (`MXN` / `USD`) en la barra y en la ficha. La ficha puede cambiarlos solo para esa carta.

### Cierre de Fase 1 (por bloques)
- [x] **Bloque A — Carpetas y Portafolio rápido (mejorando UX vs Collectr):**
  - Selector de **carpeta activa por defecto** (`Agregando a: [Carpeta]`) con botón rápido `+` y stepper `- 1 +` directo en grid y ficha.
  - Vista de carpeta dividida en **`Resumen`** (valor total Intercambio/Efectivo MXN, ganancia/pérdida real gratis, Top cartas más valiosas, link público) y **`Cartas`** (filtros de idioma/precio gratis).
- [x] **Bloque B — Selector de Set visual + Calculadora de Cambios real:**
  - Explorador denso en Buscar (`Cartas | Expansiones`), ordenado de más reciente a más antiguo, con idioma `ES-LATAM` / `EN` sincronizado a la barra, logos y progreso sutil.
  - El detalle lista las cartas por número en el idioma activo, con `Todas | Tengo | Faltan` y stepper bajo el arte. Si falta la foto en español, usa la inglesa. Portada y fotos que TCGdex no trae se piden a TCGCSV por la Edge Function.
  - [x] Calculadora de cambios con **porcentaje independiente por lado** (`100%`, `85%`, `80%`, `70%` o personalizado) + **campo de efectivo (`+$ MXN`)** para tratos asimétricos. Historial, resumen compartible y sync opcional de carpeta en `007`.
- [x] **Bloque C — Precios TCGCSV + Despliegue en Vercel (HTTPS):**
  - [x] Edge Function `tcgcsv-prices` para igualar precios y variantes (*Unlimited*, *Shadowless*, *1st Edition*, *Reverse Holo*) contra Collectr.
  - [x] `GEMINI_API_KEY` en Supabase Secrets.
  - [x] `vercel.json` con rewrite SPA y manifest PWA instalable (`Tracker TCG LATAM`, iconos 192 y 512, `theme-color` `#101410`).
  - [x] Deploy en **Vercel** (HTTPS) para probar el escáner desde el celular.

## Fase 2: Pulido, Analíticas y Lanzamiento Web/PWA ⏳ PRÓXIMA
- [x] **Gráficas de precio histórico:** la ficha ya dibuja `1M | 3M | 6M | 1A` desde `card_price_history`. El snapshot diario (`snapshot-prices`) copia precios reales del caché; la serie crece un punto por día y la gráfica aparece cuando hay al menos dos fechas.
- [x] **Cron de precios TCGCSV:** GitHub Actions corre `npm run snapshot:prices` a las 3:00 AM hora del centro de México (`0 9 * * *` UTC) y también a mano con `workflow_dispatch`. El script lee las cartas activas, baja precios de TCGCSV y hace upsert en `card_price_history` por `(card_id, variant, recorded_at)`. Secrets del repo: `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`.
- [x] **Checklist visual descargable en PDF por expansión (100% en navegador, costo $0):**
  - Dos plantillas en formato **Carta (Letter)**: **Checklist compacto (4×5 / 5×5)** con miniatura, número, nombre y casillas (`☐ Normal` / `☐ Reverse`) y **Plantilla de Binder (3×3)** a escala para ubicar cartas faltantes.
  - Modo **en blanco** o **sincronizado con tu carpeta** (cartas que ya tienes marcadas/a color y faltantes en blanco y negro).
  - Encabezado con logo oficial del set (imágenes `low` de TCGdex para PDF ligero) y pie de página discreto con QR de la app.
- [x] **Efectos CSS en cartas (`<HoloCard/>`):** inclinación 2.5D y reflejos holo según `rarity` (solo en Ficha y apertura de sobres).
- [x] **Rediseño de Carpetas (tope de 5 gratis + precarga desde Base Set / Master Set).**
- [x] **Pulido de estética móvil y preparación para empaquetado nativo (safe-areas, navbar de 1 fila, fallback de logos e imágenes `30th-c` en carpetas).**
- [x] **Soporte oficial para Pokémon Japonés (`JP`):** pestaña propia en Expansiones, filtro gratuito de idioma en Explorar, ficha dedicada con precios `TCGCSV` (`categoryId: 85`) y soporte híbrido (`EN`, `ES-LATAM`, `JP`) dentro de una misma carpeta.
- [x] **Comparador de doble precio (`EN` vs `ES-LATAM`) en la Ficha de Carta Occidental.** Si la carta no tiene versión oficial en español, la ficha muestra solo el precio `EN` y guarda `language: 'EN'`.
- [x] **Búsqueda JP por nombre latino y escáner de cartas japonesas:** `pikachu` / `charizard` / `umbreon` encuentran el catálogo `JA`; `scan-card` detecta `JP` y empata por código de set + número.
- [x] **Calculadora de Cambios v2:** barra de Tú das / Recibes, `Trato justo` si la diferencia es ≤5% o ≤$20 MXN, `Igualar con efectivo` y borradores con nombre en `trade_drafts`, solo con sesión. Al cerrar el trato, el borrador cargado sale de la lista.
- [x] **Páginas legales y cumplimiento (requerido para web y tiendas móviles):** Términos y Condiciones (`/terminos`), Política de Privacidad (`/privacidad`), Disclaimer de propiedad intelectual de Pokémon TCG en footer y aceptación en onboarding/perfil.
- [ ] **Landing Page pública (`/`):** hero con vista móvil, resumen de funciones, Showcase LATAM y CTA directo a la app.
- [x] **Radar de Producto Cerrado (Sealed):** ETBs, Booster Boxes y Tins vía `TCGCSV` + rentabilidad de sobres. Mercado → Producto Cerrado, `inferSealedMeta` y alertas de Telegram para drops `hot`.
- [x] **Radar por búsquedas completas:** `sealed_watch_queries`, escaneo de Mercado Libre MX con filtros anti-estafa / anti-revendedor, badges Full / Tienda Oficial / MercadoLíder y alta admin de búsquedas.
- [x] **Radar local Amazon MX y caducidad:** script Playwright en Windows, caducidad `hot`/`normal`, purga a 14 días y vista pública solo con stock vigente.
- [x] **Selector multi-moneda LATAM (`MXN`, `USD`, `ARS`, `CLP`, `COP`, `PEN`).**
- [x] **Soporte para Cartas Gradeadas (Slabs):** registro de certificadora (`PSA`, `BGS`, `CGC`, `TAG`, `ACE`) y grado.
  - **Punto de la ficha:** panel `Gradeadas` en la columna derecha de `CardSheet`, justo debajo de `Referencia de precios` y encima de `Acciones`. La cotización raw (`NM`–`DMG`, Intercambio / Efectivo / Tienda) se queda como está. El panel elige certificadora y grado, y muestra precio de mercado en MXN (`tabular-nums`) y **pop** (cuántas copias existen en ese grado). Si no hay fuente real, se muestra `Sin dato` y no se inventa un precio.
  - **Alta a carpeta:** con un grado seleccionado, `Mi colección` → `+ Agregar a carpeta` y `Editar detalles` guardan esa copia como slab (`certificadora`, `grado`, número de certificado opcional), distinta de una copia raw de la misma carta. La carpeta muestra el badge del grado y el valor del portafolio usa el precio gradeado cuando existe.
  - **Datos:** TCGCSV hoy cotiza raw. La ficha pide la mediana de ventas gradeadas a PokemonPriceTracker vía la Edge Function `graded-prices`, con caché global de 72 h en `graded_prices_cache`. Si no hay ventas o la API no está configurada, la ficha deja registrar el valor a mano en la carpeta.
- [x] **Cotización de Cartas Gradeadas (Slabs) vía PokemonPriceTracker API v2.** Caché global de 72 h; una consulta guarda todos los grados de la carta.
- [x] **Detección de país y Mercado exclusivo para México (`MX`).** `/api/geo`, preselección de moneda en la primera visita y pestaña Mercado oculta fuera de `MX`.
- [ ] **Escáner vinculado por QR (PC ↔ Celular):** generar un QR temporal en escritorio y recibir en vivo las cartas escaneadas desde la cámara del celular mediante Supabase Realtime (Broadcast).
- [ ] **Kardexia PRO (Freemium):** 5 carpetas gratis / ilimitadas en PRO, 50 escaneos al día (10 gratis), página de carpeta en una foto (hasta 12 cartas), 100 publicaciones activas y exportación a CSV (Sprint 2C). Pendientes: pre-grading y alertas de precio/wishlist (manteniendo gratis idioma `ES-LATAM/EN`, MXN y balance básico).

## Fase 3: App Nativa, Comunidad y Mercado Avanzado 🔮 FUTURO
- [ ] **App Móvil Nativa (Android & iOS):** app en Expo con cámara nativa optimizada, publicación en Google Play Store y Apple App Store (apoyado en las páginas de Términos y Privacidad de Fase 2).
- [ ] **Perfil público (`@handle`) y Módulo de Avisos oficiales:** onboarding ligero con `@handle` único, carpetas compartibles y banner/sección de novedades administrable.
- [x] **Mercado P2P (MVP):** `market_listings` separado del Tracker, fotos WebP, puente desde la ficha y contacto por WhatsApp. Tope de 15 activas en la cuenta gratuita.
- [ ] **Mercado P2P v2:** links externos a Facebook Marketplace/Instagram + botón directo a WhatsApp y mejoras de filtros.
- [ ] **Escaparate de Tiendas MX (Intermediario sin pasarela de pagos):**
  - Tablas `stores` y `store_listings` (enfocado a producto cerrado y *hits*).
  - Bloque *"Disponible en tiendas MX"* en la Ficha con link directo a **WhatsApp** o web de la tienda, contador de clics salientes y confirmación de stock cada 15–30 días.
- [ ] **Vitrina Comunitaria P2P:** switch en carpetas (`Disponible para venta/cambio`) filtrable por ciudad/estado con contacto directo por WhatsApp.
- [ ] **Pre-Grading Virtual:** evaluación asistida con cámara/IA de centrado, esquinas y bordes.
- [ ] **Soporte para Chino Simplificado (`CN`):** cuando exista fuente de precios confiable o mediante registro con precio manual.
- [ ] **Upgrade visual de Gráfica de Portafolio + Performance gratuito.**

## Fase 4: Expansión Multi-TCG 🔮 FUTURO
- [ ] **Hub Multi-TCG:** soporte gradual para otros juegos populares en LATAM (One Piece, Yu-Gi-Oh!, Magic, Lorcana, Digimon, Dragon Ball) bajo la misma arquitectura de portafolio, escáner y precios en MXN.