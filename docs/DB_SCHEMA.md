# Esquema de base de datos — `app-tcg`

Esquema `public` reconstruido desde `supabase/migrations/` (`001_init.sql` a `034_entitlement_kardexia_pro.sql`). Es el estado que esas migraciones dejan si se aplican en orden.

El MCP de esta sesión apunta a otro proyecto. El esquema remoto de la app (`ouvqxykjvgbqqvdwcvcq`) se aplica y se verifica con la CLI de Supabase.

Extensión: `pgcrypto` en el schema `extensions` (`001`). `gen_random_uuid()` viene de `pg_catalog` (PostgreSQL 17).

Convención de acceso: cada tabla tiene RLS activo. `service_role` ignora RLS. Donde no hay políticas para `anon` / `authenticated`, el Data API no devuelve filas a esos roles aunque alguien les concediera `GRANT` después.

---

## `profiles`

Perfil de la app, una fila por usuario de Auth. La inserta el trigger `on_auth_user_created`; no hay política de `INSERT` para el cliente.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `id` | `uuid` | — | **PK.** FK → `auth.users(id)` `ON DELETE CASCADE` |
| `username` | `text` | — | **Único** (varios `NULL` permitidos). La app ya no lo edita (`032`) |
| `display_name` | `text` | — | Nombre visible (`032`). Público y no único. Check `profiles_display_name_format`: 2 a 30 caracteres, letras latinas, números, espacios y `. _ ' & -` |
| `avatar_url` | `text` | — | Check `profiles_avatar_url_trusted` (`027`): `NULL`, foto propia en el bucket `avatars` o `*.googleusercontent.com` |
| `created_at` | `timestamptz` | `now()` | `NOT NULL` |
| `country_code` | `text` | `'MX'` | `NOT NULL` (`014`). ISO 3166-1 alpha-2 |
| `is_verified_seller` | `boolean` | `false` | `NOT NULL` (`019`). Puede publicar cartas. El cliente no lo puede editar |
| `store_logo_url` | `text` | — | Logo de la tienda (`029`). Check `profiles_store_logo_url_trusted`: `NULL` o un archivo propio en `store-branding`. Solo cambia con `set_store_image()` |
| `store_banner_url` | `text` | — | Banner de la tienda (`029`). Check `profiles_store_banner_url_trusted`, igual que el logo |

**Índices:** PK en `id`; unique en `username`.

**Triggers:** ninguno sobre esta tabla. La fila nace en `auth.users`:

- Trigger `on_auth_user_created` — `AFTER INSERT` en `auth.users`, por fila, ejecuta `public.handle_new_user()`.
- `handle_new_user()` es `SECURITY DEFINER`, `search_path = ''`. Copia `id` y, si viene, `avatar_url` o `picture` de `raw_user_meta_data`; una foto que no sea de confianza se guarda como `NULL` para no impedir el registro (`027`). `ON CONFLICT (id) DO NOTHING`.
- `EXECUTE` revocado a `public`, `anon` y `authenticated`; concedido solo a `supabase_auth_admin`.

**RLS:** activa.

| Política | Comando | Roles | Regla |
| --- | --- | --- | --- |
| `profiles_select_public` | `SELECT` | `anon`, `authenticated` | `using (true)` |
| `profiles_update_own` | `UPDATE` | `authenticated` | `using` / `with check`: `(select auth.uid()) = id` |

**Privilegios:** `SELECT` completo para `authenticated`; `anon` solo lee `id`, `username` (`027`) y `display_name` (`032`), que acompaña a las reseñas. `UPDATE` para `authenticated` solo en `username`, `display_name` (`032`), `avatar_url` y `country_code` (`019`). `INSERT`/`DELETE` del cliente no están concedidos. `service_role`: `SELECT`, `INSERT`, `UPDATE`, `DELETE`.

---

## `binders`

Carpetas del usuario. El slug público alimenta `/c/:share_slug`, que lee `get_public_binder(slug)` (`026`): cartas sin precio pagado, certificado ni valor gradeado. La tabla solo la lee su dueño (`027`).

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `id` | `uuid` | `gen_random_uuid()` | **PK** |
| `user_id` | `uuid` | — | `NOT NULL`. FK → `profiles(id)` `ON DELETE CASCADE` |
| `name` | `text` | — | `NOT NULL` |
| `is_public` | `boolean` | `false` | `NOT NULL`. Las carpetas nacen privadas (`026`); el dueño las hace públicas desde la app |
| `share_slug` | `text` | — | `NOT NULL`, **único** |
| `created_at` | `timestamptz` | `now()` | `NOT NULL` |

**Índices:** PK en `id`; unique en `share_slug`; `binders_user_id_idx` en `user_id`.

**Triggers:**

- `binders_free_cap` — `BEFORE INSERT`, por fila, ejecuta `public.enforce_free_binder_cap()` (`010`).
- La función es `SECURITY INVOKER`, `search_path = ''`. Bloquea el perfil del dueño (`FOR UPDATE`), cuenta las carpetas de ese `user_id` y rechaza el alta si ya hay `free_binder_limit` (hoy 5). Error `23514`: `Puedes tener hasta 5 carpetas en la cuenta gratuita.`
- `EXECUTE` revocado a `public`, `anon` y `authenticated`; concedido a `authenticated` y `service_role`, porque el trigger corre como el usuario que escribe.
- No hay tope de cartas por carpeta.

**RLS:** activa.

| Política | Comando | Roles | Regla |
| --- | --- | --- | --- |
| `binders_select_own` | `SELECT` | `authenticated` | `(select auth.uid()) = user_id` (`027`) |
| `binders_insert_own` | `INSERT` | `authenticated` | `with check`: `(select auth.uid()) = user_id` |
| `binders_update_own` | `UPDATE` | `authenticated` | `using` / `with check`: `(select auth.uid()) = user_id` |
| `binders_delete_own` | `DELETE` | `authenticated` | `using`: `(select auth.uid()) = user_id` |

**Privilegios:** CRUD para `authenticated`. `anon` no lee (`027`); conserva `INSERT`, pero ninguna política se lo permite. `service_role`: CRUD completo.

---

## `binder_cards`

Cartas dentro de una carpeta. `card_id` es el id de TCGdex (texto); las cartas japonesas usan el prefijo `ja:`. No hay FK al caché de precios.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `id` | `uuid` | `gen_random_uuid()` | **PK** |
| `binder_id` | `uuid` | — | `NOT NULL`. FK → `binders(id)` `ON DELETE CASCADE` |
| `card_id` | `text` | — | `NOT NULL` |
| `language` | `text` | — | Check `binder_cards_language_check`: `'ES-LATAM'`, `'EN'` o `'JP'` (`011`) |
| `condition` | `text` | — | Check `binder_cards_condition_check`: `'NM'`, `'LP'`, `'MP'`, `'HP'`, `'DMG'` |
| `quantity` | `integer` | `1` | `NOT NULL`. Check `binder_cards_quantity_check`: `quantity > 0` |
| `price_paid_mxn` | `numeric` | — | Precio pagado, opcional |
| `created_at` | `timestamptz` | `now()` | `NOT NULL` |
| `variant` | `text` | `'normal'` | `NOT NULL` (`003`). Check `binder_cards_variant_check`: `char_length(btrim(variant)) > 0` |
| `grading_company` | `text` | — | `013`. Null si la copia es raw. Check: null o `PSA`, `BGS`, `CGC`, `TAG`, `ACE` |
| `grade` | `text` | — | `013`. Obligatorio si hay certificadora. Ejemplos: `10`, `9.5`, `Pristine 10`, `Black Label 10` |
| `cert_number` | `text` | — | `013`. Número de certificado opcional |
| `graded_value_mxn` | `numeric` | — | `013`. Valor manual o de mercado del slab en MXN. Null o `>= 0` |
| `notes` | `text` | — | `035`. Notas privadas del dueño, de 1 a 2000 caracteres. `get_public_binder` no las incluye |

**Índices:** PK en `id`; `binder_cards_binder_id_idx` en `binder_id`. No hay unique de carta+variante+idioma: la misma carta puede repetirse en filas distintas.

**Triggers:** ninguno.

**RLS:** activa. Todas las políticas comprueban la carpeta dueña (`binders.user_id`); las carpetas públicas se leen con `get_public_binder()`.

| Política | Comando | Roles | Regla |
| --- | --- | --- | --- |
| `binder_cards_select_own` | `SELECT` | `authenticated` | La carpeta pertenece a `auth.uid()` (`027`) |
| `binder_cards_insert_own` | `INSERT` | `authenticated` | `with check`: la carpeta pertenece a `auth.uid()` |
| `binder_cards_update_own` | `UPDATE` | `authenticated` | `using` y `with check`: la carpeta pertenece a `auth.uid()` |
| `binder_cards_delete_own` | `DELETE` | `authenticated` | `using`: la carpeta pertenece a `auth.uid()` |

