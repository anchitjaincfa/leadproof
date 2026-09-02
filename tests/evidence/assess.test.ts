/**
 * CONTRACT.md §4c — evidence assessment is a RELATIONSHIP between a fact and a predicate.
 *
 * Each block below is a way the product could quietly start lying to a contractor.
 */

import { describe, expect, it } from 'vitest';
import type { PredicateEvidence } from '@/contracts/evaluation';
import { assessEvidence, assessEvidenceSet, queueSortRank } from '@/engine/evidence/assess';
import type { PredicateRef } from '@/engine/evidence/assess';
import { ANGI_ACCOUNT, SHA, TT_ACCOUNT, fact, interval } from './_factories';

const LEAD_DELIVERED_AT = '2026-08-01T10:05:00.000Z';

const zipPredicate: PredicateRef = {
  code: 'ZIP_SET_COVERS_ANCHOR',
  anchor_kind: 'LEAD_DELIVERED_AT',
  anchor_at: LEAD_DELIVERED_AT,
};

const settingsCovered = [interval('SETTINGS', '2026-07-01T00:00:00.000Z', null)];

describe('the assessment carries no scalar ordinal', () => {
  it('returns exactly the nine PredicateEvidence axes and no score', () => {
    const result = assessEvidence(fact(), zipPredicate, settingsCovered);
    expect(Object.keys(result).sort()).toEqual([
      'completeness',
      'conflict_state',
      'custodian',
      'directness',
      'evidence_role',
      'fact_id',
      'integrity',
      'issuer',
      'temporal_fit',
    ]);
  });

  it('keeps the queue rank strictly outside the result — it is sorting, not proof', () => {
    const weak = assessEvidence(
      fact({ custodian: 'USER_UPLOAD', fact_type: 'screenshot' }),
      zipPredicate,
      [],
    );
    const rank = queueSortRank(weak);
    expect(typeof rank).toBe('number');
    expect(Object.values(weak)).not.toContain(rank);
  });
});

describe('issuer and custodian are computed independently', () => {
  // THE BUG THIS GUARDS: an Angi-issued billing PDF that the contractor downloaded and uploaded
  // by hand must keep issuer = MARKETPLACE. Manual upload changes custody, not authorship.
  const marketplacePdfUploadedByHand = fact({
    fact_id: 'fact-pdf-1',
    fact_type: 'lead_fee',
    issuer: 'MARKETPLACE',
    custodian: 'USER_UPLOAD',
    extraction_method: 'MARKETPLACE_EXPORT',
    event_at: LEAD_DELIVERED_AT,
  });

  it('does not demote a marketplace issuer just because the file was uploaded by hand', () => {
    const result = assessEvidence(marketplacePdfUploadedByHand, zipPredicate, settingsCovered);
    expect(result.issuer).toBe('MARKETPLACE');
    expect(result.custodian).toBe('USER_UPLOAD');
  });

  it('drops integrity to HASH_VERIFIED for that upload when we hold a digest', () => {
    const result = assessEvidence(marketplacePdfUploadedByHand, zipPredicate, settingsCovered, {
      artifact_sha256: SHA,
    });
    expect(result.issuer).toBe('MARKETPLACE');
    expect(result.integrity).toBe('HASH_VERIFIED');
  });

  it('leaves integrity UNVERIFIED for that upload when we hold no digest', () => {
    const result = assessEvidence(marketplacePdfUploadedByHand, zipPredicate, settingsCovered);
    expect(result.integrity).toBe('UNVERIFIED');
  });

  it('grants SOURCE_VERIFIED only for marketplace/carrier CUSTODY', () => {
    const custodied = assessEvidence(
      fact({ issuer: 'MARKETPLACE', custodian: 'MARKETPLACE' }),
      zipPredicate,
      settingsCovered,
    );
    expect(custodied.integrity).toBe('SOURCE_VERIFIED');

    const carrier = assessEvidence(
      fact({ issuer: 'CARRIER', custodian: 'CARRIER' }),
      { code: 'CARRIER_INVALID_RESULT', anchor_kind: 'LEAD_DELIVERED_AT', anchor_at: LEAD_DELIVERED_AT },
      [interval('TELEPHONY', '2026-07-01T00:00:00.000Z', null)],
    );
    expect(carrier.integrity).toBe('SOURCE_VERIFIED');
  });

  it('never grants SOURCE_VERIFIED to a customer-issued statement the pro uploaded', () => {
    const result = assessEvidence(
      fact({ issuer: 'CUSTOMER', custodian: 'USER_UPLOAD' }),
      zipPredicate,
      settingsCovered,
      { artifact_sha256: SHA },
    );
    expect(result.issuer).toBe('CUSTOMER');
    expect(result.integrity).toBe('HASH_VERIFIED');
  });

  it('reports FAILED integrity when the stored digest no longer matches', () => {
    const result = assessEvidence(fact({ custodian: 'USER_UPLOAD' }), zipPredicate, settingsCovered, {
      artifact_sha256: SHA,
      hash_mismatch: true,
    });
    expect(result.integrity).toBe('FAILED');
  });
});

