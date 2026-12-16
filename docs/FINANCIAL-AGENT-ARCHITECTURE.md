# DIWATA Financial Agent — Technical Architecture

**Status:** Proposed architecture for review  
**Priority:** Primary product workstream  
**Implementation rule:** Extend the existing host, agent, provider, plugin/MCP, scheduler, storage, and authentication systems. Do not introduce a competing agent runtime, credential vault, scheduler, or financial database.

## 1. Product boundary

DIWATA is primarily an autonomous digital trading and personal wealth-management agent. It connects to financial institutions and services through supported official APIs, OAuth/partner integrations, and explicitly trusted MCP/plugin tools. It can also operate as a general-purpose assistant, mobile workstation, DIWATA OS environment, and compliant cloud-gaming hub; those are secondary modules and must not compromise the financial core.

DIWATA is decision-support and user-authorized automation software. It is not a custodian, bank, broker, insurer, exchange, fiduciary, or licensed investment adviser unless the operator separately obtains the required authorizations and licenses.

## 2. Layered architecture

1. **Experience layer** — mobile and desktop finance workspace, notifications, approvals, reports, and the holographic diwata presentation. UI never receives institution secrets.
2. **Agent orchestration** — existing shared agent/session runtime plans tasks, invokes tools, records provenance, and manages cancellation. Financial tasks use deterministic workflows for state-changing operations; an LLM may interpret intent and explain results but cannot bypass policy checks.
3. **Financial domain core** — provider-neutral account, balance, transaction, position, quote, order, policy, savings-product, goal, and cash-flow models. Pure domain logic with no Electron or UI dependency.
4. **Capability and connector layer** — adapters for official bank, e-wallet, brokerage, exchange, insurer, savings, and data-provider APIs; MCP/plugin connectors are wrapped in the same capability contract. Each adapter declares its source, supported operations, market/region, freshness, limits, and authentication mode.
5. **Policy and risk enforcement** — central permission evaluation, limits, suitability/eligibility checks where required, stale-data checks, approvals, idempotency, kill switch, and immutable action history. Every state-changing connector call passes through this layer.
6. **Persistence and scheduling** — reuse canonical host database, encrypted credential facilities, event/session records, and existing scheduler. Store normalized financial records with source IDs and sync cursors; keep secrets outside ordinary application tables.
7. **External execution** — the connected institution remains authoritative for balances, orders, transfers, payments, and policy changes. DIWATA submits permitted requests and reconciles provider-confirmed outcomes; it never claims completion based only on a successful local request.

## 3. Capability contract

Every financial connector must publish a machine-readable manifest before it can be used:

- Provider identity, official documentation URL, supported regions, product types, and terms/eligibility notes.
- Authentication mechanism and exact requested scopes; token refresh and revocation behavior.
- Read capabilities: accounts, balances, transactions, positions, quotes, orders, statements, policy details, or savings products.
- Write capabilities: order preview/submit/cancel, scheduled contribution, bill payment, or policy servicing—each declared separately.
- Supported currencies, asset/instrument identifiers, market hours, order types, minimums, maximums, fees, rate limits, pagination, webhook support, and data freshness guarantees.
- Whether the integration is official, partner-authorized, user-hosted MCP, or third-party plugin. Unverified tools are not eligible for financial execution.
- Health status, last successful sync, last error class, and provider reconciliation support.

A successful login is not evidence of trading, transfer, payment, or policy-servicing permission. Capability grants must be explicit and scoped to a specific institution account and action class.

## 4. Permission model

Use a deny-by-default, least-privilege permission record bound to the user, provider, account, capability, and optional strategy:

- `observe`: read account and market information.
- `analyze`: compute summaries, risk metrics, forecasts, and reports from authorized data.
- `recommend`: present a proposed action without submitting it.
- `prepare`: construct a preview/order/payment draft but do not submit.
- `execute`: submit a narrowly bounded action only when the user separately enabled that capability.

