/**
 * LEADPROOF — EVIDENCE ASSESSMENT (CONTRACT.md §4c)
 *
 * OWNER: Agent 6 (evidence / provenance / coverage).
 *
 * ============================================================================
 * THE ONE IDEA IN THIS FILE
 * ============================================================================
 * An evidence assessment is a RELATIONSHIP between a fact and a PREDICATE. It is never an
 * intrinsic property of an artifact. The same PDF is strong evidence for one predicate and
 * worthless for another, because the predicate supplies the anchor, the subject and the required
 * observation window.
 *
 * There is therefore NO SCALAR ORDINAL. The `DOCUMENTED > CORROBORATED > ASSERTED > INFERRED`
 * model is wrong and appears nowhere in this codebase: it collapses six independent questions
 * (who issued it, who held it, does it state the subject, does it describe the right moment, can
 * we tell it was not altered, did we observe enough) into one number, and the moment you have one
 * number somebody sorts by it and calls the top row proof. A derived integer may exist for QUEUE
 * SORTING only and may never determine a result.
 *
 * Pure. No DB. No `Date.now()`.
 */

import type {
  AnchorKind,
  Completeness,
  ConflictState,
  CoverageStream,
  Directness,
  Integrity,
  PredicateCode,
  TemporalFit,
} from '@/contracts/enums';
import type { CoverageInterval, EvidenceFact, Instant, PredicateEvidence } from '@/contracts/evaluation';
import { coverageForAnchor, coverageForInterval, parseInstant } from '@/engine/coverage/status';
import { PREDICATE_STREAM } from '@/engine/coverage/streams';
import { PREDICATE_DIRECT_FACT_TYPES } from './factTypes';

/** The predicate side of the relationship — everything the assessment needs about it. */
export interface PredicateRef {
  readonly code: PredicateCode;
  readonly anchor_kind: AnchorKind;
  readonly anchor_at: Instant | null;
}

export interface AssessEvidenceOptions {
  /**
   * Coverage is per `(marketplace_account_id, stream)` — never per tenant. When omitted, the
   * account is inferred only if every supplied interval belongs to the same account; ambiguity
   * yields `completeness = UNKNOWN` rather than a guess.
   */
  readonly marketplace_account_id?: string;
  /** Defaults to `PREDICATE_STREAM[predicate.code]`. `null` = policy-answered, not stream-gated. */
  readonly stream?: CoverageStream | null;
  /**
   * The interval the predicate actually needs observed. Absence claims ("no reply in 72h") must
   * set this; point-in-time claims may leave it and the anchor instant is used.
   */
  readonly required_from?: Instant | null;
  readonly required_to?: Instant | null;
  readonly evidence_role?: PredicateEvidence['evidence_role'];
  /** sha256 of the stored artifact, when Leadproof holds one. */
  readonly artifact_sha256?: string | null;
  /** Set by the ingest layer when a re-hash did not match the stored digest. */
  readonly hash_mismatch?: boolean;
  /** Overrides `PREDICATE_DIRECT_FACT_TYPES` for this call. */
  readonly direct_fact_types?: readonly string[];
  /** Other facts in the same subject scope, used only for `conflict_state`. */
  readonly peer_facts?: readonly EvidenceFact[];
  /** Defaults to `fact_type`; supply a subject-aware key when peers span several subjects. */
  readonly subject_key_of?: (fact: EvidenceFact) => string;
}

const SHA256_HEX = /^[0-9a-f]{64}$/i;

// ---------------------------------------------------------------------------
// ISSUER / CUSTODIAN — INDEPENDENT AXES
// ---------------------------------------------------------------------------

/**
 * `issuer` answers WHO CREATED THE RECORD. `custodian` answers HOW IT REACHED US.
 *
 * These are copied straight through, separately, and neither is ever allowed to rewrite the
 * other. This is a specific bug being guarded against: a marketplace-issued PDF that the operator
 * downloaded and uploaded by hand keeps `issuer = MARKETPLACE, custodian = USER_UPLOAD`. Manual
 * upload changes the CHAIN OF CUSTODY (so `integrity` drops from SOURCE_VERIFIED to
 * HASH_VERIFIED / UNVERIFIED); it does NOT demote who authored the document. Demoting the issuer
 * would tell a contractor that Angi's own billing export is a self-serving claim.
 */
