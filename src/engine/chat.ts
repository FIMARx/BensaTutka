import type { FuelType } from '../types/fuel';
import type { Language } from '../i18n/translations';

export const CHAT_MAX_LENGTH = 200;

export const CHAT_EMOJIS = ['🔥', '💀', '⛽', '😂'] as const;
export type ChatEmoji = (typeof CHAT_EMOJIS)[number];
export type ChatRole = 'user' | 'mod' | 'owner';

export interface ChatReplyRef {
  id: number;
  handle: string;
  body: string;
}

export interface ChatPoll {
  question: string;
  options: string[];
  counts: Record<string, number>;
  myVote: number | null;
}

export interface ChatPollDraft {
  question: string;
  options: string[];
}

export interface ChatMessage {
  id: number;
  clientUid?: string;
  handle: string;
  avatarUrl: string | null;
  leagueId: number;
  finlandRank: number | null;
  chatRole: ChatRole;
  isAdmin: boolean;
  isMine: boolean;
  body: string;
  stationId: string | null;
  stationName: string | null;
  stationPrice: number | null;
  fuelType: FuelType | null;
  replyTo?: ChatReplyRef | null;
  poll?: ChatPoll | null;
  reactions: Partial<Record<ChatEmoji, number>>;
  reactionUsers?: Partial<Record<ChatEmoji, string[]>>;
  myReactions: ChatEmoji[];
  createdAt: string;
  outboxState?: 'sending' | 'waiting' | 'failed';
}

export interface ClientErrorRow {
  id: number;
  handle: string | null;
  message: string;
  stack: string | null;
  source: string | null;
  route: string | null;
  ua: string | null;
  context: Record<string, unknown> | null;
  createdAt: string;
}

export interface ChatFeedState {
  chatEnabled: boolean;
  onlineCount: number;
  myRole: ChatRole;
  isAdmin: boolean;
  isBanned: boolean;
  emailVerified: boolean;
  reportsCount: number;
  mutedUntil: string | null;
  messages: ChatMessage[];
}

export interface ChatModerationRoster {
  myRole: ChatRole;
  staff: Array<{ handle: string; role: ChatRole }>;
  restricted: Array<{ handle: string; banned: boolean; mutedUntil: string | null }>;
}

export interface ChatStationAttachment {
  stationId: string;
  stationName: string;
  stationPrice: number;
  fuelType: FuelType;
}

export function isChatMuted(mutedUntil: string | null, now = Date.now()): boolean {
  if (!mutedUntil) return false;
  const ts = Date.parse(mutedUntil);
  return Number.isFinite(ts) && ts > now;
}

export function formatChatTime(iso: string, lang: Language, now = Date.now()): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  const fi = lang === 'fi';
  if (diffSec < 45) return fi ? 'nyt' : 'now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return fi ? `${mins} min` : `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return fi ? `${hours} t` : `${hours}h`;
  const days = Math.floor(hours / 24);
  return fi ? `${days} pv` : `${days}d`;
}

export function formatMuteRemaining(mutedUntil: string | null, lang: Language, now = Date.now()): string {
  if (!mutedUntil) return '';
  const ts = Date.parse(mutedUntil);
  if (!Number.isFinite(ts) || ts <= now) return '';
  const mins = Math.max(1, Math.ceil((ts - now) / 60_000));
  const fi = lang === 'fi';
  if (mins < 60) return fi ? `${mins} min` : `${mins} min`;
  const hours = Math.ceil(mins / 60);
  return fi ? `${hours} t` : `${hours}h`;
}

export function describeChatError(code: string, lang: Language, mutedUntil?: string | null): string {
  const fi = lang === 'fi';
  switch (code) {
    case 'no_links':
      return fi
        ? 'Linkit ja osoitteet eivät ole sallittuja Bensabaarissa.'
        : 'Links and URLs are not allowed in the Driver Lounge.';
    case 'hate_or_slur':
      return fi
        ? 'Viesti estettiin — vihapuhe, rasismi ja loukkaava kieli on kielletty.'
        : 'Message blocked — hate speech, racism, and slurs are not allowed.';
    case 'no_politics':
      return fi
        ? 'Pidetään Bensabaari autoissa ja hinnoissa — ei politiikkaa.'
        : 'Let’s keep the Lounge about fuel & cars — no politics.';
    case 'harassment':
      return fi
        ? 'Häirintä- tai uhkailusuodatin esti viestin.'
        : 'Message blocked by harassment and safety moderation.';
    case 'spam':
      return fi
        ? 'Viesti tunnistettiin roskapostiksi.'
        : 'Message was flagged as spam.';
    case 'rate_limited':
      return fi
        ? 'Odota hetki (10 s) ennen seuraavaa viestiä.'
        : 'Please wait a moment (10s) before sending another message.';
    case 'needs_first_report':
      return fi
        ? 'Ilmoita vähintään 1 hinta avataksesi Bensabaarin (estää trollibotit).'
        : 'Report at least 1 fuel price to unlock the Lounge (prevents troll bots).';
    case 'email_not_verified':
      return fi
        ? 'Vahvista sähköpostisi ensin Asetuksista.'
        : 'Verify your email in Settings first.';
    case 'chat_muted': {
      const rem = formatMuteRemaining(mutedUntil ?? null, lang);
      return fi
        ? rem
          ? `Olet jäähyllä Bensabaarista (${rem} jäljellä).`
          : 'Olet tilapäisesti jäähyllä Bensabaarista.'
        : rem
        ? `You are temporarily muted from the Lounge (${rem} left).`
        : 'You are temporarily muted from the Lounge.';
    }
    case 'chat_banned':
      return fi
        ? 'Sinut on estetty Bensabaarista.'
        : 'You have been banned from the Driver Lounge.';
    case 'chat_paused':
      return fi
        ? 'Bensabaari on tilapäisesti tauolla.'
        : 'The Driver Lounge is temporarily paused.';
    case 'user_not_found':
      return fi
        ? 'Kuljettajaa ei löytynyt tällä nimimerkillä.'
        : 'No driver found with that handle.';
    case 'forbidden':
      return fi
        ? 'Ei riittäviä oikeuksia tähän toimintoon.'
        : 'Insufficient permissions for this action.';
    case 'too_long':
      return fi
        ? `Viesti saa olla enintään ${CHAT_MAX_LENGTH} merkkiä.`
        : `Messages can be at most ${CHAT_MAX_LENGTH} characters.`;
    case 'empty':
      return fi ? 'Kirjoita viesti ensin.' : 'Write a message first.';
    case 'auth_required':
      return fi ? 'Kirjaudu sisään osallistuaksesi.' : 'Sign in to join the chat.';
    case 'already_reported':
      return fi ? 'Olet jo ilmiantanut tämän viestin.' : 'You already reported this message.';
    case 'invalid_poll':
      return fi
        ? 'Kyselyssä on oltava kysymys ja vähintään kaksi vaihtoehtoa.'
        : 'A poll needs a question and at least 2 options.';
    case 'no_answer':
      return fi
        ? 'Ei yhteyttä — viesti odottaa ja lähtee automaattisesti, kun yhteys palaa.'
        : 'Offline — message is queued and will send automatically when reconnected.';
    default:
      return fi
        ? 'Viestin lähetys epäonnistui. Yritä uudelleen.'
        : 'Could not send message. Please try again.';
  }
}

export function sanitizeChatDraft(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_LENGTH);
}
