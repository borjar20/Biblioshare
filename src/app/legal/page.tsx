import { CONTACT, OWNER, POLICY_VERSION } from "@/lib/legal/policy";

export const metadata = { title: "Privacidad y condiciones · Biblioshare" };

const sections = [
  ["Privacidad",
    "Usamos tu correo, identificador, nombre de usuario y aceptación de las condiciones para gestionar la cuenta y prestar el servicio que solicitas. La beta es solo para mayores de 18 años. No pedimos fecha de nacimiento ni documentos. Para validar las invitaciones guardamos huellas del código y del correo. El código caduca a los siete días y se elimina al canjearlo, revocarlo o sustituirlo. Las invitaciones caducadas se limpian al gestionar invitaciones. Comprobamos la disponibilidad del alias al validar tu invitación. Usa un alias que no revele tu identidad.",
    "Para ofrecer las funciones que elijas guardamos tu biblioteca, importaciones, sesiones, reseñas, intereses, actividad de juego, relaciones, clubes, experiencias y aportaciones, incluidas fotos y voz. Usamos estos datos para mostrar tu progreso y personalizar sugerencias. No hay decisiones automatizadas con efectos jurídicos o similares.",
    "La base de estas funciones es la ejecución del acuerdo de uso. Para prevenir abusos, proteger cuentas y moderar contenido nos basamos en el interés legítimo de mantener segura la comunidad. Podemos conservar pruebas necesarias para atender obligaciones legales y reclamaciones. Puedes oponerte al tratamiento basado en intereses legítimos.",
    "Puedes elegir avisos opcionales y retirar tu consentimiento desde Ajustes o el dispositivo sin afectar a lo ya realizado. Las notificaciones pueden usar identificadores de dispositivo. No vendemos tus datos ni mostramos publicidad.",
    "Tu biblioteca empieza privada. Pueden verla tus seguidores aceptados. Tu alias, nombre, foto y biografía pueden identificarte en interacciones sociales. Lo compartido con clubes u otras personas sigue sus propias reglas de acceso. Si haces público tu perfil, las demás cuentas de la beta podrán consultar tu biblioteca y actividad. Las valoraciones de perfiles públicos contribuyen a estadísticas agregadas del catálogo. Revisa tus seguidores y publicaciones anteriores antes de hacerlo."],
  ["Proveedores y conservación",
    "Vercel aloja la web y Supabase gestiona cuentas, base de datos y archivos. Las búsquedas pueden enviarse a servicios de catálogo como Google Books, Open Library y TMDB. Las imágenes externas pueden comunicar tu dirección IP al proveedor. Los avisos dependen del navegador o de Google en Android.",
    "La base de datos, la autenticación y los archivos de Supabase están configurados en Irlanda. Las funciones del despliegue web de Vercel utilizan la región de Dublín. Otros servicios, como la distribución de contenido y el soporte, pueden tratar datos fuera del Espacio Económico Europeo. Puedes solicitar información sobre destinos y copias de las garantías aplicables en el correo de contacto.",
    "Revisamos las altas sin confirmar y los registros técnicos a los 30 días, los expedientes de moderación a los seis meses del cierre y las cuentas inactivas a los dos años. En cada revisión decidimos qué se puede borrar y si existe un motivo para conservar algo más tiempo. Estos plazos no implican la eliminación automática de tu cuenta.",
    "Conservamos los datos de cuenta mientras uses el servicio o hasta que solicites su supresión. Puedes borrar tus aportaciones cuando la función lo permita. Al tramitar una baja revisamos también archivos y datos compartidos. Solo se conservará lo necesario por obligaciones legales, seguridad o reclamaciones durante el plazo que las justifique. Las copias de seguridad siguen el ciclo de sustitución del proveedor."],
  ["Tus derechos",
    "Puedes pedir acceso, corrección, supresión, limitación, oposición o portabilidad y retirar consentimientos. Escribe desde el correo asociado o usa Ajustes para descargar datos y solicitar la baja. No adjuntes documentos de identidad de entrada. Si tenemos dudas, pediremos la comprobación mínima necesaria.",
    "Responderemos en un mes. Si la complejidad o el número de solicitudes exige hasta dos meses adicionales, te lo explicaremos dentro del primer mes. Puedes reclamar ante la Agencia Española de Protección de Datos o tu autoridad local."],
  ["Cookies y almacenamiento",
    "Usamos cookies de sesión para identificarte y renovar el acceso, y una cookie de hasta 30 días para recordar que has terminado la bienvenida. Guardamos en el dispositivo preferencias, temporizadores, contenido para uso sin conexión y partidas. Algunos datos locales pueden seguir ahí después de cerrar sesión.",
    "Puedes borrar los datos del sitio en el navegador o los de la aplicación en Android. Sin ellos tendrás que volver a iniciar sesión y puedes perder cambios locales sin sincronizar. En dispositivos compartidos, sincroniza antes de borrar."],
  ["Condiciones de uso",
    "Biblioshare es un servicio gratuito para registrar y compartir cultura en España y la UE. Para registrarte necesitas una invitación personal, tener 18 años cumplidos y usar tu propio correo. No compartas tu código. Las cuentas anteriores conservan el acceso sin invitación. Protege tu contraseña y avisa si alguien entra sin permiso.",
    "Conservas tus derechos sobre tus contenidos. Nos autorizas a almacenarlos, adaptarlos técnicamente y mostrarlos solo para prestar el servicio según la audiencia elegida. No subas obras ajenas sin permiso. Los datos del catálogo pueden contener errores. Puedes dejar el servicio y solicitar la baja en cualquier momento. Se mantienen tus derechos legales imperativos."],
  ["Normas de la comunidad",
    "Respeta a otras personas. No se admiten acoso, amenazas, discriminación, suplantación, spam, explotación sexual, captación de menores ni contenido ilegal. No difundas datos, fotos o grabaciones de otras personas sin autorización. Marca los spoilers.",
    "Si eres menor de 18 años y ya tienes cuenta, escríbenos para recuperar tus datos o tramitar la baja. Puedes bloquear y denunciar contactos no deseados."],
  ["Denuncias y recursos",
    "Puedes denunciar sin cuenta. Indica el enlace exacto o dónde está el contenido, explica el problema y por qué crees que es ilícito o infringe las normas. Incluye nombre y correo cuando corresponda y confirma que actúas de buena fe y que la información es precisa. No reenvíes imágenes íntimas o material ilegal. No hace falta identificarte para alertar de explotación sexual infantil.",
    "Confirmaremos la recepción si podemos contactarte. Revisaremos el contexto, podremos retirar contenido o limitar cuentas y comunicaremos la decisión y sus motivos cuando sea posible. Para pedir una revisión responde con la referencia y el motivo. También puedes acudir a las autoridades competentes."],
];

