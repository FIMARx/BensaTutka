import type { Language } from '../i18n/translations';

/** The server strips every other character from a handle and cuts it at 20. */
export const HANDLE_MAX_LENGTH = 20;
export const isValidHandle = (handle: string): boolean => /^[a-zA-Z0-9_-]{2,20}$/.test(handle);

export const HANDLE_RULE: Record<Language, string> = {
  fi: 'Nimimerkissä voi olla 2–20 merkkiä: kirjaimia a–z, numeroita, _ ja -.',
  en: 'A handle can have 2–20 characters: letters a–z, numbers, _ and -.',
};

const KNOWN_ERRORS: Array<Record<Language, string> & { pattern: RegExp }> = [
  {
    pattern: /captcha|turnstile/i,
    fi: 'Bottitarkistus epäonnistui tai vanheni. Yritä uudelleen.',
    en: 'The bot check failed or expired. Please try again.',
  },
  {
    pattern: /failed to fetch|networkerror|load failed|aborted|timed out|^\{\}$/i,
    fi: 'Yhteys ei toimi juuri nyt. Tarkista verkkoyhteytesi ja yritä uudelleen.',
    en: 'The connection is not working right now. Check your network and try again.',
  },
  {
    pattern: /invalid login credentials/i,
    fi: 'Virheellinen sähköposti tai salasana.',
    en: 'Incorrect email or password.',
  },
  {
    pattern: /already registered|already exists/i,
    fi: 'Tällä sähköpostilla on jo tili. Kirjaudu sisään tai palauta salasana.',
    en: 'An account with this email already exists. Sign in or reset your password.',
  },
  {
    pattern: /password should be at least/i,
    fi: 'Salasana on liian lyhyt. Käytä vähintään 8 merkkiä.',
    en: 'The password is too short. Use at least 8 characters.',
  },
  {
    pattern: /weak|easy to guess|password should contain/i,
    fi: 'Salasana on liian helppo arvata. Valitse vahvempi salasana.',
    en: 'This password is too easy to guess. Choose a stronger one.',
  },
  {
    pattern: /different from the old password/i,
    fi: 'Uuden salasanan pitää olla eri kuin nykyinen.',
    en: 'The new password must be different from the current one.',
  },
  {
    pattern: /reauth/i,
    fi: 'Kirjaudu ulos ja takaisin sisään ennen salasanan vaihtoa.',
    en: 'Please sign out and sign back in before changing your password.',
  },
  {
    pattern: /valid email|validate email|email address .* is invalid/i,
    fi: 'Tarkista sähköpostiosoitteen muoto.',
    en: 'Please enter a valid email address.',
  },
  {
    pattern: /rate limit|too many|security purposes/i,
    fi: 'Liian monta pyyntöä hetkessä — odota minuutti ja yritä uudelleen.',
    en: 'Too many requests — please wait a minute and try again.',
  },
  {
    pattern: /session|jwt|token has expired/i,
    fi: 'Linkki on vanhentunut. Pyydä uusi palautuslinkki.',
    en: 'The link has expired. Ask for a new reset link.',
  },
];

/** Tells a driver what went wrong and what to do. An unknown error keeps its own text, for bug reports. */
export function describeAuthError(raw: string | undefined, lang: Language): string {
  const known = raw && KNOWN_ERRORS.find(({ pattern }) => pattern.test(raw));
  if (known) return known[lang];
  const sorry =
    lang === 'fi'
      ? 'Toiminto epäonnistui. Yritä hetken päästä uudelleen.'
      : 'That did not work. Please try again in a moment.';
  return raw ? `${sorry} (${raw})` : sorry;
}
