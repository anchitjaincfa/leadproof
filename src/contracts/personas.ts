/**
 * LEADPROOF — CLOSED PERSONA REGISTRY (CONTRACT.md §0.3)
 *
 * OWNER: Agent 1 (contracts) ONLY.
 *
 * SYNTHETIC-ONLY ENFORCEMENT IS AN ALLOWLIST, NOT A DENYLIST.
 * Every string that enters the system must be a member of this registry or match the structural
 * allowlist in assertSynthetic(). A denylist over phone/email/name cannot work, because raw
 * payloads, addresses and external ids can all carry real PII.
 *
 * Phones use the NANP reserved fictional range +1 555 01xx. Emails use example.com (RFC 2606).
 * Every person, address and identifier below is invented. None of it refers to a real business,
 * a real homeowner, or a real marketplace account.
 */

export interface Persona {
  readonly persona_id: string;
  readonly display_name: string;
  readonly phone_e164: string;
  readonly email: string;
  readonly street_address: string;
  readonly city: string;
  readonly state: string;
  readonly zip: string;
}

export const PERSONAS: readonly Persona[] = [
  { persona_id: 'P01', display_name: 'Dana W.',    phone_e164: '+15550100101', email: 'dana.w@example.com',    street_address: '1420 Kestrel Row',      city: 'Fairhaven',   state: 'OH', zip: '43001' },
  { persona_id: 'P02', display_name: 'Marcus T.',  phone_e164: '+15550100102', email: 'marcus.t@example.com',  street_address: '88 Aldergrove Lane',    city: 'Fairhaven',   state: 'OH', zip: '43001' },
  { persona_id: 'P03', display_name: 'Priya N.',   phone_e164: '+15550100103', email: 'priya.n@example.com',   street_address: '3307 Winnow Street',    city: 'Fairhaven',   state: 'OH', zip: '43002' },
  { persona_id: 'P04', display_name: 'Gabe R.',    phone_e164: '+15550100104', email: 'gabe.r@example.com',    street_address: '19 Tinsmith Court',     city: 'Fairhaven',   state: 'OH', zip: '43002' },
  { persona_id: 'P05', display_name: 'Louise K.',  phone_e164: '+15550100105', email: 'louise.k@example.com',  street_address: '5511 Pallister Way',    city: 'Fairhaven',   state: 'OH', zip: '43003' },
  { persona_id: 'P06', display_name: 'Tomas V.',   phone_e164: '+15550100106', email: 'tomas.v@example.com',   street_address: '742 Bramblewood Ave',   city: 'Fairhaven',   state: 'OH', zip: '43003' },
  { persona_id: 'P07', display_name: 'Ingrid S.',  phone_e164: '+15550100107', email: 'ingrid.s@example.com',  street_address: '260 Quarrier Street',   city: 'Northgate',   state: 'OH', zip: '43101' },
  { persona_id: 'P08', display_name: 'Desmond A.', phone_e164: '+15550100108', email: 'desmond.a@example.com', street_address: '9 Corbel Place',        city: 'Northgate',   state: 'OH', zip: '43101' },
  { persona_id: 'P09', display_name: 'Renata C.',  phone_e164: '+15550100109', email: 'renata.c@example.com',  street_address: '1188 Shearwater Dr',    city: 'Northgate',   state: 'OH', zip: '43102' },
  { persona_id: 'P10', display_name: 'Owen B.',    phone_e164: '+15550100110', email: 'owen.b@example.com',    street_address: '404 Millrace Terrace',  city: 'Northgate',   state: 'OH', zip: '43102' },
  { persona_id: 'P11', display_name: 'Sylvie M.',  phone_e164: '+15550100111', email: 'sylvie.m@example.com',  street_address: '77 Larkspur Bend',      city: 'Westridge',   state: 'OH', zip: '43201' },
  { persona_id: 'P12', display_name: 'Hollis D.',  phone_e164: '+15550100112', email: 'hollis.d@example.com',  street_address: '2929 Cinder Hollow Rd', city: 'Westridge',   state: 'OH', zip: '43201' },
  { persona_id: 'P13', display_name: 'Aiko F.',    phone_e164: '+15550100113', email: 'aiko.f@example.com',    street_address: '615 Thackeray Loop',    city: 'Westridge',   state: 'OH', zip: '43202' },
  { persona_id: 'P14', display_name: 'Benito L.',  phone_e164: '+15550100114', email: 'benito.l@example.com',  street_address: '38 Wrenfield Close',    city: 'Westridge',   state: 'OH', zip: '43202' },
  { persona_id: 'P15', display_name: 'Carys H.',   phone_e164: '+15550100115', email: 'carys.h@example.com',   street_address: '1701 Gantry Street',    city: 'Eastmoor',    state: 'OH', zip: '43301' },
  { persona_id: 'P16', display_name: 'Nikolai P.', phone_e164: '+15550100116', email: 'nikolai.p@example.com', street_address: '46 Foundry Walk',       city: 'Eastmoor',    state: 'OH', zip: '43301' },
  { persona_id: 'P17', display_name: 'Ottilie G.', phone_e164: '+15550100117', email: 'ottilie.g@example.com', street_address: '820 Pennyroyal Court',  city: 'Eastmoor',    state: 'OH', zip: '43302' },
  { persona_id: 'P18', display_name: 'Rashid E.',  phone_e164: '+15550100118', email: 'rashid.e@example.com',  street_address: '133 Sablewood Drive',   city: 'Eastmoor',    state: 'OH', zip: '43302' },
  // Out-of-area personas — used by the wrong-location fixtures.
  { persona_id: 'P19', display_name: 'Marta O.',   phone_e164: '+15550100119', email: 'marta.o@example.com',   street_address: '5 Longspur Road',       city: 'Farcastle',   state: 'OH', zip: '45901' },
  { persona_id: 'P20', display_name: 'Jules Y.',   phone_e164: '+15550100120', email: 'jules.y@example.com',   street_address: '2200 Halyard Street',   city: 'Farcastle',   state: 'OH', zip: '45901' },
  { persona_id: 'P21', display_name: 'Theo Q.',    phone_e164: '+15550100121', email: 'theo.q@example.com',    street_address: '61 Draywell Lane',      city: 'Farcastle',   state: 'OH', zip: '45902' },
  // Invalid-contact personas — the carrier record proves the number is dead.
  { persona_id: 'P22', display_name: 'Vera Z.',    phone_e164: '+15550100122', email: 'vera.z@example.com',    street_address: '918 Ashlar Street',     city: 'Fairhaven',   state: 'OH', zip: '43001' },
  { persona_id: 'P23', display_name: 'Emeka I.',   phone_e164: '+15550100123', email: 'emeka.i@example.com',   street_address: '77 Kilnbrook Way',      city: 'Northgate',   state: 'OH', zip: '43101' },
  { persona_id: 'P24', display_name: 'Solveig U.', phone_e164: '+15550100124', email: 'solveig.u@example.com', street_address: '1044 Marlpit Avenue',   city: 'Westridge',   state: 'OH', zip: '43201' },
];

