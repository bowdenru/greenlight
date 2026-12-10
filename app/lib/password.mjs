// Returns an error message for a new password, or null if it is fine.
export function checkNewPassword(pw, again) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Use at least 10 characters.';
  if (pw !== again) return "The two passwords don't match.";
  if (/^(\d+|password\w*|greenlight\w*)$/i.test(pw)) return 'That password is too easy to guess. Try a short phrase.';
  return null;
}
