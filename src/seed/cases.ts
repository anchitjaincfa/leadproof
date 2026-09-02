/**
 * LEADPROOF — SEED CASE INVENTORY (CONTRACT.md §7)
 *
 * OWNER: Agent 5 (`src/seed/**`).
 *
 * Six weeks on the desk of Kestrel Ridge Roofing (SIMULATED), the fictional contractor in
 * `@/contracts/personas`. THIS IS NOT A HIGHLIGHT REEL. Twenty-eight lead fees across both
 * marketplaces, and most of them do not pay: eligible, ineligible, ambiguous, expired, unmatched,
 * already-auto-refunded and pre-coverage cases all appear, because a product whose whole claim is
 * "an honest refusal" has to be able to show the refusals.
 *
 * Three fixtures deliberately sit OUTSIDE the six-week window: A10 (filed past the 45-day Angi
 * window), A11 (delivered before the settings connector existed) and T13 (the head of the
 * duplicate chain, 55 days back, which is what makes the chain non-transitive).
 *
 * Every instant is an offset in HOURS from `SEED_ANCHOR`, so nothing expires between demos.
 * Every persona, ZIP, service id and account id comes from the closed registry — `assertSynthetic`
 * rejects anything else, and `tests/ingest/seedIngest.test.ts` proves the whole seed imports clean.
 */

import type {
  Completeness,
  Custodian,
  FundingKind,
  Issuer,
  Marketplace,
} from '@/contracts/enums';
import { SERVICE_TASKS } from '@/contracts/personas';
import type {
  ActorParty,
  ContactChannel,
  ContactEventType,
  Disposition,
  ExtractionMethod,
  FeeStatus,
  LeadSourceType,
  ProScope,
} from '@/engine/ingest/types';

export interface SeedEventSpec {
  readonly at_h: number;
  readonly actor_party: ActorParty;
  readonly pro_scope: ProScope;
  readonly channel: ContactChannel;
  readonly event_type: ContactEventType;
  readonly disposition: Disposition | null;
  readonly contains_pro_personal_contact: boolean | null;
  readonly dials_customer: boolean;
  readonly issuer: Issuer;
  readonly custodian: Custodian;
  readonly extraction_method: ExtractionMethod;
}

export interface SeedFundingSpec {
  readonly funding_kind: FundingKind;
  readonly amount_minor: number;
}

export interface SeedInsightSpec {
  readonly window_start_h: number;
  readonly window_end_h: number;
  readonly captured_h: number;
  readonly contacted_pro_count: number;
  readonly covers_all_contacted_pros: boolean;
  readonly any_customer_reply_within_window: boolean;
  readonly first_customer_reply_h: number | null;
  readonly completeness: Completeness;
}

/** Documentation only. The engine decides; these record what the fixture is FOR. */
export const SEED_EXPECTATION = [
  'GROUND_SUPPORTED',
  'GROUND_SUPPORTED_WINDOW_EXPIRED',
  'GROUND_FAILED',
  'GROUND_UNPROVEN',
  'GROUND_NOT_APPLICABLE',
  'PREREQUISITE_FAILED',
  'POLICY_CONFLICT_MANUAL_REVIEW',
  'UNLISTED_DISCRETIONARY_MANUAL_REVIEW',
  'WAIT_AUTO_REFUND',
  'REFUSED_EXPLICITLY_INELIGIBLE',
  'ALREADY_REFUNDED_NO_NEW_CLAIM',
  'UNMATCHED_NO_LEAD',
  'DUPLICATE_COMPARATOR',
  'DUPLICATE_TARGET',
  'DUPLICATE_NON_TRANSITIVE_HEAD',
] as const;
export type SeedExpectation = (typeof SEED_EXPECTATION)[number];

