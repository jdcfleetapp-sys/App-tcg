import { publicHost } from '../../lib/publicUrl'
import { LegalLayout, LegalSection } from './LegalLayout'

export function TermsPage() {
  return (
    <LegalLayout title="Términos y Condiciones">
      <LegalSection title="1. Aceptación y elegibilidad">
        <p>
          Estos términos regulan el uso de Kardexia en <span className="text-paper">{publicHost()}</span>, tanto en la web
          como en la aplicación instalable (PWA). Al entrar, crear una cuenta o usar el servicio, aceptas estos Términos y
          el Aviso de Privacidad.
        </p>
        <p>
          Debes tener al menos 13 años. Si eres menor de edad, solo puedes usar Kardexia con el consentimiento y la
          supervisión de tu madre, padre o tutor.
        </p>
      </LegalSection>

      <LegalSection title="2. Naturaleza del servicio y precios de mercado">
        <p>
          Kardexia te ayuda a consultar cartas, organizar carpetas, estimar valores y preparar intercambios. Los precios
          en MXN o USD provienen de fuentes de terceros, como TCGCSV y TCGdex, y de cálculos referenciales: Mercado
          (100&nbsp;%), Trato / Efectivo (85&nbsp;%) y Precio en tienda (115&nbsp;%).
        </p>
        <p>
          Esos montos son estrictamente informativos. Pueden cambiar sin aviso, diferir del precio de una venta real y no
          constituyen asesoría financiera, una tasación oficial ni una garantía de compra o venta.
        </p>
      </LegalSection>

      <LegalSection title="3. Mercado e intercambios entre usuarios">
        <p>
          Kardexia es una herramienta de seguimiento y un directorio. No procesa pagos entre usuarios, no custodia cartas ni envíos y no
          es parte de ningún trato, intercambio o compraventa entre usuarios.
        </p>
        <p>
          Si contactas a otra persona, por ejemplo por WhatsApp, tú eres responsable de verificar la autenticidad, la
          condición de la carta y la seguridad del acuerdo.
        </p>
      </LegalSection>

      <LegalSection title="4. Cuentas, carpetas públicas y contenido">
        <p>
          Eres responsable de la información de tu cuenta y del contenido que guardas o publicas: carpetas, notas,
          historial de cambios y anuncios del Mercado.
        </p>
        <p>
          Nos das una licencia limitada para mostrar las carpetas que marques como públicas y las publicaciones activas
          del Mercado, solo para operar Kardexia.
        </p>
        <p>
          No está permitido el scraping automatizado, la suplantación de identidad, el spam ni las publicaciones
          fraudulentas. Podemos suspender una cuenta o retirar contenido que viole estas reglas.
        </p>
      </LegalSection>

      <LegalSection title="5. Kardexia PRO">
        <p>
          Kardexia PRO es una suscripción opcional de $79 MXN al mes, con impuestos incluidos. Se cobra por adelantado con
          Stripe y se renueva cada mes hasta que la canceles. Solo se puede contratar cuando aparece en Mi perfil.
        </p>
        <p>
          Puedes cancelar cuando quieras desde Mi perfil → PRO → Administrar suscripción. Conservas PRO hasta el final del
          periodo pagado. Después, tus carpetas y publicaciones no se borran, pero vuelven a aplicar los límites de la cuenta
          gratuita para crear nuevas.
        </p>
        <p>
          Un reembolso total o una disputa del pago terminan PRO y cancelan la suscripción. Si eliminas tu cuenta, la
          suscripción se cancela al momento. Si cambia el precio, te avisaremos antes de la
          siguiente renovación.
        </p>
      </LegalSection>

      <LegalSection title="6. Propiedad intelectual">
        <p>
          Kardexia es una plataforma independiente. No está afiliada, patrocinada, respaldada ni aprobada por The Pokémon
          Company, Nintendo, Creatures Inc., GAME FREAK Inc. ni por ningún otro titular de marcas de juegos de cartas
          coleccionables.
        </p>
        <p>
          Todas las marcas, nombres, logos e imágenes de cartas pertenecen a sus respectivos propietarios. El nombre
          Kardexia, su interfaz y su código pertenecen a Kardexia, salvo el contenido de terceros.
        </p>
      </LegalSection>

      <LegalSection title="7. Disponibilidad, responsabilidad y cambios">
        <p>
          El servicio se ofrece tal cual y según disponibilidad. No garantizamos un funcionamiento ininterrumpido, ni que
          el catálogo, las fotos o los precios estén siempre completos.
        </p>
        <p>
          En la medida permitida por la ley, Kardexia no responde por pérdidas derivadas de decisiones de compra, venta o
          intercambio tomadas con base en la información mostrada, ni por acuerdos hechos fuera de la plataforma.
        </p>
        <p>
          Podemos actualizar estos términos. La fecha de la última actualización aparece al inicio de esta página. El uso
          continuado después de un cambio implica que aceptas la versión vigente.
        </p>
        <p>
          Estos términos se rigen por las leyes de México. Para dudas, escribe a{' '}
          <a href="mailto:soporte@kardexia.app" className="text-accent-text hover:underline">
            soporte@kardexia.app
          </a>
          .
        </p>
      </LegalSection>
    </LegalLayout>
  )
}
