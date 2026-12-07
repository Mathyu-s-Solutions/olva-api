# olva-api: la API de Olva Courier para Node.js y TypeScript

[![npm](https://img.shields.io/npm/v/olva-api.svg)](https://www.npmjs.com/package/olva-api)
[![licencia MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](./LICENSE)

Cliente de la **[API de Olva de Mathyu's APIs](https://olva.mathyusolutions.com/)** para conectar tu tienda online o tu sistema con Olva Courier: rastreo de guías (hasta 50 en una sola consulta), oficinas y tiendas de Olva, ubigeos, cotización, registro de envíos con rótulo en PDF y avisos por webhook cuando un envío cambia de estado.

- Sin dependencias: usa el `fetch` de Node 20+, Bun, Deno o el navegador.
- Tipado completo en TypeScript; funciona con `import` y con `require`.
- Reintenta solo ante `429` y `503` respetando `Retry-After`, y nunca repite el registro de un envío.

> No es un producto oficial de Olva Courier S.A.C. ni está afiliado a ella. Es el cliente de la API que publica [Mathyu's Solutions](https://mathyusolutions.com) en [olva.mathyusolutions.com](https://olva.mathyusolutions.com/).

## Instalación

```bash
npm install olva-api
```

Necesitas una API key: créala gratis en [olva.mathyusolutions.com](https://olva.mathyusolutions.com/pricing) (el plan de prueba trae 20 consultas al mes y las oficinas no consumen cuota).

## Rastrear una guía de Olva

```ts
import { Olva } from 'olva-api';

const olva = new Olva({ apiKey: process.env.MATHYU_API_KEY });

const envio = await olva.track({ orderNumber: '3123602', orderCode: '26' });
console.log(envio.status); // 'IN_TRANSIT', 'DELIVERED', ...
console.log(envio.events.at(-1)); // { status, description, location, at }
```

`orderNumber` es el número de tracking y `orderCode` el año de emisión: en el rótulo, `3123602-26`. El estado llega normalizado (`REGISTERED`, `IN_TRANSIT`, `AT_DESTINATION`, `OUT_FOR_DELIVERY`, `DELIVERED`, `RETURNED`, `INCIDENT`), igual que en [shalom-api](https://www.npmjs.com/package/shalom-api), así que el mismo código sirve para los dos couriers.

Para muchas guías, `trackMany` rastrea hasta **50 por llamada como una sola consulta** de tu plan, y si pasas más las manda en tandas:

```ts
const resultados = await olva.trackMany(pedidos.map((p) => ({ orderNumber: p.tracking, orderCode: '26' })));
// Mismo orden que la lista; null en las guías que Olva no tiene.
```

Más detalle en la [guía para rastrear envíos de Olva por API](https://olva.mathyusolutions.com/guias/rastrear-envios-olva-por-api).

## Oficinas de Olva y ubigeos

```ts
const enCusco = await olva.agencies.list({ department: 'Cusco' });

const cercanas = await olva.agencies.search({ near: { lat: -12.0464, lng: -77.0428 }, radiusKm: 3 });
// [{ code, name, address, district, ubigeo, distanceKm, schedule, ... }]

const provincias = await olva.locations.provinces('15'); // ubigeo INEI: 15 = Lima
```

También puedes ver el [directorio de oficinas de Olva](https://olva.mathyusolutions.com/agencias) por departamento y provincia.

## Cotizar un envío

```ts
const precio = await olva.quote({
  origin: '150101', // ubigeo de origen
  destination: '040101', // ubigeo de destino
  shipmentType: 2, // 1 = sobre, 2 = paquete
  weight: 1.5,
  deliveryType: 'D', // D = a domicilio, O = recojo en oficina
});
```

## Registrar envíos sin cuenta de Olva

Registra el envío como en el formulario web de Olva, sin contrato: pagas en la tienda (`store`), paga quien recibe (`destination`) o con código CIP de PagoEfectivo (`pagoefectivo`).

```ts
const envio = await olva.shipments.create({
  origin: '43',
  payment: 'pagoefectivo',
  sender: { documentType: 'ruc', document: '20123456789', firstNames: 'MI TIENDA SAC', phone: '987654321', email: 'ventas@mitienda.pe' },
  recipient: { documentType: 'dni', document: '12345678', firstNames: 'MARIA', lastName: 'PEREZ GOMEZ', phone: '912345678' },
  destination: { type: 'store', officeId: '500' },
  package: { weightKg: 1.5, lengthCm: 30, widthCm: 20, heightCm: 10, categoryId: 227, declaredValue: 120 },
});

console.log(envio.pagoEfectivo?.url); // enlace para pagar el CIP
console.log(envio.pin); // clave de recojo en tienda: entrégala solo al destinatario

import { writeFile } from 'node:fs/promises';
await writeFile('rotulo.pdf', await olva.shipments.label(envio.cartId));
```

Las sedes de origen, las tiendas de destino y las categorías salen de `shipments.origins()`, `shipments.destinations({ origin })` y `shipments.categories()`.

## Webhooks: avisos cuando cambia el estado

```ts
await olva.webhooks.set({ url: 'https://mitienda.pe/webhooks/envios' });
await olva.tracking.subscribe({ orderNumber: '3123602', orderCode: '26' });
// La API revisa la guía sin costo hasta que se entrega o se devuelve (máximo 60 días)
// y manda un evento `tracking.updated` a tu webhook en cada cambio.
```

En tu servidor, verifica la firma con el cuerpo tal como llegó:

```ts
import { verifyWebhook } from 'olva-api';

const ok = await verifyWebhook({
  payload: cuerpoComoTexto,
  signature: req.headers['x-mathyu-signature'],
  secret: process.env.MATHYU_WEBHOOK_SECRET!,
});
```

## Errores

```ts
import { MathyuApiError } from 'olva-api';

try {
  await olva.track({ orderNumber: '3123602', orderCode: '26' });
} catch (err) {
  if (err instanceof MathyuApiError) console.log(err.status, err.message, err.retryAfter);
}
```

## Opciones

| Opción       | Por defecto                    | Para qué                                     |
| ------------ | ------------------------------ | -------------------------------------------- |
| `apiKey`     | `process.env.MATHYU_API_KEY`   | Tu API key (cabecera `x-api-key`).           |
| `timeout`    | `30000`                        | Milisegundos por intento.                    |
| `maxRetries` | `2`                            | Reintentos ante `429` y `503`.               |
| `baseUrl`    | la API de producción           | Otro servidor, por ejemplo para pruebas.     |
| `fetch`      | `globalThis.fetch`             | Otro `fetch` (tests, proxy).                 |

## WooCommerce, n8n, ChatGPT y Claude

- **WooCommerce y n8n**: la API es REST con `x-api-key`, así que funciona igual desde un nodo HTTP Request de n8n o desde tu plugin de WordPress.
- **ChatGPT, Claude o Codex**: la misma API está disponible como servidor MCP para consultar Olva desde tu asistente. Mira [cómo conectar Olva con ChatGPT y Claude](https://olva.mathyusolutions.com/mcp).

## Enlaces

- [API de Olva Courier](https://olva.mathyusolutions.com/): qué hace, precios y API key gratis
- [Documentación de la API](https://olva.mathyusolutions.com/docs) (OpenAPI)
- [Guías](https://olva.mathyusolutions.com/guias) para integrar Olva en tu ecommerce
- También: [shalom-api](https://www.npmjs.com/package/shalom-api) para la [API de Shalom](https://shalom.mathyusolutions.com/) y [sunat-api](https://www.npmjs.com/package/sunat-api) para la [API de SUNAT](https://sunat.mathyusolutions.com/)

## Licencia

MIT © [Mathyu's Solutions](https://mathyusolutions.com)
