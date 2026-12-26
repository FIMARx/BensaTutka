import type { Language } from '../i18n/translations';

/** What the server's refusals mean for the driver. The codes come from its functions. */
const MESSAGES = new Map<string, { fi: string; en: string }>([
  [
    'auth_required',
    { fi: 'Kirjautumisesi on vanhentunut. Kirjaudu uudelleen.', en: 'Your sign-in has expired. Please sign in again.' },
  ],
  [
    'email_not_verified',
    {
      fi: 'Vahvista sähköpostisi ensin sähköpostiisi lähetetystä linkistä.',
      en: 'Verify your email first using the link sent to your inbox.',
    },
  ],
  [
    'profile_missing',
    {
      fi: 'Tilisi tietoja ei löytynyt palvelimelta. Ilmoita viasta Asetuksista, niin korjaamme sen.',
      en: 'Your account data is missing on the server. Report a bug in Settings and we will fix it.',
    },
  ],
  [
    'station_not_found',
    {
      fi: 'Asema on haettu OpenStreetMapista eikä ole vielä hintatietokannassa, joten sen tietoja ei voi muuttaa.',
      en: 'This station comes from OpenStreetMap and is not in the price database yet, so it cannot be updated.',
    },
  ],
  [
    'restricted',
    {
      fi: 'Et voi ilmoittaa hintoja juuri nyt, koska useita hintojasi on merkitty vääriksi. Kielto kestää enintään 24 tuntia.',
      en: 'You cannot report prices right now because several of yours were marked wrong. The restriction lasts up to 24 hours.',
    },
  ],
  [
    'photo_only',
    {
      fi: 'Useita hintojasi on merkitty vääriksi, joten voit ilmoittaa hintoja vain kuvaamalla hintataulun.',
      en: 'Several of your prices were marked wrong, so you can only report by taking a photo of the price sign.',
    },
  ],
  [
    'rate_limited',
    {
      fi: 'Liian monta hintaa lyhyessä ajassa. Yritä uudelleen 10 minuutin kuluttua.',
      en: 'Too many prices in a short time. Try again in 10 minutes.',
    },
  ],
  [
    'troll_rejected',
    {
      fi: 'Hinta ei voi pitää paikkaansa, joten sitä ei julkaistu.',
      en: 'That price cannot be right, so it was not published.',
    },
  ],
  ['no_updates', { fi: 'Syötä vähintään yksi hinta.', en: 'Enter at least one price.' }],
  [
    'invalid_checks',
    {
      fi: 'Tarkistusta ei voitu käsitellä. Avaa asema uudelleen ja yritä uudelleen.',
      en: 'That price check was not valid. Reopen the station and try again.',
    },
  ],
  [
    'price_out_of_range',
    {
      fi: 'Hinta on hyväksytyn vaihteluvälin ulkopuolella. Tarkista luku.',
      en: 'That price is outside the accepted range. Please check the number.',
    },
  ],
  [
    'too_late',
    {
      fi: 'Tarkistus odotti yhteyttä yli 30 minuuttia, joten sitä ei voitu enää lähettää.',
      en: 'This check waited more than 30 minutes for a connection, so it could no longer be sent.',
    },
  ],
  [
    'price_not_found',
    { fi: 'Tätä hintaa ei enää ole. Näytämme nyt uusimmat tiedot.', en: 'This price is gone. You now see the latest data.' },
  ],
  ['already_voted', { fi: 'Olet jo arvioinut tämän hinnan.', en: 'You have already voted on this price.' }],
  ['own_report', { fi: 'Et voi arvioida itse ilmoittamaasi hintaa.', en: 'You cannot vote on a price you reported yourself.' }],
  [
    'no_answer',
    {
      fi: 'Palvelin ei vastannut. Tarkista yhteytesi ja yritä uudelleen.',
      en: 'The server did not answer. Check your connection and try again.',
    },
  ],
  [
    'protected_by_verified',
    {
      fi: 'Kirjautunut kuski vahvisti tämän hinnan juuri äsken. Kirjaudu sisään päivittääksesi sen heti.',
      en: 'A signed-in driver just verified this price. Sign in to update it right away.',
    },
  ],
  [
    'outlier_blocked',
    {
      fi: 'Hinta poikkeaa liikaa aseman edellisestä hinnasta. Tarkista luku tai kirjaudu sisään.',
      en: 'This price differs too much from the station’s previous price. Double-check or sign in.',
    },
  ],
  [
    'captcha_required',
    {
      fi: 'Vahvista ensin, ettet ole robotti.',
      en: 'Please complete the verification check first.',
    },
  ],
  [
    'captcha_failed',
    {
      fi: 'Vahvistus epäonnistui. Yritä uudelleen.',
      en: 'Verification failed. Please try again.',
    },
  ],
  [
    'no_valid_prices',
    {
      fi: 'Syötä vähintään yksi kelvollinen uusi hinta.',
      en: 'Enter at least one valid new price.',
    },
  ],
  [
    'server_error',
    { fi: 'Palvelimella meni jotain vikaan. Yritä hetken kuluttua uudelleen.', en: 'Something went wrong on the server. Try again in a moment.' },
  ],
]);

export function describeServerError(code: string, lang: Language): string {
  return (MESSAGES.get(code) ?? MESSAGES.get('server_error')!)[lang];
}