An execution grant must include: account identifier, allowed instruments/categories, allowed action types, maximum per-action amount, daily/monthly limits, maximum exposure, loss/drawdown guardrails where meaningful, active time window, expiry, and revocation state. New accounts, new strategies, new instruments, changed limits, withdrawals, beneficiaries, borrowing, leverage, insurance cancellation, and actions outside the grant require fresh user confirmation.

Never request or store online-banking passwords, OTPs, recovery codes, card security codes, or session cookies. Use official OAuth/authorization flows and platform-backed secure storage. If secure storage is unavailable, fail closed.

## 5. Deterministic execution pipeline

Every state-changing operation follows the same ordered pipeline:

1. Parse the user's request and identify the exact institution, account, asset, amount, action, and intended timing.
2. Resolve the provider capability and verify its provenance, status, region, and current terms.
3. Load the active permission grant and confirm the requested action falls within its exact scope.
4. Fetch fresh authoritative account, quote, market-status, and relevant risk data. Reject stale, missing, conflicting, or unverifiable inputs.
5. Calculate fees, spread, slippage allowance, liquidity, exposure, concentration, and configured limits.
6. Produce a human-readable preview with all material fields and risks. Obtain required confirmation if the grant does not cover the action.
7. Generate a unique idempotency key where supported and persist an intent/audit record before submission.
8. Submit once through the official provider adapter. Never blindly retry a non-idempotent financial write after an ambiguous timeout.
9. Query the provider's authoritative status and reconcile the result. Distinguish rejected, pending, partially filled, filled, cancelled, failed, and unknown.
10. Persist provider references, final state, timestamps, fees, and a tamper-evident audit event. Notify the user and expose a clear reversal/cancellation path when the provider supports one.

If a timeout leaves the outcome unknown, stop and reconcile before any retry. If the provider cannot confirm the state, mark it unknown and alert the user rather than claiming success.

## 6. Trading lifecycle

Initial release sequence:

- **Read-only:** account/portfolio aggregation, watchlists, quotes, transaction history, market/news monitoring, alerts, and explainable analytics.
- **Research:** screening, strategy definitions, risk metrics, scenario analysis, and backtesting with explicit assumptions, timestamps, survivorship/data-quality caveats, fees, spread, slippage, liquidity, and taxes.
- **Paper trading:** simulated orders with realistic costs and recorded market data; no access to live order endpoints.
- **Live trading:** separate opt-in for each account and strategy, strict limits, provider eligibility, kill switch, pre-trade checks, post-trade reconciliation, and independent security review.

Live trading is disabled by default. No leverage, margin, derivatives, short selling, or high-risk products are enabled by default. Historical returns and model predictions are never guarantees.

## 7. Personal finance and wealth management

The financial domain should support:

- Multi-account cash-flow and net-worth views with source attribution and currency conversion timestamps.
- Transaction categorization with editable rules and user correction; preserve the original institution transaction unchanged.
- Budgets, recurring bills, subscriptions, income tracking, debt schedules, emergency-fund goals, and savings plans.
- Savings and investment product comparison using current rates, fees, lockups, liquidity, counterparty risk, eligibility, and tax treatment.
- Insurance inventory, premium and renewal reminders, coverage/exclusion summaries, and claims-document checklists. Purchasing, surrendering, cancelling, or materially changing a policy is never an unattended default action.
- Passive-income research that states capital requirements, realistic downside, lockups, liquidity, fees, taxes, and counterparty/platform risk. Block known scams, pyramid schemes, deceptive yield claims, and unauthorized providers.
- Reports that distinguish observed facts, derived estimates, forecasts, and recommendations. All estimates include their source and calculation timestamp.

## 8. Financial data model and provenance

Normalized records must retain provider provenance and never overwrite source facts with AI-generated interpretations.

Minimum entities:

