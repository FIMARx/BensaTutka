import { describe, expect, it } from 'vitest';
import { readEmailLink } from './emailLink';

describe('readEmailLink', () => {
  it('recognises what the link in the email was for', () => {
    expect(readEmailLink('#access_token=a.b.c&expires_in=3600&refresh_token=r&token_type=bearer&type=signup')).toBe(
      'confirmed'
    );
    expect(readEmailLink('#access_token=a.b.c&refresh_token=r&type=email_change')).toBe('confirmed');
    expect(readEmailLink('#access_token=a.b.c&refresh_token=r&type=recovery')).toBe('recovery');
  });

  it('recognises a link that no longer works', () => {
    expect(
      readEmailLink(
        '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
      )
    ).toBe('expired');
  });

  it('is null for any other address', () => {
    expect(readEmailLink('')).toBeNull();
    expect(readEmailLink('#map')).toBeNull();
    expect(readEmailLink('#type=signup')).toBeNull();
  });
});
