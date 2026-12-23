// Enforcement point for the permission registry (AEGIS priority 1, gap 3).
//
// Every side-effecting caller asks the registry first. Denied calls throw a
// clear error and record an incident. Money and message categories return
// needs-approval instead of running; the approval path is exposed via
// ApprovalGate so a human can approve before execution.

import type { IncidentStore } from '../incident-management/incidentStore.js';
import type {
  PermissionCategory,
  PermissionDecision,
  PermissionRegistry,
} from './permissionRegistry.js';

export class PermissionDeniedError extends Error {
  readonly componentId: string;
  readonly category: PermissionCategory;
  constructor(componentId: string, category: PermissionCategory, reason: string) {
    super(`permission denied: ${componentId} may not ${category} (${reason})`);
    this.name = 'PermissionDeniedError';
    this.componentId = componentId;
    this.category = category;
  }
}

export interface ApprovalRequest {
  componentId: string;
  category: 'send_message' | 'spend_money';
  action?: string;
  reason: string;
}

export interface ApprovalResult {
  approved: boolean;
  approver?: string;
}

export interface ApprovalGate {
  requestApproval(request: ApprovalRequest): Promise<ApprovalResult>;
}

export interface EnforcePermissionOptions {
  registry: PermissionRegistry;
  componentId: string;
  category: PermissionCategory;
  action?: string;
  incidentStore?: IncidentStore | { createIncident: (input: any) => Promise<unknown> } | null;
  approvalGate?: ApprovalGate | null;
}

export function checkPermission(
  registry: PermissionRegistry,
  componentId: string,
  category: PermissionCategory,
): PermissionDecision {
  return registry.decide(componentId, category);
}

export async function enforcePermission(options: EnforcePermissionOptions): Promise<PermissionDecision> {
  const { registry, componentId, category, action, incidentStore, approvalGate } = options;
  const decision = registry.decide(componentId, category);

  if (decision.status === 'denied') {
    if (incidentStore) {
      try {
        await incidentStore.createIncident({
          severity: 'P2',
          affectedComponents: [componentId],
          evidence: [`${componentId} attempted ${category}${action ? `: ${action}` : ''}`],
          rootCause: decision.reason,
          mitigation: 'call blocked; no side effect ran',
          permanentFix: 'grant the permission in the registry or change the caller',
          prevention: 'permission registry enforcement point',
        });
      } catch {
        // incident recording must not mask the denial
      }
    }
    throw new PermissionDeniedError(componentId, category, decision.reason);
  }

  if (decision.status === 'needs_approval') {
    if (approvalGate) {
      const result = await approvalGate.requestApproval({
        componentId,
        category: category as 'send_message' | 'spend_money',
        action,
        reason: decision.reason,
      });
      if (!result.approved) {
        throw new PermissionDeniedError(componentId, category, 'human approval denied');
      }
      return { status: 'allowed' };
    }
    return decision;
  }

  return decision;
}

// Convenience: throw on denied, return decision otherwise. Used by callers that
// want a simple guard before a side effect.
export async function requirePermission(options: EnforcePermissionOptions): Promise<void> {
  await enforcePermission(options);
}
