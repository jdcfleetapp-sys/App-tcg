import subprocess
files=sorted(set(subprocess.check_output("git diff --name-only 2>/dev/null; git ls-files -o --exclude-standard; echo docs/CHANGELOG.md",shell=True,text=True).split('\n'))-{'','e.py'})
P='docs/CHANGELOG.md'
s=open(P,encoding='utf8',newline='').read(); c='\r\n' in s; s=s.replace('\r\n','\n')
m="## 2026-12-24 — Explorar: control rápido"
assert s.count(m)==1
e="""## 2026-12-25 — Bloque 1 de la auditoría QA: precios, búsqueda y catálogo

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
- **Archivos:** """+", ".join(f"`{f}`" for f in files)+".\n\n"
s=s.replace(m,e+m)
open(P,'w',encoding='utf8',newline='').write(s.replace('\n','\r\n') if c else s)