**Privilegios:** CRUD para `authenticated`; `anon` no tiene `GRANT` (`027`). `service_role`: CRUD completo.

---

## `card_prices_cache`

Una fila por carta. El comentario de `003` fija que este caché guarda el precio de referencia (acabado `normal` cuando existe). `variants_pricing` (`004`) guarda el mapa de variantes; `NULL` significa caché anterior a esa columna y el cliente debe refrescarlo.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `card_id` | `text` | — | **PK**. Las cartas japonesas usan el prefijo `ja:` (`011`) |
| `name_en` | `text` | — | `NOT NULL` |
| `name_es` | `text` | — | |
| `set_name` | `text` | — | |
| `local_id` | `text` | — | |
| `rarity` | `text` | — | |
| `image_url` | `text` | — | |
| `tcg_usd` | `numeric` | — | |
| `cm_eur` | `numeric` | — | |
| `base_en_mxn` | `numeric` | — | |
| `latam_mxn` | `numeric` | — | |
| `confidence` | `text` | — | Check `card_prices_cache_confidence_check`: `'Mercado LATAM'`, `'Referencia Híbrida'`, `'Estimado ES'` |
| `updated_at` | `timestamptz` | `now()` | `NOT NULL` |
| `variants_pricing` | `jsonb` | — | `004`. Mapa de variantes con precios de origen (USD/EUR) y cotización MXN. El objeto incluye `source`: `'tcgcsv'` si el último refresco vino de la Edge Function, o `'tcgdex'` en el fallback. No hay columna `source` aparte |

**Índices:** PK en `card_id`.

**Triggers:**

- `card_prices_cache_snapshot_history` — `AFTER INSERT OR UPDATE`, por fila, ejecuta `public.record_card_price_snapshot()`.
- La función es `SECURITY INVOKER`, `search_path = ''`. Inserta en `card_price_history` con `variant = 'normal'`, `base_en_mxn`, `latam_mxn` y `recorded_at = current_date`. Si ya existe la fila del día, actualiza los dos precios (`ON CONFLICT (card_id, variant, recorded_at)`).
- `EXECUTE` revocado a `public` y `anon`; concedido a `authenticated` y `service_role`.

**Escritura:** la app ya no escribe esta tabla. Manda los ids a la Edge Function `refresh-prices`, que lee TCGdex y TCGCSV, calcula los precios y guarda con `service_role`. Una fila con menos de 24 h no se vuelve a calcular. Ningún cliente puede escribirla desde la `027`.

**RLS:** activa.

| Política | Comando | Roles | Regla |
| --- | --- | --- | --- |
| `card_prices_cache_select_public` | `SELECT` | `anon`, `authenticated` | `using (true)` |

**Privilegios:** `SELECT` para `anon` y `authenticated`; solo `service_role` escribe (`027`). `service_role`: CRUD completo.

---

## `card_price_history`

Snapshot diario del caché. Comentario de tabla: una fila por carta, variante y día. `card_id` no es FK.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `id` | `uuid` | `gen_random_uuid()` | **PK** |
| `card_id` | `text` | — | `NOT NULL`. Mismo id que el caché, incluido el prefijo `ja:` en cartas japonesas |
| `variant` | `text` | `'normal'` | `NOT NULL`. Check `card_price_history_variant_check`: `char_length(btrim(variant)) > 0` |
| `base_en_mxn` | `numeric` | — | |
| `latam_mxn` | `numeric` | — | |
| `recorded_at` | `date` | `current_date` | `NOT NULL` |

**Índices:** PK en `id`; **único** `card_price_history_card_variant_day_idx` en `(card_id, variant, recorded_at)`.

**Triggers:** ninguno sobre esta tabla. Las filas las escribe el trigger de `card_prices_cache` (variante fija `'normal'`).

**RLS:** activa.

| Política | Comando | Roles | Regla |
| --- | --- | --- | --- |
| `card_price_history_select_public` | `SELECT` | `anon`, `authenticated` | `using (true)` |

**Privilegios:** `SELECT` para `anon` y `authenticated`; solo `service_role` escribe (`027`). `service_role`: CRUD completo.

---

## `sealed_products`

Catálogo de producto cerrado. Sin políticas de escritura para el cliente.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `id` | `uuid` | `gen_random_uuid()` | **PK** |
| `set_name` | `text` | — | `NOT NULL`. Vacío si el radar no reconoce la expansión |
| `product_name` | `text` | — | `NOT NULL` |
| `product_type` | `text` | — | `NOT NULL` |
| `language` | `text` | — | `NOT NULL`. Sin check de idioma |
| `packs_count` | `integer` | — | Nullable (`015`). Check `sealed_products_packs_count_check`: `packs_count is null or packs_count > 0` |
| `msrp_mxn` | `numeric` | — | |
| `best_price_mxn` | `numeric` | — | |
| `store_name` | `text` | — | |
| `affiliate_url` | `text` | — | |
| `image_url` | `text` | — | |
| `updated_at` | `timestamptz` | `now()` | `NOT NULL` |
| `country_code` | `text` | `'MX'` | `NOT NULL` (`015`). Check ISO alpha-2 |
| `priority` | `text` | `'normal'` | `NOT NULL` (`015`). Check `hot` o `normal` |
| `in_stock` | `boolean` | `true` | `NOT NULL` (`015`) |
| `last_alerted_price_mxn` | `numeric` | — | Último precio avisado por Telegram (`015`) |
| `tcgcsv_group_id` | `integer` | — | Grupo TCGCSV para refrescar precio (`015`) |
| `created_at` | `timestamptz` | `now()` | `NOT NULL` (`015`) |
| `external_id` | `text` | — | Único (`016`). Id de Mercado Libre (`MLM…`) o ASIN de Amazon |
| `seller_badge` | `text` | — | `016`. `Tienda Oficial`, `Full`, `MercadoLíder` o `Amazon MX` |
| `fulfillment_type` | `text` | — | `016`. Check: null o `full`, `official_store`, `amazon_mx`, `third_party` |
| `release_date` | `date` | — | `018`. Fecha de salida anunciada. Es preventa mientras sea futura |
| `restocked_at` | `timestamptz` | — | `019`. Último resurtido visto por el radar |

**Índices:** PK en `id`. Unique en `external_id`. `sealed_products_country_priority_updated_idx` en `(country_code, priority, updated_at desc)`. Parcial `sealed_products_auto_stock_updated_idx` en `(priority, updated_at)` donde `external_id is not null` (`017`). No hay unique de set+producto.

**Triggers:**
- `sealed_products_set_updated_at` — `BEFORE UPDATE`, por fila, ejecuta `public.touch_sealed_product_updated_at()` (`017`). Pone `updated_at = now()`.

**RLS:** activa.

| Política | Comando | Roles | Regla |
| --- | --- | --- | --- |
| `sealed_products_select_public` | `SELECT` | `anon`, `authenticated` | `using (true)` |

**Privilegios:** `SELECT` para `anon` y `authenticated`. Escritura solo vía `service_role` (CRUD completo).

---

## `sealed_watch_queries`

Búsquedas completas que el radar escanea (`016`). Comentario: términos como `Pokemon TCG 30th` o `Pokemon Delta Reign`.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `id` | `uuid` | `gen_random_uuid()` | **PK** |
| `query` | `text` | — | `NOT NULL`. Check: trim no vacío |
| `source` | `text` | `'all'` | `NOT NULL`. Check: `all`, `mercadolibre` o `amazon` |
| `language` | `text` | `'ES-LATAM'` | `NOT NULL` |
| `min_price_per_pack_mxn` | `numeric` | `75` | `NOT NULL`. Piso anti-estafa. Check `> 0` |
| `max_price_per_pack_mxn` | `numeric` | `165` | `NOT NULL`. Techo anti-revendedor. Check `>= min` |
| `require_trusted_fulfillment` | `boolean` | `false` | `NOT NULL`. Si es true, solo Full / oficial / Amazon MX |
| `priority` | `text` | `'hot'` | `NOT NULL`. Check `hot` o `normal` |
| `is_active` | `boolean` | `true` | `NOT NULL` |
| `created_at` | `timestamptz` | `now()` | `NOT NULL` |

**Índices:** PK en `id`. Parcial `sealed_watch_queries_active_priority_idx` en `(priority, source)` donde `is_active`.

**Triggers:** ninguno.

**RLS:** activa.

| Política | Comando | Roles | Regla |
| --- | --- | --- | --- |
| `sealed_watch_queries_select_public` | `SELECT` | `anon`, `authenticated` | `using (true)` |

