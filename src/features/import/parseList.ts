import {
  blankRow,
  isPlainVariant,
  readCondition,
  readGrade,
  readLanguage,
  readNumber,
  readVariant,
  unknownVariant,
  type ImportRow,
} from './importRows'

const NUMBER = /(?<![\w/.])#?\s*([a-z]{0,5}\d{1,4}[a-z]?\s*\/\s*[a-z]{0,5}-?\d{1,4})(?![\w/])/i
const PROMO = /(?<!\w)#?((?:SWSH|SVP|SVE|MEP|MEE|SM|XY|BW|DP|HGSS|TG|GG|SV|RC|CC)\d{2,3}[a-z]?)(?!\w)/
/** Código japonés: letra final sin punto, como SV2a, S12a o SM8b. */
const JAPANESE_CODE = /(?<!\w)((?:SV|SM|S|M)\d{1,2}[a-zA-Z])(?!\w)/
/** Lo que va en mayúsculas junto a un nombre y no es el código de una expansión. */
const NOT_A_CODE = new Set(['EX', 'GX', 'VMAX', 'VSTAR', 'BREAK', 'LEGEND', 'TAG', 'PSA', 'BGS', 'CGC', 'ACE', 'MXN', 'USD', 'DMG', 'ESP', 'ENG', 'JPN'])

/** Una carta por línea; las líneas vacías no cuentan. */
export function parseList(text: string, firstId = 0): ImportRow[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /[\p{L}\d]/u.test(line))
    .map((line, index) => parseLine(line, firstId + index))
}

export function parseLine(line: string, id = 0): ImportRow {
  const row = blankRow(id, line)
  let rest = line
    .replace(/[’‘`´]/g, "'")
    .replace(/[–—]/g, '-')
    // Viñetas y numeración de notas o WhatsApp.
    .replace(/^(?:[-*•·▪►✅☑]+|\[[ x]?\]|\d{1,3}[.)](?=\s))\s*/i, '')
    .trim()
  const take = (pattern: RegExp): RegExpExecArray | null => {
    const match = pattern.exec(rest)
    if (match) rest = `${rest.slice(0, match.index)} | ${rest.slice(match.index + match[0].length)}`
    return match
  }

  const price = take(/(?:(?:mx|us)?\$\s*\d[\d.,]*(?:\s*(?:mxn|usd|pesos))?|\d[\d.,]*\s*(?:mxn|usd|pesos))(?!\w)/i)
  if (price) row.notes.push(`El monto «${price[0].trim()}» no se importa: en una lista no se sabe si es costo o venta`)

  const count =
    take(/^(\d{1,4})\s*[x×*](?=\s)\s*/i) ??
    take(/(?<=^|[\s(,|-])[x×]\s*(\d{1,4})\)?(?=$|[\s,|-])/i) ??
    take(/(?<=\s|\()(\d{1,3})\s*[x×]\)?$/i) ??
    // `2 Pikachu 173/210`: el primer número es la cantidad solo si sigue un nombre.
    take(/^(\d{1,2})\s+(?=\p{L})/u)
  if (count) row.quantity = Number(count[1])
  if (row.quantity === 0) row.problem = 'Cantidad 0'

  const graded = take(/(?<!\w)(?:PSA|BGS|CGC|TAG|ACE)\s*(?:pristine\s*|black label\s*|gem mint\s*)?\d{1,2}(?:\.5)?(?![\w/])/i)
  if (graded) {
    const grade = readGrade(graded[0])
    row.gradingCompany = grade.company
    row.grade = grade.grade
    if (grade.note) row.notes.push(grade.note)
  }

  const number = take(NUMBER) ?? take(PROMO) ?? take(/#\s*(\d{1,4}[a-z]?)(?!\w)/i)
  if (number) Object.assign(row, readNumber(number[1]!))

  const japanese = take(JAPANESE_CODE)
  if (japanese) {
    row.setCode = japanese[1]!
    row.language = 'JP'
  }
  const code = row.setCode ? null : /(?<=\S\s+(?:\|\s*)?)[([]?\b([A-Z]{3})\b[)\]]?/g
  if (code && line !== line.toUpperCase()) {
    for (const match of rest.matchAll(code)) {
      if (NOT_A_CODE.has(match[1]!)) continue
      row.setCode = match[1]!
      rest = `${rest.slice(0, match.index)} | ${rest.slice(match.index + match[0].length)}`
      break
    }
  }

  // `Charizard ex MEW 199`: el número va justo después del código.
  if (row.setCode && !row.number) {
    const after = take(/(?<=\|\s*)(\d{1,3})(?![\w/])/)
    if (after) row.number = String(Number(after[1]))
  }

  const finish = take(/(?<!\w)((?:1st|first|primera|1a)\s*(?:edition|edici[oó]n|ed\.?)(?:\s*holo(?:foil)?)?|(?:reverse|reversa)(?:\s*holo(?:foil)?)?|(?:\w+\s+)?holo(?:foil)?)(?!\w)/i)
  if (finish) {
    const words = finish[1]!.split(/\s+/)
    // `Pikachu holo`: la palabra anterior es parte del nombre, no del acabado.
    if (words.length === 2 && !isPlainVariant(words[0]!) && !/^(cosmos|cracked|galaxy|master|poke|pok[eé])$/i.test(words[0]!)) {
      rest = rest.replace(' | ', ` ${words[0]} | `)
      row.variant = 'holofoil'
    } else {
      row.variant = readVariant(finish[1]!)
      if (!isPlainVariant(finish[1]!)) row.notes.push(unknownVariant(finish[1]!))
    }
  }
  const condition = take(/(?<!\w)(NM|LP|MP|HP|DMG)(?!\w)/)
  if (condition) row.condition = readCondition(condition[1]!)
  const language = take(/(?<!\w)(EN|ES|JP|ES-LATAM|LATAM|ingl[eé]s|espa[ñn]ol|japon[eé]sa?|english|japanese|spanish)(?!\w)/)
  if (language) {
    const read = readLanguage(language[1]!)
    if (read && read !== 'other') row.language = read
  }

  const parts = rest
    .split(/\s+-\s+|[|,;•()[\]\t]/)
    .map((part) => part.replace(/^[\s:.-]+|[\s:-]+$/g, '').replace(/\s+/g, ' '))
    .filter(Boolean)
  row.name = parts.shift() ?? ''
  if (!row.number) {
    // `Pikachu 25`: sin denominador, el número suelto del final.
    const loose = /^(.*\p{L}.*?)\s+(\d{1,3})$/u.exec(row.name)
    if (loose) {
      row.name = loose[1]!
      row.number = String(Number(loose[2]))
    }
  }
  row.setName = parts.join(' ') || null
  if (!row.name) row.problem ??= 'Sin nombre de carta'
  return row
}
