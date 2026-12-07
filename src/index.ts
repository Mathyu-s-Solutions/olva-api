// olva-api: SDK de la API de Olva de Mathyu's APIs (https://olva.mathyusolutions.com).
// No es un producto oficial de Olva Courier S.A.C. ni está afiliado a ella.

import { HttpClient, type ClientOptions } from './client.js';
import {
  chunk,
  nearParam,
  type Agency,
  type AgencyFilters,
  type AgencySearch,
  type Place,
  type SubscribeResult,
  type Subscription,
  type TrackingResult,
} from './courier-types.js';
import { webhooksApi } from './webhooks.js';

export { MathyuApiError, DEFAULT_BASE_URL, type ClientOptions } from './client.js';
export type * from './courier-types.js';
export { verifyWebhook, type WebhookEvent, type TrackingUpdated, type WebhookConfigInput } from './webhooks.js';

/** Una guía de Olva: número de tracking y, si lo tienes, el año de emisión ("26"). */
export interface OlvaGuide {
  orderNumber: string;
  /** Año de emisión, 2 a 4 dígitos (en el rótulo: "3123602-26" → orderCode "26"). */
  orderCode?: string;
}

export interface QuoteInput {
  /** Ubigeo de origen (6 dígitos). */
  origin: string;
  /** Ubigeo de destino (6 dígitos). */
  destination: string;
  /** `O`: recojo en oficina (por defecto). `D`: entrega a domicilio. */
  deliveryType?: 'D' | 'O';
  /** `1`: sobre. `2`: paquete. */
  shipmentType: 1 | 2;
  /** Peso en kg. */
  weight: number;
  length?: number;
  width?: number;
  height?: number;
  partnerRate?: boolean;
}

export interface OlvaPerson {
  documentType: 'dni' | 'ruc' | 'ce' | 'passport';
  document: string;
  /** Nombres, o la razón social con RUC. */
  firstNames: string;
  /** Requerido salvo con RUC. */
  lastName?: string;
  phone: string;
  email?: string;
}

export interface DestinationsQuery {
  /** Id de la sede de origen. */
  origin: string;
  /** `store` (por defecto) o `home`. */
  type?: 'store' | 'home';
  payment?: 'store' | 'destination' | 'pagoefectivo';
  q?: string;
  department?: string;
  province?: string;
  district?: string;
  /** Hasta 500 (por defecto, 50). */
  limit?: number;
}

export interface ShipmentInput {
  /** Sede de origen (de `shipments.origins`). */
  origin: string;
  /** `store`: pagas en la tienda. `destination`: paga quien recibe. `pagoefectivo`: código CIP. */
  payment: 'store' | 'destination' | 'pagoefectivo';
  /** Remitente (el correo es obligatorio). */
  sender: OlvaPerson & { email: string };
  recipient: OlvaPerson;
  /** Recojo en tienda (`officeId` de `shipments.destinations`) o entrega a domicilio. */
  destination:
    | { type: 'store'; officeId: string }
    | { type: 'home'; ubigeo: string; address: string; reference: string };
  package: {
    weightKg: number;
    lengthCm: number;
    widthCm: number;
    heightCm: number;
    /** De `shipments.categories`. */
    categoryId: number;
    /** Valor declarado en soles. */
    declaredValue: number;
    fragile?: boolean;
    insurance?: boolean;
  };
  /** Clave de 4 dígitos para recoger en tienda (si no la pasas, la genera Olva). */
  pin?: string;
  [extra: string]: unknown;
}

export interface OlvaShipment {
  /** N° de registro de Olva (pedido de preventa; sale en el rótulo). */
  orderNumber: string | null;
  /** Sirve tal cual para `track` y `tracking.subscribe` cuando Olva recibe el paquete. */
  tracking: { orderNumber: string; orderCode: string } | null;
  /** Id del registro: sirve para descargar el rótulo. */
  cartId: string;
  payment: ShipmentInput['payment'];
  total: number | null;
  currency: 'PEN';
  /** Clave para recoger en tienda. Entrégala solo al destinatario. */
  pin: string | null;
  pagoEfectivo: { cip: string | null; url: string | null } | null;
  origin: { id: string; name: string };
  destination: { type: 'store' | 'home'; name: string; ubigeo: string };
  label: string;
  raw?: unknown;
}

const raw = (o?: { raw?: boolean }) => (o?.raw ? { raw: true } : undefined);

/**
 * Cliente de la API de Olva Courier: rastreo de guías, oficinas, ubigeos, cotización, envíos y webhooks.
 *
 * ```ts
 * import { Olva } from 'olva-api';
 * const olva = new Olva({ apiKey: process.env.MATHYU_API_KEY });
 * const envio = await olva.track({ orderNumber: '3123602', orderCode: '26' });
 * ```
 */
