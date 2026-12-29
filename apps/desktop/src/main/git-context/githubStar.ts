import { githubConnection } from './githubConnection.js';

import { enforcePermission } from '../permission-registry/permissionEnforcement.js';
import type { PermissionRegistry } from '../permission-registry/permissionRegistry.js';
import type { IncidentStore } from '../incident-management/incidentStore.js';

export function createGithubStar(deps: {
  readToken(): Promise<string | null>;
  owner(): string | null;
  fetch: typeof fetch;
  permissionRegistry?: PermissionRegistry;
  incidentStore?: IncidentStore | { createIncident: (input: any) => Promise<unknown> } | null;
  componentId?: string;
}) {
  async function request(method: 'GET' | 'PUT'): Promise<boolean | null> {
    const owner = deps.owner();
    if (!owner) return null;
    if (deps.permissionRegistry) {
      await enforcePermission({
        registry: deps.permissionRegistry,
        componentId: deps.componentId ?? 'github-star',
        category: 'network',
        action: `${method} github star`,
        incidentStore: deps.incidentStore,
      });
    }
    try {
      const token = await deps.readToken();
      if (owner !== deps.owner()) return null;
      if (!token) return null;
      if (method === 'GET') {
        const connection = await githubConnection({
          readGh: async () => token,
          readFallback: () => null,
          fetch: deps.fetch,
        });
        if (owner !== deps.owner() || connection.status !== 'connected') return null;
      }
      const response = await deps.fetch('https://api.github.com/user/starred/makecindy/cindy', {
        method,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      await response.body?.cancel();
      if (owner !== deps.owner()) return null;
      if (response.status === 204) return true;
      if (response.status === 404 && method === 'GET') return false;
      return null;
    } catch {
      return null;
    }
  }
  return { check: () => request('GET'), star: () => request('PUT') };
}
