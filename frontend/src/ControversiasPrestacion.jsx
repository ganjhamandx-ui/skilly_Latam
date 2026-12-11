import { useEffect, useState } from 'react'
import { accionContrato } from './accionContrato.mjs'
import { formatoMonetario } from './precios.mjs'

export default function ControversiasPrestacion({ id }) {
  const [casos, setCasos] = useState([])
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [revision, setRevision] = useState(0)
  const url = `/api/seguimiento/profesional/prestaciones/${id}/controversias/`
  useEffect(() => {
    const control = new AbortController()
    fetch(url, { signal: control.signal, cache: 'no-store' }).then(async r => {
      if (!r.ok) throw Error('No se pudieron consultar las controversias.')
      const datos = await r.json()
      if (!control.signal.aborted) setCasos(datos.casos)
    }).catch(e => { if (!control.signal.aborted) setError(e.message) })
    return () => control.abort()
  }, [url, revision])
  async function responder(e, expediente) {
    e.preventDefault()
    const datos = new FormData(e.currentTarget)
    datos.set('expediente', expediente)
    if (!datos.get('evidencia')?.size) datos.delete('evidencia')
    setOcupado(true)
    setError('')
    try {
      await accionContrato(url, datos)
      setRevision(n => n + 1)
    } catch (e) { setError(e.message) } finally { setOcupado(false) }
  }
  return <>{error && <p role="alert">{error}</p>}{casos.map(c => <section className="dsp-seccion" key={c.id}>
    <h3>{c.tipo === 'CONTROVERSIA' ? 'Controversia' : 'Cancelación'} #{c.id} · {c.estado}</h3><p>{c.hechos}</p>
    {c.obligaciones && <p>Obligación cuestionada · {c.obligaciones}</p>}
    {c.hitos_cuestionados?.map(h => <p key={h.numero}>Hito cuestionado {h.numero} · {h.nombre} · {h.criterio}</p>)}
    {c.versiones.filter(v => c.entregas.includes(v.id_entrega)).map(v => <p key={v.id_entrega}>Entrega #{v.id_entrega} · versión {v.version} · {v.descripcion}</p>)}
    {c.observaciones.map((o,i) => <p key={i}>Observación de entrega #{o.id_entrega_id} · {o.detalle}</p>)}
    {c.descargo && <p>Tu respuesta · {c.descargo}</p>}
    {c.decision && <>
      <p>{c.decision} · {c.fundamento}</p>
      <p>Trabajo reconocido: {formatoMonetario(c.monto_trabajo, c.moneda)}</p>
      {c.liquidacion ? <p>Devolución según la liquidación: {formatoMonetario(c.liquidacion.monto_devolucion, c.moneda)} ·
        {' '}{c.liquidacion.estado === 'DISTRIBUCION_SIMULADA' ? 'Distribución académica registrada' : 'Liquidación autorizada'}</p>
        : <p>Devolución propuesta: {c.devolucion == null ? 'Sin devolución' : formatoMonetario(c.devolucion, c.moneda)}</p>}
    </>}
    {c.tipo === 'CONTROVERSIA' && !c.descargo && c.estado === 'PENDIENTE' && <form onSubmit={e => responder(e, c.id)}>
      <label>Respuesta y entregas que acreditan el trabajo<textarea name="posicion" minLength={10} maxLength={3000} required /></label>
      <label>Evidencia opcional (PDF, JPG o PNG, hasta 5 MB)<input name="evidencia" type="file" accept=".pdf,.jpg,.jpeg,.png" /></label>
      <button disabled={ocupado}>Presentar descargos</button>
    </form>}
  </section>)}</>
}