describe('temporal_fit', () => {
  it('is AT_ANCHOR when the fact states an event at the anchor instant', () => {
    const result = assessEvidence(
      fact({ event_at: LEAD_DELIVERED_AT }),
      zipPredicate,
      settingsCovered,
    );
    expect(result.temporal_fit).toBe('AT_ANCHOR');
  });

  it('is AT_ANCHOR for an artifact UPLOADED LATER that documents a trustworthy earlier event', () => {
    // A marketplace lead-delivery export pulled in September, describing an August delivery.
    // Late capture of a dated record is not late knowledge — this must still work.
    const lateExportOfEarlyEvent = fact({
      fact_id: 'fact-export-1',
      fact_type: 'lead_delivered_at',
      issuer: 'MARKETPLACE',
      custodian: 'USER_UPLOAD',
      extraction_method: 'MARKETPLACE_EXPORT',
      event_at: LEAD_DELIVERED_AT,
      captured_at: '2026-09-15T09:00:00.000Z',
    });
    const result = assessEvidence(lateExportOfEarlyEvent, zipPredicate, settingsCovered, {
      artifact_sha256: SHA,
    });
    expect(result.temporal_fit).toBe('AT_ANCHOR');
    expect(result.issuer).toBe('MARKETPLACE');
    expect(result.integrity).toBe('HASH_VERIFIED');
  });

  it('is COVERS_ANCHOR when a validity interval contains the anchor', () => {
    const result = assessEvidence(
      fact({ valid_from: '2026-07-01T00:00:00.000Z', valid_to: '2026-09-01T00:00:00.000Z' }),
      zipPredicate,
      settingsCovered,
    );
    expect(result.temporal_fit).toBe('COVERS_ANCHOR');
  });

  it('treats the validity interval as half-open at both edges', () => {
    const atStart = assessEvidence(
      fact({ valid_from: LEAD_DELIVERED_AT, valid_to: '2026-09-01T00:00:00.000Z' }),
      zipPredicate,
      settingsCovered,
    );
    expect(atStart.temporal_fit).toBe('COVERS_ANCHOR');

    const atEnd = assessEvidence(
      fact({ valid_from: '2026-07-01T00:00:00.000Z', valid_to: LEAD_DELIVERED_AT }),
      zipPredicate,
      settingsCovered,
    );
    expect(atEnd.temporal_fit).toBe('BEFORE_ONLY');
  });

  it('is BEFORE_ONLY when the fact only describes earlier time', () => {
    const result = assessEvidence(
      fact({ valid_from: '2026-06-01T00:00:00.000Z', valid_to: '2026-07-01T00:00:00.000Z' }),
      zipPredicate,
      settingsCovered,
    );
    expect(result.temporal_fit).toBe('BEFORE_ONLY');
  });

  it('is AFTER_ONLY when the validity interval starts after the anchor', () => {
    const result = assessEvidence(
      fact({ valid_from: '2026-08-02T00:00:00.000Z', valid_to: null }),
      zipPredicate,
      settingsCovered,
    );
    expect(result.temporal_fit).toBe('AFTER_ONLY');
  });

  it('is AFTER_ONLY for a screenshot with no trustworthy historical timestamp', () => {
    // THE FAILURE THIS PREVENTS: today's settings screenshot offered as proof of July settings.
    const currentScreenshot = fact({
      fact_id: 'fact-shot-1',
      fact_type: 'enabled_zips',
      issuer: 'PRO',
      custodian: 'USER_UPLOAD',
      extraction_method: 'OPERATOR_SELECTION',
      event_at: null,
      valid_from: null,
      valid_to: null,
      captured_at: '2026-09-15T09:00:00.000Z',
    });
    const result = assessEvidence(currentScreenshot, zipPredicate, settingsCovered, {
      artifact_sha256: SHA,
    });
    expect(result.temporal_fit).toBe('AFTER_ONLY');
    // A clean hash does NOT rescue it: a digest proves non-mutation, never capture time.
    expect(result.integrity).toBe('HASH_VERIFIED');
  });

  it('is UNKNOWN when the predicate has no anchor instant', () => {
    const result = assessEvidence(
      fact({ event_at: LEAD_DELIVERED_AT }),
      { code: 'ZIP_SET_COVERS_ANCHOR', anchor_kind: 'LEAD_DELIVERED_AT', anchor_at: null },
      settingsCovered,
    );
    expect(result.temporal_fit).toBe('UNKNOWN');
  });

  it('compares instants, not strings, across differing ISO precisions', () => {
    const result = assessEvidence(
      fact({ event_at: '2026-08-01T10:05:00Z' }),
      zipPredicate,
      settingsCovered,
    );
    expect(result.temporal_fit).toBe('AT_ANCHOR');
  });
});

