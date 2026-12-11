import './ValidacionProfesionalGrafico.css'

/**
 * Define los degradados que dan relieve a un sector y los aísla de otros gráficos.
 * @param {Object} props Propiedades de AcabadoSector.
 * @param {string} props.id Prefijo único de las referencias SVG.
 * @param {string} props.color Pigmento base.
 * @param {number} props.r Radio horizontal en unidades SVG.
 * @returns {import('react').ReactElement} Grupo de definiciones de iluminación.
 */
export default function AcabadoSector({ id, color, r }) {
  return <g style={{ '--pigmento': color }}>
    <linearGradient id={id + '-superior'} x1="0" y1="0" x2=".8" y2="1">
      <stop className="vg-luz" /><stop offset=".26" className="vg-medio" />
      <stop offset=".63" className="vg-color" /><stop offset="1" className="vg-medio" />
    </linearGradient>
    <linearGradient id={id + '-canto'} x1="0" x2="1">
      <stop className="vg-sombra" /><stop offset=".2" className="vg-medio" />
      <stop offset=".42" className="vg-oscuro" /><stop offset=".73" className="vg-sombra" /><stop offset="1" className="vg-color" />
    </linearGradient>
    <linearGradient id={id + '-hueco'} x1="0" y1="0" x2=".9" y2="1">
      <stop className="vg-sombra" /><stop offset=".55" className="vg-oscuro" /><stop offset="1" className="vg-medio" />
    </linearGradient>
    <linearGradient id={id + '-bisel'} x2=".7" y2="1">
      <stop className="vg-brillo" /><stop offset=".31" className="vg-medio" /><stop offset=".6" className="vg-oscuro" /><stop offset=".86" className="vg-luz" /><stop offset="1" className="vg-medio" />
    </linearGradient>
    <radialGradient id={id + '-destello'} gradientUnits="userSpaceOnUse" cx={r * .52} cy={-r * .58} r={r * .65}>
      <stop className="vg-brillo" stopOpacity=".5" /><stop offset=".38" className="vg-luz" stopOpacity=".25" />
      <stop offset="1" className="vg-luz" stopOpacity="0" />
    </radialGradient>
    <radialGradient id={id + '-reflejo'} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={r} gradientTransform="scale(1 .87)">
      <stop offset=".48" className="vg-brillo" stopOpacity=".52" /><stop offset=".59" className="vg-brillo" stopOpacity="0" />
      <stop offset=".82" className="vg-brillo" stopOpacity="0" /><stop offset=".94" className="vg-brillo" stopOpacity=".35" />
      <stop offset="1" className="vg-brillo" stopOpacity=".12" />
    </radialGradient>
  </g>
}