**Privilegios:** `SELECT` para `anon` y `authenticated`. Escritura solo vía `service_role`. El alta, pausa y baja admin pasan por `watch-sealed-product`.

---

## `scan_quota`

Contadores diarios de las Edge Functions (`005`, ampliada en `026`). Todas exigen sesión. El día empieza a las 00:00 de la Ciudad de México (`036`).

| `subject` | Función | Tope por día | Secreto para cambiarlo |
| --- | --- | --- | --- |
| `user:{id}` | `scan-card` | 10 lecturas gratis, 50 con PRO. Una página de carpeta (solo PRO) cuenta como una | Sin secreto: `DAILY_LIMIT` y `PRO_DAILY_LIMIT` en la función |
| `global:scan` | `scan-card` | 1000 llamadas a Gemini entre todas las cuentas | `SCAN_GLOBAL_DAILY_LIMIT` |
| `graded:{id}` | `graded-prices` | 30 consultas nuevas; el caché no cuenta | `GRADED_DAILY_LIMIT` |
| `prices:{id}` | `refresh-prices` | 1500 cartas | `PRICES_DAILY_LIMIT` |

Todos usan `consume_daily_quota(p_subject, p_limit, p_amount)`, que devuelve el conteo o `NULL` si se pasa del tope. Solo la ejecuta `service_role`.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `subject` | `text` | — | **PK** (con `scan_date`). Check `scan_quota_subject_check`: longitud del trim entre 1 y 80 |
| `scan_date` | `date` | `mexico_day()` | **PK**. `NOT NULL`. Día en hora de México (`036`) |
| `scan_count` | `integer` | `0` | `NOT NULL`. Check `scan_quota_count_check`: `scan_count >= 0` |

**Índices:** PK compuesta `(subject, scan_date)`.

**Triggers:** ninguno. `public.consume_scan_quota(p_subject text)` es la función original de `005`, con tope fijo de 40. `scan-card` ya no la usa desde Kardexia PRO:

- `SECURITY INVOKER`, `search_path = ''`, devuelve `integer`.
- Rechaza subject vacío o de más de 80 caracteres.
- `INSERT` del día con `scan_count = 1`, o suma 1 si `scan_count < 40`.
- Devuelve el nuevo conteo, o `NULL` si ya iban 40 (el `WHERE` del `UPDATE` no aplica y no hay `RETURNING`).
- `EXECUTE` revocado a `public`, `anon` y `authenticated`; concedido solo a `service_role`.

**RLS:** activa. **No hay políticas.** `anon` y `authenticated` no tienen `GRANT`: no leen ni reinician el cupo. La Edge Function usa `service_role`.

**Privilegios:** `SELECT`, `INSERT`, `UPDATE` para `service_role`. No hay `DELETE` concedido ni a `service_role` (ese rol igual ignora RLS; el `GRANT` de borrado no está en la migración).

---

## `tcgcsv_groups_cache`

Mapa de grupos Pokémon de TCGCSV (`006`). Comentario: la Edge Function `tcgcsv-prices` lo reescribe cada 7 días. Pokémon es `category_id` 3. El navegador no lee esta tabla.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `category_id` | `integer` | — | **PK** |
| `groups` | `jsonb` | — | `NOT NULL`. Check `tcgcsv_groups_cache_groups_array`: `jsonb_typeof(groups) = 'array'` |
| `fetched_at` | `timestamptz` | `now()` | `NOT NULL` |

**Índices:** PK en `category_id`.

**Triggers:** ninguno.

**RLS:** activa. **No hay políticas.**

**Privilegios:** `SELECT`, `INSERT`, `UPDATE`, `DELETE` solo para `service_role`. `anon` y `authenticated` no tienen `GRANT`.

---

## `trades`

Historial de intercambios cerrados (`007`). `cash_diff_mxn` > 0: el usuario recibe efectivo; < 0: el usuario da efectivo; 0: sin efectivo.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `id` | `uuid` | `gen_random_uuid()` | **PK** |
| `user_id` | `uuid` | — | `NOT NULL`. FK → `profiles(id)` `ON DELETE CASCADE` |
| `counterparty_name` | `text` | — | Nombre o alias de la otra persona |
| `give_percent` | `numeric` | `100` | `NOT NULL`. Check: `> 0` y `<= 200` |
| `receive_percent` | `numeric` | `100` | `NOT NULL`. Check: `> 0` y `<= 200` |
| `give_total_mxn` | `numeric` | `0` | `NOT NULL`. Total de Yo doy ya con el porcentaje |
| `receive_total_mxn` | `numeric` | `0` | `NOT NULL`. Total de Yo recibo ya con el porcentaje, sin el efectivo |
| `cash_diff_mxn` | `numeric` | `0` | `NOT NULL` |
| `currency_display` | `text` | `'MXN'` | `NOT NULL`. Check `trades_currency_display_check` (`013`): `'MXN'`, `'USD'`, `'ARS'`, `'CLP'`, `'COP'` o `'PEN'` |
| `notes` | `text` | — | |
| `synced_binder_id` | `uuid` | — | FK → `binders(id)` `ON DELETE SET NULL`. Carpeta tocada al cerrar, si el usuario lo pidió |
| `created_at` | `timestamptz` | `now()` | `NOT NULL` |

**Índices:** PK en `id`; `trades_user_created_idx` en `(user_id, created_at desc)`; `trades_synced_binder_idx` en `synced_binder_id` donde no es null.

**Triggers:** ninguno.

**Escritura:** la app cierra un cambio con `complete_trade(jsonb)` (`027`): guarda `trades` y `trade_items` y ajusta la carpeta en una sola transacción.

**RLS:** activa. `SELECT`, `INSERT`, `UPDATE`, `DELETE` solo para `authenticated` con `(select auth.uid()) = user_id`. `UPDATE` lleva `using` y `with check`.

**Privilegios:** CRUD para `authenticated` y `service_role`. `anon` no tiene `GRANT`.

---

## `trade_items`

Cartas de cada lado del intercambio. `photos` es un arreglo JSON (`fullPath`, `thumbPath`, `fullUrl`, `thumbUrl`, `provider`). Vacío si no había foto física.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `id` | `uuid` | `gen_random_uuid()` | **PK** |
| `trade_id` | `uuid` | — | `NOT NULL`. FK → `trades(id)` `ON DELETE CASCADE` |
| `side` | `text` | — | `NOT NULL`. Check: `'give'` o `'receive'` |
| `card_id` | `text` | — | `NOT NULL`. Id de TCGdex; prefijo `ja:` en cartas japonesas |
| `card_name` | `text` | — | `NOT NULL` |
| `set_name` | `text` | — | |
| `image_url` | `text` | — | Imagen oficial |
| `language` | `text` | — | `NOT NULL`. `'ES-LATAM'`, `'EN'` o `'JP'` (`011`) |
| `condition` | `text` | — | `NOT NULL`. `'NM'`, `'LP'`, `'MP'`, `'HP'`, `'DMG'` |
| `variant` | `text` | `'normal'` | `NOT NULL`. Check: trim no vacío |
| `quantity` | `integer` | `1` | `NOT NULL`. Check: `> 0` |
| `unit_value_mxn` | `numeric` | `0` | `NOT NULL`. Valor unitario antes del porcentaje del lado |
| `binder_card_id` | `uuid` | — | FK → `binder_cards(id)` `ON DELETE SET NULL` |
| `photos` | `jsonb` | `'[]'` | `NOT NULL`. Check: es un arreglo |

**Índices:** PK en `id`; `trade_items_trade_id_idx` en `trade_id`; `trade_items_binder_card_idx` en `binder_card_id` donde no es null.

**Triggers:** ninguno.

**RLS:** activa. `SELECT`, `INSERT`, `UPDATE`, `DELETE` para `authenticated` si el `trade_id` pertenece a `(select auth.uid())`.

**Privilegios:** CRUD para `authenticated` y `service_role`. `anon` no tiene `GRANT`.

---

## `market_listings`

