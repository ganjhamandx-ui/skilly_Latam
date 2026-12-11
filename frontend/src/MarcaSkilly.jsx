/**
 * Reutiliza el isotipo y el nombre de SKILLY en la navegación de cada área.
 * @param {Object} props Destino y nombre accesible de la marca.
 * @param {string} [props.href] Ruta del enlace de marca.
 * @param {string} [props.etiqueta] Nombre anunciado por el lector de pantalla.
 * @returns {React.ReactElement} Enlace con la identidad del portal.
 */
export default function MarcaSkilly({ href = '/', etiqueta = 'Skilly, ir al inicio' }) {
  return (
    <a className="sk-marca" href={href} aria-label={etiqueta}>
      <img className="sk-marca__icono" src="/skilly.png" alt="" width="36" height="36" />
      <span className="sk-marca__nombre" aria-hidden="true">skilly<span className="sk-marca__punto">.</span></span>
    </a>
  )
}
