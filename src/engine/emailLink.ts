/** What a link from one of our emails was for, read from the address it opened. */
export type EmailLink = 'confirmed' | 'recovery' | 'expired';

export function readEmailLink(hash: string): EmailLink | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (params.has('error_code') || params.has('error')) return 'expired';
  if (!params.has('access_token')) return null;
  return params.get('type') === 'recovery' ? 'recovery' : 'confirmed';
}