Capa de mercado, separada del catálogo y del precio oficial. `card_id` enlaza con el Tracker. `official_image_url` queda como respaldo cuando se borran las fotos físicas.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `id` | `uuid` | `gen_random_uuid()` | **PK** |
| `user_id` | `uuid` | — | `NOT NULL`. FK → `profiles(id)` `ON DELETE CASCADE` |
| `card_id` | `text` | — | `NOT NULL`. Id de TCGdex; prefijo `ja:` en cartas japonesas |
| `card_name` | `text` | — | `NOT NULL` |
| `set_name` | `text` | — | |
| `local_id` | `text` | — | |
| `official_image_url` | `text` | — | Respaldo visual |
| `binder_card_id` | `uuid` | — | FK → `binder_cards(id)` `ON DELETE SET NULL` |
| `language` | `text` | — | `NOT NULL`. `'ES-LATAM'`, `'EN'` o `'JP'` (`011`) |
| `condition` | `text` | — | `NOT NULL`. `'NM'` … `'DMG'` |
| `variant` | `text` | `'normal'` | `NOT NULL`. Check: trim no vacío |
| `listing_type` | `text` | — | `NOT NULL`. `'sale'`, `'trade'`, `'both'` |
| `price_mxn` | `numeric` | — | Check: null o `>= 0`. `market_listings_price_required`: si no es solo cambio, el precio es obligatorio y `> 0` |
| `photos` | `jsonb` | `'[]'` | `NOT NULL`. Arreglo de hasta 4 fotos WebP |
| `state`, `city` | `text` | — | Ubicación de la publicación. Check `market_listings_place_check`: de 2 a 80 caracteres. Sin estado, el trigger pone estado y ciudad de la tienda (`028`) |
| `delivery_personal` | `boolean` | `false` | `NOT NULL`. Entrega personal (`028`) |
| `delivery_shipping` | `boolean` | `true` | `NOT NULL`. Envío nacional (`028`) |
| `delivery_pickup` | `boolean` | `false` | `NOT NULL`. Recoger en tienda (`028`). `market_listings_delivery_check` exige al menos una de las tres |
| `category` | `text` | `'card'` | `NOT NULL`. `'card'` exige `card_id`; `'sealed'` exige `sealed_type` y no lleva condición |
| `sealed_type` | `text` | — | `ETB`, `Booster Box`, `Booster Bundle`, `UPC`, `Tin / Colección`, `Blister`, `Mystery Box`, `Otro` |
| `pack_count` | `integer` | — | Solo sellado, de 1 a 999. Null: no se muestra cantidad ni precio por sobre |
| `description` | `text` | — | Hasta 400 caracteres |
| `ships`, `meets_in_person` | `boolean` | `false` | Copias de `delivery_shipping` y `delivery_personal` para versiones anteriores de la app; las escribe el trigger (`028`) |
| `is_graded`, `grading_company`, `grade` | `boolean`, `text`, `text` | `false` | Gradeada: empresa y nota, sin `condition`. `10 Black Label` solo con `BGS` |
| `stock` | `integer` | `1` | `NOT NULL`. De 1 a 999 |
| `purchase_url` | `text` | — | Link `http(s)`. Sin link, el botón abre WhatsApp |
| `store_name` | `text` | — | Lo escribe el trigger; el cliente no puede elegirlo |
| `contact_whatsapp` | `text` | — | |
| `notes` | `text` | — | |
| `status` | `text` | `'active'` | `NOT NULL`. `'active'`, `'sold'`, `'expired'`, `'paused'` |
| `expires_at` | `timestamptz` | `now() + 30 días` | `NOT NULL` |
| `sold_at` | `timestamptz` | — | |
| `photos_deleted_at` | `timestamptz` | — | Cuándo se liberaron las fotos |
| `created_at` | `timestamptz` | `now()` | `NOT NULL` |
| `updated_at` | `timestamptz` | `now()` | `NOT NULL`. Lo mueve `touch_market_listing_updated_at` |
| `country_code` | `text` | `'MX'` | `NOT NULL` (`014`). País del anuncio |

**Índices:** PK en `id`; `market_listings_card_active_idx` en `(card_id, price_mxn)` donde `status = 'active'`; `market_listings_user_status_idx` en `(user_id, status)`; `market_listings_expires_idx` en `expires_at` donde `status = 'active'`; `market_listings_binder_card_idx` en `binder_card_id` donde no es null; `market_listings_country_status_idx` en `(country_code, status)` (`014`).

**Triggers:**

- `market_listings_apply_rules` — `BEFORE INSERT OR UPDATE`, `apply_listing_rules()`. Limita `expires_at` a 14 días, comprueba que las fotos sean de esa publicación y que `binder_card_id` pertenezca a una carpeta del vendedor (`026`), y copia `store_name` y WhatsApp de la solicitud aprobada (`contact_whatsapp` queda null si hay `purchase_url`). La ubicación es la de la publicación; si no trae estado, usa la de la tienda (`028`).
- `market_listings_free_cap` — `BEFORE INSERT OR UPDATE`, `enforce_free_listing_cap()`. Tope de **15** activas y vigentes por usuario (`free_active_limit`); los administradores quedan exentos (`025`) y un cambio que no toca `status` ni `expires_at` no se valida (`026`). Sube ese número para Plan PRO.
- `market_listings_set_updated_at` — `BEFORE UPDATE`, pone `updated_at = now()`.

**RLS:** activa.

| Política | Comando | Roles | Regla |
| --- | --- | --- | --- |
| `market_listings_select_visible` | `SELECT` | `authenticated` | Activa y no vencida, o el dueño. Sin sesión se usa `get_store_listings()` (`027`) |
| `market_listings_insert_own` | `INSERT` | `authenticated` | Dueño y `can_publish_listings()` |
| `market_listings_update_own` | `UPDATE` | `authenticated` | Dueño y `can_publish_listings()`, en `using` y `with check` |
| `market_listings_delete_own` | `DELETE` | `authenticated` | Dueño y `can_publish_listings()` |

**Privilegios:** CRUD para `authenticated`; `anon` no tiene `GRANT` (`027`). `service_role`: CRUD completo.

---

## `listing_stats_daily`

Vistas y clics por publicación y día (`028`). Solo números: no guarda quién vio ni quién hizo clic.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `listing_id` | `uuid` | — | **PK.** FK → `market_listings(id)` `ON DELETE CASCADE` |
| `day` | `date` | `mexico_day()` | **PK.** Día en hora de México desde la `036`; antes, en UTC |
| `views` | `integer` | `0` | `NOT NULL`. Check: `>= 0` |
| `whatsapp_clicks` | `integer` | `0` | `NOT NULL`. Check: `>= 0` |
| `link_clicks` | `integer` | `0` | `NOT NULL`. Check: `>= 0` |

**Índices:** PK compuesta `(listing_id, day)`.

**Triggers:** ninguno.

**RLS:** activa.

| Política | Comando | Roles | Regla |
| --- | --- | --- | --- |
| `listing_stats_daily_select_own` | `SELECT` | `authenticated` | Dueño de la publicación o `is_admin()` |

**Escritura:** solo `track_listing_event()`. No hay políticas de `INSERT`, `UPDATE` ni `DELETE`.

**Privilegios:** `SELECT` para `authenticated`; `anon` no tiene `GRANT`. `service_role`: CRUD completo.

---

## `graded_prices_cache`

Caché global de medianas gradeadas (`014`). `cache_key` es `{card_id}:{company}:{grade}`.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `cache_key` | `text` | — | **PK** |
| `card_id` | `text` | — | `NOT NULL` |
| `grading_company` | `text` | — | `NOT NULL`. `PSA`, `BGS`, `CGC`, `TAG`, `ACE` o `SGC` |
| `grade` | `text` | — | `NOT NULL` |
| `median_usd` | `numeric` | — | Null si no hubo ventas |
| `sample_count` | `integer` | `0` | `NOT NULL` |
| `source` | `text` | `'pokemonpricetracker'` | `NOT NULL` |
| `updated_at` | `timestamptz` | `now()` | `NOT NULL`. La función reusa la fila si tiene menos de 72 h |

**Índices:** PK en `cache_key`; `graded_prices_cache_card_updated_idx` en `(card_id, updated_at desc)`.

**RLS:** activa. `SELECT` para `anon` y `authenticated`. Escritura solo `service_role`.

---

## Storage `listing-photos`

Bucket público, solo `image/webp`, tope **512 KB** (`524288`). Rutas `{userId}/{listingId}/{uuid}_full.webp` y `_thumb.webp`.

| Política | Comando | Roles | Regla |
| --- | --- | --- | --- |
| `listing_photos_select_public` | `SELECT` | `public` | `bucket_id = 'listing-photos'` |
| `listing_photos_insert_own` | `INSERT` | `authenticated` | Carpeta propia, `can_publish_listings()` y menos de 400 archivos |
| `listing_photos_update_own` | `UPDATE` | `authenticated` | Igual, con `using` y `with check` |
| `listing_photos_delete_own` | `DELETE` | `authenticated` | Igual |

---

## Storage `store-branding`

Bucket público (`029`) con el logo y el banner de cada tienda, tope **2 MB** (`2097152`), `image/webp`, `image/jpeg` e `image/png`. Rutas `{userId}/{logo|banner}-{uuid}.{ext}`. La app sube WebP de 400 × 400 y 1200 × 400.

