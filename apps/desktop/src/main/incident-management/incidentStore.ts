// Incident record store for DIWATA (AEGIS section 21).
//
// A small, self-contained store of incident records: id, severity, detection
// time, affected components, evidence, root cause, mitigation, permanent fix,
// prevention, verification, and status. Survives a process restart. A missing
// or corrupt store file is treated as empty and never crashes the app.

import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { redact } from '../log-upload/redact.js';

export type IncidentSeverity = 'P0' | 'P1' | 'P2' | 'P3' | 'P4';
export type IncidentStatus = 'open' | 'mitigated' | 'resolved' | 'closed';

export interface IncidentRecord {
  incidentId: string;
  severity: IncidentSeverity;
  detectedAt: string;
  affectedComponents: string[];
  evidence: string[];
  rootCause: string;
  mitigation: string;
  permanentFix: string;
  prevention: string;
  verification: string;
  status: IncidentStatus;
  updatedAt: string;
}

export interface CreateIncidentInput {
  incidentId?: string;
  severity: IncidentSeverity;
  affectedComponents?: string[];
  evidence?: string[];
  rootCause?: string;
  mitigation?: string;
  permanentFix?: string;
  prevention?: string;
  verification?: string;
  status?: IncidentStatus;
  detectedAt?: string;
}

export interface CreateIncidentStoreOptions {
  filePath: string;
}

export interface IncidentStore {
  readonly filePath: string;
  createIncident(input: CreateIncidentInput): Promise<IncidentRecord>;
  getIncident(id: string): Promise<IncidentRecord | null>;
  listIncidents(): Promise<IncidentRecord[]>;
  updateIncident(id: string, patch: Partial<CreateIncidentInput>): Promise<IncidentRecord | null>;
  resolveIncident(id: string, verification: string): Promise<IncidentRecord | null>;
  reload(): Promise<number>;
}

function isSeverity(v: unknown): v is IncidentSeverity {
  return v === 'P0' || v === 'P1' || v === 'P2' || v === 'P3' || v === 'P4';
}

function isStatus(v: unknown): v is IncidentStatus {
  return v === 'open' || v === 'mitigated' || v === 'resolved' || v === 'closed';
}

function isIncident(v: unknown): v is IncidentRecord {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.incidentId === 'string' &&
    isSeverity(r.severity) &&
    typeof r.detectedAt === 'string' &&
    Array.isArray(r.affectedComponents) &&
    Array.isArray(r.evidence) &&
    typeof r.rootCause === 'string' &&
    typeof r.mitigation === 'string' &&
    typeof r.permanentFix === 'string' &&
    typeof r.prevention === 'string' &&
    typeof r.verification === 'string' &&
    isStatus(r.status) &&
    typeof r.updatedAt === 'string'
  );
}

interface Snapshot {
  incidents: Record<string, IncidentRecord>;
}

function emptySnapshot(): Snapshot {
  return { incidents: {} };
}

async function readSnapshot(filePath: string): Promise<Snapshot> {
  let text: string;
  try {
    text = await fs.readFile(filePath, 'utf8');
  } catch {
    return emptySnapshot();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return emptySnapshot();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return emptySnapshot();
  }
  const obj = parsed as Record<string, unknown>;
  const incidents: Record<string, IncidentRecord> = {};
  const raw = obj.incidents;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      if (isIncident(val)) {
        incidents[key] = val;
      }
    }
  }
  return { incidents };
}

async function writeSnapshot(filePath: string, snapshot: Snapshot): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
  await fs.writeFile(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
  try {
    await fs.rename(tmp, filePath);
  } catch (err) {
    try {
      await fs.unlink(tmp);
    } catch {
      // ignore
    }
    throw err;
  }
}

export function createIncidentStore(options: CreateIncidentStoreOptions): IncidentStore {
  const filePath = options.filePath;
  let snapshot: Snapshot = emptySnapshot();
  let loaded = false;

  async function ensureLoaded(): Promise<void> {
    if (loaded) return;
    snapshot = await readSnapshot(filePath);
    loaded = true;
  }

  async function persist(): Promise<void> {
    await writeSnapshot(filePath, snapshot);
  }

  return {
    filePath,
    async createIncident(input) {
      await ensureLoaded();
      const now = new Date().toISOString();
      const incidentId = input.incidentId ?? `inc-${Date.now()}-${randomUUID().slice(0, 8)}`;
      const record: IncidentRecord = {
        incidentId,
        severity: input.severity,
        detectedAt: input.detectedAt ?? now,
        affectedComponents: input.affectedComponents ?? [],
        evidence: (input.evidence ?? []).map((e) => redact(String(e))),
        rootCause: redact(input.rootCause ?? ''),
        mitigation: redact(input.mitigation ?? ''),
        permanentFix: redact(input.permanentFix ?? ''),
        prevention: redact(input.prevention ?? ''),
        verification: redact(input.verification ?? ''),
        status: input.status ?? 'open',
        updatedAt: now,
      };
      snapshot.incidents[incidentId] = record;
      await persist();
      return record;
    },
    async getIncident(id) {
      await ensureLoaded();
      return snapshot.incidents[id] ?? null;
    },
    async listIncidents() {
      await ensureLoaded();
      return Object.values(snapshot.incidents);
    },
    async updateIncident(id, patch) {
      await ensureLoaded();
      const existing = snapshot.incidents[id];
      if (!existing) return null;
      const now = new Date().toISOString();
      const updated: IncidentRecord = {
        ...existing,
        ...(patch.severity !== undefined ? { severity: patch.severity } : {}),
        ...(patch.affectedComponents !== undefined ? { affectedComponents: patch.affectedComponents } : {}),
        ...(patch.evidence !== undefined ? { evidence: patch.evidence.map((e) => redact(String(e))) } : {}),
        ...(patch.rootCause !== undefined ? { rootCause: redact(patch.rootCause) } : {}),
        ...(patch.mitigation !== undefined ? { mitigation: redact(patch.mitigation) } : {}),
        ...(patch.permanentFix !== undefined ? { permanentFix: redact(patch.permanentFix) } : {}),
        ...(patch.prevention !== undefined ? { prevention: redact(patch.prevention) } : {}),
        ...(patch.verification !== undefined ? { verification: redact(patch.verification) } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.detectedAt !== undefined ? { detectedAt: patch.detectedAt } : {}),
        updatedAt: now,
      };
      snapshot.incidents[id] = updated;
      await persist();
      return updated;
    },
    async resolveIncident(id, verification) {
      await ensureLoaded();
      const existing = snapshot.incidents[id];
      if (!existing) return null;
      const now = new Date().toISOString();
      const updated: IncidentRecord = {
        ...existing,
        status: 'resolved',
        verification,
        updatedAt: now,
      };
      snapshot.incidents[id] = updated;
      await persist();
      return updated;
    },
    async reload() {
      snapshot = await readSnapshot(filePath);
      loaded = true;
      return Object.keys(snapshot.incidents).length;
    },
  };
}