/** The fictional contractor whose desk this is. */
export const DEMO_TENANT = {
  tenant_id: '00000000-0000-4000-8000-000000000001',
  name: 'Kestrel Ridge Roofing (SIMULATED)',
  trade: 'ROOFING',
  home_city: 'Fairhaven',
  home_state: 'OH',
} as const;

/** ZIPs the contractor has enabled. Everything else is out of area. */
export const ENABLED_ZIPS: readonly string[] = [
  '43001', '43002', '43003', '43101', '43102', '43201', '43202', '43301', '43302',
];

export const ALL_KNOWN_ZIPS: readonly string[] = [...ENABLED_ZIPS, '45901', '45902'];

/** Marketplace service/task ids. Closed set. */
export const SERVICE_TASKS = {
  ROOF_REPLACEMENT: 'svc.roof.replacement',
  ROOF_REPAIR: 'svc.roof.repair',
  ROOF_INSPECTION: 'svc.roof.inspection',
  GUTTER_INSTALL: 'svc.gutter.install',
  SIDING_INSTALL: 'svc.siding.install',
  SOLAR_PANEL_INSTALL: 'svc.solar.install',
  CHIMNEY_REPAIR: 'svc.chimney.repair',
} as const;

/** Services the contractor actually enabled. A lead outside this set is a service mismatch. */
export const ENABLED_SERVICE_TASKS: readonly string[] = [
  SERVICE_TASKS.ROOF_REPLACEMENT,
  SERVICE_TASKS.ROOF_REPAIR,
  SERVICE_TASKS.ROOF_INSPECTION,
  SERVICE_TASKS.GUTTER_INSTALL,
];

