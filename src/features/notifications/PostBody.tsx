import { Fragment } from 'react'
import { parsePost } from './postFormat'

/** Mensaje de un aviso como JSX: el texto nunca se interpreta como HTML. */
export function PostBody({ body }: { body: string }) {
  return (
    <div className="space-y-3 text-[15px] leading-7 break-words text-paper">
      {parsePost(body).map((block, index) => {
        if (block.type === 'heading') {
          return (
            <h3 key={index} className="pt-2 font-display text-lg leading-snug font-semibold tracking-tight">
              {block.text}
            </h3>
          )
        }
        if (block.type === 'list') {
          return (
            <ul key={index} className="list-disc space-y-1 pl-5 marker:text-accent-text">
              {block.items.map((item, position) => (
                <li key={position}>{item}</li>
              ))}
            </ul>
          )
        }
        return (
          <p key={index}>
            {block.lines.map((line, position) => (
              <Fragment key={position}>
                {position > 0 ? <br /> : null}
                {line}
              </Fragment>
            ))}
          </p>
        )
      })}
    </div>
  )
}