export class Olva {
  private readonly http: HttpClient;

  constructor(options: ClientOptions = {}) {
    this.http = new HttpClient(options);
    this.webhooks = webhooksApi(this.http);
  }

  /** Rastrea una guía de Olva. */
  track(guide: OlvaGuide, options?: { raw?: boolean }): Promise<TrackingResult> {
    return this.http.request('POST', '/olva/track', { body: guide, query: raw(options) });
  }

  /**
   * Rastrea varias guías: hasta 50 por llamada (una sola consulta de tu plan). Si pasas más, se
   * mandan en tandas. Mismo orden que la lista; `null` en las que Olva no tiene.
   */
  async trackMany(guides: OlvaGuide[], options?: { raw?: boolean }): Promise<Array<TrackingResult | null>> {
    const out: Array<TrackingResult | null> = [];
    for (const orders of chunk(guides, 50)) {
      out.push(
        ...(await this.http.request<Array<TrackingResult | null>>('POST', '/olva/track/batch', {
          body: { orders },
          query: raw(options),
        })),
      );
    }
    return out;
  }

  /** Cotiza un envío entre dos ubigeos. */
  quote(input: QuoteInput): Promise<unknown> {
    return this.http.request('POST', '/olva/quote', { body: input });
  }

  readonly agencies = {
    /** Todas las oficinas y tiendas de Olva, con filtros opcionales. */
    list: (filters: AgencyFilters = {}): Promise<Agency[]> =>
      this.http.request('GET', '/olva/agencies', { query: { ...filters } }),

    /** Busca oficinas por ubicación o cercanía a un punto. */
    search: (params: AgencySearch = {}): Promise<Agency[]> => {
      const { near, ...rest } = params;
      return this.http.request('GET', '/olva/agencies/search', { query: { ...rest, near: nearParam(near) } });
    },
  };

  readonly locations = {
    /** Catálogo de ubigeos de Olva (lista plana). */
    ubigeos: (): Promise<unknown[]> => this.http.request('GET', '/olva/locations/ubigeos'),
    departments: (): Promise<Place[]> => this.http.request('GET', '/olva/locations/departments'),
    provinces: (department: string): Promise<Place[]> =>
      this.http.request('GET', `/olva/locations/departments/${encodeURIComponent(department)}/provinces`),
    districts: (department: string, province: string): Promise<Place[]> =>
      this.http.request(
        'GET',
        `/olva/locations/departments/${encodeURIComponent(department)}/provinces/${encodeURIComponent(province)}/districts`,
      ),
  };

  /** Registro de envíos (como registrodeenvios.olvacourier.com), sin cuenta de Olva. */
  readonly shipments = {
    /** Registra un envío. No se reintenta solo: si falla por red, revisa antes de repetirlo. */
    create: (input: ShipmentInput, options?: { raw?: boolean }): Promise<OlvaShipment> =>
      this.http.request('POST', '/olva/shipments', { body: input, query: raw(options), retry: false }),
    /** Sedes de origen (desde dónde se envía). */
    origins: (): Promise<unknown[]> => this.http.request('GET', '/olva/shipments/origins'),
    /** Tiendas de recojo o distritos con entrega a domicilio desde una sede. */
    destinations: (query: DestinationsQuery): Promise<unknown[]> =>
      this.http.request('GET', '/olva/shipments/destinations', { query: { ...query } }),
    /** Categorías de contenido (`categoryId` del paquete). */
    categories: (): Promise<unknown[]> => this.http.request('GET', '/olva/shipments/categories'),
    /** Rótulo en PDF. */
    label: (cartId: string): Promise<Uint8Array> =>
      this.http.request('GET', `/olva/shipments/${encodeURIComponent(cartId)}/label`, { as: 'pdf' }),
  };

  /** Tu webhook: a dónde llegan los avisos de las guías vigiladas (el mismo para Shalom y Olva). */
  readonly webhooks: ReturnType<typeof webhooksApi>;

  /** Vigila guías: la API avisa a tu webhook cada vez que cambian de estado. */
  readonly tracking = {
    subscribe: (guide: OlvaGuide): Promise<SubscribeResult> =>
      this.http.request('POST', '/olva/tracking/subscriptions', { body: guide }),
    list: (options?: { includeInactive?: boolean }): Promise<Subscription[]> =>
      this.http.request('GET', '/olva/tracking/subscriptions', { query: { includeInactive: options?.includeInactive } }),
    unsubscribe: (orderNumber: string): Promise<{ orderNumber: string; active: false }> =>
      this.http.request('DELETE', '/olva/tracking/subscriptions', { query: { orderNumber } }),
  };
}

export default Olva;
