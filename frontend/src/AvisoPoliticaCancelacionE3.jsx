import VentanaSkilly from './VentanaSkilly.jsx'
import './AvisoPoliticaCancelacionE3.css'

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
  const porcentaje = Number(politica?.porcentaje)
  const porcentajeLegible = Number.isFinite(porcentaje)
    ? porcentaje.toLocaleString('es-CL', { maximumFractionDigits: 4 })
    : 'No informado'

  return (
    <VentanaSkilly abierta titulo="Cancelaciones y reembolsos" seccion="Antes del pago"
      descripcionId="ace3-introduccion" onCerrar={onCerrar} bloqueado={guardando}>
      <div className="ace3-porcentaje" aria-label={`Cargo máximo de cancelación ${porcentajeLegible} por ciento`}>
        <span>Cargo máximo por cancelación injustificada</span>
        <strong>{porcentajeLegible}%</strong>
      </div>
      <p id="ace3-introduccion" className="ace3-texto-breve">
        {politica?.texto || 'No se pudieron cargar las condiciones de cancelación.'}
      </p>
      <label className="ace3-aceptacion">
        <input
          type="checkbox"
          checked={acepto}
          onChange={evento => onCambiarAceptacion(evento.target.checked)}
          disabled={guardando}
        />
        <span>He leído y acepto estas condiciones de cancelación.</span>
      </label>
      {error && <p className="ace3-error" role="alert">{error}</p>}
      <footer className="ace3-pie">
        <button type="button" className="sk-boton sk-boton--secundario" onClick={onCerrar} disabled={guardando}>
          Revisar más tarde
        </button>
        <button type="button" className="sk-boton" onClick={onAceptar} disabled={!acepto || guardando || !politica?.version}>
          {guardando ? 'Registrando…' : 'Aceptar y continuar'}
        </button>
      </footer>
    </VentanaSkilly>
  )
}
