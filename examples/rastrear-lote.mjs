// Rastrea hasta 50 guías de Olva en una sola consulta:
//   MATHYU_API_KEY=tu_key node examples/rastrear-lote.mjs 3123602-26 3123603-26
import { Olva, MathyuApiError } from 'olva-api';

const olva = new Olva();
const guias = process.argv.slice(2).map((arg) => {
  const [orderNumber, orderCode] = arg.split('-');
  return { orderNumber, orderCode };
});
if (!guias.length) {
  console.error('Uso: node examples/rastrear-lote.mjs <tracking>-<año> [...]');
  process.exit(1);
}

try {
  const resultados = await olva.trackMany(guias);
  resultados.forEach((r, i) => {
    const g = guias[i];
    if (!r) return console.log(`${g.orderNumber}: Olva no tiene esa guía`);
    console.log(`${g.orderNumber}: ${r.status}${r.delivered ? ` (entregado ${r.deliveredAt})` : ''}`);
  });
} catch (err) {
  if (err instanceof MathyuApiError) console.error(`Error ${err.status}: ${err.message}`);
  else throw err;
}
