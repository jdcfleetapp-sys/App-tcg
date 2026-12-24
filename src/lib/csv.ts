/** Texto de un archivo de tablas: UTF-8 (con o sin marca), UTF-16 o el ANSI que guarda Excel. */
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** El separador que más aparece en la primera línea, fuera de comillas. Excel en español usa `;`. */
function delimiterOf(text: string): string {
  const counts = new Map([[',', 0], [';', 0], ['\t', 0]])
  let quoted = false
  for (const char of text) {
    if (char === '"') quoted = !quoted
    else if (!quoted && (char === '\n' || char === '\r')) break
    else if (!quoted && counts.has(char)) counts.set(char, counts.get(char)! + 1)
  }
  return [...counts].sort((left, right) => right[1] - left[1])[0]![0]
}

/** Filas de un CSV. Respeta comillas, comillas dobles escapadas y saltos de línea dentro de un campo. */
export function parseCsv(input: string): string[][] {
  let text = input.replace(/^\uFEFF/, '')
  const hinted = /^sep=(.)\r?\n/i.exec(text)
  if (hinted) text = text.slice(hinted[0].length)
  const delimiter = hinted?.[1] ?? delimiterOf(text)
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const endRow = () => {
    row.push(field)
    field = ''
    if (row.some((value) => value.trim())) rows.push(row)
    row = []
  }
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!
    if (quoted) {
      if (char !== '"') field += char
      else if (text[index + 1] === '"') {
        field += '"'
        index += 1
      } else quoted = false
    } else if (char === '"' && !field.trim()) {
      field = ''
      quoted = true
    } else if (char === delimiter) {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1
      endRow()
    } else field += char
  }
  endRow()
  return rows
}

function csvCell(value: string | number | null): string {
  if (value == null) return ''
  if (typeof value === 'number') return String(value)
  // Excel ejecuta como fórmula un texto que empieza así, y el nombre de una carpeta es libre.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** La marca inicial hace que Excel lea bien los acentos. */
export function toCsv(rows: (string | number | null)[][]): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`
}

export function downloadCsv(csv: string, name: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${name}.csv`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