export interface SeedCaseSpec {
  readonly case_code: string;
  readonly marketplace: Marketplace;
  /** What this fixture exists to demonstrate. */
  readonly narrative: string;
  readonly expectation: SeedExpectation;
  /** null => an unmatched charge with no lead behind it. */
  readonly persona_id: string | null;
  readonly source_type: LeadSourceType;
  readonly service_task_ids: readonly string[];
  readonly request_h: number | null;
  readonly delivered_h: number;
  readonly accepted_h: number | null;
  readonly fee_h: number;
  readonly amount_minor: number;
  readonly funding: readonly SeedFundingSpec[];
  readonly has_marketplace_number: boolean | null;
  readonly fee_status: FeeStatus;
  /** false => the billing export does not name the lead (drives UNMATCHED / PROPOSED). */
  readonly charge_names_lead: boolean;
  readonly events: readonly SeedEventSpec[];
  readonly insight: SeedInsightSpec | null;
  /** An automatic refund that has ALREADY posted. Such a fee must not be claimed again. */
  readonly refund_credit_h: number | null;
}

// ---------------------------------------------------------------------------
// event constructors
// ---------------------------------------------------------------------------

interface CallOptions {
  readonly carrier?: boolean;
}

function proCall(at_h: number, disposition: Disposition, options: CallOptions = {}): SeedEventSpec {
  const carrier = options.carrier === true;
  return {
    at_h,
    actor_party: 'PRO',
    pro_scope: 'THIS_PRO',
    channel: 'PHONE',
    event_type: 'OUTBOUND_CALL_ATTEMPT',
    disposition,
    contains_pro_personal_contact: null,
    dials_customer: true,
    issuer: carrier ? 'CARRIER' : 'MARKETPLACE',
    custodian: carrier ? 'CARRIER' : 'MARKETPLACE',
    extraction_method: carrier ? 'CARRIER_RECORD' : 'MARKETPLACE_EXPORT',
  };
}

function proMessage(
  at_h: number,
  channel: ContactChannel,
  contains_pro_personal_contact: boolean | null = false,
): SeedEventSpec {
  return {
    at_h,
    actor_party: 'PRO',
    pro_scope: 'THIS_PRO',
    channel,
    event_type: 'OUTBOUND_MESSAGE',
    disposition: null,
    contains_pro_personal_contact,
    dials_customer: false,
    issuer: 'PRO',
    custodian: 'MARKETPLACE',
    extraction_method: 'MARKETPLACE_EXPORT',
  };
}

function customerMessage(at_h: number, channel: ContactChannel, pro_scope: ProScope): SeedEventSpec {
  return {
    at_h,
    actor_party: 'CUSTOMER',
    pro_scope,
    channel,
    event_type: 'INBOUND_MESSAGE',
    disposition: null,
    contains_pro_personal_contact: null,
    dials_customer: false,
    issuer: 'CUSTOMER',
    custodian: 'MARKETPLACE',
    extraction_method: 'MARKETPLACE_EXPORT',
  };
}

/** The customer dialled the pro. Counts as a reply EVEN IF UNANSWERED. */
function customerCall(at_h: number, pro_scope: ProScope, disposition: Disposition): SeedEventSpec {
  return {
    at_h,
    actor_party: 'CUSTOMER',
    pro_scope,
    channel: 'PHONE',
    event_type: 'INBOUND_CALL',
    disposition,
    contains_pro_personal_contact: null,
    dials_customer: false,
    issuer: 'CARRIER',
    custodian: 'CARRIER',
    extraction_method: 'CARRIER_RECORD',
  };
}

function customerAnswered(at_h: number, pro_scope: ProScope): SeedEventSpec {
  return {
    at_h,
    actor_party: 'CUSTOMER',
    pro_scope,
    channel: 'PHONE',
    event_type: 'CALL_ANSWERED_BY_CUSTOMER',
    disposition: 'ANSWERED',
    contains_pro_personal_contact: null,
    dials_customer: false,
    issuer: 'CARRIER',
    custodian: 'CARRIER',
    extraction_method: 'CARRIER_RECORD',
  };
}

function card(amount_minor: number): readonly SeedFundingSpec[] {
  return [{ funding_kind: 'CARD', amount_minor }];
}

// ---------------------------------------------------------------------------
// ANGI — 13 fees
// ---------------------------------------------------------------------------