export const TAXONOMY_VERSION = 'svc-taxonomy-2026.07';

export const MARKETPLACE_ACCOUNTS = {
  ANGI: { marketplace_account_id: 'acct-angi-0001', external_account_id: 'ANGI-SIM-88120', iana_timezone: 'America/New_York' },
  THUMBTACK: { marketplace_account_id: 'acct-tt-0001', external_account_id: 'TT-SIM-40771', iana_timezone: 'America/New_York' },
} as const;

// ---------------------------------------------------------------------------
// assertSynthetic — the allowlist
// ---------------------------------------------------------------------------

const REGISTRY_VALUES: ReadonlySet<string> = new Set<string>([
  ...PERSONAS.flatMap((p) => [
    p.persona_id, p.display_name, p.phone_e164, p.email,
    p.street_address, p.city, p.state, p.zip,
  ]),
  ...ALL_KNOWN_ZIPS,
  ...Object.values(SERVICE_TASKS),
  TAXONOMY_VERSION,
  DEMO_TENANT.tenant_id, DEMO_TENANT.name, DEMO_TENANT.trade,
  DEMO_TENANT.home_city, DEMO_TENANT.home_state,
  ...Object.values(MARKETPLACE_ACCOUNTS).flatMap((a) => [
    a.marketplace_account_id, a.external_account_id, a.iana_timezone,
  ]),
]);

/** Structural forms that carry no personal data and are therefore always allowed. */
const STRUCTURAL_ALLOWLIST: readonly RegExp[] = [
  /^$/,
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/,      // ISO instant
  /^\d{4}-\d{2}-\d{2}$/,                                       // ISO date
  /^[A-Z][A-Z0-9_]*$/,                                         // enum member / code
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, // uuid
  /^[0-9a-f]{64}$/i,                                           // sha256
  /^-?\d+(\.\d+)?$/,                                           // number-as-string
  /^[A-Z]{3}$/,                                                // currency
  /^(ANGI|TT)-(SIM|FEE|LEAD|PROJ|TXN|CASE)-[A-Z0-9-]+$/,       // simulated external ids
  /^(acct|lead|fee|proj|case|run|fact|art|txn|alloc|evt)-[a-z0-9-]+$/, // internal ids
  /^svc\.[a-z.]+$/,                                            // service taxonomy
  /^America\/[A-Za-z_]+$/,                                     // iana zone
  /^https:\/\/(help\.thumbtack\.com|intercom\.help\/angi)\/\S*$/, // policy source urls
];

export class NonSyntheticInputError extends Error {
  constructor(public readonly path: string, public readonly value: string) {
    super(`NON_SYNTHETIC_INPUT at ${path}`);
    this.name = 'NonSyntheticInputError';
  }
}

function isAllowed(value: string): boolean {
  if (REGISTRY_VALUES.has(value)) return true;
  return STRUCTURAL_ALLOWLIST.some((re) => re.test(value));
}

/**
 * Validates EVERY string in a payload, recursively — including raw_payload, addresses and all
 * external_*_id fields. Throws NonSyntheticInputError on the first non-registry, non-structural
 * value. Callers turn that into ingest_row.error_code = NON_SYNTHETIC_INPUT and keep the rest of
 * the batch.
 */
export function assertSynthetic(payload: unknown, path = '$'): void {
  if (payload === null || payload === undefined) return;
  if (typeof payload === 'string') {
    if (!isAllowed(payload)) throw new NonSyntheticInputError(path, payload);
    return;
  }
  if (typeof payload === 'number' || typeof payload === 'boolean') return;
  if (Array.isArray(payload)) {
    payload.forEach((v, i) => assertSynthetic(v, `${path}[${i}]`));
    return;
  }
  if (typeof payload === 'object') {
    for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
      if (!isAllowed(k) && !/^[a-z][a-z0-9_]*$/.test(k)) {
        throw new NonSyntheticInputError(`${path}.${k}`, k);
      }
      assertSynthetic(v, `${path}.${k}`);
    }
  }
}

export function isSynthetic(payload: unknown): boolean {
  try {
    assertSynthetic(payload);
    return true;
  } catch {
    return false;
  }
}