describe('directness', () => {
  it('is DIRECT when the fact states the predicate subject', () => {
    const result = assessEvidence(fact({ fact_type: 'enabled_zips' }), zipPredicate, settingsCovered);
    expect(result.directness).toBe('DIRECT');
  });

  it('is DERIVED otherwise', () => {
    const result = assessEvidence(fact({ fact_type: 'lead_fee' }), zipPredicate, settingsCovered);
    expect(result.directness).toBe('DERIVED');
  });

  it('is a relationship, not a property — the same fact differs per predicate', () => {
    const zipObservation = fact({ fact_type: 'enabled_zips' });
    const forZip = assessEvidence(zipObservation, zipPredicate, settingsCovered);
    const forChange = assessEvidence(
      zipObservation,
      { code: 'CHANGE_MATERIAL_TO_PREFERENCES', anchor_kind: 'FEE_INCURRED_AT', anchor_at: LEAD_DELIVERED_AT },
      settingsCovered,
    );
    expect(forZip.directness).toBe('DIRECT');
    expect(forChange.directness).toBe('DERIVED');
  });

  it('honours a caller-supplied override', () => {
    const result = assessEvidence(fact({ fact_type: 'lead_fee' }), zipPredicate, settingsCovered, {
      direct_fact_types: ['lead_fee'],
    });
    expect(result.directness).toBe('DIRECT');
  });
});

describe('completeness is coverage consumed per predicate', () => {
  it('is COMPLETE_FOR_PREDICATE when the stream observed the anchor', () => {
    const result = assessEvidence(fact(), zipPredicate, settingsCovered);
    expect(result.completeness).toBe('COMPLETE_FOR_PREDICATE');
  });

  it('connector starts 10:00, first snapshot 10:15, lead at 10:05 => settings is not complete', () => {
    const coverage = [
      interval('SETTINGS', '2026-08-01T10:00:00.000Z', '2026-08-01T10:15:00.000Z', 'GAP', 'AWAITING_FIRST_SNAPSHOT'),
      interval('SETTINGS', '2026-08-01T10:15:00.000Z', null),
    ];
    const firstSnapshot = fact({
      fact_type: 'enabled_zips',
      valid_from: '2026-08-01T10:15:00.000Z',
      valid_to: null,
      captured_at: '2026-08-01T10:15:00.000Z',
    });
    const result = assessEvidence(firstSnapshot, zipPredicate, coverage);
    expect(result.completeness).toBe('PARTIAL');
    // And the snapshot itself only speaks for time from 10:15 onward.
    expect(result.temporal_fit).toBe('AFTER_ONLY');
  });

  it('is UNKNOWN when the stream was never declared', () => {
    const result = assessEvidence(fact(), zipPredicate, [interval('BILLING', '2026-07-01T00:00:00.000Z', null)]);
    expect(result.completeness).toBe('UNKNOWN');
  });

  it('is UNKNOWN when the account cannot be resolved unambiguously', () => {
    const ambiguous = [
      interval('SETTINGS', '2026-07-01T00:00:00.000Z', null, 'COMPLETE', null, ANGI_ACCOUNT),
      interval('SETTINGS', '2026-07-01T00:00:00.000Z', null, 'COMPLETE', null, TT_ACCOUNT),
    ];
    expect(assessEvidence(fact(), zipPredicate, ambiguous).completeness).toBe('UNKNOWN');
    // Naming the account resolves it — coverage is per account, never per tenant.
    expect(
      assessEvidence(fact(), zipPredicate, ambiguous, { marketplace_account_id: ANGI_ACCOUNT })
        .completeness,
    ).toBe('COMPLETE_FOR_PREDICATE');
  });

  it('requires the WHOLE window when the predicate names one', () => {
    const coverage = [
      interval('OWN_MESSAGES', '2026-08-01T00:00:00.000Z', '2026-08-02T00:00:00.000Z'),
      interval('OWN_MESSAGES', '2026-08-03T00:00:00.000Z', null),
    ];
    const result = assessEvidence(
      fact({ fact_type: 'pro_message', valid_from: '2026-08-01T00:00:00.000Z', valid_to: null }),
      { code: 'NO_PERSONAL_CONTACT_SHARED', anchor_kind: 'LEAD_DELIVERED_AT', anchor_at: '2026-08-01T00:00:00.000Z' },
      coverage,
      { required_from: '2026-08-01T00:00:00.000Z', required_to: '2026-08-04T00:00:00.000Z' },
    );
    expect(result.completeness).toBe('PARTIAL');
  });

  it('is COMPLETE_FOR_PREDICATE for policy-answered predicates that no stream gates', () => {
    const result = assessEvidence(
      fact({ fact_type: 'policy_clause' }),
      { code: 'REASON_EXPLICITLY_INELIGIBLE', anchor_kind: 'LEAD_DELIVERED_AT', anchor_at: LEAD_DELIVERED_AT },
      [],
    );
    expect(result.completeness).toBe('COMPLETE_FOR_PREDICATE');
  });
});

