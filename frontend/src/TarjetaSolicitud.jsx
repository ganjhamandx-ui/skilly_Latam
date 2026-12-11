import './TarjetaSolicitud.css'

import { nombreEstado } from './estadosSolicitud.mjs'

/**
 * Resume una solicitud en la bandeja y delega la navegación al detalle en el portal actual.
 * @param {Object} props Propiedades de TarjetaSolicitud.
 * @param {number} props.numero Identificador de solicitud.
 * @param {string} props.servicio Nombre del servicio.
 * @param {string} props.organizacion Organización solicitante.
 * @param {string} props.estado Estado de la solicitud.
 * @param {string} [props.coordinacion] Estado de coordinación disponible.
 * @param {Function} props.onDetalle Acceso al detalle autorizado.
 * @returns {import('react').ReactElement} Tarjeta con estados y botón de detalle.
 */
export default function TarjetaSolicitud({ numero, servicio, organizacion, estado, coordinacion, onDetalle }) {
  return <article className="sk-solicitud-tarjeta">
    <small>Solicitud #{numero}</small>
    <h3>{servicio || 'Servicio sin especificar'}</h3>
    <p>{organizacion || 'Organización sin identificar'}</p>
    <strong className="sk-solicitud-estado" data-estado={estado}>{nombreEstado(estado)}</strong>
    {coordinacion && <p>Coordinación · {nombreEstado(coordinacion)}</p>}
    <button type="button" className="sk-boton sk-boton--secundario"
      aria-label={`Ver detalle de la solicitud #${numero}`} onClick={onDetalle}>Ver detalle</button>
  </article>
}
