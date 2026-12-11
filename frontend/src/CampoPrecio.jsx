import { formatoMonetario, importeCanonico, monedas } from './precios.mjs'

/**
 * Mantiene importe y moneda en el formulario padre y comunica los errores con la validación nativa.
 * @param {Object} props Propiedades de CampoPrecio.
 * @param {string} props.id Identificador base de los controles.
 * @param {string} props.titulo Etiqueta del importe.
 * @param {Object} props.formulario Estado con importe y moneda.
 * @param {Function} props.cambiar Notifica el campo y su nuevo valor.
 * @param {boolean} [props.disabled] Inhabilita la edición.
 * @param {boolean} [props.required] Marca el importe como obligatorio.
 * @returns {import('react').ReactElement} Controles de entrada monetaria.
 */
export default function CampoPrecio({ id, titulo, formulario, cambiar, disabled, required }) {
  const { importe, moneda } = formulario
  const valor = importeCanonico(importe, moneda)
  return <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))' }}>
    <label htmlFor={id} style={{ minWidth: 0 }}>{titulo}
      <input id={id} inputMode="decimal" required={required} disabled={disabled}
        placeholder="150.000" value={importe}
        ref={input => { input?.setCustomValidity(importe && !valor
          ? 'Ingresa un importe positivo, con punto de miles y coma decimal. CLP admite solo enteros.' : '') }}
        onChange={e => cambiar('importe', e.target.value)}
        onBlur={() => { if (valor) cambiar('importe', formatoMonetario(valor, moneda).split(' ')[0]) }} />
    </label>
    <label style={{ minWidth: 0 }}>Moneda
      <select aria-label="Moneda" value={moneda} disabled={disabled} onChange={e => {
        const nueva = e.target.value
        const texto = nueva === 'CLP' ? importe.replace(/,0{1,2}$/, '') : importe
        const cantidad = importeCanonico(texto, nueva)
        if (cantidad) cambiar('importe', formatoMonetario(cantidad, nueva).split(' ')[0])
        cambiar('moneda', nueva)
      }}>
        {Object.entries(monedas).map(([codigo, nombre]) =>
          <option key={codigo} value={codigo}>{codigo} — {nombre}</option>)}
      </select>
    </label>
  </div>
}