const ANGI_CASES: readonly SeedCaseSpec[] = [
  {
    case_code: 'A01',
    marketplace: 'ANGI',
    narrative: 'ANGI_WRONG_LOCATION_OUT_OF_AREA_ZIP',
    expectation: 'GROUND_SUPPORTED',
    persona_id: 'P19',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPLACEMENT],
    request_h: -290,
    delivered_h: -288,
    accepted_h: null,
    fee_h: -287,
    amount_minor: 11500,
    funding: card(11500),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proCall(-285, 'ANSWERED'), customerAnswered(-285, 'THIS_PRO')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'A02',
    marketplace: 'ANGI',
    narrative: 'ANGI_FIRST_CONTACT_WAS_MESSAGE_NOT_CALL',
    expectation: 'PREREQUISITE_FAILED',
    persona_id: 'P21',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPAIR],
    request_h: -242,
    delivered_h: -240,
    accepted_h: null,
    fee_h: -239,
    amount_minor: 9500,
    funding: card(9500),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    // A message at +2h, the first actual CALL at +30h. ANGI_CALL_WITHIN_24H fails.
    events: [proMessage(-238, 'EMAIL', null), proCall(-210, 'NO_ANSWER')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'A03',
    marketplace: 'ANGI',
    narrative: 'ANGI_PAUSED_LEADS_DELIVERED_DURING_PAUSE_FEE_AFTER_UNPAUSE',
    expectation: 'GROUND_SUPPORTED',
    persona_id: 'P01',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPLACEMENT],
    request_h: -240,
    delivered_h: -238,
    accepted_h: null,
    // Pause runs -239h..-236h. Delivered inside it; the fee posts three hours after the unpause.
    fee_h: -235,
    amount_minor: 10500,
    funding: card(10500),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proCall(-237, 'ANSWERED'), customerAnswered(-237, 'THIS_PRO')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'A04',
    marketplace: 'ANGI',
    narrative: 'ANGI_PAUSED_LEADS_BUT_MANUALLY_ACCEPTED_OPPORTUNITY',
    expectation: 'GROUND_FAILED',
    persona_id: 'P02',
    source_type: 'OPPORTUNITY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPAIR],
    request_h: -239,
    delivered_h: -237,
    accepted_h: -236.5,
    fee_h: -234,
    amount_minor: 9800,
    funding: card(9800),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proCall(-236, 'ANSWERED'), customerAnswered(-236, 'THIS_PRO')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'A05',
    marketplace: 'ANGI',
    narrative: 'ANGI_INVALID_CONTACT_CARRIER_DISCONNECTED',
    expectation: 'GROUND_SUPPORTED',
    persona_id: 'P22',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPLACEMENT],
    request_h: -170,
    delivered_h: -168,
    accepted_h: null,
    fee_h: -167,
    amount_minor: 12000,
    funding: card(12000),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [
      proCall(-166, 'DISCONNECTED', { carrier: true }),
      proCall(-140, 'DISCONNECTED', { carrier: true }),
    ],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'A06',
    marketplace: 'ANGI',
    narrative: 'ANGI_INVALID_CONTACT_ONLY_VOICEMAIL_AND_NO_ANSWER',
    expectation: 'GROUND_FAILED',
    persona_id: 'P23',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPAIR],
    request_h: -162,
    delivered_h: -160,
    accepted_h: null,
    fee_h: -159,
    amount_minor: 11000,
    funding: card(11000),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    // Three attempts, no carrier invalidity. "It just rings out" is not a bad number.
    events: [proCall(-158, 'NO_ANSWER'), proCall(-150, 'VOICEMAIL'), proCall(-140, 'NO_ANSWER')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'A07',
    marketplace: 'ANGI',
    narrative: 'ANGI_SERVICE_MISMATCH_SIDING_NOT_ENABLED',
    expectation: 'GROUND_SUPPORTED',
    persona_id: 'P03',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.SIDING_INSTALL],
    request_h: -338,
    delivered_h: -336,
    accepted_h: null,
    fee_h: -335,
    amount_minor: 8900,
    funding: card(8900),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proCall(-334, 'ANSWERED'), customerAnswered(-334, 'THIS_PRO')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'A08',
    marketplace: 'ANGI',
    narrative: 'ANGI_DUPLICATE_PAIR_EARLIER_FEE',
    expectation: 'DUPLICATE_COMPARATOR',
    persona_id: 'P04',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPAIR],
    request_h: -434,
    delivered_h: -432,
    accepted_h: null,
    fee_h: -431,
    amount_minor: 7900,
    funding: card(7900),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proCall(-430, 'ANSWERED'), customerAnswered(-430, 'THIS_PRO')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'A09',
    marketplace: 'ANGI',
    narrative: 'ANGI_DUPLICATE_PAIR_LATER_FEE_TWELVE_DAYS_ON',
    expectation: 'DUPLICATE_TARGET',
    persona_id: 'P04',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPAIR],
    request_h: -146,
    delivered_h: -144,
    accepted_h: null,
    fee_h: -143,
    amount_minor: 7900,
    funding: card(7900),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proCall(-142, 'ANSWERED'), customerAnswered(-142, 'THIS_PRO')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'A10',
    marketplace: 'ANGI',
    narrative: 'ANGI_GROUND_SUPPORTED_BUT_FILED_PAST_45_DAY_WINDOW',
    expectation: 'GROUND_SUPPORTED_WINDOW_EXPIRED',
    persona_id: 'P20',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPLACEMENT],
    request_h: -1130,
    delivered_h: -1128,
    accepted_h: null,
    fee_h: -1127,
    amount_minor: 10200,
    funding: card(10200),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [
      proCall(-1126, 'INVALID_NUMBER', { carrier: true }),
      proCall(-1100, 'INVALID_NUMBER', { carrier: true }),
    ],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'A11',
    marketplace: 'ANGI',
    narrative: 'ANGI_PRE_COVERAGE_SETTINGS_STREAM_DOES_NOT_COVER_ANCHOR',
    expectation: 'GROUND_UNPROVEN',
    persona_id: 'P06',
    source_type: 'AUTOMATIC_DELIVERY',
    // Solar is not in ENABLED_SERVICE_TASKS, but the settings connector only starts at -20d,
    // so ENABLED_SERVICES_COVER_ANCHOR cannot be proven for a lead delivered at -25d.
    service_task_ids: [SERVICE_TASKS.SOLAR_PANEL_INSTALL],
    request_h: -602,
    delivered_h: -600,
    accepted_h: null,
    fee_h: -599,
    amount_minor: 9900,
    funding: card(9900),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proCall(-598, 'ANSWERED'), customerAnswered(-598, 'THIS_PRO')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'A12',
    marketplace: 'ANGI',
    narrative: 'ANGI_UNLISTED_BILLING_ANOMALY_NO_NAMED_GROUND_FITS',
    expectation: 'UNLISTED_DISCRETIONARY_MANUAL_REVIEW',
    persona_id: 'P07',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_INSPECTION],
    request_h: -98,
    delivered_h: -96,
    accepted_h: null,
    fee_h: -95,
    // Charged at roughly twice the list price for this task. Angi's five reasons are
    // non-exhaustive, so this is discretionary, never an automatic refusal.
    amount_minor: 24000,
    funding: card(24000),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [
      proCall(-94, 'ANSWERED'),
      customerAnswered(-94, 'THIS_PRO'),
      // The customer rang us back and we missed it. That still counts as a reply.
      customerCall(-90, 'THIS_PRO', 'NO_ANSWER'),
    ],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'A13',
    marketplace: 'ANGI',
    narrative: 'ANGI_UNMATCHED_CHARGE_WITH_NO_LEAD_BEHIND_IT',
    expectation: 'UNMATCHED_NO_LEAD',
    persona_id: null,
    source_type: 'UNKNOWN',
    service_task_ids: [],
    request_h: null,
    delivered_h: -72,
    accepted_h: null,
    fee_h: -72,
    amount_minor: 8500,
    funding: card(8500),
    has_marketplace_number: null,
    fee_status: 'CHARGED',
    charge_names_lead: false,
    events: [],
    insight: null,
    refund_credit_h: null,
  },
];

