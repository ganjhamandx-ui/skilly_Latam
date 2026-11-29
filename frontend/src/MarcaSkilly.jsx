/** Reutiliza el isotipo y el nombre de SKILLY en la navegación de cada área. */
export default function MarcaSkilly({ href = '/', etiqueta = 'Skilly, ir al inicio' }) {
  return (
    <a className="sk-marca" href={href} aria-label={etiqueta}>
      <span className="sk-marca__icono" aria-hidden="true">s<span className="sk-marca__punto">.</span></span>
      <span className="sk-marca__nombre" aria-hidden="true">skilly<span className="sk-marca__punto">.</span></span>
    </a>
  )
}