function assessIssuer(fact: EvidenceFact): PredicateEvidence['issuer'] {
  return fact.issuer;
}

function assessCustodian(fact: EvidenceFact): PredicateEvidence['custodian'] {
  return fact.custodian;
}

// ---------------------------------------------------------------------------
// DIRECTNESS
// ---------------------------------------------------------------------------

function assessDirectness(
  fact: EvidenceFact,
  predicate: PredicateRef,
  options: AssessEvidenceOptions,
): Directness {
  const declared = options.direct_fact_types ?? PREDICATE_DIRECT_FACT_TYPES[predicate.code];
  if (declared.includes(fact.fact_type)) return 'DIRECT';
  if (fact.fact_type.toUpperCase() === predicate.code) return 'DIRECT';
  return 'DERIVED';
}

// ---------------------------------------------------------------------------
// TEMPORAL FIT — the one that stops the product from lying
// ---------------------------------------------------------------------------

/**
 * Does this fact describe the moment the predicate is about?
 *
 *  AT_ANCHOR      the fact states an event AT the anchor instant.
 *  COVERS_ANCHOR  the fact states a state whose validity `[valid_from, valid_to)` contains it.
 *  BEFORE_ONLY    the fact only describes time strictly before the anchor.
 *  AFTER_ONLY     the fact only describes time strictly after the anchor.
 *  UNKNOWN        no anchor, or nothing in the fact locates it in time.
 *
 * THE FAILURE THIS PREVENTS: a contractor screenshots their service-area settings today and
 * offers it as proof of what the settings were when the lead arrived in July. That artifact has
 * no `event_at` and no historical `valid_from`; all it honestly asserts is "these were the
 * settings when I took the screenshot". It is `AFTER_ONLY`, and `AFTER_ONLY` CAN NEVER SUPPORT A
 * PREDICATE ABOUT AN EARLIER INSTANT. Nothing downstream may promote it.
 *
 * The converse also has to work: an artifact UPLOADED late that DOCUMENTS a trustworthy earlier
 * event — a marketplace lead-delivery export pulled in September describing a July delivery —
 * carries `event_at` in July and is `AT_ANCHOR`. `captured_at` is consulted only when the fact
 * itself locates nothing in time, because late capture of a dated record is not late knowledge.
 */
function assessTemporalFit(fact: EvidenceFact, predicate: PredicateRef): TemporalFit {
  const anchor = parseInstant(predicate.anchor_at);
  if (anchor === null) return 'UNKNOWN';

  const eventAt = parseInstant(fact.event_at);
  if (eventAt !== null && eventAt === anchor) return 'AT_ANCHOR';

  const validFrom = parseInstant(fact.valid_from);
  const validToRaw = parseInstant(fact.valid_to);
  const validTo = fact.valid_to === null ? Number.POSITIVE_INFINITY : validToRaw;

  if (validFrom !== null && validTo !== null) {
    // Half-open, exactly as coverage intervals are: `valid_to === anchor` does NOT cover it.
    if (validFrom <= anchor && anchor < validTo) return 'COVERS_ANCHOR';
    if (validTo <= anchor) return 'BEFORE_ONLY';
    if (validFrom > anchor) return 'AFTER_ONLY';
  }

  // A one-sided validity interval still bounds the fact on that side.
  if (validFrom !== null && validTo === null) {
    return validFrom > anchor ? 'AFTER_ONLY' : 'COVERS_ANCHOR';
  }
  if (validFrom === null && validTo !== null && Number.isFinite(validTo)) {
    return validTo <= anchor ? 'BEFORE_ONLY' : 'UNKNOWN';
  }

  if (eventAt !== null) return eventAt < anchor ? 'BEFORE_ONLY' : 'AFTER_ONLY';

  // Nothing in the fact locates it in time. All it can honestly speak to is its own capture.
  const capturedAt = parseInstant(fact.captured_at);
  if (capturedAt === null) return 'UNKNOWN';
  if (capturedAt > anchor) return 'AFTER_ONLY';
  if (capturedAt < anchor) return 'BEFORE_ONLY';
  return 'AT_ANCHOR';
}