| Política | Comando | Roles | Regla |
| --- | --- | --- | --- |
| `store_branding_select_own` | `SELECT` | `authenticated` | Carpeta propia; solo afecta listar, la imagen se abre por su enlace público |
| `store_branding_insert_own` | `INSERT` | `authenticated` | Carpeta propia, `can_publish_listings()` y menos de 6 archivos |
| `store_branding_update_own` | `UPDATE` | `authenticated` | Carpeta propia y `can_publish_listings()` |
| `store_branding_delete_own` | `DELETE` | `authenticated` | Carpeta propia |

---

## Storage `announcement-images`

Bucket público (`030`) con las portadas de los anuncios, tope **2 MB**, `image/webp`, `image/jpeg` e `image/png`. Archivos sueltos `{uuid}.webp`; la app sube 1200 × 630.

**Políticas:** `announcement_images_{select,insert,update,delete}_admin`, todas para `authenticated` con `is_admin()`. La imagen se abre por su enlace público; `SELECT` solo afecta listar.

---

## `app_settings`

Ajustes de operación que se cambian sin desplegar (`030`).

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `key` | `text` | — | **PK**. Hoy solo `scan_global_daily_limit` |
| `value_int` | `integer` | — | Check `app_settings_scan_limit_check`: el tope de escaneos va de 100 a 100000 |
| `updated_at` | `timestamptz` | `now()` | `NOT NULL` |

**RLS:** activa. `SELECT` y `UPDATE` solo con `is_admin()`; el cliente no puede insertar ni borrar. `scan-card` lee con `service_role`; si falla usa `SCAN_GLOBAL_DAILY_LIMIT` o 1000.

---

## `announcements`

