import './TarjetaSolicitud.css'

import { nombreEstado } from './estadosSolicitud.mjs'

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
