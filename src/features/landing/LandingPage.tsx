import { useEffect } from 'react'
import { LandingFaq } from './LandingFaq'
import { LandingFeatures } from './LandingFeatures'
import { LandingFooter } from './LandingFooter'
import { LandingHero } from './LandingHero'
import { LandingMetrics } from './LandingMetrics'
import { LandingNav } from './LandingNav'
import { LandingPro } from './LandingPro'
import { LandingShowcase } from './LandingShowcase'
import type { LandingActions } from './links'

/** Portada pública de `/` para quien no tiene sesión. No consulta el catálogo ni Supabase. */
export function LandingPage({ onExplore, onExpansions, onSignIn, onPro }: LandingActions) {
  // La página llega después que la dirección: el navegador ya no alcanza a ir solo a `/#pro`.
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1))
    if (target) target.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [])

  return (
    <div className="min-h-dvh overflow-x-clip bg-ink text-paper">
      <LandingNav onExplore={onExplore} onSignIn={onSignIn} />
      <main>
        <LandingHero onExplore={onExplore} onExpansions={onExpansions} />
        <LandingMetrics />
        <LandingFeatures />
        <LandingShowcase />
        <LandingPro onExplore={onExplore} onPro={onPro} />
        <LandingFaq />
      </main>
      <LandingFooter onExplore={onExplore} onExpansions={onExpansions} />
    </div>
  )
}