Novedades, notas de versión y mantenimiento para todas las cuentas (`029`).

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `id` | `uuid` | `gen_random_uuid()` | **PK** |
| `title` | `text` | — | `NOT NULL`. De 1 a 120 caracteres |
| `body` | `text` | — | `NOT NULL`. De 1 a 5000 caracteres (`030`; antes 1000). La app da formato a `## `, `- ` y saltos de línea; lo demás es texto |
| `summary` | `text` | — | Texto de la campana, de 1 a 200 caracteres (`030`). `NULL` = inicio de `body` |
| `image_url` | `text` | — | Portada (`030`). Check `announcements_image_url_check`: `NULL` o un archivo de `announcement-images` |
| `cta_label` | `text` | — | Texto del botón que abre `action_url`, de 1 a 40 caracteres (`030`). `NULL` = «Ver ahora →» |
| `kind` | `text` | — | `NOT NULL`. `release`, `announcement` o `maintenance` |
| `action_url` | `text` | — | `NULL` o ruta interna: empieza con `/`, sin `//`, `\`, espacios, comillas ni `<>`; máximo 300 |
| `is_active` | `boolean` | `true` | `NOT NULL` |
| `created_at` | `timestamptz` | `now()` | `NOT NULL` |
| `expires_at` | `timestamptz` | — | Después de esa hora ya no se muestra |

**Índices:** PK; `announcements_created_idx` en `(created_at desc)`.

**RLS:** activa. `authenticated` lee los activos y vigentes; `is_admin()` lee todos y es quien puede crear, editar y borrar. `anon` no tiene `GRANT`.

---

## `announcement_reads`

Qué anuncios leyó cada persona (`029`). PK `(user_id, announcement_id)`, más `read_at`. FK a `auth.users` y `announcements`, ambas `ON DELETE CASCADE`. Índice `announcement_reads_announcement_idx`.

**RLS:** activa. El dueño puede `SELECT`, `INSERT` y `DELETE` de sus filas. `anon` no tiene `GRANT`.

---

## `user_notifications`

Avisos personales (`029`).

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `id` | `uuid` | `gen_random_uuid()` | **PK** |
| `user_id` | `uuid` | — | `NOT NULL`. FK → `auth.users(id)` `ON DELETE CASCADE` |
| `title`, `body` | `text` | — | `NOT NULL`. Hasta 120 y 1000 caracteres |
| `kind` | `text` | — | `NOT NULL`. De 1 a 40 caracteres. Hoy solo `seller_review` |
| `action_url` | `text` | — | Misma regla que `announcements` |
| `read_at` | `timestamptz` | — | `NULL` = sin leer |
| `created_at` | `timestamptz` | `now()` | `NOT NULL` |

**Índices:** PK; `user_notifications_user_idx` en `(user_id, created_at desc)`.

**RLS:** activa. El dueño puede `SELECT`, `DELETE` y `UPDATE` solo de `read_at`. El cliente no puede insertar: las filas nacen en funciones `SECURITY DEFINER` o con `service_role`.

---

## `user_watchlist`

Cartas que cada usuario sigue desde la ficha (`008`). Comentario: una fila por usuario y carta.

| Columna | Tipo | Default | Notas |
| --- | --- | --- | --- |
| `user_id` | `uuid` | — | **PK.** FK → `profiles(id)` `ON DELETE CASCADE` |
| `card_id` | `text` | — | **PK.** Check `user_watchlist_card_id_check`: `char_length(btrim(card_id)) > 0` |
| `created_at` | `timestamptz` | `now()` | `NOT NULL` |

**Índices:** PK compuesta `(user_id, card_id)`.

**Triggers:** ninguno.

**RLS:** activa.

| Política | Comando | Roles | Regla |
| --- | --- | --- | --- |
| `user_watchlist_select_own` | `SELECT` | `authenticated` | `using`: `(select auth.uid()) = user_id` |
| `user_watchlist_insert_own` | `INSERT` | `authenticated` | `with check`: `(select auth.uid()) = user_id` |
| `user_watchlist_delete_own` | `DELETE` | `authenticated` | `using`: `(select auth.uid()) = user_id` |

No hay política de `UPDATE`.

**Privilegios:** `SELECT`, `INSERT` y `DELETE` para `authenticated`. `anon` no tiene `GRANT`. `service_role`: `SELECT`, `INSERT`, `UPDATE`, `DELETE`.

---

## Borrado de cuenta

La Edge Function `delete-account` borra solo la cuenta del token que la llama, en este orden:

1. Archivos bajo `{userId}/` en `avatars`, `listing-photos`, `seller-photos` y `store-branding`.
2. `market_listings` del usuario. Va antes para que el `ON DELETE SET NULL` de `binder_card_id` no pase por `enforce_free_listing_cap()`, que exige la sesión del dueño.
3. `scan_quota` con `subject` `user:{id}`, `graded:{id}` y `prices:{id}`, que no tiene llave foránea.
4. `auth.admin.deleteUser`. Lo demás cae por `ON DELETE CASCADE` desde `profiles`: `binders`, `binder_cards`, `trades`, `trade_items`, `trade_drafts`, `user_watchlist`, `seller_applications`, `seller_reviews` (escritas y recibidas) y `app_admins`. `seller_applications.reviewed_by` queda en `null`. `announcement_reads` y `user_notifications` caen desde `auth.users`.

Una tabla nueva con datos de usuario debe referenciar `profiles(id)` con `ON DELETE CASCADE`; un bucket nuevo se agrega a `USER_BUCKETS`.

---

## Funciones y triggers (resumen)

| Objeto | Tipo | Tabla / origen | Seguridad |
| --- | --- | --- | --- |
| `handle_new_user()` | función + trigger `on_auth_user_created` | `auth.users` → `profiles` | `SECURITY DEFINER`; execute solo `supabase_auth_admin` |
| `record_card_price_snapshot()` | función + trigger `card_prices_cache_snapshot_history` | `card_prices_cache` → `card_price_history` | `SECURITY INVOKER`; execute `authenticated`, `service_role` |
| `snapshot_cached_prices()` | función (sin trigger) | `card_prices_cache` → `card_price_history` | `SECURITY INVOKER`; execute solo `service_role`. Copia los precios reales del caché al día actual (`ON CONFLICT` por carta, variante y fecha). La llama la Edge Function `snapshot-prices`. |
| `consume_scan_quota(text)` | función (sin trigger) | `scan_quota` | `SECURITY INVOKER`; execute solo `service_role` |
| `consume_daily_quota(text, integer, integer)` | función | `scan_quota` | Execute solo `service_role` (`026`) |
| `mexico_day(timestamptz)` | función | — | Día de calendario en `America/Mexico_City`; sin argumento, el de hoy. Execute solo `service_role` (`036`) |
| `list_stores()` | función | `profiles`, `seller_applications`, `market_listings` | `SECURITY DEFINER`; execute `authenticated`, `service_role`. Las mismas tiendas que `get_store`, con `active_listings` y `last_listing_at`, sin datos de contacto (`036`) |
| `get_store_listings(text)` | función | `market_listings` | `SECURITY DEFINER`; execute `anon`, `authenticated`, `service_role`. Publicaciones activas y vigentes de una tienda, máximo 200, sin `binder_card_id` (`026`); incluye `delivery_*` (`028`) |
| `track_listing_event(uuid, text)` | función | `listing_stats_daily` | `SECURITY DEFINER`; execute `anon`, `authenticated`. Suma 1 a `view`, `whatsapp` o `link` del día. Ignora sin error un evento inválido, una publicación no vigente y al propio dueño. No limita por IP: el filtro de repetidos vive en el navegador (`028`) |
| `get_seller_stats_summary(integer)` | función | `listing_stats_daily` | `SECURITY DEFINER`; execute `authenticated`. JSON con totales y desglose de quien llama, de 1 a 365 días (`028`) |
| `update_seller_details(jsonb)` | función | `seller_applications`, `market_listings` | `SECURITY DEFINER`; execute `authenticated`. El contacto llega a todas las publicaciones; la ubicación, solo a las que usaban la anterior de la tienda (`028`) |
| `is_store_branding_url(uuid, text)` | función | `profiles` | `IMMUTABLE`; la usan los checks de logo y banner (`029`) |
| `set_store_image(text, text)` | función | `profiles`, `storage.objects` | `SECURITY DEFINER`; execute `authenticated`. Cambia o quita `logo` o `banner` de quien llama; exige `can_publish_listings()` y que el archivo exista en su carpeta (`029`) |
| `get_store(text)` | función | `profiles`, `seller_applications` | `SECURITY DEFINER`; execute `anon`, `authenticated`, `service_role`. Desde la `029` devuelve también `store_logo_url` y `store_banner_url` |
| `get_admin_stats(integer)` | función | varias | `SECURITY DEFINER`; execute `authenticated`, y rechaza a quien no sea `is_admin()`. JSON de totales, sin datos de personas, de 1 a 365 días (`029`). Desde la `030` incluye `scan_global_daily_limit` y `daily_series`: una fila por día (hora de México desde la `036`) con `new_users`, `scans`, `graded_lookups`, `listing_views`, `whatsapp_clicks` y `link_clicks`, en 0 si no hubo actividad |
| `set_scan_daily_limit(integer)` | función | `app_settings` | `SECURITY DEFINER`; execute `authenticated`, y rechaza a quien no sea `is_admin()`. Acepta de 100 a 100000 (`030`) |
| `get_public_binder(text)` | función | `binders` + `binder_cards` | `SECURITY DEFINER`; execute `anon`, `authenticated`, `service_role`. JSON con la carpeta pública y el nombre visible de su dueño (`owner_name`, `032`), o `NULL` si es privada o no existe (`026`) |
| `enforce_free_listing_cap()` | función + trigger `market_listings_free_cap` | `market_listings` | `SECURITY INVOKER`; execute `authenticated`, `service_role`. Tope 15 activas, salvo `is_admin()` (`025`) |
| `touch_market_listing_updated_at()` | función + trigger `market_listings_set_updated_at` | `market_listings` | `SECURITY INVOKER`; execute `authenticated`, `service_role` |
| `get_card_market_summary(text, text)` | función | `market_listings` | `SECURITY DEFINER` (`027`); solo conteo y mínimo por país, sin filas. Execute `anon`, `authenticated`, `service_role`. Devuelve `active_count`, `min_price_mxn` |
| `complete_trade(jsonb)` | función | `trades`, `trade_items`, `binder_cards` | `SECURITY INVOKER`; execute `authenticated`. Todo o nada; repetir el mismo `id` no vuelve a descontar (`027`) |
| `review_seller_application(uuid, boolean, text, timestamptz)` | función | `seller_applications`, `profiles`, `market_listings` | `SECURITY DEFINER`; solo admin. Exige el `submitted_at` revisado (`027`) y deja un aviso en `user_notifications` (`029`) |
| `is_trusted_avatar(uuid, text)` | función | `profiles` | `IMMUTABLE`; la usan el check de `avatar_url` y `handle_new_user()` (`027`) |
| `get_seller_trade_count(uuid)` | función | `trades` | `SECURITY DEFINER`; solo el conteo, sin filas. Execute `anon`, `authenticated`, `service_role` |
| `purge_expired_listing_photos()` | función | `market_listings` + `storage.objects` | `SECURITY DEFINER`; execute solo `service_role`. Cron semanal |
| `touch_sealed_product_updated_at()` | función + trigger `sealed_products_set_updated_at` | `sealed_products` | `SECURITY INVOKER`; execute `postgres`, `service_role` |
| `expire_stale_sealed_products()` | función | `sealed_products` | `SECURITY INVOKER`; execute `postgres`, `service_role`. Cron cada hora: `hot` 36 h, `normal` 72 h, solo si la fuente se escaneó en las últimas 3 h (`024`) |
| `purge_old_sealed_products()` | función | `sealed_products` | `SECURITY INVOKER`; execute `postgres`, `service_role`. Cron diario 04:00. Solo borra `external_id` no nulo |

---

## Historial de migraciones

Archivos en `supabase/migrations/`, en el orden en que deben aplicarse. El remoto de la app se verifica con la CLI (`--remote=ouvqxykjvgbqqvdwcvcq`).

### `001` — `001_init.sql`

Fase 0. Crea `profiles`, `binders`, `binder_cards`, `card_prices_cache` y `sealed_products`. Activa RLS, políticas de lectura pública / dueño, índices `binders_user_id_idx` y `binder_cards_binder_id_idx`, trigger de alta de perfil y `GRANT`/`REVOKE` iniciales. El caché de precios queda solo en `SELECT` para el cliente.

### `002` — `002_card_prices_cache_authenticated_write.sql`

Políticas `card_prices_cache_insert_authenticated` y `card_prices_cache_update_authenticated`, más `GRANT INSERT, UPDATE` a `authenticated`. `anon` sigue sin escritura.

### `003` — `003_variants_and_history.sql`

Columna `binder_cards.variant` (`default 'normal'`). Crea `card_price_history`, su índice único por carta+variante+día, RLS de lectura pública y upsert autenticado, y el trigger que copia el precio `normal` del caché al historial del día.

### `004` — `004_cache_variants.sql`

Columna `card_prices_cache.variants_pricing jsonb`. `NULL` marca filas de caché anteriores a este mapa.

### `005` — `005_scan_quota.sql`

Tabla `scan_quota` y función `consume_scan_quota` (tope 40 lecturas por subject y día). RLS sin políticas; solo `service_role`.

### `006` — `006_tcgcsv_groups_cache.sql`

Tabla `tcgcsv_groups_cache` (grupos TCGCSV por `category_id`). RLS sin políticas; CRUD solo `service_role`.

### `007` — `007_trades_and_market.sql`

Crea `trades`, `trade_items` y `market_listings`, con RLS de dueño (el mercado también se lee en público si está activo y no venció). RPC `get_card_market_summary` para el puente de la ficha y `get_seller_trade_count` para el conteo de reputación. Tope de 15 publicaciones activas. Bucket `listing-photos` (WebP, 512 KB) con lectura pública y escritura solo en la carpeta del usuario. `purge_expired_listing_photos()` borra fotos con `expires_at < now() - interval '7 days'` y `photos_deleted_at is null`; se llama con `service_role` desde un cron semanal (`select public.purge_expired_listing_photos();`).

### `008` — `008_user_watchlist.sql`

Tabla `user_watchlist` (`user_id`, `card_id`, `created_at`). PK `(user_id, card_id)`. RLS de lectura, alta y baja solo del dueño. `authenticated` puede `SELECT`, `INSERT` y `DELETE`. `service_role` tiene CRUD.

### `009` — `009_snapshot_cached_prices.sql`

Función `snapshot_cached_prices()` (`SECURITY INVOKER`, `search_path = ''`). Inserta o actualiza en `card_price_history` una fila `normal` por carta con precio real en `card_prices_cache`, fecha `current_date`. `EXECUTE` solo para `service_role`. La Edge Function `snapshot-prices` la invoca con la service role; el cron diario se programa en el Dashboard o con `pg_cron`.

### `010` — `010_binder_free_cap.sql`

Función `enforce_free_binder_cap()` y trigger `binders_free_cap` (`BEFORE INSERT` en `binders`). Tope de 5 carpetas por `user_id` en la cuenta gratuita (`free_binder_limit = 5`), listo para subirse cuando exista Plan PRO. Mismo patrón que `enforce_free_listing_cap()`: `SECURITY INVOKER`, `search_path = ''`, bloqueo del perfil y error `23514`.

### `012` — `012_trade_drafts.sql`

Tabla `trade_drafts` (`id`, `user_id`, `name`, `payload jsonb`, `created_at`, `updated_at`). El `payload` guarda el borrador de la calculadora: lados `give` y `receive`, porcentajes, `giveCashMxn`, `receiveCashMxn` y `cashDiffMxn` (recibes menos das). Los borradores viejos que solo traen `cashDiffMxn` se leen igual. Índice `trade_drafts_user_updated_idx` en `(user_id, updated_at desc)`. RLS de dueño para `SELECT`, `INSERT`, `UPDATE` y `DELETE`. `authenticated` tiene esas cuatro operaciones; `anon` no.

### `013` — `013_graded_cards.sql`

Agrega a `binder_cards` las columnas opcionales `grading_company`, `grade`, `cert_number` y `graded_value_mxn`. Si hay certificadora, el grado es obligatorio. Amplía `trades_currency_display_check` a `MXN`, `USD`, `ARS`, `CLP`, `COP` y `PEN`.

### `014` — `014_graded_cache_and_country.sql`

Crea `graded_prices_cache` (`cache_key` `{card_id}:{company}:{grade}`, mediana USD, conteo de ventas, fuente y `updated_at`). RLS: `SELECT` público; escritura solo `service_role`. Agrega `country_code` a `profiles` y `market_listings`, con índice `(country_code, status)`. `get_card_market_summary` filtra por país.

### `015` — `015_sealed_radar.sql`

Radar de producto cerrado. `packs_count` pasa a nullable con check `packs_count is null or packs_count > 0`. Agrega `country_code` (default `MX`), `priority` (`hot` / `normal`), `in_stock`, `last_alerted_price_mxn`, `tcgcsv_group_id` y `created_at`. Índice `(country_code, priority, updated_at desc)`. La escritura del cliente sigue cerrada: el alta admin usa la Edge Function `watch-sealed-product`.

### `016` — `016_sealed_watch_queries.sql`

Búsquedas automáticas del radar. Crea `sealed_watch_queries` (query, fuente, idioma, piso/techo por sobre, Full/oficial, prioridad, activa). RLS de lectura pública; escritura solo `service_role`. En `sealed_products` agrega `external_id` único, `seller_badge` y `fulfillment_type`.

### `036` — `036_mexico_day_and_store_list.sql`

Los topes diarios y las estadísticas por día cambian a las 00:00 de la Ciudad de México y no a las 00:00 UTC, que son las 18:00 en México. Crea `mexico_day()`, la usa como valor por defecto en `scan_quota.scan_date` y `listing_stats_daily.day`, y reescribe `consume_daily_quota`, `consume_scan_quota`, `track_listing_event`, `get_seller_stats_summary` y `get_admin_stats` sin otro cambio. El historial de precios sigue por día UTC. Agrega `list_stores()` para Mercado. Se puede correr más de una vez.

### `035` — `035_binder_card_notes.sql`

Agrega `binder_cards.notes` (opcional, hasta 2000 caracteres). Las notas vivían en el `localStorage` de cada navegador; el cliente las sube la primera vez que abre las carpetas. No cambia políticas: la RLS de `binder_cards` ya limita lectura y escritura al dueño. Se puede correr más de una vez.

### `034` — `034_entitlement_kardexia_pro.sql`

`subscriptions.entitlement_id` pasa de `pro` a `kardexia_pro`, el identificador real en RevenueCat: valor por defecto y filas existentes.

### `033` — `033_multi_provider_subscriptions.sql`

PRO desde Stripe, App Store, Google Play o cortesía. Amplía lo que describe `031`.

- `subscriptions`: la llave pasa a `(user_id, provider)`, con `provider` `stripe` / `apple` / `google` / `manual`. Columnas nuevas: `external_subscription_id` (en Stripe, igual a `stripe_subscription_id`; en tiendas, `original_transaction_id`), `store_product_id`, `entitlement_id`, `environment` y `last_event_at`. Índice único parcial `(provider, external_subscription_id)`. `stripe_customer_id` solo es obligatorio en las filas de Stripe. Las cortesías siguen en `pro_grants`: ahí nada de un webhook las toca.
- `subscription_webhook_events (provider, event_id)`: avisos ya procesados de Stripe y RevenueCat. Solo `service_role`; no guarda ids de usuario.
- `pro_access(uuid)`: **fuente única de PRO**, solo `service_role`. Siempre una fila: `is_pro`, `provider`, `status`, `current_period_end`, `cancel_at_period_end`, `store_product_id`. Prioridad: lo vigente; luego una suscripción antes que una cortesía; luego la que se renueva y la que dura más. `my_pro_access()` da lo mismo a quien llama.
- `user_is_pro()` e `is_pro()` leen `pro_access()`. Por ahí pasan `scan-card`, `graded-prices` y los topes de carpetas y publicaciones. El CSV se arma en el navegador con datos que ya son del dueño: usa la misma respuesta, pero es un límite de la pantalla, no del servidor.
- `apply_store_subscription_event(...)` y `transfer_store_subscription(...)`: solo `service_role`. Anotan el aviso y aplican el cambio en una transacción; descartan repetidos y los más viejos que `last_event_at`.
- `admin_find_pro_user(text)`: agrega `store_provider`, `store_status`, `store_until`, `store_canceling` y `store_refunded`.
- El cliente solo lee su propia fila. Las pruebas de `supabase/tests/` aplican todas las migraciones en un Postgres en memoria: `npx tsx --test supabase/tests/proAccess.test.ts`.

#### Contrato con RevenueCat (app Expo)

| Dato | Valor |
| --- | --- |
| `app_user_id` | Siempre `auth.users.id`. Llama a `Purchases.logIn(user.id)` antes de mostrar la compra: una compra anónima se rechaza con 400 |
| Entitlement | `kardexia_pro` (`034`). Un aviso sin él se ignora |
| SKU | `kardexia_pro_monthly`. En Google llega como `sku:plan`; se guarda tal cual y no se exige |
| URL | `https://ouvqxykjvgbqqvdwcvcq.supabase.co/functions/v1/revenuecat-webhook` |
| `Authorization` | El valor completo de `REVENUECAT_WEBHOOK_AUTH`, idéntico en RevenueCat y en los secretos de Supabase. Sin el secreto la función responde 503 |
| `REVENUECAT_ALLOW_SANDBOX` | Solo `true` acepta compras de prueba. Sin definir, se ignoran con 200 |

