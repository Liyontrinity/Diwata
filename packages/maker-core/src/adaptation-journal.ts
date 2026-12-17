export type AdaptationJournalPhase = 'offline-replay' | 'shadow' | 'canary';
export type AdaptationJournalAction = 'continue' | 'advance' | 'promote' | 'rollback' | 'stop';
export type AdaptationJournalVerification =
  | 'verified-improvement'
  | 'verified-regression'
  | 'inconclusive'
  | 'invalid-evidence';

export interface AdaptationJournalRecord {
  eventId: string;
  experimentId: string;
  recordedAtMs: number;
  phase: AdaptationJournalPhase;
  action: AdaptationJournalAction;
  reason: string;
  netHostBenefitScore: number;
  evidenceConfidencePct: number;
  sampleCount: number;
  elapsedMs: number;
  verification: AdaptationJournalVerification;
}

export interface AdaptationJournalStorage {
  read(): Promise<unknown>;
  write(records: readonly AdaptationJournalRecord[]): Promise<void>;
}

export class AdaptationJournalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AdaptationJournalError';
  }
}

const DEFAULT_MAX_RECORDS = 200;
const REASON_PATTERN = /^[a-z][a-z0-9-]{0,79}$/;

function isRecord(value: unknown): value is AdaptationJournalRecord {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return typeof item.eventId === 'string'
    && /^[a-zA-Z0-9._:-]{1,96}$/.test(item.eventId)
    && typeof item.experimentId === 'string'
    && /^[a-zA-Z0-9._:-]{1,96}$/.test(item.experimentId)
    && typeof item.recordedAtMs === 'number'
    && Number.isSafeInteger(item.recordedAtMs)
    && item.recordedAtMs >= 0
    && ['offline-replay', 'shadow', 'canary'].includes(item.phase as string)
    && ['continue', 'advance', 'promote', 'rollback', 'stop'].includes(item.action as string)
    && typeof item.reason === 'string'
    && REASON_PATTERN.test(item.reason)
    && typeof item.netHostBenefitScore === 'number'
    && Number.isFinite(item.netHostBenefitScore)
    && item.netHostBenefitScore >= -100
    && item.netHostBenefitScore <= 100
    && typeof item.evidenceConfidencePct === 'number'
    && Number.isFinite(item.evidenceConfidencePct)
    && item.evidenceConfidencePct >= 0
    && item.evidenceConfidencePct <= 100
    && typeof item.sampleCount === 'number'
    && Number.isSafeInteger(item.sampleCount)
    && item.sampleCount >= 0
    && typeof item.elapsedMs === 'number'
    && Number.isSafeInteger(item.elapsedMs)
    && item.elapsedMs >= 0
    && ['verified-improvement', 'verified-regression', 'inconclusive', 'invalid-evidence'].includes(item.verification as string);
}

function copyRecord(record: AdaptationJournalRecord): AdaptationJournalRecord {
  return Object.freeze({
    eventId: record.eventId,
    experimentId: record.experimentId,
    recordedAtMs: record.recordedAtMs,
    phase: record.phase,
    action: record.action,
    reason: record.reason,
    netHostBenefitScore: record.netHostBenefitScore,
    evidenceConfidencePct: record.evidenceConfidencePct,
    sampleCount: record.sampleCount,
    elapsedMs: record.elapsedMs,
    verification: record.verification,
  });
}

export class AdaptationJournal {
  private tail: Promise<void> = Promise.resolve();

  constructor(
    private readonly storage: AdaptationJournalStorage,
    private readonly maxRecords = DEFAULT_MAX_RECORDS,
  ) {
    if (!storage || typeof storage.read !== 'function' || typeof storage.write !== 'function') {
      throw new AdaptationJournalError('invalid-storage-adapter');
    }
    if (!Number.isSafeInteger(maxRecords) || maxRecords < 1 || maxRecords > 10_000) {
      throw new AdaptationJournalError('invalid-retention-limit');
    }
  }

  async list(): Promise<AdaptationJournalRecord[]> {
    await this.tail;
    const records = await this.readValidated();
    return records.map(copyRecord);
  }

  append(record: AdaptationJournalRecord): Promise<AdaptationJournalRecord[]> {
    if (!isRecord(record)) {
      return Promise.reject(new AdaptationJournalError('invalid-journal-record'));
    }

    const operation = this.tail.then(async () => {
      const current = await this.readValidated();
      if (current.some((item) => item.eventId === record.eventId)) {
        return current.map(copyRecord);
      }
      const next = [...current, copyRecord(record)].slice(-this.maxRecords);
      await this.storage.write(next);
      return next.map(copyRecord);
    });
    this.tail = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private async readValidated(): Promise<AdaptationJournalRecord[]> {
    let raw: unknown;
    try {
      raw = await this.storage.read();
    } catch {
      throw new AdaptationJournalError('journal-read-failed');
    }
    if (raw === null || raw === undefined) return [];
    if (!Array.isArray(raw) || !raw.every(isRecord)) {
      throw new AdaptationJournalError('journal-data-invalid');
    }
    const records = raw as AdaptationJournalRecord[];
    const ids = new Set<string>();
    for (const record of records) {
      if (ids.has(record.eventId)) throw new AdaptationJournalError('journal-duplicate-event-id');
      ids.add(record.eventId);
    }
    return records.slice(-this.maxRecords).map(copyRecord);
  }
}
