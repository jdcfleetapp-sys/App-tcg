# DESIGN.md — Kardexia

Guía de identidad visual, tokens de diseño y arquitectura de interfaz para **Kardexia** (`kardexia.app`).  
Aplica tanto a la **PWA** (Buscador, Expansiones, Carpetas, Cambios, Mercado, Escáner) como a la **Landing Page pública (`/`)**.

---

## 1. Identidad de Marca

- **Nombre:** Kardexia
- **Dominio:** `kardexia.app`
- **Redes sociales:** `@kardexiatcg`
- **Tagline principal:** *Tu colección TCG, valuada en tiempo real.*
- **Personalidad:** Precisa, comercial, limpia y rápida. Cero estética genérica de IA (sin gradientes neón saturados, sin vidrio excesivo ni textos largos de relleno).
- **Alcance:** Multi-TCG desde el diseño (hoy Pokémon TCG; escalable a One Piece, Yu-Gi-Oh!, Digimon, Magic, Lorcana).

---

## 2. Logotipo e Isotipo (Opción A — La "K" de Cartas)

- **Concepto:** Una **K** geométrica minimalista donde el trazo vertical izquierdo representa el lomo de una carpeta/carta y las dos diagonales derechas forman el contorno limpio de **dos cartas desplegadas en abanico**.
- **Reglas de uso:**
  - **PWA Icon (`192x192`, `512x512`) y Favicon:** Isotipo en lima eléctrico (`#A3E635`) sobre fondo obsidiana (`#101410`) con esquinas redondeadas.
  - **Navbar (Modo Oscuro):** Isotipo `#A3E635` + wordmark `Kardexia` en `#F4F7F5` (Space Grotesk Bold, tracking `-0.02em`).
  - **Navbar (Modo Claro):** Isotipo `#111613` (con acento opcional `#4D7C0F`) + wordmark `Kardexia` en `#111613`.
  - **Checklists PDF y Resúmenes de Intercambio:** Versión monocromática en negro o gris neutro `#5C6961` para impresión limpia.

---

## 3. Paleta de Colores (Modo Oscuro + Modo Claro)

Ambos temas son ciudadanos de primera clase. El **Modo Oscuro** es ideal para resaltar el arte de las cartas en la app; el **Modo Claro** ofrece una lectura editorial ultra limpia (especialmente en la Landing y en tablas/listas largas).

| Token CSS | Modo Oscuro (Default App) | Modo Claro (Editorial / Landing) | Uso principal |
| :--- | :--- | :--- | :--- |
| `--bg-base` | `#0B0E0C` | `#F6F7F9` | Fondo principal de página |
| `--bg-subtle` | `#101410` | `#F3F4F7` | Controles y bloques dentro de una tarjeta, secciones alternadas y marcos de capturas |
| `--bg-surface` | `#141916` | `#FFFFFF` | Tarjetas de cartas, expansiones, modales y dropdowns |
| `--bg-raised` | `#0B0E0C` | `#FFFFFF` | Barra superior, barra inferior, pestañas en píldora y campos de texto |
| `--border-subtle` | `#232B26` | `#E6E8EC` | Bordes de tarjetas y divisores finos |
| `--text-primary` | `#F4F7F5` | `#111613` | Títulos, nombres de cartas y precios |
| `--text-secondary` | `#8E9B93` | `#55615A` | Rarezas, números de set, fechas y subtítulos |
| `--accent-bg` | `#A3E635` | `#A3E635` | Botones primarios (pill), badges activos y CTA del escáner |
| `--accent-fg` | `#0B0E0C` | `#111613` | Texto sobre `--accent-bg` (siempre oscuro para máximo contraste) |
| `--accent-text` | `#A3E635` | `#4D7C0F` | Enlaces, indicadores activos y texto destacado sobre fondo base |
| `--status-up` | `#22C55E` | `#15803D` | Tendencia positiva / ganancia |
| `--status-down` | `#EF4444` | `#DC2626` | Tendencia negativa / pérdida |
| `--chart-1` | `#7BA428` | `#4D7C0F` | Primera serie de una gráfica (lima ajustado para rellenos) |
| `--chart-2` | `#3987E5` | `#2A78D6` | Segunda serie |
| `--chart-3` | `#D95926` | `#EB6834` | Tercera serie |