- `FinancialConnection`: provider, auth reference, scopes, region, status, health, last sync, revocation.
- `FinancialAccount`: provider account ID, account type, currency, masked display identifier, ownership/role metadata.
- `BalanceSnapshot`: amount, currency, as-of time, source, pending/available distinction.
- `Transaction`: provider transaction ID, posted/pending state, amount, currency, merchant/counterparty, source category, user/AI category separately, timestamps.
- `Position` and `QuoteSnapshot`: instrument identifiers, quantity, cost basis where available, price, currency, source, timestamp, freshness.
- `OrderIntent` and `OrderState`: requested parameters, approval, idempotency key, provider order ID, status transitions, fills, fees, and reconciliation state.
- `PermissionGrant`: principal, provider/account, capability, limits, expiry, confirmation evidence, revocation.
- `FinancialAuditEvent`: actor, action, target, before/after summary, policy decision, source, timestamp, provider response reference, correlation ID.
- `SavingsProduct`, `InsurancePolicySummary`, and `FinancialGoal`: source-backed terms and user-maintained planning data.

Persist money as decimal-safe minor units or exact decimal strings with an explicit currency exponent. Never use binary floating-point as the authoritative representation for money. Store timestamps with timezone/UTC normalization and preserve provider source timestamps.

## 9. Failure, abuse, and safety handling

- Central kill switch blocks all new financial writes immediately while preserving read-only access and audit history.
- Revoke a connection by invalidating its grant, stopping queued jobs, and invoking provider token revocation when supported.
- Detect duplicate requests, replay attempts, unexpected account changes, permission drift, abnormal amounts, and suspicious connector behavior.
- Do not let an LLM-authored tool description, MCP server, plugin, web page, or notification modify policy or expand permissions.
- Treat connector outputs as untrusted data. Validate schemas, bound payload sizes, redact secrets, and prevent prompt injection from authorizing actions.
- Separate market-data failures from broker execution state. A missing quote must not be replaced with a fabricated or cached value without explicit stale labeling.
- Keep financial audit records durable and access-controlled; do not apply ordinary transient-log retention to them.
- Provide export and deletion workflows consistent with legal retention obligations and user rights.

## 10. Runtime and memory budget

The resident mobile agent should target 300–500 MB for the measured DIWATA process group on named supported device profiles. Financial connectors and analytics are lazy-loaded; sync is incremental; quotes and transactions are paginated; calculations stream or use bounded batches; browser automation and local models are isolated and excluded from the resident baseline only when separately measured and disclosed. Never hide memory consumed by child processes or embedded runtimes.

## 11. Delivery gates

1. Connector manifest, account read-only adapter contract, secure credential reference, normalized data model, and audit event schema.
2. Read-only sandbox/test adapters and fixture-based contract tests; verify pagination, currency precision, duplicate transactions, stale data, and revoked credentials.
3. Finance dashboard, categorization, budget, savings goals, and reporting with user-correctable data.
4. Investment research, risk analytics, backtesting, and paper trading.
5. Threat model and independent review of permission enforcement, credential handling, prompt injection, replay/duplicate prevention, and audit integrity.
6. One institution-specific live integration in a sandbox/test environment, then narrowly bounded live execution only after provider terms, legal eligibility, user consent, reconciliation, and release checks are satisfied.
7. Expand institutions and markets only through separately reviewed connector adapters.

## 12. Acceptance criteria

- No financial write can reach a connector without a valid, unexpired, exact-scope permission grant and passing policy evaluation.
- Every proposed and submitted write has a durable audit trail and unique correlation identifier.
- A provider timeout cannot cause an unsafe blind retry.
- Stale or inconsistent market/account data blocks execution.
- Provider state is reconciled before DIWATA reports an operation complete.
- Connector fixtures prove correct decimal arithmetic, timezone handling, pagination, partial fills, pending states, revocation, and error recovery.
- Paper trading cannot call live order endpoints.
- Memory and battery claims are backed by reproducible real-device measurements.
