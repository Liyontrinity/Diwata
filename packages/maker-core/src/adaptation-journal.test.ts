import { describe, expect, it } from 'vitest';
import {
  AdaptationJournal,
  AdaptationJournalError,
  type AdaptationJournalRecord,
} from './adaptation-journal.js';

function createStorage(initial: unknown = null) {
  let value = initial;
  let writes = 0;
  return {
    storage: {
      async read() { return value; },
      async write(records: readonly AdaptationJournalRecord[]) {
        writes += 1;
        value = records.map((record) => ({ ...record }));
      },
    },
    readValue: () => value,
    writeCount: () => writes,
  };
}

const record = (eventId: string): AdaptationJournalRecord => ({
  eventId,
  experimentId: 'context-packing-v2',
  recordedAtMs: 100_000,
  phase: 'shadow',
  action: 'advance',
  reason: 'candidate-improved',
  netHostBenefitScore: 70,
  evidenceConfidencePct: 95,
  sampleCount: 20,
  elapsedMs: 5_000,
  verification: 'verified-improvement',
});

describe('AdaptationJournal', () => {
  it('appends validated records and returns defensive copies', async () => {
    const backing = createStorage();
    const journal = new AdaptationJournal(backing.storage);
    const result = await journal.append(record('event-1'));

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(record('event-1'));
    expect(Object.isFrozen(result[0])).toBe(true);
    expect(await journal.list()).toEqual([record('event-1')]);
  });

  it('serializes concurrent appends without losing records', async () => {
    const backing = createStorage();
    const journal = new AdaptationJournal(backing.storage);
    await Promise.all([
      journal.append(record('event-1')),
      journal.append(record('event-2')),
      journal.append(record('event-3')),
    ]);
    expect((await journal.list()).map((item) => item.eventId)).toEqual([
      'event-1', 'event-2', 'event-3',
    ]);
  });

  it('deduplicates event IDs idempotently', async () => {
    const backing = createStorage();
    const journal = new AdaptationJournal(backing.storage);
    await journal.append(record('event-1'));
    await journal.append({ ...record('event-1'), action: 'stop', reason: 'duplicate-event' });
    expect(await journal.list()).toEqual([record('event-1')]);
    expect(backing.writeCount()).toBe(1);
  });

  it('enforces bounded retention without exceeding the configured record limit', async () => {
    const backing = createStorage();
    const journal = new AdaptationJournal(backing.storage, 2);
    await journal.append(record('event-1'));
    await journal.append(record('event-2'));
    await journal.append(record('event-3'));
    expect((await journal.list()).map((item) => item.eventId)).toEqual(['event-2', 'event-3']);
  });

  it('rejects malformed records and invalid retention limits', async () => {
    const backing = createStorage();
    const journal = new AdaptationJournal(backing.storage);
    await expect(journal.append({ ...record('bad'), evidenceConfidencePct: 101 }))
      .rejects.toBeInstanceOf(AdaptationJournalError);
    expect(() => new AdaptationJournal(backing.storage, 0)).toThrow(AdaptationJournalError);
    expect(backing.writeCount()).toBe(0);
  });

  it('fails closed on corrupt persisted data without overwriting it', async () => {
    const backing = createStorage([{ ...record('bad'), netHostBenefitScore: Number.NaN }]);
    const journal = new AdaptationJournal(backing.storage);
    await expect(journal.list()).rejects.toThrow('journal-data-invalid');
    await expect(journal.append(record('event-2'))).rejects.toThrow('journal-data-invalid');
    expect(backing.writeCount()).toBe(0);
  });

  it('does not persist arbitrary input properties or sensitive content', async () => {
    const backing = createStorage();
    const journal = new AdaptationJournal(backing.storage);
    await journal.append({
      ...record('event-1'),
      prompt: 'private conversation',
      workingDirectory: '/private/home',
      token: 'secret-token',
    } as AdaptationJournalRecord);
    const persisted = JSON.stringify(backing.readValue());
    expect(persisted).not.toContain('private conversation');
    expect(persisted).not.toContain('/private/home');
    expect(persisted).not.toContain('secret-token');
  });

  it('rejects duplicate IDs already present in persisted data', async () => {
    const backing = createStorage([record('event-1'), record('event-1')]);
    const journal = new AdaptationJournal(backing.storage);
    await expect(journal.list()).rejects.toThrow('journal-duplicate-event-id');
  });

  it('does not allow a failed write to poison later queued operations', async () => {
    let fail = true;
    const backing = createStorage();
    const storage = {
      async read() { return backing.readValue(); },
      async write(records: readonly AdaptationJournalRecord[]) {
        if (fail) {
          fail = false;
          throw new Error('storage failure');
        }
        await backing.storage.write(records);
      },
    };
    const journal = new AdaptationJournal(storage);
    await expect(journal.append(record('event-1'))).rejects.toThrow('storage failure');
    await journal.append(record('event-2'));
    expect((await journal.list()).map((item) => item.eventId)).toEqual(['event-2']);
  });
});