// ---------------------------------------------------------------------------
// INTEGRITY
// ---------------------------------------------------------------------------

/**
 * A HASH PROVES ONLY NON-MUTATION AFTER INGESTION.
 *
 * It does not prove authenticity — a fabricated screenshot hashes just as cleanly as a real one.
 * It does not prove capture time — the digest says nothing about when the pixels were made.
 * It does not prove the content means what the operator says it means.
 *
 * `SOURCE_VERIFIED` is therefore reserved for facts we hold under a marketplace or carrier
 * CUSTODY chain, where the counterparty itself is the source. Note it keys off `custodian`, not
 * `issuer`: a marketplace-issued document that arrived as a manual upload is at best
 * `HASH_VERIFIED`, while still keeping `issuer = MARKETPLACE`.
 */
function assessIntegrity(fact: EvidenceFact, options: AssessEvidenceOptions): Integrity {
  if (options.hash_mismatch === true) return 'FAILED';
  if (fact.custodian === 'MARKETPLACE' || fact.custodian === 'CARRIER') return 'SOURCE_VERIFIED';
  const sha = options.artifact_sha256;
  if (typeof sha === 'string' && SHA256_HEX.test(sha)) return 'HASH_VERIFIED';
  return 'UNVERIFIED';
}

// ---------------------------------------------------------------------------
// COMPLETENESS
// ---------------------------------------------------------------------------

function resolveAccountId(
  coverage: readonly CoverageInterval[],
  options: AssessEvidenceOptions,
): string | null {
  if (options.marketplace_account_id !== undefined) return options.marketplace_account_id;
  const ids = new Set(coverage.map((i) => i.marketplace_account_id));
  return ids.size === 1 ? [...ids][0] : null;
}

/**
 * Did the relevant stream actually observe everything the predicate needs?
 *
 * `COMPLETE_FOR_PREDICATE` is the only value that licenses a negative predicate to PASS
 * (see `negative.ts`), so it is granted only when the stream FULLY observes the required window
 * — not merely "we have a row from around then".
 *
 * Mapping from coverage status:
 *   COMPLETE     -> COMPLETE_FOR_PREDICATE
 *   PARTIAL      -> PARTIAL
 *   GAP          -> PARTIAL      (the stream exists; it just did not watch this moment)
 *   UNSUPPORTED  -> UNKNOWN      (we never had the ability to watch, so we know nothing)
 */
function assessCompleteness(
  predicate: PredicateRef,
  coverage: readonly CoverageInterval[],
  options: AssessEvidenceOptions,
): Completeness {
  const stream = options.stream === undefined ? PREDICATE_STREAM[predicate.code] : options.stream;
  // Policy-answered predicates are not gated by any account stream.
  if (stream === null) return 'COMPLETE_FOR_PREDICATE';

  const accountId = resolveAccountId(coverage, options);
  if (accountId === null) return 'UNKNOWN';

  const from = options.required_from ?? predicate.anchor_at;
  if (from === null) return 'UNKNOWN';
  const to = options.required_to ?? null;

  // A window question only when the caller actually named a window; otherwise the anchor instant.
  const status =
    to === null
      ? coverageForAnchor(coverage, accountId, stream, from)
      : coverageForInterval(coverage, accountId, stream, from, to);

  switch (status) {
    case 'COMPLETE':
      return 'COMPLETE_FOR_PREDICATE';
    case 'PARTIAL':
    case 'GAP':
      return 'PARTIAL';
    case 'UNSUPPORTED':
    default:
      return 'UNKNOWN';
  }
}

// ---------------------------------------------------------------------------
// CONFLICT STATE
// ---------------------------------------------------------------------------

