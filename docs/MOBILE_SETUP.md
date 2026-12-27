# App móvil (Expo) — configuración local

La app móvil vive en `apps/mobile` y comparte lógica con la web a través de `packages/shared`. La web, Vercel y
GitHub Actions siguen en la raíz sin cambios.

## Estructura

| Carpeta | Qué es | Quién la instala |
| :--- | :--- | :--- |
| `src/`, `supabase/`, `api/`, `scripts/` | Web (Vite), Edge Functions y tareas programadas | `npm install` en la raíz (Vercel y Actions) |
| `packages/shared` | TypeScript puro: precios, escáner, textos, errores de acceso y tipos | Nadie: se lee como código fuente |
| `apps/mobile` | App Expo SDK 58 con Expo Router | `npm install` dentro de `apps/mobile` |

**Aislamiento:** la raíz **no** declara `workspaces`. `npm install` o `npm ci` en la raíz nunca instalan Expo ni
React Native, y no hay conflicto de peer dependencies entre `react@^19.3.1` (web) y `react@19.3.0` (que fija SDK 58).
`apps/mobile` tiene su propio `package-lock.json` y su propio `node_modules`.

**Cómo se resuelve `@kardexia/shared`:**

- Web: alias en `tsconfig.json` (`paths`), `vite.config.ts` y `vitest.config.ts` (los dos usan `packages/shared/alias.ts`). `tsx` lee los `paths` de `tsconfig.json`.
- Edge Functions (Deno) y snapshot diario: `src/engine/priceEngine.ts` y `src/lib/currency.ts` reexportan con ruta relativa y extensión `.ts`, sin alias. Por eso `packages/shared` también importa con `.ts`.
- Móvil: `apps/mobile/metro.config.js` (`watchFolders`, `extraNodeModules` y `nodeModulesPaths`) y `paths` en `apps/mobile/tsconfig.json`. No hay paso de compilación.

Regla de `packages/shared`: nada de `window`, `document`, `localStorage`, `import.meta.env`, React ni dependencias.
`packages/shared/tsconfig.json` compila sin las librerías DOM para que un uso así falle.

## Requisitos (Windows)

