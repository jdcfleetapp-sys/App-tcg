# Tracker de Cartas Pokémon TCG (EN / ES-LATAM) — Documentación y Hoja de Ruta

## 1. Visión del Producto

Crear una **Web App / PWA** (*mobile-first*) enfocada en el mercado de **México y Latinoamérica** que resuelva las principales fricciones del coleccionista actual:

1. **Precios reales en MXN** diferenciando **Inglés (`EN`)** y **Español Latinoamericano (`ES-LATAM`)**, con desglose claro para **Intercambio (Trade)**, **Venta Directa (Efectivo)** y **Referencia en Tienda**.
2. **Escáner "Cero Fricción" y Modo Apertura:** Detección automática sin presetear el juego, escaneo continuo en video para calcular la rentabilidad de un sobre en vivo, y gestión ágil de **carpetas virtuales compartibles** por enlace.
3. **Radar de Producto Cerrado en México** (con cálculo automático de **costo por sobre**) y enlaces de afiliado para generar monetización temprana ($1,000–$2,000 MXN/mes libres para reinversión o colección).

## 2. Arquitectura y Stack Técnico (Costo inicial: $0)

* **Frontend (Web + PWA):** React + TypeScript + Vite + Tailwind CSS (instalable en celular y con acceso directo a la cámara vía `getUserMedia`).
* **Backend y Base de Datos:** Supabase (PostgreSQL, Auth con Google en 1 clic y Edge Functions).
* **Despliegue:** Vercel (conectado a GitHub).
* **Fuentes de Datos Iniciales:**
  * **Catálogo bilingüe + Precios base:** `TCGdex API` (gratuita, sin API key, con datos de TCGplayer en USD y Cardmarket en EUR).
  * **Tipo de cambio diario:** `open.er-api.com` (USD $\to$ MXN y EUR $\to$ MXN).
  * **Capa Local MX:** Conector modular para tiendas mexicanas en **Shopify** (`/search/suggest.json` / `/products.json`) y **WooCommerce** (`/wp-json/wc/store/v1/products`).

### Estructura de Carpetas Sugerida

```text
src/
├── engine/          # Lógica pura de cálculo de precios (priceEngine.ts)
├── services/        # Clientes para TCGdex, tipo de cambio, tiendas MX y Supabase
├── features/
│   ├── search/      # Buscador bilingüe inteligente y Ficha Dual (EN / ES-LATAM)
│   ├── scanner/     # Auto-escáner de cámara, Modo Apertura (video) y Pre-grading futuro
│   ├── binders/     # Carpetas virtuales, valor total y links compartibles
│   ├── trade/       # Calculadora de intercambios
│   ├── sealed/      # Radar de producto cerrado y costo por sobre
│   └── simulator/   # Simulador de sobres en español y MXN
supabase/
├── migrations/      # Esquema SQL (profiles, binders, binder_cards, card_prices_cache, sealed_products)
└── functions/       # Edge Functions (scan-card, sync-prices)
```

## 3. Motor de Precios (`priceEngine.ts`)

### A. Precio Base en Inglés (`EN`)

$$\text{Base\_EN (MXN)} = \text{TCGplayer\_MarketPrice} \times \text{TC\_USD\_MXN}$$

### B. Precio Base en Español (`ES-LATAM`)

1. **Referencia Internacional (`Ref_ES`):**
   $$\text{Ref\_ES} = \min\Big(\text{Cardmarket\_Trend} \times \text{TC\_EUR\_MXN},\; \text{Base\_EN} \times k_{\text{tipo}}\Big)$$
   * Factores $k_{\text{tipo}}$: Competitivas (`0.92`), Colección (`0.80`), Bulk (`0.70`).
2. **Fusión con Mercado Local:**
   * **Filtro anti-outliers:** Se descartan precios locales $< 0.4 \times \text{Ref\_ES}$ o $> 2.0 \times \text{Ref\_ES}$.
   * **Mediana local:** Se usa la mediana (nunca promedio) de las muestras válidas.
   * **Peso dinámico ($w$):** $0$ muestras $\to 0$, $1\text{–}2 \to 0.4$, $3\text{–}4 \to 0.75$, $5+ \to 1.0$.
   $$\text{Precio\_LATAM} = (w \times \text{Mediana\_Local}) + \big((1 - w) \times \text{Ref\_ES}\big)$$
