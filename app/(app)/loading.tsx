/** Se ve al instante al cambiar de sección, mientras llegan los datos. */
export default function Cargando() {
  return (
    <div className="cargando" role="status" aria-label="Cargando">
      <i style={{ width: 120, height: 10 }} /><i style={{ width: 'min(320px, 70%)', height: 34 }} />
      <i style={{ height: 120, marginTop: 18 }} /><i style={{ height: 220 }} />
    </div>
  );
}
