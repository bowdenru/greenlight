// Turn database errors into sentences staff can act on. The Greenlight rule messages
// are already written for people, so they pass through unchanged.
export function friendly(message) {
  const m = String(message ?? '');
  if (/promotions_promo_code_key/.test(m)) return 'That promo code is already used by another promotion. Pick a different code.';
  if (/promotions_check/.test(m)) return 'The end date has to be on or after the start date.';
  if (/promotions_(ad_spend|revenue)_check/.test(m)) return 'Spend and revenue can’t be negative.';
  if (/row-level security|permission denied/i.test(m)) return 'Your role can’t do that. Ask an Approver if you think it should.';
  if (/invalid input syntax for type (date|numeric)/i.test(m)) return 'One of the dates or amounts isn’t valid. Check the form and try again.';
  if (/null value in column "title"|title.*empty/i.test(m)) return 'Give the post a title.';
  if (/Invalid login credentials/i.test(m)) return 'That email and password don’t match. Try again, or ask an Approver to reset your password.';
  return m.replace(/^Greenlight( rule)?: /, '');
}