3. **Semáforo de Confianza:**
   * **Mercado LATAM:** $w \ge 0.75$
   * **Referencia Híbrida:** $0 < w < 0.75$
   * **Estimado ES:** $w = 0$

### C. Desglose de Negociación y Condición

* **Valor de Intercambio (Trade):** $100\%$ del precio base.
* **Venta Directa (Efectivo):** Rango del $80\%\text{–}85\%$.
* **Referencia en Tienda:** $120\%$.
* **Multiplicadores de Estado:** `NM: 1.00`, `LP: 0.85`, `MP: 0.70`, `HP: 0.50`, `DMG: 0.30`.

## 4. Diseño del Escáner Avanzado y Validación Virtual

### A. Escáner "Cero Fricción" (Auto-detección)

A diferencia de apps tradicionales como TCGplayer que obligan a presetear el juego antes de abrir la cámara:

* **Detección local de estabilidad:** El navegador analiza el flujo de video localmente cada ~300 ms (Canvas / OpenCV.js) para detectar un rectángulo con proporción de carta quieto dentro del marco durante medio segundo y disparar la captura automáticamente sin apretar botones.
* **Identificación integral por visión IA ligera:** Una Edge Function en Supabase recibe la imagen comprimida (~512px) y devuelve un JSON estricto con: **juego**, **idioma (`ES` / `EN`)**, **nombre**, **número (`148/128`)** y **variante/rareza**.
* **Preparado para Multi-TCG:** Si se escanea una carta de otro juego (Magic, One Piece, etc.), la app la reconoce y muestra un aviso limpio en lugar de arrojar un error o una coincidencia falsa.

### B. Modo Apertura (Escaneo continuo en video para rentabilidad de sobres)

* **Cómo funciona sin disparar costos:** No se envía video continuo a la IA. El detector local vigila cuándo cambia la carta frente a la cámara, espera ~0.7 segundos de estabilidad y realiza **un solo disparo** por carta nueva.
* **Filtro anti-duplicados:** Ignora lecturas consecutivas del mismo `cardId` hasta que la carta salga del encuadre.
* **Contador de rentabilidad en vivo:** El usuario ingresa o selecciona el costo del sobre (ej. `$88 MXN`) y la interfaz suma cada carta escaneada en tiempo real (`Costo: $88 MXN | Llevas: $310 MXN (+252%)`), con botón final para guardar toda la apertura en una carpeta.

### C. Validación Virtual / Pre-grading (Módulo futuro)

Herramienta orientativa para ayudar al coleccionista a decidir si vale la pena enviar una carta a gradear (PSA, CGC, BGS), dividida según viabilidad técnica:

* **Centrado (Izquierda/Derecha y Arriba/Abajo) — Muy viable:** Medición geométrica de márgenes en píxeles (OpenCV.js o líneas guía ajustables) para calcular la proporción exacta (ej. `52/48`) y validar si entra en rango de PSA 10 (`55/45` en frente).
* **Bordes y esquinas (*whitening*) — Viable a nivel orientativo:** Requiere colocar la carta sobre un fondo oscuro liso y buena iluminación para detectar desgaste blanco en bordes traseros o esquinas.
* **Superficie (rayones en foil, micro-abolladuras) — Límite real:** Una sola toma de cámara móvil no detecta rayones finos a contraluz; por ello siempre se presentará como **"Pre-grading estimado"** y no como calificación oficial.

## 5. Principios de Interfaz (UX Mobile-First)

Para superar la complejidad visual de tablas saturadas como las de PreciosTCG:

* **Barra de búsqueda inteligente única:** Entiende búsquedas mixtas (`"greninja 148"`, `"30 aniversario"`, nombres en español o inglés) sin obligar a llenar filtros previos.
* **Botón de escáner flotante:** Acceso en 1 toque desde la barra inferior en cualquier pantalla.
* **Ficha de carta limpia:** Imagen principal arriba, *switch* rápido `ES-LATAM / EN`, pastillas de estado (`NM`, `LP`, `MP`) y los 3 precios clave con semáforo de confianza; detalles secundarios (gráfica, tiendas, ofertas del set) al hacer scroll.

## 6. Hoja de Ruta (Roadmap por Fases)

