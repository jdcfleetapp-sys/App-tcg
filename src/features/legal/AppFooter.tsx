export function AppFooter() {
  return (
    <footer className="mx-auto w-full max-w-[1440px] px-4 pt-2 pb-[calc(10.5rem+env(safe-area-inset-bottom))] text-center sm:px-6 md:pb-8 lg:px-8">
      <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted">
        <a href="/terminos" className="hover:text-paper">
          Términos
        </a>
        <a href="/privacidad" className="hover:text-paper">
          Privacidad
        </a>
        <a href="https://www.instagram.com/kardexiatcg" className="hover:text-paper" rel="noreferrer" target="_blank">
          @kardexiatcg
        </a>
      </p>
      <p className="mx-auto mt-2 max-w-2xl text-[11px] leading-4 text-muted">
        Kardexia no está afiliada, patrocinada ni aprobada por The Pokémon Company, Nintendo, Creatures Inc. ni GAME FREAK
        Inc. Las marcas e imágenes de las cartas pertenecen a sus propietarios.
      </p>
    </footer>
  )
}
