import { publicHost } from '../../lib/publicUrl'
import { LegalLayout, LegalSection } from './LegalLayout'

export function PrivacyPage() {
  return (
    <LegalLayout title="Aviso de Privacidad">
      <LegalSection title="1. Responsable y contacto">
        <p>
          El responsable del tratamiento de datos personales es Kardexia, disponible en{' '}
          <span className="text-paper">{publicHost()}</span>. Para cualquier solicitud de privacidad, escribe a{' '}
          <a href="mailto:privacidad@kardexia.app" className="text-accent-text hover:underline">
            privacidad@kardexia.app
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection title="2. Datos que recopilamos">
        <p>Recopilamos solo lo necesario para operar la cuenta y la colección:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Datos de cuenta y autenticación: correo, y el nombre y avatar que entrega Google si inicias sesión con
            tu cuenta de Google.
          </li>
          <li>
            Datos de colección: carpetas, cartas, historial de intercambios, borradores, watchlist y fotos WebP que subes
            al Mercado.
          </li>
          <li>
            Datos de vendedor, solo si te registras como tal: tipo y nombre de tienda, WhatsApp, ciudad, estado, dirección
            del local, links, fotos y la descripción que escribas. Los usamos para revisar tu solicitud. Al
            aprobarse, tu tienda tiene una página pública con su nombre, foto de perfil, logo, banner, tipo, ciudad y estado, forma de
            entrega, WhatsApp, links y descripción. La dirección, las fotos de la solicitud y tu correo no se muestran a
            otros usuarios.
          </li>
          <li>Foto de perfil y nombre visible, si los agregas. Son públicos: la foto junto a tus publicaciones y el nombre
            junto a tus reseñas y carpetas compartidas.</li>
          <li>Reseñas de tiendas: calificación, comentario y fecha. Son públicas y puedes editarlas o borrarlas.</li>
          <li>
            Datos de suscripción, solo si contratas Kardexia PRO: el estado, la fecha de renovación y los identificadores que
            asigna Stripe. Los datos de tu tarjeta los recibe Stripe; Kardexia no los ve ni los guarda.
          </li>
          <li>
            Preferencias guardadas en este navegador: tema, idioma, moneda y carpeta activa.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="3. Cámara y escáner">
        <p>
          Si usas el escáner, la foto de la cámara se envía únicamente para identificar la carta mediante nuestra función
          de escaneo, que hace el procesamiento de visión. Esas imágenes no se almacenan de forma permanente en nuestros
          servidores.
        </p>
      </LegalSection>

      <LegalSection title="4. Proveedores y uso de los datos">
        <p>
          Usamos proveedores de infraestructura solo para operar el servicio: Supabase para autenticación, base de datos
          y funciones; Vercel para publicar la aplicación; Stripe para cobrar Kardexia PRO, con tu correo y un identificador de
          tu cuenta; y APIs de catálogo y precios para mostrar cartas y valores de
          referencia.
        </p>
        <p>
          Para saber cuánta gente usa Kardexia contamos visitas por página con Vercel Web Analytics, que no usa cookies.
          Solo recibe la sección abierta, sin parámetros ni el código de las carpetas compartidas, y datos generales como
          país, navegador y tipo de dispositivo. También contamos cuántas veces se abre o contacta una publicación, sin
          guardar quién lo hizo.
        </p>
        <p>No vendemos ni rentamos datos personales a terceros.</p>
      </LegalSection>

      <LegalSection title="5. Seguridad, retención y tus derechos">
        <p>
          El tráfico viaja por HTTPS. El acceso a carpetas, cambios y publicaciones queda aislado por usuario mediante
          reglas de seguridad en la base de datos.
        </p>
        <p>
          Conservamos los datos de la cuenta mientras la cuenta exista, y las preferencias locales hasta que borres los
          datos del navegador.
        </p>
        <p>
          Puedes eliminar tu cuenta cuando quieras desde Mi perfil → Ajustes → Eliminar cuenta. Se borran de inmediato y
          para siempre tu perfil, carpetas, historial de cambios, publicaciones, tienda, reseñas y fotos. Si tienes Kardexia PRO, la
          suscripción se cancela al momento. Stripe conserva los registros de pago que exige la ley.
        </p>
        <p>
          También puedes solicitar acceso, rectificación, cancelación u oposición, una exportación de tu información o la
          eliminación de tu cuenta si ya no puedes entrar. Envía la solicitud desde el correo de tu cuenta a{' '}
          <a href="mailto:privacidad@kardexia.app" className="text-accent-text hover:underline">
            privacidad@kardexia.app
          </a>
          . Atenderemos la petición y eliminaremos los datos asociados cuando corresponda.
        </p>
      </LegalSection>

      <LegalSection title="6. Menores de edad y cambios a este aviso">
        <p>
          Kardexia está pensada para personas de 13 años o más. Si detectamos una cuenta de un menor sin el consentimiento
          requerido, podremos suspenderla y eliminar sus datos.
        </p>
        <p>
          Podemos actualizar este aviso. La fecha de la última actualización aparece al inicio de la página. Si el cambio
          es relevante, lo reflejaremos aquí antes de seguir usando los datos con el nuevo alcance.
        </p>
      </LegalSection>
    </LegalLayout>
  )
}
