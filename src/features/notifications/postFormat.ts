export type PostBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; lines: string[] }
  | { type: 'list'; items: string[] }

/**
 * Formato de los avisos: `## ` subtítulo, `- ` viñeta, línea en blanco para separar párrafos. Devuelve datos, no HTML:
 * todo lo demás, etiquetas incluidas, se muestra tal cual como texto.
 */
export function parsePost(body: string): PostBlock[] {
  const blocks: PostBlock[] = []
  /** El bloque que la línea siguiente puede continuar. */
  let open: PostBlock | null = null
  for (const raw of body.split(/\r\n|\r|\n/)) {
    const line = raw.trim()
    const heading = /^##\s+(.+)$/.exec(line)?.[1]
    const item = /^-\s+(.+)$/.exec(line)?.[1]
    if (!line) {
      open = null
    } else if (heading) {
      blocks.push({ type: 'heading', text: heading })
      open = null
    } else if (item) {
      if (open?.type === 'list') open.items.push(item)
      else blocks.push((open = { type: 'list', items: [item] }))
    } else if (open?.type === 'paragraph') {
      open.lines.push(line)
    } else {
      blocks.push((open = { type: 'paragraph', lines: [line] }))
    }
  }
  return blocks
}

const EXCERPT_MAX = 140

/** Texto corto para la campana: el resumen o, si falta, el inicio del mensaje sin sus marcas. */
export function excerpt(summary: string | null, body: string): string {
  if (summary) return summary
  const text = parsePost(body)
    .map((block) => (block.type === 'heading' ? block.text : block.type === 'list' ? block.items.join(', ') : block.lines.join(' ')))
    .join(' ')
  if (text.length <= EXCERPT_MAX) return text
  const cut = text.slice(0, EXCERPT_MAX)
  const space = cut.lastIndexOf(' ')
  return `${(space > EXCERPT_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, '')}…`
}