> **Superficies en Modo Claro:** la página es gris muy suave (`--bg-base`) y cada sección principal va en una tarjeta blanca (`--bg-surface`) con borde de `1px` (`--border-subtle`) y `rounded-2xl`. En Modo Oscuro `--bg-raised` es igual a `--bg-base`. La app móvil usa los mismos valores en `apps/mobile/src/theme/tokens.ts`.

> **Regla de contraste en Modo Claro:** Nunca usar `#A3E635` como color de texto sobre blanco. Para texto o íconos sueltos sobre blanco usar siempre `#4D7C0F` o `#111613`. Reservar `#A3E635` para rellenos de botón/pill con texto `#111613`.

---

## 4. Tipografía y Jerarquía

- **Display / Títulos:** `Plus Jakarta Sans` o `Space Grotesk` (`600`, `700`, `800`).
  - Tracking apretado en títulos grandes: `-0.025em` a `-0.03em`.
  - Interlineado compacto: `1.08` a `1.15`.
- **UI / Cuerpo:** `Inter` (`400`, `500`, `600`).
  - Interlineado cómodo para lectura: `1.5`.
- **Números, Precios y Contadores:** Obligatorio `font-variant-numeric: tabular-nums` en precios (`MX$`, `USD`), porcentajes y progreso de sets (`30/196`).

---

## 5. Principios de Diseño (Anti-Saturación)

1. **Aire y espacio en blanco:** Espaciado generoso entre secciones (`py-20` a `py-28` en landing; `gap-4`/`gap-6` en grids de la app). Nada debe verse apretado.
2. **Cero texto residual:** Cada bloque comunica una sola idea. En la landing, máximo **1 titular + 1 subtítulo corto** o **1 titular + 3 bullets concisos**.
3. **El producto es el protagonista:** En lugar de ilustraciones genéricas, mostrar componentes reales de la app (ficha con precio en MXN, escáner, calculadora de cambios, progreso de expansión) dentro de contenedores suaves (`--bg-subtle`) con sombra sutil.
4. **Superficies limpias:** Bordes finos de `1px` (`--border-subtle`), radios consistentes (`rounded-2xl` en contenedores grandes, `rounded-xl` en tarjetas, `rounded-full` en botones CTA y filtros).

---

## 6. Estructura de la Landing Page (`/`)

Diseñada con estética editorial limpia (modo claro por defecto o respetando el tema elegido):

1. **Navbar minimalista (sticky):** Isotipo + `Kardexia` a la izquierda; botón `Entrar a la app` (pill negro en modo claro / lima en modo oscuro) + selector de tema a la derecha.
2. **Hero centrado:**
   - Titular grande y directo (ej. *"Cotiza, escanea e intercambia tus cartas sin perder valor"*).
   - Subtítulo de 1 línea explicando soporte `ES-LATAM / EN` y precios en `MXN / USD`.
   - CTA principal en pill (`Abrir Kardexia gratis`) + CTA secundario discreto (`Explorar expansiones`).
   - Debajo: **vista previa limpia de la app** (mockup interactivo o captura nítida) enmarcada con un acento gráfico sutil de fondo.
3. **Franja de respaldo / juegos y fuentes:** Tira monocromática limpia (ej. Pokémon TCG, precios TCGCSV, ES-LATAM, MXN/USD, PWA móvil).
4. **Bloques de valor alternados (2 columnas, zig-zag):**
   - **Bloque 1:** Precios reales en MXN/USD + Gráfica histórica (captura izquierda / texto + 3 bullets derecha).
   - **Bloque 2:** Escáner por cámara en lote + Carpetas compartibles `/c/...` (texto izquierda / captura derecha).
   - **Bloque 3:** Calculadora de cambios justa + Checklist PDF descargable (captura izquierda / texto derecha).
5. **Bento de métricas (3 tarjetas limpias):** Números grandes con `tabular-nums` en tarjetas `--bg-subtle` (ej. `+150 expansiones`, `ES-LATAM + EN`, `100% gratis para coleccionar`).
6. **Bloque de Creadores / Showcase LATAM:** Tarjeta destacada con cita corta y perfil de coleccionista/creador.
7. **CTA final centrado + Footer minimalista:** Titular corto + botón pill + links legales y redes `@kardexiatcg` en una sola línea.