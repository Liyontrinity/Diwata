import { ownerScopedUserDataPath } from '../appSessionState.js';
import type { Logger } from '../logger.js';
import { forgetPluginEngineAccountsOfPlugin } from '../plugin-engine-accounts/store.js';
import { removeGhostSecrets } from '../secrets/providerSecretStore.js';
import { createGhostKvStore } from './ghostKvStore.js';
import { adaptLegacyGhostKvStore } from './ghostAsyncKv.js';
import { createMailDraftRecordStore } from './mailRecordStore.js';
import { createGhostUninstallDataCleanup } from './ghostUninstallDataCore.js';

export function createDesktopGhostUninstallDataCleanup(ports: {
  withCredentialMutation(id: string, remove: () => void): Promise<void>;
  publishedModels(): ReturnType<typeof createGhostKvStore>;
  publishedHarnesses(): ReturnType<typeof createGhostKvStore>;
  removeDownloads(id: string, assertCurrent: () => void): Promise<void>;
  removeHandoff(id: string, assertCurrent: () => void): Promise<void>;
  log: Logger;
}) {
  const kv = adaptLegacyGhostKvStore(createGhostKvStore({ getRootDir: () => ownerScopedUserDataPath('ghost-kv'), log: ports.log }));
  const mailRecords = createMailDraftRecordStore({ getRootDir: () => ownerScopedUserDataPath('ghost-mail-records'), log: ports.log });
  const models = adaptLegacyGhostKvStore(ports.publishedModels());
  const harnesses = adaptLegacyGhostKvStore(ports.publishedHarnesses());
  return createGhostUninstallDataCleanup({
    withCredentialMutation: (id, remove) => ports.withCredentialMutation(id, remove),
    removeSecrets: id => removeGhostSecrets(id, { requireRemoved: true }),
    stores: () => ({
      kv: { remove: (id: string) => kv.delete(id) },
      'published-models': { remove: (id: string) => models.delete(id) },
      'published-harnesses': { remove: (id: string) => harnesses.delete(id) },
      'mail-records': mailRecords,
    }),
    removeDownloads: (id, assertCurrent) => ports.removeDownloads(id, assertCurrent),
    privateFiles: id => ownerScopedUserDataPath('ghost-fs', id),
    removeHandoff: (id, assertCurrent) => ports.removeHandoff(id, assertCurrent),
    removeEngineAccounts: (id, assertCurrent) => forgetPluginEngineAccountsOfPlugin(id, assertCurrent),
    warn: (message, details) => ports.log.warn(message, details),
  });
}