| Evento | Efecto |
| --- | --- |
| `INITIAL_PURCHASE`, `RENEWAL`, `UNCANCELLATION`, `PRODUCT_CHANGE`, `REFUND_REVERSED` | `active` hasta `expiration_at_ms`; borra un reembolso anterior |
| `CANCELLATION` | Conserva PRO hasta `expiration_at_ms`. Con `CUSTOMER_SUPPORT` (reembolso) lo quita en el acto. Con `BILLING_ERROR` queda `past_due` |
| `BILLING_ISSUE` | `past_due` hasta `grace_period_expiration_at_ms`, o hasta `expiration_at_ms` si no viene |
| `SUBSCRIPTION_PAUSED` | Solo programa la pausa: conserva PRO hasta `expiration_at_ms`, sin renovación |
| `EXPIRATION` | `expired`, o `paused` si `expiration_reason` es `SUBSCRIPTION_PAUSED`: sin PRO. Al reanudarse, `RENEWAL` lo activa |
| `TRANSFER` | Pasa la fila a la cuenta destino. El aviso no trae la compra, solo las cuentas |

Va antes de desplegar `billing-checkout`, `billing-portal`, `stripe-webhook`, `delete-account` y `revenuecat-webhook`, y antes de publicar el cliente.

### `032` — `032_display_name.sql`

Columna `profiles.display_name`, pública y editable por su dueño. `get_public_binder()` agrega `owner_name`. Solo aditiva: va antes de publicar el cliente.

### `031` — `031_subscriptions.sql`

- `subscriptions (user_id)`: copia de la suscripción de Stripe (`stripe_customer_id`, `stripe_subscription_id`, `status`, `current_period_end`, `cancel_at_period_end`). `revoked_subscription_id`, `revoked_reason` (`refund` / `dispute`) y `revoked_at` guardan a qué suscripción se le quitó PRO; una nueva no queda afectada. El dueño solo la lee; la escriben `billing-checkout`, `stripe-webhook` y `delete-account` con `service_role`.
- `pro_grants (user_id)`: PRO dado a mano hasta `expires_at`, con `note` y `granted_by`. El dueño solo lee `user_id` y `expires_at`. Stripe nunca la toca.
- `user_is_pro(uuid)`: solo `service_role`. PRO si la suscripción está `active`, `trialing` o `past_due`, no fue revocada y su periodo no terminó hace más de 3 días, o si hay un `pro_grants` vigente.
- `is_pro()`: lo mismo para quien llama.
- `admin_find_pro_user(text)` y `admin_set_user_pro(uuid, date, text)`: solo admin. Buscar por correo exacto, y dar, extender o quitar (`null`) el PRO manual. La fecha cuenta completa en hora del centro de México, hasta 5 años.
- `enforce_free_binder_cap()`: sin tope para PRO. `enforce_free_listing_cap()`: 100 activas para PRO, 15 gratis.
- Topes diarios en las Edge Functions: `scan-card` 10 gratis y 50 PRO; `graded-prices` 30 gratis y 100 PRO.

