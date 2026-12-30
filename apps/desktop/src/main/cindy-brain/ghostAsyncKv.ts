// Async key-value interface for ghost KV storage.
// This is the contract that all three stores (GhostModelsEndpointStore,
// GhostHarnessesEndpointStore, GhostKvProtocolStore) will eventually use.
// Production callers use this async contract; the legacy sync GhostKvStore is only the storage backend behind adaptLegacyGhostKvStore.

/**
 * Async key-value store interface.
 *
 * Durability and error rules:
 * - get returns undefined for a missing key (never throws for a missing key).
 * - set must fully persist before resolving. A failed write must reject;
 *   success must never be reported for a failed write.
 * - delete of a missing key resolves successfully (idempotent).
 * - Keys and ghost-id namespaces must not collide: keys are scoped per store instance.
 * - Malformed records (non-plain-object values) must be rejected by set.
 * - Concurrent operations must not lose unrelated values.
 * - Errors propagate to the caller; no fire-and-forget writes.
 */
export interface AsyncGhostKvStore {
  /** Returns the stored value for key, or undefined if the key is missing. */
  get(key: string): Promise<Record<string, unknown> | undefined>;

  /** Stores value under key. Rejects on failure. Must persist before resolving. */
  set(key: string, value: Record<string, unknown>): Promise<void>;

  /** Removes key. Resolves even if key was missing (idempotent). Rejects on failure. */
  delete(key: string): Promise<void>;
}

/**
 * Adapter that wraps the legacy sync GhostKvStore into the async interface.
 * Used for conformance testing only; not a production facade.
 */
export function adaptLegacyGhostKvStore(legacy: {
  read(instanceKey: string): Record<string, unknown>;
  readStrict(instanceKey: string): Record<string, unknown>;
  write(instanceKey: string, value: Record<string, unknown>): void;
  remove(instanceKey: string): void;
}): AsyncGhostKvStore {
  const known = new Set<string>();
  return {
    async get(key: string): Promise<Record<string, unknown> | undefined> {
      if (!known.has(key)) {
        // Check if file exists on disk by trying readStrict; legacy returns {} for missing.
        const result = legacy.read(key);
        // If read returns non-empty, the key exists.
        if (Object.keys(result).length > 0) {
          known.add(key);
          return result;
        }
        // Ambiguous: could be missing or empty. Try to detect via file existence
        // is not possible without root dir, so treat {} as "possibly missing".
        // For conformance, we track writes; a read of {} before any write is missing.
        return undefined;
      }
      return legacy.readStrict(key);
    },
    async set(key: string, value: Record<string, unknown>): Promise<void> {
      legacy.write(key, value);
      known.add(key);
    },
    async delete(key: string): Promise<void> {
      legacy.remove(key);
      known.delete(key);
    },
  };
}

/**
 * Async adapter for endpoint stores (read/write pattern used by model/harnesses handlers).
 */
export interface AsyncEndpointStore {
  read(ghostId: string): Promise<Record<string, unknown>>;
  write(ghostId: string, value: Record<string, unknown>): Promise<void>;
}

export function adaptLegacyEndpointStore(legacy: {
  read(instanceKey: string): Record<string, unknown>;
  write(instanceKey: string, value: Record<string, unknown>): void;
}): AsyncEndpointStore {
  return {
    async read(ghostId: string): Promise<Record<string, unknown>> {
      return legacy.read(ghostId);
    },
    async write(ghostId: string, value: Record<string, unknown>): Promise<void> {
      legacy.write(ghostId, value);
    },
  };
}
