import React from 'react';
import { ArrowLeft, ShieldCheck } from '@phosphor-icons/react';
import type { Language } from '../i18n/translations';

interface LegalViewProps {
  doc: 'privacy' | 'terms';
  lang: Language;
  onBack: () => void;
  onSwitchDoc: (doc: 'privacy' | 'terms') => void;
}

export const LegalView: React.FC<LegalViewProps> = ({ doc, lang, onBack, onSwitchDoc }) => {
  const fi = lang === 'fi';
  const isPrivacy = doc === 'privacy';

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      <section className="px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label={fi ? 'Takaisin' : 'Back'}
            className="w-11 h-11 -ml-2 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
          >
            <ArrowLeft size={20} weight="bold" />
          </button>
          <div className="min-w-0">
            <h1 className="text-[16px] font-bold tracking-tight truncate">
              {isPrivacy
                ? fi
                  ? 'Tietosuojaseloste'
                  : 'Privacy Policy'
                : fi
                ? 'Käyttöehdot'
                : 'Terms of Use'}
            </h1>
            <p className="text-[12px] text-[var(--text-muted)]">
              BensaTutka · {fi ? 'Päivitetty 26.12.2026' : 'Updated 26 Dec 2026'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSwitchDoc(isPrivacy ? 'terms' : 'privacy')}
          className="px-3 min-h-[44px] rounded-xl text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer shrink-0"
        >
          {isPrivacy ? (fi ? 'Käyttöehdot' : 'Terms') : fi ? 'Tietosuoja' : 'Privacy'}
        </button>
      </section>

      {isPrivacy ? (
        <article className="px-4 py-5 space-y-4 text-xs leading-relaxed text-[var(--text-secondary)]">
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--signal-best-faint)] border border-[var(--signal-best)]/25 text-[var(--text-primary)]">
            <ShieldCheck size={18} weight="duotone" className="text-[var(--signal-best)] shrink-0 mt-0.5" />
            <p>
              {fi
                ? 'BensaTutka ei näytä mainoksia, ei myy tietojasi eikä seuraa liikkumistasi. Sijaintiasi käytetään vain lähiasemien ja kiertotiekulujen laskemiseen.'
                : 'BensaTutka shows no ads, never sells your data, and never tracks your movement history. Location is used only to compute nearby stations and detour costs.'}
            </p>
          </div>

          <section className="space-y-1.5">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {fi ? '1. Rekisterinpitäjä ja yhteystiedot' : '1. Data controller & contact'}
            </h2>
            <p>
              {fi
                ? 'BensaTutka (bensatutka.fi). Tietosuoja- ja tukiasioissa ota yhteyttä osoitteeseen '
                : 'BensaTutka (bensatutka.fi). For privacy or support questions, contact '}
              <a
                href="mailto:bensatutka@gmail.com"
                className="font-semibold text-[var(--accent-text)] hover:underline"
              >
                bensatutka@gmail.com
              </a>{' '}
              {fi ? 'tai GitHub-repositorion kautta (' : 'or via GitHub ('}
              <a
                href="https://github.com/FIMARx/BensaTutka/security"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--accent-text)] hover:underline"
              >
                github.com/FIMARx/BensaTutka
              </a>
              ).
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {fi ? '2. Mitä tietoja keräämme' : '2. What data we collect'}
            </h2>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                {fi
                  ? 'Tili (kirjautuneet käyttäjät): sähköpostiosoite (vain kirjautumiseen ja vahvistukseen, ei koskaan julkinen), valitsemasi nimimerkki, profiilikuva ja mahdolliset julkisen profiilin tekstit.'
                  : 'Account (signed-in users): email address (authentication only, never public), chosen handle, optional avatar, and optional public profile fields.'}
              </li>
              <li>
                {fi
                  ? 'Sovelluksen asetukset: autotallin tiedot, kanta-asiakaskortit, suosikkiasemat, tankkausloki ja ilmoitusasetukset.'
                  : 'App preferences: garage cars, loyalty cards, favorite stations, fill-up log, and alert rules.'}
              </li>
              <li>
                {fi
                  ? 'Hintatarkistukset: ilmoittamasi polttoainehinnat ja vahvistukset. Sijaintikoordinaatteja ei tallenneta hintaraportteihin, eikä nimeäsi näytetä asemien yhteydessä.'
                  : 'Price checks: submitted fuel prices and confirmations. GPS coordinates are never stored on price reports, and your handle is never shown next to stations.'}
              </li>
              <li>
                {fi
                  ? 'Push-ilmoitukset (valinnainen): selaimen push-tilausosoite vain, jos otat ilmoitukset käyttöön.'
                  : 'Push notifications (optional): browser push subscription endpoint only if you explicitly enable alerts.'}
              </li>
              <li>
                {fi
                  ? 'Hintataulukuvat (valinnainen): kuva pienennetään laitteellasi ilman EXIF- ja GPS-tietoja ja luetaan kertaluonteisesti muistissa Cloudflare Workers AI:lla (Zero Data Retention) tai paikallisesti selaimessa. Kuvia ei tallenneta.'
                  : 'Price sign photos (optional): resized on your device with EXIF/GPS metadata stripped and processed ephemerally in memory via Cloudflare Workers AI (Zero Data Retention) with an on-device fallback. Photos are never stored.'}
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {fi ? '3. Evästeet ja paikallinen tallennus' : '3. Cookies & local storage'}
            </h2>
            <p>
              {fi
                ? 'Emme käytä mainos- tai analytiikkaevästeitä. Käytämme ainoastaan välttämätöntä paikallista tallennustilaa (localStorage) teeman, kielen, auton ja kirjautumisistunnon säilyttämiseen sekä Cloudflare Turnstile -bottisuojaa kirjautumislomakkeella.'
                : 'We use zero advertising or analytics cookies. Only strictly necessary local storage is used for language, theme, car settings, and login session, plus Cloudflare Turnstile bot protection on sign-up/sign-in.'}
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {fi ? '4. Säilytysaika ja anonymisointi' : '4. Retention & anonymization'}
            </h2>
            <p>
              {fi
                ? 'Hintaraporttien yhteys käyttäjätiliin poistetaan automaattisesti 90 vuorokauden kuluttua (nimetön hintahistoria ja kokonaismäärät säilyvät). Tilin poiston yhteydessä kaikki tunnistetiedot, profiilikuva ja asetukset poistetaan välittömästi.'
                : 'The link between your account and individual price reports is automatically removed after 90 days (anonymous price history and aggregate counts remain). Deleting your account immediately erases all personal data, avatar, and settings.'}
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {fi ? '5. Oikeutesi (EU GDPR)' : '5. Your rights (EU GDPR)'}
            </h2>
            <p>
              {fi
                ? 'Voit milloin tahansa ladata tietosi JSON-muodossa tai poistaa tilisi pysyvästi Asetuksista.'
                : 'You can download all your data as JSON or permanently delete your account at any time from Settings.'}
            </p>
          </section>
        </article>
      ) : (
        <article className="px-4 py-5 space-y-4 text-xs leading-relaxed text-[var(--text-secondary)]">
          <section className="space-y-1.5">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {fi ? '1. Palvelun tarkoitus' : '1. Service purpose'}
            </h2>
            <p>
              {fi
                ? 'BensaTutka on yhteisöllinen polttoaineiden ja sähköauton latauksen hintatutka. Hinnat perustuvat käyttäjien ilmoituksiin ja avoimiin rajapintoihin, eikä niiden oikeellisuutta voida taata. Tarkista aina hinta asemalla tai laturilla ennen tankkausta tai latausta.'
                : 'BensaTutka is a community-driven fuel and EV charging price radar. Prices come from user reports and open feeds without warranty. Always verify the price at the station or charger before refueling or charging.'}
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {fi ? '2. Turvallinen käyttö liikenteessä' : '2. Road safety'}
            </h2>
            <p>
              {fi
                ? 'Älä koskaan syötä tai tarkista hintoja ajon aikana. Päivitä hinnat vasta auton ollessa pysäköitynä asemalla.'
                : 'Never enter or check prices while driving. Only update prices while safely parked at the station.'}
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {fi ? '3. Yhteisön säännöt' : '3. Community rules'}
            </h2>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                {fi
                  ? 'Tahallisten väärien hintojen ilmoittaminen, automatisoitu pisteiden keruu tai häiritsevät nimimerkit/profiilit johtavat rajoituksiin.'
                  : 'Submitting intentionally false prices, automated point farming, or abusive handles/bios leads to restrictions.'}
              </li>
              <li>
                {fi
                  ? 'Esittelytekstissä ei sallita mainoslinkkejä. Useiden käyttäjien ilmiantama profiili piilotetaan automaattisesti tarkistusta varten.'
                  : 'Promotional links are not allowed in bios. Profiles reported by multiple drivers are automatically hidden for review.'}
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {fi ? '4. Aineistot ja lisenssit' : '4. Data sources & licenses'}
            </h2>
            <p>
              {fi
                ? 'Asemien sijainti- ja karttatiedot perustuvat OpenStreetMap- ja OpenFreeMap-aineistoihin (© OpenStreetMap contributors, ODbL). Sähköauton latauspisteiden live-tiedot perustuvat Fintraffic Digitraffic -aineistoon (CC BY 4.0).'
                : 'Station locations and map data are based on OpenStreetMap and OpenFreeMap data (© OpenStreetMap contributors, ODbL). Live EV charging hub data is sourced from Fintraffic Digitraffic (CC BY 4.0).'}
            </p>
          </section>
        </article>
      )}
    </div>
  );
};
