import { escapeHtml as esc } from '../core/template.js';

/** Operator-editable notice draft, not a legal certification or a declaration of the client's actual practices. */
export function renderUsPrivacyDraft(input: unknown): string {
  const p = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const text = (k: string, fallback: string) => esc(typeof p[k] === 'string' && p[k].trim() ? String(p[k]).trim().slice(0, 2000) : fallback);
  return `<main class="wrap"><article class="card">
<h1>Privacy notice — DRAFT</h1>
<p><strong>Not approved for client launch.</strong> The business must confirm its actual practices, complete the missing facts and review this notice before using this form with customers. This is not a legal compliance certificate.</p>
<h2>Business responsible for this request</h2><p>${text('business_name', '[Business name required]')}</p>
<h2>Information collected</h2><p>Name, phone number, optional email, answers you provide, and a record of your request-specific contact permission. Form security and consent proof may include limited technical information. Do not include sensitive financial or medical information.</p>
<h2>Purpose</h2><p>To respond to the request you submit. The request checkbox does not enroll you in marketing. Additional uses, tracking or marketing require separate disclosure and review.</p>
<h2>Recipients and service providers</h2><p>${text('processors', '[Operator must list the CRM host, notifications and other actual recipients before launch.]')}</p>
<h2>Retention</h2><p>${text('retention', '[Operator must specify the retention period or criteria and deletion process before launch.]')}</p>
<h2>Privacy questions and requests</h2><p>${text('contact', '[Operator must provide its privacy contact and applicable rights/request process before launch.]')}</p>
<p>This draft does not make a claim that the business is covered by a particular privacy law, does not sell or share information, or has implemented every required consumer right. Those facts must be established by the operator.</p>
</article></main>`;
}