| Fase | Objetivo | Entregables Clave |
| :--- | :--- | :--- |
| **Fase 0: Cimientos y UX Base** *(Días 1–2)* | Dejar la arquitectura y el esqueleto *mobile-first* listos sin retrabajo. | Repo React + Vite + Tailwind (PWA), barra inferior con botón flotante de escáner, conexión a Supabase, Login con Google y esquema SQL con caché bajo demanda (`card_prices_cache`, `profiles`, `binders`, `binder_cards`, `sealed_products`). |
| **Fase 1: Cotizador, Carpetas y Escáner Cero Fricción** *(Semanas 1–2)* | Lanzar el núcleo diario del coleccionista sin fricción. | Barra de búsqueda inteligente única, Ficha Dual limpia (`EN / ES-LATAM` + estados + 3 precios), **Escáner automático** (detección local de estabilidad sin apretar botón + Edge Function que identifica juego, idioma, número y variante sin presetear TCG), **Carpetas virtuales** (valor total en MXN + link público) y **Calculadora de cambios**. |
| **Fase 2: Modo Apertura y Monetización Temprana** *(Semana 3)* | Activar la función viral de sobres y los primeros $1,000–$2,000 MXN/mes. | **Modo Apertura en video** (escaneo continuo con detección de cambio de carta, filtro anti-duplicados y contador de rentabilidad en vivo sobre el costo del sobre), **Radar de Producto Cerrado** (costo real por sobre), enlaces de afiliado (Amazon MX / Mercado Libre) y conector de tiendas MX (Shopify/Woo). |
| **Fase 3: Simulador, Tiendas y Pre-grading (Nivel 1)** *(Mes 2)* | Aumentar retención orgánica e ingresos fijos. | **Simulador de sobres** 100% en español y MXN (superando a PullRates), espacios patrocinados para tiendas locales verificadas y **Pre-grading virtual — Fase 1** (medidor geométrico de centrado Izq/Der y Arr/Abajo con referencia PSA 10 `55/45`). |
| **Fase 4: Escala y Funciones Avanzadas** *(Mes 3+)* | Profundizar diferenciación con comunidad activa. | **Pre-grading virtual — Fase 2** (análisis orientativo de bordes y esquinas/*whitening* sobre fondo oscuro), expansión Multi-TCG aprovechando el escáner ya preparado y evaluación del módulo tipo *Hitazos*. |

## 7. Benchmark e Inspiración: Apps Recomendadas y Hallazgos

### A. Portafolio, UX y Calculadora de Cambios

1. **Collectr** *(iOS / Android)*
   * **Qué mirar:** Estándar en diseño de portafolio, gráfica del valor total, separación de *Singles* y *Producto Sellado*, y fluidez del **Trade Analyzer**.
   * **Qué evitar:** Muros de pago agresivos y falta de precios reales en español LATAM.
2. **Dex** *(iOS / Web)*
   * **Qué mirar:** Interfaz limpia, organización por sets, progreso de colección (ej. `45/128`) y vista de carpeta visual (*binder view*).
3. **MonPrice** *(iOS / Android)*
   * **Qué mirar:** Perfil público compartible por enlace y selector entre fuentes de precio (TCGplayer vs. Cardmarket).

### B. Escáner de Cartas

4. **TCGplayer App** *(iOS / Android)*
   * **Qué mirar:** Velocidad de escaneo en lote (*batch scanning*) y suma rápida de totales.
   * **Oportunidad detectada:** Obliga a presetear el juego (Pokémon, Magic, etc.) antes de escanear; nuestra app eliminará ese paso con detección automática.
5. **Shiny / MyDex TCG** *(iOS / Android)*
   * **Qué mirar:** Experiencia fluida de escaneo continuo mientras se abre un sobre y resumen visual inmediato con sonido/contador de valor.

### C. Radar de Precios y Monetización en LATAM

6. **TCGRadar Chile** *(Web: `tcgradar.cl`)*
   * **Qué mirar:** Mejor referente de negocio en español: comparador de tiendas locales, stock y alertas de ofertas.
7. **PreciosTCG** *(Web: `preciostcg.com`)*
   * **Qué mirar:** Conversión a moneda local e integración de tiendas locales patrocinadas.
   * **Oportunidad detectada:** Mejorar significativamente la interfaz para hacerla más limpia, intuitiva y *mobile-first*.

### D. Simulador de Sobres

8. **PullRates** *(Web)*
   * **Qué mirar:** Apertura de sobres virtuales con probabilidades reales y resumen de "costo del sobre vs. valor obtenido".
   * **Oportunidad detectada:** Está 100% en inglés y USD; lanzarlo en español y MXN conectado a ofertas locales es una ventaja directa.