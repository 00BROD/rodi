import type { FormField, FormSettings } from './form-fields.js';
import type { Template } from './form-templates.js';

// English migration of Funnel Engine's intake patterns. No paid services or runtime AI.
// Request-specific contact permission is NOT a marketing opt-in or a compliance certificate.
export const RODI_REQUEST_CONSENT = 'I ask the business named on this form to contact me by phone, text, or email about this request. Message and data rates may apply. This does not sign me up for marketing. See the privacy notice below.';
const f = (id: string, type: FormField['type'], label: string, extra: Partial<FormField> = {}): FormField => ({ id, name: id, type, label, required: false, ...extra });
const contact = (): FormField[] => [
  f('first_name', 'text', 'Your first name', { required: true }),
  f('phone', 'phone', 'Your phone number', { required: true, placeholder: '+1 510 555 0100' }),
  f('email', 'email', 'Your email (optional)'),
  f('request_consent', 'consent', RODI_REQUEST_CONSENT, { required: true }),
];
const settings = (title: string, submit: string, text: string): FormSettings => ({
  language: 'en', mode: 'typeform', title, submit_text: submit,
  thank_you: 'Thanks. Your request has been received. The business will contact you using the details you provided.',
  welcome: { title, text, button: 'Get started' },
  auto_advance: false, show_progress: true, theme: { preset: 'minimal' },
  notify_team: false, // Owner enables tested notifications; do not send demo/test data to real recipients.
  consent: { marketing: false, service_request: true, field: 'request_consent', channels: [], doi: 'off' },
  us_privacy: { status: 'draft', business_name: '', contact: '', retention: '', processors: '' },
  noindex: true,
});

export const RODI_FUNNEL_TEMPLATES: Template[] = [
  {
    id: 'rodi-quote-qualifier', name: 'Quote Qualifier', category: 'Rodi · English', kind: 'form', mode: 'typeform',
    description: 'Mobile service request with an Other branch, contact permission and a draft privacy notice. Configure business details before client use.',
    settings: settings('Request a service quote', 'Request my quote', 'Tell us what you need. No payment or booking is required.'),
    fields: [
      f('service', 'radio', 'What do you need help with?', { required: true, options: ['Brakes', 'Maintenance', 'Other'], jumps: [{ op: 'neq', value: 'Other', goto: 'timing' }] }),
      f('other_details', 'textarea', 'What do you need help with?', { required: true, show_if: { field: 'service', op: 'eq', value: 'Other' } }),
      f('timing', 'radio', 'When do you need help?', { required: true, options: ['As soon as possible', 'This week', 'I am planning ahead'] }),
      ...contact(),
    ],
  },
  {
    id: 'rodi-express-application', name: 'Express Application', category: 'Rodi · English', kind: 'form', mode: 'typeform',
    description: 'Short service-fit intake. No sensitive financial, medical or employment data. Configure business details before client use.',
    settings: settings('Tell us about your project', 'Send my request', 'A few questions so the business can respond to your request.'),
    fields: [
      f('goal', 'textarea', 'What would you like help with?', { required: true }),
      f('timeline', 'radio', 'When would you like to start?', { required: true, options: ['This week', 'This month', 'Later'] }),
      f('callback_time', 'radio', 'What is a good time for a callback?', { options: ['Morning', 'Afternoon'] }),
      ...contact(),
    ],
  },
  {
    id: 'rodi-review-callback', name: 'Review Callback Intake', category: 'Rodi · English', kind: 'form', mode: 'typeform',
    description: 'Request a callback about a recent visit. No rating screening, review gate, incentive or automatic review posting.',
    settings: settings('Request a callback about your visit', 'Request my callback', 'Tell the business what you would like to discuss. You do not have to leave a public review.'),
    fields: [
      f('visit_topic', 'radio', 'What would you like to discuss?', { required: true, options: ['A question about my visit', 'A problem I need help with', 'General feedback'] }),
      f('message', 'textarea', 'What would you like the business to know?'),
      ...contact(),
    ],
  },
];
