/**
 * LEADPROOF — CONTENT HASHING (server only)
 *
 * OWNER: Agent 7.
 *
 * A hash proves only non-mutation after ingestion — never authenticity, never capture time
 * (CONTRACT.md §4c). It exists here so an immutable `submission_attempt` can be shown to be
 * byte-identical to what was recorded.
 */

import { createHash } from 'node:crypto';

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
