import VentanaSkilly from './VentanaSkilly.jsx'
import './AvisoPoliticaCancelacionE3.css'

const resumen = [
  ['¿Cuándo puede aplicarse?', 'Si la organización cancela sin una causa válida, podría aplicarse un cargo de hasta el porcentaje indicado sobre la parte del servicio que aún no se haya realizado, siempre que corresponda legalmente.'],
  ['¿Quién toma la decisión?', 'SKILLY evalúa cada solicitud antes de tomar una decisión. No se realizan descuentos automáticos.'],
  ['¿Cuándo no corresponde el cargo?', 'No se aplica por una causa justificada, incumplimiento de la otra parte o cuando corresponde una devolución íntegra, incluido el derecho a retracto cuando sea aplicable.'],
  ['¿Cómo se informa la resolución?', 'SKILLY comunica los motivos y montos de su decisión. Los cambios posteriores en las condiciones no afectan retroactivamente los acuerdos anteriores.'],
]

/**
 * Presenta la política en un portal y conserva foco y desplazamiento del documento.
 * La aceptación real corresponde al callback del contenedor y a su petición a la API.
 * @param {Object} props Propiedades controladas por el flujo de contratación.
 * @param {Object|null} props.politica Porcentaje, texto y versión de la política.
 * @param {boolean} props.acepto Valor del consentimiento en el formulario.
 * @param {function(boolean): void} props.onCambiarAceptacion Actualiza el consentimiento local.
 * @param {boolean} props.guardando Deshabilita la aceptación durante su registro.
 * @param {string} props.error Mensaje de error del registro.
 * @param {function(): void} props.onAceptar Solicita persistir la aceptación.
 * @param {function(): void} props.onCerrar Cierra el aviso; también se invoca con Escape.
 * @returns {import('react').ReactPortal} Diálogo insertado en document.body.
 */
export default function AvisoPoliticaCancelacionE3({
  politica, acepto, onCambiarAceptacion, guardando, error, onAceptar, onCerrar,
}) {
  const porcentaje = String(politica?.porcentaje ?? '').trim() ? Number(politica.porcentaje) : NaN
  const porcentajeValido = Number.isFinite(porcentaje) && porcentaje >= 0 && porcentaje <= 100
  const politicaValida = porcentajeValido && Boolean(politica?.texto?.trim()) && /^[a-f0-9]{64}$/.test(politica?.version)
  const porcentajeLegible = porcentajeValido
    ? porcentaje.toLocaleString('es-CL', { maximumFractionDigits: 4 })
    : 'No informado'

  return (
    <VentanaSkilly abierta titulo="Cancelaciones y reembolsos" seccion="Antes del pago"
      descripcionId="ace3-introduccion" variante="ace3-dialogo" onCerrar={onCerrar} bloqueado={guardando}>
      <div className="ace3-porcentaje" id="ace3-introduccion">
        <span>Cargo máximo por cancelación injustificada</span>
        <strong>{porcentajeLegible}{porcentajeValido && ' %'}</strong>
      </div>
      <div className="ace3-resumen">
        {resumen.map(([pregunta, contenido]) => (
          <section key={pregunta}><h3>{pregunta}</h3><p>{contenido}</p></section>
        ))}
      </div>
      {politica?.condiciones && <details className="ace3-condiciones">
        <summary>Alcance, condiciones e hitos de la prestación</summary><p style={{whiteSpace:'pre-line'}}>{politica.condiciones}</p>
      </details>}
      <details className="ace3-condiciones">
        <summary>Ver condiciones completas</summary>
        <p>{politica?.texto}</p>
      </details>
      {!politicaValida && <p role="alert">No se pudieron verificar las condiciones de cancelación.</p>}
      <label className="ace3-aceptacion">
        <input
          type="checkbox"
          checked={acepto}
          onChange={evento => onCambiarAceptacion(evento.target.checked)}
          disabled={guardando || !politicaValida}
        />
        <span>He leído y acepto las condiciones de la prestación, sus hitos aplicables y la política de cancelación.</span>
      </label>
      {error && <p className="ace3-error" role="alert">{error}</p>}
      <footer className="ace3-pie">
        <button type="button" className="sk-boton sk-boton--secundario" onClick={onCerrar} disabled={guardando}>
          Revisar más tarde
        </button>
        <button type="button" className="sk-boton" onClick={onAceptar} disabled={!acepto || guardando || !politicaValida}>
          {guardando ? 'Registrando…' : 'Aceptar y continuar'}
        </button>
      </footer>
    </VentanaSkilly>
  )
}
