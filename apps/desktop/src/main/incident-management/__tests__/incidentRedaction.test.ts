import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createIncidentStore } from '../incidentStore.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'inc-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('incident redaction', () => {
  it('redacts secret-shaped values in evidence and root cause', async () => {
    const store = createIncidentStore({ filePath: path.join(dir, 'inc.json') });
    const inc = await store.createIncident({
      severity: 'P2',
      evidence: ['token=sk-abcdefghijklmnopqrstuvwxyz123456'],
      rootCause: 'leaked sk-abcdefghijklmnopqrstuvwxyz123456',
    });
    const fetched = await store.getIncident(inc.incidentId);
    expect(JSON.stringify(fetched)).not.toContain('sk-abcdefghijklmnopqrstuvwxyz123456');
    expect(JSON.stringify(fetched)).toContain('redacted');
  });
});
