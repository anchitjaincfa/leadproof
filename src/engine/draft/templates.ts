/**
 * LEADPROOF — DETERMINISTIC CLAIM TEMPLATES (CONTRACT.md §3)
 *
 * OWNER: Agent 7.
 *
 * One template per ground. Three or four sentences. Every factual value arrives through a SLOT
 * bound to a typed predicate fact; the literal text carries only grammar and the policy framing.
 *
 * The drafts state a POLICY MISMATCH, never a complaint. Writing a complaint instead of a clean
 * policy mismatch is the single most common real-world cause of denial, so the shape of the
 * output — not a reviewer's discipline — is what prevents it.
 *
 * Nothing here asserts entitlement. There is no ELIGIBLE (CONTRACT.md §0.6); the strongest
 * sentence asks for a review against a named, versioned condition.
 */

import type { GroundCode, PredicateCode } from '@/contracts/enums';
import type { SentenceRole, SlotCode } from './types';

export type TemplateSegment =
  | { readonly kind: 'LITERAL'; readonly text: string }
  | { readonly kind: 'SLOT'; readonly slot: SlotCode };

/** One renderable form of a sentence. The first satisfiable form wins. */
export interface SentenceForm {
  readonly segments: readonly TemplateSegment[];
  readonly required_slots: readonly SlotCode[];
  /** Predicates that must be PASS on the ground for this form to be usable. */
  readonly predicate_codes: readonly PredicateCode[];
}

export interface SentenceTemplate {
  readonly role: SentenceRole;
  readonly is_factual: boolean;
  readonly forms: readonly SentenceForm[];
}

export interface GroundTemplate {
  readonly ground_code: GroundCode;
  readonly reason_label: string;
  readonly sentences: readonly SentenceTemplate[];
}

export const MIN_SENTENCES = 3;
export const MAX_SENTENCES = 4;

function lit(text: string): TemplateSegment {
  return { kind: 'LITERAL', text };
}
function slot(code: SlotCode): TemplateSegment {
  return { kind: 'SLOT', slot: code };
}

/** Sentence 1 is identical for every ground: what was charged, for which lead, when. */
const IDENTIFICATION: SentenceTemplate = {
  role: 'IDENTIFICATION',
  is_factual: true,
  forms: [
    {
      segments: [
        lit('Lead '),
        slot('LEAD_EXTERNAL_ID'),
        lit(' was delivered on '),
        slot('LEAD_DELIVERED_AT'),
        lit(' and charged as fee '),
        slot('FEE_EXTERNAL_ID'),
        lit(' for '),
        slot('FEE_AMOUNT'),
        lit('.'),
      ],
      required_slots: ['LEAD_EXTERNAL_ID', 'LEAD_DELIVERED_AT', 'FEE_EXTERNAL_ID', 'FEE_AMOUNT'],
      predicate_codes: [],
    },
    {
      segments: [
        lit('Fee '),
        slot('FEE_EXTERNAL_ID'),
        lit(' of '),
        slot('FEE_AMOUNT'),
        lit(' was charged on '),
        slot('FEE_INCURRED_AT'),
        lit('.'),
      ],
      required_slots: ['FEE_EXTERNAL_ID', 'FEE_AMOUNT', 'FEE_INCURRED_AT'],
      predicate_codes: [],
    },
  ],
};

/** The closing sentence. Requests a review; never asserts entitlement. */
const REFUND_REQUEST_CLOSE: SentenceTemplate = {
  role: 'REQUEST_STATEMENT',
  is_factual: false,
  forms: [
    {
      segments: [
        lit('This matches the '),
        slot('REASON_LABEL'),
        lit(' condition in the '),
        slot('MARKETPLACE_NAME'),
        lit(' lead credit policy in effect at the time ('),
        slot('POLICY_VERSION_CODE'),
        lit('), and we are asking for a review of the '),
        slot('FEE_AMOUNT'),
        lit(' charge on that basis.'),
      ],
      required_slots: ['REASON_LABEL', 'MARKETPLACE_NAME', 'POLICY_VERSION_CODE', 'FEE_AMOUNT'],
      predicate_codes: [],
    },
  ],
};

const PHONE_KNOWN: SentenceTemplate = {
  role: 'FACT_STATEMENT',
  is_factual: true,
  forms: [
    {
      segments: [lit('The contact number supplied with this lead was '), slot('LEAD_PHONE'), lit('.')],
      required_slots: ['LEAD_PHONE'],
      predicate_codes: ['LEAD_PHONE_KNOWN'],
    },
  ],
};

