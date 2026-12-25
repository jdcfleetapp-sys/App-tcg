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
npm run typecheck         # tsc --noEmit, incluye packages/shared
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
- Los enlaces de confirmación y de nueva contraseña abren la web (`https://kardexia.app/restablecer-contrasena`). Abrirlos dentro de la app con el esquema `kardexia://` queda para la siguiente fase.

## Estilos

Tokens de `docs/DESIGN.md` en `apps/mobile/src/theme/tokens.ts`, Claro y Oscuro según el sistema
(`userInterfaceStyle: "automatic"`). No usa NativeWind: la versión estable (4.2.7) exige Tailwind v3,
`react-native-css-interop` y el plugin de Babel de Reanimated, sin soporte declarado para SDK 58 / React Native 0.88,
y la v5 (Tailwind v4, como la web) sigue en RC. Con los tokens en un solo archivo, pasar a NativeWind v5 o Uniwind
después solo cambia cómo se aplican.

Pendiente: fuentes Space Grotesk e Inter con `expo-font`. Hoy usa la del sistema, con `tabular-nums` en precios.
