/**
 * LEADPROOF — AUDITED HUMAN OVERRIDE (CONTRACT.md §0.3, §5 decision_override)
 *
 * OWNER: Agent 7.
 *
 * A human may disagree with the engine. That disagreement is recorded with a MANDATORY
 * `note_code` from the closed enum — there is no free text anywhere in this product — and it
 * never rewrites the immutable `evaluation_run`. The override is a separate, audited row.
 */

import type { NoteCode, PredicateCode, PredicateResult } from '@/contracts/enums';
import { canonicalize } from '@/engine/draft/canonical';
import type { Instant } from '@/contracts/evaluation';
import type { AuditEvent, CaseEvent, WorkflowContext } from './types';

export interface DecisionOverride {
  readonly decision_override_id: string;
  readonly tenant_id: string;
  readonly claim_case_id: string;
  readonly evaluation_run_id: string;
  readonly predicate_code: PredicateCode;
  readonly previous_result: PredicateResult;
  readonly overridden_result: PredicateResult;
  readonly note_code: NoteCode;
  readonly actor_id: string;
  readonly created_at: Instant;
  readonly simulated: true;
}

export type OverrideErrorCode = 'NOTE_CODE_REQUIRED' | 'RESULT_UNCHANGED';

export type OverrideResult =
  | {
      readonly ok: true;
      readonly override: DecisionOverride;
      readonly events: readonly CaseEvent[];
      readonly audit: readonly AuditEvent[];
    }
  | { readonly ok: false; readonly error_code: OverrideErrorCode };

export interface RecordOverrideInput {
  readonly decision_override_id: string;
  readonly tenant_id: string;
  readonly claim_case_id: string;
  readonly evaluation_run_id: string;
  readonly predicate_code: PredicateCode;
  readonly previous_result: PredicateResult;
  readonly overridden_result: PredicateResult;
  readonly note_code: NoteCode;
  readonly context: WorkflowContext;
}

export function recordOverride(input: RecordOverrideInput): OverrideResult {
  // NO_NOTE exists for events that genuinely carry no reason. An override always has one.
  if (input.note_code === 'NO_NOTE') return { ok: false, error_code: 'NOTE_CODE_REQUIRED' };
  if (input.previous_result === input.overridden_result) return { ok: false, error_code: 'RESULT_UNCHANGED' };

  const override: DecisionOverride = {
    decision_override_id: input.decision_override_id,
    tenant_id: input.tenant_id,
    claim_case_id: input.claim_case_id,
    evaluation_run_id: input.evaluation_run_id,
    predicate_code: input.predicate_code,
    previous_result: input.previous_result,
    overridden_result: input.overridden_result,
    note_code: input.note_code,
    actor_id: input.context.actor_id,
    created_at: input.context.clock,
    simulated: true,
  };

  return {
    ok: true,
    override,
    events: [
      {
        tenant_id: input.tenant_id,
        claim_case_id: input.claim_case_id,
        event_type: 'DECISION_OVERRIDDEN',
        note_code: input.note_code,
        occurred_at: input.context.clock,
        actor_id: input.context.actor_id,
        payload: canonicalize({
          predicate_code: input.predicate_code,
          previous_result: input.previous_result,
          overridden_result: input.overridden_result,
          evaluation_run_id: input.evaluation_run_id,
        }),
      },
    ],
    audit: [
      {
        tenant_id: input.tenant_id,
        actor_id: input.context.actor_id,
        entity_type: 'DECISION_OVERRIDE',
        entity_id: input.decision_override_id,
        action: 'RECORD_OVERRIDE',
        reason: input.note_code,
        before_value: canonicalize({ result: input.previous_result }),
        after_value: canonicalize({ result: input.overridden_result }),
        request_id: input.context.request_id,
        created_at: input.context.clock,
      },
    ],
  };
}