const DUPLICATE_INTERVAL: SentenceTemplate = {
  role: 'FACT_STATEMENT',
  is_factual: true,
  forms: [
    {
      segments: [
        lit('The two charges are '),
        slot('DUPLICATE_INTERVAL_DAYS'),
        lit(' days apart, inside the 45-day duplicate interval.'),
      ],
      required_slots: ['DUPLICATE_INTERVAL_DAYS'],
      predicate_codes: ['DUPLICATE_INTERVAL_WITHIN_45D'],
    },
  ],
};

export const GROUND_TEMPLATES: Partial<Record<GroundCode, GroundTemplate>> = {
  ANGI_INVALID_CONTACT: {
    ground_code: 'ANGI_INVALID_CONTACT',
    reason_label: 'wrong or invalid contact information',
    sentences: [
      IDENTIFICATION,
      PHONE_KNOWN,
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('A call was placed to that number on '),
              slot('CALL_ATTEMPTED_AT'),
              lit(' and the carrier returned '),
              slot('CARRIER_DISPOSITION'),
              lit('.'),
            ],
            required_slots: ['CALL_ATTEMPTED_AT', 'CARRIER_DISPOSITION'],
            predicate_codes: ['CALL_ATTEMPTED_TO_LEAD_PHONE', 'CARRIER_INVALID_RESULT'],
          },
          {
            segments: [
              lit('A call was placed to that number on '),
              slot('CALL_ATTEMPTED_AT'),
              lit(', and the person reached on '),
              slot('WRONG_OWNER_STATEMENT_AT'),
              lit(' stated that they did not submit this request.'),
            ],
            required_slots: ['CALL_ATTEMPTED_AT', 'WRONG_OWNER_STATEMENT_AT'],
            predicate_codes: ['CALL_ATTEMPTED_TO_LEAD_PHONE', 'WRONG_OWNER_STATEMENT'],
          },
        ],
      },
      REFUND_REQUEST_CLOSE,
    ],
  },

  ANGI_WRONG_LOCATION: {
    ground_code: 'ANGI_WRONG_LOCATION',
    reason_label: 'outside the service area',
    sentences: [
      IDENTIFICATION,
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [lit('The project ZIP code on this lead is '), slot('PROJECT_ZIP'), lit('.')],
            required_slots: ['PROJECT_ZIP'],
            predicate_codes: ['PROJECT_ZIP_KNOWN'],
          },
        ],
      },
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('The service area on the account covered '),
              slot('SERVICE_AREA_ZIP_COUNT'),
              lit(' ZIP codes at the time of delivery, observed '),
              slot('SERVICE_AREA_OBSERVED_AT'),
              lit(', and '),
              slot('PROJECT_ZIP'),
              lit(' was not among them.'),
            ],
            required_slots: ['SERVICE_AREA_ZIP_COUNT', 'SERVICE_AREA_OBSERVED_AT', 'PROJECT_ZIP'],
            predicate_codes: ['ZIP_SET_COVERS_ANCHOR', 'PROJECT_ZIP_NOT_IN_SET'],
          },
        ],
      },
      REFUND_REQUEST_CLOSE,
    ],
  },

  ANGI_SERVICE_MISMATCH: {
    ground_code: 'ANGI_SERVICE_MISMATCH',
    reason_label: 'a service the account does not offer',
    sentences: [
      IDENTIFICATION,
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('The service requested on this lead is '),
              slot('LEAD_SERVICE_ID'),
              lit(' under taxonomy '),
              slot('TAXONOMY_VERSION'),
              lit('.'),
            ],
            required_slots: ['LEAD_SERVICE_ID', 'TAXONOMY_VERSION'],
            predicate_codes: ['LEAD_SERVICE_IDS_KNOWN', 'TAXONOMY_VERSION_KNOWN'],
          },
        ],
      },
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('The services enabled on the account at delivery, observed '),
              slot('ENABLED_SERVICES_OBSERVED_AT'),
              lit(', did not include '),
              slot('LEAD_SERVICE_ID'),
              lit('.'),
            ],
            required_slots: ['ENABLED_SERVICES_OBSERVED_AT', 'LEAD_SERVICE_ID'],
            predicate_codes: ['ENABLED_SERVICES_COVER_ANCHOR', 'LEAD_SERVICE_NOT_IN_ENABLED_SET'],
          },
        ],
      },
      REFUND_REQUEST_CLOSE,
    ],
  },

  ANGI_DUPLICATE: {
    ground_code: 'ANGI_DUPLICATE',
    reason_label: 'a duplicate lead',
    sentences: [
      IDENTIFICATION,
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('Fee '),
              slot('COMPARATOR_FEE_EXTERNAL_ID'),
              lit(' was charged for the same homeowner on the same project, delivered '),
              slot('COMPARATOR_DELIVERED_AT'),
              lit('.'),
            ],
            required_slots: ['COMPARATOR_FEE_EXTERNAL_ID', 'COMPARATOR_DELIVERED_AT'],
            predicate_codes: ['COMPARATOR_FEE_IDENTIFIED', 'SAME_CUSTOMER_IDENTITY', 'SAME_LEAD_OR_HOMEOWNER'],
          },
        ],
      },
      DUPLICATE_INTERVAL,
      REFUND_REQUEST_CLOSE,
    ],
  },

  ANGI_PAUSED_LEADS: {
    ground_code: 'ANGI_PAUSED_LEADS',
    reason_label: 'a lead delivered while the account was paused',
    sentences: [
      IDENTIFICATION,
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('Lead delivery on the account was paused from '),
              slot('PAUSE_STARTED_AT'),
              lit(' to '),
              slot('PAUSE_ENDED_AT'),
              lit('.'),
            ],
            required_slots: ['PAUSE_STARTED_AT', 'PAUSE_ENDED_AT'],
            predicate_codes: ['PAUSE_INTERVAL_KNOWN'],
          },
        ],
      },
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('This lead was delivered automatically at '),
              slot('LEAD_DELIVERED_AT'),
              lit(', inside that pause window.'),
            ],
            required_slots: ['LEAD_DELIVERED_AT'],
            predicate_codes: ['LEAD_DELIVERED_DURING_PAUSE', 'LEAD_AUTOMATICALLY_DELIVERED'],
          },
        ],
      },
      REFUND_REQUEST_CLOSE,
    ],
  },

  TT_JOB_CHANGED: {
    ground_code: 'TT_JOB_CHANGED',
    reason_label: 'a job that changed significantly after purchase',
    sentences: [
      IDENTIFICATION,
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('At purchase the '),
              slot('CHANGED_FIELD'),
              lit(' on this request was '),
              slot('ORIGINAL_VALUE'),
              lit('.'),
            ],
            required_slots: ['CHANGED_FIELD', 'ORIGINAL_VALUE'],
            predicate_codes: ['ORIGINAL_FIELD_VALUES_KNOWN'],
          },
        ],
      },
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('The customer changed it to '),
              slot('CHANGED_VALUE'),
              lit(' on '),
              slot('CHANGE_OCCURRED_AT'),
              lit(', after the fee was charged, and the changed value falls outside the preferences set on the account.'),
            ],
            required_slots: ['CHANGED_VALUE', 'CHANGE_OCCURRED_AT'],
            predicate_codes: [
              'CHANGED_FIELD_VALUES_KNOWN',
              'CHANGE_AUTHORED_BY_CUSTOMER',
              'CHANGE_OCCURRED_AFTER_PURCHASE',
              'CHANGE_MATERIAL_TO_PREFERENCES',
            ],
          },
        ],
      },
      REFUND_REQUEST_CLOSE,
    ],
  },

  TT_FIRST_CONTACT_NO_THANKS: {
    ground_code: 'TT_FIRST_CONTACT_NO_THANKS',
    reason_label: 'a decline on first contact from an Opportunities lead',
    sentences: [
      IDENTIFICATION,
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [lit('This lead reached the account through '), slot('SOURCE_CHANNEL'), lit('.')],
            required_slots: ['SOURCE_CHANNEL'],
            predicate_codes: ['SOURCE_CHANNEL_IS_OPPORTUNITY'],
          },
        ],
      },
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('In the complete message thread the first message from the customer, sent '),
              slot('FIRST_CUSTOMER_MESSAGE_AT'),
              lit(', declined the quote.'),
            ],
            required_slots: ['FIRST_CUSTOMER_MESSAGE_AT'],
            predicate_codes: ['ORDERED_THREAD_COMPLETE', 'FIRST_CUSTOMER_MESSAGE_IS_DECLINE'],
          },
        ],
      },
      REFUND_REQUEST_CLOSE,
    ],
  },

  TT_CALENDAR_UNAVAILABLE: {
    ground_code: 'TT_CALENDAR_UNAVAILABLE',
    reason_label: 'a requested date the account was unavailable for',
    sentences: [
      IDENTIFICATION,
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('The customer requested a specific date of '),
              slot('REQUESTED_DATE'),
              lit(' and did not indicate flexibility on dates.'),
            ],
            required_slots: ['REQUESTED_DATE'],
            predicate_codes: ['REQUESTED_DATE_SPECIFIC', 'REQUESTED_DATE_NOT_FLEXIBLE'],
          },
        ],
      },
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('The account calendar was blocked from '),
              slot('CALENDAR_BLOCK_FROM'),
              lit(' to '),
              slot('CALENDAR_BLOCK_TO'),
              lit(', covering that date at the time the lead was delivered.'),
            ],
            required_slots: ['CALENDAR_BLOCK_FROM', 'CALENDAR_BLOCK_TO'],
            predicate_codes: ['CALENDAR_BLOCK_COVERS_ANCHOR'],
          },
        ],
      },
      REFUND_REQUEST_CLOSE,
    ],
  },

  TT_INVALID_PHONE: {
    ground_code: 'TT_INVALID_PHONE',
    reason_label: 'an invalid customer phone number',
    sentences: [
      IDENTIFICATION,
      PHONE_KNOWN,
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('A call was placed to that number on '),
              slot('CALL_ATTEMPTED_AT'),
              lit(', the carrier returned '),
              slot('CARRIER_DISPOSITION'),
              lit(', and the record is a carrier result rather than a relay malfunction.'),
            ],
            required_slots: ['CALL_ATTEMPTED_AT', 'CARRIER_DISPOSITION'],
            predicate_codes: ['CALL_ATTEMPTED_TO_LEAD_PHONE', 'CARRIER_INVALID_RESULT', 'RELAY_FAILURE_EXCLUDED'],
          },
          {
            segments: [
              lit('A call was placed to that number on '),
              slot('CALL_ATTEMPTED_AT'),
              lit(', the person reached on '),
              slot('WRONG_OWNER_STATEMENT_AT'),
              lit(' stated that they did not submit this request, and the record is a carrier result rather than a relay malfunction.'),
            ],
            required_slots: ['CALL_ATTEMPTED_AT', 'WRONG_OWNER_STATEMENT_AT'],
            predicate_codes: ['CALL_ATTEMPTED_TO_LEAD_PHONE', 'WRONG_OWNER_STATEMENT', 'RELAY_FAILURE_EXCLUDED'],
          },
        ],
      },
      REFUND_REQUEST_CLOSE,
    ],
  },

  TT_DUPLICATE: {
    ground_code: 'TT_DUPLICATE',
    reason_label: 'a duplicate lead',
    sentences: [
      IDENTIFICATION,
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('Fee '),
              slot('COMPARATOR_FEE_EXTERNAL_ID'),
              lit(' was charged for the same customer on '),
              slot('COMPARATOR_DELIVERED_AT'),
              lit(', and every policy-relevant job field on the two requests is identical.'),
            ],
            required_slots: ['COMPARATOR_FEE_EXTERNAL_ID', 'COMPARATOR_DELIVERED_AT'],
            predicate_codes: ['COMPARATOR_FEE_IDENTIFIED', 'SAME_CUSTOMER_IDENTITY', 'JOB_FIELDS_IDENTICAL'],
          },
        ],
      },
      DUPLICATE_INTERVAL,
      REFUND_REQUEST_CLOSE,
    ],
  },

  TT_TOS_VIOLATION: {
    ground_code: 'TT_TOS_VIOLATION',
    reason_label: 'a Terms of Service violation',
    sentences: [
      IDENTIFICATION,
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [
              lit('The content at '),
              slot('VIOLATING_CONTENT_LOCATOR'),
              lit(', recorded '),
              slot('VIOLATION_OBSERVED_AT'),
              lit(', is being reported for review.'),
            ],
            required_slots: ['VIOLATING_CONTENT_LOCATOR', 'VIOLATION_OBSERVED_AT'],
            predicate_codes: ['VIOLATING_CONTENT_IDENTIFIED'],
          },
        ],
      },
      {
        role: 'FACT_STATEMENT',
        is_factual: true,
        forms: [
          {
            segments: [lit('The Terms of Service clause this falls under is '), slot('TOS_CLAUSE'), lit('.')],
            required_slots: ['TOS_CLAUSE'],
            predicate_codes: ['TOS_CLAUSE_CITED'],
          },
        ],
      },
      {
        role: 'REQUEST_STATEMENT',
        is_factual: false,
        forms: [
          {
            segments: [
              lit('This is submitted to '),
              slot('MARKETPLACE_NAME'),
              lit(' Trust and Safety for a determination under policy '),
              slot('POLICY_VERSION_CODE'),
              lit('; no refund outcome is asserted here.'),
            ],
            required_slots: ['MARKETPLACE_NAME', 'POLICY_VERSION_CODE'],
            predicate_codes: [],
          },
        ],
      },
    ],
  },
};

/**
 * ANGI_UNLISTED_EXCEPTION and every refusal ground deliberately have NO template. An unlisted
 * discretionary reason always rolls up to UNPROVEN and an explicitly ineligible reason always to
 * FAILED (§4a rules 1 and 2), so neither can ever reach a draft.
 */
export function templateFor(ground_code: GroundCode): GroundTemplate | undefined {
  return GROUND_TEMPLATES[ground_code];
}