describe('conflict_state', () => {
  const a = fact({ fact_id: 'fact-zip-a', fact_type: 'enabled_zips', normalized_value: ['43001', '43002'] });
  const b = fact({ fact_id: 'fact-zip-b', fact_type: 'enabled_zips', normalized_value: ['43001'] });

  it('is UNRESOLVED when two non-superseded facts assert contradictory values', () => {
    const results = assessEvidenceSet([a, b], zipPredicate, settingsCovered);
    expect(results.map((r) => r.conflict_state)).toEqual(['UNRESOLVED', 'UNRESOLVED']);
  });

  it('is RESOLVED once one supersedes the other', () => {
    const superseding = fact({
      fact_id: 'fact-zip-b',
      fact_type: 'enabled_zips',
      normalized_value: ['43001'],
      supersedes_fact_id: 'fact-zip-a',
    });
    const results = assessEvidenceSet([a, superseding], zipPredicate, settingsCovered);
    expect(results.map((r) => r.conflict_state)).toEqual(['RESOLVED', 'RESOLVED']);
  });

  it('is NONE when the peers agree, regardless of key order', () => {
    const x = fact({ fact_id: 'fact-1', normalized_value: { zip: '43001', enabled: true } });
    const y = fact({ fact_id: 'fact-2', normalized_value: { enabled: true, zip: '43001' } });
    const results = assessEvidenceSet([x, y], zipPredicate, settingsCovered);
    expect(results.map((r) => r.conflict_state)).toEqual(['NONE', 'NONE']);
  });

  it('does not treat different subjects as a conflict', () => {
    const zip = fact({ fact_id: 'fact-1', fact_type: 'enabled_zips', normalized_value: ['43001'] });
    const services = fact({ fact_id: 'fact-2', fact_type: 'enabled_services', normalized_value: ['svc.roof.repair'] });
    const results = assessEvidenceSet([zip, services], zipPredicate, settingsCovered);
    expect(results.map((r) => r.conflict_state)).toEqual(['NONE', 'NONE']);
  });

  it('separates subjects through subject_key_of when peers span several of them', () => {
    const account1 = fact({ fact_id: 'fact-1', normalized_value: ['43001'], source_locator: 'ANGI-SIM-88120' });
    const account2 = fact({ fact_id: 'fact-2', normalized_value: ['45901'], source_locator: 'TT-SIM-40771' });
    const results = assessEvidenceSet([account1, account2], zipPredicate, settingsCovered, {
      subject_key_of: (f) => f.source_locator,
    });
    expect(results.map((r) => r.conflict_state)).toEqual(['NONE', 'NONE']);
  });
});

describe('evidence_role', () => {
  it('defaults to PRIMARY and accepts an explicit role', () => {
    const primary: PredicateEvidence = assessEvidence(fact(), zipPredicate, settingsCovered);
    expect(primary.evidence_role).toBe('PRIMARY');
    const contradicting = assessEvidence(fact(), zipPredicate, settingsCovered, {
      evidence_role: 'CONTRADICTING',
    });
    expect(contradicting.evidence_role).toBe('CONTRADICTING');
  });
});
