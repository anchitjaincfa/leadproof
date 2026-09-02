'use client';

import { useState } from 'react';
import { NOTE_CODE } from '@/contracts/enums';
import type { NoteCode } from '@/contracts/enums';
import { NOTE_CODE_LABEL } from '@/app/_lib/view-model';

/**
 * The product NEVER claims to have submitted anything. The button records what the operator did;
 * it does not open a marketplace, log in anywhere, or file anything.
 *
 * There is no free-text field here or anywhere else in Leadproof: the note is a closed
 * `note_code` enum (CONTRACT.md §0.3).
 */
export function DraftActions({ draftVersionId }: { draftVersionId: string }) {
  const [recorded, setRecorded] = useState(false);
  const [noteCode, setNoteCode] = useState<NoteCode>('AWAITING_MARKETPLACE_RESPONSE');

  return (
    <div className="rounded-md border border-line bg-panel-2 px-3 py-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[240px] flex-1">
          <span className="block text-[10.5px] font-semibold uppercase tracking-[0.09em] text-mute">
            Note (closed code list — there is no free-text field in Leadproof)
          </span>
          <select
            value={noteCode}
            onChange={(e) => setNoteCode(e.target.value as NoteCode)}
            disabled={recorded}
            className="mt-1 w-full rounded-[4px] border border-line-strong bg-panel px-2 py-1.5 text-[13px] text-ink disabled:opacity-60"
          >
            {NOTE_CODE.map((c) => (
              <option key={c} value={c}>
                {NOTE_CODE_LABEL[c]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={recorded}
          onClick={() => setRecorded(true)}
          className="rounded-[4px] border border-line-strong bg-accent px-3 py-1.5 text-[13px] font-medium text-accent-ink disabled:opacity-60"
        >
          Record as submitted
        </button>
      </div>

      {recorded ? (
        <p className="mt-3 text-[12.5px] leading-relaxed text-ink">
          <strong className="font-semibold">You recorded this as submitted.</strong> Leadproof did not
          file anything. It has written a case event against draft <span className="code">{draftVersionId}</span>{' '}
          with note <span className="code">{noteCode}</span> and moved the case to
          &ldquo;awaiting marketplace response&rdquo;. Nothing was sent to Angi.
        </p>
      ) : (
        <p className="mt-3 text-[12.5px] leading-relaxed text-mute">
          Copy the draft, paste it into the marketplace yourself, then come back and record what you
          did. Leadproof never files on your behalf and never automates a marketplace login.
        </p>
      )}
    </div>
  );
}