/** Deterministic structural equality for `normalized_value`, key order independent. */
function canonicalize(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * `UNRESOLVED` when two NON-SUPERSEDED facts assert contradictory values for the same
 * `subject + fact_type`. Supersession is the only resolution mechanism: if the contradiction
 * exists only between a live fact and one it supersedes, the conflict is `RESOLVED`, and the
 * evaluator may proceed on the survivor.
 *
 * An `UNRESOLVED` conflict must never be silently averaged, preferred by recency, or ranked by
 * issuer. It surfaces, and §4a turns it into `CONFLICT`.
 */
function assessConflictState(
  fact: EvidenceFact,
  options: AssessEvidenceOptions,
): ConflictState {
  const peers = options.peer_facts ?? [];
  if (peers.length === 0) return 'NONE';

  const subjectKeyOf = options.subject_key_of ?? ((f: EvidenceFact) => f.fact_type);
  const universe = [fact, ...peers.filter((p) => p.fact_id !== fact.fact_id)];

  const supersededIds = new Set(
    universe.map((f) => f.supersedes_fact_id).filter((id): id is string => id !== null),
  );

  const key = `${subjectKeyOf(fact)}|${fact.fact_type}`;
  const sameSubject = universe.filter((f) => `${subjectKeyOf(f)}|${f.fact_type}` === key);

  const liveValues = new Set(
    sameSubject.filter((f) => !supersededIds.has(f.fact_id)).map((f) => canonicalize(f.normalized_value)),
  );
  if (liveValues.size > 1) return 'UNRESOLVED';

  const allValues = new Set(sameSubject.map((f) => canonicalize(f.normalized_value)));
  if (allValues.size > 1) return 'RESOLVED';

  return 'NONE';
}

// ---------------------------------------------------------------------------
// PUBLIC ENTRY POINT
// ---------------------------------------------------------------------------

/**
 * Assess ONE fact AGAINST ONE PREDICATE. The six axes are computed independently and returned
 * side by side; nothing here combines them into a score, and nothing here decides a
 * `PredicateResult`. §4a owns roll-up, `negative.ts` owns absence proofs.
 */
export function assessEvidence(
  fact: EvidenceFact,
  predicate: PredicateRef,
  coverage: readonly CoverageInterval[],
  options: AssessEvidenceOptions = {},
): PredicateEvidence {
  return {
    fact_id: fact.fact_id,
    evidence_role: options.evidence_role ?? 'PRIMARY',
    issuer: assessIssuer(fact),
    custodian: assessCustodian(fact),
    directness: assessDirectness(fact, predicate, options),
    temporal_fit: assessTemporalFit(fact, predicate),
    integrity: assessIntegrity(fact, options),
    completeness: assessCompleteness(predicate, coverage, options),
    conflict_state: assessConflictState(fact, options),
  };
}

/** Convenience for evaluators assessing a whole fact set against one predicate. */
export function assessEvidenceSet(
  facts: readonly EvidenceFact[],
  predicate: PredicateRef,
  coverage: readonly CoverageInterval[],
  options: AssessEvidenceOptions = {},
): readonly PredicateEvidence[] {
  return facts.map((f) =>
    assessEvidence(f, predicate, coverage, {
      ...options,
      peer_facts: options.peer_facts ?? facts,
    }),
  );
}

/**
 * QUEUE SORTING ONLY. Never a result, never a threshold, never rendered as a score.
 * It exists so an operator's work queue can put the most workable evidence on top; §4c forbids it
 * from determining anything. Higher is more workable.
 */
export function queueSortRank(evidence: PredicateEvidence): number {
  let rank = 0;
  if (evidence.temporal_fit === 'AT_ANCHOR' || evidence.temporal_fit === 'COVERS_ANCHOR') rank += 8;
  if (evidence.completeness === 'COMPLETE_FOR_PREDICATE') rank += 4;
  if (evidence.integrity === 'SOURCE_VERIFIED') rank += 2;
  else if (evidence.integrity === 'HASH_VERIFIED') rank += 1;
  if (evidence.directness === 'DIRECT') rank += 1;
  if (evidence.conflict_state === 'UNRESOLVED') rank = 0;
  if (evidence.integrity === 'FAILED') rank = 0;
  return rank;
}
