/**
 * LEADPROOF — SLOT RENDERING
 *
 * OWNER: Agent 7.
 *
 * Pure, deterministic formatting of typed slot values. No locale drift, no `Date.now()`,
 * no floating-point money.
 */

import { formatMoney } from '@/engine/ledger/money';
import type { SlotValue } from './types';

export function formatInstantUtc(instant: string): string {
  const iso = new Date(Date.parse(instant)).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

export function formatDateUtc(instant: string): string {
  return new Date(Date.parse(instant)).toISOString().slice(0, 10);
}

/** `INVALID_NUMBER` -> `invalid number`. Enum members only; never free text. */
export function formatEnumMember(member: string): string {
  return member.toLowerCase().split('_').join(' ');
}

export function renderSlotValue(value: SlotValue): string {
  switch (value.kind) {
    case 'INSTANT':
      return formatInstantUtc(value.instant);
    case 'DATE':
      return formatDateUtc(value.instant);
    case 'MONEY':
      return formatMoney(value.money);
    case 'INTEGER':
      return String(value.integer);
    case 'DURATION_DAYS':
      return String(value.days);
    case 'REGISTRY_ID':
      return value.id;
    case 'ENUM':
      return formatEnumMember(value.member);
    case 'CODE':
      return value.code;
    default:
      return '';
  }
}
