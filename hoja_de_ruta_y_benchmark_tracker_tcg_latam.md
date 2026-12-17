# Tracker de Cartas Pokémon TCG (EN / ES-LATAM) — Documentación y Hoja de Ruta

## 1. Visión del Producto
Crear una **Web App / PWA** enfocada en el mercado de **México y Latinoamérica** que resuelva las tres grandes fricciones del coleccionista actual:
1. **Precios reales en MXN** diferenciando **Inglés (`EN`)** y **Español Latinoamericano (`ES-LATAM`)**, con desglose claro para **Intercambio (Trade)**, **Venta Directa (Efectivo)** y **Referencia en Tienda**.
2. **Gestión ágil de colección** mediante un **escáner con cámara** (que detecte nombre, número e idioma) y **carpetas virtuales compartibles** por enlace.
3. **Radar de Producto Cerrado en México** (con cálculo automático de **costo por sobre**) y enlaces de afiliado para generar monetización temprana ($1,000–$2,000 MXN/mes libres para reinversión o colección).

---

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
│   ├── search/      # Buscador bilingüe y Ficha Dual (EN / ES-LATAM)
│   ├── scanner/     # Escáner de cámara + Edge Function de visión
│   ├── binders/     # Carpetas virtuales, valor total y links compartibles
│   ├── trade/       # Calculadora de intercambios
│   └── sealed/      # Radar de producto cerrado y costo por sobre
supabase/
├── migrations/      # Esquema SQL (profiles, binders, binder_cards, card_prices_cache, sealed_products)
└── functions/       # Edge Functions (scan-card, sync-prices)
```

---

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

---

## 4. Hoja de Ruta (Roadmap por Fases)

| Fase | Objetivo | Entregables Clave |
| :--- | :--- | :--- |
| **Fase 0: Cimientos** *(Días 1–2)* | Preparar la base sin retrabajo. | Repo React + Vite + Tailwind, conexión a Supabase, Login con Google y esquema SQL con caché bajo demanda (`card_prices_cache`). |
| **Fase 1: MVP Core** *(Semanas 1–2)* | Lanzar la utilidad que engancha al coleccionista. | Buscador bilingüe + Ficha Dual `EN / ES-LATAM`, **Escáner con cámara** (detección de carta e idioma), **Carpetas virtuales** (valor total en MXN + link público) y **Calculadora de cambios**. |
| **Fase 2: Monetización Temprana** *(Semana 3)* | Generar los primeros $1,000–$2,000 MXN/mes. | **Radar de Producto Cerrado** (costo por sobre en sets recientes), enlaces de afiliado (Amazon MX / Mercado Libre) en radar y fichas, y conector de tiendas MX (Shopify/Woo). |
| **Fase 3: Viralidad y Escala** *(Mes 2+)* | Aumentar retención y tráfico orgánico. | **Simulador de sobres** en español con valores en MXN, espacios patrocinados para tiendas locales verificadas y evaluación del módulo tipo *Hitazos*. |

---

## 5. Benchmark e Inspiración: Apps Recomendadas para Probar

Te recomiendo probar estas apps divididas por categoría y anotar qué flujos, pantallas o detalles visuales te gustaría adaptar a tu proyecto:

### A. Portafolio, UX y Calculadora de Cambios
1. **Collectr** *(iOS / Android)*
   * **Qué mirar:** Es el estándar de la industria en diseño de portafolio. Fíjate en cómo muestra la **gráfica del valor total de tu colección**, cómo separa *Singles* de *Producto Sellado* y la fluidez de su **Trade Analyzer** (calculadora de cambios).
   * **Qué evitar:** Sus muros de pago agresivos y la falta de precios reales en español LATAM.
2. **Dex** *(iOS / Web)*
   * **Qué mirar:** Posiblemente la interfaz más limpia y bonita para coleccionistas de Pokémon. Observa cómo organiza los **sets, el progreso de colección (ej. 45/128)** y las vistas de carpeta visual (*binder view*).
3. **MonPrice** *(iOS / Android)*
   * **Qué mirar:** Cómo manejan el **perfil público compartible** (link para enseñar tus cartas en grupos) y el selector para comparar fuentes de precio (TCGplayer vs. Cardmarket).

### B. Escáner de Cartas
4. **TCGplayer App** *(iOS / Android)*
   * **Qué mirar:** Su velocidad de escaneo en lote (*batch scanning*) y cómo te deja ir sumando cartas rápido a una lista para calcular el total en segundos.
5. **Shiny** *(iOS / Android)*
   * **Qué mirar:** La experiencia de usuario del escáner móvil moderno y cómo presentan el resumen visual de la carta recién escaneada con botones de acción rápida.

### C. Radar de Precios y Monetización en LATAM
6. **TCGRadar Chile** *(Web: `tcgradar.cl`)*
   * **Qué mirar:** Es tu mejor referente de negocio en español. Observa cómo estructuran el **comparador de tiendas locales**, las etiquetas de stock y su modelo de alertas de ofertas.
7. **PreciosTCG** *(Web: `preciostcg.com`)*
   * **Qué mirar:** Cómo presentan precios convertidos a moneda local y cómo integran a las **tiendas locales patrocinadas** sin que se vea invasivo.

### D. Simulador de Sobres (Para Fase 3)
8. **PullRates** *(Web)*
   * **Qué mirar:** La experiencia de abrir sobres virtuales con **probabilidades reales** y el resumen final de "costo del sobre vs. valor de lo que te salió" (el gancho perfecto para poner tu botón de afiliado).

---

### Checklist rápido mientras las pruebas
Cuando abras cada app, anota en 3 líneas:
* ¿Qué te hizo decir *"qué cómodo está esto"*?
* ¿En qué momento te dio flojera o te frustró?
* ¿Cómo se vería esa misma función adaptada a **pesos mexicanos y español LATAM**?