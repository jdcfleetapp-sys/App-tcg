# Changelog

Todo prompt o modificación aplicada al repo debe registrarse aquí con fecha, bloque, resumen y archivos tocados.

## 2026-12-28 — App móvil: miniaturas en Cambios, aviso de tienda y píldora del escáner

- **Bloque:** app móvil y docs. `supabase/functions/*`, Stripe Live, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` de la raíz no se tocan.
- **Resumen:**
  - **Cambios:** cada carta de `Mi Carpeta` y del buscador lleva miniatura en su idioma y `número · expansión · condición · idioma · variante`. En el buscador no sale la variante, porque se elige al agregar.
  - **`Yo recibo`:** solo el buscador. `Mi Carpeta` queda en `Yo doy` y sale de lo que ya está en el teléfono, sin `Cargando tu carpeta…`; se actualiza en segundo plano y muestra 60 cartas por tanda.
  - **`JP`** entre los idiomas. Al cambiar de idioma se repite la búsqueda, porque el catálogo japonés es otro.
  - **Mi tienda:** la app ya leía la misma tabla y columna que la web (`seller_applications.contact_whatsapp`), y una prueba fija ese contrato. Si la lectura falla, ahora lo dice y ofrece `Reintentar`; si la cuenta no tiene ficha de tienda, el aviso dice con qué correo se entró.
  - **Escáner:** la píldora va en una línea, el monto no se parte y el obturador ya no muestra un segundo indicador girando.
- **Archivos:** `apps/mobile/src/app/{perfil,(tabs)/cambios,(tabs)/escanear}.tsx`, `apps/mobile/src/account/profileAccount.ts`, `apps/mobile/src/market/{NewListingForm.tsx,api.ts,storeContact.ts,storeContact.test.ts}`, `apps/mobile/src/scanner/{parts.tsx,pendingScans.ts,pendingScans.test.ts}`, `apps/mobile/src/trade/{tradeRows,tradeRows.test}.ts`, `docs/CHANGELOG.md`.

## 2026-12-28 — App móvil: barra de Android, cerrar sesión, pantallas sin sesión, PRO y Revisar lote

- **Bloque:** app móvil, un texto del escáner web y docs. `supabase/functions/*`, Stripe Live, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - **Barra de Android:** `expo-navigation-bar` pone íconos claros en Oscuro y oscuros en Claro, según el tema de la app. Android dibuja de borde a borde, así que el fondo es el de la pantalla; `enforceContrast: false` quita el velo del sistema. Requiere un binario nuevo.
  - **Aire inferior:** `Revisar lote`, el contenido de una carpeta, una expansión y la Watchlist ya no pegan contra la barra del sistema.
  - **Avatar:** sin sesión siempre es un ícono genérico, y un perfil en memoria solo cuenta si es de la cuenta abierta. Al terminar la sesión, el perfil se vacía antes de repintar.
  - **`Cerrar sesión`:** rojo suave, en `Ajustes` y al final de `Resumen`. `Eliminar cuenta` lleva además fondo rojo tenue. `Mi perfil` entra y sale deslizando, sin transparencia.
  - **Sin sesión:** tarjeta centrada con ícono, tres ventajas y los dos botones en Perfil, Carpetas, Cambios, Escanear, Watchlist y Mercado. `Mercado → Sellado` se puede explorar sin cuenta: la política RLS de `sealed_products` ya lo permitía.
  - **PRO:** `Perfil → PRO` muestra beneficios, precio y compra sin abrir otra hoja. Se quitó la nota interna: sale el precio de la tienda o `MX$ 79 / mes`. Si la tienda aún no tiene la oferta, el aviso lo dice claro. El límite es `hasta 12 cartas por página`, el de `scan-card`; la web decía 9.
  - **`Revisar lote` y portadas:** una sola línea de resumen, `Analizando 2 cartas…` completo y celdas con fondo suave mientras cargan las portadas.
- **Archivos:** `apps/mobile/{app,package,package-lock}.json`, `apps/mobile/src/account/{avatarView,avatarView.test,proPaywall,proStatus,proStatus.test}`, `apps/mobile/src/app/{_layout,mi-perfil,perfil,revisar,watchlist,(tabs)/cambios,(tabs)/carpetas,(tabs)/escanear,(tabs)/mercado,carpetas/[id],expansiones/[id]}.tsx`, `apps/mobile/src/auth/AuthProvider.tsx`, `apps/mobile/src/components/{DeleteAccount,ProfileAvatar,SignInPrompt,SignOutButton,ui}.tsx`, `apps/mobile/src/lib/{purchases,purchases.test}.ts`, `apps/mobile/src/scanner/{parts.tsx,pendingScans.ts,pendingScans.test.ts}`, `src/features/scanner/ScannerPanel.tsx`, `docs/CHANGELOG.md`.

## 2026-12-28 — Escáner: arte completo contra regular, recortes repetidos y pulido final v1.0.0

- **Bloque:** `scan-card`, emparejamiento y búsqueda en `packages/shared` (los usan web y móvil), app móvil y docs. Stripe Live, webhooks, `delete-account`, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - **Causa:** el lector inventó números con confianza alta (`Aurorus 92/208`, `Armarouge 38/84`, `Forest of Vitality 199/208`) y la carta regular perdía menos puntos por el arte que la especial.
  - **Arte completo:** si se ve arte completo, la regular queda detrás de las versiones especiales. `Aurorus` propone `092/088`, `Armarouge` `086/084` y `Forest of Vitality` `109/088`.
  - **`Revisar` obligatorio:** cuando el arte contradice a la carta elegida, cuando hay varios artes del mismo nombre sin número exacto y cuando el denominador leído no es de esa carta. También al ajustar la página por expansión.
  - **`scan-card`:** decide primero si la carta tiene recuadro de arte (`has_art_frame`), también en Estadios y Entrenadores, y acepta `full_art`, `special_illustration_rare` y `hyper_rare`. El código pegado al idioma (`PBLN`) se reconoce.
  - **`Página`:** dos recortes con IoU de 0.55 o más son la misma carta y queda el más confiable. Las copias en bolsillos distintos se conservan. La posición se anota en el log.
  - **Búsqueda manual:** `86/84` y `086/084` dan lo mismo. Si el número no es de esa carta (`Armarouge 38/84`), salen las de ese nombre en vez de una lista vacía.
  - **`Explorar`:** en EN no aparece el set en español al abrir; el precio sale cuando ya es el de la ficha; el idioma va en su propia etiqueta y no se corta.
  - **Ficha y `Carpetas`:** la ficha muestra la expansión solo en el idioma activo. La portada de cada carpeta usa el arte del idioma de la copia, y la ficha abre en ese idioma.
  - **Escáner móvil y acceso:** `COINCIDENCIA` muestra al instante la miniatura de `Revisar lote`, el indicador de `Analizando...` tiene su margen, e `Iniciar sesión` queda apagado sin correo o contraseña.
- **Archivos:** `supabase/functions/scan-card/{boxes,boxes.test,index,traits,traits.test}.ts`, `packages/shared/src/scanner/{artClass,matchPipeline,matchScan,pageConsensus,traits}.ts`, `packages/shared/src/catalog/{catalogSearch,featured,searchQuotes,sets}.ts`, `packages/shared/src/auth/accessMode.ts`, `src/features/scanner/{artVariants,matchScan}.test.ts`, `src/features/search/catalogSearch.test.ts`, `apps/mobile/src/app/{(tabs)/index,(tabs)/carpetas,acceso,carpetas/[id],carta/[id]}.tsx`, `apps/mobile/src/auth/accessMode.test.ts`, `apps/mobile/src/components/{CardTile,kit}.tsx`, `apps/mobile/src/scanner/{ScanDetail,ScanSearch,parts}.tsx`, `docs/CHANGELOG.md`.

## 2026-12-28 — Escáner: cartas giradas, prefijos TG/GG y desempate por versión del arte

- **Bloque:** `scan-card`, emparejamiento en `packages/shared` (lo usan web y móvil), app móvil y docs. Stripe Live, webhooks, `delete-account`, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - **Causa:** el catálogo da la misma rareza a Lugia V `185` y `186`, así que un dígito mal leído se confirmaba. En Corviknight VMAX, la Rainbow `171/163` sumaba puntos por arte especial y `TG19` no.
  - **`scan-card`:** lee cartas giradas, busca el número en la esquina de la carta y no de la foto, y devuelve `art_style`, `dominant_palette`, `has_scene_background`, `has_trainer_character` y `numberConfidence`. `artStyle` se conserva para las versiones instaladas.
  - **Números:** `TG19`, `GG35`, `SV001`, `SWSH301`, `SM210` y `MEP081` conservan su prefijo. En `CRLA 100/086`, `CRLA` pasa a ser el código de expansión.
  - **Desempate:** una escena o una paleta oscura descuenta contra Rainbow, Gold y Full Art de fondo liso. Los Alternate Art de Sol y Luna y Espada y Escudo salen de una lista tomada de TCGplayer. Si otra versión a un dígito explica mejor la foto, o el dígito es dudoso, la carta queda en `Revisar` con ambas al principio.
  - **Fotos en móvil:** `Página` manda de 2048 a 1600 px y nunca baja de calidad 0.85. En `1 carta`, una foto horizontal va entera, porque el recorte vertical partía las cartas giradas. La orientación EXIF ya se aplicaba al abrir la foto; se revisó y no cambia.
- **Archivos:** `supabase/functions/scan-card/{index,number,number.test,traits,traits.test}.ts`, `packages/shared/src/scanner/{alternateArts,artClass,matchPipeline,matchScan,printedNumber,scanClient,traits}.ts`, `src/features/scanner/artVariants.test.ts`, `apps/mobile/src/scanner/{imagePlan,imagePlan.test,imagePrep}.ts`, `docs/CHANGELOG.md`.

## 2026-12-28 — Radar de Amazon: reinicio automático

- **Bloque:** radar local, docs.
- **Resumen:** Si el radar pasa 15 minutos sin avanzar, lo anota en el log, cierra su Chrome y termina; el lanzador lo vuelve a abrir al minuto. El tiempo suspendido no cuenta y `--once` no se reinicia.
- **Archivos:** `scripts/amazon_radar.py`, `scripts/run_amazon_radar_hidden.vbs`, `scripts/run_amazon_radar.bat`, `scripts/README-radar.md`, `docs/CHANGELOG.md`.

## 2026-12-27 — Cierre final pre-lanzamiento de la app móvil v1.0.0

- **Bloque:** Solo app móvil y docs. Stripe Live, `supabase/functions/*`, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` de la raíz no se tocan.
- **Resumen:**
  - **Ficha:** el precio principal ya no lleva `MXN` al lado. Abre con la variante de la tarjeta; si no se conoce, el nombre de la variante sale cuando carga la carta, sin pasar antes por `Normal`.
  - **WhatsApp en Mi tienda:** el contacto se carga y se guarda en el teléfono junto con la tienda, así que sale al abrir la pestaña. La app intentaba guardar el número escribiendo directo en `seller_applications`, que es de solo lectura, y ocultaba el error; ahora usa `update_seller_details` con el resto de los datos intactos. Si la cuenta no tiene datos de tienda aprobados, el campo lo dice y no acepta un número que se perdería.
  - **Publicaciones:** se confirmó que la consulta del dueño no filtra por estado: trae activas, pausadas, vencidas y vendidas.
  - **Detalle de escaneo:** con `EN`, el arte en español queda como último respaldo y una descarga fallida ya no fija el arte español: al volver a elegir el idioma se intenta de nuevo.
  - **Cargas:** Watchlist usa skeleton; Escanear deja el spinner de análisis solo en la píldora; `Guardar en carpeta` abre con las carpetas que la app ya tiene y las actualiza por detrás.
  - **Versión:** `1.0.0` en `app.json`.
- **Archivos:** `apps/mobile/app.json`, `apps/mobile/src/account/profileAccount.ts`, `apps/mobile/src/app/(tabs)/escanear.tsx`, `apps/mobile/src/app/carta/[id].tsx`, `apps/mobile/src/app/perfil.tsx`, `apps/mobile/src/app/watchlist.tsx`, `apps/mobile/src/collection/userSnapshot.ts`, `apps/mobile/src/market/NewListingForm.tsx`, `apps/mobile/src/market/api.ts`, `apps/mobile/src/market/storeContact.ts`, `apps/mobile/src/market/storeContact.test.ts`, `apps/mobile/src/scanner/SaveSheet.tsx`, `apps/mobile/src/scanner/parts.tsx`, `apps/mobile/src/scanner/scanArt.ts`, `apps/mobile/src/scanner/scanArt.test.ts`, `docs/CHANGELOG.md`.

## 2026-12-27 — Registro visible, auditoría de redondeo de precios y pulido visual y funcional

- **Bloque:** App móvil, web, `packages/shared` y docs. Stripe Live, webhooks y `supabase/functions/*`, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - **Registro:** Perfil sin sesión ofrece `Iniciar sesión` y `Crear cuenta`. La pantalla de acceso lleva `← Volver` y el selector `Iniciar sesión | Crear cuenta` fijos arriba, también con el teclado abierto. El enlace de abajo ocupa toda la fila. El registro avisa si el correo ya existe o si falta confirmarlo.
  - **Precios:** todo sale de `packages/shared/src/pricing/currency.ts`: menos de 20 con dos decimales; 20 o más, y el cero, en enteros; `MX$ 1,234` sin `MXN` al final. Los totales suman montos exactos y redondean al mostrar. En la gráfica, los ejes desde 100,000 siguen compactos (`MX$ 125k`).
  - **Moneda y precio de Cambios, Watchlist y Escanear (móvil):** respetan la moneda elegida. Una carta agregada desde el catálogo entra a Cambios con su precio, no en cero, y conserva su variante.
  - **Visual:** encabezado común en Explorar, Mercado, Cambios y Carpetas; botones apagados grises en los dos temas, también en web; estados vacíos con ícono; borde y fondo sólido en Perfil; diálogos propios en lugar de `Alert`.
  - **Funcional:** `Reintentar` donde una carga fallaba sin salida; mensajes técnicos traducidos con `friendlyError`; sin red ya no se muestra «Gratis» a una cuenta PRO; el plan se actualiza tras comprar; `Seguir` en la ficha móvil; editar precio dentro de cada publicación; zonas táctiles de 44 px y teclado que no tapa campos.
- **Archivos:** `apps/mobile/src/account/proPaywall.tsx`, `apps/mobile/src/account/proStatus.test.ts`, `apps/mobile/src/account/proStatus.ts`, `apps/mobile/src/account/profileAccount.ts`, `apps/mobile/src/account/usePlan.ts`, `apps/mobile/src/app/(tabs)/cambios.tsx`, `apps/mobile/src/app/(tabs)/carpetas.tsx`, `apps/mobile/src/app/(tabs)/escanear.tsx`, `apps/mobile/src/app/(tabs)/index.tsx`, `apps/mobile/src/app/(tabs)/mercado.tsx`, `apps/mobile/src/app/acceso.tsx`, `apps/mobile/src/app/carpetas/[id].tsx`, `apps/mobile/src/app/carta/[id].tsx`, `apps/mobile/src/app/expansiones/[id].tsx`, `apps/mobile/src/app/mi-perfil.tsx`, `apps/mobile/src/app/perfil.tsx`, `apps/mobile/src/app/restablecer-contrasena.tsx`, `apps/mobile/src/app/revisar.tsx`, `apps/mobile/src/app/watchlist.tsx`, `apps/mobile/src/auth/accessMode.test.ts`, `apps/mobile/src/auth/googleAuth.ts`, `apps/mobile/src/collection/binderStore.ts`, `apps/mobile/src/collection/portfolio.test.ts`, `apps/mobile/src/collection/useBinderQuotes.ts`, `apps/mobile/src/components/CardTile.tsx`, `apps/mobile/src/components/DeleteAccount.tsx`, `apps/mobile/src/components/FolderForm.tsx`, `apps/mobile/src/components/PreferenceControls.tsx`, `apps/mobile/src/components/PriceChart.tsx`, `apps/mobile/src/components/ProfileAvatar.tsx`, `apps/mobile/src/components/SignInPrompt.tsx`, `apps/mobile/src/components/TabHeader.tsx`, `apps/mobile/src/components/kit.tsx`, `apps/mobile/src/components/ui.tsx`, `apps/mobile/src/components/useOpenLink.ts`, `apps/mobile/src/lib/friendlyError.test.ts`, `apps/mobile/src/lib/purchases.ts`, `apps/mobile/src/market/NewListingForm.tsx`, `apps/mobile/src/market/api.ts`, `apps/mobile/src/market/listingDraft.test.ts`, `apps/mobile/src/market/listingDraft.ts`, `apps/mobile/src/market/marketMoney.test.ts`, `apps/mobile/src/prefs/preferences.ts`, `apps/mobile/src/scanner/SaveSheet.tsx`, `apps/mobile/src/scanner/ScanDetail.tsx`, `apps/mobile/src/scanner/ScanSearch.tsx`, `apps/mobile/src/scanner/parts.tsx`, `apps/mobile/src/scanner/pendingScans.ts`, `apps/mobile/src/scanner/scanErrors.ts`, `apps/mobile/src/trade/tradeTotals.test.ts`, `docs/CHANGELOG.md`, `packages/shared/src/auth/accessMode.ts`, `packages/shared/src/catalog/featured.ts`, `packages/shared/src/collection/binderPricing.ts`, `packages/shared/src/collection/paidPrice.ts`, `packages/shared/src/index.ts`, `packages/shared/src/market/listingContact.ts`, `packages/shared/src/pricing/currency.ts`, `packages/shared/src/pricing/priceEngine.ts`, `packages/shared/src/scanner/scanBatch.ts`, `packages/shared/src/scanner/scanClient.ts`, `packages/shared/src/text/friendlyError.ts`, `packages/shared/src/trade/tradeStatus.ts`, `packages/shared/src/trade/tradeTotals.ts`, `src/components/AuthModal.tsx`, `src/components/ConditionGuideModal.tsx`, `src/components/ConfirmDialog.tsx`, `src/components/LoadError.tsx`, `src/components/PriceGuideModal.tsx`, `src/components/UpdateNotice.tsx`, `src/context/TradeContext.tsx`, `src/context/activeBinder.tsx`, `src/engine/priceEngine.test.ts`, `src/features/binders/ActiveBinderBar.tsx`, `src/features/binders/AddToBinderDialog.tsx`, `src/features/binders/BinderBody.tsx`, `src/features/binders/BinderVisibility.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/CreateBinderModal.tsx`, `src/features/binders/PaidField.tsx`, `src/features/binders/PaidPrompt.tsx`, `src/features/binders/PublicBinder.tsx`, `src/features/binders/useBinderQuotes.ts`, `src/features/binders/useWatchlist.ts`, `src/features/import/ImportDialog.tsx`, `src/features/import/ImportPreview.tsx`, `src/features/import/importPlan.ts`, `src/features/landing/LandingFaq.tsx`, `src/features/landing/LandingPro.tsx`, `src/features/legal/TermsPage.tsx`, `src/features/market/ListingDetailModal.tsx`, `src/features/market/MarketPanel.tsx`, `src/features/market/ProductForm.tsx`, `src/features/market/SealedRadarPanel.tsx`, `src/features/market/StoreReviews.tsx`, `src/features/market/StoresPanel.tsx`, `src/features/market/listingDraft.ts`, `src/features/notifications/NewsPanel.tsx`, `src/features/notifications/NotificationBell.tsx`, `src/features/profile/AnnouncementsAdmin.tsx`, `src/features/profile/ApplicationsAdmin.tsx`, `src/features/profile/DeleteAccount.tsx`, `src/features/profile/ProAdmin.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/features/profile/ProfileSettings.tsx`, `src/features/profile/SellerPanel.tsx`, `src/features/profile/SellerSection.tsx`, `src/features/profile/StatsAdmin.tsx`, `src/features/profile/StoreBranding.tsx`, `src/features/profile/useProfileStats.ts`, `src/features/scanner/ScannerPanel.tsx`, `src/features/search/CardSheet.tsx`, `src/features/search/ExploreGrid.tsx`, `src/features/search/SearchPanel.tsx`, `src/features/search/priceLevels.test.ts`, `src/features/sets/SetChecklistModal.tsx`, `src/features/sets/SetDetailView.tsx`, `src/features/sets/SetExplorer.tsx`, `src/features/sets/setEntries.test.ts`, `src/features/store/StorePage.tsx`, `src/features/subscription/SubscriptionPanel.tsx`, `src/features/subscription/inventoryCsv.ts`, `src/features/subscription/useSubscription.ts`, `src/features/trade/TradeDrafts.tsx`, `src/features/trade/TradeHistory.tsx`, `src/features/trade/TradePanel.tsx`, `src/features/trade/TradeSources.tsx`, `src/features/trade/tradeTotals.ts`, `src/index.css`, `src/lib/currency.test.ts`, `src/lib/tradeStatus.test.ts`, `src/services/market.ts`, `src/services/trades.ts`.

## 2026-12-27 — Pestaña Cambios, avatar de Perfil, precarga de WhatsApp y pulido de Mi tienda

- **Bloque:** App móvil, `packages/shared` y docs. Stripe Live, webhooks/funciones de billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - **Navegación:** la barra inferior queda en Explorar, Carpetas, Escanear, Cambios y Mercado. Perfil se abre desde el avatar circular del encabezado y vuelve con `← Volver`.
  - **Mi tienda:** Nueva publicación precarga el WhatsApp y el enlace de la tienda, con la nota «Precargado de tu tienda». Si la tienda no tenía número, se guarda el usado al publicar. `Sin gradear | Gradeada` es un selector de cápsulas y las certificadoras incluyen ACE. Se listan publicaciones activas y pausadas, con Pausar, Activar y Eliminar. El teclado no tapa WhatsApp ni el enlace, y Carta y Precio quedan marcados como obligatorios.
  - **Mi perfil y Mercado:** Mi perfil usa `← Volver`, muestra el correo en solo lectura y atenúa Guardar si no hay cambios. Cartas carga con skeleton y, sin publicaciones ni tiendas, se ocultan Buscar y Filtros. Un título sellado con español e inglés se etiqueta `Mixto EN/ES`.
- **Archivos:** `apps/mobile/src/app/(tabs)/{_layout,index,carpetas,cambios,mercado}.tsx`, `apps/mobile/src/app/{_layout,perfil,mi-perfil}.tsx`, `apps/mobile/src/components/ProfileAvatar.tsx`, `apps/mobile/src/market/{NewListingForm,api,storeContact,storeContact.test,sealedLanguage.test}.ts`, `apps/mobile/src/account/profileAccount.ts`, `packages/shared/src/market/sealedLanguage.ts`, `src/lib/sealedLanguage.test.ts`, `supabase/migrations/037_listing_ace_grading.sql`, `docs/CHANGELOG.md`.

## 2026-12-27 — Mi tienda completa, perfil editable, selectores de Ajustes, tiendas vacías y fixes de Explorar

- **Bloque:** App móvil, web y docs. Stripe Live, webhooks/funciones de billing, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - **Mercado:** el directorio de tiendas oculta las que tienen 0 publicaciones activas. Una tienda abierta sin catálogo muestra «Esta tienda no tiene publicaciones activas por ahora.» En Cartas, la lista vacía sin filtros dice «Todavía no hay cartas publicadas.» En Sellado móvil, la carga usa tarjetas skeleton.
  - **Mi tienda:** Nueva publicación en móvil cubre Carta y Sellado, catálogo, idioma, condición, variante o gradeo, precio, stock, WhatsApp de la tienda, enlace y foto de cámara o galería en `listing-photos`. La validación queda en un solo aviso dentro del formulario.
  - **Perfil:** la tarjeta de Resumen abre Mi perfil para nombre y foto. En Ajustes, Moneda y País son filas con selector; Términos y Privacidad llevan separador y chevron.
  - **Explorar, Carpetas y Escanear:** el idioma EN usa arte y nombre de expansión en inglés, con respaldo solo si no hay scan. La gráfica de la carpeta aclara la base comparable y las cartas con costo. El detalle de escaneo ya no muestra el recuadro técnico, un doble spinner ni el flash de Sin precio / Normal. Las cartas originales quedan entre las alternativas antes que las reimpresiones.
- **Archivos:** `packages/shared/src/market/storeFilters.ts`, `packages/shared/src/catalog/featured.ts`, `packages/shared/src/catalog/sets.ts`, `packages/shared/src/collection/binderPricing.ts`, `packages/shared/src/scanner/matchScan.ts`, `src/features/market/storeFilters.ts`, `src/features/market/storeFilters.test.ts`, `src/features/market/StoresPanel.tsx`, `src/features/market/MarketPanel.tsx`, `apps/mobile/src/app/(tabs)/mercado.tsx`, `apps/mobile/src/app/(tabs)/perfil.tsx`, `apps/mobile/src/app/(tabs)/index.tsx`, `apps/mobile/src/app/(tabs)/escanear.tsx`, `apps/mobile/src/app/mi-perfil.tsx`, `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/app/carpetas/[id].tsx`, `apps/mobile/src/market/NewListingForm.tsx`, `apps/mobile/src/market/listingDraft.ts`, `apps/mobile/src/market/listingPhotos.ts`, `apps/mobile/src/market/api.ts`, `apps/mobile/src/account/profileAccount.ts`, `apps/mobile/src/account/displayName.ts`, `apps/mobile/src/prefs/settingsRows.ts`, `apps/mobile/src/components/kit.tsx`, `apps/mobile/src/components/PriceChart.tsx`, `apps/mobile/src/scanner/ScanDetail.tsx`, `apps/mobile/src/scanner/postSave.ts`, pruebas de tiendas, selectores, portafolio y nota de foto, `docs/CHANGELOG.md`.

## 2026-12-27 — Sign in with Apple, logos oficiales, eliminar cuenta y fixes de búsqueda, idioma y ficha

- **Bloque:** App móvil, web y docs. Stripe Live, webhooks/funciones de billing, `scan-card`, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan. La Edge Function `delete-account` ya existía y no se reescribe.
- **Resumen:**
  - **APK:** Se confirman los tres arreglos de `393a07d`: `pikachu` ignora `AbortError` y una cancelación interna; la cápsula `ES-LATAM | EN` de Explorar lee el mismo `cardLang` que Perfil → Ajustes; el tooltip de la ficha redondea desde `MX$ 20` y `DATOS DE JUEGO` sale siempre en español.
  - **Acceso:** `Continuar con Google` lleva la G oficial en móvil y web. En iOS, `Continuar con Apple` usa el logo oficial (negro en Claro, blanco en Oscuro), nonce SHA-256 y `signInWithIdToken`. Cancelar el diálogo no muestra error. El nombre de Apple se guarda en el primer inicio.
  - **Eliminar cuenta:** Perfil → Ajustes, en móvil y web, tiene Zona de peligro. Hay que escribir `ELIMINAR` (da igual mayúsculas). El aviso pide cancelar PRO en Google Play o App Store. El móvil llama a la función ya desplegada, limpia AsyncStorage y SecureStore, cierra RevenueCat y vuelve a Iniciar sesión.
  - **EAS:** `app.json` deja `app.kardexia.mobile`, `supportsTablet: false`, Sign in with Apple y los textos de cámara y galería. `eas.json` tiene perfiles Android e iOS.
- **Archivos tocados:** `apps/mobile/app.json`, `apps/mobile/eas.json`, `apps/mobile/package.json`, `apps/mobile/package-lock.json`, `apps/mobile/.gitignore`, `apps/mobile/src/app/acceso.tsx`, `apps/mobile/src/app/(tabs)/perfil.tsx`, `apps/mobile/src/auth/{appleAuth,appleAuthLogic,appleAuth.test}.ts`, `apps/mobile/src/account/{deleteAccount,deleteAccountLogic,deleteAccount.test}.ts`, `apps/mobile/src/components/{BrandMarks,DeleteAccount}.tsx`, `apps/mobile/src/components/ui.tsx`, `apps/mobile/src/lib/{memoryStore,platform,purchases}.ts`, `src/components/AuthModal.tsx`, `src/features/profile/DeleteAccount.tsx`, `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`.

## 2026-12-26 — Búsqueda pikachu, idioma de Explorar y ficha móvil

- **Bloque:** App móvil, `packages/shared` y docs. Stripe Live, billing web, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - **Explorar:** Buscar `pikachu` ya no muestra `Fetch request has been canceled` ni el vacío de «ninguna carta». Una petición cancelada al seguir escribiendo se ignora; un timeout real sale en español con `Reintentar`. Los precios de resultados se cotizan al aparecer en pantalla, no las ~246 cartas de golpe.
  - **Idioma:** La cápsula `ES-LATAM | EN` de Explorar lee el mismo `cardLang` que Perfil → Ajustes y se queda fuera de la lista, para no desfasarse al volver a la pestaña.
  - **Ficha:** El tooltip de la gráfica redondea desde `MX$ 20` (`MX$ 37`) y el último punto derecho responde al toque y al arrastre. `TIPO`, `ETAPA` y `CATEGORÍA` salen siempre en español (`Rayo`, `Básico`, `Pokémon`). Un ataque en inglés conserva `[Lightning]`, sin mezclar `[Rayo]`.
- **Archivos tocados:** `apps/mobile/src/app/(tabs)/index.tsx`, `apps/mobile/src/app/carta/[id].tsx`, `apps/mobile/src/catalog/{searchStatus.ts,searchStatus.test.ts}`, `apps/mobile/src/components/{PreferenceControls,PriceChart}.tsx`, `apps/mobile/src/components/chartAxis.test.ts`, `apps/mobile/src/collection/energyTypes.test.ts`, `packages/shared/src/text/cardEffectText.ts`, `docs/CHANGELOG.md`.

## 2026-12-26 — Acciones masivas en Mi tienda

- **Bloque:** Web y docs. Stripe Live, webhooks/funciones de billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan. La app móvil sigue con las acciones de a una.
- **Resumen:** En Mi tienda cada publicación tiene casilla, con `Seleccionar todas` sobre el filtro visible (`Todas`, `Activas`, `Pausadas`) y rango con `Shift + clic`. Con selección aparece una barra para renovar 14 días, pausar las activas, activar las pausadas y eliminar. Activar o renovar pausadas y vencidas respeta el cupo y dice cuántas caben. Eliminar pide confirmación. El lote usa el mismo update o delete que el botón individual, filtrado por dueño. `Duplicar` atenuado explica el tope de activas.
- **Archivos tocados:** `src/features/profile/{SellerPanel.tsx,listingBulk.ts,listingBulk.test.ts}`, `src/services/market.ts`, `docs/CHANGELOG.md`.

## 2026-12-26 — Miniaturas del buscador, ficha, gráfica, aviso de versión y gradeadas

- **Bloque:** Web, `packages/shared`, app móvil y docs. Stripe Live, webhooks/funciones de billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - **Buscador:** Las sugerencias usan la misma imagen y los mismos respaldos que la cuadrícula (`useMarketImages`: ES → EN → TCGplayer). Sin foto queda una silueta de carta, nunca un ícono de imagen rota.
  - **Cuadrícula:** Cada carta reserva su marco `5 / 7` con fondo suave mientras baja la imagen.
  - **Scroll:** `/carta/:cardId` abre siempre desde arriba. Al cerrarla, la lista vuelve a donde estaba.
  - **Precio por idioma:** Bajo las cajas va solo la fuente del idioma activo, en una línea de alto fijo. ES-LATAM dice `TCGplayer + Cardmarket` solo si el precio usó los dos. Cambiar de idioma cambia también el arte, en miniatura y en grande.
  - **Variante:** Hasta que llega la carta se muestra la variante que se tocó o un bloque gris, nunca `Normal` por omisión.
  - **Gráfica:** Precio, variación, eje Y y etiqueta flotante comparten una regla: centavos solo bajo 20. En el eje, una etiqueta repetida queda vacía. La etiqueta flotante no se parte y en el último 30 % se abre a la izquierda. El historial espera al idioma de la carta, así la variación sale en el primer render; mientras tanto hay un esqueleto del mismo alto.
  - **Aviso de versión:** Más pequeño, abajo a la derecha y con `✕`. Al cerrarlo vuelve a salir a los 30 minutos.
  - **Gradeadas (web y móvil):** La ficha lee `graded_prices_cache` (lectura pública, sin gastar consultas). Las certificadoras sin precio se atenúan; si no hay ninguna lo dice bajo los botones. Una carta que nadie ha consultado invita a elegir certificadora, sin afirmar que falten precios. Un fallo de red ya no se presenta como falta de precio.
- **Archivos tocados:** `src/App.tsx`, `src/components/{HoloCard,UpdateNotice}.tsx`, `src/features/search/{CardGridSkeleton,CardImage,CardSheet,ExploreGrid,PriceHistoryCard,SearchPanel}.tsx`, `src/features/search/{useMarketImages,cardSheet.test}.ts`, `src/lib/currency.test.ts`, `packages/shared/src/catalog/{cardSheet,exploreLanguage}.ts`, `packages/shared/src/pricing/{chartGeometry,currency,gradedPrices}.ts`, `apps/mobile/src/app/carta/[id].tsx`, `apps/mobile/src/components/{kit.tsx,chartAxis.test.ts}`, `docs/CHANGELOG.md`.

## 2026-12-26 — Landing: entradas suaves al hacer scroll y preguntas frecuentes

- **Bloque:** Web y docs. `package.json`, `package-lock.json`, `supabase/`, `packages/shared/`, `apps/mobile/`, `vercel.json` y billing no se tocan.
- **Resumen:**
  - **Animaciones:** `Reveal` muestra cada bloque una sola vez, con `IntersectionObserver` y sin librerías. Métricas y funciones entran escalonadas; en los bloques con captura, el texto entra primero. Las tarjetas de funciones suben 2 px al pasar el cursor. Una línea fina recorre una vez la captura del escáner.
  - **Movimiento reducido:** Con `prefers-reduced-motion: reduce` todo aparece visible desde el inicio, sin desplazamiento ni línea.
  - **FAQ:** Seis preguntas en acordeón entre PRO y el CTA final, una abierta a la vez, con enlace `FAQ` en la barra. Los topes y el precio salen de las mismas constantes que Perfil.
- **Archivos tocados:** `src/features/landing/{Reveal,LandingFaq,LandingPage,LandingNav,LandingHero,LandingMetrics,LandingFeatures,LandingShowcase,LandingShot,LandingPro,LandingFooter}.tsx`, `src/index.css`, `docs/CHANGELOG.md`.

## 2026-12-26 — Ruta propia de ficha, variantes visibles y cierre de auditoría web móvil

- **Bloque:** Web y docs. Stripe Live, webhooks/funciones de billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan. El selector global del header se queda en `ES-LATAM | EN`. `JP` sigue solo como filtro o edición en Explorar, Carpetas, Mercado y Cambios.
- **Resumen:**
  - **Ficha:** Abrir una carta desde Explorar, Expansiones, Carpetas o Watchlist deja `/carta/:cardId` con `lang` y `variant` opcionales. El enlace se puede copiar y Atrás cierra la ficha. Entrar directo a `/carta/<id>` carga la ficha; el rewrite SPA de `vercel.json` ya cubre esa ruta.
  - **Variantes:** Explorar y Cambios muestran `Normal`, `Holo`, `Reverse` y el resto junto al número y la expansión. La búsqueda cotiza con el mismo precio de ficha y abre esa variante, para que el resultado y la ficha coincidan.
  - **Web móvil:** El padding inferior suma el área segura y la altura del botón `ESCANEAR`, para que tablas, tarjetas y el pie no queden tapados.
  - **Moneda:** Mercado, Cambios, Perfil PRO, Carpetas y la ficha usan el mismo formato (`MX$ 1,401`, centavos solo bajo `MX$ 20`). Los placeholders de Mercado caben en 360–390 px.
  - **Tiendas:** Sin reseñas activas no se prometen calificaciones. La tarjeta y Draco Store muestran `Tienda verificada` y las publicaciones activas. En `/tienda/:slug` el nombre de la tienda no se repite en cada publicación.
- **Archivos tocados:** `src/App.tsx`, `src/features/search/{cardRoute.ts,cardRoute.test.ts,cardPreview.ts,CardSheet.tsx,ExploreGrid.tsx,SearchPanel.tsx}`, `src/features/sets/SetDetailView.tsx`, `src/features/binders/{TopCards.tsx,WatchlistPanel.tsx}`, `src/features/trade/{TradeSources.tsx,shareTrade.ts}`, `src/features/market/{MarketPanel.tsx,SealedRadarPanel.tsx,StoresPanel.tsx,StoreCard.tsx,ListingCard.tsx,SealedCard.tsx,listingContact.ts,ProductForm.tsx,StoreReviews.tsx,SellerBlock.tsx}`, `src/features/store/StorePage.tsx`, `src/features/profile/{ProfileSummary.tsx,SellerPanel.tsx}`, `src/features/subscription/SubscriptionPanel.tsx`, `src/features/scanner/{ScannerPanel.tsx,ScanSearch.tsx}`, `src/features/legal/AppFooter.tsx`, `src/context/PreferencesContext.tsx`, `src/lib/{webAnalytics.ts,storeImages.test.ts}`, `docs/CHANGELOG.md`.

## 2026-12-26 — Caché local, expo-image y pulido de Explorar, Carpetas y Perfil

- **Bloque:** App móvil, `packages/shared` y docs. Stripe Live, billing web, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - **Carga:** `expo-image` con caché en memoria y disco pinta cartas, portadas y catálogo al instante. El último snapshot de carpetas, precios, plan y Mi tienda se guarda por usuario, se pinta al abrir y se refresca en segundo plano. Al iniciar sesión se precarga mientras Explorar está visible. Al cerrar sesión se borra.
  - **Explorar:** El precio y el chip de 7 días van en su propia línea; `+` / `- 1 +` queda abajo a la derecha para que `MX$ 1,016` no se corte. Cabecera más compacta: `Cartas | Expansiones`, `Destacadas / Mezclar` y `Carpeta: Principal`.
  - **Carpetas:** Encabezado limpio con el total grande. Trato, progreso y ganancia pasan a Resumen. Lista e interior usan `sumBinderLines` y el mismo redondeo: sin centavos desde MX$ 20. El pie de la gráfica aclara registros cuando no coinciden con las cartas de Progreso.
  - **Perfil:** Admin, PRO y Mi tienda viven en el padre: cambiar de pestaña no recarga ni parpadea Admin → PRO. Crear publicación valida nombre y precio, pide la carta del catálogo y muestra el resultado real. Las publicaciones del vendedor se listan debajo del formulario.
- **Archivos tocados:** `apps/mobile/package.json`, `apps/mobile/package-lock.json`, `apps/mobile/app.json`, `apps/mobile/src/account/{profileAccount.ts,usePlan.ts}`, `apps/mobile/src/collection/{binderStore.ts,prefetchUser.ts,useBinderQuotes.ts,userSnapshot.ts,portfolio.test.ts}`, `apps/mobile/src/app/{_layout.tsx,(tabs)/{index,carpetas,mercado,perfil}.tsx,carpetas/[id].tsx,expansiones/[id].tsx}`, `apps/mobile/src/components/{kit.tsx,CardTile.tsx,SetTile.tsx,ActiveFolderBar.tsx}`, `apps/mobile/src/market/{api.ts,listingDraft.ts,listingDraft.test.ts}`, `apps/mobile/src/prefs/preferences.ts`, `apps/mobile/src/scanner/parts.tsx`, `packages/shared/src/collection/{binderPricing.ts,folderPreviewCache.ts}`, `packages/shared/src/pricing/currency.ts`, `src/lib/currency.test.ts`, `docs/CHANGELOG.md`.

## 2026-12-26 — Landing pública en `/`

- **Bloque:** Web y docs. `supabase/`, `packages/shared/`, `apps/mobile/`, `.github/`, `package.json`, `package-lock.json`, `vercel.json`, Stripe/billing y `VITE_PRO_PUBLIC` no se tocan.
- **Resumen:**
  - **Ruteo:** Sin sesión, `/` muestra la landing sin la barra de la app ni la inferior. Con sesión, `/` abre Explorar y la dirección pasa a `/explorar`. Si hay una sesión guardada o se vuelve de Google, la landing no aparece mientras se confirma. El resto de las rutas no cambia.
  - **Landing:** Navbar, hero, cuatro métricas, cinco funciones, tres bloques con captura, tarjeta PRO, CTA final y pie. Va en su propio chunk y no consulta Supabase ni el catálogo. Los topes y el precio de PRO salen de las mismas constantes que Perfil.
  - **PRO:** Con `VITE_PRO_PUBLIC=true` el botón abre `/perfil?tab=pro` con el acceso; si no, `Empezar gratis` lleva a `/explorar`.
  - **Capturas:** Las de `public/landing/` son de la app real en modo oscuro, con precios del día y una carpeta de demostración; la foto del escáner se armó con imágenes del catálogo y su lectura es simulada. `LandingShot` usa una captura vertical del escáner en móvil y, si falta un archivo, muestra su nombre y proporción.
  - El botón de tema y el aviso legal del pie pasan a archivos propios para compartirlos con la landing.
- **Archivos tocados:** `src/App.tsx`, `src/features/landing/{LandingPage,LandingNav,LandingHero,LandingMetrics,LandingFeatures,LandingShowcase,LandingShot,LandingPro,LandingFooter,links}.tsx`, `src/components/ThemeToggle.tsx`, `src/lib/pendingSession.ts`, `src/features/legal/{AppFooter.tsx,disclaimer.ts}`, `public/landing/{hero-binder,feature-card-sheet,feature-scanner,feature-scanner-mobile,feature-trade}.webp`, `docs/CHANGELOG.md`.

## 2026-12-26 — Zona horaria CDMX en gráficas, Agregar solo-EN, Limpiar y pulido web móvil

- **Bloque:** Web, `packages/shared`, app móvil y docs. Stripe Live, webhooks/funciones de billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan. El selector global del header se queda en `ES-LATAM | EN`.
- **Resumen:**
  - **Gráficas:** El día de hoy y las etiquetas del eje X usan `America/Mexico_City`. Después de las 18:00 CST la última fecha de Historial 3M es el día local, no el de UTC.
  - **Ficha:** En una carta solo EN, `Agregar a carpeta` queda activo con sesión y guarda la variante EN. Si no se puede pulsar, el motivo aparece debajo.
  - **Cambios:** `Limpiar` restablece el porcentaje a `100 %`. El selector nombra los cinco niveles y deja la etiqueta visible, también en `115 %` y `80 %`. La Guía de Cambios usa los mismos nombres.
  - **Escáner web:** `Página` lleva un chip `PRO` compacto. La explicación de una línea sale al tocarlo o cuando una cuenta Gratis pulsa `Página`.
  - **Web móvil y Mercado:** Más padding inferior con el área segura para que `ESCANEAR` no tape el pie. Placeholders cortos. El formato de pesos queda en `MX$ 1,401`. Sin reseñas no se muestra `Sin calificaciones aún`. PRO no presenta la verificación de vendedor como beneficio automático.
- **Archivos tocados:** `packages/shared/src/pricing/{mexicoDay.ts,priceChange.ts,priceHistory.ts,priceLevels.ts,priceGuide.ts}`, `packages/shared/src/index.ts`, `src/lib/{mexicoDay.ts,priceChangeDay.test.ts,currency.test.ts}`, `src/features/search/{CardSheet.tsx,PriceHistoryCard.tsx,priceLevels.test.ts}`, `src/features/binders/{AddToBinderDialog.tsx,portfolioChange.test.ts,priceReads.test.ts}`, `src/features/trade/TradePanel.tsx`, `src/features/scanner/ScannerPanel.tsx`, `src/features/market/{StoresPanel.tsx,MarketPanel.tsx,SealedRadarPanel.tsx,StoreReviews.tsx}`, `src/features/subscription/SubscriptionPanel.tsx`, `src/components/ConditionGuideModal.tsx`, `src/features/legal/AppFooter.tsx`, `src/App.tsx`, `apps/mobile/src/app/{carta/[id].tsx,cambios.tsx}`, `apps/mobile/src/components/PriceChart.tsx`, `apps/mobile/src/collection/portfolio.test.ts`, `apps/mobile/src/scanner/scanQuota.ts`, `docs/CHANGELOG.md`.

## 2026-12-26 — Auditoría visual y lógica: Cambios, precios, gráficas y Mercado

- **Bloque:** Web, `packages/shared` y docs. Stripe Live, webhooks/funciones de billing, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - **Cambios:** `$0 vs $0` pide cartas y no muestra barra ni “Trato justo”. `$2 vs $0` dice de qué lado faltan y pinta `100 % / 0 %`. La barra conserva un mínimo visual si un lado es chico. El texto usa un solo formato (`Te faltan MX$ 998`). `Igualar con efectivo` se oculta si el efectivo ya cierra el trato. `Limpiar` borra también el buscador. Los resultados muestran el precio de referencia.
  - **Niveles:** La ficha nombra `Precio en tienda (115 %)`. Cambios nombra los cuatro porcentajes y deja visible la etiqueta de `80 %` y `70 %`. La Guía de Cambios separa condición y nivel de trato.
  - **Precios e idioma:** Bajo MX$ 20 se conservan centavos en Mercado / Trato / Precio en tienda. Explorar y Destacadas llevan badge `ES` / `EN` / `JP` o `Solo EN`. La ficha avisa si no hay precio ES-LATAM y, al ver EN, rotula la fuente. `Limpiar` queda activo aunque solo haya texto en el buscador.
  - **Gráficas:** El portafolio sin dos fechas muestra `Aún no hay historial suficiente`. Si el historial es reciente, aparece `Historial disponible desde el {fecha}`.
  - **Web móvil, Perfil, escáner y Mercado:** Más padding inferior para que `ESCANEAR` no tape el pie. Pre-grading queda fuera de los beneficios activos. `/escanear` muestra lecturas restantes, nota del chip PRO y `Reintentar`. Se quitó el selector de moneda duplicado de la ficha. La categoría de la carta se lee `Pokémon`. Mercado deja de prometer reseñas, oculta el filtro de una sola tienda y nombra el destino del botón. El sellado detecta `ZH` y `Mixto EN/ES`.
- **Archivos tocados:** `packages/shared/src/trade/tradeStatus.ts`, `packages/shared/src/market/sealedLanguage.ts`, `packages/shared/src/catalog/exploreLanguage.ts`, `packages/shared/src/pricing/priceLevels.ts`, `packages/shared/src/pricing/priceEngine.ts`, `packages/shared/src/pricing/priceGuide.ts`, `packages/shared/src/pricing/priceChange.ts`, `packages/shared/src/market/listingContact.ts`, `packages/shared/src/market/sealedOffers.ts`, `packages/shared/src/index.ts`, `src/features/trade/TradePanel.tsx`, `src/features/trade/TradeSources.tsx`, `src/features/search/CardSheet.tsx`, `src/features/search/ExploreGrid.tsx`, `src/features/search/SearchPanel.tsx`, `src/features/search/PriceHistoryCard.tsx`, `src/features/search/priceLevels.test.ts`, `src/features/binders/BinderBody.tsx`, `src/features/binders/TopCards.tsx`, `src/features/scanner/ScannerPanel.tsx`, `src/features/subscription/SubscriptionPanel.tsx`, `src/features/market/MarketPanel.tsx`, `src/features/market/StoresPanel.tsx`, `src/features/market/SealedCard.tsx`, `src/features/market/SealedRadarPanel.tsx`, `src/features/market/listingContact.ts`, `src/features/legal/TermsPage.tsx`, `src/features/legal/AppFooter.tsx`, `src/components/ConditionGuideModal.tsx`, `src/services/sealed.ts`, `src/engine/priceEngine.test.ts`, `src/lib/currency.test.ts`, `src/lib/tradeStatus.test.ts`, `src/lib/sealedLanguage.test.ts`, `src/features/profile/profileStats.test.ts`, `src/App.tsx`, `apps/mobile/src/app/cambios.tsx`, `apps/mobile/src/app/carta/[id].tsx`, `apps/mobile/src/app/carpetas/[id].tsx`, `apps/mobile/src/app/(tabs)/index.tsx`, `apps/mobile/src/app/(tabs)/mercado.tsx`, `apps/mobile/src/components/CardTile.tsx`, `apps/mobile/src/components/PriceChart.tsx`, `apps/mobile/src/market/api.ts`, `apps/mobile/src/trade/tradeTotals.test.ts`, `docs/CHANGELOG.md`.

## 2026-12-26 — Portada 2×2, layout de Perfil, PRO Admin, Mi tienda y pulido del escáner

- **Bloque:** App móvil y docs. La web, Stripe, billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - La portada 2×2 de Carpetas queda encerrada en un recuadro con medidas fijas y `overflow: hidden`, así las fotos ya no se salen de la tarjeta. Al volver a Carpetas se reutiliza la caché de vistas previas.
  - Perfil deja el título y la cápsula de pestañas arriba, sin el hueco que empujaba el contenido. Admin ve lecturas ilimitadas en PRO; `Administrar PRO` abre el estado de administrador o la gestión de Google Play / App Store.
  - Mi tienda espera a resolver el permiso antes de mostrar el aviso de vendedor, usa skeleton en los KPIs y el alta incluye idioma y condición.
  - El spinner de Escanear ya no se recorta. En Revisar lote el chevron queda centrado y el scroll no salta al llegar cartas. El detalle de escaneo respeta el área segura y cierra con `Listo`. Mercado usa `Sellado`, skeleton de tiendas y oculta Filtros si solo hay una tienda.
- **Archivos:** `apps/mobile/src/app/(tabs)/{carpetas,perfil,mercado,escanear}.tsx`, `apps/mobile/src/app/{revisar,carpetas/[id]}.tsx`, `apps/mobile/src/scanner/{parts,ScanDetail}.tsx`, `apps/mobile/src/account/{proStatus.ts,proStatus.test.ts}`, `docs/CHANGELOG.md`.

## 2026-12-26 — Pulido visual del APK: Mercado, Cambios, Watchlist, Perfil y carpetas

- **Bloque:** App móvil, `packages/shared` y docs. La web, Stripe, billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - En Explorar el chip `7d` va en su propia línea, en una sola línea, sin competir con `- 2 +`. Los nombres mixtos de Energía traducen `Grass` a `Planta`. La ficha abre con los datos ya conocidos, reserva el arte a `5 / 7` y usa un modal opaco.
  - Carpetas llena la portada 2×2 con hasta 4 fotos y adapta 1–3 cartas. El detalle oculta el delta mientras el KPI está en `…` y reabre con la última carga en memoria.
  - Al guardar un lote el contador queda congelado. `REVISAR LOTE` deja el botón principal en una línea, separa `✕` del chevron y `Ver carpeta` vuelve por la pestaña Carpetas.
  - Mercado muestra `Amazon MX` o `✓` con el nombre de la tienda, unifica `MX$ 4,900` también en el modal, pone un placeholder de caja si no hay foto, compacta el aviso de México y pule Tiendas y el modal.
  - Cambios, Watchlist y Perfil quedan al nivel de producto: balance en dos columnas, píldoras de idioma y condición, estado vacío de Watchlist, correo sin duplicar, cápsula de secciones y tarjeta Admin/PRO con el detalle del plan.
- **Archivos:** `packages/shared/src/{text/cardEffectText.ts,catalog/cardSheet.ts,collection/binderPricing.ts,pricing/currency.ts}`, `apps/mobile/src/**`, `src/features/search/formatCardEffectText.test.ts`, `docs/CHANGELOG.md`.

## 2026-12-26 — El APK preview no inicializaba Supabase

- **Bloque:** App móvil y docs. La web, Stripe, billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - El APK `preview` arrancaba y en Perfil, Escanear e Iniciar sesión mostraba que `EXPO_PUBLIC_SUPABASE_URL` no era la URL del proyecto. `eas.json` no traía placeholders. En EAS `preview` las cuatro variables públicas se habían guardado con el texto de ejemplo de `MOBILE_SETUP.md`: la URL era el literal `https://<ref>.supabase.co`, y la clave anon y las de RevenueCat también eran placeholders. `apps/mobile/.env` sí tenía la URL limpia y la clave publishable, por eso Expo Go funcionaba.
  - Antes de validar, la app ahora recorta espacios, comillas envolventes y diagonales finales de la URL, y recorta espacios y comillas de la clave anon y de `EXPO_PUBLIC_REVENUECAT_*`. Sigue rechazando una URL ausente, que no sea `https://`, del dashboard o con ruta como `/rest/v1`, sin mostrar la URL ni secretos.
  - En EAS `preview` y `production` quedaron la URL y la clave pública tomadas de `apps/mobile/.env`. `eas.json` declara el environment de cada perfil.
- **Archivos:** `apps/mobile/src/lib/{publicEnv.ts,publicEnv.test.ts,supabase.ts,purchases.ts}`, `apps/mobile/src/market/api.ts`, `apps/mobile/eas.json`, `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`.

## 2026-12-25 — El APK preview fallaba al compilar Worklets 0.15

- **Bloque:** App móvil y docs. La web, Stripe, billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - El build EAS `preview` de Android (`2211dcc9-7ba3-4919-b039-72f8edede0d2`) falló en Gradle: `expo-modules-core` compilaba `react-native-worklets` 0.15.0 y Clang exigía `WORKLETS_STABLE_API_TARGET`. SDK 58 trae `expo-modules-core` 58.2.4, que no define esa bandera.
  - `expo-router` instalaba peers opcionales sin fijar versión: Reanimated 4.9.0, Worklets 0.15.0 y Gesture Handler 3.5.2. Quedaron las versiones de SDK 58: `react-native-reanimated` 4.7.1, `react-native-worklets` 0.13.3 y `react-native-gesture-handler` ~3.3.0. Worklets 0.13.3 no pide esa bandera.
  - `app.json` conserva el `projectId` de EAS y el permiso de cámara que dejó el CLI.
- **Archivos:** `apps/mobile/{package.json,package-lock.json,app.json}`, `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`.

## 2026-12-25 — Fase 3 móvil: Mercado, Perfil, Cambios, RevenueCat y EAS

- **Bloque:** App móvil, `packages/shared` y docs. La web, Stripe, billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - Mercado deja el placeholder: Producto Cerrado (Amazon MX y vendedores verificados), Cartas y Tiendas con `list_stores()`, filtros y contacto por WhatsApp o enlace, registrando el clic igual que la web.
  - Perfil queda en Resumen, Mi tienda, Ajustes y PRO. Ajustes guarda tema, idioma de carta, moneda y país. Cambios se abre desde Perfil y desde `Agregar a intercambio` en la ficha, con totales Mercado 100 % y Trato / Efectivo 85 %.
  - RevenueCat (`react-native-purchases`) se carga solo si el módulo nativo existe, así Expo Go y las pruebas no truenan. El candado de Página y el tope de 5 carpetas abren el modal de Kardexia PRO.
  - `eas.json` deja listos `development`, `preview` (APK) y `production` (AAB). El esquema `kardexia://` cubre `auth-callback` y `restablecer-contrasena`. En Dev Build o APK el `redirectTo` de Google sigue siendo `kardexia://auth-callback`.
- **Archivos:** `packages/shared/src/{account,market,trade}/*`, `packages/shared/src/index.ts`, `apps/mobile/src/**`, `apps/mobile/{app.json,eas.json,package.json,package-lock.json,.env.example}`, `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`.

## 2026-12-25 — OAuth de Google en la app usa el redirectTo directo

- **Bloque:** App móvil, web (se retira el puente `/auth/movil`) y docs. `supabase/`, Stripe, billing, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan. Sigue compatible con Expo Go.
- **Resumen:**
  - `signInWithOAuth` y `openAuthSessionAsync` vuelven a recibir el mismo `redirectTo`: `exp://<ip>:<puerto>/--/auth-callback` en Expo Go y `kardexia://auth-callback` en Dev Build o APK. Se quitó `https://kardexia.app/auth/movil`, que abría la web, daba 404 y dejaba que el cliente web consumiera la sesión.
  - Se eliminaron `src/lib/mobileAuthBounce.ts` y su prueba, y `src/main.tsx` vuelve a cargar solo la app web. Metro sigue imprimiendo `[auth] Google redirectTo:`.
- **Archivos:** `apps/mobile/src/auth/{googleAuth.ts,googleAuth.test.ts,googleRedirect.ts}`, `src/main.tsx`, `src/lib/{mobileAuthBounce.ts,mobileAuthBounce.test.ts}`, `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`.

## 2026-12-25 — Google en Expo Go volvía al sitio y no a la app

- **Bloque:** App móvil, web (solo el puente `/auth/movil`) y docs. Stripe, billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan. Sigue compatible con Expo Go.
- **Resumen:**
  - Metro ya imprimía `redirectTo: exp://192.168.1.81:8081/--/auth-callback`, y el login de Google sí terminaba. Supabase Auth rechaza un `redirectTo` cuyo host es una IP que no es loopback, aunque `exp://**` esté permitido, y cae en el Site URL `https://kardexia.app`. Por eso la sesión quedaba en el navegador y Expo Go no recibía el código.
  - En Expo Go, `signInWithOAuth` usa `https://kardexia.app/auth/movil?redirect=…`. Esa página no monta la app web (no canjea el código) y reenvía la query al deep link `exp://…/--/auth-callback`. `openAuthSessionAsync` sigue esperando ese deep link. Dev Build y APK siguen con `kardexia://auth-callback`.
- **Archivos:** `apps/mobile/src/auth/{googleAuth.ts,googleAuth.test.ts,googleRedirect.ts}`, `src/main.tsx`, `src/lib/{mobileAuthBounce.ts,mobileAuthBounce.test.ts}`, `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`.

## 2026-12-25 — Expo Go Android reportaba `bare` y seguía el redirect `kardexia://`

- **Bloque:** App móvil y docs. Web, `supabase/`, Stripe, billing, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan. Sigue compatible con Expo Go.
- **Resumen:**
  - Metro imprimió `executionEnvironment: bare`, `linkingUri: undefined` y `redirectTo: kardexia://auth-callback` dentro de Expo Go en Android. `expo-constants` lee el servicio por defecto (`bare`, sin `linkingUri`) antes de que Expo Go registre el suyo. El retorno se detecta con `Application.applicationId === 'host.exp.exponent'` y se arma `exp://<ip>:<puerto>/--/auth-callback` desde el origen HTTP de Metro. Un Dev Build o APK (`app.kardexia.mobile`) sigue en `kardexia://auth-callback`.
  - Paquete nuevo solo en `apps/mobile`: `expo-application` ~58.1.2, incluido en Expo Go.
- **Archivos:** `apps/mobile/package.json`, `apps/mobile/package-lock.json`, `apps/mobile/src/auth/{googleAuth.ts,googleAuth.test.ts,googleRedirect.ts}`, `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`.

## 2026-12-25 — Expo Go seguía mandando `kardexia://` en el redirect de Google

- **Bloque:** App móvil y docs. Web, `supabase/`, Stripe, billing, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan. Sigue compatible con Expo Go.
- **Resumen:**
  - Metro imprimió `[auth] Google redirectTo: kardexia://auth-callback` al probar en Android. Si `Linking.createURL` o el entorno no marcan Expo Go, el retorno se arma igual con `Constants.linkingUri` / `hostUri` cuando la sesión es Expo Go (`appOwnership`, `expoVersion` o esquema `exp://`). En Dev Build o APK sigue `kardexia://auth-callback`. Metro también imprime el runtime (`linkingUri`, `executionEnvironment`, `appOwnership`).
  - PKCE de Supabase usa SHA-256: se completa `crypto.subtle.digest` con `expo-crypto` para que no caiga a `plain`.
- **Archivos:** `apps/mobile/src/auth/{googleAuth.ts,googleAuth.test.ts,googleRedirect.ts}`, `apps/mobile/src/lib/{polyfills.ts,supabase.ts}`, `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`.

## 2026-12-25 — Redirect de Google en Expo Go y carga independiente del botón

- **Bloque:** App móvil y docs. Web, `supabase/`, Stripe, billing, `VITE_PRO_PUBLIC`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan. Sigue compatible con Expo Go.
- **Resumen:**
  - **Google en Expo Go:** `redirectTo` ya no fuerza `kardexia://auth-callback` dentro de Expo Go. Ahí usa `Linking.createURL('auth-callback')` (`exp://<ip>:<puerto>/--/auth-callback`); en Dev Build o APK sigue `kardexia://auth-callback`. En desarrollo Metro imprime `[auth] Google redirectTo:`.
  - **Retorno de Chrome Custom Tabs:** `maybeCompleteAuthSession` en el módulo, el mismo `redirectTo` en `signInWithOAuth` y `openAuthSessionAsync`, y un listener temporal de `Linking` por si Android entrega el deep link a Expo Router. `/auth-callback` no muestra *Unmatched Route* y vuelve a la app al guardar la sesión.
  - **Botones:** `Continuar con Google` tiene su propio estado de carga; el botón verde de correo no pasa a `Espera…` al entrar con Google.
- **Archivos:** `apps/mobile/src/auth/{googleAuth.ts,googleAuth.test.ts,googleRedirect.ts}`, `apps/mobile/src/app/{acceso.tsx,auth-callback.tsx}`, `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`.

## 2026-12-25 — Login con Google en Expo y correcciones del escáner, precios EN-only y traducciones

- **Bloque:** App móvil, `packages/shared`, web (ficha y detalle de expansión para la misma regla de precio), docs. Stripe, billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan. Sigue compatible con Expo Go.
- **Resumen:**
  - **Google:** `Continuar con Google` en Iniciar sesión y Crear cuenta. `makeRedirectUri({ scheme: 'kardexia', path: 'auth-callback' })` sirve en Expo Go (`exp://…`) y en Dev Build (`kardexia://auth-callback`). PKCE y tokens en fragmento; cancelar o fallar muestra un aviso en español. En Supabase hay que agregar Redirect URLs `exp://**` y `kardexia://**`.
  - **Escáner:** un `429` de `scan-card` ya no se muestra como «No hay conexión…»; el aviso de red queda solo para un fallo real de red. Con 0 lecturas y sin ser admin no se llama a `scan-card`: el disparador y Galería avisan el límite y ofrecen ver PRO. Una toma fallida (límite, sesión o red) no entra al lote. El aviso va arriba, sin tapar el marco, y se borra al disparar de nuevo. El cupo se guarda por cuenta; admin ve lecturas sin tope al entrar (`is_admin()`), y PRO desbloquea `Página` con `my_pro_access()`.
  - **Precios EN-only:** si la carta o la expansión no tiene edición en español, Destacadas, Explorar y la ficha cotizan en `EN` sin el descuento ES-LATAM. *Zubat 59/64* (Neo Revelation) queda en MX$ 13 en las dos pantallas, sin salto al hidratar.
  - **Ficha y pulidos:** `TIPO` y `ETAPA` salen en español (`Grass` → `Planta`, `Basic` → `Básico`, `Stage 1` → `Fase 1`). El aviso de otras copias cabe en 2 columnas (`+1 otra ver.`). `Más valiosas` muestra el número impreso completo. El `ⓘ` junto a `Privada | Pública` mide 36 px, igual que `🔗` y `⋯`.
  - **Paquetes (solo `apps/mobile`):** `expo-auth-session` ~58.0.21 y `expo-web-browser` ~58.1.0.
  - **Pruebas:** web 476 (165 `node:test` y 311 Vitest), `tsc` y `npm run build` en verde. Móvil 66 `node --test` (Google, 429 sin sumar al lote, precio EN-only, TIPO/ETAPA), `tsc`, `expo lint`, `expo install --check` y `expo export --platform android` en verde.
- **Archivos:** `apps/mobile/package.json`, `apps/mobile/package-lock.json`, `apps/mobile/app.json`, `apps/mobile/src/**`, `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`, `packages/shared/src/catalog/{searchQuotes,sets}.ts`, `packages/shared/src/collection/binderCopies.ts`, `packages/shared/src/pricing/priceHistory.ts`, `packages/shared/src/scanner/scanClient.ts`, `packages/shared/src/text/cardEffectText.ts`, `src/features/scanner/scanClient.test.ts`, `src/features/search/{CardSheet.tsx,searchQuotes.test.ts}`, `src/features/sets/SetDetailView.tsx`, `src/lib/quoteLanguage.test.ts`.

## 2026-12-25 — Pulido de la Fase 2 móvil y números de promos

- **Bloque:** App móvil, `packages/shared`, web (solo la fuente de precio de la ficha), docs. Sin Fase 3. Stripe, billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan. Sin paquetes nuevos; sigue compatible con Expo Go.
- **Resumen:**
  - **Gráficas:** el eje Y va sin centavos (`MX$ 8,698`) y compacto desde seis cifras (`MX$ 125k`, `CO$ 1.2M`); solo conserva decimales si los valores están a menos de una unidad. El margen izquierdo se calcula con la etiqueta más larga y queda más pegado a la curva (`formatAxisLabels`, `tickValues`, `axisPadLeft`).
  - **Promos:** `printedNumber` deja el código impreso sin total en `swshp`, `smp`, `xyp`, `bwp`, `hgssp`, `dpp`, `np`, `basep` (`SWSH069`, `SM01`, `XY01`, `BW01`), y pone la sigla a las numéricas de `svp` y `mep` (`SVP001`). `006/165` y `199/165` no cambian. Destacadas lo recalcula aunque la caché traiga el formato viejo.
  - **Encabezados fijos:** la ficha tiene una barra con `←` (Android) o `✕` (iOS) siempre visible; en `/expansiones/[id]` el `← Nombre` va fuera de la lista.
  - **Carpeta activa y conteo:** Explorar y el detalle de la expansión muestran `Agregando a {carpeta}` y, con más de una, un selector. La tarjeta ya no dice `Tienes 2` junto a `- 1 +` en 1: las demás copias de la carpeta se avisan aparte (`+1 gradeada`, `+2 en otras versiones`, con `copiesBesides` y `besidesLabel`).
  - **Sin destellos:** las listas vuelven a pintar al llegar los deltas y las cotizaciones (`extraData`); por eso no se veía el chip `7d` en Destacadas (por ejemplo, Masquerain), que sigue la regla de la web (≥1 % y ≥MX$ 1). En el detalle de la expansión, el precio espera lo guardado de la expansión y no salta al segundo. En Expansiones, el valor espera a que termine la cotización. En la carpeta, KPIs, `Más valiosas` y la gráfica muestran `…` o un esqueleto en vez de `MX$ 0` o «Todavía no hay cartas con precio». Al cambiar de carpeta no se ven las cartas de la anterior.
  - **Cuadrículas:** las tarjetas de una fila miden lo mismo y el pie queda abajo; la línea de variante siempre se reserva. En Expansiones, `141/141 cartas`, la barra y el monto van en renglones separados.
  - **Ficha:** `Fuente de precio` dice `TCGplayer`, o `TCGplayer + Cardmarket` en ES-LATAM con los dos precios (`priceSourceLabel`, también en la web).
  - **Carpetas:** nombre en dos renglones en la lista y en el encabezado. `Privada | Pública` compacto con `ⓘ`, junto a copiar y compartir. En `Cartas`, número impreso completo (`084/103`) con la expansión, variante, condición e idioma, `Ordenar` por Precio, Nombre o Número (`sortBinderLines`), y `⋯` circular de 36 px con más `hitSlop`.
  - **Escáner:** el flash pasa a la barra superior. Los spinners de `SIGUIENTE →` y de la píldora ya no se recortan, y con cartas en el lote la píldora es corta (`Analizando 2 · 2 cartas · MX$ 231`). Cupo: «Sin lecturas hoy · Se renuevan a las 00:00 (CDMX)». `REVISAR LOTE` lleva el total en el encabezado y en `Guardar 3 cartas · MX$ 352`, el subtítulo «3 cartas listas · Toca una carta para editar» y `›` en cada carta. El aviso tras guardar vuelve a mostrar su texto.
  - **Pruebas:** web 471 (162 `node:test` y 309 Vitest), `tsc` y `npm run build` en verde. Móvil 59 `node --test` (eje Y, promos, conteo junto a `- 1 +`, orden de cartas, píldora y cupo), `tsc`, `expo lint`, `expo install --check` y `expo export --platform android` en verde.
- **Archivos:** `apps/mobile/src/app/{(tabs)/carpetas,(tabs)/escanear,(tabs)/index,carpetas/[id],carta/[id],expansiones/[id],revisar}.tsx`, `apps/mobile/src/collection/{binderStore.ts,portfolio.test.ts,quickCopy.test.ts}`, `apps/mobile/src/components/{ActiveFolderBar,CardTile,PriceChart,SetTile}.tsx`, `apps/mobile/src/components/chartAxis.test.ts`, `apps/mobile/src/scanner/{parts.tsx,pendingScans.ts,pendingScans.test.ts,scanQuota.ts,scanQuota.test.ts}`, `docs/CHANGELOG.md`, `packages/shared/src/catalog/{cardSheet,collectorNumber,featured}.ts`, `packages/shared/src/collection/{binderCatalog,binderCopies,binderPricing}.ts`, `packages/shared/src/pricing/{chartGeometry,currency}.ts`, `src/features/search/CardSheet.tsx`, `src/lib/{collectorNumber,currency}.test.ts`.
## 2026-12-25 — Fase 2 móvil: Explorar, ficha con gráfica, Carpetas completas y pulido del escáner

- **Bloque:** App móvil, `packages/shared`, web (solo para usar lo compartido), docs. La web no cambia de comportamiento. Stripe, billing, `VITE_PRO_PUBLIC`, `supabase/functions/*`, `.github/` y el `package.json` / `package-lock.json` / `vercel.json` de la raíz no se tocan.
- **Resumen:**
  - **Escáner:** el aviso de varias cartas es informativo (gris) y se borra con el siguiente disparo. Al guardar, tarjeta «N cartas guardadas en {carpeta}» con `Escanear más` y `Ver carpeta`. Cápsula oscura detrás del texto guía. `TU FOTO` recorta por el recuadro de `scan-card` si llega; si no, foto completa con nota. Set de los alternativos en dos líneas. `BUSCAR MANUALMENTE` con precio Mercado.
  - **Explorar:** `Idioma de la carta` (`ES-LATAM | EN`, ícono SVG) y moneda, guardados con la misma clave que la web. `Buscar carta` con `findPrintedCards` y `exactNameFirst`. `Cartas | Expansiones`; Destacadas en 2 columnas con `Mezclar`, sin MX$ 0, recotizadas al aparecer; chip `7d` solo si la variación es notable; `+` y `- 1 +` sobre la carpeta activa, solo copias sin gradear. Expansiones con barra `X/Y cartas` y detalle con los precios de la ficha.
  - **Ficha (modal):** imagen grande, número, set, rareza, variante, EN vs ES-LATAM (piso 55 %, techo 90 %), condición, `Referencia de precios` con hoja `?`, gráfica SVG 1M/3M/6M/1A con la misma variación que el encabezado, `Gradeadas` (Raw/PSA/BGS/CGC/TAG/ACE, mediana eBay con límite diario), `Mi colección` y datos de juego con energías en español.
  - **Carpetas:** tarjetas con portadas, Mercado, copias y cartas, Privada/Pública y `+ Nueva carpeta` según el plan. Detalle con `Privada | Pública` y `ⓘ`, copiar o compartir el enlace, `⋯` para editar o eliminar, KPIs 2×2 (Mercado, Trato / Efectivo, Progreso, Ganancia vs Costo), `Resumen` con `EVOLUCIÓN DEL PORTAFOLIO` y `Más valiosas`, y `Cartas` con filtro, `- 1 +` y `⋯` (editar con notas y gradeada, mover conservando todo, quitar con confirmación).
  - **Compartido:** pasan a `packages/shared` con `git mv` el historial de precios, `searchQuotes`, gradeadas, precios y vistas previas de carpeta, notas, rareza, caché de Explorar, texto de efectos y entradas y precios de sets. Nuevos: `binderCopies`, `binderQuotes`, `binderShare`, `folderPreviews`, `setOwnership`, `featured`, `cardSheet`, `chartGeometry`, `priceGuide`, `preferences` y `energyTypes`. La web los usa en `activeBinder`, `BinderBody`, `BindersPanel`, `SetExplorer`, `SetDetailView`, `PriceHistoryCard`, `SearchPanel`, `CardSheet`, `PriceGuideModal`, `PreferencesContext`, `BinderVisibility`, `binders.ts` y `useBinderQuotes`.
  - **Paquetes (solo `apps/mobile`, con `npx expo install`):** `react-native-svg` 15.16.0 y `expo-clipboard` ~58.0.4. Sigue siendo compatible con Expo Go.
  - **Pruebas:** web 469 (160 `node:test` y 309 Vitest), `tsc` y `npm run build` en verde. Móvil 48 `node --test` (+ rápido sin gradeadas, portafolio y KPIs, lote guardado, energías), `tsc`, `expo lint`, `expo install --check` y `expo export --platform android` en verde.
- **Archivos:** `apps/mobile/package.json`, `apps/mobile/package-lock.json`, `apps/mobile/src/**`, `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`, `packages/shared/src/**`, `src/components/PriceGuideModal.tsx`, `src/context/{PreferencesContext,activeBinder}.tsx`, `src/features/binders/*` (`BinderBody`, `BinderVisibility`, `BindersPanel`, `useBinderQuotes`, `priceReads.test.ts` y reexportes), `src/features/search/*` (`CardSheet`, `PriceHistoryCard`, `SearchPanel`, `searchQuotes.test.ts` y reexportes), `src/features/sets/*` (`SetDetailView`, `SetExplorer`, `setEntries.test.ts` y reexportes), `src/lib/rarity.ts`, `src/services/{binders,gradedPrices,priceHistory}.ts`.

## 2026-12-25 — Carpeta compacta y cápsula `Idioma carta`

- **Bloque:** Header, Carpetas, gráfica de historial, docs. Stripe, billing, `VITE_PRO_PUBLIC`, `supabase/`, `packages/shared`, `apps/mobile` y los cálculos de precios no se tocan.
- **Resumen:**
  - **Header:** `Idioma carta` con ícono y `ES-LATAM | EN` van en una sola cápsula. Por debajo de 1024 px, el botón lleva el mismo ícono. Entre 1024 y 1279 px el menú va más junto y el acceso dice `Entrar`, para que todo quepa.
  - **Encabezado de carpeta:** una fila con volver, nombre, `Privada | Pública`, `ⓘ`, `Copiar enlace`, editar y eliminar; en móvil, dos. Desaparece el título `Carpetas` con una carpeta abierta. Renombrar y eliminar abren su propia ventana.
  - **Métricas:** cuatro columnas en escritorio y 2×2 en móvil. Sin ganancia o pérdida son tres, y en móvil la primera ocupa el renglón.
  - **Resumen:** la gráfica (8 de 12 columnas) y `Más valiosas` (4 de 12) van lado a lado y con la misma altura. La gráfica ya no repite el valor total; la variación va bajo el título.
  - **Cartas:** los controles quedan al fondo de la tarjeta, a la misma altura en toda la fila. `- 1 +` es una píldora y `⋯` un círculo. Expansión y número van en un renglón; variante, idioma y condición, en chips.
- **Archivos:** `docs/CHANGELOG.md`, `src/App.tsx`, `src/components/CardIcon.tsx`, `src/features/binders/BinderBody.tsx`, `src/features/binders/BinderHeader.tsx`, `src/features/binders/BinderVisibility.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/TopCards.tsx`, `src/features/search/PriceHistoryCard.tsx`.

## 2026-12-25 — Pulido visual: modo claro, header, Mercado y chips de precio

- **Bloque:** Header, Explorar, Watchlist, Mercado, Perfil, Cambios, Carpetas, Expansiones, tokens web y móvil, docs. Stripe, billing, `VITE_PRO_PUBLIC`, `scan-card`, `matchScan.ts` y la fórmula ES-LATAM no se tocan.
- **Resumen:**
  - **Header:** sin selector de país; queda en `Perfil → Ajustes` y en la pantalla de Mercado no disponible. `ES-LATAM | EN` lleva la etiqueta `Idioma de la carta`; por debajo de 1024 px es una lista `ES ▾` con ese encabezado.
  - **Chip de precio:** compara contra hace 7 días (hasta 10 si falta ese día) y lo dice: `-3.0% · 7d`, o con el monto si cabe. Se oculta por debajo de 1 % o de MX$ 1, y esas variaciones tampoco cuentan como subida en Destacadas. Watchlist usa 30 días. `+` y `- 1 +` llevan anillo de contraste.
  - **Mercado:** una fila con buscador, tienda, orden y `Filtros` con contador; en Cartas y Tiendas, igual. Fuera `Solo Full / Oficiales`. Las herramientas del radar pasan a `Admin ▾`.
  - **Mercado Libre:** `check-sealed-deals` ya no lo consulta y `watch-sealed-product` no acepta esa fuente. Requiere desplegar ambas funciones.
  - **Modo claro:** página `#F6F7F9`, tarjetas `#FFFFFF`, borde `#E6E8EC` y token nuevo `--bg-raised` para barras y campos. El modo oscuro conserva sus colores. Mismos valores en la app móvil.
  - **Pantallas:** tarjeta `+ Nueva carpeta`, barra de avance en cada expansión, cuatro métricas en Mi tienda, `Yo doy ⇄ Yo recibo` lado a lado (apiladas en móvil) con el buscador arriba, y lista de países con el estilo de los demás campos.
- **Archivos:** `apps/mobile/src/theme/tokens.ts`, `docs/CHANGELOG.md`, `docs/DESIGN.md`, `docs/ROADMAP.md`, `packages/shared/src/pricing/priceChange.ts`, `src/App.tsx`, `src/components/AuthModal.tsx`, `src/components/ConditionGuideModal.tsx`, `src/components/FilterSelect.tsx`, `src/components/NewPasswordModal.tsx`, `src/components/SelectField.tsx`, `src/features/binders/AddToBinderDialog.tsx`, `src/features/binders/BinderBody.tsx`, `src/features/binders/BinderVisibility.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/WatchlistPanel.tsx`, `src/features/binders/priceReads.test.ts`, `src/features/import/ImportDialog.tsx`, `src/features/import/ImportPreview.tsx`, `src/features/market/AdminMenu.tsx`, `src/features/market/FilterBar.tsx`, `src/features/market/FilterGroup.tsx`, `src/features/market/MarketPanel.tsx`, `src/features/market/ProductForm.tsx`, `src/features/market/SealedRadarPanel.tsx`, `src/features/market/StoresPanel.tsx`, `src/features/profile/AnnouncementsAdmin.tsx`, `src/features/profile/ApplicationsAdmin.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/features/profile/ProfileSettings.tsx`, `src/features/profile/SellerPanel.tsx`, `src/features/profile/StatsAdmin.tsx`, `src/features/search/ExploreGrid.tsx`, `src/features/search/PriceDeltaPill.tsx`, `src/features/search/PriceHistoryCard.tsx`, `src/features/sets/SetChecklistModal.tsx`, `src/features/sets/SetDetailView.tsx`, `src/features/sets/SetExplorer.tsx`, `src/features/store/StorePage.tsx`, `src/features/trade/TradeDrafts.tsx`, `src/features/trade/TradePanel.tsx`, `src/features/trade/TradeSources.tsx`, `src/index.css`, `src/lib/formStyles.ts`, `src/lib/useDismiss.ts`, `src/services/priceHistory.ts`, `supabase/functions/check-sealed-deals/index.ts`, `supabase/functions/watch-sealed-product/index.ts`.

## 2026-12-25 — Fase 1 móvil: escáner nativo, Galería, `REVISAR LOTE` y fuentes

- **Bloque:** Escáner, app móvil, `packages/shared`, docs. La web no cambia de comportamiento; Stripe, billing, `VITE_PRO_PUBLIC` y `supabase/functions/*` no se tocan.
- **Resumen:**
  - **Pipeline compartido:** pasan a `packages/shared` (con `git mv`, sin cambiar reglas) el resolvedor de TCGdex y sets, `findPrintedCards` / `exactNameFirst`, `matchScan` completo (nombre exacto primero, sellos, idioma, variantes), el consenso de página, precios de variantes (`cardVariants`, `setMarket`, `fx`, `refreshPrices`), el lote (`scanBatch`, `scanJobs`, `shutter`, `scanMode`, `pageBox`) y carpetas (`binders`, `binderEdits`, `paidPrice`). Nuevos y compartidos: `scanClient` (llamadas a `scan-card`, cuota y errores), `photoGeometry` (recorte de carta y esquina), `quoteVariant`, `itemQuote` (Mercado 100 % y Trato / Efectivo 85 %), `findSameCopy` / `saveCopy`, `proAccess` y `cardImageList`. Los archivos de `src/` reexportan desde ahí.
  - **Adaptador de plataforma:** `configurePlatform` inyecta el cliente de Supabase, el almacenamiento persistente y de sesión, el origen de los logos y los logos japoneses. La web lo configura en `src/lib/platform.ts` con `localStorage`; móvil con una memoria síncrona que escribe en AsyncStorage.
  - **Fuentes:** `expo-font` y `expo-splash-screen` con Space Grotesk (display y títulos) e Inter (texto, cifras tabulares). El splash queda visible hasta que cargan las fuentes y el almacenamiento.
  - **Escáner nativo:** `CameraView` con flash, permiso en español y botón a Ajustes si se negó, Galería, modos `1 carta` / `Página` guardados en el teléfono, `Página` con candado si la cuenta no es PRO y lecturas que quedan hoy según `scan-card` (día de México). Fotos con EXIF aplicado, carta a 1280 px y JPEG 0.85, página a 2048/1800 px y 0.88–0.82. Cola de fotos: se puede disparar o elegir otra mientras se analizan; píldora `Analizando hoja…` / `Analizando 2 hojas…` con cartas y valor en MXN, y `SIGUIENTE →` con spinner. Errores en español: sin conexión, tiempo agotado, catálogo caído, cuota.
  - **`REVISAR LOTE`:** `←` pide confirmar si hay cartas o fotos en curso y descarta el lote; `Escanear más` vuelve sin perderlo. Filas con miniatura, nombre, número, set, idioma, variante, condición, precio Mercado y `Revisar`; quitar con `Deshacer`. `DETALLE DE ESCANEO` con `TU FOTO` (recorte de la página por bbox) y `COINCIDENCIA`, Mercado y Trato, `RESULTADOS ALTERNATIVOS`, `BUSCAR MANUALMENTE` y edición de idioma, variante, condición y cantidad. Guardar en carpeta: elegir o crear (5 en la cuenta gratuita), insert real en `binder_cards` que suma a la misma copia, el lote se vacía y avisa cuántas guardó.
  - **Pruebas:** web 467 de 467 (160 `node:test` y 307 Vitest, +22 de `scanClient`, `saveCopy`, precios, plan, geometría e imágenes), `tsc` y `npm run build` en verde. Móvil: 29 pruebas `node --test` (recorte y tamaños, cola de fotos, disparador, día de México, almacenamiento, errores), `tsc`, `expo lint`, `expo install --check` y `expo export --platform android` en verde.
- **Archivos:** `apps/mobile/**`, `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`, `packages/shared/src/**`, `packages/shared/tsconfig.json`, `src/context/activeBinder.tsx`, `src/data/*` (reexportan), `src/features/binders/{binderEdits,paidPrice}.ts`, `src/features/scanner/*` (`ScannerPanel.tsx`, `crop.ts`, `galleryPhoto.ts`, `traits.ts`, reexportes y dos pruebas nuevas), `src/features/search/{CardImage.tsx,catalogSearch.ts}`, `src/lib/*` (reexportan, `platform.ts` nuevo), `src/services/*` (reexportan, `subscription.ts`, `variantPrices.ts`).

## 2026-12-25 — Fase 0 móvil: `packages/shared` y base Expo en `apps/mobile`

- **Bloque:** Arquitectura, app móvil, docs. La web no cambia de comportamiento.
- **Resumen:**
  - **`packages/shared` (`@kardexia/shared`):** TypeScript puro, sin navegador, React ni dependencias. Compila sin librerías DOM. Pasan ahí, sin cambios en su lógica: motor de precios (techo y piso ES-LATAM, condición, niveles), moneda y formato, `priceLevels` (`Mercado`, `Trato / Efectivo`, `Tienda`), `priceChange`, `plural()`, `foldText` y `matchesSearch`, `friendlyAuthError`, condiciones, gradeadoras, reimpresiones clásicas, la parte pura de `traits` y `matchScan` (normalización de nombres, sellos, idioma, puntaje de total, código y número, orden de candidatas), y los tipos de cartas, expansiones, carpetas, tiendas, publicaciones y lote del escáner.
  - **Web:** los archivos de `src/` siguen en su lugar y reexportan desde `@kardexia/shared`. Las consultas a TCGdex del escáner (`matchScan`, `traits`) se quedan en `src/`. `priceEngine` y `currency` reexportan con ruta relativa `.ts` porque la Edge Function `refresh-prices` (Deno) los importa. Alias en `tsconfig.json`, `vite.config.ts` y `vitest.config.ts`. Bundle igual: 61 archivos, +0.12 KB en total.
  - **Aislamiento:** la raíz no usa `workspaces`. `npm install` / `npm ci` de la raíz (Vercel y Actions) no instalan Expo ni React Native. `package.json` y `package-lock.json` de la raíz no cambian.
  - **`apps/mobile`:** Expo SDK 58 (React Native 0.88, React 19.3.0), TypeScript y Expo Router. `Kardexia`, esquema `kardexia`, `app.kardexia.mobile` en Android e iOS, Claro y Oscuro automáticos. Pestañas Explorar, Carpetas, Escanear, Mercado y Perfil con los tokens de `DESIGN.md`. Acceso real con Supabase (iniciar sesión, crear cuenta, `¿Olvidaste tu contraseña?`) con la sesión en SecureStore. Explorar usa el motor de precios, `plural()` y el formato de moneda compartidos, y Carpetas lee las carpetas de la cuenta.
  - **Estilos:** tokens propios en vez de NativeWind. La versión estable pide Tailwind v3 y no declara soporte para SDK 58; la v5 sigue en RC. Detalle en `docs/MOBILE_SETUP.md`.
  - **Pruebas:** web 445 de 445 (160 `node:test` y 285 Vitest), `tsc` y `npm run build` en verde. Móvil: `tsc --noEmit` y `expo export --platform android` en verde, con los 13 módulos de `packages/shared` en el bundle.
- **Archivos:** `.gitignore`, `apps/mobile/**` (nuevo), `docs/CHANGELOG.md`, `docs/MOBILE_SETUP.md`, `packages/shared/**` (nuevo), `src/data/classicReprints.ts`, `src/engine/priceEngine.ts`, `src/features/scanner/matchScan.ts`, `src/features/scanner/scanBatch.ts`, `src/features/scanner/traits.ts`, `src/lib/authErrors.ts`, `src/lib/conditions.ts`, `src/lib/currency.ts`, `src/lib/grading.ts`, `src/lib/plural.ts`, `src/lib/priceChange.ts`, `src/lib/priceLevels.ts`, `src/lib/searchText.ts`, `src/services/binders.ts`, `src/services/market.ts`, `src/services/mediaStorage.ts`, `src/services/profile.ts`, `src/services/stores.ts`, `src/services/tcgdex.ts`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`.

## 2026-12-25 — Techo ES-LATAM, precios consistentes y niveles Mercado, Trato / Efectivo y Tienda

- **Bloque:** Motor de precios, Expansiones, historial diario, ficha, Carpetas, Cambios, docs.
- **Resumen:**
  - **Techo y piso ES-LATAM:** con precio de las dos fuentes, la mezcla 60 % Cardmarket y 40 % TCGplayer queda entre el 55 % y el 90 % del precio EN. *Zinnia's Trust* 131 pasa de MX$ 75 a MX$ 49 con EN en MX$ 54. Con una sola fuente no cambia.
  - **Precios ya guardados:** los de antes del techo se acotan al leerlos, para que el historial no muestre una caída falsa. La base no se modifica.
  - **Expansiones:** cada carta usa Cardmarket y los mismos límites que su ficha. El EUR se pide carta por carta, 8 a la vez; mientras llega se ve el precio provisional.
  - **Historial diario:** cada variante usa su propio EUR. Sin EUR propio se calcula solo con el USD (80 % u 85 %). Antes todas tomaban el de la variante base.
  - **Niveles:** `Mercado (100 %)`, `Trato / Efectivo (85 %)` y `Tienda (115 %)` en ficha, Carpetas, Cambios, CSV y Términos. Los porcentajes no cambian. El importador acepta el CSV con los encabezados anteriores y los nuevos.
  - **Botón `?` de Referencia de precios:** abre una explicación de fuentes, condición, niveles y gradeadas.
- **Archivos:** `docs/CHANGELOG.md`, `docs/ROADMAP.md`, `scripts/daily-price-snapshot.ts`, `scripts/snapshotRows.test.ts`, `scripts/snapshotRows.ts`, `src/components/ConditionGuideModal.tsx`, `src/components/PriceGuideModal.tsx`, `src/engine/priceEngine.test.ts`, `src/engine/priceEngine.ts`, `src/features/binders/BinderBody.tsx`, `src/features/binders/binderPricing.ts`, `src/features/import/csvFormats.test.ts`, `src/features/import/csvFormats.ts`, `src/features/legal/LegalLayout.tsx`, `src/features/legal/TermsPage.tsx`, `src/features/search/CardSheet.tsx`, `src/features/search/priceLevels.test.ts`, `src/features/search/searchQuotes.ts`, `src/features/sets/SetDetailView.tsx`, `src/features/sets/setEntries.test.ts`, `src/features/sets/setEntries.ts`, `src/features/sets/setPrices.ts`, `src/features/subscription/inventoryCsv.ts`, `src/features/subscription/subscription.test.ts`, `src/features/trade/TradePanel.tsx`, `src/lib/priceLevels.ts`, `src/services/priceHistory.ts`, `src/services/setMarket.ts`, `src/services/sets.ts`, `src/services/tcgdex.ts`.

## 2026-12-25 — Bloque 4 de la auditoría QA: página 404, plurales, pestañas de perfil, bundle y pruebas

- **Bloque:** Navegación, Mi perfil, Explorar, textos, build, pruebas, docs.
- **Resumen:**
  - **Página 404 (P2-13):** una dirección desconocida muestra `Página no encontrada` con el botón `Volver a Explorar`, en Claro y Oscuro. Antes abría Explorar sin avisar. El servidor sigue respondiendo 200, así que la página pide no indexarse.
  - **Plurales (P3-01):** `plural()` en `src/lib/plural.ts` arma los conteos: `1 carta`, `1 resultado`, `Queda 1 lectura`, `1 copia`, `1 publicación`, `1 día`.
  - **Buscador (P3-02):** en pantallas de menos de 768 px dice `Buscar carta`. En escritorio sigue `Nombre, número o expansión`.
  - **Pestañas de Mi perfil (P3-10):** la pestaña abierta queda en la dirección: `?tab=pro`, `tienda`, `ajustes`, `admin`, `estadisticas`, `avisos` y `cuentas-pro`. Resumen no lleva. Se conserva al recargar y al volver con Atrás. El regreso de un pago (`?suscripcion=`) sigue abriendo PRO.
  - **Bundle (P3-13):** Escáner, Mercado, Mi perfil, Admin, Carpetas, Cambios, Expansiones, tiendas, avisos y páginas legales se descargan al abrirse. React y Supabase van en archivos aparte. `App` pasa de 972 kB a 234 kB (de 279 a 69 kB con gzip).
  - **Pruebas (P3-13):** `npm test` corre todas: `test:node` (`node:test`) y `test:features` (Vitest). Una prueba nueva entra sola.
- **Archivos:** `docs/CHANGELOG.md`, `package.json`, `src/App.tsx`, `src/components/NotFoundPage.tsx`, `src/features/binders/BinderBody.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/CreateBinderModal.tsx`, `src/features/binders/WatchlistPanel.tsx`, `src/features/binders/binderPricing.ts`, `src/features/binders/index.ts`, `src/features/market/ListingDetailModal.tsx`, `src/features/market/SealedCard.tsx`, `src/features/market/SealedRadarPanel.tsx`, `src/features/market/StoreCard.tsx`, `src/features/market/index.ts`, `src/features/market/marketIntent.tsx`, `src/features/notifications/index.ts`, `src/features/profile/ProfilePanel.tsx`, `src/features/profile/SellerPanel.tsx`, `src/features/profile/SellerSection.tsx`, `src/features/profile/index.ts`, `src/features/profile/profileSection.test.ts`, `src/features/profile/profileSection.ts`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/index.ts`, `src/features/search/CardSheet.tsx`, `src/features/search/SearchPanel.tsx`, `src/features/sets/SetChecklistModal.tsx`, `src/features/sets/SetDetailView.tsx`, `src/features/sets/SetExplorer.tsx`, `src/features/sets/checklistPdf.ts`, `src/features/sets/index.ts`, `src/features/store/index.ts`, `src/features/subscription/index.ts`, `src/features/trade/TradeHistory.tsx`, `src/features/trade/TradeSources.tsx`, `src/features/trade/index.ts`, `src/lib/lazyPanel.tsx`, `src/lib/plural.test.ts`, `src/lib/plural.ts`, `src/lib/useMediaQuery.ts`, `vite.config.ts`, `vitest.config.ts`.

## 2026-12-25 — Bloque 3 de la auditoría QA: contraseña, límites en hora de México y Mercado

- **Bloque:** Acceso, límites diarios, Mercado, Mi tienda, base de datos, docs.
- **Resumen:**
  - **Recuperar contraseña (P1-04):** `¿Olvidaste tu contraseña?` pide el correo y envía un enlace a `/restablecer-contrasena`. Ahí se escribe y confirma la contraseña nueva. El aviso no dice si el correo tiene cuenta. Un enlace vencido, usado o abierto en otro navegador lo explica y ofrece pedir otro. La página también acepta `token_hash`, para cuando la plantilla del correo lo use y el enlace sirva en cualquier equipo.
  - **Errores de acceso (P2-14):** `friendlyAuthError` pasa a `src/lib/authErrors.ts` y traduce por código y por mensaje, incluidas contraseñas filtradas, límites de correo y falta de conexión. Lo desconocido da un texto general en español.
  - **Límites diarios (P2-15):** vuelven a cero a las 00:00 de la Ciudad de México y no a las 18:00 (migración `036`, aplicada). Las estadísticas por día usan el mismo horario. Las Edge Functions no cambian: el día lo pone la base.
  - **Tiendas (P2-16):** la lista de Mercado sale de una sola consulta, `list_stores()`, con las publicaciones ya contadas. Antes hacía una por tienda.
  - **Vigencia (P3-07):** una publicación nueva nunca dice más de `14 días`, aunque el reloj del equipo vaya atrasado.
  - **Filtros de Mercado (P3-03):** en móvil quedan detrás de `Filtros`, con el número de filtros activos, en las tres pestañas. En escritorio no cambia nada.
  - **Mercado sin sesión (P3-04):** la pantalla de acceso es más compacta en móvil y el botón `Escanear` ya no tapa `Seguir explorando cartas`.
- **Archivos:** `docs/CHANGELOG.md`, `docs/DB_SCHEMA.md`, `src/App.tsx`, `src/components/AccessGate.tsx`, `src/components/AuthModal.tsx`, `src/components/NewPasswordModal.tsx`, `src/context/activeBinder.tsx`, `src/context/authDialog.tsx`, `src/features/market/FilterGroup.tsx`, `src/features/market/MarketPanel.tsx`, `src/features/market/SealedRadarPanel.tsx`, `src/features/market/StoresPanel.tsx`, `src/features/market/listingFilters.ts`, `src/features/market/listingState.test.ts`, `src/features/market/storesQuery.test.ts`, `src/features/profile/DailyChart.tsx`, `src/features/profile/StatsAdmin.tsx`, `src/lib/authErrors.test.ts`, `src/lib/authErrors.ts`, `src/lib/dailySeries.ts`, `src/lib/passwordRecovery.ts`, `src/lib/recoveryLink.ts`, `src/services/binders.ts`, `src/services/market.ts`, `src/services/stores.ts`, `supabase/migrations/036_mexico_day_and_store_list.sql`, `supabase/tests/mexicoDay.test.ts`, `supabase/tests/platform.ts`, `supabase/tests/proAccess.test.ts`.

## 2026-12-25 — Bloque 2 de la auditoría QA: carpetas, gradeadas y escáner

- **Bloque:** Carpetas, Explorar, Escáner, base de datos, docs.
- **Resumen:**
  - **Control rápido (P1-05):** en Explorar solo cuenta y cambia copias sin gradear. Con solo una PSA 10 guardada, el `+` crea una copia raw aparte.
  - **Progreso (P2-03):** `233 copias · 146 cartas`, con singular y plural. Las tarjetas de carpeta también dicen `copias`.
  - **Mover y Quitar (P2-04):** en el menú de cada carta. Mover cambia la carpeta de la misma fila, así que conserva certificación, costo, notas y cantidad. Quitar pide confirmación. La carpeta ya no regresa a Resumen al cambiar sus cartas.
  - **Notas (P2-05):** se guardan en la cuenta, en `binder_cards.notes` (migración `035`): cada nota es de una carta, no de la carpeta. Las que estaban en el navegador suben solas, también las de carpetas sin abrir, y se unen a la de la cuenta si ya había una. La copia local se borra solo después de guardarse. No salen en carpetas públicas.
  - **Gradeadas sin valor (P2-06):** dicen `Sin precio de gradeada — valuada como raw`, con un acceso para anotar el valor. Un valor de 0 cuenta como sin valor.
  - **Salir del escáner (P2-07):** `←` pide confirmar si hay cartas en el lote o fotos en análisis.
  - **Revisar lote (P2-08, P3-05, P3-06):** sin la línea `Sello leído`; el aviso del lote es neutro; tarjetas, campos y botones usan los estilos comunes en Claro y Oscuro.
  - **Nueva carpeta (P3-11):** se cierra con `Escape`, salvo mientras se crea.
- **Archivos:** `docs/CHANGELOG.md`, `docs/DB_SCHEMA.md`, `src/components/ConfirmDialog.tsx`, `src/context/activeBinder.tsx`, `src/features/binders/ActiveBinderBar.tsx`, `src/features/binders/BinderBody.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/CardActions.tsx`, `src/features/binders/CreateBinderModal.tsx`, `src/features/binders/TopCards.tsx`, `src/features/binders/activeBinder.test.ts`, `src/features/binders/binderEdits.ts`, `src/features/binders/binderNotes.ts`, `src/features/binders/binderPricing.ts`, `src/features/binders/gradedAndProgress.test.ts`, `src/features/binders/paidPrivacy.test.ts`, `src/features/binders/useBinderQuotes.ts`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/scanBatch.test.ts`, `src/features/scanner/scanBatch.ts`, `src/lib/storage.ts`, `src/services/binders.ts`, `supabase/migrations/035_binder_card_notes.sql`.

## 2026-12-25 — Bloque 1 de la auditoría QA: precios, búsqueda y catálogo

- **Bloque:** Explorar, Carpetas, Escáner, Mercado, precios, scripts, docs.
- **Resumen:**
  - **Variación de carpeta (P1-01):** `src/lib/priceChange.ts` es el único cálculo. Solo suma las cartas con precio al inicio y al final del periodo, que empieza cuando al menos la mitad de la carpeta ya tenía precio. Encabezado y gráfica usan los mismos puntos y el mismo rango. Una nota dice cuántas cartas se comparan si no son todas.
  - **Variación de la ficha (P2-11):** encabezado y gráfica parten de los mismos puntos, con el precio de hoy al final. Con otra condición, el historial (que es NM) se escala antes de comparar.
  - **Destacadas (P1-02):** el set se cotiza por su nombre en inglés y cada carta se actualiza al aparecer en pantalla, con el mismo EUR de Cardmarket que la ficha. Es una consulta más a TCGdex por carta sin precio de hoy.
  - **Búsqueda (P1-03, P2-10, P2-09):** Explorar entiende `4/102`, `80/128` y `151 205`, e ignora acentos. En el buscador del Escáner va primero el nombre exacto. `matchScan.ts` no cambia.
  - **Número impreso (P2-02):** el denominador es el oficial (`006/165`), con tres cifras donde la carta las lleva; las secretas quedan por encima (`199/165`). La meta de una colección sigue contando todas las cartas.
  - **Textos (P3-08, P3-09):** un solo formato de dinero y porcentaje, con el signo antes del símbolo (`-MX$ 2.95`). Las energías del texto en español salen en español.
  - **Fotos (P3-12):** los sets que TCGdex solo tiene en inglés ya no piden `/es/`.
  - **Hueco del 22-dic (P2-12):** el trabajo diario de GitHub Actions no llegó a cargar: `4d80e14` hizo que importara el cliente web y murió con `Falta VITE_SUPABASE_URL`. Las 17 filas de ese día las escribió el uso normal de la app. El arreglo es de `4095aa7`. Ahora el trabajo reintenta fallas pasajeras, compara lo guardado con la mediana de los 7 días anteriores y falla con una anotación si es menos del 60 %. Ninguna Edge Function cambia.
- **Archivos:** `.github/workflows/daily-price-snapshot.yml`, `docs/CHANGELOG.md`, `scripts/daily-price-snapshot.ts`, `scripts/snapshotHealth.test.ts`, `scripts/snapshotHealth.ts`, `src/features/binders/BinderBody.tsx`, `src/features/binders/portfolioChange.test.ts`, `src/features/binders/priceReads.test.ts`, `src/features/binders/useBinderQuotes.ts`, `src/features/market/ProductForm.tsx`, `src/features/market/SealedCard.tsx`, `src/features/market/listingContact.ts`, `src/features/profile/ProfileSummary.tsx`, `src/features/profile/SellerPanel.tsx`, `src/features/scanner/ScanSearch.tsx`, `src/features/search/CardImage.tsx`, `src/features/search/CardSheet.tsx`, `src/features/search/ExploreGrid.tsx`, `src/features/search/PriceDeltaPill.tsx`, `src/features/search/PriceHistoryCard.tsx`, `src/features/search/SearchPanel.tsx`, `src/features/search/cardImage.test.ts`, `src/features/search/catalogSearch.test.ts`, `src/features/search/catalogSearch.ts`, `src/features/search/exploreCache.ts`, `src/features/search/formatCardEffectText.test.ts`, `src/features/search/formatCardEffectText.ts`, `src/features/search/searchQuotes.test.ts`, `src/features/search/searchQuotes.ts`, `src/features/trade/TradeHistory.tsx`, `src/features/trade/TradePanel.tsx`, `src/lib/cardImages.ts`, `src/lib/collectorNumber.test.ts`, `src/lib/collectorNumber.ts`, `src/lib/currency.test.ts`, `src/lib/currency.ts`, `src/lib/priceChange.ts`, `src/services/priceHistory.ts`, `src/services/sets.ts`, `src/services/tcgdex.ts`.

## 2026-12-24 — Explorar: control rápido de agregar en círculo y píldora

- **Bloque:** Explorar, Carpetas, docs.
- **Resumen:** Solo visual. El `+` sobre el arte es un círculo lima de 32 px y, con la carta agregada, una píldora translúcida de la misma altura y 76 px de ancho (antes 106). Los dos van a 8 px de la esquina y su área táctil invisible llega al borde de la carta. El control de cantidad de la vista de lista de Carpetas también es redondeado.
- **Archivos:** `docs/CHANGELOG.md`, `src/features/binders/BinderBody.tsx`, `src/features/search/ExploreGrid.tsx`.

## 2026-12-24 — Mercado: pestaña Tiendas; Escáner: el aviso de Revisar lote cuenta todo el lote

- **Bloque:** Mercado, Escáner, docs.
- **Resumen:** Mercado tiene una tercera pestaña, `Tiendas`, con las tiendas que tienen página pública. Busca por nombre, ciudad o estado; filtra por estado (con conteo, sin distinguir acentos), entrega y publicaciones activas; y ordena por más publicaciones, publicación más reciente o A–Z. No hay filtro `Verificadas` porque solo una tienda verificada tiene página. Sin migración: `listStores` lee los slugs de `profiles`, el conteo de `market_listings` y pide cada tienda a `get_store`, que decide si es pública; con muchas tiendas convendrá una sola función. La pestaña queda en la dirección (`?tab=cartas`, `?tab=tiendas`) y Atrás regresa a ella. En el escáner, el aviso de `Revisar lote` sale de las cartas del lote y no de la última página: cuenta las mismas copias que el botón, cuántas páginas y cuántas quedan por revisar, y cambia al quitar cartas.
- **Archivos:** `docs/CHANGELOG.md`, `src/features/market/FilterToggle.tsx`, `src/features/market/MarketPanel.tsx`, `src/features/market/SealedRadarPanel.tsx`, `src/features/market/StoreCard.tsx`, `src/features/market/StoresPanel.tsx`, `src/features/market/marketSection.test.ts`, `src/features/market/marketSection.ts`, `src/features/market/storeFilters.test.ts`, `src/features/market/storeFilters.ts`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/scanBatch.test.ts`, `src/features/scanner/scanBatch.ts`, `src/services/stores.ts`.

## 2026-12-24 — Escáner: escaneos en curso siempre visibles, foto real de la cámara y números inventados que existen

- **Bloque:** Escáner, docs.
- **Resumen:** Un solo contador sigue cada foto, de la cámara o de Galería, desde que se elige hasta que sus cartas están identificadas en el lote. Mientras haya una, la píldora dice `Analizando hoja…` junto al conteo, `Siguiente` gira y `Revisar lote` avisa que faltan cartas. Un análisis de más de 90 s termina con un mensaje, y los fallos de `1 carta` ya no quedan solo dentro de la bandeja. La cámara intenta la foto real (`ImageCapture.takePhoto`) en los disparos manuales; si no existe, falla o pasa de 2.5 s, usa el cuadro de video guardado al tocar el botón y no vuelve a esperar a esa cámara. El video de `1 carta` pide 2560×1440 (antes 1920×1080); el de Página ya pedía 3840×2160. En hojas reales, Gemini inventó dos números que sí existen en otro set (`Cacturne 6/198`, `Gholdengo ex 252/182`) con el ataque de la carta correcta. Ahora, si el ataque leído no es de la carta de ese número y sí de otra con ese nombre, pide revisar, y si esa otra es del set de la hoja o del sello, la propone primero. En una hoja con un set claro, una carta de cualquier otro set sin su número completo siempre pide revisar y muestra al lado la de la hoja.
- **Archivos:** `docs/CHANGELOG.md`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/camera.ts`, `src/features/scanner/crop.ts`, `src/features/scanner/galleryPhoto.ts`, `src/features/scanner/matchScan.ts`, `src/features/scanner/pageConsensus.test.ts`, `src/features/scanner/pageConsensus.ts`, `src/features/scanner/scanJobs.test.ts`, `src/features/scanner/scanJobs.ts`, `src/features/scanner/stillPhoto.test.ts`, `src/features/scanner/stillPhoto.ts`.

## 2026-12-24 — Escáner: sin fallos silenciosos en borde amarillo, idioma por PS/HP y Galería auditada

- **Bloque:** Escáner, Edge Functions, docs.
- **Resumen:** En una hoja real de Dominio Delta, Gemini vio amarillo el borde de las ocho cartas, y Heracross, Surskit y Combee salieron de `swsh` sin `Revisar`. Dos causas: "un solo resultado con ese número" confirmaba cualquier carta elegida, no la de ese número; y el color del borde pesaba más que los PS y el ataque leídos. Ahora los PS y el ataque pesan más, y si tres o más cartas de un set plateado se leyeron amarillas, ese color no cuenta en esa hoja. En Página, una carta de borde amarillo (2022 o antes) solo sale sin alerta con su número y denominador, o con el borde amarillo visto en una hoja que no sea de un set moderno. Un código de set legible que coincide con la hoja vale aunque el denominador tenga un dígito mal. Con sello 30, un `Gholdengo ex` que ahí no existe propone las de Gholdengo del 30.º, siempre por revisar. `scan-card` lee la etiqueta de vida (`hpLabel`): `PS` es español; `HP` es inglés, pero sin otra palabra en inglés queda dudoso y decide la hoja, ahora con el 75 % de mayoría (antes la mitad más una). El modo guardado se aplica desde el primer momento: mientras se confirmaba el plan, Página aparecía como 1 carta. Galería abre la foto con su tamaño real y su orientación EXIF, explica por qué un archivo no sirve, y en computadora se puede soltar o pegar una foto con Ctrl+V.
- **Archivos:** `docs/CHANGELOG.md`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/crop.ts`, `src/features/scanner/galleryPhoto.test.ts`, `src/features/scanner/galleryPhoto.ts`, `src/features/scanner/matchScan.ts`, `src/features/scanner/pageConsensus.test.ts`, `src/features/scanner/pageConsensus.ts`, `src/features/scanner/scanBatch.test.ts`, `src/features/scanner/scanBatch.ts`, `src/features/scanner/scanMode.test.ts`, `src/features/scanner/scanMode.ts`, `src/features/scanner/traits.ts`, `supabase/functions/scan-card/index.ts`, `supabase/functions/scan-card/language.test.ts`, `supabase/functions/scan-card/language.ts`.

## 2026-12-24 — Escáner: cada carta se identifica por sus rasgos, Revisar calibrado y Tu foto persistente

- **Bloque:** Escáner, Buscar, Edge Functions, docs.
- **Resumen:** En hojas reales de Dominio Delta, Gemini escribió números y totales de otras expansiones con confianza alta (`Zarude 22/193`): el set es más nuevo que lo que conoce. El matcher ahora descarta un número que no existe con ese nombre en ningún set de ese total. `scan-card` devuelve además `borderColor`, `cardMechanic`, `artStyle` y `energyType` (opcionales), y junto con PS y primer ataque identifican cada carta sin mirar a sus vecinas. `Revisar` ya no sale si número y set existen, o si PS y ataque son de una sola carta; sale siempre si algo visible contradice, si queda otra versión posible o si decidió la hoja. Un arte especial sin número legible propone la Full Art, pero pide revisar. El consenso de página solo desempata y no toca cartas con PS, mecánica, borde o número de otro set. `5/25` en una hoja del 30.º solo queda en Celebrations con sus PS. Corregido: `Jangmo-o`, `Ho-Oh` y similares no se encontraban, y salían cartas digitales de TCG Pocket (`Paldean Wonders`), que no tienen imagen. La página pide a Gemini el detalle de imagen más alto; si el modelo no lo acepta, reintenta con el normal. Página: 2560 px a 0.88, y baja a 2048 px antes que la calidad; `1 carta`: 1280 px. Se recuerda el último modo, Página muestra rejilla 3×3 y etiqueta, y `1 carta` ofrece cambiar si ve varias. Coincidencia abre con la miniatura ya cargada. `Tu foto` se guarda en el dispositivo (IndexedDB) hasta que la carta sale del lote: antes se perdía al salir o recargar.
- **Archivos:** `docs/CHANGELOG.md`, `src/features/scanner/ScanSearch.tsx`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/crop.ts`, `src/features/scanner/matchScan.test.ts`, `src/features/scanner/matchScan.ts`, `src/features/scanner/pageConsensus.test.ts`, `src/features/scanner/pageConsensus.ts`, `src/features/scanner/scanMode.test.ts`, `src/features/scanner/scanMode.ts`, `src/features/scanner/scanPhotos.ts`, `src/features/scanner/traits.ts`, `src/features/search/CardImage.tsx`, `src/lib/cardIdentity.ts`, `src/lib/storage.ts`, `src/services/tcgdex.ts`, `supabase/functions/scan-card/index.ts`, `supabase/functions/scan-card/traits.test.ts`, `supabase/functions/scan-card/traits.ts`.

## 2026-12-24 — Escáner: buscar sin salir, sello 25/30 corregido con el catálogo y disparador protegido

- **Bloque:** Escáner, Buscar, Expansiones, Edge Functions, docs.
- **Resumen:** `Buscar manualmente` abre el buscador dentro de `Detalle de escaneo`, con el nombre ya escrito, foto, set, número y precio. Acepta la carta como viene impresa (`80/128`, `Pikachu 23/128`, `151 205`). Al elegir una, reemplaza esa ranura, quita `Revisar`, actualiza el total y conserva `Tu foto`; una lectura que termine después no la cambia. En una hoja real del 30.º, Gemini leyó `25th`, `CEL` y `/25` en las siete cartas: ahora el catálogo decide el aniversario de la hoja (Comfey solo existe en el 30.º; varios Pikachus distintos no caben en Celebrations) y ese consenso corrige también el sello hermano, en ambos sentidos. Un denominador se respeta si esa carta existe con ese número (Lunala 15/25 sí, 9/25 no). Sin número confirmado siguen en `Revisar`, con las del set de la hoja primero. `Mew` con número `VMAX` se lee como `Mew VMAX`. Las 12 colecciones de McDonald's ya tienen foto: TCGdex no la publica y su nombre no cruzaba con el de TCGplayer. El disparador se bloquea al instante mientras toma la foto y hasta 1.5 s (1 s en `1 carta`), con `Procesando hoja…`; la siguiente hoja puede tomarse mientras la anterior se analiza, máximo dos a la vez. `scan-card` ya no debe deducir número, denominador ni código a partir del sello.
- **Archivos:** `docs/CHANGELOG.md`, `src/App.tsx`, `src/features/scanner/ScanSearch.tsx`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/matchScan.ts`, `src/features/scanner/pageConsensus.test.ts`, `src/features/scanner/pageConsensus.ts`, `src/features/scanner/scanBatch.test.ts`, `src/features/scanner/scanBatch.ts`, `src/features/scanner/shutter.test.ts`, `src/features/scanner/shutter.ts`, `src/features/search/SearchPanel.tsx`, `src/features/search/catalogSearch.test.ts`, `src/features/search/catalogSearch.ts`, `src/services/sets.ts`, `supabase/functions/scan-card/index.ts`.

## 2026-12-24 — Escáner: consenso de set por página, sello siempre primero y fotos de Trainer Gallery

- **Bloque:** Escáner, Expansiones, Buscar, Edge Functions, docs.
- **Resumen:** En la píldora, el total de cartas ya incluye las ilegibles, así que nunca hay más avisos que cartas; el monto no se corta y el botón queda como `↶ Deshacer`. Con sello `30th` o `25th`, si ese Pokémon existe en el aniversario, ninguna carta regular sale primero (`Mew ex` 205/207 de 151 pasa a alternativa). Si al menos 3 cartas y la mitad de una página son del mismo set o sello, las dudosas sin sello toman ese set; se respeta un denominador, código o número legible de otro. Si su número no se leyó, siguen en `Revisar` con las alternativas del mismo set al lado. Nombre, número y denominador (oficial o total) que coinciden con el catálogo se confirman aunque Gemini marque baja confianza; una lectura repetida o un sello que no se distingue siguen por revisar. *Trainer Gallery*, *Galarian Gallery* y *Shiny Vault* ya tienen foto en toda la app: TCGdex la guarda en el set principal. El detalle pide la imagen grande y, si falla, usa la pequeña y luego TCGplayer. `scan-card` solo devuelve idioma si copia una palabra impresa que lo pruebe; si no, decide la mayoría de la página. Sus logs guardan lo leído en cada carta. La bandeja se desplaza a la primera carta de la última toma.
- **Archivos:** `docs/CHANGELOG.md`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/matchScan.test.ts`, `src/features/scanner/matchScan.ts`, `src/features/scanner/pageConsensus.test.ts`, `src/features/scanner/pageConsensus.ts`, `src/features/scanner/scanBatch.test.ts`, `src/features/scanner/scanBatch.ts`, `src/features/search/CardImage.tsx`, `src/features/search/cardImage.test.ts`, `src/lib/cardImages.ts`, `src/services/sets.ts`, `src/services/tcgdex.ts`, `supabase/functions/scan-card/index.ts`, `supabase/functions/scan-card/language.test.ts`, `supabase/functions/scan-card/language.ts`, `vitest.config.ts`.

## 2026-12-24 — Escáner: visor despejado, deshacer la última toma y menos «Revisar»

- **Bloque:** Escáner, Expansiones, Importar, Edge Functions, docs.
- **Resumen:** Con la cámara abierta, el lote se ve como una píldora (`11 cartas · MX$ 4,152`) con un contador ámbar de cartas por revisar o sin leer; al tocarla se abre la bandeja y al capturar se cierra. El marco ocupa el espacio entre el encabezado y los controles, y los avisos salen arriba de él. `Deshacer última página` (o `Deshacer último escaneo`) quita de un toque las cartas del último disparo (`scanGroupId`, solo en el dispositivo); la lectura del día no se devuelve. El modo `Página` muestra un consejo para Full Arts con brillo. Las 25 cartas de *Celebrations Classic* ya tienen imagen en toda la app: TCGdex no la publica y TCGplayer las numera con el número original, así que se cruzan por nombre. `Revisar` ya no sale si nombre, número y expansión coinciden sin contradicciones; se conserva con número ilegible, denominador o código que no cuadran, sello distinto al set, baja confianza de Gemini, empate, o un número que comparten la carta original y su reimpresión. En una página, el idioma de la mayoría completa solo los dudosos, y una lectura repetida queda por revisar. Sin sello clásico, número o PS que la respalden, una carta de *Celebrations Classic* o de la *Colección Clásica* del 30.º ya no sale antes que las modernas. `scan-card` lee cada carta de la página por separado y devuelve también las ilegibles, para avisar cuál repetir. En modo Claro, los botones lima del escáner usan texto oscuro.
- **Archivos:** `docs/CHANGELOG.md`, `src/features/import/matchImport.ts`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/matchScan.test.ts`, `src/features/scanner/matchScan.ts`, `src/features/scanner/scanBatch.test.ts`, `src/features/scanner/scanBatch.ts`, `src/services/setMarket.ts`, `supabase/functions/scan-card/index.ts`.

## 2026-12-24 — Escáner: el sello de aniversario manda, y total sin moneda duplicada

- **Bloque:** Escáner, Edge Functions, docs.
- **Resumen:** Con un sello de aniversario leído, solo compiten las cartas de esos sets; las expansiones regulares quedan como alternativas. Antes el escáner no buscaba en el set principal `30th`: Exeggcute 1/161 salía como 2/252 de *Chispas Fulgurantes* y los Pikachu modernos caían en la *Colección Clásica*. Ahora decide primero el número impreso (en `30th`, `/128` oficial o `/161` con secretas; en la Clásica, `14/30` o el número original, `58/102`), luego el año del sello y al final si es set principal o Clásica (`30th` / `30th-c`, `25th` / `25th-c`). Si el sello se lee 25 y la carta solo existe en el 30.º, sale la del 30.º marcada como `Revisar`. Sin número legible desempatan los PS y el ataque. `scan-card` distingue ambas colecciones por el diseño de la carta y se despliega antes de publicar la app. El total del escáner ya no repite la moneda: `MX$ 9` en lugar de `MX$ 9 MXN`.
- **Archivos:** `docs/CHANGELOG.md`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/matchScan.test.ts`, `src/features/scanner/matchScan.ts`, `supabase/functions/scan-card/index.ts`.

## 2026-12-24 — Rendimiento sin cartas de precio cero, Perfil al día y «Más valiosas» nueva

- **Bloque:** Perfil, Carpetas, Explorar, Cambios, Mercado, Escáner, docs.
- **Resumen:** Una carta con costo y sin precio de referencia ya no baja `Rendimiento` ni `Ganancia / Pérdida`. El arreglo anterior solo descartaba precios nulos; la Energía Fuego 002/16 (`mee-002`) está en 0.02 EUR, que en pesos se redondea a `0`, y ese cero contaba como precio. Los dos lugares usan ahora `paidPerformance`, que exige costo y precio mayores que cero y avisa cuántas cartas quedaron fuera. En Carpetas, un precio que se redondea a cero se muestra como `Sin precio`. El resumen de Perfil sigue a la carpeta activa: agregar, editar o quitar una carta se ve al entrar, sin recargar, y antes de volver a leer espera a que termine de guardarse. Perfil estrena la tarjeta `Más valiosas`, la misma de cada carpeta: fila a todo el ancho, nombre sin mayúsculas forzadas, variante y condición en chips, total a la derecha y `×2` con precio por copia solo si hay más de una. Precios y metadatos de cartas pasan de monoespaciada a Inter con `tabular-nums`.
- **Archivos:** `docs/CHANGELOG.md`, `src/App.tsx`, `src/context/activeBinder.tsx`, `src/features/binders/BinderBody.tsx`, `src/features/binders/TopCards.tsx`, `src/features/binders/activeBinder.test.ts`, `src/features/binders/binderPricing.ts`, `src/features/market/SealedCard.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/features/profile/ProfileSummary.tsx`, `src/features/profile/profileStats.test.ts`, `src/features/profile/profileStats.ts`, `src/features/profile/useProfileStats.ts`, `src/features/scanner/ScannerPanel.tsx`, `src/features/search/CardImage.tsx`, `src/features/search/CardSheet.tsx`, `src/features/search/ExploreGrid.tsx`, `src/features/search/PriceHistoryCard.tsx`, `src/features/trade/TradePanel.tsx`.

## 2026-12-24 — Entitlement de RevenueCat: `kardexia_pro`

- **Bloque:** Supabase, Edge Functions, docs.
- **Resumen:** `revenuecat-webhook` exige el entitlement `kardexia_pro`; un aviso con `pro` se ignora. La `034` cambia el valor por defecto de `subscriptions.entitlement_id` y las filas existentes. El SKU sigue siendo `kardexia_pro_monthly`.
- **Archivos:** `docs/CHANGELOG.md`, `docs/DB_SCHEMA.md`, `supabase/functions/revenuecat-webhook/events.ts`, `supabase/functions/revenuecat-webhook/webhook.test.ts`, `supabase/migrations/034_entitlement_kardexia_pro.sql`, `supabase/tests/proAccess.test.ts`.

## 2026-12-24 — Pausar en Google Play conserva PRO hasta el fin del periodo

- **Bloque:** Edge Functions, Perfil, docs.
- **Resumen:** `SUBSCRIPTION_PAUSED` ya no quita PRO al momento: lo conserva hasta el fin del periodo pagado y termina con `EXPIRATION`. En una suscripción de tienda sin renovación, el perfil dice `No se renovará` en lugar de `Cancelada`, porque puede ser una pausa.
- **Archivos:** `docs/CHANGELOG.md`, `docs/DB_SCHEMA.md`, `src/features/subscription/PlanStatus.tsx`, `src/features/subscription/subscription.test.ts`, `supabase/functions/revenuecat-webhook/events.ts`, `supabase/functions/revenuecat-webhook/webhook.test.ts`, `supabase/tests/proAccess.test.ts`.

## 2026-12-24 — PRO multi-proveedor, listo para App Store y Google Play

- **Bloque:** Supabase, Edge Functions, Perfil, Ajustes, Admin, docs.
- **Resumen:** PRO puede venir de Stripe, App Store, Google Play o una cortesía, y todo el servidor lo consulta en `pro_access()` (`033`; la `032` ya estaba usada). Nueva función `revenuecat-webhook`: sin `REVENUECAT_WEBHOOK_AUTH` responde 503, ignora sandbox salvo permiso y aplica cada aviso una vez y en orden. `billing-checkout` responde 409 si la cuenta ya paga PRO en su tienda móvil. `stripe-webhook` anota sus avisos en la misma tabla de idempotencia. `Mi perfil → PRO` muestra dónde se contrató y enlaza a esa tienda; con dos suscripciones a la vez avisa y deja administrar ambas. `Eliminar cuenta` advierte que el cobro de la tienda no se detiene, y no llama a Stripe si no hay cliente de Stripe. Admin muestra la suscripción de tienda. Las compras siguen ocultas igual que antes. `@electric-sql/pglite` se agrega solo para pruebas.
- **Archivos:** `docs/CHANGELOG.md`, `docs/DB_SCHEMA.md`, `docs/ROADMAP.md`, `package.json`, `package-lock.json`, `src/features/profile/DeleteAccount.tsx`, `src/features/profile/ProAdmin.tsx`, `src/features/profile/StoreBillingNotice.tsx`, `src/features/subscription/PlanStatus.tsx`, `src/features/subscription/SubscriptionPanel.tsx`, `src/features/subscription/subscription.test.ts`, `src/features/subscription/useSubscription.ts`, `src/services/proAdmin.ts`, `src/services/subscription.ts`, `supabase/config.toml`, `supabase/functions/_shared/billing.ts`, `supabase/functions/_shared/billing.test.ts`, `supabase/functions/_shared/proAccess.ts`, `supabase/functions/_shared/stripe.ts`, `supabase/functions/billing-checkout/checkout.ts`, `supabase/functions/billing-checkout/checkout.test.ts`, `supabase/functions/billing-checkout/index.ts`, `supabase/functions/revenuecat-webhook/events.ts`, `supabase/functions/revenuecat-webhook/handler.ts`, `supabase/functions/revenuecat-webhook/index.ts`, `supabase/functions/revenuecat-webhook/webhook.test.ts`, `supabase/functions/stripe-webhook/index.ts`, `supabase/migrations/033_multi_provider_subscriptions.sql`, `supabase/tests/proAccess.test.ts`.

## 2026-12-24 — Pack Pre-Lanzamiento: importar colecciones y costo pagado en un clic

- **Bloque:** Carpetas, Explorar, Expansiones, Escáner, Perfil, docs.
- **Resumen:** Carpetas tiene el botón `Importar`, para cuentas Gratis y PRO. Lee CSV de Collectr, PriceCharting, TCGplayer, la plantilla de Kardexia, el inventario que exporta PRO o un archivo propio (si no reconoce las columnas, pide asignarlas), y también una lista pegada con una carta por línea. El desempate es el mismo del escáner (`decideMatch`), más el nombre del set. Antes de guardar muestra `Listas`, `Por confirmar` y `No encontradas`; una fila sin variante escrita va a `Por confirmar` si la carta existe en varias. Lo pendiente se copia o se descarga. Se elige carpeta (nueva o existente, con el límite del plan), sumar u omitir duplicadas, idioma y moneda del costo; USD y otras monedas pasan a MXN con la tasa de la app. Guarda en lotes de 120 con id propio, así reintentar tras una falla no duplica. Al agregar una carta se puede anotar `Cuánto pagaste (MXN)` con `Usar precio de hoy`: en el diálogo, al editar, en un aviso breve después del `+` y por carta o para todo el lote en el escáner. En una graduada el botón no usa el precio de la carta suelta. Al sumar copias a una fila, el costo queda como promedio por cantidad; antes se perdía el nuevo. Rendimiento y Ganancia ya no cuentan como pérdida total una carta con costo y sin precio de referencia. `price_paid_mxn` sigue privado: `get_public_binder` no lo lee y la app lo descarta en `/c/:slug`. Sin migraciones ni cambios en Edge Functions.
- **Archivos:** `docs/CHANGELOG.md`, `docs/ROADMAP.md`, `src/App.tsx`, `src/context/activeBinder.tsx`, `src/data/classicReprints.ts`, `src/features/binders/AddToBinderDialog.tsx`, `src/features/binders/BinderBody.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/PaidField.tsx`, `src/features/binders/PaidPrompt.tsx`, `src/features/binders/WatchlistPanel.tsx`, `src/features/binders/activeBinder.test.ts`, `src/features/binders/binderPricing.ts`, `src/features/binders/paidPrice.test.ts`, `src/features/binders/paidPrice.ts`, `src/features/binders/paidPrivacy.test.ts`, `src/features/import/ImportDialog.tsx`, `src/features/import/ImportPreview.tsx`, `src/features/import/csvFormats.test.ts`, `src/features/import/csvFormats.ts`, `src/features/import/importPlan.test.ts`, `src/features/import/importPlan.ts`, `src/features/import/importPrices.ts`, `src/features/import/importRows.ts`, `src/features/import/importState.test.ts`, `src/features/import/importState.ts`, `src/features/import/matchImport.test.ts`, `src/features/import/matchImport.ts`, `src/features/import/parseList.test.ts`, `src/features/import/parseList.ts`, `src/features/import/resolveSet.ts`, `src/features/profile/ProfileSummary.tsx`, `src/features/profile/profileStats.test.ts`, `src/features/profile/profileStats.ts`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/matchScan.ts`, `src/features/scanner/scanBatch.test.ts`, `src/features/scanner/scanBatch.ts`, `src/features/search/CardSheet.tsx`, `src/features/search/ExploreGrid.tsx`, `src/features/sets/SetDetailView.tsx`, `src/features/subscription/SubscriptionPanel.tsx`, `src/features/subscription/inventoryCsv.ts`, `src/lib/csv.ts`, `src/services/binders.ts`, `vitest.config.ts`.

## 2026-12-24 — Escáner: la coincidencia respeta la expansión impresa

- **Bloque:** Escáner, docs.
- **Resumen:** Si varias cartas comparten nombre y número, el escáner elige la de la expansión leída. Primero cuenta el denominador contra el conteo oficial del set (`199/165`), con el total que incluye secretas como respaldo; luego, el código de set (`MEW`). Una carta cuyo denominador contradice el leído baja en la lista y nunca sale como segura. Promos y cartas japonesas no cambian. Antes, un Pokémon con reimpresión de aniversario tomaba la primera carta con ese número: Bulbasaur 1/165 de *151* salía como la de *Megaevolución*. Estas cartas siguen marcadas como `Revisar`, porque la reimpresión repite el número de la original. Aplica a `1 carta` y a `Página`.
- **Archivos:** `docs/CHANGELOG.md`, `src/features/scanner/matchScan.ts`, `src/features/scanner/matchScan.test.ts`, `src/services/tcgdex.ts`.

## 2026-12-24 — Escáner: página de carpeta en una foto, solo con PRO

- **Bloque:** Escáner, Perfil, Edge Functions, docs.
- **Resumen:** Con PRO, el escáner tiene el modo `Página`: una foto de una página de carpeta agrega al lote hasta 12 cartas, cada una con su recorte para compararla antes de guardar. `scan-card` lo recibe con `mode: "page"`, hace una sola llamada a Gemini y cuenta como una lectura; sin PRO responde 403 sin gastar lectura. La foto va con más resolución (hasta 2560 px) y la cámara pide 4K en ese modo. El escaneo de una carta no cambia. La cuenta gratuita ve `Página · PRO` solo si se le ofrece comprar. `scan-card` se despliega antes de publicar la app.
- **Archivos:** `docs/CHANGELOG.md`, `docs/DB_SCHEMA.md`, `docs/ROADMAP.md`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/camera.ts`, `src/features/scanner/crop.ts`, `src/features/scanner/pageBox.ts`, `src/features/scanner/pageBox.test.ts`, `src/features/subscription/SubscriptionPanel.tsx`, `src/services/subscription.ts`, `supabase/functions/scan-card/index.ts`.

## 2026-12-24 — Texto de ayuda de Nombre visible

- **Bloque:** Ajustes, docs.
- **Resumen:** La ayuda ya no dice que el nombre de la tienda se edita en `Mi tienda`: queda fijo al aprobarse la solicitud. Ahora menciona también las reseñas.
- **Archivos:** `docs/CHANGELOG.md`, `src/features/profile/ProfileSettings.tsx`.

## 2026-12-24 — Nombre visible con mayúsculas y espacios, también en carpetas compartidas

- **Bloque:** Supabase, Ajustes, Carpetas, Mercado (reseñas), legal, docs.
- **Resumen:** `Nombre visible` acepta de 2 a 30 caracteres con mayúsculas, espacios y acentos (`JDC Fleet`) y puede repetirse entre cuentas. Se guarda en `profiles.display_name` (`032`); `username` no cambia. Una carpeta compartida muestra `Carpeta de …` si su dueño guardó un nombre; el de Google nunca se publica. Las reseñas usan el mismo nombre. Dejar el campo vacío lo quita. La migración `032` va antes de publicar.
- **Archivos:** `docs/CHANGELOG.md`, `docs/DB_SCHEMA.md`, `src/App.tsx`, `src/features/binders/PublicBinder.tsx`, `src/features/legal/PrivacyPage.tsx`, `src/features/market/StoreReviews.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/features/profile/ProfileSettings.tsx`, `src/lib/displayName.ts`, `src/lib/displayName.test.ts`, `src/services/binders.ts`, `src/services/profile.ts`, `src/services/reviews.ts`, `supabase/migrations/032_display_name.sql`.

## 2026-12-24 — Perfil, PRO y Ajustes a dos columnas, y acceso directo a Mi tienda

- **Bloque:** navegación, Perfil, PRO, Ajustes, administración, Carpetas, docs.
- **Resumen:** Los vendedores verificados tienen `Mi tienda` en la barra superior desde 1280 px y, en cualquier tamaño, en el menú de la cuenta; la pestaña `Vendedor` se llama igual para ellos. `Resumen` usa dos columnas en escritorio, con acceso a Watchlist y un bloque de accesos rápidos (intercambios, escáner, tienda y su página pública). `PRO` compara Gratis y PRO en una tabla; al lado van las preguntas frecuentes o, con PRO activo, el estado de la suscripción y el CSV. Al volver de un pago confirmado aparece un aviso de bienvenida. `Ajustes` y `Cuentas PRO` también usan dos columnas, y las secciones de administración quedan bajo una sola pestaña `Admin`. `Nombre de usuario` pasa a `Nombre visible`: el encabezado y el menú de la cuenta muestran el nombre guardado en `profiles.username` y, si está vacío, el de Google. El formato del nombre no cambia.
- **Archivos:** `docs/CHANGELOG.md`, `src/App.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/profile/DeleteAccount.tsx`, `src/features/profile/ProAdmin.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/features/profile/ProfileSettings.tsx`, `src/features/profile/ProfileSummary.tsx`, `src/features/profile/index.ts`, `src/features/subscription/SubscriptionPanel.tsx`, `src/services/profile.ts`.

## 2026-12-24 — Escáner: 10 lecturas al día gratis, 50 con PRO

- **Bloque:** Escáner, Perfil, Edge Functions, docs.
- **Resumen:** La cuenta gratuita baja de 40 a 10 lecturas al día; PRO sigue en 50. `scan-card` aplica ese tope por cuenta y, aparte, el tope global que se edita en Admin → Estadísticas (`app_settings`). La pantalla de entrada del escáner toma el número de la misma constante que `Mi perfil → PRO`.
- **Archivos:** `docs/CHANGELOG.md`, `docs/DB_SCHEMA.md`, `docs/ROADMAP.md`, `src/features/scanner/ScannerGate.tsx`, `src/services/subscription.ts`, `supabase/functions/scan-card/index.ts`.

## 2026-12-23 — Kardexia PRO: suscripción única con Stripe Billing

- **Bloque:** cobros, Supabase, Edge Functions, Perfil, Carpetas, Escáner, legal, docs.
- **Resumen:** `Mi perfil → PRO` vende una sola suscripción de $79 MXN al mes con Stripe Checkout; tarjeta, recibos y cancelación van en el portal de Stripe. PRO quita el tope de carpetas, sube a 50 escaneos al día (40 gratis), 100 consultas de gradeadas al día (30 gratis) y 100 publicaciones activas (15 gratis), y descarga el inventario en CSV. `stripe-webhook` comprueba la firma y vuelve a leer la suscripción en Stripe, así que no importan avisos repetidos ni en desorden. Un reembolso total o una disputa quitan PRO, guardan el motivo y cancelan la suscripción. `Mi perfil → Cuentas PRO` (administradores) busca por correo y da, extiende o quita PRO hasta una fecha, sin tocar Stripe. Mientras `VITE_PRO_PUBLIC` no sea `true` la compra solo la ven administradores, y con claves de prueba `billing-checkout` rechaza a los demás. Los topes los aplican la base y las funciones, no la pantalla. Eliminar la cuenta cancela primero la suscripción; si Stripe no responde, no se borra nada. La migración `031` va antes de desplegar las funciones.
- **Archivos:** `.env.example`, `docs/CHANGELOG.md`, `docs/DB_SCHEMA.md`, `docs/ROADMAP.md`, `src/features/binders/AddToBinderDialog.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/CreateBinderModal.tsx`, `src/features/legal/PrivacyPage.tsx`, `src/features/legal/TermsPage.tsx`, `src/features/profile/DeleteAccount.tsx`, `src/features/profile/ProAdmin.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/features/profile/SellerPanel.tsx`, `src/features/subscription/*`, `src/services/proAdmin.ts`, `src/services/subscription.ts`, `src/vite-env.d.ts`, `supabase/config.toml`, `supabase/functions/_shared/billing.test.ts`, `supabase/functions/_shared/billing.ts`, `supabase/functions/_shared/guard.ts`, `supabase/functions/_shared/stripe.ts`, `supabase/functions/billing-checkout/index.ts`, `supabase/functions/billing-portal/index.ts`, `supabase/functions/delete-account/index.ts`, `supabase/functions/graded-prices/index.ts`, `supabase/functions/scan-card/index.ts`, `supabase/functions/stripe-webhook/index.ts`, `supabase/migrations/031_subscriptions.sql`, `vitest.config.ts`.

## 2026-12-23 — Gráficas en Estadísticas, tope de IA editable y avisos como posts

- **Bloque:** Perfil (administración), navegación, Escáner, Service Worker, Supabase, docs.
- **Resumen:** `Estadísticas` suma tres gráficas por día en SVG propio, sin dependencias: usuarios nuevos, Mercado (vistas y clics, cada uno con su escala) y consumo de IA frente al tope. Leen el dato con el cursor, el dedo o las flechas, y cada una trae su tabla en `Ver datos`. `IA hoy` muestra el tope real y `Editar tope` lo cambia de 100 a 100,000; `scan-card` lo lee de `app_settings` en cada escaneo, con la variable de entorno o 1000 como respaldo. Tocar un aviso en la campana abre el post completo con portada, subtítulos, viñetas y botón, y lo marca como leído; el texto se convierte en JSX y nunca se interpreta como HTML. `/novedades` lista los anuncios vigentes y pide sesión, porque la base no los da sin ella. El editor suma resumen, portada (WebP 1200 × 630), texto del botón y mensajes de hasta 5000 caracteres. El Service Worker ya no deja `no-response` sin atrapar en las listas de expansiones ni en las rutas que solo usan la red. Migración `030`.
- **Archivos:** `docs/CHANGELOG.md`, `docs/DB_SCHEMA.md`, `docs/DESIGN.md`, `src/App.tsx`, `src/features/notifications/NewsGate.tsx`, `src/features/notifications/NewsPanel.tsx`, `src/features/notifications/NotificationBell.tsx`, `src/features/notifications/PostBody.tsx`, `src/features/notifications/PostModal.tsx`, `src/features/notifications/feed.ts`, `src/features/notifications/index.ts`, `src/features/notifications/labels.ts`, `src/features/notifications/postFormat.test.ts`, `src/features/notifications/postFormat.ts`, `src/features/profile/AnnouncementsAdmin.tsx`, `src/features/profile/DailyChart.tsx`, `src/features/profile/StatsAdmin.tsx`, `src/features/sets/expansionRoute.ts`, `src/index.css`, `src/lib/dailySeries.test.ts`, `src/lib/dailySeries.ts`, `src/lib/imageCompression.ts`, `src/lib/trustedAvatar.ts`, `src/services/adminStats.ts`, `src/services/notifications.ts`, `supabase/functions/_shared/guard.test.ts`, `supabase/functions/_shared/guard.ts`, `supabase/functions/scan-card/index.ts`, `supabase/migrations/030_admin_charts_and_rich_announcements.sql`, `vite.config.ts`.

## 2026-12-23 — Sprint 2B: banner y logo de tienda, estadísticas de administración, campana de avisos y fix de Workbox

- **Bloque:** Tienda, Mercado, Perfil, navegación, Service Worker, Supabase, Vercel, legal, docs.
- **Resumen:** Las tiendas verificadas suben logo (400 × 400) y banner (1200 × 400) en `Mi perfil → Vendedor`; se ven en `/tienda/:slug`, en Mercado y en la vista previa al compartir, y no tocan la foto personal. Sin logo se usa la foto de perfil. `Mi perfil` suma para administradores `Estadísticas` (7, 30 o 90 días, con tabla por tienda) y `Avisos`, para publicar o desactivar anuncios y notas de versión. La campana del encabezado, solo con sesión, junta anuncios y avisos personales, cuenta los no leídos, marca todo como leído y abre rutas internas; revisar una solicitud de vendedor genera su aviso. Con sesión, en pantallas chicas el cambio de tema pasa al menú de cuenta. El encabezado sin sesión ya no se corta a 1024 px. El Service Worker respeta el modo de cada petición a `assets.tcgdex.net`, solo guarda respuestas legibles y un 404 ya no deja `no-response` sin atrapar; `tcgplayer-cdn` y las rutas de `tcgcsv.com` y `pokemontcg.io` salen de él. Vercel Web Analytics cuenta visitas sin parámetros de la URL ni identificadores de carpetas compartidas; `vercel.json` deja pasar `/_vercel/`. Migración `029`; `delete-account` también vacía `store-branding`.
- **Archivos:** `api/og-store.ts`, `docs/DB_SCHEMA.md`, `docs/ROADMAP.md`, `package-lock.json`, `package.json`, `src/App.tsx`, `src/features/legal/PrivacyPage.tsx`, `src/features/market/SellerBlock.tsx`, `src/features/market/StoreBadge.tsx`, `src/features/notifications/NotificationBell.tsx`, `src/features/notifications/feed.test.ts`, `src/features/notifications/feed.ts`, `src/features/notifications/index.ts`, `src/features/notifications/labels.ts`, `src/features/profile/AnnouncementsAdmin.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/features/profile/SellerPanel.tsx`, `src/features/profile/SellerSection.tsx`, `src/features/profile/StatsAdmin.tsx`, `src/features/profile/StoreBranding.tsx`, `src/features/store/StorePage.tsx`, `src/lib/imageCompression.ts`, `src/lib/internalPath.ts`, `src/lib/storeImages.test.ts`, `src/lib/theme.ts`, `src/lib/trustedAvatar.ts`, `src/lib/webAnalytics.ts`, `src/services/adminStats.ts`, `src/services/market.ts`, `src/services/notifications.ts`, `src/services/profile.ts`, `src/services/storeBranding.ts`, `src/services/stores.ts`, `supabase/functions/delete-account/account.test.ts`, `supabase/functions/delete-account/account.ts`, `supabase/migrations/029_sprint_2b.sql`, `vercel.json`, `vite.config.ts`, `vitest.config.ts`, `docs/CHANGELOG.md`.

## 2026-12-23 — Sprint 2A: Watchlist, ubicación y entregas en Mercado y métricas para vendedores

- **Bloque:** Carpetas, Mercado, Tienda, Perfil, Supabase, docs.
- **Resumen:** `/carpetas` suma la pestaña `Watchlist` con precio de referencia, cambio a 30 días y el aviso `Disponible en Mercado` con el precio más bajo, que abre Mercado filtrado en esa carta; no cuenta las publicaciones propias. Los precios se leen igual que en las carpetas: el navegador no escribe el caché. Cada publicación tiene su estado, ciudad y entregas (personal, envío nacional, recoger en tienda; al menos una), precargados de la tienda. `Cartas`, `Producto Cerrado` y `/tienda/:slug` filtran por entrega y, si hay más de un estado, por ubicación en la tienda; las ofertas del radar no tienen ubicación y cuentan solo como envío nacional. Editar los datos de la tienda mueve solo las publicaciones que usaban su ubicación. Abrir una ficha y tocar WhatsApp o el enlace suma una vez por publicación y sesión del navegador; el dueño no cuenta. El panel de vendedor muestra los últimos 30 días y las vistas y clics de cada publicación. La migración `028` se aplica antes de publicar esta versión.
- **Archivos:** `docs/CHANGELOG.md`, `docs/DB_SCHEMA.md`, `docs/ROADMAP.md`, `src/components/LocationFields.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/WatchlistPanel.tsx`, `src/features/binders/priceReads.test.ts`, `src/features/binders/useWatchlist.ts`, `src/features/binders/watchlistCards.ts`, `src/features/market/ActionLink.tsx`, `src/features/market/DeliveryChips.tsx`, `src/features/market/ListingCard.tsx`, `src/features/market/ListingDetailModal.tsx`, `src/features/market/MarketPanel.tsx`, `src/features/market/PlaceFilters.tsx`, `src/features/market/ProductForm.tsx`, `src/features/market/SealedCard.tsx`, `src/features/market/SealedRadarPanel.tsx`, `src/features/market/SellerBlock.tsx`, `src/features/market/listingContact.ts`, `src/features/market/listingDraft.ts`, `src/features/market/listingFilters.test.ts`, `src/features/market/listingFilters.ts`, `src/features/market/listingStats.test.ts`, `src/features/profile/SellerPanel.tsx`, `src/features/profile/SellerSection.tsx`, `src/features/store/StorePage.tsx`, `src/services/listingStats.ts`, `src/services/market.ts`, `src/services/priceHistory.ts`, `src/services/watchlist.ts`, `supabase/migrations/028_market_growth_and_stats.sql`, `vitest.config.ts`.

## 2026-12-23 — Acceso en Carpetas y Cambios, carpeta al día tras un cambio y CSP activa

- **Bloque:** Carpetas, Cambios, Mercado, ficha de carta, seguridad, docs.
- **Resumen:** `/carpetas` y `/cambios` piden iniciar sesión con la misma pantalla que `/mercado` (`AccessGate`) y, sin ella, no consultan Supabase. Ya no se arman cambios ni borradores anónimos: `Agregar a intercambio` abre el acceso y `tradeDrafts` deja de guardar en el navegador; lo que hubiera en `app-tcg.trade-drafts.v1` no se borra, pero ya no se muestra. `/c/:slug` y `/tienda/:slug` siguen públicas. Al entrar con Google o correo se vuelve a la sección que se intentó abrir. Cerrar un cambio que actualiza una carpeta recarga las carpetas, así que las cantidades y los resúmenes salen al día sin recargar la página. La CSP pasa de `Report-Only` a obligatoria. Comprobado en la base: `anon` no tiene permisos sobre `trades`, `trade_items` ni `trade_drafts`; no hay migración.
- **Archivos:** `src/components/AccessGate.tsx`, `src/features/binders/BindersGate.tsx`, `src/features/trade/TradeGate.tsx`, `src/features/market/MarketGate.tsx`, `src/App.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/activeBinder.test.ts`, `src/features/binders/index.ts`, `src/features/search/CardSheet.tsx`, `src/features/trade/TradeDrafts.tsx`, `src/features/trade/TradePanel.tsx`, `src/features/trade/TradeSources.tsx`, `src/features/trade/index.ts`, `src/lib/authSession.test.ts`, `src/services/tradeDrafts.ts`, `vercel.json`, `docs/ROADMAP.md`, `docs/CHANGELOG.md`.

## 2026-12-23 — Ola 2 de la auditoría: candado de lectura, cambios en una transacción y PKCE

- **Bloque:** seguridad, Supabase, Edge Functions, Cambios, Carpetas, Escáner, Mercado, Perfil, acceso, CI, docs.
- **Resumen:** La `027` cierra la escritura de precios desde el navegador y la lectura directa sin sesión de publicaciones, carpetas y tiendas. Cerrar un cambio usa `complete_trade`: guarda el historial y ajusta la carpeta, todo o nada, y reintentar no duplica. Revisar una solicitud de vendedor se rechaza si la persona la reenvió mientras tanto. La foto de perfil solo puede ser la propia o la de Google. `supabase/config.toml` versiona `verify_jwt` de las nueve funciones; `watch-sealed-product` y `check-sealed-deals` comprueban al administrador con Auth e `is_admin()`, sin listas de correos, y la app también. `watch-sealed-product` guarda `fulfillment_type`, exige enlaces `https://` y manda `event: 'new'` a Telegram; la casilla de aviso sigue retirada de la pantalla. Los errores ya no muestran detalles de la base. `snapshot-prices` y `notify-sealed-telegram` quedan sin CORS; `check-sealed-deals` lo limita a la app, porque la llama el botón de administrador. El escáner saca del lote cada carta en cuanto se guarda, pone JP al elegir una carta japonesa y conserva el lote 30 minutos si hay que iniciar sesión. En Carpetas, elegir varias rápido muestra la última, un guardado fallido solo revierte su fila y un error de red ya no crea otra `Principal`. Carpetas e historial se leen completos aunque pasen de 1,000 filas, JP usa el precio base y ES-LATAM conserva `cm_eur` al recalcular. Entrar con Google usa PKCE y regresa a la misma pantalla. Cerrar sesión borra el borrador de cambio, las notas y las búsquedas, también en otras pestañas. `vercel.json` suma cabeceras de seguridad y una CSP que solo reporta en la consola. El cron de precios fija las acciones por SHA, con permisos mínimos y tiempos límite.
- **Archivos:** `.env.example`, `.github/workflows/daily-price-snapshot.yml`, `.gitignore`, `docs/CHANGELOG.md`, `docs/DB_SCHEMA.md`, `scripts/daily-price-snapshot.ts`, `scripts/verify-supabase.ts`, `src/App.tsx`, `src/components/AuthModal.tsx`, `src/context/TradeContext.tsx`, `src/context/activeBinder.tsx`, `src/features/binders/ActiveBinderBar.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/activeBinder.test.ts`, `src/features/binders/binderPricing.ts`, `src/features/binders/priceReads.test.ts`, `src/features/market/SealedRadarPanel.tsx`, `src/features/profile/ApplicationsAdmin.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/scanBatch.test.ts`, `src/features/scanner/scanBatch.ts`, `src/features/trade/TradePanel.tsx`, `src/lib/admin.ts`, `src/lib/authReturn.ts`, `src/lib/authSession.test.ts`, `src/lib/personalData.ts`, `src/lib/readAllRows.ts`, `src/lib/storage.ts`, `src/lib/supabase.ts`, `src/lib/trustedAvatar.ts`, `src/main.tsx`, `src/services/binders.ts`, `src/services/market.ts`, `src/services/mediaStorage.ts`, `src/services/priceHistory.ts`, `src/services/profile.ts`, `src/services/sealed.ts`, `src/services/stores.ts`, `src/services/trades.ts`, `src/vite-env.d.ts`, `supabase/config.toml`, `supabase/functions/_shared/guard.test.ts`, `supabase/functions/_shared/guard.ts`, `supabase/functions/check-sealed-deals/index.ts`, `supabase/functions/notify-sealed-telegram/index.ts`, `supabase/functions/snapshot-prices/index.ts`, `supabase/functions/watch-sealed-product/index.ts`, `supabase/migrations/027_security_wave2.sql`, `vercel.json`.

## 2026-12-23 — Ola 1 de la auditoría: precios desde el servidor, carpetas privadas y límites de uso

- **Bloque:** seguridad, Supabase, Edge Functions, Carpetas, Tienda, Escáner, ficha de carta, legal, docs.
- **Resumen:** El navegador ya no escribe `card_prices_cache` ni `card_price_history`: manda los ids a la Edge Function nueva `refresh-prices`, que lee TCGdex y TCGCSV y guarda. `graded-prices` y `scan-card` exigen sesión; la primera identifica la carta por su id en el servidor y permite 30 consultas nuevas al día, y la segunda rechaza cuerpos demasiado grandes antes de leerlos y tiene un tope global diario de llamadas a Gemini. Las tres terminan de recibir el cuerpo antes de contestar, porque Supabase dejaba colgada una foto grande rechazada. Sin sesión, el escáner y el precio por grado invitan a entrar. Las carpetas nacen privadas y dentro de cada una se elige `Privada` o `Pública (compartible)`, con aviso antes de compartir; las que ya eran públicas no cambian. `/c/:slug` y `/tienda/:slug` leen de `get_public_binder` y `get_store_listings`, sin precio pagado ni certificado. Una publicación no puede usar la carta de una carpeta ajena. Las cartas japonesas conservan su idioma y su precio base en las carpetas, y sumar copias ya no crea otra fila. El correo de soporte en Términos es `soporte@kardexia.app`. La migración `026` ya está aplicada y no revoca permisos; el candado final va en la `027`.
- **Archivos:** `src/features/binders/BinderVisibility.tsx`, `src/features/binders/japaneseCards.test.ts`, `src/features/scanner/ScannerGate.tsx`, `src/lib/cardIdentity.ts`, `src/services/refreshPrices.ts`, `src/services/setMarket.ts`, `supabase/functions/_shared/cardSource.ts`, `supabase/functions/_shared/guard.test.ts`, `supabase/functions/_shared/guard.ts`, `supabase/functions/refresh-prices/index.ts`, `supabase/functions/refresh-prices/prices.test.ts`, `supabase/functions/refresh-prices/prices.ts`, `supabase/migrations/026_security_wave1.sql`, `docs/DB_SCHEMA.md`, `src/App.tsx`, `src/components/CopyLinkButton.tsx`, `src/context/activeBinder.tsx`, `src/engine/priceEngine.ts`, `src/features/binders/BinderBody.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/CreateBinderModal.tsx`, `src/features/binders/PublicBinder.tsx`, `src/features/binders/binderCatalog.ts`, `src/features/binders/binderFromSet.ts`, `src/features/binders/binderPricing.ts`, `src/features/binders/useBinderQuotes.ts`, `src/features/legal/TermsPage.tsx`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/index.ts`, `src/features/search/CardSheet.tsx`, `src/features/search/ExploreGrid.tsx`, `src/features/store/StorePage.tsx`, `src/features/trade/tradeImages.ts`, `src/lib/cardLanguage.ts`, `src/lib/currency.ts`, `src/services/binders.ts`, `src/services/gradedPrices.ts`, `src/services/market.ts`, `src/services/sets.ts`, `src/services/tcgdex.ts`, `supabase/functions/delete-account/account.test.ts`, `supabase/functions/delete-account/account.ts`, `supabase/functions/graded-prices/index.ts`, `supabase/functions/scan-card/index.ts`, `tsconfig.json`, `vitest.config.ts`, `docs/CHANGELOG.md`.

## 2026-12-23 — Cierre de producción: acceso a Mercado, eliminar cuenta y dominio configurable

- **Bloque:** Mercado, Perfil, acceso, Supabase, build, legal, docs.
- **Resumen:** `/mercado` pide iniciar sesión y, sin ella, no consulta publicaciones ni producto cerrado; `/tienda/:slug` sigue pública. `Mi perfil → Ajustes → Eliminar cuenta` borra la cuenta, sus datos y sus archivos con la Edge Function `delete-account` (desplegada, `verify_jwt: true`), tras escribir `ELIMINAR`; después limpia el navegador y vuelve a Explorar con un aviso. `AuthModal` muestra solo correo y Google: Apple queda listo para activarse y Microsoft se retira. Los enlaces compartidos, el QR del PDF y las vistas previas salen de `VITE_PUBLIC_APP_URL` o, si falta, del sitio abierto y del dominio de producción de Vercel; el QR apuntaba a `kardexia.app`, que todavía no existe. Un error inesperado muestra una pantalla con `Recargar Kardexia`, y se reporta a Sentry sin SDK solo si existe `VITE_SENTRY_DSN`. La migración `025` exime a los administradores del tope de 15 publicaciones; ya está aplicada en Supabase.
- **Archivos:** `supabase/functions/delete-account/index.ts`, `supabase/functions/delete-account/account.ts`, `supabase/functions/delete-account/account.test.ts`, `supabase/migrations/025_admin_listing_cap.sql`, `src/features/market/MarketGate.tsx`, `src/features/market/index.ts`, `src/features/profile/DeleteAccount.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/features/profile/SellerPanel.tsx`, `src/services/account.ts`, `src/services/binders.ts`, `src/components/AuthModal.tsx`, `src/components/ErrorBoundary.tsx`, `src/lib/errorReport.ts`, `src/lib/publicUrl.ts`, `src/lib/storePath.ts`, `src/features/sets/checklistPdf.ts`, `src/features/legal/PrivacyPage.tsx`, `src/features/legal/TermsPage.tsx`, `src/features/legal/LegalLayout.tsx`, `src/App.tsx`, `src/main.tsx`, `src/vite-env.d.ts`, `api/og-store.ts`, `index.html`, `vite.config.ts`, `.env.example`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-23 — Cartas a la par de Producto Cerrado, hover en Vendedor y conteos en Tienda

- **Bloque:** Mercado, Tienda, Perfil, docs.
- **Resumen:** Las tarjetas de cartas, en `Mercado → Cartas` y en `/tienda/:slug`, llevan al pie `Contactar por WhatsApp` o `Ir al enlace ↗`; el resto de la tarjeta sigue abriendo la ficha y el nombre, la tienda. `Cartas` filtra en vivo por nombre, expansión, tienda, número, idioma y calificación, y suma el filtro `Todas las tiendas`. Se quita el botón `Buscar`, que ya no hacía falta; la búsqueda ocurre en el navegador sobre un máximo de 500 publicaciones. `PSA 10` se busca junto, para no mezclarlo con un PSA 9 cuyo número lleve un 10. En el panel de vendedor cada fila se resalta al pasar el cursor, `Eliminar` avisa en rojo y los botones bloqueados no reaccionan. `FilterSelect` deja la apariencia nativa del navegador para centrar el texto, y las pestañas de la tienda muestran su conteo.
- **Archivos:** `src/features/market/ActionLink.tsx`, `src/features/market/storeOptions.ts`, `src/features/market/MarketPanel.tsx`, `src/features/market/ListingCard.tsx`, `src/features/market/SealedCard.tsx`, `src/features/market/SealedRadarPanel.tsx`, `src/features/market/listingContact.ts`, `src/features/store/StorePage.tsx`, `src/features/profile/SellerPanel.tsx`, `src/components/FilterSelect.tsx`, `src/services/market.ts`, `src/lib/searchText.ts`, `src/lib/marketText.test.ts`, `src/lib/formStyles.ts`, `docs/CHANGELOG.md`.

## 2026-12-23 — Buscador y tiendas en Producto Cerrado, tope visible y ajustes de Tienda y Vendedor

- **Bloque:** Mercado, Tienda, Perfil, tema, radar de Amazon, docs.
- **Resumen:** `Producto Cerrado` suma un buscador por título, expansión, tipo, idioma y tienda, y el filtro `Todas las tiendas`, con las fuentes que tienen ofertas en ese momento. El buscador de `/tienda/:slug` también encuentra por idioma, descripción, condición, certificadora y calificación; `EN` y `JP` se comparan con el idioma de la publicación, no con letras sueltas del título. Con 15 publicaciones activas, el panel de vendedor avisa y deshabilita `+ Nuevo producto` y `Duplicar`, salvo al administrador; la validación de la base no cambia y sigue aplicando a todas las cuentas. `Pokemon Card 151` conserva su nombre completo en la app y en el radar. La cantidad de sobres se autocompleta solo si está vacía o no se ha editado. Las miniaturas de sellado en el panel se ven completas, las imágenes de las tarjetas llevan el título en `alt` y el cambio de tema se aplica de golpe, sin transiciones desfasadas.
- **Archivos:** `src/lib/searchText.ts`, `src/lib/marketText.test.ts`, `src/lib/sealedTitle.ts`, `src/features/market/SealedRadarPanel.tsx`, `src/features/market/SealedCard.tsx`, `src/features/market/ListingCard.tsx`, `src/features/market/ProductForm.tsx`, `src/features/store/StorePage.tsx`, `src/features/profile/SellerPanel.tsx`, `src/features/profile/SellerSection.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/App.tsx`, `src/index.css`, `scripts/amazon_radar.py`, `docs/CHANGELOG.md`.

## 2026-12-23 — El snapshot diario de precios ya no depende del cliente web

- **Bloque:** scripts, motor de precios, build, docs.
- **Resumen:** `Daily price snapshot` fallaba desde el 22-dic con `Falta VITE_SUPABASE_URL`. El commit `4d80e14` hizo que `priceEngine.ts` importara `services/fx.ts`, que por `fetchWithTimeout.ts` cargaba `src/lib/supabase.ts`. Las monedas y conversiones pasan a `src/lib/currency.ts`, sin red ni Supabase, e `invokeFunction` a su propio archivo, así que `fetchWithTimeout.ts` tampoco carga ya el cliente. `npm run build` corre `check:scripts`: arranca el snapshot sin variables `VITE_*` y falla si algún import vuelve a llegar al cliente web. El script suma `--dry-run`, que calcula todo sin guardar. El workflow no cambia ni necesita secretos nuevos.
- **Archivos:** `src/lib/currency.ts`, `src/lib/invokeFunction.ts`, `src/lib/fetchWithTimeout.ts`, `src/services/fx.ts`, `src/engine/priceEngine.ts`, `src/services/gradedPrices.ts`, `src/services/sealed.ts`, `src/services/sets.ts`, `src/services/tcgdex.ts`, `scripts/daily-price-snapshot.ts`, `scripts/check-server-scripts.mjs`, `package.json`, `docs/CHANGELOG.md`.

## 2026-12-23 — Correcciones de Explorar, Expansiones, PDF, Tienda, Perfil y radar

- **Bloque:** Explorar, Expansiones, Checklist PDF, Tienda, Perfil, radar de Amazon, Supabase, docs.
- **Resumen:** Explorar oculta números de relleno (`NA`, `NA/NA`), la variación de precio usa los colores de `DESIGN.md` con más tamaño y separación, y el selector de carpeta es más ancho y muestra el nombre completo al pasar el cursor. En Expansiones la fecha tiene su propia fila sobre el logo, los títulos usan hasta 2 líneas y en Master Set la variante va en una etiqueta neutra. Las rarezas salen en español en ES-LATAM y el filtro ya no repite la misma en dos idiomas. El checklist PDF muestra la fecha de lanzamiento y, aparte, `Actualizado`; cada casilla lleva el precio de su variante y el modal dice `Hasta 20 cartas por hoja`. `/tienda/:slug` ya abría bien, incluso sin publicaciones: el paso a Explorar venía de la versión guardada por el Service Worker anterior, corregido en `2ce2f41`; se agrega `Reintentar` si falla la conexión. Perfil → Resumen tiene skeleton. El radar retira una oferta guardada cuando su precio sale del rango por sobre, aplica el techo también a lo que ya no aparece en la búsqueda y marca `(en inglés)` la parte en inglés de un combo de dos idiomas. Suma lanzador sin ventana con log rotado. La migración `024` amplía la caducidad a 36 h (`hot`) y 72 h (`normal`) y no caduca nada si la fuente no se ha escaneado en 3 h; ya está aplicada en Supabase.
- **Archivos:** `src/lib/rarity.ts`, `src/lib/collectorNumber.ts`, `src/lib/cardLabels.test.ts`, `src/features/search/*`, `src/features/sets/*`, `src/features/binders/ActiveBinderBar.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/features/store/StorePage.tsx`, `scripts/amazon_radar.py`, `scripts/run_amazon_radar_hidden.vbs`, `scripts/README-radar.md`, `supabase/migrations/024_sealed_expiration_tolerance.sql`, `.gitignore`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-23 — El JavaScript público ya no incluye datos del commit

- **Bloque:** Supabase (cliente), docs.
- **Resumen:** `src/lib/supabase.ts` leía las variables con un nombre dinámico y Vite copiaba todas las `VITE_*` al bundle, entre ellas el autor y el mensaje del commit y los identificadores del proyecto en Vercel. Ahora nombra cada variable y solo entran las que la app usa.
- **Archivos:** `src/lib/supabase.ts`, `docs/CHANGELOG.md`.

## 2026-12-23 — Fechas de expansiones sin depender de api.pokemontcg.io

- **Bloque:** Expansiones, scripts, docs.
- **Resumen:** El navegador pedía a `api.pokemontcg.io` las fechas de lanzamiento y un logo de respaldo. Esa API falla seguido con 500 o 502 (este último sale en consola como error CORS) y entonces las expansiones quedaban sin fecha. Ahora las fechas salen de `src/data/setReleaseDates.ts`, generado desde TCGdex: 208 de 208 expansiones, 33 de ellas antes sin fecha. En 20 la fecha cambia porque ambas fuentes difieren; ahora coincide con la del detalle. Una expansión que aún no esté en el archivo pide su fecha a TCGdex sin frenar el catálogo. El logo de respaldo se quita: las 7 expansiones que lo tenían ya cargan el suyo en local o de TCGdex. `node scripts/update-set-dates.mjs` actualiza el archivo.
- **Archivos:** `src/data/setReleaseDates.ts`, `src/services/sets.ts`, `scripts/update-set-dates.mjs`, `docs/CHANGELOG.md`.

## 2026-12-23 — Imágenes más rápidas y menú de cuenta limpio

- **Bloque:** Expansiones, Explorar, PWA, Vercel, Perfil, docs.
- **Resumen:** Expansiones descargaba todos los logos de golpe (224 imágenes, 23.5 MB) y probaba unas 280 rutas que fallaban. Los logos de `public/logos/` pasan de PNG a WebP de hasta 640×320 (21.4 MB a 1.4 MB) y el ícono del header usa `kardexia-mark.webp` (2 KB en vez de 735 KB). Solo se piden logos que el catálogo declara, las primeras imágenes visibles tienen prioridad y el resto carga al acercarse. Los grids usan la miniatura `_200w` de TCGplayer; la ficha sigue en alta. El Service Worker guarda cartas y logos con CORS (800 y 250 entradas, 30 días) y las listas de expansiones; el HTML y `version.json` siguen saliendo de la red. El catálogo ya no espera las fechas de `api.pokemontcg.io`. Una imagen que no existe se recuerda durante la sesión y las tarjetas ya no recrean su `<img>`. El menú del avatar queda con `Mi perfil` y `Cerrar sesión`; `País` vive en `Mi perfil → Ajustes`. Se quita `Actualizar datos` de toda la app: solo recargaba la página.
- **Archivos:** `public/logos/*.webp`, `public/brand/kardexia-mark.webp`, `index.html`, `vite.config.ts`, `vercel.json`, `src/services/sets.ts`, `src/services/tcgdex.ts`, `src/data/localLogoFiles.ts`, `src/lib/cardImages.ts`, `src/lib/brokenImages.ts`, `src/lib/appCache.ts`, `src/features/search/CardImage.tsx`, `src/features/search/ExploreGrid.tsx`, `src/features/sets/SetLogo.tsx`, `src/features/sets/SetExplorer.tsx`, `src/features/sets/SetDetailView.tsx`, `src/features/sets/checklistPdf.ts`, `src/components/KardexiaLogo.tsx`, `src/App.tsx`, `src/features/profile/ProfilePanel.tsx`, `scripts/check-missing-logos.mjs`, `docs/CHANGELOG.md`.

## 2026-12-23 — Variantes con su propio precio y Master Set

- **Bloque:** Explorar, Expansiones, Carpetas, Cambios, Mercado, Escanear, PDF, Edge Function, docs.
- **Resumen:** Cada carta ofrece solo las variantes que trae la fuente (`Normal`, `Holo`, `Reverse Holo`, `Ilimitada`, `Shadowless`, `1ª Edición` y sus versiones Holo), cada una con su precio; si no tiene, dice `Sin precio` y ya no hereda el de otra. Explorar y Expansiones siguen con una tarjeta por carta e indican la variante cuando no es Normal. Ficha, Carpetas, Cambios y Publicar en Mercado tienen selector de variante. Carpetas cuenta cada variante por separado. Expansiones suma `Ver variantes (Master Set)`, apagado por defecto y recordado en el dispositivo. El checklist PDF respeta la vista elegida, y el resumen y PNG de Cambios ponen la variante junto al nombre y parten los renglones largos. Una copia guardada como `normal` en una carta sin versión Normal usa la variante principal. Sin migración: la columna `variant` ya existía. La Edge Function `tcgcsv-prices` (versión 21, desplegada) devuelve las variantes de toda la expansión.
- **Archivos:** `supabase/functions/tcgcsv-prices/*`, `src/services/cardVariants.ts`, `src/services/cardVariants.test.ts`, `src/services/variantPrices.ts`, `src/services/tcgdex.ts`, `src/services/sets.ts`, `src/services/priceHistory.ts`, `src/components/VariantPicker.tsx`, `src/context/TradeContext.tsx`, `src/context/activeBinder.tsx`, `src/features/search/*`, `src/features/sets/*`, `src/features/binders/*`, `src/features/trade/*`, `src/features/market/*`, `src/features/scanner/ScannerPanel.tsx`, `docs/CHANGELOG.md`.

## 2026-12-23 — La app ya no se queda en versiones viejas

- **Bloque:** PWA, Vercel, App, docs.
- **Resumen:** El Service Worker servía primero el `index.html` guardado, así que cada visita abría la versión anterior. Ahora el HTML siempre sale de la red y la copia guardada solo se usa sin conexión. Cada build publica `/version.json`; la app lo compara al abrir, al volver a la pestaña y cada 5 minutos. Si hay versión nueva recarga sola una vez, siempre que la persona no haya tocado nada; si ya la está usando, muestra `Nueva versión disponible · Actualizar`. `vercel.json` fija `Cache-Control` para todo el HTML y `version.json`, y `api/og-store.ts` guarda 60 segundos en el Edge solo las tarjetas completas.
- **Archivos:** `vite.config.ts`, `vercel.json`, `api/og-store.ts`, `src/lib/deployReload.ts`, `src/components/UpdateNotice.tsx`, `src/main.tsx`, `src/App.tsx`, `src/vite-env.d.ts`, `docs/CHANGELOG.md`.

## 2026-12-23 — Vista previa de cada tienda al compartir

- **Bloque:** Tienda, Vercel, marca, docs.
- **Resumen:** Al compartir `/tienda/:slug` en WhatsApp, Facebook, Telegram, X, Discord, Slack o LinkedIn, la tarjeta muestra el nombre, la ciudad y la descripción de la tienda. `vercel.json` manda solo a esos bots a `api/og-store.ts`, que devuelve el `index.html` publicado con otros meta tags a partir de `get_store`; los navegadores siguen recibiendo la app sin cambios. Si la tienda no existe o falla la consulta, sale la vista general. `index.html` suma meta tags Open Graph, así que los demás enlaces también tienen imagen. Imagen nueva de 1200×630.
- **Archivos:** `api/og-store.ts`, `vercel.json`, `index.html`, `public/brand/kardexia-og.png`, `docs/CHANGELOG.md`.

## 2026-12-22 — Página pública de tienda

- **Bloque:** Tienda, Mercado, Perfil, Legal, Supabase, docs.
- **Resumen:** Cada vendedor verificado tiene `/tienda/:slug`, visible sin sesión: datos, WhatsApp, redes, `Compartir tienda`, catálogo activo con pestañas y buscador, y reseñas. Usa las mismas tarjetas y ficha de Mercado. El Panel de Vendedor suma `Compartir tienda` y `Ver mi tienda`, y el nombre de la tienda en tarjetas y fichas lleva a su página. Mercado y el registro avisan `Disponible actualmente solo en México (MXN)`. El registro y el Aviso de Privacidad dicen qué datos son públicos.
- **Archivos:** `supabase/migrations/023_store_pages.sql`, `src/features/store/*`, `src/services/stores.ts`, `src/services/market.ts`, `src/services/profile.ts`, `src/lib/storePath.ts`, `src/components/CopyLinkButton.tsx`, `src/features/market/*`, `src/features/profile/SellerPanel.tsx`, `src/features/profile/SellerSection.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/features/legal/PrivacyPage.tsx`, `src/App.tsx`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-22 — Ficha de producto sellado y calificaciones de tienda

- **Bloque:** Mercado, Perfil, Legal, Supabase, docs.
- **Resumen:** El producto sellado suma el tipo `Mystery Box`, cantidad de sobres editable (con sugerencia por tipo), descripción y hasta 4 fotos opcionales. Las tarjetas de tiendas verificadas en Producto Cerrado abren una ficha con galería, datos, descripción y tienda; el botón del pie sigue siendo directo. Cada usuario puede calificar una tienda una vez, con comentario, y editar o borrar su reseña. La ficha de Cartas usa el mismo bloque de tienda. El Aviso de Privacidad menciona las reseñas.
- **Archivos:** `supabase/migrations/022_sealed_details_and_reviews.sql`, `src/services/market.ts`, `src/services/reviews.ts`, `src/lib/sealedPacks.ts`, `src/features/market/SellerBlock.tsx`, `src/features/market/ListingDetailModal.tsx`, `src/features/market/ProductForm.tsx`, `src/features/market/SealedRadarPanel.tsx`, `src/features/market/SealedTypeArt.tsx`, `src/features/market/listingDraft.ts`, `src/features/market/marketIntent.tsx`, `src/features/legal/PrivacyPage.tsx`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-22 — Panel de Vendedor, producto sellado de tiendas y solicitudes a dos columnas

- **Bloque:** Perfil, Mercado, Legal, Supabase, docs.
- **Resumen:** `Mi perfil → Vendedor` abre el panel de quien ya está verificado: activas, por vencer, pausadas o vencidas, y acciones para renovar, pausar, duplicar, editar y eliminar con sus fotos. `+ Nuevo producto` publica cartas (con catálogo, condición o gradeo y de 3 a 4 fotos) y producto sellado (foto opcional), con link de compra o WhatsApp verificado. Las publicaciones duran 14 días. Producto Cerrado suma lo sellado de vendedores verificados con el nombre de su tienda, cambia los chips por selectores y muestra `Preventa` como texto secundario. Las solicitudes usan dos columnas con fotos ampliables, y el admin las separa en Pendientes, Verificados y Rechazados. Se retiran la publicación de cambios y `Mis publicaciones` en Mercado, que pasa al panel. El Aviso de Privacidad dice qué datos se ven al publicar.
- **Archivos:** `supabase/migrations/021_seller_listings.sql`, `src/services/market.ts`, `src/services/mediaStorage.ts`, `src/services/profile.ts`, `src/lib/imageCompression.ts`, `src/lib/formStyles.ts`, `src/lib/whatsapp.ts`, `src/components/FilterSelect.tsx`, `src/components/PhotoLightbox.tsx`, `src/features/market/*`, `src/features/profile/*`, `src/features/legal/PrivacyPage.tsx`, `src/App.tsx`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-22 — Registro de vendedor por secciones y títulos claros en Producto Cerrado

- **Bloque:** Perfil, Mercado, scripts, docs.
- **Resumen:** El registro de vendedor se divide en tarjetas (`¿Cómo vendes?`, `Contacto y ubicación`, `Links`, `Fotos`, `Sobre ti`), con más contraste en los campos y selección solo con borde de acento. Estado y municipio son listas (32 estados, catálogo del INEGI cargado aparte) con opción `Otra`. Las fotos usan 4 espacios. Sin nombre configurado se muestra lo que va antes de la @. Producto Cerrado tiene botón centrado de ancho completo y hover en la tarjeta. El radar quita `Pokémon TCG/JCC` y pone la expansión al inicio del título; la app aplica lo mismo a lo ya guardado y oculta las expansiones que eran texto de búsqueda, resto de la primera versión del radar. `151 cartas` ya no cuenta como la expansión 151.
- **Archivos:** `src/features/profile/SellerSection.tsx`, `src/features/profile/ProfilePanel.tsx`, `src/features/profile/ApplicationsAdmin.tsx`, `src/data/mexicoStates.ts`, `src/data/mexicoMunicipalities.ts`, `src/lib/accountName.ts`, `src/lib/sealedTitle.ts`, `src/features/market/SealedRadarPanel.tsx`, `src/App.tsx`, `scripts/amazon_radar.py`, `docs/CHANGELOG.md`.

## 2026-12-22 — Historial de Cambios alineado a DESIGN.md

- **Bloque:** Cambios, docs.
- **Resumen:** El balance y cada intercambio usan la tarjeta neutra del resto de la app, sin cajas tintadas ni barra de proporción. El color queda solo en el monto y en un punto junto a `A tu favor`, `Trato justo` y `En tu contra`; `Diste → Recibiste` va en texto secundario. Las miniaturas sin imagen muestran un ícono de carta en lugar del nombre cortado (`compact` en `CardImage`). Los cálculos, `Compartir resumen` y `Exportar PNG` no cambian.
- **Archivos:** `src/features/trade/TradeHistory.tsx`, `src/features/search/CardImage.tsx`, `docs/CHANGELOG.md`.

## 2026-12-22 — Perfil y solicitudes de vendedor

- **Bloque:** Perfil, Mercado, Cambios, Legal, Supabase, docs.
- **Resumen:** Nueva pantalla `/perfil`, desde el menú de la cuenta: resumen de la colección (valor, cartas, gradeadas, intercambios, rendimiento y carpetas), registro como vendedor y ajustes. Quien está en `app_admins` ve además `Solicitudes`, donde aprueba, rechaza o quita la verificación, y un contador en su avatar. La solicitud pide tipo de vendedor, links, entregas y fotos de la tienda, que solo ven su dueño y los admins. La foto de perfil se puede cambiar. El Historial de Cambios muestra a color si cada trato quedó a favor o en contra y el balance total. El Aviso de Privacidad menciona los datos nuevos.
- **Archivos:** `src/features/profile/*`, `src/services/profile.ts`, `src/App.tsx`, `src/lib/imageCompression.ts`, `src/features/trade/TradeHistory.tsx`, `src/features/sets/expansionRoute.ts`, `src/features/market/marketIntent.tsx`, `src/features/market/MarketPanel.tsx`, `src/features/legal/PrivacyPage.tsx`, `src/features/legal/LegalLayout.tsx`, `supabase/migrations/020_seller_applications.sql`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-22 — Explorar más rápido, vendedores verificados y orden en Producto Cerrado

- **Bloque:** Explorar, Cambios, Mercado, scripts, Supabase, docs.
- **Resumen:** Explorar pinta primero las cartas de `card_prices_cache` y agrega el resto debajo; el lote queda en la sesión 30 minutos, las búsquedas en memoria y las imágenes cargan en diferido. La guía de Cambios explica la calculadora y conserva la de condición. Mercado abre en `Producto Cerrado` y `Cartas P2P` pasa a `Cartas`. Publicar cartas exige `is_verified_seller` o admin, también en RLS. Producto Cerrado suma orden (por defecto, mejor precio por sobre), enlace fijo al pie de la tarjeta y `HOT` solo hasta 110 MXN por sobre o resurtido reciente hasta 125.
- **Archivos:** `src/features/search/exploreCache.ts`, `src/features/search/SearchPanel.tsx`, `src/features/search/ExploreGrid.tsx`, `src/features/search/CardImage.tsx`, `src/features/search/CardGridSkeleton.tsx`, `src/features/search/CardSheet.tsx`, `src/services/sets.ts`, `src/components/ConditionGuideModal.tsx`, `src/features/trade/TradePanel.tsx`, `src/features/market/MarketPanel.tsx`, `src/features/market/marketIntent.tsx`, `src/features/market/SealedRadarPanel.tsx`, `src/features/binders/BinderBody.tsx`, `src/services/market.ts`, `src/services/sealed.ts`, `src/App.tsx`, `scripts/amazon_radar.py`, `supabase/migrations/019_verified_sellers_and_restock.sql`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-22 — Etiqueta de preventa y agotados fuera de la vista

- **Bloque:** Mercado, scripts, Supabase, docs.
- **Resumen:** El radar lee la fecha de salida de Amazon y la guarda en `release_date`; la tarjeta y Telegram muestran `Preventa` con la fecha hasta que llega. Una oferta sin precio principal en la búsqueda se retira en ese ciclo, y lo que deja de salir se confirma en su página de producto. Las tarjetas agotadas que ve el admin ya no tienen enlace. Los paquetes `A + B` suman sus sobres y `Caja de 36 Sobres` cuenta como `Booster Box`.
- **Archivos:** `supabase/migrations/018_sealed_release_date.sql`, `scripts/amazon_radar.py`, `src/services/sealed.ts`, `src/features/market/SealedRadarPanel.tsx`, `supabase/functions/notify-sealed-telegram/index.ts`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-22 — Radar sin sobres sueltos, alertas solo de Amazon MX y botón Limpiar

- **Bloque:** Cambios, Mercado, scripts, Supabase, docs.
- **Resumen:** Cambios suma `Limpiar`, que vacía cartas, efectivo y porcentajes. Producto Cerrado usa hasta 4 columnas, título a 2 líneas y `Ir al enlace ↗`. El radar descarta sobres sueltos, detecta JP y EN por el título, infiere la expansión del título (vacía si no la reconoce), limpia el relleno de Amazon y quita ofertas de terceros cuando Amazon MX vende el mismo producto. Telegram solo avisa de `amazon_mx` nuevo o resurtido: `notify-sealed-telegram` exige `event` (`new` / `restock`) y `check-sealed-deals` deja de avisar. Se retira la casilla de alerta del alta manual. Las alertas sin vendedor confirmado o con error de envío quedan pendientes en `logs/amazon_radar_state.json`.
- **Archivos:** `src/features/trade/TradePanel.tsx`, `src/features/market/SealedRadarPanel.tsx`, `scripts/amazon_radar.py`, `supabase/functions/notify-sealed-telegram/index.ts`, `supabase/functions/check-sealed-deals/index.ts`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-22 — Radar Amazon confirma quién envía

- **Bloque:** scripts, docs.
- **Resumen:** Los resultados de búsqueda de Amazon MX no muestran Prime ni remitente. El radar abre la página de producto solo de las ofertas que ya pasaron los filtros (máximo 8 por ciclo, pausa de 3–5 s, caché de 24 h en `logs/amazon_sellers.json`) y se detiene ante un CAPTCHA. Sin confirmar, la oferta queda sin badge. `mini lata` cuenta 2 sobres y `3-Booster` / `Three-Booster Blister`, 3.
- **Archivos:** `scripts/amazon_radar.py`, `docs/CHANGELOG.md`.

## 2026-12-22 — Confianza real en Amazon MX y autorización de Telegram

- **Bloque:** Mercado, scripts, Supabase, docs.
- **Resumen:** `Solo Full / Oficiales` ya no acepta cualquier oferta por ser de la tienda Amazon MX: exige Prime / envío de Amazon, Full o tienda oficial. El radar amplía la detección de Prime y suma `--debug`, que guarda tarjetas de muestra en `logs/amazon_debug.json`. `notify-sealed-telegram` acepta cualquier JWT con rol `service_role` (firma validada por el gateway), porque la clave local no coincidía con la del entorno y respondía 401.
- **Archivos:** `scripts/amazon_radar.py`, `src/features/market/SealedRadarPanel.tsx`, `supabase/functions/notify-sealed-telegram/index.ts`, `docs/CHANGELOG.md`.

## 2026-12-22 — Filtros de producto cerrado, efectivo redondeado y radar Amazon amplio

- **Bloque:** Mercado, Cambios, scripts, docs.
- **Resumen:** `Solo Full / Oficiales` incluye Prime / Amazon MX y los badges de respaldo. Producto Cerrado suma el chip `Blister`. El efectivo de Cambios se redondea a centavos para no mostrar `5999.999999999999`. El radar de Amazon MX recorre las búsquedas amplias `pokemon tcg` y `pokemon jcc` en orden Destacados, páginas 1 y 2, ignora patrocinados y reconoce títulos reales de Amazon MX.
- **Archivos:** `src/features/market/SealedRadarPanel.tsx`, `src/features/trade/TradePanel.tsx`, `src/engine/priceEngine.ts`, `src/services/fx.ts`, `scripts/amazon_radar.py`, `scripts/README-radar.md`, `.gitignore`, `docs/CHANGELOG.md`.

## 2026-12-22 — Radar Amazon MX local y caducidad de producto cerrado

- **Bloque:** Mercado, Supabase, scripts, docs.
- **Resumen:** El radar suma un script local de Amazon MX (`scripts/amazon_radar.py`) que lee `sealed_watch_queries`, filtra estafas y reventa, y hace upsert `AMZ-<ASIN>`. Las publicaciones automáticas caducan si el radar deja de verlas (`hot` 6 h, `normal` 24 h) y se purgan a los 14 días agotadas. La vista pública solo muestra `in_stock = true` ordenado por `updated_at`; el admin puede activar `Ver agotados`.
- **Archivos:** `scripts/amazon_radar.py`, `scripts/requirements-radar.txt`, `scripts/run_amazon_radar.bat`, `scripts/README-radar.md`, `.env.radar.example`, `.gitignore`, `supabase/migrations/017_sealed_expiration_purge.sql`, `src/services/sealed.ts`, `src/features/market/SealedRadarPanel.tsx`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`, `docs/ROADMAP.md`.

## 2026-12-22 — Radar de producto cerrado por búsquedas completas

- **Bloque:** Mercado, Supabase, docs.
- **Resumen:** El radar deja de depender solo del alta publicación por publicación. El admin guarda búsquedas (`Pokemon TCG 30th`, `Pokemon Delta Reign`) y `check-sealed-deals` consulta Mercado Libre MX, descarta títulos de caja vacía, réplicas y accesorios, filtra reputación / Full / tienda oficial y el rango de precio por sobre, y hace upsert por `external_id`. Telegram incluye el badge (`FULL`, `Tienda Oficial`). La vista pública suma `Solo Full / Oficiales`, el badge de confianza y un refresco silencioso cada 60 s.
- **Archivos:** `supabase/migrations/016_sealed_watch_queries.sql`, `supabase/functions/check-sealed-deals/index.ts`, `supabase/functions/notify-sealed-telegram/index.ts`, `supabase/functions/watch-sealed-product/index.ts`, `src/services/sealed.ts`, `src/features/market/SealedRadarPanel.tsx`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`, `docs/ROADMAP.md`.

## 2026-12-22 — Cron de precios, slabs ES-LATAM y radar de producto cerrado

- **Bloque:** Precios, Ficha, Mercado, Supabase, GitHub Actions, docs.
- **Resumen:** `src/lib/supabase.ts` lee `import.meta.env` o `process.env` para que `snapshot:prices` no truene en Node. En Gradeadas, si el idioma activo es `ES-LATAM`, la nota queda `Ref. ventas eBay (EN · N ventas)` sin cambiar el precio. Mercado suma `Producto Cerrado` con filtros, costo por sobre y alta admin. `inferSealedMeta` infiere tipo y sobres. Las funciones `notify-sealed-telegram` y `check-sealed-deals` avisan drops; si faltan los secrets de Telegram responden `not_configured`.
- **Archivos:** `src/lib/supabase.ts`, `scripts/daily-price-snapshot.ts`, `src/features/search/CardSheet.tsx`, `src/lib/sealedMeta.ts`, `supabase/functions/_shared/sealedMeta.ts`, `supabase/migrations/015_sealed_radar.sql`, `src/features/market/MarketPanel.tsx`, `src/features/market/SealedRadarPanel.tsx`, `src/services/sealed.ts`, `src/lib/admin.ts`, `supabase/functions/notify-sealed-telegram/index.ts`, `supabase/functions/check-sealed-deals/index.ts`, `supabase/functions/watch-sealed-product/index.ts`, `docs/ROADMAP.md`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-22 — Cotización de slabs y Mercado por país

- **Bloque:** Ficha, Mercado, Supabase, Vercel, docs.
- **Resumen:** El panel `Gradeadas` consulta `graded-prices` al elegir certificadora y grado. Si hay mediana de ventas, la muestra en la moneda activa con `Ref. ventas eBay`; si no, una línea discreta invita a registrarla en la carpeta. La función usa caché de 72 h y guarda todos los grados de la carta en una sola consulta. El país sale de `/api/geo` o de la zona horaria, preselecciona la moneda en la primera visita y deja Mercado solo en México.
- **Archivos:** `supabase/migrations/014_graded_cache_and_country.sql`, `supabase/functions/graded-prices/index.ts`, `api/geo.ts`, `src/lib/geo.ts`, `src/services/gradedPrices.ts`, `src/context/PreferencesContext.tsx`, `src/features/search/CardSheet.tsx`, `src/services/market.ts`, `src/App.tsx`, `docs/ROADMAP.md`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-22 — Multi-moneda LATAM y cartas gradeadas

- **Bloque:** Precios, Ficha, Carpetas, Cambios, Supabase, docs.
- **Resumen:** La barra y la ficha permiten elegir `MXN`, `USD`, `ARS`, `CLP`, `COP` o `PEN`. Las tasas salen de `open.er-api.com` contra USD, con caché de 24 h y respaldo si falla la red. Los montos internos siguen en MXN y se muestran con `tabular-nums` y símbolos `MX$`, `US$`, `AR$`, `CL$`, `CO$` y `S/`. La ficha suma el panel `Gradeadas` debajo de la referencia de precios: certificadora, grado, y `Sin dato` en precio y pop porque TCGCSV solo cotiza raw. Una copia gradeada se guarda aparte de la raw, la carpeta muestra el badge (`PSA 10`) y el portafolio usa `graded_value_mxn` cuando existe.
- **Archivos:** `src/services/fx.ts`, `src/engine/priceEngine.ts`, `src/context/PreferencesContext.tsx`, `src/App.tsx`, `src/features/search/CardSheet.tsx`, `src/features/binders/BinderBody.tsx`, `src/features/binders/AddToBinderDialog.tsx`, `src/services/binders.ts`, `src/context/activeBinder.tsx`, `supabase/migrations/013_graded_cards.sql`, `docs/ROADMAP.md`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-22 — Recarga automática tras un deploy

- **Bloque:** PWA, docs.
- **Resumen:** El Service Worker sigue en `autoUpdate` con `skipWaiting`, `clientsClaim` y `cleanupOutdatedCaches`. Cuando un deploy nuevo toma el control, `controllerchange` recarga la página una sola vez. La app también busca `sw.js` al volver a la pestaña, al recuperar foco, al reconectar y cada minuto, para que nadie se quede en el código anterior sin F5.
- **Archivos:** `vite.config.ts`, `src/main.tsx`, `src/lib/deployReload.ts`, `docs/CHANGELOG.md`.

## 2026-12-22 — Miniatura de promos SWSH sin arte en TCGdex

- **Bloque:** Cambios, Expansiones, Supabase, docs.
- **Resumen:** Lugia V `SWSH301` y el resto de promos `swshp`, `xyp`, `bwp`, `hgssp`, `dpp`, `basep` y `np` no empataban el grupo de TCGCSV, así que la búsqueda mostraba el recuadro vacío cuando TCGdex no trae foto. Esos sets ahora usan el grupo correcto (`SWSD`, `XY Promos`, etc.) y la miniatura carga el arte de TCGCSV.
- **Archivos:** `supabase/functions/tcgcsv-prices/match.ts`, `docs/CHANGELOG.md`.

## 2026-12-22 — Fotos de Cambios, Mew RGB, PWA y Destacadas

- **Bloque:** Cambios, Expansiones, Explorar, Carpetas, PWA, Supabase, docs.
- **Resumen:** Al agregar una carta en Cambios se guarda la URL de imagen ya resuelta, incluido el arte TCGCSV de `30th-c` y de sets sin foto en TCGdex, y `Yo doy` / `Yo recibo` la muestran de inmediato. El `×` de cada carta lleva `title="Quitar carta"` y hover rojo. En `30th Celebration`, Mew `B/161`, `G/161` y `R/161` usan la foto TCGCSV de su número (`R/RGB`, `B/RGB`, `G/RGB`) en lugar del Mew genérico. El Service Worker sigue en `autoUpdate` con `skipWaiting`, `clientsClaim` y `cleanupOutdatedCaches`; al cambiar el controlador la app recarga una sola vez por deploy. Carpetas no vuelve a pintar skeletons si ya hay carpetas cargadas al regresar de otra pestaña. Destacadas solo incluye cartas con `https` y oculta las que agotan sus fotos.
- **Archivos:** `src/features/trade/TradePanel.tsx`, `src/features/trade/TradeSources.tsx`, `src/features/trade/tradeImages.ts`, `src/context/TradeContext.tsx`, `src/services/sets.ts`, `src/services/tcgdex.ts`, `supabase/functions/tcgcsv-prices/match.ts`, `src/lib/deployReload.ts`, `src/main.tsx`, `src/features/binders/BindersPanel.tsx`, `src/context/activeBinder.tsx`, `src/features/search/SearchPanel.tsx`, `src/features/search/ExploreGrid.tsx`, `docs/CHANGELOG.md`.

## 2026-12-21 — Explorar variado y páginas legales

- **Bloque:** Explorar, legal, docs.
- **Resumen:** Destacadas arma un pool con cartas del caché que tienen foto y precio real del idioma activo, más una muestra rotativa de 15 expansiones recientes y clásicas. Cada recarga y cada `Mezclar` usa un seed nuevo y evita repetir de inmediato el lote anterior. El orden queda en `Destacadas`, `Mayor precio`, `Menor precio` (sin cartas sin precio) y `Top subidas`, con respaldo a Destacadas si hay pocas alzas reales. `/terminos` y `/privacidad` se abren directo, el footer enlaza ambos avisos y `@kardexiatcg`, y el acceso pide aceptar esos documentos.
- **Archivos:** `src/services/sets.ts`, `src/services/priceHistory.ts`, `src/features/search/SearchPanel.tsx`, `src/features/search/ExploreGrid.tsx`, `src/features/legal/LegalLayout.tsx`, `src/features/legal/TermsPage.tsx`, `src/features/legal/PrivacyPage.tsx`, `src/features/legal/AppFooter.tsx`, `src/features/sets/expansionRoute.ts`, `src/App.tsx`, `src/components/AuthModal.tsx`, `docs/ROADMAP.md`, `docs/CHANGELOG.md`.

## 2026-12-21 — Collage horizontal en las tarjetas de carpeta

- **Bloque:** Carpetas, docs.
- **Resumen:** La vista previa de cada carpeta muestra hasta 4 cartas en una sola fila, a casi toda la altura del recuadro, en proporción de carta y con un leve aumento al pasar el cursor. El espacio gris del collage 2×2 desaparece.
- **Archivos:** `src/features/binders/BindersPanel.tsx`, `docs/CHANGELOG.md`.

## 2026-12-21 — Modal de carta, Cambios visuales y totales al peso

- **Bloque:** Carpetas, Cambios, docs.
- **Resumen:** Editar una carta en Carpetas abre un modal centrado `max-w-lg` con miniatura, cantidad, idioma, condición, variante, precio de compra y notas. Las notas quedan en este navegador porque `binder_cards` no tiene columna `notes`. En Cambios, toda la fila del catálogo agrega la carta al lado activo, con hover lima y badge `✓ ×N`. `Agregar desde Mi Carpeta` abre una cuadrícula de fotos con buscador. El Historial muestra cada trato como recibo en dos columnas, con miniaturas, efectivo y subtotal. Los totales de columna, balance, cierre e historial nuevo usan el mismo redondeo al peso. El collage de carpetas completa 4 miniaturas, y el aviso de guardado se cierra al cambiar de pestaña, a los 5 segundos o con `×`.
- **Archivos:** `src/features/binders/BinderBody.tsx`, `src/features/binders/binderNotes.ts`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/folderPreviewCache.ts`, `src/features/trade/TradePanel.tsx`, `src/features/trade/TradeSources.tsx`, `src/features/trade/TradeHistory.tsx`, `src/features/trade/tradeTotals.ts`, `docs/CHANGELOG.md`.

## 2026-12-21 — Roadmap: precio, pop y carpeta de cartas gradeadas

- **Bloque:** docs.
- **Resumen:** El roadmap detalla el soporte de slabs. En la ficha, el bloque `Gradeadas` va debajo de `Referencia de precios`: certificadora, grado, precio en MXN y pop. Con un grado elegido, la carta se puede agregar a la carpeta como slab, separada de la copia raw.
- **Archivos:** `docs/ROADMAP.md`, `docs/CHANGELOG.md`.

## 2026-12-21 — Pills de precio, gráfica de portafolio, búsqueda combinada y carpetas estables

- **Bloque:** Explorar, Expansiones, Carpetas, Cambios, docs.
- **Resumen:** Las tarjetas muestran el cambio de precio en un pill sólido `+$78 (+1.5%)` o `-$78 (-1.5%)`. La gráfica de evolución del portafolio ocupa el ancho de la tarjeta y cierra la serie con el valor vivo de hoy, alineado con el total y con `Hoy $X`. La búsqueda compartida separa nombre y expansión o número, así `lugia 30th`, `lugia silver` o `lugia 186` funcionan en Explorar, Cambios, Carpetas y Expansiones. Cambios lista hasta 40 resultados recientes con scroll y completa miniaturas con TCGCSV. Al volver de otra pestaña, la carpeta abierta se mantiene sin skeletons ni regreso a la lista.
- **Archivos:** `src/services/tcgdex.ts`, `src/features/search/PriceDeltaPill.tsx`, `src/features/search/ExploreGrid.tsx`, `src/features/search/PriceHistoryCard.tsx`, `src/features/search/SearchPanel.tsx`, `src/features/binders/BinderBody.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/CreateBinderModal.tsx`, `src/features/sets/SetExplorer.tsx`, `src/features/sets/SetDetailView.tsx`, `src/features/trade/TradeSources.tsx`, `src/features/trade/tradeImages.ts`, `src/context/activeBinder.tsx`, `src/App.tsx`, `src/index.css`, `docs/CHANGELOG.md`.

## 2026-12-21 — Títulos unificados, precios de ficha y pulido de Carpetas y Cambios

- **Bloque:** Explorar, Expansiones, Carpetas, Cambios, docs.
- **Resumen:** `Expansiones Pokémon`, `Carpetas` y `Cambios` usan el mismo título bold con `tracking-tight`. La ficha calcula encabezado, precio por idioma y referencia con la misma base y la moneda activa. Destacadas y búsqueda reutilizan esa base híbrida. El selector `Carpeta:` de Explorar es un menú propio, legible en modo oscuro, y los `select` nativos respetan `color-scheme`. Cambios deja una sola lista de resultados con miniaturas, búsqueda con debounce y un balance visual con `Trato justo`, `+$X MXN a tu favor` o `-$X MXN en tu contra`. Las tarjetas de Carpetas muestran collage, estado vacío, badge `Activa` y acciones con ícono; el resumen agrupa KPIs y la gráfica de portafolio tiene eje Y, curva suave y variación.
- **Archivos:** `src/components/PageTitle.tsx`, `src/App.tsx`, `src/index.css`, `src/features/sets/SetExplorer.tsx`, `src/features/search/CardSheet.tsx`, `src/features/search/searchQuotes.ts`, `src/features/search/SearchPanel.tsx`, `src/features/search/PriceHistoryCard.tsx`, `src/services/priceHistory.ts`, `src/features/binders/ActiveBinderBar.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/binders/BinderBody.tsx`, `src/features/trade/TradePanel.tsx`, `src/features/trade/TradeSources.tsx`, `docs/CHANGELOG.md`.

## 2026-12-21 — Miniaturas recuperadas en las cartas de Cambios

- **Bloque:** Cambios, docs.
- **Resumen:** Las cartas ya agregadas a `Yo doy` y `Yo recibo` que no tenían foto buscan su miniatura por id o, si el nombre no coincide, por nombre e idioma, y la guardan en el trato. Al agregar desde el catálogo se conserva también la imagen de respaldo. La búsqueda japonesa de Cambios completa la foto con TCGCSV cuando TCGdex no trae arte.
- **Archivos:** `src/features/trade/tradeImages.ts`, `src/features/trade/TradePanel.tsx`, `src/features/trade/TradeSources.tsx`, `src/context/TradeContext.tsx`, `docs/CHANGELOG.md`.

## 2026-12-21 — Miniaturas y cierre de resultados en Cambios

- **Bloque:** Cambios, docs.
- **Resumen:** El buscador de Cambios muestra la miniatura de cada carta, el nombre, número, expansión e idioma, y `+ Agregar`. La lista se cierra con `×`, con `Cerrar resultados` o con Escape, y no pasa de `max-h-72`. `Agregar desde Mi Carpeta` filtra por nombre, número o expansión, muestra la foto y dice `Agregando a Yo doy` o `Agregando a Yo recibo` según el lado activo. Cada carta ya agregada lleva su miniatura, el precio unitario, el stepper, `⇄` para moverla y `×` para quitarla. Los campos de efectivo solo aceptan números.
- **Archivos:** `src/features/trade/TradeSources.tsx`, `src/features/trade/TradePanel.tsx`, `docs/CHANGELOG.md`.

## 2026-12-21 — Carpetas sin cuota llena y Cambios con efectivo por lado

- **Bloque:** Carpetas, Cambios, almacenamiento, docs.
- **Resumen:** `safeSetItem` y `safeGetItem` absorben `QuotaExceededError`: si el disco se llena, se borran las cachés pesadas de catálogo y se reintenta una vez, sin tocar la sesión, la carpeta activa, el tema, el idioma ni la moneda. Los listados de sets, búsquedas, portadas y precios quedan en memoria de la sesión. Al arrancar, si `localStorage` pasa de unos 2 MB, se limpia. Un fallo al guardar `activeBinderId` ya no impide mostrar las carpetas de Supabase. En Cambios, cada lado tiene `+ Efectivo` en positivo, el balance suma cartas y efectivo, e `Igualar con efectivo` rellena el lado que falta. `+ Agregar carta` apunta el buscador a ese lado. Las pestañas ya visitadas se quedan montadas para cambiar más rápido.
- **Archivos:** `src/lib/storage.ts`, `src/lib/appCache.ts`, `src/context/activeBinder.tsx`, `src/context/TradeContext.tsx`, `src/context/PreferencesContext.tsx`, `src/features/binders/BindersPanel.tsx`, `src/features/trade/TradePanel.tsx`, `src/features/trade/TradeSources.tsx`, `src/features/trade/TradeDrafts.tsx`, `src/features/search/SearchPanel.tsx`, `src/services/sets.ts`, `src/services/tcgdex.ts`, `src/services/fx.ts`, `src/services/tradeDrafts.ts`, `src/App.tsx`, `docs/CHANGELOG.md`.

## 2026-12-21 — Calculadora de cambios v2

- **Bloque:** Cambios, Supabase, docs.
- **Resumen:** La calculadora muestra la barra Tú das / Recibes y marca `Trato justo` cuando la diferencia es de hasta 5% o $20 MXN. Si no, indica si el trato va a tu favor o en tu contra y `Igualar con efectivo` rellena el efectivo. Cada carta conserva su badge `EN`, `ES-LATAM` o `JP` y su precio. Los borradores con nombre viven en `trade_drafts` con sesión y en el navegador sin ella; al cerrar un trato, el borrador cargado se elimina.
- **Archivos:** `src/features/trade/TradePanel.tsx`, `src/features/trade/TradeDrafts.tsx`, `src/features/trade/TradeSources.tsx`, `src/context/TradeContext.tsx`, `src/services/tradeDrafts.ts`, `supabase/migrations/012_trade_drafts.sql`, `docs/ROADMAP.md`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-21 — Escanear oculto en escritorio

- **Bloque:** Navegación, docs.
- **Resumen:** El botón Escanear del encabezado ya no se muestra en escritorio. En el móvil sigue en la barra inferior.
- **Archivos:** `src/App.tsx`, `docs/CHANGELOG.md`.

## 2026-12-21 — Logos JP recortados y rediseño uniforme de tarjetas en Expansiones

- **Bloque:** Expansiones, scripts, docs.
- **Resumen:** Se creó `scripts/fetch-jp-logos.mjs` usando `sharp` para descargar los logos oficiales japoneses (eras Mega Evolution, Scarlet & Violet y Sword & Shield), limpiar fondos blancos sólidos, recortar márgenes vacíos (`.trim()`) y guardarlos en `public/logos/jp/{setId}.webp` (64/66 sets iniciales + 68 sets adicionales de eras Sun & Moon, XY, BW, LEGEND, e-Card, VS, Web, Neo, PMCG y `MC`/`SM1p` desde Collectr JP; total 132 logos en `public/logos/jp/`). Se rediseñaron las tarjetas de expansión en `SetExplorer.tsx` y `SetLogo.tsx` siguiendo `docs/DESIGN.md` con contenedor superior uniforme (`h-28 sm:h-32`, `bg-[#181E1A]` en oscuro / `bg-neutral-100/90` en claro), fecha en esquina superior derecha, prioridad `local .webp -> TCGdex /ja/ -> TCGCSV cat. 85 -> insignia de código` (rechazando imágenes verticales `naturalHeight > naturalWidth` en `coverSrc` para no mostrar cartas individuales), título `line-clamp-1` y progreso compacto con barra condicional.
- **Archivos:** `package.json`, `scripts/fetch-jp-logos.mjs`, `public/logos/jp/*.webp`, `src/features/sets/SetExplorer.tsx`, `src/features/sets/SetLogo.tsx`, `docs/CHANGELOG.md`.

## 2026-12-21 — Autocompletado en vivo del buscador

- **Bloque:** Explorar, docs.
- **Resumen:** Con el campo vacío, el buscador sigue mostrando las búsquedas recientes. A partir de 2 caracteres aparece un desplegable con hasta 10 cartas del idioma activo, con miniatura, nombre, expansión, rareza y número. Elegir una fila abre la ficha y guarda el término; Enter o el ícono de buscar cierra el desplegable y deja todos los resultados en la grilla. Las flechas, Enter y Escape recorren y cierran la lista.
- **Archivos:** `src/features/search/SearchPanel.tsx`, `docs/CHANGELOG.md`.

## 2026-12-21 — Historial del buscador y portadas JP

- **Bloque:** Explorar, Expansiones JP, TCGCSV, docs.
- **Resumen:** El buscador ya no guarda prefijos a medias ni deja que el autocompletado del navegador tape el historial. Una búsqueda entra al historial al pulsar Enter o al abrir una carta, y cada término se puede quitar o limpiar. En Expansiones > Japonés, un set sin logo de TCGdex usa un archivo local `public/logos/jp/{id}` si existe, y si no, la portada de Booster Box o Booster Pack de TCGCSV categoría 85. El grupo se busca por código y por el nombre en inglés; la imagen se pide en `_400w.jpg` y, si esa no existe, en `_200w.jpg`. El mapa queda en caché 7 días. Si tampoco hay portada, la tarjeta muestra el símbolo y el código del set.
- **Archivos:** `src/features/search/SearchPanel.tsx`, `src/features/sets/SetLogo.tsx`, `src/services/sets.ts`, `src/data/localLogoFiles.ts`, `public/logos/jp/.gitkeep`, `supabase/functions/tcgcsv-prices/index.ts`, `supabase/functions/tcgcsv-prices/match.ts`, `docs/CHANGELOG.md`.

## 2026-12-21 — Imágenes HD, nombres JP legibles y fotos TCGCSV

- **Bloque:** Ficha, Explorar, Escáner, catálogo JP, TCGCSV, docs.
- **Resumen:** Las URLs de TCGCSV pasan a `_400w.jpg` en grids y a `_in_1000x1000.jpg` en la ficha y el detalle del escáner, con respaldo a `_200w.jpg` si la versión grande no existe. La ficha carga `/high.webp` (o `/high.png`) sobre el placeholder de baja resolución. Las cartas y sets japoneses se muestran con nombre en inglés (`Pikachu EX`, `Pokemon Card 151`); el nombre japonés queda como subtítulo en la ficha. Si TCGdex no tiene arte `/ja/`, la grilla usa la `imageUrl` de TCGCSV categoría 85 para que una carta con precio no quede con el ícono roto.
- **Archivos:** `src/lib/cardImages.ts`, `src/features/search/CardImage.tsx`, `src/features/search/CardSheet.tsx`, `src/features/search/cardAssets.ts`, `src/features/search/ExploreGrid.tsx`, `src/features/search/SearchPanel.tsx`, `src/features/search/searchQuotes.ts`, `src/features/scanner/ScannerPanel.tsx`, `src/features/scanner/matchScan.ts`, `src/components/HoloCard.tsx`, `src/data/pokemonNamesJa.ts`, `src/data/japaneseSetNames.ts`, `src/services/tcgdex.ts`, `src/services/sets.ts`, `src/services/priceHistory.ts`, `supabase/functions/tcgcsv-prices/match.ts`, `docs/CHANGELOG.md`. En promos JP, la foto de TCGCSV también se empata por nombre + número cuando el mapa por número viene vacío.

## 2026-12-21 — Búsqueda JP por nombre latino, escáner JP y cartas solo EN

- **Bloque:** Explorar, Escáner, Ficha, docs.
- **Resumen:** Con el filtro `Japonés (JP)`, una búsqueda en letras latinas (`pikachu`, `charizard ex`) se traduce al nombre japonés antes de consultar TCGdex, y también acepta `SV2a 173` o `173/165`. El escáner reconoce cartas japonesas (`language: JP`, `nameJa`, código de set), las empata primero por set+número y cotiza con TCGCSV categoría 85. En la ficha occidental, si la carta no existe en `/v2/es/`, se oculta `ES-LATAM` y se agrega como `EN`.
- **Archivos:** `src/data/pokemonNamesJa.ts`, `src/services/tcgdex.ts`, `src/services/sets.ts`, `supabase/functions/scan-card/index.ts`, `src/features/scanner/matchScan.ts`, `src/features/scanner/matchScan.test.ts`, `src/features/scanner/ScannerPanel.tsx`, `src/features/search/CardSheet.tsx`, `docs/CHANGELOG.md`, `docs/ROADMAP.md`.

## 2026-12-21 — Pokémon Japonés (JP) y comparador EN vs ES-LATAM

- **Bloque:** Base de datos, precios TCGCSV, catálogo, Expansiones, Explorar, Ficha, Carpetas, docs.
- **Resumen:** Kardexia suma el catálogo japonés de TCGdex con pestaña `Occidental | Japonés (JP)` en Expansiones, filtro gratuito de idioma en Explorar y ficha dedicada con arte y precios TCGCSV `categoryId: 85`. Las cartas JP se guardan con `language: 'JP'` y id `ja:` para no mezclar caché con el catálogo occidental, y pueden convivir con `EN` y `ES-LATAM` en la misma carpeta. La ficha occidental muestra a la vez los precios `EN` y `ES-LATAM`; un toque elige cuál se agrega. El selector del navbar sigue siendo la preferencia de visualización occidental.
- **Archivos:** `supabase/migrations/011_japanese_language_support.sql`, `supabase/functions/tcgcsv-prices/index.ts`, `scripts/daily-price-snapshot.ts`, `src/lib/cardLanguage.ts`, `src/lib/cardImages.ts`, `src/engine/priceEngine.ts`, `src/engine/priceEngine.test.ts`, `src/engine/index.ts`, `src/context/PreferencesContext.tsx`, `src/context/TradeContext.tsx`, `src/context/activeBinder.tsx`, `src/services/tcgdex.ts`, `src/services/sets.ts`, `src/services/priceHistory.ts`, `src/services/market.ts`, `src/services/trades.ts`, `src/features/sets/expansionRoute.ts`, `src/features/sets/SetExplorer.tsx`, `src/features/sets/SetDetailView.tsx`, `src/features/sets/checklistPdf.ts`, `src/features/search/SearchPanel.tsx`, `src/features/search/ExploreGrid.tsx`, `src/features/search/CardSheet.tsx`, `src/features/search/searchQuotes.ts`, `src/features/binders/BinderBody.tsx`, `src/features/binders/binderPricing.ts`, `src/features/binders/binderCatalog.ts`, `src/features/binders/AddToBinderDialog.tsx`, `src/features/market/MarketPanel.tsx`, `src/features/market/CreateListingModal.tsx`, `docs/ROADMAP.md`, `docs/DB_SCHEMA.md`, `docs/CHANGELOG.md`.

## 2026-12-21 — Pulido móvil, logos, miniaturas 30th-c y roadmap

- **Bloque:** App, Expansiones, Carpetas, Mercado, docs.
- **Resumen:** Los logos de expansión siguen una cadena simétrica: archivo local real, API del idioma activo y respaldo del otro idioma. Ya no se piden PNG locales inexistentes, que el SPA devolvía como HTML y dejaban el logo en blanco al pasar a `EN`. Un logo solo se recuerda en memoria si cargó bien. Las cartas de `30th-c` guardan y rehidratan la foto de TCGCSV en `card_prices_cache`, así Carpetas muestra la miniatura real. Mercado usa pills compactos. El navbar móvil queda en una fila con menú de avatar (`Actualizar datos` y `Cerrar sesión`), safe-areas y tarjetas de carpeta más limpias. En la carpeta pública, `Inicio` se oculta bajo `sm` para que `ES/EN` y `MXN` no se tapen; el logo vuelve a Explorar. El roadmap pone ese pulido como hecho y reordena Fase 2 y Fase 3.
- **Archivos tocados:**
  - `src/data/localLogoFiles.ts`
  - `src/services/sets.ts`
  - `src/features/sets/SetLogo.tsx`
  - `src/features/binders/binderCatalog.ts`
  - `src/features/binders/binderPricing.ts`
  - `src/features/binders/BinderBody.tsx`
  - `src/features/scanner/ScannerPanel.tsx`
  - `src/services/tcgdex.ts`
  - `src/features/market/MarketPanel.tsx`
  - `src/App.tsx`
  - `src/components/KardexiaLogo.tsx`
  - `src/index.css`
  - `vercel.json`
  - `docs/ROADMAP.md`
  - `docs/CHANGELOG.md`

## 2026-12-21 — Escáner: idioma detectado en la carta

- **Bloque:** Escáner.
- **Resumen:** `scan-card` pide a Gemini el idioma impreso de la carta: `ES-LATAM`, `EN` o `null` si no se distingue. El lote preselecciona ese idioma, muestra un badge discreto en la tarjeta y en el detalle, y calcula el precio estimado con ese idioma. Si la lectura viene vacía, usa el idioma del navbar. En Revisar se puede cambiar a mano y el precio se recalcula.
- **Archivos tocados:**
  - `supabase/functions/scan-card/index.ts`
  - `src/features/scanner/matchScan.ts`
  - `src/features/scanner/ScannerPanel.tsx`
  - `src/features/scanner/matchScan.test.ts`
  - `src/features/scanner/scanLanguage.test.ts`
  - `docs/CHANGELOG.md`

## 2026-12-21 — Navegación, idioma, ficha y pulido visual

- **Bloque:** App, Explorar, Expansiones, Ficha, Escáner, Cambios.
- **Resumen:** El logo del navbar vuelve a Explorar, cierra la ficha o la expansión abierta y deja el scroll arriba. Cada pestaña escribe su ruta (`/explorar`, `/expansiones`, `/carpetas`, `/cambios`, `/mercado`, `/escanear`) para que la URL no se quede en `/expansiones/:setId`. Explorar en EN solo muestra cartas con nombre, arte y expansión en inglés. La ficha limpia el HTML y los tokens de energía de TCGdex, usa el mismo tipo de cambio cacheado que el grid y agranda el precio del historial. Expansiones ya no duplica el selector de idioma y Cambios usa pills compactos. Las cargas muestran skeletons de carta. El escáner oculta la barra inferior, deja los errores de lectura dentro de la vista y conserva `/escanear` si el teléfono recarga.
- **Archivos tocados:**
  - `src/App.tsx`
  - `src/features/sets/expansionRoute.ts`
  - `src/features/sets/SetExplorer.tsx`
  - `src/features/sets/SetDetailView.tsx`
  - `src/features/search/CardSheet.tsx`
  - `src/features/search/SearchPanel.tsx`
  - `src/features/search/ExploreGrid.tsx`
  - `src/features/search/PriceHistoryCard.tsx`
  - `src/features/search/formatCardEffectText.ts`
  - `src/features/search/CardGridSkeleton.tsx`
  - `src/features/trade/TradePanel.tsx`
  - `src/features/scanner/ScannerPanel.tsx`
  - `src/services/tcgdex.ts`
  - `src/services/sets.ts`
  - `src/services/fx.ts`
  - `src/services/priceHistory.ts`
  - `src/features/search/searchQuotes.ts`
  - `src/index.css`
  - `docs/CHANGELOG.md`

## 2026-12-21 — Escáner: fotos de Classic Collection desde TCGCSV

- **Bloque:** Escáner.
- **Resumen:** Las cartas de `30th-c` ya se identifican, pero TCGdex no trae su foto. El escáner pide el mapa de imágenes por set a `tcgcsv-prices`, el mismo respaldo del detalle de expansión, y empata la foto por número o por nombre, incluidas las dos mitades LEGEND. Esa URL queda en la coincidencia, en los alternativos y en la tarjeta del lote. Si la foto de TCGdex falla, `CardImage` pasa a la de TCGCSV.
- **Archivos tocados:**
  - `src/features/scanner/matchScan.ts`
  - `src/features/scanner/ScannerPanel.tsx`
  - `src/features/search/CardImage.tsx`
  - `src/services/tcgdex.ts`
  - `docs/CHANGELOG.md`

## 2026-12-21 — Escáner: nombres flexibles de Classic Collection

- **Bloque:** Escáner.
- **Resumen:** El matcher normaliza el nombre impreso (`Rayquaza-EX`, `Gengar Prime`, `Metagross δ`, `M Gardevoir-EX`) para empatarlo con el catálogo de `30th-c` y Celebrations. Las dos mitades de Darkrai & Cresselia LEGEND se separan por el número impreso, y la otra mitad queda primera en alternativos. Si la carta existe en los dos aniversarios, la otra versión y la impresión original aparecen al inicio de alternativos. Si el sello no se lee, las 30 cartas de `30th-c` siguen saliendo en alternativos. El prompt pide verificar los dígitos dentro del sello y marcar confianza baja si solo se ve el borde.
- **Archivos tocados:**
  - `src/features/scanner/matchScan.ts`
  - `src/features/scanner/matchScan.test.ts`
  - `src/features/scanner/ScannerPanel.tsx`
  - `supabase/functions/scan-card/index.ts`
  - `vitest.config.ts`
  - `vitest.setup.ts`
  - `package.json`
  - `package-lock.json`
  - `docs/CHANGELOG.md`

## 2026-12-21 — Escáner: catálogo directo de Classic Collection

- **Bloque:** Escáner.
- **Resumen:** El Pikachu 58/102 del 30.º se estaba leyendo con sello `25th` y el matcher solo buscaba Celebrations, así que devolvía `base1-58` y no mostraba `30th-c`. Ahora el escáner abre el catálogo de `30th-c` y de Celebrations Classic Collection y elige por nombre, sin depender del `localId` impreso. Si el sello dice `25th` y esa carta no está en Celebrations, usa la versión del 30.º. Si el sello no se lee, la reimpresión queda en los primeros resultados alternativos. El detalle muestra el sello leído.
- **Archivos tocados:**
  - `src/features/scanner/matchScan.ts`
  - `src/features/scanner/ScannerPanel.tsx`
  - `supabase/functions/scan-card/index.ts`
  - `docs/CHANGELOG.md`

## 2026-12-21 — Escáner y reimpresiones de aniversario

- **Bloque:** Escáner.
- **Resumen:** Gemini devuelve el sello `30th`, `25th` o `1st_edition` y los dígitos del sello. El prompt pide no fiarse del número original ni del copyright de 1995–98 cuando hay sello de aniversario. Con sello `30th`, el escáner elige la Colección Clásica del 30.º (`30th-c`) aunque TCGdex numere esa carta distinto del `58/102` impreso. Con sello `25th`, prioriza Celebrations Classic Collection (`cel25cc`). Si el sello no se lee y existe la misma carta en Base Set y en la colección clásica, el lote queda en `Revisar` y se puede cambiar de versión con un toque. El lote muestra el nombre de la expansión.
- **Archivos tocados:**
  - `supabase/functions/scan-card/index.ts`
  - `src/features/scanner/matchScan.ts`
  - `src/features/scanner/ScannerPanel.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-19 — Idioma e imágenes de Explorar

- **Bloque:** Fase 2, Explorar, búsqueda e idioma.
- **Resumen:** Destacadas y resultados respetan `EN` o `ES-LATAM` en arte, nombre y expansión. La búsqueda unificada toma como datos principales los del idioma activo y arma las URLs de TCGdex en ese idioma. Si falta el escaneo, `CardImage` prueba `webp`, `png`, el otro idioma y TCGCSV, y al cambiar el navbar reinicia esa cadena para no dejar cartas en blanco.
- **Archivos tocados:**
  - `src/lib/cardImages.ts`
  - `src/services/tcgdex.ts`
  - `src/features/search/cardAssets.ts`
  - `src/features/search/CardImage.tsx`
  - `src/features/search/ExploreGrid.tsx`
  - `src/features/search/SearchPanel.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-19 — Explorar compacto, ficha instantánea y precios en lote

- **Bloque:** Fase 2, Explorar, ficha, carpetas y velocidad.
- **Resumen:** Explorar concentra buscador, Filtros y carpeta en una fila, con recientes al enfocar y el conteo de resultados debajo. Al abrir una carta se conservan búsqueda, filtros y scroll, también con el botón Atrás. La ficha pinta de inmediato la imagen `low` y cruza a `high` al cargar. Las búsquedas leen precios del caché en lote y completan faltantes por set y por carta. Las carpetas siguen en skeleton hasta tener resumen y rellenan por expansión los precios que falten.
- **Archivos tocados:**
  - `src/App.tsx`
  - `src/index.css`
  - `src/components/HoloCard.tsx`
  - `src/styles/holo-card.css`
  - `src/services/priceHistory.ts`
  - `src/features/search/SearchPanel.tsx`
  - `src/features/search/ExploreGrid.tsx`
  - `src/features/search/CardSheet.tsx`
  - `src/features/search/CardImage.tsx`
  - `src/features/search/cardAssets.ts`
  - `src/features/search/searchQuotes.ts`
  - `src/features/binders/ActiveBinderBar.tsx`
  - `src/features/binders/BindersPanel.tsx`
  - `src/features/binders/binderPricing.ts`
  - `docs/CHANGELOG.md`

## 2026-12-19 — Explorar mixto, Carpetas en grid y carga estable

- **Bloque:** Fase 2, Explorar, carpetas y experiencia móvil.
- **Resumen:** Explorar deja de abrir siempre el mismo set y mezcla cartas con imagen y precio de expansiones recientes y clásicas, con orden estable por sesión y un botón `Mezclar`. Dentro de la carpeta, `Más valiosas` muestra 5 cartas y `Cartas` abre en grid compacto con filtros en una fila. Las carpetas pintan skeletons en lugar de `$0` o `Sin cartas` mientras cargan, reutilizan el resumen en memoria al volver y calculan el total con la misma cotización que el interior. En móvil el grid queda en 2 columnas, los filtros avanzados van detrás de `Filtros` y los controles tienen área táctil cómoda.
- **Archivos tocados:**
  - `src/services/sets.ts`
  - `src/features/search/SearchPanel.tsx`
  - `src/features/search/ExploreGrid.tsx`
  - `src/features/search/PriceHistoryCard.tsx`
  - `src/features/binders/binderPricing.ts`
  - `src/features/binders/folderPreviewCache.ts`
  - `src/features/binders/useBinderQuotes.ts`
  - `src/features/binders/BindersPanel.tsx`
  - `src/features/binders/BinderBody.tsx`
  - `src/features/binders/PublicBinder.tsx`
  - `src/App.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-19 — Carpetas en grid y portafolio estable

- **Bloque:** Fase 2, carpetas y portafolio.
- **Resumen:** La lista de carpetas pasa a un grid de tarjetas con mosaico, valor, conteo y acciones rápidas. El interior deja una sola cifra de valor total, tarjetas compactas y la gráfica de evolución. Los nombres e imágenes se hidratan desde el catálogo del set, y los precios se leen del caché en un lote y se actualizan por expansión, sin mostrar el id crudo ni hacer saltar el total carta por carta.
- **Archivos tocados:**
  - `src/features/binders/BindersPanel.tsx`
  - `src/features/binders/BinderBody.tsx`
  - `src/features/binders/useBinderQuotes.ts`
  - `src/features/binders/binderCatalog.ts`
  - `src/features/binders/binderFromSet.ts`
  - `src/features/binders/PublicBinder.tsx`
  - `src/features/search/PriceHistoryCard.tsx`
  - `src/services/binders.ts`
  - `src/services/priceHistory.ts`
  - `src/App.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-19 — Rediseño de Carpetas

- **Bloque:** Fase 2, carpetas y portafolio.
- **Resumen:** La cuenta gratuita queda en 5 carpetas, con aviso en la UI y tope en base de datos. El resumen de la carpeta activa destaca el valor total, la variación de 30 días cuando hay historial real y la ganancia o pérdida si hay precio pagado. `+ Nueva carpeta` abre un modal para crear una carpeta vacía, un Base Set o un Master Set, con idioma, condición y carga por lotes. Las cartas Reverse solo se agregan cuando la carta tiene esa versión.
- **Archivos tocados:**
  - `supabase/migrations/010_binder_free_cap.sql`
  - `src/services/binders.ts`
  - `src/services/priceHistory.ts`
  - `src/context/activeBinder.tsx`
  - `src/features/sets/checklistPdf.ts`
  - `src/features/sets/checklistVariants.ts`
  - `src/features/binders/binderFromSet.ts`
  - `src/features/binders/CreateBinderModal.tsx`
  - `src/features/binders/BindersPanel.tsx`
  - `src/features/binders/BinderBody.tsx`
  - `src/features/binders/useBinderQuotes.ts`
  - `src/features/binders/AddToBinderDialog.tsx`
  - `src/App.tsx`
  - `docs/ROADMAP.md`
  - `docs/DB_SCHEMA.md`
  - `docs/CHANGELOG.md`

## 2026-12-19 — Encabezado del checklist PDF

- **Bloque:** Fase 2, checklist visual.
- **Resumen:** El logo de la expansión se imprime sobre blanco, sin el recuadro negro del JPEG transparente. El encabezado usa el lockup oficial: isotipo de Kardexia a la izquierda y el wordmark a la derecha, nítido y alineado al borde.
- **Archivos tocados:**
  - `src/features/sets/checklistPdf.ts`
  - `docs/CHANGELOG.md`

## 2026-12-19 — Caché de deploy y datos

- **Bloque:** PWA, catálogo, precios y ficha.
- **Resumen:** Cada deploy pide de nuevo `index.html`, el service worker y el manifiesto, y deja inmutables solo los assets con hash. El SW se actualiza solo, no intercepta Supabase ni las APIs de cartas, y una pestaña vieja recarga una vez si falta un chunk. El catálogo y el tipo de cambio salen al instante del caché local y se refrescan en segundo plano. Las llamadas externas cortan a los 9 segundos, reintentan una vez y no guardan listas vacías ni errores. Al arrancar se borran las claves viejas `app_tcg_sets_v2` a `v7`. El pie tiene `Actualizar datos` para limpiar catálogo y precios sin cerrar la sesión.
- **Archivos tocados:**
  - `vercel.json`
  - `vite.config.ts`
  - `src/main.tsx`
  - `src/vite-env.d.ts`
  - `src/lib/fetchWithTimeout.ts`
  - `src/lib/inflight.ts`
  - `src/lib/appCache.ts`
  - `src/lib/deployReload.ts`
  - `src/services/sets.ts`
  - `src/services/tcgdex.ts`
  - `src/services/fx.ts`
  - `src/services/priceHistory.ts`
  - `src/services/market.ts`
  - `src/features/sets/SetExplorer.tsx`
  - `src/features/sets/checklistPdf.ts`
  - `src/features/scanner/matchScan.ts`
  - `src/App.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-19 — Pulido del checklist PDF

- **Bloque:** Fase 2, checklist visual.
- **Resumen:** El PDF de expansión imprime el isotipo monocromático de Kardexia junto al wordmark, casillas según Reverse real o versión única, y nombres como `Nidoran(F)` sin caracteres rotos de Helvetica.
- **Archivos tocados:**
  - `src/features/sets/checklistPdf.ts`
  - `src/features/sets/SetChecklistModal.tsx`
  - `src/features/sets/SetDetailView.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-19 — Checklist PDF por expansión

- **Bloque:** Fase 2, checklist visual.
- **Resumen:** El detalle de una expansión descarga un PDF Carta generado en el navegador. Hay plantilla compacta 4×5 y binder 3×3, modo en blanco o sincronizado con la carpeta activa, e imágenes `low` con placeholder si una foto falla. El PDF es monocromático, con casillas imprimibles, pie `kardexia.app · @kardexiatcg` y QR a `/expansiones/<setId>`.
- **Archivos tocados:**
  - `src/features/sets/SetDetailView.tsx`
  - `src/features/sets/SetChecklistModal.tsx`
  - `src/features/sets/checklistPdf.ts`
  - `package.json`
  - `package-lock.json`
  - `docs/ROADMAP.md`
  - `docs/DB_SCHEMA.md`
  - `docs/CHANGELOG.md`

## 2026-12-18 — Omitir sets sin grupo TCGCSV

- **Bloque:** Historial de precios.
- **Resumen:** El cron guardó 33 precios de 22 sets y marcó error solo por `A2b` (Shining Revelry, TCG Pocket), que no está en TCGCSV. Un set sin grupo ahora se omite y no tumba el job.
- **Archivos tocados:**
  - `scripts/daily-price-snapshot.ts`
  - `docs/CHANGELOG.md`

## 2026-12-18 — URL de Supabase en el cron

- **Bloque:** Historial de precios.
- **Resumen:** El cron falló con `Invalid path specified in request URL` porque el cliente vuelve a agregar `/rest/v1`. El script ahora deja `SUPABASE_URL` en el origen del proyecto antes de consultar.
- **Archivos tocados:**
  - `scripts/daily-price-snapshot.ts`
  - `docs/CHANGELOG.md`

## 2026-12-18 — Node 22 en el cron de precios

- **Bloque:** Historial de precios.
- **Resumen:** El workflow falló porque `@supabase/supabase-js` pide WebSocket nativo y Node 20 no lo trae. El job pasa a Node 22.
- **Archivos tocados:**
  - `.github/workflows/daily-price-snapshot.yml`
  - `docs/CHANGELOG.md`

## 2026-12-18 — Cron diario de precios TCGCSV

- **Bloque:** Historial de precios.
- **Resumen:** `card_price_history` ya tiene el único `(card_id, variant, recorded_at)`, así que no hizo falta otra migración. No existe tabla `cards` ni columna `tcgcsv_group_id`: el script toma las cartas de `card_prices_cache`, `binder_cards`, `user_watchlist` y `market_listings`, resuelve el grupo TCGCSV por set y hace upsert del día en México. GitHub Actions lo corre a las 3:00 AM centro (`0 9 * * *`) y a mano. Secrets: `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`.
- **Archivos tocados:**
  - `scripts/daily-price-snapshot.ts`
  - `package.json`
  - `.github/workflows/daily-price-snapshot.yml`
  - `docs/ROADMAP.md`
  - `docs/CHANGELOG.md`

## 2026-12-18 — Grid de Explorar, ficha y snapshot de precios

- **Bloque:** Explorar, ficha de carta, expansiones e historial de precios.
- **Resumen:** El grid de Explorar agranda el precio, escala la carta al pasar el cursor y carga más cartas al bajar, con un botón `Cargar más` de respaldo. Los filtros compactos ordenan por destacadas, precio o nombre, y acotan rareza y rango de precio. La variación solo aparece cuando hay dos días reales en `card_price_history` y el precio cambió. La gráfica de la ficha lee la variante elegida y, si esa serie está vacía, usa el snapshot `normal` que ya guarda el caché. La ficha muestra `← Volver a resultados` como pill y, debajo de Detalles, los datos de juego de TCGdex cuando existen. El logo de la expansión abierta queda más grande. `snapshot_cached_prices` y la Edge Function `snapshot-prices` copian al historial del día los precios ya guardados en el caché, sin inventar cifras.
- **Archivos tocados:**
  - `src/features/search/SearchPanel.tsx`
  - `src/features/search/ExploreGrid.tsx`
  - `src/features/search/CardSheet.tsx`
  - `src/features/sets/SetLogo.tsx`
  - `src/features/sets/SetDetailView.tsx`
  - `src/services/sets.ts`
  - `src/services/priceHistory.ts`
  - `src/services/tcgdex.ts`
  - `supabase/migrations/009_snapshot_cached_prices.sql`
  - `supabase/functions/snapshot-prices/index.ts`
  - `docs/ROADMAP.md`
  - `docs/DB_SCHEMA.md`
  - `docs/CHANGELOG.md`

## 2026-12-18 — Ficha comercial, historial y watchlist

- **Bloque:** Ficha de carta.
- **Resumen:** La ficha pasa a un encabezado compacto (breadcrumb, título, precio y Watchlist) y a tres columnas en escritorio: carta y controles, historial más detalles, y colección, referencias y acciones. En móvil el orden es encabezado, imagen, acciones, gráfica y detalles. La gráfica lee `card_price_history` en rangos `1M`–`1A`; con menos de dos puntos muestra el precio actual y la nota de historial en construcción. Watchlist usa `user_watchlist` (`user_id`, `card_id`, `created_at`) con RLS por dueño. Sin sesión, el botón abre el modal de acceso. Precios en `tabular-nums` y pills de condición con los tokens de modo claro y oscuro.
- **Archivos tocados:**
  - `src/features/search/CardSheet.tsx`
  - `src/features/search/PriceHistoryCard.tsx`
  - `src/services/priceHistory.ts`
  - `src/services/watchlist.ts`
  - `src/index.css`
  - `supabase/migrations/008_user_watchlist.sql`
  - `docs/CHANGELOG.md`

## 2026-12-18 — Explorar, modo claro y ficha instantánea

- **Bloque:** Navegación, modo claro y ficha de carta.
- **Resumen:** `Explorar` y `Expansiones` quedan como secciones de primer nivel. En escritorio viven en el navbar; en móvil un pill compacto alterna entre ambas y la barra inferior conserva `Explorar`. Desaparece la barra `CARTAS | EXPANSIONES`. Atrás desde una expansión sigue volviendo a `/expansiones`. El modo claro usa fondo sutil `#F5F7F5`, borde `#E3E8E4` y texto `#111613` en toggles, filtros, condiciones y botones de la ficha, sin pills negros. Al abrir una carta, la imagen, el nombre, el set y el precio base se pintan con los datos del grid mientras el resto llega con skeletons suaves.
- **Archivos tocados:**
  - `src/index.css`
  - `src/styles/holo-card.css`
  - `src/App.tsx`
  - `src/lib/pillStyle.ts`
  - `src/features/search/cardPreview.ts`
  - `src/features/search/SearchPanel.tsx`
  - `src/features/search/CardSheet.tsx`
  - `src/features/search/CardImage.tsx`
  - `src/features/sets/SetExplorer.tsx`
  - `src/features/sets/SetDetailView.tsx`
  - `src/features/sets/SetLogo.tsx`
  - `src/features/scanner/ScannerPanel.tsx`
  - `src/features/market/MarketPanel.tsx`
  - `src/features/market/CreateListingModal.tsx`
  - `src/features/market/ListingDetailModal.tsx`
  - `src/features/trade/TradePanel.tsx`
  - `src/features/trade/TradeSources.tsx`
  - `src/features/trade/TradeHistory.tsx`
  - `src/services/sets.ts`
  - `docs/CHANGELOG.md`

## 2026-12-18 — Búsqueda, sesión y navegación de escritorio

- **Bloque:** Buscar, autenticación, navbar y expansiones.
- **Resumen:** Buscar queda en un solo campo (nombre, número o expansión), sin el título `BUSCAR`, sin el aviso de sesión y sin la línea de tipo de cambio. En vacío muestra cartas destacadas reales con precio. `Iniciar sesión` abre un modal de correo, Google, Apple y Microsoft. En escritorio la navegación pasa al navbar y el escáner queda como botón secundario; en móvil se conserva la barra inferior. El contenido usa `max-w-[1440px]`. Entrar a una expansión escribe `/expansiones/:setId` en el historial, así que Atrás vuelve al listado. Las portadas de expansión hacen zoom al pasar el cursor. El tema claro usa texto `#4D7C0F` y relleno `#A3E635`.
- **Archivos tocados:**
  - `index.html`
  - `src/index.css`
  - `src/App.tsx`
  - `src/components/AuthModal.tsx`
  - `src/context/authDialog.tsx`
  - `src/features/search/SearchPanel.tsx`
  - `src/features/binders/ActiveBinderBar.tsx`
  - `src/features/sets/SetExplorer.tsx`
  - `src/features/sets/SetDetailView.tsx`
  - `src/features/sets/expansionRoute.ts`
  - `src/services/sets.ts`
  - `docs/CHANGELOG.md`

## 2026-12-18 — Navbar compacto y búsqueda en vacío

- **Bloque:** Navbar y Buscar > Cartas.
- **Resumen:** El acento primario pasa a lima `#A3E635` con texto `#0B0E0C` en el botón de sesión, el toggle de idioma, la pestaña activa Cartas/Expansiones, el botón de escáner y los pills que aún usaban `#dff25a`. El navbar dice `Iniciar sesión` en una sola línea, sin la leyenda `EN · USD` bajo el logo. Con el buscador vacío aparecen hasta 5 búsquedas recientes (`app-tcg.recentSearches.v1`) y chips populares que disparan la búsqueda al momento. El tipo de cambio queda en una línea discreta con números tabulares.
- **Archivos tocados:**
  - `src/index.css`
  - `src/App.tsx`
  - `src/features/search/SearchPanel.tsx`
  - `src/features/search/CardSheet.tsx`
  - `src/features/sets/SetExplorer.tsx`
  - `src/features/market/MarketPanel.tsx`
  - `src/features/market/CreateListingModal.tsx`
  - `src/features/trade/TradePanel.tsx`
  - `src/features/trade/TradeSources.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-18 — Rebranding a Kardexia

- **Bloque:** Identidad, PWA y navbar.
- **Resumen:** La app pasa a llamarse Kardexia. El isotipo maestro `public/brand/kardexia-icon.png` alimenta los iconos PWA (192 y 512), el apple touch icon y el favicon de 32 px mediante `scripts/generate-brand-icons.py` (Pillow; `sharp` no está en el proyecto). El navbar muestra `<KardexiaLogo variant="full" />`. El manifiesto usa el nombre `Kardexia — Tracker TCG`, `short_name` Kardexia, `theme_color` `#101410` y `background_color` `#0B0E0C`. Títulos en Plus Jakarta Sans y UI en Inter. Los textos visibles de compartir, WhatsApp y referencia de precio dejan el nombre provisional. Se retira el favicon SVG anterior.
- **Archivos tocados:**
  - `scripts/generate-brand-icons.py`
  - `public/icons/icon-192.png`
  - `public/icons/icon-512.png`
  - `public/apple-touch-icon.png`
  - `public/favicon-32x32.png`
  - `public/icon-192.png`
  - `public/icon-512.png`
  - `public/favicon.svg`
  - `public/manifest.webmanifest`
  - `index.html`
  - `src/index.css`
  - `src/components/KardexiaLogo.tsx`
  - `src/App.tsx`
  - `src/features/trade/shareTrade.ts`
  - `src/features/market/ListingDetailModal.tsx`
  - `src/features/market/CreateListingModal.tsx`
  - `src/features/market/MarketPanel.tsx`
  - `vite.config.ts`
  - `docs/CHANGELOG.md`

## 2026-12-18 — Logos locales antes que el reverso de carta

- **Bloque:** Explorador de expansiones.
- **Resumen:** `public/logos/` va primero en la portada. `images.pokemontcg.io` responde 404 con el reverso de la carta, así que esa URL sale de la cadena. Si no hay logo local ni de API, queda el nombre y el código. El catálogo pasa a `app_tcg_sets_v8` y no se guarda si Pokémon TCG no entrega logos. `scripts/check-missing-logos.mjs` lista los sets que todavía necesitan un PNG.
- **Archivos tocados:**
  - `src/services/sets.ts`
  - `src/features/sets/SetLogo.tsx`
  - `public/logos/.gitkeep`
  - `scripts/check-missing-logos.mjs`
  - `docs/CHANGELOG.md`

## 2026-12-18 — Logos por idioma y foto de la ficha

- **Bloque:** Explorador de expansiones y ficha de carta.
- **Resumen:** El logo de cada expansión sigue el idioma activo: inglés pide TCGdex `en` y después el logo de Pokémon TCG; español pide TCGdex `es` y cae al inglés. Delta Reign y la Colección Clásica usan el logo que publica esa API cuando TCGdex no trae archivo. La ficha muestra la imagen del idioma elegido y, en español, cae al inglés si hace falta. La caché del catálogo es `app_tcg_sets_v7`.
- **Archivos tocados:**
  - `src/data/setNamesLatam.ts`
  - `src/services/sets.ts`
  - `src/features/sets/SetLogo.tsx`
  - `src/features/sets/SetExplorer.tsx`
  - `src/features/sets/SetDetailView.tsx`
  - `src/features/search/CardSheet.tsx`
  - `src/components/HoloCard.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-18 — Logos oficiales, precio en el set y tarjetas más claras

- **Bloque:** Explorador de expansiones.
- **Resumen:** La portada usa el logo en español y, si falla, el de inglés; si no hay logo, el símbolo o el nombre. Ya no se usa la foto del sobre ni de una carta. Cada carta del detalle muestra el precio de intercambio en la moneda activa, con una sola consulta de precios por set. El pie queda en nombre, número y rareza, y el `+` pasa a `- 1 +` al tener copias. Se puede buscar y ordenar dentro del set. La caché del catálogo es `app_tcg_sets_v6`.
- **Archivos tocados:**
  - `supabase/functions/tcgcsv-prices/index.ts`
  - `supabase/functions/tcgcsv-prices/match.ts`
  - `src/services/sets.ts`
  - `src/features/sets/SetLogo.tsx`
  - `src/features/sets/SetExplorer.tsx`
  - `src/features/sets/SetDetailView.tsx`
  - `src/features/search/SearchPanel.tsx`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Portadas y fotos faltantes desde TCGCSV

- **Bloque:** Explorador de expansiones.
- **Resumen:** La portada prueba TCGdex en español, TCGdex en inglés y pokemontcg.io; si esas fallan, `tcgcsv-prices` devuelve la imagen del sobre, la caja o el ETB. Si TCGdex no publicó la foto de una carta, o la imagen falla, el detalle pide una sola vez el mapa de ese set y la completa por número o por nombre. Ya no se piden PNG en `public/sets/`. La caché del catálogo es `app_tcg_sets_v5`.
- **Archivos tocados:**
  - `supabase/functions/tcgcsv-prices/index.ts`
  - `supabase/functions/tcgcsv-prices/match.ts`
  - `src/services/sets.ts`
  - `src/data/setNamesLatam.ts`
  - `src/features/sets/SetLogo.tsx`
  - `src/features/sets/SetExplorer.tsx`
  - `src/features/sets/SetDetailView.tsx`
  - `src/features/search/CardImage.tsx`
  - `docs/ROADMAP.md`
  - `docs/CHANGELOG.md`

## 2026-12-17 — Fotos de TCGCSV por la Edge Function y logos locales

- **Bloque:** Explorador de expansiones.
- **Resumen:** Si TCGdex no trae la foto, o la imagen falla, el explorador pide a `tcgcsv-prices` (`mode: images`) el mapa de número a `imageUrl`. El navegador no llama a TCGCSV. El grupo se elige por código (`me06`, `mep`) o por palabras (`30th` + `classic`, `delta` + `reign`). Si el número impreso es de otro set, como en la Colección Clásica, la foto se casa por nombre. `me06`, `30th-c`, `mep` y `mee` apuntan a `/sets/{id}.png`; si el archivo no está, queda el badge.
- **Archivos tocados:**
  - `supabase/functions/tcgcsv-prices/index.ts`
  - `supabase/functions/tcgcsv-prices/match.ts`
  - `src/services/sets.ts`
  - `src/data/setNamesLatam.ts`
  - `src/features/sets/SetDetailView.tsx`
  - `public/sets/.gitkeep`
  - `docs/CHANGELOG.md`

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
