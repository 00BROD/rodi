# Rodi integration contract

User approval: December 8, 2026. Source checkout: `/Users/macbook/code/hyperlevel`.
Private origin: `00BROD/rodi`; upstream retained as `BAISESYSTEMS/GoHyperLevel`.

## Product goal
One self-hosted Rodi CRM, incorporating Funnel Engine's mobile intake templates rather than maintaining two separate products. Preserve working contacts, sub-accounts, existing branding overrides and Agency translations. No production database surgery.

## Approved deliverables and acceptance
1. English UI: English fallback for unsupported/missing browser language, retain explicit German choice. Use existing catalogs. New translated areas have catalog/typecheck evidence; inventory remaining untranslated pages honestly. Entire app English is NOT complete until all frontend, server labels, public pages and starter data are audited.
2. Native templates: Quote Qualifier with branching, Express Application, Review Callback intake. Templates instantiate within the current location and use native form validation. Review intake must not gate/incentivize reviews. Public labels should be English. Consent proof uses native capture; privacy/consent text remains draft pending actual client facts and qualified review, not a compliance certification.
3. Rodi branding: app shell, sign-in, manifest and server fallback display Rodi. Preserve LICENSE, NOTICE and upstream attribution. Existing custom client branding wins.
4. Ollama: loopback-only local server, installed model tested through OpenAI-compatible API and CRM provider adapter. No cloud fallback added. Live CRM connection/routing requires authenticated admin action. Do not expose the unauthenticated Ollama port to the Internet.

## Plain-English boundaries
- A fork is control over your copy, not exclusive ownership of upstream code or permission to strip its notices.
- Local model runtime is not training/fine-tuning. Llama weights license remains independent of CRM license.
- No API token charges for successful local inference. Electricity/hosting, Mac availability, speed, quality and support still cost resources. A small model is not assumed fit for autonomous customer work.
- Mac loopback cannot be used as localhost by the hosted VPS. Remote deployment needs model hosting/network/auth design; never solve that by binding Ollama publicly.
- Do not remove the original Funnel Engine or switch its live traffic before successful acceptance tests and migration approval.
- No real outreach/notifications or client publication from tests.
- Source branch may be pushed privately; live/public deployment is gated on tests and security verification.

## Security gate for changed surface
Reuse platform auth/CSRF, location authorization and validation. Test tenant isolation and missing consent. Local model port loopback only. Ollama connection disabled through existing provider setting. Paid APIs are not globally removed by adding a local provider: leave their routes and keys unchanged; no claim of a platform-wide cost ceiling or automatic paid-fallback prevention without audit.

## Rollback
Keep original dirty files intact. Revert only identified Rodi integration commits; preserve Agency changes. Restore previous server build if a restart fails. No data deletion. Stop local Ollama via launchctl bootout of its dedicated LaunchAgent if installed.
