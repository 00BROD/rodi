/**
 * Native English-first Rodi Funnels & Intake Templates.
 * 1. Quote Qualifier (branching)
 * 2. Express Application
 * 3. Review Callback Intake (compliance-safe: guarantees count, never star ratings)
 */

export interface FunnelTemplateDef {
  id: string;
  name: string;
  description: string;
  category: string;
  steps: Array<{
    title: string;
    fields: Array<{
      name: string;
      label: string;
      type: 'text' | 'tel' | 'email' | 'select' | 'radio' | 'textarea';
      options?: string[];
      required: boolean;
      placeholder?: string;
    }>;
  }>;
  consentText: string;
}

export const RODI_FUNNEL_TEMPLATES: FunnelTemplateDef[] = [
  {
    id: 'quote-qualifier',
    name: 'Quote Qualifier (Branching)',
    description: 'Instant project qualification and estimate routing for local service businesses.',
    category: 'Sales',
    consentText: 'By tapping submit, you agree to receive follow-up calls or texts regarding your quote. Consent is not a condition of purchase. Message frequency varies. Standard rates apply.',
    steps: [
      {
        title: 'Project Details',
        fields: [
          { name: 'service_type', label: 'Select Service', type: 'select', options: ['Repair / Maintenance', 'New Installation', 'Emergency Service', 'Inspection / Estimate'], required: true },
          { name: 'timeline', label: 'When do you need this done?', type: 'radio', options: ['Immediately (Today/Tomorrow)', 'This Week', 'Within a Month', 'Just researching'], required: true },
          { name: 'details', label: 'Briefly describe your issue', type: 'textarea', required: false, placeholder: 'e.g. AC unit is blowing warm air...' }
        ]
      },
      {
        title: 'Contact Info',
        fields: [
          { name: 'full_name', label: 'Full Name', type: 'text', required: true, placeholder: 'John Doe' },
          { name: 'phone', label: 'Phone Number', type: 'tel', required: true, placeholder: '(555) 000-0000' },
          { name: 'email', label: 'Email Address', type: 'email', required: true, placeholder: 'john@example.com' }
        ]
      }
    ]
  },
  {
    id: 'express-application',
    name: 'Express Application',
    description: 'Fast intake for high-ticket client onboarding and consultation scheduling.',
    category: 'Onboarding',
    consentText: 'I authorize Rodi and its partners to contact me at the number provided above with marketing offers or automated texts. Reply STOP to opt out at any time.',
    steps: [
      {
        title: 'Business & Goals',
        fields: [
          { name: 'company_name', label: 'Business Name', type: 'text', required: true, placeholder: 'Acme Services' },
          { name: 'monthly_revenue', label: 'Current Monthly Revenue', type: 'select', options: ['Under $10k/mo', '$10k - $50k/mo', '$50k - $250k/mo', '$250k+/mo'], required: true },
          { name: 'primary_bottleneck', label: 'What is your biggest bottleneck right now?', type: 'textarea', required: true, placeholder: 'Missed calls, low lead volume, no follow-up system...' }
        ]
      },
      {
        title: 'Decision Maker',
        fields: [
          { name: 'contact_name', label: 'Your Name', type: 'text', required: true, placeholder: 'Jane Smith' },
          { name: 'contact_phone', label: 'Direct Phone', type: 'tel', required: true, placeholder: '(555) 000-0000' }
        ]
      }
    ]
  },
  {
    id: 'review-callback-intake',
    name: 'Review Callback & Recovery Intake',
    description: 'Capture missed callers and unhappy customer feedback instantly before they leave public reviews. Guarantees response speed.',
    category: 'Reputation',
    consentText: 'We respect your privacy. By submitting, you request an immediate callback from our management team to resolve your inquiry.',
    steps: [
      {
        title: 'How can we help?',
        fields: [
          { name: 'inquiry_nature', label: 'What was your experience?', type: 'radio', options: ['Missed Call / No Answer', 'Service Issue / Warranty', 'Billing Question', 'General Feedback'], required: true },
          { name: 'feedback_notes', label: 'Tell us what happened', type: 'textarea', required: true, placeholder: 'Please share details so we can make it right immediately...' }
        ]
      },
      {
        title: 'Callback Verification',
        fields: [
          { name: 'customer_name', label: 'Your Name', type: 'text', required: true },
          { name: 'customer_phone', label: 'Best Callback Number', type: 'tel', required: true, placeholder: '(555) 000-0000' }
        ]
      }
    ]
  }
];
