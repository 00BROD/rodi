/**
 * US Compliance Pack for Rodi Funnels & Outreach
 * - TCPA consent disclosures
 * - CCPA privacy footer links & notices
 * - Strict restriction: guarantee review counts or response times only; never star ratings or revenue claims.
 */

export interface ComplianceConfig {
  tcpaText: string;
  ccpaNotice: string;
  allowedClaims: string[];
  forbiddenClaims: string[];
}

export const US_COMPLIANCE_DEFAULTS: ComplianceConfig = {
  tcpaText: 'By submitting this form, you provide express written consent agreeing to receive recurring automated marketing calls, texts, and pre-recorded messages from us at the phone number provided, even if your number is on a Do Not Call registry. Consent is not a condition of any purchase. Msg & data rates may apply. Reply STOP to cancel, HELP for help.',
  ccpaNotice: 'California Residents: You have the right to request access to or deletion of your personal information. We do not sell your personal data.',
  allowedClaims: [
    'Guaranteed 3 new 5-star reviews in 30 days or free setup',
    'Missed call recovery within 5 minutes',
    'Month-to-month agreement with zero lock-in'
  ],
  forbiddenClaims: [
    'Guaranteed search ranking #1 on Google',
    'Guaranteed specific monthly revenue amounts',
    'Rewarding or incentivizing positive reviews'
  ]
};

export function validateClaim(claimText: string): { valid: boolean; reason?: string } {
  const lower = claimText.toLowerCase();
  if (lower.includes('revenue') || lower.includes('make $') || lower.includes('earn $')) {
    return { valid: false, reason: 'Revenue claims are strictly prohibited by Rodi compliance policy.' };
  }
  if (lower.includes('incentiv') || lower.includes('pay for review')) {
    return { valid: false, reason: 'Incentivizing reviews violates Google TOS and Rodi compliance rules.' };
  }
  return { valid: true };
}