- Node.js 22 o superior y npm.
- Para Android: [Expo Go](https://expo.dev/go) en el teléfono (misma red Wi‑Fi que la PC) o Android Studio con un emulador.
- iOS solo con Expo Go en un iPhone; compilar para iOS requiere macOS o Expo Build (`eas build`).

## Primera vez (PowerShell)

```powershell
cd D:\app-tcg\apps\mobile
npm install
Copy-Item .env.example .env
notepad .env
```

En `apps/mobile/.env` completa solo los dos valores **públicos** de Supabase → Project Settings → API:

```env
EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<clave anon o publishable>
```

Son los mismos valores que `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` de la web. Nunca pongas la service role
ni otra llave secreta: todo `EXPO_PUBLIC_*` queda dentro de la app instalada. `apps/mobile/.env` está en `.gitignore`.

## Correr la app

```powershell
cd D:\app-tcg\apps\mobile
npx expo start            # QR para Expo Go; `a` abre el emulador de Android
npx expo start --clear    # si cambiaste .env, metro.config.js o packages/shared y no se refleja
```

## Verificaciones

```powershell
# Móvil
cd D:\app-tcg\apps\mobile
npm run typecheck         # tsc --noEmit (incluye packages/shared) y las pruebas con tsconfig.test.json
npm test                  # node --test: recortes, cola de fotos, día de México, almacenamiento, errores, lote guardado, + rápido, portafolio, energías
npm run lint              # expo lint
npm run check:bundle      # expo export --platform android en dist-check/ (ignorado por git)
npx expo install --check  # versiones compatibles con SDK 58

# Web (raíz), igual que antes
cd D:\app-tcg
npx tsc --noEmit
npm run build
npm test
```

## Sesión y acceso

- La sesión de Supabase se guarda en `expo-secure-store` (Keychain / Keystore) en partes de 600 caracteres, porque algunas versiones de iOS rechazan valores de más de ~2048 bytes. Nunca usa `localStorage` ni AsyncStorage.
- No hace falta `react-native-url-polyfill`: Expo ya instala `URL` global (guía de Supabase para SDK 58).
- Iniciar sesión, crear cuenta y `¿Olvidaste tu contraseña?` usan los mismos textos y `friendlyAuthError` de la web.
- `Continuar con Google` abre el navegador de sesión (`expo-web-browser`). El mismo `redirectTo` va a `signInWithOAuth` y a `openAuthSessionAsync`: en Expo Go es `exp://<ip>:<puerto>/--/auth-callback`; en Dev Build o APK es `kardexia://auth-callback`. En Android, Expo Go puede reportar `executionEnvironment: bare` y `linkingUri` vacío; ahí se reconoce por `Application.applicationId` (`host.exp.exponent`) y la URL sale del origen HTTP de Metro. En Metro, `__DEV__` imprime `[auth] Google redirectTo:` y `[auth] Google runtime:`. El cliente usa PKCE (`exchangeCodeForSession`) y, si el retorno trae tokens en el fragmento, `setSession`. La sesión queda en SecureStore.
- En iOS, `Continuar con Apple` usa `expo-apple-authentication` y `supabase.auth.signInWithIdToken`. Apple recibe el nonce en SHA-256; Supabase recibe el nonce en claro. En **Supabase → Authentication → Providers → Apple** hay que tener activo el proveedor y, en Client IDs, el bundle `app.kardexia.mobile` (y el Services ID de la web si algún día se enciende Apple ahí). Cancelar el diálogo no muestra error. El nombre completo solo llega la primera vez: se guarda en los metadatos de Auth y, si cabe, en `profiles.display_name`.
- En **Supabase → Authentication → URL Configuration → Redirect URLs** agrega exactamente estas dos entradas (los comodines cubren Expo Go y el esquema de la app):

```
exp://**
kardexia://**
```

- Los enlaces de confirmación siguen abriendo la web. En un Dev Build o APK, `¿Olvidaste tu contraseña?` pide el retorno `kardexia://restablecer-contrasena`; Expo Go sigue usando `https://kardexia.app/restablecer-contrasena`.

## Estilos

Tokens de `docs/DESIGN.md` en `apps/mobile/src/theme/tokens.ts`, Claro y Oscuro según el sistema
(`userInterfaceStyle: "automatic"`). No usa NativeWind: la versión estable (4.2.7) exige Tailwind v3,
`react-native-css-interop` y el plugin de Babel de Reanimated, sin soporte declarado para SDK 58 / React Native 0.88,
y la v5 (Tailwind v4, como la web) sigue en RC. Con los tokens en un solo archivo, pasar a NativeWind v5 o Uniwind
después solo cambia cómo se aplican.

Fuentes: Space Grotesk (display y títulos) e Inter (texto) con `expo-font` y `@expo-google-fonts/*`. Se importa
cada peso por separado (`@expo-google-fonts/inter/400Regular`) para no meter todos los TTF en el bundle. Los estilos no
usan `fontWeight`: en Android, un peso sobre una fuente propia cae a la del sistema. Precios y conteos con `numeric`
(Inter con `tabular-nums`). El splash se queda hasta que cargan las fuentes y el almacenamiento.

## Escáner

Todo lo que decide qué carta es y cuánto vale está en `packages/shared` y es el mismo código que usa la web:
`scanner/matchPipeline.ts` (`matchScan`), `scanner/pageConsensus.ts`, `scanner/scanClient.ts` (llamadas a `scan-card`),
`catalog/catalogSearch.ts` (`findPrintedCards`, `exactNameFirst`), `pricing/*` y `scanner/scanBatch.ts`
(`itemQuote`: Mercado 100 % y Trato / Efectivo 85 %). Móvil solo pone la cámara, el recorte de la foto y las pantallas.

**Adaptador de plataforma** (`packages/shared/src/platform/platform.ts`): el código compartido no conoce
`localStorage` ni el cliente de Supabase. Cada app llama a `configurePlatform` al arrancar:

- Web (`src/lib/platform.ts`): el cliente de `src/lib/supabase.ts`, `localStorage` / `sessionStorage` y los logos japoneses de `import.meta.glob`.
- Móvil (`apps/mobile/src/lib/platform.ts`): el cliente con SecureStore, una memoria síncrona que escribe en AsyncStorage (prefijo `kx:`) y se lee antes de ocultar el splash, y una memoria de sesión que se pierde al cerrar la app. Logos con `https://kardexia.app/logos/…`.

**Fotos** (`apps/mobile/src/scanner/imagePrep.ts` y `imagePlan.ts`): se decodifican a 2560 px como mucho y con la
orientación EXIF aplicada (`expo-image-manipulator`). `1 carta`: la carta del centro a 1280 px de alto, JPEG 0.85,
más la esquina del número a 512 px. `Página`: 2048 px con 0.88; si pasa de lo que acepta `scan-card`, 1800 px con
0.85 y luego 0.82. Cada carta de la página se recorta por su bbox para `TU FOTO`; sin bbox se ve la foto completa.

**Lecturas que quedan hoy:** no hay endpoint para leerlas sin escanear. La app guarda el `remaining` que devuelve
`scan-card` junto con el día de México (UTC-6, como `mexico_day()` del servidor: cambia a las 06:00 UTC). Antes de la
primera lectura del día muestra el tope del plan (10 gratis, 50 PRO).

**Después de guardar:** `REVISAR LOTE` muestra «N cartas guardadas en {carpeta}» con `Escanear más` y `Ver carpeta`.
El aviso de varias cartas en la foto es informativo (gris, no rojo) y se borra con el siguiente disparo. `BUSCAR
MANUALMENTE` muestra el precio Mercado de cada resultado con `loadSearchQuotes`, igual que Explorar.

**Límites conocidos:**

- `scan-card` no devuelve recuadro en `1 carta`: `TU FOTO` muestra la foto completa con una nota. Si algún día lo manda (`box` o `bbox`), la app ya lo recorta.
- Los logos de sets japoneses dan `null` en móvil (en la web salen de `import.meta.glob`). Expansiones en móvil solo muestra el catálogo occidental.
- Las fotos del lote viven en la caché de la app: el lote no sobrevive a cerrar la app.

## Explorar, ficha de carta y Carpetas

Igual que el escáner, los cálculos viven en `packages/shared` y la web los usa desde ahí:

| Qué | Módulo compartido |
| :--- | :--- |
| Destacadas sin repetidas, sin MX$ 0, número con total oficial y recotización al aparecer | `catalog/featured.ts`, `catalog/exploreCache.ts`, `catalog/searchQuotes.ts` |
| Expansiones: `X/Y cartas` y valor de lo que tienes; precios del detalle iguales a la ficha | `catalog/setOwnership.ts`, `catalog/setEntries.ts`, `catalog/setPrices.ts` |
| Ficha: variante, precio por idioma y condición, título, set, historial a escala NM, gradeadas | `catalog/cardSheet.ts`, `pricing/gradedPrices.ts`, `pricing/priceHistory.ts` |
| Gráficas (curva, área, marcas del eje, punto más cercano) | `pricing/chartGeometry.ts` |
| Hoja `?` de precios (misma que `PriceGuideModal`) | `pricing/priceGuide.ts` |
| Tipos de energía y etapa en español (`Fire` → `Fuego`, `Basic` → `Básico`) | `text/cardEffectText.ts` (`energyTypes`, `stageLabel`) |
| Cotizar en EN si la carta o la expansión no tiene edición en español | `catalog/sets.ts` (`quoteLanguage`, `quoteLanguageForCard`, `quoteLanguageForSet`) |
| `+` rápido y `- 1 +` (solo copias sin gradear), sumar a la misma copia, «Editar carta» | `collection/binderCopies.ts` |
| Precios de la carpeta, vistas previas, portafolio y enlace público | `collection/binderQuotes.ts`, `collection/folderPreviews.ts`, `collection/binderShare.ts`, `pricing/priceChange.ts` |
| Idioma de la carta y moneda (misma clave que la web) | `account/preferences.ts` |

Móvil solo agrega las pantallas (`src/app/(tabs)/index.tsx`, `carta/[id].tsx`, `expansiones/[id].tsx`,
`(tabs)/carpetas.tsx`, `carpetas/[id].tsx`), los stores con `useSyncExternalStore` (`prefs/preferences.ts`,
`collection/binderStore.ts`) y los hooks delgados de `collection/useBinderQuotes.ts`. Nada de React en
`packages/shared`: Metro resolvería el React de la raíz y habría dos copias.

Paquetes nativos nuevos, instalados con `npx expo install` y disponibles en Expo Go: `react-native-svg` (gráficas e
ícono de carta), `expo-clipboard` (`Copiar enlace` de una carpeta pública), `expo-auth-session`, `expo-application` y `expo-web-browser`
(`Continuar con Google`).

## Probar Explorar, la ficha y Carpetas (PowerShell)

```powershell
cd D:\app-tcg\apps\mobile
npm install                 # trae react-native-svg y expo-clipboard
npx expo start --clear      # escanea el QR con Expo Go
```

1. **Explorar:** cambia `ES-LATAM | EN` y la moneda. Busca `4/102`, `80/128`, `151 205`, `flabebe` y un set (`Obsidian Flames`). `Mezclar` pide otro lote de Destacadas.
2. Toca una carta: la ficha abre como modal. Cambia variante, EN / ES-LATAM, condición y rango `1M 3M 6M 1A`; `?` explica los precios. En `Gradeadas` elige PSA 10 (con sesión).
3. `+ Agregar a carpeta` o el `+` de la cuadrícula: pasa a `- 1 +`. Una copia gradeada nunca la cambia el `+` rápido.
4. **Explorar → Expansiones:** la barra verde avanza con tus cartas; el detalle muestra los mismos precios que la ficha.
5. **Carpetas:** `+ Nueva carpeta` (Free hasta 5). En una carpeta: `Privada | Pública`, `ⓘ`, copiar o compartir el enlace, `⋯` para editar o eliminar. `Resumen` con la gráfica y `Más valiosas`; `Cartas` con filtro, `- 1 +` y `⋯` para editar, mover o quitar.

## Expo Go o Dev Build

`npx @expo/agent-cli status` reporta **Expo Go compatible**: cámara, Galería, `expo-image-manipulator`, fuentes,
splash, AsyncStorage, `expo-crypto`, SecureStore, `react-native-svg`, `expo-clipboard`, `expo-auth-session` y
`expo-web-browser` y `expo-application` vienen en Expo Go para SDK 58.

| | Expo Go | Dev Build (`eas build --profile development` o `npx expo run:android`) |
| :--- | :--- | :--- |
| Escanear, Galería, `REVISAR LOTE`, guardar | Sí | Sí |
| Textos de permisos en español de `app.json` | No: Expo Go muestra los suyos | Sí |
| Splash e ícono propios | No | Sí |

Para Explorar, Carpetas, Escáner, Mercado, Perfil y Cambios basta Expo Go. RevenueCat y las compras de Google Play solo funcionan en un Dev Build o APK: en Expo Go el wrapper detecta que no hay módulo nativo y no cierra la app.

## Primer APK preview con EAS (PowerShell)

La primera vez hay que entrar a Expo y cargar las variables públicas en el proyecto de EAS. No subas `.env` ni llaves secretas. Sustituye cada placeholder por el valor real: si dejas `https://<ref>.supabase.co` o `<clave anon o publishable>`, el APK abre y Supabase no inicializa.

```powershell
cd D:\app-tcg\apps\mobile
npx eas-cli@latest login
npx eas-cli@latest env:set preview --name EXPO_PUBLIC_SUPABASE_URL --value "https://<ref>.supabase.co" --visibility plaintext
npx eas-cli@latest env:set preview --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "<clave anon o publishable>" --visibility plaintext
npx eas-cli@latest env:set preview --name EXPO_PUBLIC_REVENUECAT_ANDROID_KEY --value "<llave publica Android de RevenueCat>" --visibility plaintext
npx eas-cli@latest env:set preview --name EXPO_PUBLIC_REVENUECAT_IOS_KEY --value "<llave publica iOS de RevenueCat>" --visibility plaintext
npx eas-cli@latest env:set production --name EXPO_PUBLIC_SUPABASE_URL --value "https://<ref>.supabase.co" --visibility plaintext
npx eas-cli@latest env:set production --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "<clave anon o publishable>" --visibility plaintext
npx eas-cli@latest build --platform android --profile preview
```

`preview` genera un APK instalable sin Metro. `development` genera un Dev Build (`developmentClient`) también en APK. `production` genera el AAB para Google Play y sube el `versionCode` solo.

Para iOS, con las mismas variables públicas en el entorno de EAS:

```powershell
npx eas-cli@latest build --platform ios --profile preview
npx eas-cli@latest build --platform ios --profile production
```

`preview` de iOS es distribución interna (hace falta cuenta de Apple y dispositivos registrados). `production` genera el IPA para App Store. El bundle es `app.kardexia.mobile`. Sign in with Apple exige un build nativo: Expo Go en iPhone sirve para probar el flujo, pero la tienda pide el binario de EAS.

## Eliminar cuenta

La Edge Function `delete-account` ya está en el repo y desplegada (`verify_jwt: true`). Borra solo la cuenta del JWT. Si hay que volver a publicarla:

```powershell
cd D:\app-tcg
supabase functions deploy delete-account
```

En la app: **Perfil → Ajustes → Zona de peligro → Eliminar cuenta**. Hay que escribir `ELIMINAR`. Después se limpia el teléfono y se vuelve a Iniciar sesión. Si la cuenta paga PRO en Google Play o App Store, hay que cancelar esa suscripción en la tienda: borrar la cuenta no detiene el cobro.

SDK 58 fija `react-native-reanimated` 4.7.1, `react-native-worklets` 0.13.3 y `react-native-gesture-handler` ~3.3.0. Esas tres van en `apps/mobile/package.json` porque `expo-router` las pide como peers. Si npm sube Worklets a 0.15, el APK falla en Gradle: `expo-modules-core` 58.2.4 no define `WORKLETS_STABLE_API_TARGET`.

En RevenueCat, `app_user_id` es `auth.users.id` (`Purchases.logIn`). El entitlement es `kardexia_pro` y el SKU `kardexia_pro_monthly`. Las llaves de `.env.example` van vacías a propósito.

## Mercado, Perfil y Cambios

- **Mercado:** Producto Cerrado (Amazon MX y vendedores verificados), Cartas y Tiendas (`list_stores()`, sin `owner_id`). El país por defecto es MX.
- **Perfil:** Resumen, Mi tienda, Ajustes y PRO. Watchlist y Cambios se abren desde Resumen.
- **Cambios:** Yo doy / Yo recibo, desde carpetas o el catálogo. También desde `Agregar a intercambio` en la ficha.

## Probar el escáner en el teléfono (PowerShell)

```powershell
cd D:\app-tcg\apps\mobile
npm install                 # solo la primera vez o si cambió package.json
npx expo start --clear      # escanea el QR con Expo Go (Android) o la cámara (iPhone)
```

1. Entra a **Perfil** e inicia sesión con correo, con `Continuar con Google` o, en iPhone, con `Continuar con Apple`. Antes, en Supabase → Authentication → URL Configuration → Redirect URLs deben estar `exp://**` y `kardexia://**`.
2. **Escanear** → permite la cámara → `1 carta` → dispara. Puedes disparar otra mientras la píldora dice `Analizando carta…`.
3. `Galería` → elige una foto de una carta o, con PRO, una página en modo `Página`.
4. `SIGUIENTE →` → `REVISAR LOTE`: toca una fila para el detalle, cambia a una alternativa o usa `BUSCAR MANUALMENTE` (`charizard`, `4/102`).
5. `Guardar N cartas` → elige o crea una carpeta. Revisa en **Carpetas** (o en la web) que se guardaron.

Si el teléfono no ve la PC, usa `npx expo start --tunnel`. Si negaste la cámara, la pantalla muestra `Abrir ajustes`.
