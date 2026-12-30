import { activeOwnerScopeKey, getActiveAppSession, isAppSessionBoundaryPending } from '../../appSessionState.js';
import { getGhostManager, getGhostSetupAssessment, isGhostAvailableForActiveSession } from '../../cindy-brain/index.js';
import { canUseGithubHostCredentials } from '../../cindy-brain/GhostManager.js';
import { isGhostDisabledForWorkdir } from '../../cindy-brain/ghostWorkdirPrefs.js';
import { installedGhostStoragePart } from '../../../shared/pluginIdentity.js';
import { getSessionFsSnapshot } from '../../localDb/ipc/sessions.js';
import { getSharedGhCliTokenSource } from '../../git-context/ghCliTokenSource.js';
import { githubConnection } from '../../git-context/githubConnection.js';
import { outboundFetch } from '../../maker-host/outbound-fetch.desktop.js';
import { readGhostSecret } from '../../secrets/providerSecretStore.js';
import { createGithubAuthRecovery } from './githubRecovery.js';

export const resolveGithubAuthRecovery = createGithubAuthRecovery({
  ownerKey: () => {
    const owner = getActiveAppSession();
    return owner.mode !== 'signed-out' && owner.dataOwnerId && !isAppSessionBoundaryPending()
      ? activeOwnerScopeKey() : null;
  },
  sessionContext: getSessionFsSnapshot,
  listGhosts: () => getGhostManager().list(),
  findInstalledInstance: (id) => getGhostManager().findInstalledInstance(id),
  isAvailableForActiveSession: isGhostAvailableForActiveSession,
  isDisabledForWorkdir: isGhostDisabledForWorkdir,
  isTrusted: canUseGithubHostCredentials,
  setupReady: async (instanceId) => (await getGhostSetupAssessment(instanceId)).state === 'ready',
  connected: async (ghost, isCurrent) => {
    const secrets = ghost.manifest.network?.secrets?.filter((secret) =>
      secret.source === 'gh-cli' && secret.inject.hosts?.includes('api.github.com')) ?? [];
    if (secrets.length !== 1 || !(await isCurrent())) return false;
    const instanceId = installedGhostStoragePart(ghost);
    const result = await githubConnection({
      readGh: async () => (await isCurrent()) ? getSharedGhCliTokenSource().readToken() : null,
      readFallback: async () => (await isCurrent()) ? readGhostSecret(instanceId, secrets[0].key) : null,
      fetch: async (input, init) => {
        if (!(await isCurrent())) throw new Error('Authentication recovery context changed');
        return outboundFetch(input, init);
      },
    });
    return result.status === 'connected' && (await isCurrent());
  },
});