export default function LegalPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-7 px-5 py-10 leading-relaxed">
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">Biblioshare · Versión {POLICY_VERSION}</p>
        <h1 className="font-serif text-3xl font-semibold">Privacidad y condiciones</h1>
        <p>Responsable del servicio y del tratamiento de datos en España · {OWNER}</p>
        <a className="break-all underline" href={"mailto:" + CONTACT}>{CONTACT}</a>
      </header>
      <nav className="flex flex-wrap gap-3 text-sm underline">
        {sections.map(([title], i) => <a key={title} href={"#apartado-" + i}>{title}</a>)}
      </nav>
      {sections.map(([title, ...paragraphs], i) => (
        <section key={title} id={"apartado-" + i} className="scroll-mt-24 space-y-3">
          <h2 className="font-serif text-2xl font-semibold">{title}</h2>
          {paragraphs.map(p => <p key={p}>{p}</p>)}
          {i === 2 && <a className="underline" href="https://www.aepd.es/">Agencia Española de Protección de Datos</a>}
        </section>
      ))}
      <section className="space-y-2">
        <h2 className="font-serif text-2xl">Créditos</h2>
        <p>Datos e imágenes de cine y series de <a href="https://www.themoviedb.org/" className="underline">TMDB</a>. Disponibilidad por JustWatch.</p>
        <p lang="en">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
      </section>
      <a className="underline" href={"mailto:" + CONTACT + "?subject=Denuncia%20Biblioshare"}>Denunciar contenido por correo</a>
    </div>
  );
}