// ---------------------------------------------------------------------------
// THUMBTACK — 15 fees
// ---------------------------------------------------------------------------

const THUMBTACK_CASES: readonly SeedCaseSpec[] = [
  {
    case_code: 'T01',
    marketplace: 'THUMBTACK',
    narrative: 'TT_NUMBERS_72H_STILL_RUNNING_GENUINE_WAIT_AUTO_REFUND',
    expectation: 'WAIT_AUTO_REFUND',
    persona_id: 'P08',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPLACEMENT],
    // Request at -40h, so the 72-hour deadline lands 32 hours AFTER the anchor: still running.
    request_h: -40,
    delivered_h: -39,
    accepted_h: -38,
    fee_h: -39,
    amount_minor: 6500,
    funding: card(6500),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proMessage(-38, 'MESSENGER'), proCall(-37, 'NO_ANSWER')],
    // No competition insight can exist yet: the window has not closed. The project-wide
    // predicate is UNPROVEN, and the honest action is to WAIT, not to file.
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'T02',
    marketplace: 'THUMBTACK',
    narrative: 'TT_PRO_SHARED_PERSONAL_NUMBER_AND_FORFEITED_THE_AUTOMATIC_REFUND',
    expectation: 'GROUND_FAILED',
    persona_id: 'P09',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPLACEMENT],
    request_h: -240,
    delivered_h: -239,
    accepted_h: -238,
    fee_h: -239,
    amount_minor: 7500,
    funding: card(7500),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    // THE CENTREPIECE. Accepted and responded inside four business hours, nobody ever replied,
    // every other predicate passes — and the second message ("just text my cell") moved the
    // conversation off the Thumbtack number, which forfeits the automatic refund outright.
    events: [
      proMessage(-238, 'MESSENGER', false),
      proMessage(-236, 'MESSENGER', true),
      proCall(-230, 'NO_ANSWER'),
    ],
    insight: {
      window_start_h: -240,
      window_end_h: -168,
      captured_h: -167,
      contacted_pro_count: 4,
      covers_all_contacted_pros: true,
      any_customer_reply_within_window: false,
      first_customer_reply_h: null,
      completeness: 'COMPLETE_FOR_PREDICATE',
    },
    refund_credit_h: null,
  },
  {
    case_code: 'T03',
    marketplace: 'THUMBTACK',
    narrative: 'TT_ANOTHER_PRO_GOT_A_REPLY_AT_50H_PROJECT_WIDE_RULE_DEFEATS_IT',
    expectation: 'GROUND_FAILED',
    persona_id: 'P10',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPAIR],
    request_h: -300,
    delivered_h: -299,
    accepted_h: -298,
    fee_h: -299,
    amount_minor: 8200,
    funding: card(8200),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    // Our thread is silent. A COMPETING pro heard back at +50h, and the 72-hour rule is
    // project-wide, so the customer did reply — just not to us.
    events: [
      proMessage(-298, 'MESSENGER'),
      proCall(-296, 'NO_ANSWER'),
      customerMessage(-250, 'MESSENGER', 'ANY_PRO'),
    ],
    insight: {
      window_start_h: -300,
      window_end_h: -228,
      captured_h: -227,
      contacted_pro_count: 3,
      covers_all_contacted_pros: true,
      any_customer_reply_within_window: true,
      first_customer_reply_h: -250,
      completeness: 'COMPLETE_FOR_PREDICATE',
    },
    refund_credit_h: null,
  },
  {
    case_code: 'T04',
    marketplace: 'THUMBTACK',
    narrative: 'TT_CUSTOMER_GHOSTED_ME_MUST_BE_REFUSED_AS_A_MANUAL_CLAIM',
    expectation: 'REFUSED_EXPLICITLY_INELIGIBLE',
    persona_id: 'P11',
    source_type: 'AUTOMATIC_DELIVERY',
    // Inspection is one of the services that gets no Thumbtack number, so the automatic lane is
    // NOT_APPLICABLE and there is nothing left but "the customer went quiet" — which both
    // marketplaces list as explicitly ineligible. Four attempts over two days do not change that.
    service_task_ids: [SERVICE_TASKS.ROOF_INSPECTION],
    request_h: -400,
    delivered_h: -399,
    accepted_h: -398,
    fee_h: -399,
    amount_minor: 5500,
    funding: card(5500),
    has_marketplace_number: false,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [
      proCall(-397, 'VOICEMAIL'),
      proMessage(-396, 'MESSENGER'),
      proCall(-380, 'NO_ANSWER'),
      proCall(-350, 'VOICEMAIL'),
    ],
    insight: {
      window_start_h: -400,
      window_end_h: -328,
      captured_h: -327,
      contacted_pro_count: 2,
      covers_all_contacted_pros: true,
      any_customer_reply_within_window: false,
      first_customer_reply_h: null,
      completeness: 'COMPLETE_FOR_PREDICATE',
    },
    refund_credit_h: null,
  },
  {
    case_code: 'T05',
    marketplace: 'THUMBTACK',
    narrative: 'TT_AUTOMATIC_REFUND_ALREADY_POSTED_MUST_NOT_BE_CLAIMED_AGAIN',
    expectation: 'ALREADY_REFUNDED_NO_NEW_CLAIM',
    persona_id: 'P12',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPLACEMENT],
    request_h: -350,
    delivered_h: -349,
    accepted_h: -348,
    fee_h: -349,
    amount_minor: 7000,
    funding: card(7000),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proMessage(-348, 'MESSENGER'), proCall(-346, 'NO_ANSWER')],
    insight: {
      window_start_h: -350,
      window_end_h: -278,
      captured_h: -277,
      contacted_pro_count: 3,
      covers_all_contacted_pros: true,
      any_customer_reply_within_window: false,
      first_customer_reply_h: null,
      completeness: 'COMPLETE_FOR_PREDICATE',
    },
    // Thumbtack already refunded this one automatically. TT_NOT_ALREADY_REFUNDED must catch it.
    refund_credit_h: -270,
  },
  {
    case_code: 'T06',
    marketplace: 'THUMBTACK',
    narrative: 'TT_INVALID_PHONE_CARRIER_SIT_TONE_ON_A_MIXED_FUNDED_FEE',
    expectation: 'GROUND_SUPPORTED',
    persona_id: 'P24',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPAIR],
    request_h: -202,
    delivered_h: -200,
    accepted_h: -198,
    fee_h: -199,
    // $50 card + $30 promotional. A full $80 recovery is $50 cashable and $30 not.
    amount_minor: 8000,
    funding: [
      { funding_kind: 'CARD', amount_minor: 5000 },
      { funding_kind: 'PROMOTIONAL', amount_minor: 3000 },
    ],
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [
      proCall(-197, 'SIT_TONE', { carrier: true }),
      proCall(-190, 'SIT_TONE', { carrier: true }),
    ],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'T07',
    marketplace: 'THUMBTACK',
    narrative: 'TT_FIRST_CONTACT_NO_THANKS_FROM_AN_OPPORTUNITY',
    expectation: 'GROUND_SUPPORTED',
    persona_id: 'P13',
    source_type: 'OPPORTUNITY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPLACEMENT],
    request_h: -180,
    delivered_h: -179,
    accepted_h: -178,
    fee_h: -179,
    amount_minor: 6800,
    funding: card(6800),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proMessage(-177, 'MESSENGER'), customerMessage(-176, 'MESSENGER', 'THIS_PRO')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'T08',
    marketplace: 'THUMBTACK',
    narrative: 'TT_SAME_NO_THANKS_BUT_SEARCH_SOURCED_SO_THE_GROUND_FAILS',
    expectation: 'GROUND_FAILED',
    persona_id: 'P14',
    source_type: 'SEARCH',
    service_task_ids: [SERVICE_TASKS.ROOF_REPAIR],
    request_h: -170,
    delivered_h: -169,
    accepted_h: -168,
    fee_h: -169,
    amount_minor: 6400,
    funding: card(6400),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    // Identical thread to T07. SOURCE_CHANNEL_IS_OPPORTUNITY is mandatory, so this one fails.
    events: [proMessage(-167, 'MESSENGER'), customerMessage(-166, 'MESSENGER', 'THIS_PRO')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'T09',
    marketplace: 'THUMBTACK',
    narrative: 'TT_JOB_CHANGED_AFTER_PURCHASE_AWAITING_FIELD_LEVEL_EVIDENCE',
    expectation: 'GROUND_UNPROVEN',
    persona_id: 'P15',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPLACEMENT],
    request_h: -260,
    delivered_h: -259,
    accepted_h: -258,
    fee_h: -259,
    amount_minor: 9200,
    funding: card(9200),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    // The customer moved the job after purchase. ORIGINAL/CHANGED field values arrive on the
    // evidence stream (Agent 6), not on any of the six ingest formats, so until that artifact
    // lands this reads UNPROVEN — which is the honest answer, not a failure.
    events: [proMessage(-257, 'MESSENGER'), customerMessage(-250, 'MESSENGER', 'THIS_PRO')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'T10',
    marketplace: 'THUMBTACK',
    narrative: 'TT_OUT_OF_PREFERENCE_WITH_NO_LATER_CHANGE_FIRST_PARTY_POLICY_CONFLICT',
    expectation: 'POLICY_CONFLICT_MANUAL_REVIEW',
    persona_id: 'P19',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPLACEMENT],
    request_h: -222,
    delivered_h: -220,
    accepted_h: -218,
    fee_h: -219,
    amount_minor: 7100,
    funding: card(7100),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proMessage(-217, 'MESSENGER'), proCall(-215, 'NO_ANSWER')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'T11',
    marketplace: 'THUMBTACK',
    narrative: 'TT_CALENDAR_BLOCK_OBSERVED_BEFORE_DELIVERY_COVERS_THE_ANCHOR',
    expectation: 'GROUND_SUPPORTED',
    persona_id: 'P17',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPLACEMENT],
    request_h: -152,
    delivered_h: -150,
    accepted_h: -148,
    fee_h: -149,
    amount_minor: 8800,
    funding: card(8800),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proMessage(-147, 'MESSENGER')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'T12',
    marketplace: 'THUMBTACK',
    narrative: 'TT_CALENDAR_SNAPSHOT_CAPTURED_AFTER_DELIVERY_IS_AFTER_ONLY',
    expectation: 'GROUND_UNPROVEN',
    persona_id: 'P18',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPLACEMENT],
    request_h: -132,
    delivered_h: -130,
    accepted_h: -128,
    fee_h: -129,
    amount_minor: 8600,
    funding: card(8600),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    // The only calendar evidence is today's snapshot. It cannot speak to five days ago.
    events: [proMessage(-127, 'MESSENGER')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'T13',
    marketplace: 'THUMBTACK',
    narrative: 'TT_DUPLICATE_CHAIN_HEAD_A_AT_55_DAYS',
    expectation: 'DUPLICATE_NON_TRANSITIVE_HEAD',
    persona_id: 'P07',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPAIR],
    request_h: -1322,
    delivered_h: -1320,
    accepted_h: -1319,
    fee_h: -1319,
    amount_minor: 6900,
    funding: card(6900),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proMessage(-1318, 'MESSENGER'), proCall(-1315, 'NO_ANSWER')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'T14',
    marketplace: 'THUMBTACK',
    narrative: 'TT_DUPLICATE_CHAIN_MIDDLE_B_25_DAYS_AFTER_A',
    expectation: 'DUPLICATE_TARGET',
    persona_id: 'P07',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPAIR],
    request_h: -722,
    delivered_h: -720,
    accepted_h: -719,
    fee_h: -719,
    amount_minor: 6900,
    funding: card(6900),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    events: [proMessage(-718, 'MESSENGER'), proCall(-715, 'NO_ANSWER')],
    insight: null,
    refund_credit_h: null,
  },
  {
    case_code: 'T15',
    marketplace: 'THUMBTACK',
    narrative: 'TT_DUPLICATE_CHAIN_TAIL_C_25_DAYS_AFTER_B_BUT_50_AFTER_A',
    expectation: 'DUPLICATE_TARGET',
    persona_id: 'P07',
    source_type: 'AUTOMATIC_DELIVERY',
    service_task_ids: [SERVICE_TASKS.ROOF_REPAIR],
    request_h: -122,
    delivered_h: -120,
    accepted_h: -119,
    fee_h: -119,
    amount_minor: 6900,
    funding: card(6900),
    has_marketplace_number: true,
    fee_status: 'CHARGED',
    charge_names_lead: true,
    // C -> B qualifies (25d) and B -> A qualifies (25d), but C -> A is 50 days apart and does
    // NOT. Duplicate edges are not transitive, and the seed has to prove it.
    events: [proMessage(-118, 'MESSENGER'), proCall(-115, 'NO_ANSWER')],
    insight: null,
    refund_credit_h: null,
  },
];

export const SEED_CASES: readonly SeedCaseSpec[] = [...ANGI_CASES, ...THUMBTACK_CASES];