Se aplica antes de desplegar `delete-account`: esa función ya lee `subscriptions`.

### `030` — `030_admin_charts_and_rich_announcements.sql`

Tabla `app_settings` y `set_scan_daily_limit()` para cambiar el tope diario de escaneos sin variables de entorno. `get_admin_stats()` suma `scan_global_daily_limit` y `daily_series`. `announcements` gana `summary`, `image_url` y `cta_label`, y `body` llega a 5000 caracteres. Bucket `announcement-images`.

### `029` — `029_sprint_2b.sql`

Logo y banner de tienda: columnas en `profiles`, bucket `store-branding`, `set_store_image()` y `get_store()` ampliada. `get_admin_stats()` para el panel de administración. Tablas `announcements`, `announcement_reads` y `user_notifications`; `review_seller_application()` avisa a la persona el resultado de su solicitud.

### `028` — `028_market_growth_and_stats.sql`

Sprint 2A. Agrega `delivery_personal`, `delivery_shipping` y `delivery_pickup` a `market_listings`; las publicaciones que ya existían heredan entregas y, si les faltaba, ubicación de su tienda. Cada publicación puede tener su propio estado y ciudad. Recrea `get_store_listings` con las entregas y crea `listing_stats_daily`, `track_listing_event` y `get_seller_stats_summary`. Se aplica antes de publicar el cliente nuevo, que lee las columnas `delivery_*`; el cliente anterior sigue funcionando.

### `027` — `027_security_wave2.sql`

Ola 2 de la auditoría. Retira los permisos que la `026` dejó abiertos: `authenticated` ya no escribe precios, `anon` ya no lee `market_listings`, `binders` ni `binder_cards`, y de `profiles` solo ve `id` y `username`. `get_card_market_summary` pasa a `SECURITY DEFINER`. Crea `complete_trade(jsonb)` e `is_trusted_avatar()`, con el check `profiles_avatar_url_trusted`. `review_seller_application` recibe `p_submitted_at` y rechaza la revisión si la solicitud se reenvió. Lleva `ouvqxykjvgbqqvdwcvcq` escrito en la regla de avatares: en otro proyecto hay que cambiarlo.

El historial remoto (`001`–`012`, `018`–`025`) se alineó con estos números el 2026-12-23; `supabase db push` ya sirve para aplicar lo nuevo.

### `026` — `026_security_wave1.sql`

Ola 1 de la auditoría, solo cambios aditivos. `apply_listing_rules()` rechaza un `binder_card_id` ajeno; `enforce_free_listing_cap()` ignora cambios que no tocan `status` ni `expires_at`; `binders.is_public` pasa a `false` por defecto; crea `get_store_listings`, `get_public_binder` y `consume_daily_quota`. No revoca permisos: eso queda para la `027`, con el cliente nuevo ya publicado.

### `025` — `025_admin_listing_cap.sql`

`enforce_free_listing_cap()` deja pasar a los administradores (`is_admin()`). El tope de 15 publicaciones activas no cambia para los demás. Sin tablas ni políticas nuevas.

### `024` — `024_sealed_expiration_tolerance.sql`

`expire_stale_sealed_products()` espera 36 h (`hot`) o 72 h (`normal`) antes de marcar agotado, y no toca una fuente (Amazon o las demás) sin ningún producto en stock visto en las últimas 3 h. Con el radar apagado nada caduca. No cambia tablas ni el cron.

### `023` — `023_store_pages.sql`

Agrega `profiles.store_slug` (único, con formato fijo). `seller_applications_assign_slug` lo asigna al aprobar una solicitud mediante `assign_store_slug(uuid)` y `slugify(text)`; si ya existe otro igual agrega un número, y una vez asignado no cambia. El cliente no puede editarlo. `get_store(p_slug)` (`SECURITY DEFINER`, execute `anon`, `authenticated`) devuelve solo lo público de una tienda verificada: nombre, tipo, avatar, descripción, ciudad, estado, entregas, WhatsApp y links. Dirección, fotos, correo y notas siguen cerradas en `seller_applications`.

### `022` — `022_sealed_details_and_reviews.sql`

Agrega a `market_listings` `pack_count`, `description`, `ships`, `meets_in_person` y el tipo `Mystery Box`. Crea `seller_reviews` (`seller_id`, `reviewer_id`, `rating` 1–5, `comment` hasta 240, `created_at`), única por persona y tienda. RLS: lectura pública; cada quien escribe solo la suya, nunca sobre sí mismo, y solo se crea para un vendedor verificado. Los permisos son por columna: una reseña no cambia de tienda ni de fecha. `get_seller_rating(p_seller_id)` devuelve promedio y total.

### `021` — `021_seller_listings.sql`

`market_listings` admite cartas, gradeadas y producto sellado, con vigencia de 14 días impuesta por `apply_listing_rules()`. Las vencidas no se borran ni cuentan para el tope. Escribir exige `can_publish_listings()` también al editar y borrar, y subir a `listing-photos` igual. `update_seller_details(p_data jsonb)` deja a un vendedor verificado editar contacto, ubicación, entregas y links (no nombre, tipo ni fotos) y actualiza sus publicaciones. `save_seller_application(...)` es interna. `purge_expired_listing_photos()` no está programada: borraría fotos de publicaciones que aún se pueden renovar.

### `020` — `020_seller_applications.sql`

- `app_admins (user_id)`: administradores. Sin acceso desde el cliente; se consulta con `is_admin()`.
- `seller_applications`: una solicitud por cuenta (`status` `pending` / `approved` / `rejected`, tipo de vendedor, tienda, contacto, dirección, entregas, links, hasta 4 fotos, descripción y nota de revisión). Los checks exigen link a las tiendas y dirección y foto a las que tienen local. El dueño solo la lee; se escribe con funciones.
- `submit_seller_application(p_data jsonb)`: crea o reenvía la propia, siempre como `pending`. Comprueba que las fotos existan y sean propias.
- Buckets: `seller-photos` (privado, 400 KB, máximo 8 archivos por persona) y `avatars` (público, 100 KB, máximo 3). Solo WebP.
- `list_seller_applications()` y `review_seller_application(user_id, approve, note)`: solo admin. Aprobar activa `is_verified_seller`; rechazar lo quita y pausa sus publicaciones activas.
- `pending_seller_applications()`: cuántas faltan por revisar, o `null` si no es admin.
- `can_publish_listings()` usa `is_admin()` en lugar de `app_metadata.role`.
- `profiles.username` acepta `^[a-z0-9_]{3,20}$`.

### `019` — `019_verified_sellers_and_restock.sql`

Agrega `profiles.is_verified_seller` y limita por columna lo que el usuario edita de su perfil. `can_publish_listings()` (verificado o `app_metadata.role = 'admin'`) entra en las políticas de `INSERT` y `UPDATE` de `market_listings`. Agrega `sealed_products.restocked_at`.

### `018` — `018_sealed_release_date.sql`

Agrega `sealed_products.release_date` para etiquetar preventas en la app y en Telegram.

### `017` — `017_sealed_expiration_purge.sql`

Caducidad del radar automático. Trigger `sealed_products_set_updated_at` pone `updated_at = now()` en cada UPDATE. Job `expire-stale-sealed-products` (`0 * * * *`) marca `in_stock = false` en filas con `external_id` si `hot` lleva más de 6 h sin verse o `normal` más de 24 h. Job `purge-old-sealed-products` (`0 4 * * *`) borra automáticos agotados con más de 14 días. Las altas manuales (`external_id` null) no se expiran ni se borran solas.

### `011` — `011_japanese_language_support.sql`

Los checks de idioma en `binder_cards`, `trade_items` y `market_listings` aceptan `'JP'` además de `'ES-LATAM'` y `'EN'`. `card_prices_cache.card_id` y `card_price_history.card_id` siguen siendo la PK/clave de precio; las cartas japonesas se guardan con prefijo `ja:` para no colisionar con ids occidentales. `tcgcsv_groups_cache` puede guardar la categoría `85` (Pokémon Japón) aparte de la `3`.
