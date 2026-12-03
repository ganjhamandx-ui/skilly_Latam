export const monedas = { CLP: 'Peso chileno', USD: 'Dólar estadounidense', EUR: 'Euro' }

export function importeCanonico(texto, moneda) {
  const partes = /^([0-9]+|[1-9][0-9]{0,2}(?:\.[0-9]{3})+)(?:,([0-9]{1,2}))?$/.exec(texto.trim())
  if (!partes || !Object.hasOwn(monedas, moneda)) return null
  const entero = partes[1].replaceAll('.', '').replace(/^0+(?=\d)/, '')
  if (entero.length > 10 || (moneda === 'CLP' && partes[2])) return null
  const valor = moneda === 'CLP' ? entero : entero + '.' + (partes[2] || '').padEnd(2, '0')
  return Number(valor) > 0 ? valor : null
}

export function formatoMonetario(valor, moneda) {
  if (valor == null || valor === '' || !moneda || !Number.isFinite(Number(valor))) return 'Sin importe'
  return new Intl.NumberFormat('es-CL', {
    minimumFractionDigits: moneda === 'CLP' ? 0 : 2, maximumFractionDigits: 2,
  }).format(Number(valor)) + ' ' + moneda
}

export function camposPrecio(precio) {
  const texto = String(precio ?? '').trim()
  const partes = /^(\d+(?:\.\d{1,2})?)\s*(CLP|USD|EUR)$/i.exec(texto)
  if (partes) {
    const moneda = partes[2].toUpperCase()
    return { importe: formatoMonetario(partes[1], moneda).split(' ')[0], moneda }
  }
  return { importe: texto.replace(/^\$\s*/, '').replace(/\s*CLP$/i, ''), moneda: 'CLP' }
}

export function mostrarPrecio(precio) {
  const { importe, moneda } = camposPrecio(precio)
  const valor = importeCanonico(importe, moneda)
  return valor ? formatoMonetario(valor, moneda) : precio || 'Consultar condiciones'
}
