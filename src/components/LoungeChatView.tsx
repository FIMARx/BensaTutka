import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowBendUpLeft,
  ArrowClockwise,
  ArrowDown,
  Bug,
  CaretRight,
  ChartBar,
  ChatCircleDots,
  Check,
  Clock,
  Crown,
  Flag,
  GasPump,
  PaperPlaneRight,
  PauseCircle,
  PlayCircle,
  Plus,
  Prohibit,
  PushPin,
  ShieldCheck,
  ShieldStar,
  Smiley,
  Trash,
  Trophy,
  UserMinus,
  UserPlus,
  WifiSlash,
  X,
} from '@phosphor-icons/react';
import { fuelShortLabel, type DriverAccount, type EvaluatedStation, type FuelType } from '../types/fuel';
import { useModalDialog } from '../hooks/useModalDialog';
import { leagueTier } from '../engine/gamification';
import { getCleanStationTitle } from '../engine/stationDisplay';
import {
  CHAT_EMOJIS,
  CHAT_MAX_LENGTH,
  chatDayKey,
  describeChatError,
  extractTrailingMentionQuery,
  formatChatDayLabel,
  formatChatTime,
  formatMuteRemaining,
  isChatMuted,
  mentionsHandle,
  sanitizeChatDraft,
  splitMessageMentions,
  writeLoungeLastSeenId,
  type ChatEmoji,
  type ChatFeedState,
  type ChatMessage,
  type ChatModerationRoster,
  type ChatPollDraft,
  type ChatReplyRef,
  type ChatStationAttachment,
  type ClientErrorRow,
} from '../engine/chat';
import {
  isTransientSendError,
  newClientUid,
  nextRetryDelay,
  readStoredOutbox,
  writeStoredOutbox,
  type OutboxItem,
} from '../engine/chatOutbox';
import { clearLocalDraft, readLocalDraft, writeLocalDraft } from '../engine/drafts';
import { searchLoungeEmojis } from '../engine/emojiCatalog';
import { formatPriceNum, type Language } from '../i18n/translations';
import {
  adminModerateChat,
  clearClientErrors,
  deleteOwnChatMessage,
  fetchChatFeed,
  fetchChatModerationRoster,
  fetchClientErrors,
  leaveChatPresence,
  postChatMessage,
  reportChatMessage,
  subscribeChatPulse,
  toggleChatReaction,
  voteChatPoll,
  type ChatAdminAction,
} from '../services/chatDb';
import { DriverAvatar, RankCrest } from './RankBadges';

interface LoungeChatViewProps {
  account: DriverAccount | null;
  fuelType: FuelType;
  nearbyEvaluated: EvaluatedStation[];
  lang: Language;
  onOpenLeague?: () => void;
  onOpenDriverProfile?: (handle: string) => void;
  onSelectStation?: (stationId: string) => void;
  onSeenLatest?: (latestMessageId: number) => void;
  onSignIn: () => void;
  onNotify?: (fiText: string, enText: string) => void;
}

const HEARTBEAT_MS = 25_000;
const RULES_STORAGE_KEY = 'bensatutka:lounge-rules-v1';

function readRulesAccepted(): boolean {
  try {
    return localStorage.getItem(RULES_STORAGE_KEY) === 'accepted';
  } catch {
    return false;
  }
}

function saveRulesAccepted(): void {
  try {
    localStorage.setItem(RULES_STORAGE_KEY, 'accepted');
  } catch {
    // ignore private browsing quota errors
  }
}

function createSessionId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback below
  }
  return `bt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export const LoungeChatView: React.FC<LoungeChatViewProps> = ({
  account,
  fuelType,
  nearbyEvaluated,
  lang,
  onOpenLeague,
  onOpenDriverProfile,
  onSelectStation,
  onSeenLatest,
  onSignIn,
  onNotify,
}) => {
  const fi = lang === 'fi';
  const sessionIdRef = useRef<string>(createSessionId());
  const listRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const lastNewestIdRef = useRef<number | null>(null);
  const lastServerMaxIdRef = useRef<number>(0);
  const forceScrollRef = useRef<boolean>(true);
  const mountedRef = useRef<boolean>(true);
  const outboxFlushingRef = useRef<boolean>(false);
  const outboxRetryRef = useRef<number>(0);
  const outboxTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  // Touch swipe-to-reply & reaction long-press refs (from DigiKaveri chat-touch pattern)
  const swipeRef = useRef<{
    id: number;
    handle: string;
    body: string;
    x: number;
    y: number;
    dx: number;
    moved: boolean;
    el: HTMLElement | null;
  } | null>(null);
  const reactHoldRef = useRef<{ timer: number; fired: boolean } | null>(null);

  const [rulesAccepted, setRulesAccepted] = useState<boolean>(() => readRulesAccepted());
  const [rulesChecked, setRulesChecked] = useState<boolean>(false);
  const rulesDialogRef = useModalDialog(!rulesAccepted, () => {});
  const [feed, setFeed] = useState<ChatFeedState | null>(null);
  const [outbox, setOutbox] = useState<OutboxItem[]>(() =>
    account ? readStoredOutbox(account.id) : []
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState(() =>
    account ? readLocalDraft('lounge-composer', account.id) : ''
  );
  const [attached, setAttached] = useState<ChatStationAttachment | null>(null);
  const [replyTo, setReplyTo] = useState<ChatReplyRef | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiQuery, setEmojiQuery] = useState('');
  const [stationPickerOpen, setStationPickerOpen] = useState(false);
  const [stationQuery, setStationQuery] = useState('');
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [sendError, setSendError] = useState<string | null>(null);
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const [unreadBelow, setUnreadBelow] = useState(0);
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);
  const [openModMsgId, setOpenModMsgId] = useState<number | null>(null);
  const [reactorsPopover, setReactorsPopover] = useState<{
    msgId: number;
    emoji: ChatEmoji;
    handles: string[];
  } | null>(null);
  const [staffPanelOpen, setStaffPanelOpen] = useState(false);
  const [staffTab, setStaffTab] = useState<'staff' | 'crashes'>('staff');
  const [roster, setRoster] = useState<ChatModerationRoster | null>(null);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [clientErrors, setClientErrors] = useState<ClientErrorRow[]>([]);
  const [errorsLoading, setErrorsLoading] = useState(false);
  const [targetHandleInput, setTargetHandleInput] = useState('');
  const [staffFeedback, setStaffFeedback] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<number>>(() => new Set());

  const outboxRef = useRef<OutboxItem[]>(outbox);
  useEffect(() => {
    outboxRef.current = outbox;
    if (account?.id) writeStoredOutbox(account.id, outbox);
  }, [outbox, account?.id]);

  // Reload stored outbox & draft when user switches account
  useEffect(() => {
    setOutbox(account ? readStoredOutbox(account.id) : []);
    setDraft(account ? readLocalDraft('lounge-composer', account.id) : '');
  }, [account?.id]);

  // Persist half-typed Lounge draft automatically (7-day expiry)
  useEffect(() => {
    if (account?.id) writeLocalDraft('lounge-composer', account.id, draft);
  }, [account?.id, draft]);

  // Auto-grow composer textarea from 1 row up to 120px as the user types (DigiKaveri text-grow)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const borderPx = el.offsetHeight - el.clientHeight;
    const needed = el.scrollHeight + borderPx;
    el.style.height = `${Math.min(120, Math.max(44, needed))}px`;
    el.style.overflowY = needed > 120 ? 'auto' : 'hidden';
  }, [draft]);

  const loadFeed = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const res = await fetchChatFeed(50, sessionIdRef.current);
    if (!mountedRef.current) return;
    if (res.ok) {
      setFeed(res.feed);
      setLoadError(null);
      const maxId = Math.max(
        res.feed.latestMessageId ?? 0,
        res.feed.messages.reduce((m, item) => (item.id > m ? item.id : m), 0)
      );
      if (maxId > 0) {
        writeLoungeLastSeenId(maxId);
        onSeenLatest?.(maxId);
      }
    } else if (!silent) {
      setLoadError(describeChatError(res.error, lang));
    }
    setLoading(false);
  }, [lang, onSeenLatest]);

  // Offline-proof Outbox Flusher (idempotent clientUid + exponential backoff)
  const flushOutbox = useCallback(async () => {
    if (!account || outboxFlushingRef.current) return;
    const nextItem = outboxRef.current.find((i) => i.state === 'waiting');
    if (!nextItem) {
      outboxRetryRef.current = 0;
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    outboxFlushingRef.current = true;
    setOutbox((prev) =>
      prev.map((i) => (i.clientUid === nextItem.clientUid ? { ...i, state: 'sending', errorCode: null } : i))
    );

    const res = await postChatMessage(nextItem.body, nextItem.attachment, {
      clientUid: nextItem.clientUid,
      replyToId: nextItem.replyTo?.id ?? null,
      poll: nextItem.poll,
    });

    outboxFlushingRef.current = false;
    if (!mountedRef.current) return;

    if (res.ok) {
      outboxRetryRef.current = 0;
      setOutbox((prev) => prev.filter((i) => i.clientUid !== nextItem.clientUid));
      if (res.message) {
        const confirmed = res.message;
        setFeed((prev) => {
          if (!prev) return prev;
          if (prev.messages.some((m) => m.id === confirmed.id)) return prev;
          return { ...prev, messages: [...prev.messages, confirmed] };
        });
      } else {
        void loadFeed(true);
      }
      // Continue flushing remaining queued items
      if (outboxTimerRef.current) window.clearTimeout(outboxTimerRef.current);
      outboxTimerRef.current = window.setTimeout(() => void flushOutbox(), 150);
      return;
    }

    if (isTransientSendError(res.error)) {
      const delay = nextRetryDelay(outboxRetryRef.current++);
      setOutbox((prev) =>
        prev.map((i) =>
          i.clientUid === nextItem.clientUid ? { ...i, state: 'waiting', errorCode: 'no_answer' } : i
        )
      );
      if (outboxTimerRef.current) window.clearTimeout(outboxTimerRef.current);
      outboxTimerRef.current = window.setTimeout(() => void flushOutbox(), delay);
      return;
    }

    // Hard server rejection (moderation / muted / banned / rate limit)
    setOutbox((prev) => prev.filter((i) => i.clientUid !== nextItem.clientUid));
    setSendError(describeChatError(res.error, lang, res.mutedUntil));
    if (res.mutedUntil || res.error === 'chat_banned') {
      setFeed((prev) =>
        prev
          ? {
              ...prev,
              mutedUntil: res.mutedUntil ?? prev.mutedUntil,
              isBanned: res.error === 'chat_banned' ? true : prev.isBanned,
            }
          : prev
      );
    }
    if (!nextItem.poll) {
      setDraft((d) => (d ? d : nextItem.body));
    }
  }, [account, lang, loadFeed]);

  const loadRoster = useCallback(async () => {
    setRosterLoading(true);
    const res = await fetchChatModerationRoster();
    if (!mountedRef.current) return;
    setRosterLoading(false);
    if (res.ok) setRoster(res.roster);
  }, []);

  const loadErrors = useCallback(async () => {
    setErrorsLoading(true);
    const res = await fetchClientErrors(30);
    if (!mountedRef.current) return;
    setErrorsLoading(false);
    if (res.ok) setClientErrors(res.errors);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const sid = sessionIdRef.current;
    void loadFeed(false);
    void flushOutbox();

    const tick = () => {
      if (document.visibilityState === 'visible') {
        void loadFeed(true);
      }
    };
    const timer = window.setInterval(tick, HEARTBEAT_MS);
    const unsubPulse = subscribeChatPulse(() => {
      if (document.visibilityState !== 'visible') return;
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = window.setTimeout(() => {
        pulseTimerRef.current = null;
        void loadFeed(true);
      }, 220);
    });
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadFeed(true);
        void flushOutbox();
      }
    };
    const onOnline = () => {
      outboxRetryRef.current = 0;
      void flushOutbox();
      void loadFeed(true);
    };
    const onPageHide = () => {
      void leaveChatPresence(sid);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
      unsubPulse();
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
      if (outboxTimerRef.current) window.clearTimeout(outboxTimerRef.current);
      if (reactHoldRef.current?.timer) window.clearTimeout(reactHoldRef.current.timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pagehide', onPageHide);
      void leaveChatPresence(sid);
    };
  }, [loadFeed, flushOutbox, account?.id]);

  useEffect(() => {
    if (!staffPanelOpen || !feed?.isAdmin) return;
    if (staffTab === 'staff') void loadRoster();
    else if (feed.myRole === 'owner') void loadErrors();
  }, [staffPanelOpen, staffTab, feed?.isAdmin, feed?.myRole, loadRoster, loadErrors]);

  const pricedStationChoices = useMemo<
    Array<ChatStationAttachment & { city: string; distanceKm: number }>
  >(() => {
    return nearbyEvaluated
      .filter((e) => e.hasPrice && e.priceEntry && Number.isFinite(e.priceEntry.price))
      .slice(0, 40)
      .map((e) => ({
        stationId: e.station.id,
        stationName: getCleanStationTitle(e.station),
        stationPrice: e.priceEntry!.price,
        fuelType,
        city: e.station.city ?? '',
        distanceKm: e.distanceKm,
      }));
  }, [nearbyEvaluated, fuelType]);

  const filteredStations = useMemo(() => {
    const q = stationQuery.trim().toLowerCase();
    const list = q
      ? pricedStationChoices.filter(
          (s) =>
            s.stationName.toLowerCase().includes(q) ||
            s.city.toLowerCase().includes(q)
        )
      : pricedStationChoices;
    return list.slice(0, 6);
  }, [pricedStationChoices, stationQuery]);

  const activeHandles = useMemo(() => {
    if (!feed) return [] as string[];
    const seen = new Set<string>();
    const out: string[] = [];
    for (let i = feed.messages.length - 1; i >= 0; i--) {
      const h = feed.messages[i].handle;
      const key = h.toLowerCase();
      if (!seen.has(key) && key !== account?.handle?.toLowerCase()) {
        seen.add(key);
        out.push(h);
      }
      if (out.length >= 16) break;
    }
    return out;
  }, [feed, account?.handle]);

  const mentionSuggestions = useMemo(() => {
    const q = extractTrailingMentionQuery(draft);
    if (q === null) return [] as string[];
    return activeHandles
      .filter((h) => !q || h.toLowerCase().startsWith(q))
      .slice(0, 5);
  }, [draft, activeHandles]);

  const myRole = feed?.myRole ?? 'user';
  const isOwner = myRole === 'owner';
  const isStaff = myRole === 'owner' || myRole === 'mod';

  // Combine confirmed server messages + local outbox items in chronological order
  const sortedMessages = useMemo<ChatMessage[]>(() => {
    const serverMsgs = feed ? [...feed.messages] : [];
    const myExisting = serverMsgs.find((m) => m.isMine);
    const queuedMsgs: ChatMessage[] = account
      ? outbox.map((item, idx) => ({
          id: -(idx + 1),
          clientUid: item.clientUid,
          handle: account.handle,
          avatarUrl: account.avatarDataUrl ?? myExisting?.avatarUrl ?? null,
          leagueId: myExisting?.leagueId ?? 1,
          finlandRank: myExisting?.finlandRank ?? null,
          chatRole: myRole,
          isAdmin: isStaff,
          isMine: true,
          body: item.body,
          stationId: item.attachment?.stationId ?? null,
          stationName: item.attachment?.stationName ?? null,
          stationPrice: item.attachment?.stationPrice ?? null,
          fuelType: item.attachment?.fuelType ?? null,
          replyTo: item.replyTo,
          poll: item.poll
            ? { question: item.poll.question, options: item.poll.options, counts: {}, myVote: null }
            : null,
          reactions: {},
          reactionUsers: {},
          myReactions: [],
          createdAt: item.createdAt,
          outboxState: item.state,
        }))
      : [];
    return [...serverMsgs, ...queuedMsgs].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
    );
  }, [feed, outbox, account, myRole, isStaff]);

  useEffect(() => {
    const last = sortedMessages.length > 0 ? sortedMessages[sortedMessages.length - 1] : null;
    const newestKey = last ? (last.id > 0 ? last.id : Date.parse(last.createdAt)) : null;
    const prevKey = lastNewestIdRef.current;
    lastNewestIdRef.current = newestKey;
    if (newestKey === null) return;

    const serverIds = sortedMessages.filter((m) => m.id > 0).map((m) => m.id);
    const newServerCount =
      lastServerMaxIdRef.current > 0
        ? serverIds.filter((id) => id > lastServerMaxIdRef.current).length
        : 0;
    if (serverIds.length > 0) {
      lastServerMaxIdRef.current = Math.max(lastServerMaxIdRef.current, ...serverIds);
    }

    const el = listRef.current;
    const nearBottom = el ? el.scrollHeight - el.scrollTop - el.clientHeight < 140 : true;
    if (forceScrollRef.current || (prevKey !== newestKey && nearBottom)) {
      forceScrollRef.current = false;
      setUnreadBelow(0);
      setIsScrolledUp(false);
      bottomRef.current?.scrollIntoView({ behavior: prevKey === null ? 'auto' : 'smooth', block: 'end' });
    } else if (newServerCount > 0) {
      setUnreadBelow((prev) => prev + newServerCount);
    }
  }, [sortedMessages]);

  const jumpToBottom = () => {
    setUnreadBelow(0);
    setIsScrolledUp(false);
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  };

  const jumpToMessage = (targetId: number) => {
    const container = listRef.current;
    const target = container?.querySelector<HTMLElement>(`[data-msg-id="${targetId}"]`);
    if (!target) {
      onNotify?.('Alkuperäinen viesti ei ole enää näkyvissä.', 'Original message is no longer in view.');
      return;
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(targetId);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedMsgId(null);
    }, 1800);
  };

  const insertMention = (handle: string) => {
    setDraft((prev) =>
      prev.replace(/(^|[\s(])@[A-Za-z0-9_äöåÄÖÅ-]{0,20}$/, `$1@${handle} `).slice(0, CHAT_MAX_LENGTH)
    );
    inputRef.current?.focus();
  };

  const muted = !isStaff && isChatMuted(feed?.mutedUntil ?? null);
  const banned = !isStaff && Boolean(feed?.isBanned);
  const canPost =
    rulesAccepted &&
    Boolean(account) &&
    Boolean(feed) &&
    (feed!.chatEnabled || isStaff) &&
    feed!.emailVerified &&
    (isStaff || feed!.reportsCount >= 1) &&
    !banned &&
    !muted;

  const canModerateTarget = (targetRole: 'user' | 'mod' | 'owner'): boolean => {
    if (myRole === 'owner') return targetRole !== 'owner';
    if (myRole === 'mod') return targetRole === 'user';
    return false;
  };

  const handleAcceptRules = () => {
    if (!rulesChecked) return;
    saveRulesAccepted();
    setRulesAccepted(true);
    forceScrollRef.current = true;
  };

  const startReply = (msg: ChatMessage) => {
    setReplyTo({ id: msg.id, handle: msg.handle, body: msg.body.slice(0, 100) });
    inputRef.current?.focus();
  };

  const enqueueMessage = (
    cleanBody: string,
    attachment: ChatStationAttachment | null,
    reply: ChatReplyRef | null,
    poll: ChatPollDraft | null
  ) => {
    const item: OutboxItem = {
      clientUid: newClientUid(),
      body: cleanBody,
      attachment,
      replyTo: reply,
      poll,
      createdAt: new Date().toISOString(),
      state: 'waiting',
    };
    forceScrollRef.current = true;
    outboxRef.current = [...outboxRef.current, item];
    setOutbox(outboxRef.current);
    void flushOutbox();
  };

  const submitDraft = () => {
    if (!canPost || !account) return;
    const clean = sanitizeChatDraft(draft);
    if (!clean) {
      setSendError(describeChatError('empty', lang));
      return;
    }
    setSendError(null);
    setDraft('');
    clearLocalDraft('lounge-composer');
    const prevAttached = attached;
    const prevReply = replyTo;
    setAttached(null);
    setReplyTo(null);
    setEmojiOpen(false);
    enqueueMessage(clean, prevAttached, prevReply, null);
  };

  const submitPoll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPost || !account) return;
    const q = pollQuestion.replace(/\s+/g, ' ').trim().slice(0, 120);
    const opts = pollOptions
      .map((o) => o.replace(/\s+/g, ' ').trim().slice(0, 60))
      .filter(Boolean);
    if (!q || opts.length < 2) {
      setSendError(describeChatError('invalid_poll', lang));
      return;
    }
    setSendError(null);
    setPollOpen(false);
    setPollQuestion('');
    setPollOptions(['', '']);
    enqueueMessage(q, null, replyTo, { question: q, options: opts });
    setReplyTo(null);
  };

  const handleVotePoll = async (msg: ChatMessage, optionIdx: number) => {
    if (!account) {
      onSignIn();
      return;
    }
    if (!msg.poll || msg.id < 0) return;
    const prevVote = msg.poll.myVote;
    const nextVote = prevVote === optionIdx ? null : optionIdx;

    // Optimistic poll vote update
    setFeed((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        messages: prev.messages.map((m) => {
          if (m.id !== msg.id || !m.poll) return m;
          const nextCounts = { ...m.poll.counts };
          if (prevVote !== null) {
            const k = String(prevVote);
            nextCounts[k] = Math.max(0, (nextCounts[k] ?? 0) - 1);
          }
          if (nextVote !== null) {
            const k = String(nextVote);
            nextCounts[k] = (nextCounts[k] ?? 0) + 1;
          }
          return { ...m, poll: { ...m.poll, counts: nextCounts, myVote: nextVote } };
        }),
      };
    });

    const res = await voteChatPoll(msg.id, optionIdx);
    if (!res.ok) {
      void loadFeed(true);
    }
  };

  const handleToggleReaction = async (msg: ChatMessage, emoji: ChatEmoji) => {
    if (!account) {
      onSignIn();
      return;
    }
    const already = msg.myReactions.includes(emoji);
    setFeed((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        messages: prev.messages.map((m) => {
          if (m.id !== msg.id) return m;
          const nextCount = Math.max(0, (m.reactions[emoji] ?? 0) + (already ? -1 : 1));
          const nextReactions = { ...m.reactions };
          if (nextCount === 0) delete nextReactions[emoji];
          else nextReactions[emoji] = nextCount;
          const nextMine = already
            ? m.myReactions.filter((x) => x !== emoji)
            : [...m.myReactions, emoji];
          const prevUsers = m.reactionUsers?.[emoji] ?? [];
          const nextUsers = already
            ? prevUsers.filter((h) => h.toLowerCase() !== account.handle.toLowerCase())
            : [...prevUsers, account.handle];
          return {
            ...m,
            reactions: nextReactions,
            reactionUsers: { ...(m.reactionUsers ?? {}), [emoji]: nextUsers },
            myReactions: nextMine,
          };
        }),
      };
    });
    const res = await toggleChatReaction(msg.id, emoji);
    if (!res.ok) void loadFeed(true);
  };

  const handleDeleteOwn = async (msg: ChatMessage) => {
    if (busyId !== null) return;
    setBusyId(msg.id);
    const res = await deleteOwnChatMessage(msg.id);
    setBusyId(null);
    if (res.ok) {
      setFeed((prev) =>
        prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== msg.id) } : prev
      );
      onNotify?.('Viesti poistettu.', 'Message deleted.');
    }
  };

  const handleReport = async (msg: ChatMessage) => {
    if (!account) {
      onSignIn();
      return;
    }
    if (busyId !== null || reportedIds.has(msg.id)) return;
    setBusyId(msg.id);
    const res = await reportChatMessage(msg.id);
    setBusyId(null);
    if (res.ok) {
      setReportedIds((prev) => new Set(prev).add(msg.id));
      if (res.hidden) {
        setFeed((prev) =>
          prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== msg.id) } : prev
        );
        onNotify?.(
          'Viesti piilotettiin yhteisön ilmiantojen perusteella.',
          'Message hidden by community reports.'
        );
      } else {
        onNotify?.('Ilmianto vastaanotettu. Kiitos!', 'Report received. Thank you!');
      }
    } else if (res.error === 'already_reported') {
      setReportedIds((prev) => new Set(prev).add(msg.id));
    }
  };

  const runModAction = async (
    action: ChatAdminAction,
    opts?: { messageId?: number; targetHandle?: string; hours?: number }
  ) => {
    if (adminBusy) return;
    setAdminBusy(true);
    setStaffFeedback(null);
    const res = await adminModerateChat(action, opts);
    setAdminBusy(false);

    if (!res.ok) {
      const msg = describeChatError(res.error, lang);
      setStaffFeedback(msg);
      onNotify?.(msg, msg);
      return;
    }

    const handle = res.handle || opts?.targetHandle || '';
    setOpenModMsgId(null);

    if (action === 'delete_message' && opts?.messageId) {
      setFeed((prev) =>
        prev
          ? {
              ...prev,
              pinnedMessage:
                prev.pinnedMessage?.id === opts.messageId ? null : prev.pinnedMessage,
              messages: prev.messages.filter((m) => m.id !== opts.messageId),
            }
          : prev
      );
      onNotify?.('Viesti poistettu.', 'Message deleted.');
    } else if (action === 'pin_message' && opts?.messageId) {
      const targetMsg = feed?.messages.find((m) => m.id === opts.messageId);
      if (targetMsg) {
        setFeed((prev) =>
          prev
            ? {
                ...prev,
                pinnedMessage: {
                  id: targetMsg.id,
                  handle: targetMsg.handle,
                  chatRole: targetMsg.chatRole,
                  body: targetMsg.body,
                  createdAt: targetMsg.createdAt,
                },
              }
            : prev
        );
      } else {
        void loadFeed(true);
      }
      onNotify?.('Viesti kiinnitetty ylös.', 'Message pinned to top.');
    } else if (action === 'unpin_message') {
      setFeed((prev) => (prev ? { ...prev, pinnedMessage: null } : prev));
      onNotify?.('Kiinnitys poistettu.', 'Pinned message removed.');
    } else if (action === 'mute_user') {
      const hrs = opts?.hours ?? 24;
      setFeed((prev) =>
        prev
          ? { ...prev, messages: prev.messages.filter((m) => m.handle.toLowerCase() !== handle.toLowerCase()) }
          : prev
      );
      onNotify?.(`${handle} jäähyllä ${hrs} t.`, `${handle} muted for ${hrs}h.`);
    } else if (action === 'unmute_user') {
      onNotify?.(`Jäähy poistettu: ${handle}.`, `${handle} unmuted.`);
    } else if (action === 'ban_user') {
      setFeed((prev) =>
        prev
          ? { ...prev, messages: prev.messages.filter((m) => m.handle.toLowerCase() !== handle.toLowerCase()) }
          : prev
      );
      onNotify?.(`${handle} estetty Bensabaarista.`, `${handle} banned from Lounge.`);
    } else if (action === 'unban_user') {
      onNotify?.(`Esto poistettu: ${handle}.`, `${handle} unbanned.`);
    } else if (action === 'promote_mod') {
      setFeed((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.map((m) =>
                m.handle.toLowerCase() === handle.toLowerCase()
                  ? { ...m, chatRole: 'mod', isAdmin: true }
                  : m
              ),
            }
          : prev
      );
      onNotify?.(`${handle} ylennetty moderaattoriksi (MOD).`, `${handle} promoted to Moderator (MOD).`);
    } else if (action === 'demote_mod') {
      setFeed((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.map((m) =>
                m.handle.toLowerCase() === handle.toLowerCase()
                  ? { ...m, chatRole: 'user', isAdmin: false }
                  : m
              ),
            }
          : prev
      );
      onNotify?.(`MOD-oikeudet poistettu: ${handle}.`, `${handle} removed from Moderators.`);
    } else if (action === 'pause_chat') {
      setFeed((prev) => (prev ? { ...prev, chatEnabled: false } : prev));
      onNotify?.('Bensabaari pysäytetty.', 'Driver Lounge paused.');
    } else if (action === 'resume_chat') {
      setFeed((prev) => (prev ? { ...prev, chatEnabled: true } : prev));
      onNotify?.('Bensabaari avattu jälleen.', 'Driver Lounge resumed.');
    }

    if (staffPanelOpen) {
      setTargetHandleInput('');
      void loadRoster();
    }
  };

  const filteredEmojis = useMemo(() => searchLoungeEmojis(emojiQuery), [emojiQuery]);

  // Reset swipe drag smoothly
  const resetSwipe = () => {
    const s = swipeRef.current;
    if (s?.el) {
      const el = s.el;
      el.style.transition = 'transform 0.18s ease-out';
      el.style.transform = '';
      window.setTimeout(() => {
        el.style.transition = '';
      }, 180);
    }
    swipeRef.current = null;
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      {/* Top Bar */}
      <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        {onOpenLeague && (
          <div className="wide:hidden px-4 pt-2 pb-1">
            <div
              role="tablist"
              aria-label={fi ? 'Kuskien näkymä' : 'Drivers section'}
              className="grid grid-cols-2 p-0.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={false}
                onClick={onOpenLeague}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-bold border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                <Trophy size={15} weight="duotone" className="text-[var(--signal-gold)]" />
                <span>{fi ? 'Liiga' : 'League'}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={true}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-bold bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)] cursor-default"
              >
                <ChatCircleDots size={15} weight="duotone" className="text-[var(--accent-text)]" />
                <span>{fi ? 'Bensabaari' : 'Lounge'}</span>
              </button>
            </div>
          </div>
        )}

        <header className="px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ChatCircleDots size={18} weight="duotone" className="text-[var(--accent-text)] shrink-0" />
            <h2 className="text-[15px] font-bold text-[var(--text-primary)] truncate">
              {fi ? 'Bensabaari' : 'Driver Lounge'}
            </h2>
            {feed && (
              feed.chatEnabled ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--signal-best-faint)] text-[12px] font-telemetry font-bold text-[var(--signal-best)] shrink-0">
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[var(--signal-best)] animate-pulse"
                    aria-hidden="true"
                  />
                  <span>
                    {Math.max(1, feed.onlineCount)} {fi ? 'paikalla' : 'online'}
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--signal-warn-bg)] text-[12px] font-semibold text-[var(--signal-warn)] shrink-0">
                  {fi ? 'Tauolla' : 'Paused'}
                </span>
              )
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isStaff && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setStaffPanelOpen((v) => !v);
                    setStaffFeedback(null);
                  }}
                  aria-expanded={staffPanelOpen}
                  aria-label={fi ? 'Moderoinnin hallinta' : 'Moderation panel'}
                  title={fi ? 'Ylläpito, moderaattorit ja virheet' : 'Staff, moderators & crashes'}
                  className={`inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    staffPanelOpen
                      ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-text)]'
                      : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border-[var(--border-strong)] text-[var(--text-primary)]'
                  }`}
                >
                  <ShieldStar size={16} weight="duotone" className="text-[var(--accent-text)]" />
                  <span>{isOwner ? (fi ? 'Ylläpito' : 'Admin') : 'Mod'}</span>
                </button>

                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() =>
                    void runModAction(feed?.chatEnabled ? 'pause_chat' : 'resume_chat')
                  }
                  aria-label={feed?.chatEnabled ? (fi ? 'Pysäytä chat' : 'Pause chat') : (fi ? 'Avaa chat' : 'Resume chat')}
                  title={feed?.chatEnabled ? (fi ? 'Pysäytä chat' : 'Pause chat') : (fi ? 'Avaa chat' : 'Resume chat')}
                  className={`inline-flex items-center justify-center w-11 h-11 rounded-xl border transition-colors cursor-pointer ${
                    feed?.chatEnabled
                      ? 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--signal-warn)]'
                      : 'bg-[var(--signal-best-bg)] border-[var(--signal-best)] text-[var(--signal-best)]'
                  }`}
                >
                  {feed?.chatEnabled ? (
                    <PauseCircle size={18} weight="bold" />
                  ) : (
                    <PlayCircle size={18} weight="bold" />
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => void loadFeed(false)}
              aria-label={fi ? 'Päivitä keskustelu' : 'Refresh lounge'}
              className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <ArrowClockwise size={16} weight="bold" className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </header>

        {/* Expandable Staff / Moderation / Phone Crash Log Drawer */}
        {isStaff && staffPanelOpen && (
          <div className="px-4 pb-3.5 pt-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] space-y-3 max-h-[54vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              {isOwner ? (
                <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => setStaffTab('staff')}
                    className={`px-2.5 min-h-[44px] rounded-md text-xs font-bold cursor-pointer ${
                      staffTab === 'staff'
                        ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-text)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {fi ? 'Ylläpito ja estot' : 'Staff & bans'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStaffTab('crashes')}
                    className={`inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-md text-xs font-bold cursor-pointer ${
                      staffTab === 'crashes'
                        ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-text)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <Bug size={14} weight="duotone" />
                    <span>{fi ? 'Virheloki' : 'Crashes'}</span>
                  </button>
                </div>
              ) : (
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  {fi ? 'Moderaattorin työkalut' : 'Moderator Panel'}
                </span>
              )}
              <button
                type="button"
                onClick={() => setStaffPanelOpen(false)}
                aria-label={fi ? 'Sulje hallintapaneeli' : 'Close panel'}
                className="inline-flex items-center justify-center w-11 h-11 -my-1 -mr-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={16} weight="bold" />
              </button>
            </div>

            {staffTab === 'crashes' && isOwner ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--text-secondary)]">
                    {fi
                      ? 'Puhelinten automaattiset virheraportit (14 pv)'
                      : 'Silent client crash reports (14d)'}
                  </span>
                  {clientErrors.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await clearClientErrors();
                        if (res.ok) {
                          setClientErrors([]);
                          onNotify?.('Virheloki tyhjennetty.', 'Crash log cleared.');
                        }
                      }}
                      className="px-2.5 min-h-[44px] rounded-lg text-xs font-bold text-[var(--signal-danger)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      {fi ? 'Tyhjennä' : 'Clear'}
                    </button>
                  )}
                </div>
                {errorsLoading ? (
                  <div className="text-xs text-[var(--text-muted)]">{fi ? 'Ladataan...' : 'Loading...'}</div>
                ) : clientErrors.length === 0 ? (
                  <div className="px-3 py-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-xs text-[var(--signal-best)] font-semibold">
                    {fi ? 'Ei virheraportteja — sovellus pyörii puhtaasti!' : 'Zero crash reports — app is clean!'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {clientErrors.map((err) => (
                      <details
                        key={err.id}
                        className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5 text-xs"
                      >
                        <summary className="cursor-pointer list-none space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[var(--signal-danger)] truncate">
                              {err.message}
                            </span>
                            <span className="font-telemetry text-xs text-[var(--text-muted)] shrink-0">
                              {formatChatTime(err.createdAt, lang)}
                            </span>
                          </div>
                          <div className="text-xs text-[var(--text-muted)] truncate">
                            {err.handle ?? 'anon'} · {err.route || '/'} · {err.source || 'js'}
                          </div>
                        </summary>
                        {err.stack && (
                          <pre className="mt-2 p-2 rounded-lg bg-[var(--bg-elevated)] text-xs font-telemetry text-[var(--text-secondary)] overflow-x-auto whitespace-pre-wrap break-all">
                            {err.stack.slice(0, 600)}
                          </pre>
                        )}
                      </details>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <label htmlFor="bt-mod-handle" className="text-xs font-semibold text-[var(--text-secondary)] block">
                    {fi ? 'Toiminto nimimerkillä' : 'Action by driver handle'}
                  </label>
                  <input
                    id="bt-mod-handle"
                    type="text"
                    value={targetHandleInput}
                    onChange={(e) => {
                      setTargetHandleInput(e.target.value);
                      if (staffFeedback) setStaffFeedback(null);
                    }}
                    placeholder={fi ? 'esim. Matti99' : 'e.g. Matti99'}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45 focus:border-[var(--accent-primary)]"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {isOwner && (
                      <button
                        type="button"
                        disabled={adminBusy || !targetHandleInput.trim()}
                        onClick={() => void runModAction('promote_mod', { targetHandle: targetHandleInput })}
                        className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--signal-best-bg)] text-[var(--signal-best)] border border-[var(--signal-best)] disabled:opacity-40 cursor-pointer"
                      >
                        <UserPlus size={14} weight="bold" />
                        <span>{fi ? 'Ylennä MOD' : 'Promote Mod'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={adminBusy || !targetHandleInput.trim()}
                      onClick={() => void runModAction('mute_user', { targetHandle: targetHandleInput, hours: 24 })}
                      className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--signal-warn-bg)] text-[var(--signal-warn)] border border-[var(--signal-warn-border)] disabled:opacity-40 cursor-pointer"
                    >
                      <Clock size={14} weight="bold" />
                      <span>{fi ? 'Jäähy 24 t' : 'Mute 24h'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={adminBusy || !targetHandleInput.trim()}
                      onClick={() => void runModAction('ban_user', { targetHandle: targetHandleInput })}
                      className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--signal-danger-bg)] text-[var(--signal-danger)] border border-[var(--signal-danger-border)] disabled:opacity-40 cursor-pointer"
                    >
                      <Prohibit size={14} weight="bold" />
                      <span>{fi ? 'Estä pysyvästi' : 'Ban'}</span>
                    </button>
                  </div>
                  {staffFeedback && (
                    <p role="alert" className="text-xs text-[var(--signal-danger)] font-medium">
                      {staffFeedback}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[var(--text-secondary)]">
                    {fi ? 'Ylläpito ja moderaattorit' : 'Owner & Moderators'}
                  </div>
                  {rosterLoading && !roster ? (
                    <div className="text-xs text-[var(--text-muted)]">{fi ? 'Ladataan...' : 'Loading...'}</div>
                  ) : (
                    <div className="space-y-1">
                      {(roster?.staff ?? []).map((member) => (
                        <div
                          key={member.handle}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-bold text-[var(--text-primary)] truncate">
                              {member.handle}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[12px] font-extrabold shrink-0 ${
                                member.role === 'owner'
                                  ? 'bg-[var(--accent-primary)] text-[var(--on-accent)]'
                                  : 'bg-[var(--signal-best-bg)] text-[var(--signal-best)]'
                              }`}
                            >
                              {member.role === 'owner' ? 'OWNER' : 'MOD'}
                            </span>
                          </div>
                          {isOwner && member.role === 'mod' && (
                            <button
                              type="button"
                              disabled={adminBusy}
                              onClick={() => void runModAction('demote_mod', { targetHandle: member.handle })}
                              className="inline-flex items-center gap-1 px-2.5 min-h-[44px] -my-1.5 rounded-lg text-xs font-semibold text-[var(--signal-danger)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
                            >
                              <UserMinus size={14} weight="bold" />
                              <span>{fi ? 'Poista' : 'Remove'}</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[var(--text-secondary)]">
                    {fi ? 'Estetyt ja jäähyllä' : 'Banned & Muted'}
                  </div>
                  {(roster?.restricted ?? []).length === 0 ? (
                    <div className="text-xs text-[var(--text-muted)]">
                      {fi ? 'Ei estettyjä tai jäähyllä olevia kuskeja.' : 'No banned or muted drivers.'}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {(roster?.restricted ?? []).map((entry) => (
                        <div
                          key={entry.handle}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--text-primary)] truncate">
                              {entry.handle}
                            </div>
                            <div className="text-xs text-[var(--signal-danger)]">
                              {entry.banned
                                ? fi
                                  ? 'Estetty pysyvästi'
                                  : 'Permanently banned'
                                : fi
                                ? `Jäähy (${formatMuteRemaining(entry.mutedUntil, lang)})`
                                : `Muted (${formatMuteRemaining(entry.mutedUntil, lang)})`}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={adminBusy}
                            onClick={() =>
                              void runModAction(entry.banned ? 'unban_user' : 'unmute_user', {
                                targetHandle: entry.handle,
                              })
                            }
                            className="px-2.5 min-h-[44px] -my-1.5 rounded-lg text-xs font-bold text-[var(--signal-best)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
                          >
                            {entry.banned
                              ? fi
                                ? 'Poista esto'
                                : 'Unban'
                              : fi
                              ? 'Poista jäähy'
                              : 'Unmute'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Message Stream (oldest at top -> newest at bottom) */}
      <div className="flex-1 min-h-0 relative flex flex-col">
        <div
          ref={listRef}
          onScroll={(e) => {
            resetSwipe();
            if (reactorsPopover) setReactorsPopover(null);
            const el = e.currentTarget;
            const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
            const scrolledUp = el.clientHeight >= 200 && distFromBottom > 240;
            setIsScrolledUp(scrolledUp);
            if (distFromBottom < 80 && unreadBelow > 0) setUnreadBelow(0);
          }}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-2.5"
          aria-label={fi ? 'Keskusteluviestit' : 'Lounge messages'}
        >
        {/* Owner/Mod Pinned Announcement Card (scrolls cleanly on short landscape phones) */}
        {feed?.pinnedMessage && (
          <div className="px-3 py-1.5 rounded-xl border border-[var(--accent-primary)]/45 bg-[var(--accent-primary-faint)] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => jumpToMessage(feed.pinnedMessage!.id)}
              className="flex items-center gap-2 min-w-0 flex-1 min-h-[44px] -my-1.5 text-left cursor-pointer"
            >
              <PushPin size={15} weight="fill" className="text-[var(--accent-text)] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--accent-text)] truncate" data-may-cut>
                  {fi ? 'Kiinnitetty' : 'Pinned'} · {feed.pinnedMessage.handle}
                </div>
                <div className="text-xs text-[var(--text-primary)] truncate" data-may-cut>
                  {feed.pinnedMessage.body}
                </div>
              </div>
            </button>
            {isStaff && (
              <button
                type="button"
                disabled={adminBusy}
                onClick={() => void runModAction('unpin_message')}
                aria-label={fi ? 'Poista kiinnitys' : 'Unpin message'}
                title={fi ? 'Poista kiinnitys' : 'Unpin message'}
                className="inline-flex items-center justify-center w-11 h-11 -my-1.5 -mr-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <X size={15} weight="bold" />
              </button>
            )}
          </div>
        )}
        {loadError && (
          <div className="px-3 py-2.5 rounded-xl bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-xs text-[var(--signal-danger)]">
            {loadError}
          </div>
        )}

        {loading && !feed ? (
          <div className="py-10 text-center text-xs text-[var(--text-muted)]">
            {fi ? 'Ladataan Bensabaaria...' : 'Loading Driver Lounge...'}
          </div>
        ) : sortedMessages.length === 0 ? (
          <div className="px-4 py-8 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-center space-y-1">
            <div className="text-xs font-bold text-[var(--text-primary)]">
              {fi ? 'Hiljaista taukopaikalla' : 'Quiet at the lounge right now'}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {fi
                ? 'Heitä ensimmäinen kommentti päivän bensahinnoista!'
                : 'Drop the first comment about today’s fuel prices!'}
            </p>
          </div>
        ) : (
          sortedMessages.map((msg, msgIndex) => {
            const tier = leagueTier(msg.leagueId);
            const isReported = reportedIds.has(msg.id);
            const isPending = msg.id < 0;
            const canModThis = !isPending && !msg.isMine && canModerateTarget(msg.chatRole);
            const modMenuOpen = openModMsgId === msg.id;
            const isPinned = Boolean(feed?.pinnedMessage && feed.pinnedMessage.id === msg.id);
            const mentionsMe = !msg.isMine && mentionsHandle(msg.body, account?.handle);
            const isHighlighted = highlightedMsgId === msg.id;
            const prevMsg = msgIndex > 0 ? sortedMessages[msgIndex - 1] : null;
            const showDayDivider =
              !prevMsg || chatDayKey(prevMsg.createdAt) !== chatDayKey(msg.createdAt);
            const dayLabel = showDayDivider ? formatChatDayLabel(msg.createdAt, lang) : '';
            const bodyTokens = splitMessageMentions(msg.body);
            const pollTotalVotes = msg.poll
              ? Object.values(msg.poll.counts).reduce((sum, n) => sum + n, 0)
              : 0;

            return (
              <React.Fragment key={msg.clientUid ?? msg.id}>
                {showDayDivider && dayLabel && (
                  <div className="flex items-center gap-2 py-1" aria-hidden="true">
                    <span className="h-px flex-1 bg-[var(--border-subtle)]" />
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-muted)]">
                      {dayLabel}
                    </span>
                    <span className="h-px flex-1 bg-[var(--border-subtle)]" />
                  </div>
                )}
              <article
                data-msg-id={msg.id > 0 ? msg.id : undefined}
                onPointerDown={(e) => {
                  if (
                    isPending ||
                    e.pointerType !== 'touch' ||
                    (e.target as HTMLElement).closest('button, a, input, textarea')
                  ) {
                    return;
                  }
                  const el = e.currentTarget;
                  el.style.transition = 'none';
                  swipeRef.current = {
                    id: msg.id,
                    handle: msg.handle,
                    body: msg.body,
                    x: e.clientX,
                    y: e.clientY,
                    dx: 0,
                    moved: false,
                    el,
                  };
                }}
                onPointerMove={(e) => {
                  const s = swipeRef.current;
                  if (!s || s.id !== msg.id) return;
                  const dx = e.clientX - s.x;
                  const dy = e.clientY - s.y;
                  if (Math.abs(dy) > 14) {
                    resetSwipe();
                    return;
                  }
                  if (!s.moved && dx < 12) return;
                  s.moved = true;
                  s.dx = Math.max(0, Math.min(dx, 80));
                  if (s.el) s.el.style.transform = `translateX(${s.dx}px)`;
                }}
                onPointerUp={() => {
                  const s = swipeRef.current;
                  if (!s || s.id !== msg.id) return;
                  const trigger = s.moved && s.dx > 55;
                  resetSwipe();
                  if (trigger) {
                    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(8);
                    startReply(msg);
                  }
                }}
                onPointerCancel={resetSwipe}
                className={`p-3 rounded-xl border space-y-2 transition-colors ${
                  mentionsMe
                    ? 'bg-[var(--accent-primary-faint)] border-[var(--accent-primary)]/70'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)]'
                } ${isHighlighted ? 'ring-2 ring-[var(--accent-primary)]' : ''} ${
                  isPending ? 'opacity-75' : ''
                }`}
              >
                {/* Author row */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenDriverProfile?.(msg.handle)}
                    disabled={!onOpenDriverProfile}
                    className="flex items-center gap-2 min-w-0 min-h-[44px] -my-1.5 text-left cursor-pointer disabled:cursor-default group"
                  >
                    <DriverAvatar
                      handle={msg.handle}
                      avatarDataUrl={msg.avatarUrl ?? undefined}
                      tier={tier.id}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-[var(--text-primary)] group-hover:underline truncate">
                          {msg.handle}
                        </span>
                        <RankCrest tier={tier.id} size={15} />
                        {msg.finlandRank === 1 && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-[12px] font-extrabold text-[var(--signal-gold)]">
                            <Crown size={11} weight="fill" />
                            #1
                          </span>
                        )}
                        {msg.finlandRank && msg.finlandRank > 1 && msg.finlandRank <= 10 && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[12px] font-bold text-[var(--text-secondary)]">
                            #{msg.finlandRank}
                          </span>
                        )}
                        {msg.chatRole === 'owner' && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--accent-primary)] text-[var(--on-accent)] text-[12px] font-extrabold">
                            <ShieldStar size={11} weight="fill" />
                            OWNER
                          </span>
                        )}
                        {msg.chatRole === 'mod' && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--signal-best-bg)] border border-[var(--signal-best)] text-[var(--signal-best)] text-[12px] font-extrabold">
                            <ShieldCheck size={11} weight="fill" />
                            MOD
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <span className="font-telemetry text-xs text-[var(--text-muted)] shrink-0 inline-flex items-center gap-1">
                    {msg.outboxState === 'waiting' && (
                      <WifiSlash size={13} className="text-[var(--signal-warn)]" />
                    )}
                    <span>
                      {msg.outboxState === 'sending'
                        ? fi
                          ? 'Lähetetään...'
                          : 'Sending...'
                        : msg.outboxState === 'waiting'
                        ? fi
                          ? 'Odottaa yhteyttä'
                          : 'Queued'
                        : msg.outboxState === 'failed'
                        ? fi
                          ? 'Epäonnistui'
                          : 'Failed'
                        : formatChatTime(msg.createdAt, lang)}
                    </span>
                  </span>
                </div>

                {/* Quoted reply reference (click to jump & highlight original message) */}
                {msg.replyTo && (
                  <button
                    type="button"
                    onClick={() => jumpToMessage(msg.replyTo!.id)}
                    className="w-full min-h-[44px] pl-2.5 pr-2 py-1.5 border-l-2 border-[var(--accent-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] rounded-r-lg text-xs text-[var(--text-secondary)] text-left space-y-0.5 transition-colors cursor-pointer"
                  >
                    <div className="font-bold text-[var(--accent-text)] truncate" data-may-cut>
                      ↩ {msg.replyTo.handle}
                    </div>
                    <div className="truncate" data-may-cut>
                      {msg.replyTo.body}
                    </div>
                  </button>
                )}

                {/* Message text with clickable @handle mentions (skip duplicate text for pure polls) */}
                {(!msg.poll || msg.body !== msg.poll.question) && (
                  <p className="text-sm text-[var(--text-primary)] leading-relaxed break-words whitespace-pre-wrap">
                    {bodyTokens.map((tok, i) =>
                      tok.kind === 'mention' ? (
                        <a
                          key={i}
                          href={`/kuski/${encodeURIComponent(tok.handle)}`}
                          onClick={(e) => {
                            if (onOpenDriverProfile) {
                              e.preventDefault();
                              onOpenDriverProfile(tok.handle);
                            }
                          }}
                          className="inline font-bold text-[var(--accent-text)] hover:underline"
                        >
                          @{tok.handle}
                        </a>
                      ) : (
                        <React.Fragment key={i}>{tok.text}</React.Fragment>
                      )
                    )}
                  </p>
                )}

                {/* Live Interactive Poll Card */}
                {msg.poll && (
                  <div className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                        <ChartBar size={14} weight="duotone" className="text-[var(--accent-text)] shrink-0" />
                        <span>{msg.poll.question}</span>
                      </div>
                      <span className="font-telemetry text-xs text-[var(--text-muted)] shrink-0">
                        {pollTotalVotes} {fi ? (pollTotalVotes === 1 ? 'ääni' : 'ääntä') : pollTotalVotes === 1 ? 'vote' : 'votes'}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {msg.poll.options.map((opt, idx) => {
                        const votes = msg.poll!.counts[String(idx)] ?? 0;
                        const pct = pollTotalVotes > 0 ? Math.round((votes / pollTotalVotes) * 100) : 0;
                        const picked = msg.poll!.myVote === idx;
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={isPending}
                            onClick={() => void handleVotePoll(msg, idx)}
                            aria-pressed={picked}
                            className={`relative w-full min-h-[44px] px-3 py-2 rounded-lg border text-left overflow-hidden transition-colors cursor-pointer ${
                              picked
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-faint)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)]'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="absolute inset-y-0 left-0 bg-[var(--accent-primary-soft)] transition-[width] duration-300"
                              style={{ width: `${pct}%` }}
                            />
                            <span className="relative flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 min-w-0">
                                {picked && (
                                  <Check size={13} weight="bold" className="text-[var(--accent-text)] shrink-0" />
                                )}
                                <span className="truncate">{opt}</span>
                              </span>
                              <span className="font-telemetry font-bold text-[var(--text-secondary)] shrink-0">
                                {pct}
                                {fi ? ' %' : '%'}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Attached station price card */}
                {msg.stationId && msg.stationName && msg.stationPrice !== null && (
                  <button
                    type="button"
                    onClick={() => onSelectStation?.(msg.stationId!)}
                    disabled={!onSelectStation}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:cursor-default"
                  >
                    <div className="flex items-center gap-1.5 min-w-0 text-xs">
                      <GasPump size={14} weight="duotone" className="text-[var(--accent-text)] shrink-0" />
                      <span className="font-semibold text-[var(--text-primary)] truncate">
                        {msg.stationName}
                      </span>
                      {msg.fuelType && (
                        <span className="text-[var(--text-muted)] shrink-0">
                          {fuelShortLabel(msg.fuelType, lang)}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 font-telemetry text-xs font-extrabold text-[var(--accent-text)] shrink-0">
                      <span>
                        {formatPriceNum(msg.stationPrice, lang)}{' '}
                        {msg.fuelType === 'EV' ? '€/kWh' : '€/L'}
                      </span>
                      {onSelectStation && <CaretRight size={13} />}
                    </span>
                  </button>
                )}

                {/* Outbox retry / discard controls for offline or failed messages */}
                {isPending && msg.clientUid && (msg.outboxState === 'waiting' || msg.outboxState === 'failed') && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setOutbox((prev) =>
                          prev.map((i) => (i.clientUid === msg.clientUid ? { ...i, state: 'waiting' } : i))
                        );
                        outboxRetryRef.current = 0;
                        void flushOutbox();
                      }}
                      className="px-2.5 min-h-[44px] rounded-lg text-xs font-bold bg-[var(--accent-primary-soft)] text-[var(--accent-text)] cursor-pointer"
                    >
                      {fi ? 'Yritä uudelleen' : 'Retry'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOutbox((prev) => prev.filter((i) => i.clientUid !== msg.clientUid))
                      }
                      className="px-2.5 min-h-[44px] rounded-lg text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--signal-danger)] cursor-pointer"
                    >
                      {fi ? 'Poista' : 'Discard'}
                    </button>
                  </div>
                )}

                {/* Reactions + Reply / Moderation actions */}
                {!isPending && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                    <div className="flex items-center gap-1">
                      {CHAT_EMOJIS.map((emoji) => {
                        const count = msg.reactions[emoji] ?? 0;
                        const active = msg.myReactions.includes(emoji);
                        const users = msg.reactionUsers?.[emoji] ?? [];
                        return (
                          <button
                            key={emoji}
                            type="button"
                            title={users.length > 0 ? users.join(', ') : undefined}
                            onPointerDown={(e) => {
                              if (e.pointerType !== 'touch' || users.length === 0) return;
                              const timer = window.setTimeout(() => {
                                reactHoldRef.current = { timer: 0, fired: true };
                                if (navigator.vibrate) navigator.vibrate(12);
                                setReactorsPopover({ msgId: msg.id, emoji, handles: users });
                              }, 420);
                              reactHoldRef.current = { timer, fired: false };
                            }}
                            onPointerUp={() => {
                              if (reactHoldRef.current?.timer) {
                                window.clearTimeout(reactHoldRef.current.timer);
                              }
                            }}
                            onPointerCancel={() => {
                              if (reactHoldRef.current?.timer) {
                                window.clearTimeout(reactHoldRef.current.timer);
                              }
                              reactHoldRef.current = null;
                            }}
                            onClick={() => {
                              if (reactHoldRef.current?.fired) {
                                reactHoldRef.current = null;
                                return;
                              }
                              void handleToggleReaction(msg, emoji);
                            }}
                            aria-pressed={active}
                            aria-label={`${emoji} (${count})`}
                            className={`inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-2 rounded-lg text-xs font-telemetry font-bold border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-text)]'
                                : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                            }`}
                          >
                            <span aria-hidden="true">{emoji}</span>
                            {count > 0 && <span>{count}</span>}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1">
                      {canPost && (
                        <button
                          type="button"
                          onClick={() => startReply(msg)}
                          title={fi ? 'Vastaa viestiin' : 'Reply to message'}
                          aria-label={fi ? 'Vastaa viestiin' : 'Reply to message'}
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 rounded-lg text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                        >
                          <ArrowBendUpLeft size={15} weight="bold" />
                        </button>
                      )}

                      {msg.isMine ? (
                        <>
                          {isStaff && (
                            <button
                              type="button"
                              disabled={adminBusy}
                              onClick={() =>
                                void runModAction(isPinned ? 'unpin_message' : 'pin_message', {
                                  messageId: msg.id,
                                })
                              }
                              title={isPinned ? (fi ? 'Poista kiinnitys' : 'Unpin message') : fi ? 'Kiinnitä viesti' : 'Pin message'}
                              aria-label={isPinned ? (fi ? 'Poista kiinnitys' : 'Unpin message') : fi ? 'Kiinnitä viesti' : 'Pin message'}
                              className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 rounded-lg text-xs transition-colors cursor-pointer ${
                                isPinned
                                  ? 'text-[var(--accent-text)] bg-[var(--accent-primary-soft)]'
                                  : 'text-[var(--text-muted)] hover:text-[var(--accent-text)] hover:bg-[var(--bg-subtle)]'
                              }`}
                            >
                              <PushPin size={15} weight={isPinned ? 'fill' : 'bold'} />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyId === msg.id}
                            onClick={() => void handleDeleteOwn(msg)}
                            aria-label={fi ? 'Poista viesti' : 'Delete message'}
                            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 rounded-lg text-xs text-[var(--text-muted)] hover:text-[var(--signal-danger)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                          >
                            <Trash size={15} weight="bold" />
                          </button>
                        </>
                      ) : canModThis ? (
                        <>
                          <button
                            type="button"
                            disabled={adminBusy}
                            onClick={() => void runModAction('delete_message', { messageId: msg.id })}
                            title={fi ? 'Poista viesti' : 'Delete message'}
                            aria-label={fi ? 'Poista viesti' : 'Delete message'}
                            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 rounded-lg text-xs text-[var(--text-muted)] hover:text-[var(--signal-danger)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                          >
                            <Trash size={15} weight="bold" />
                          </button>
                          <button
                            type="button"
                            aria-expanded={modMenuOpen}
                            onClick={() => setOpenModMsgId((prev) => (prev === msg.id ? null : msg.id))}
                            title={fi ? 'Moderointitoiminnot' : 'Moderation actions'}
                            className={`inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                              modMenuOpen
                                ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-text)]'
                                : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                            }`}
                          >
                            <ShieldStar size={14} weight="bold" />
                            <span>{fi ? 'Hallitse' : 'Mod'}</span>
                          </button>
                        </>
                      ) : account ? (
                        <button
                          type="button"
                          disabled={busyId === msg.id || isReported}
                          onClick={() => void handleReport(msg)}
                          title={fi ? 'Ilmianna viesti' : 'Report message'}
                          aria-label={fi ? 'Ilmianna viesti' : 'Report message'}
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 rounded-lg text-xs text-[var(--text-muted)] hover:text-[var(--signal-warn)] hover:bg-[var(--bg-subtle)] disabled:opacity-45 transition-colors cursor-pointer"
                        >
                          <Flag size={15} weight={isReported ? 'fill' : 'regular'} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}

                {/* Long-press Reaction "Who reacted" banner */}
                {reactorsPopover && reactorsPopover.msgId === msg.id && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs">
                    <span className="text-[var(--text-secondary)] truncate" data-may-cut>
                      <span className="mr-1.5">{reactorsPopover.emoji}</span>
                      {reactorsPopover.handles.join(', ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReactorsPopover(null)}
                      aria-label={fi ? 'Sulje' : 'Close'}
                      className="inline-flex items-center justify-center w-11 h-11 -my-1.5 -mr-1.5 text-[var(--text-muted)] cursor-pointer shrink-0"
                    >
                      <X size={14} weight="bold" />
                    </button>
                  </div>
                )}

                {/* Inline per-message Moderation Strip */}
                {canModThis && modMenuOpen && (
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() =>
                        void runModAction(isPinned ? 'unpin_message' : 'pin_message', {
                          messageId: msg.id,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-semibold bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)] text-[var(--accent-text)] cursor-pointer"
                    >
                      <PushPin size={13} weight="fill" />
                      <span>{isPinned ? (fi ? 'Poista kiinnitys' : 'Unpin') : fi ? 'Kiinnitä' : 'Pin'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => void runModAction('mute_user', { targetHandle: msg.handle, hours: 1 })}
                      className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-semibold bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-[var(--signal-warn)] cursor-pointer"
                    >
                      <Clock size={13} weight="bold" />
                      <span>{fi ? 'Jäähy 1 t' : 'Mute 1h'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => void runModAction('mute_user', { targetHandle: msg.handle, hours: 24 })}
                      className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-semibold bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-[var(--signal-warn)] cursor-pointer"
                    >
                      <Clock size={13} weight="bold" />
                      <span>{fi ? 'Jäähy 24 t' : 'Mute 24h'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => void runModAction('mute_user', { targetHandle: msg.handle, hours: 168 })}
                      className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-semibold bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-[var(--signal-warn)] cursor-pointer"
                    >
                      <Clock size={13} weight="bold" />
                      <span>{fi ? 'Jäähy 7 pv' : 'Mute 7d'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => void runModAction('ban_user', { targetHandle: msg.handle })}
                      className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-bold bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-[var(--signal-danger)] cursor-pointer"
                    >
                      <Prohibit size={13} weight="bold" />
                      <span>{fi ? 'Estä pysyvästi' : 'Ban'}</span>
                    </button>
                    {isOwner && (
                      msg.chatRole === 'mod' ? (
                        <button
                          type="button"
                          disabled={adminBusy}
                          onClick={() => void runModAction('demote_mod', { targetHandle: msg.handle })}
                          className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-bold bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer"
                        >
                          <UserMinus size={13} weight="bold" />
                          <span>{fi ? 'Poista MOD' : 'Remove Mod'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={adminBusy}
                          onClick={() => void runModAction('promote_mod', { targetHandle: msg.handle })}
                          className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-bold bg-[var(--signal-best-bg)] border border-[var(--signal-best)] text-[var(--signal-best)] cursor-pointer"
                        >
                          <UserPlus size={13} weight="bold" />
                          <span>{fi ? 'Ylennä MOD' : 'Promote Mod'}</span>
                        </button>
                      )
                    )}
                  </div>
                )}
              </article>
              </React.Fragment>
            );
          })
        )}
        <div ref={bottomRef} />
        </div>

        {/* Non-overlapping Jump-to-Latest / Unread Messages Bar (never covers message cards) */}
        {(isScrolledUp || unreadBelow > 0) && (
          <div className="shrink-0 px-3.5 py-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex justify-center">
            <button
              type="button"
              onClick={jumpToBottom}
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-full text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] shadow-[var(--shadow-sm)] cursor-pointer transition-colors"
            >
              <ArrowDown size={14} weight="bold" />
              <span>
                {unreadBelow > 0
                  ? fi
                    ? `${unreadBelow} ${unreadBelow === 1 ? 'uusi viesti' : 'uutta viestiä'}`
                    : `${unreadBelow} new ${unreadBelow === 1 ? 'message' : 'messages'}`
                  : fi
                  ? 'Alimpaan'
                  : 'Jump to latest'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom-Docked Composer + Emoji Tray + Poll Builder */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 space-y-2">
        {feed && !feed.chatEnabled && !isStaff ? (
          <div className="px-3 py-2.5 rounded-xl bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-xs font-medium text-[var(--signal-warn)]">
            {fi
              ? 'Bensabaari on hetken tauolla. Palaa pian!'
              : 'The Driver Lounge is temporarily paused. Check back soon!'}
          </div>
        ) : !account ? (
          <button
            type="button"
            onClick={onSignIn}
            className="w-full min-h-[44px] px-4 rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] transition-colors cursor-pointer"
          >
            {fi ? 'Kirjaudu sisään osallistuaksesi' : 'Sign in to join the chat'}
          </button>
        ) : banned ? (
          <div className="px-3 py-2.5 rounded-xl bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-xs font-medium text-[var(--signal-danger)]">
            {fi
              ? 'Sinut on estetty Bensabaarista.'
              : 'You have been banned from the Driver Lounge.'}
          </div>
        ) : feed && !feed.emailVerified ? (
          <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
            {fi
              ? 'Vahvista sähköpostiosoitteesi ennen ensimmäistä viestiä.'
              : 'Verify your email address before posting.'}
          </div>
        ) : feed && !isStaff && feed.reportsCount < 1 ? (
          <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] leading-relaxed">
            {fi
              ? 'Ilmoita vähintään 1 hinta avataksesi Bensabaarin — näin pidämme trollibotit poissa.'
              : 'Report at least 1 pump price to unlock posting — this keeps troll bots out.'}
          </div>
        ) : muted ? (
          <div className="px-3 py-2.5 rounded-xl bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-xs font-medium text-[var(--signal-danger)]">
            {fi
              ? `Olet jäähyllä Bensabaarista (${formatMuteRemaining(feed?.mutedUntil ?? null, lang)} jäljellä).`
              : `You are temporarily muted (${formatMuteRemaining(feed?.mutedUntil ?? null, lang)} left).`}
          </div>
        ) : (
          <>
            {/* Finnish-searchable Emoji Picker Tray */}
            {emojiOpen && (
              <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label={fi ? 'Hae emojia' : 'Search emoji'}
                    value={emojiQuery}
                    onChange={(e) => setEmojiQuery(e.target.value)}
                    placeholder={fi ? 'Hae emojia (esim. bensa, auto, lumi)...' : 'Search emoji (e.g. fuel, car, fire)...'}
                    className="flex-1 min-w-0 h-11 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                  />
                  <button
                    type="button"
                    onClick={() => setEmojiOpen(false)}
                    aria-label={fi ? 'Sulje emojivalitsin' : 'Close emoji picker'}
                    className="inline-flex items-center justify-center w-11 h-11 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                  >
                    <X size={16} weight="bold" />
                  </button>
                </div>
                <div className="grid grid-cols-8 gap-1 max-h-32 overflow-y-auto">
                  {filteredEmojis.map((entry) => (
                    <button
                      key={entry.emoji}
                      type="button"
                      title={fi ? entry.fi : entry.en}
                      onClick={() => {
                        setDraft((prev) => `${prev}${entry.emoji}`.slice(0, CHAT_MAX_LENGTH));
                        inputRef.current?.focus();
                      }}
                      className="inline-flex items-center justify-center min-h-[44px] rounded-lg hover:bg-[var(--bg-subtle)] text-lg cursor-pointer"
                    >
                      {entry.emoji}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Nearby Priced Station Picker Tray */}
            {stationPickerOpen && (
              <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label={fi ? 'Hae liitettävä asema' : 'Search station to attach'}
                    value={stationQuery}
                    onChange={(e) => setStationQuery(e.target.value)}
                    placeholder={fi ? 'Valitse tai hae asema...' : 'Pick or search station...'}
                    className="flex-1 min-w-0 h-11 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                  />
                  <button
                    type="button"
                    onClick={() => setStationPickerOpen(false)}
                    aria-label={fi ? 'Sulje asemavalitsin' : 'Close station picker'}
                    className="inline-flex items-center justify-center w-11 h-11 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                  >
                    <X size={16} weight="bold" />
                  </button>
                </div>
                {filteredStations.length === 0 ? (
                  <div className="py-2 text-center text-xs text-[var(--text-muted)]">
                    {fi ? 'Ei hinnoiteltuja asemia hakusanalla.' : 'No priced stations matched.'}
                  </div>
                ) : (
                  <div className="space-y-1 max-h-44 overflow-y-auto">
                    {filteredStations.map((st) => (
                      <button
                        key={st.stationId}
                        type="button"
                        onClick={() => {
                          setAttached({
                            stationId: st.stationId,
                            stationName: st.stationName,
                            stationPrice: st.stationPrice,
                            fuelType: st.fuelType,
                          });
                          setStationPickerOpen(false);
                          setStationQuery('');
                          inputRef.current?.focus();
                        }}
                        className="w-full min-h-[44px] px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-left text-xs cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-primary)] truncate" data-may-cut>
                            {st.stationName}
                          </div>
                          <div className="text-xs text-[var(--text-muted)] truncate" data-may-cut>
                            {st.city} · {st.distanceKm.toFixed(1).replace('.', fi ? ',' : '.')} km
                          </div>
                        </div>
                        <span className="font-telemetry font-extrabold text-[var(--accent-text)] shrink-0">
                          {formatPriceNum(st.stationPrice, lang)}{' '}
                          {st.fuelType === 'EV' ? '€/kWh' : '€/L'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Inline Live Poll Builder */}
            {pollOpen && (
              <form
                onSubmit={submitPoll}
                className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                    <ChartBar size={15} weight="duotone" className="text-[var(--accent-text)]" />
                    <span>{fi ? 'Luo kysely' : 'Create poll'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPollOpen(false)}
                    aria-label={fi ? 'Sulje kysely' : 'Close poll builder'}
                    className="inline-flex items-center justify-center w-11 h-11 -my-1.5 -mr-1.5 rounded-lg text-[var(--text-secondary)] cursor-pointer"
                  >
                    <X size={15} weight="bold" />
                  </button>
                </div>
                <input
                  type="text"
                  aria-label={fi ? 'Kyselyn kysymys' : 'Poll question'}
                  maxLength={120}
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder={fi ? 'Kysymys (esim. Nouseeko 95E10 keskiviikkona?)' : 'Question (e.g. Will 95E10 jump Wednesday?)'}
                  className="w-full h-11 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
                {pollOptions.map((opt, idx) => (
                  <input
                    key={idx}
                    type="text"
                    aria-label={fi ? `Vaihtoehto ${idx + 1}` : `Option ${idx + 1}`}
                    maxLength={60}
                    value={opt}
                    onChange={(e) =>
                      setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={fi ? `Vaihtoehto ${idx + 1}` : `Option ${idx + 1}`}
                    className="w-full h-11 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                  />
                ))}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  {pollOptions.length < 4 ? (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ''])}
                      className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Plus size={14} weight="bold" />
                      <span>{fi ? 'Lisää vaihtoehto' : 'Add option'}</span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    className="px-4 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer"
                  >
                    {fi ? 'Julkaise kysely' : 'Post poll'}
                  </button>
                </div>
              </form>
            )}

            {/* Main Composer Form */}
            {!pollOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitDraft();
                }}
                className="space-y-2"
              >
                {replyTo && (
                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] border-l-2 border-[var(--accent-primary)] text-xs">
                    <div className="min-w-0">
                      <span className="font-bold text-[var(--accent-text)]">
                        ↩ {replyTo.handle}:{' '}
                      </span>
                      <span className="text-[var(--text-secondary)] truncate">{replyTo.body}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      aria-label={fi ? 'Peruuta vastaus' : 'Cancel reply'}
                      className="inline-flex items-center justify-center w-9 h-9 -my-1 -mr-1 text-[var(--text-secondary)] cursor-pointer shrink-0"
                    >
                      <X size={14} weight="bold" />
                    </button>
                  </div>
                )}

                {attached && (
                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--accent-primary-faint)] border border-[var(--accent-primary)] text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <GasPump size={15} weight="duotone" className="text-[var(--accent-text)] shrink-0" />
                      <span className="font-semibold text-[var(--text-primary)] truncate">
                        {attached.stationName}
                      </span>
                      <span className="font-telemetry font-bold text-[var(--accent-text)] shrink-0">
                        {fuelShortLabel(attached.fuelType, lang)}{' '}
                        {formatPriceNum(attached.stationPrice, lang)}{' '}
                        {attached.fuelType === 'EV' ? '€/kWh' : '€/L'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttached(null)}
                      aria-label={fi ? 'Poista asemaliite' : 'Remove attached station'}
                      className="inline-flex items-center justify-center w-9 h-9 -my-1 -mr-1 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                    >
                      <X size={15} weight="bold" />
                    </button>
                  </div>
                )}

                {sendError && (
                  <p
                    role="alert"
                    className="px-3 py-2 rounded-xl bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-xs font-medium text-[var(--signal-danger)]"
                  >
                    {sendError}
                  </p>
                )}

                {/* Live @handle mention autocomplete strip */}
                {mentionSuggestions.length > 0 && (
                  <div
                    data-scroll-x
                    className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
                    aria-label={fi ? 'Mainitse kuski' : 'Mention driver'}
                  >
                    {mentionSuggestions.map((handle) => (
                      <button
                        key={handle}
                        type="button"
                        onClick={() => insertMention(handle)}
                        className="px-2.5 min-h-[44px] rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-xs font-bold text-[var(--accent-text)] shrink-0 cursor-pointer transition-colors"
                      >
                        @{handle}
                      </button>
                    ))}
                  </div>
                )}

                <label htmlFor="bt-lounge-input" className="sr-only">
                  {fi ? 'Kirjoita viesti Bensabaariin' : 'Write a message to the Driver Lounge'}
                </label>
                <textarea
                  ref={inputRef}
                  id="bt-lounge-input"
                  rows={1}
                  maxLength={CHAT_MAX_LENGTH}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (sendError) setSendError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      submitDraft();
                    }
                  }}
                  placeholder={fi ? 'Kirjoita viesti...' : 'Say something...'}
                  className="w-full min-h-[44px] max-h-[120px] px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45 focus:border-[var(--accent-primary)] resize-none overflow-y-hidden"
                />

                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEmojiOpen((v) => !v);
                        setStationPickerOpen(false);
                        setPollOpen(false);
                      }}
                      aria-label={fi ? 'Emojit' : 'Emojis'}
                      title={fi ? 'Hae emojia' : 'Emoji picker'}
                      className={`inline-flex items-center justify-center w-11 h-11 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                        emojiOpen
                          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-text)]'
                          : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <Smiley size={18} weight="duotone" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPollOpen(true);
                        setEmojiOpen(false);
                        setStationPickerOpen(false);
                      }}
                      aria-label={fi ? 'Luo kysely' : 'Create poll'}
                      title={fi ? 'Luo kysely' : 'Create poll'}
                      className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
                    >
                      <ChartBar size={18} weight="duotone" />
                    </button>

                    {pricedStationChoices.length > 0 && !attached && (
                      <button
                        type="button"
                        onClick={() => {
                          setStationPickerOpen((v) => !v);
                          setEmojiOpen(false);
                          setPollOpen(false);
                        }}
                        aria-expanded={stationPickerOpen}
                        aria-label={fi ? 'Liitä aseman hinta' : 'Attach station price'}
                        title={fi ? 'Liitä aseman hinta' : 'Attach station price'}
                        className={`inline-flex items-center justify-center w-11 h-11 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                          stationPickerOpen
                            ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-text)]'
                            : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--accent-text)]'
                        }`}
                      >
                        <GasPump size={18} weight="duotone" />
                      </button>
                    )}

                    <span className="font-telemetry text-xs text-[var(--text-muted)] pl-1 shrink-0">
                      {draft.length}/{CHAT_MAX_LENGTH}
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={!draft.trim()}
                    className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] disabled:opacity-45 disabled:cursor-default transition-colors cursor-pointer shrink-0"
                  >
                    <PaperPlaneRight size={15} weight="bold" />
                    <span>{fi ? 'Lähetä' : 'Send'}</span>
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>

      {/* First-visit Community Rules Native Modal Dialog */}
      <dialog
        ref={rulesDialogRef}
        onCancel={(e) => e.preventDefault()}
        aria-labelledby="bt-lounge-rules-title"
        className="bt-dialog max-w-sm w-[calc(100%-2rem)]"
      >
        {!rulesAccepted && (
          <div className="p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary-soft)] flex items-center justify-center shrink-0">
                <ShieldCheck size={22} weight="duotone" className="text-[var(--accent-text)]" />
              </div>
              <div className="min-w-0">
                <h3 id="bt-lounge-rules-title" className="text-base font-bold text-[var(--text-primary)]">
                  {fi ? 'Bensabaarin säännöt' : 'Driver Lounge Rules'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                  {fi
                    ? 'Pidetään live-chat mukavana ja asiallisena kaikille kuskeille.'
                    : 'Keep live chat welcoming and helpful for every driver.'}
                </p>
              </div>
            </div>

            <ul className="space-y-2 text-xs text-[var(--text-primary)] leading-relaxed bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-xl p-3.5">
              <li className="flex items-start gap-2">
                <span className="text-[var(--accent-text)] font-bold shrink-0">•</span>
                <span>
                  {fi
                    ? 'Keskity polttoaineen hintoihin, autoihin ja liikenteeseen.'
                    : 'Keep conversation focused on fuel prices, cars, and the road.'}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-[var(--accent-text)] font-bold shrink-0">•</span>
                <span>
                  {fi
                    ? 'Ei häirintää, rasismia, vihapuhetta tai loukkaavaa kieltä.'
                    : 'No harassment, racism, hate speech, or slurs.'}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-[var(--accent-text)] font-bold shrink-0">•</span>
                <span>
                  {fi
                    ? 'Ei politiikkaa, mainoslinkkejä tai roskapostia.'
                    : 'No politics, external links, or spam.'}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-[var(--accent-text)] font-bold shrink-0">•</span>
                <span>
                  {fi
                    ? 'Viestit poistuvat automaattisesti 48 tunnin kuluttua. Sääntöjen rikkominen johtaa jäähyyn.'
                    : 'Messages auto-expire after 48 hours. Breaking the rules results in a mute.'}
                </span>
              </li>
            </ul>

            <label
              className={`flex items-center gap-3 min-h-[48px] px-3 py-2.5 rounded-xl border transition-colors cursor-pointer select-none ${
                rulesChecked
                  ? 'bg-[var(--accent-primary-faint)] border-[var(--accent-primary)]'
                  : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border-[var(--border-subtle)]'
              }`}
            >
              <input
                type="checkbox"
                checked={rulesChecked}
                onChange={(e) => setRulesChecked(e.target.checked)}
                className="sr-only peer"
              />
              <span
                aria-hidden="true"
                className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent-primary)] ${
                  rulesChecked
                    ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--on-accent)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-strong)] text-transparent'
                }`}
              >
                <Check size={13} weight="bold" />
              </span>
              <span className="text-xs font-semibold text-[var(--text-primary)] leading-snug">
                {fi
                  ? 'Ymmärrän säännöt ja sitoudun noudattamaan niitä'
                  : 'I understand the rules and agree to follow them'}
              </span>
            </label>

            <button
              type="button"
              disabled={!rulesChecked}
              onClick={handleAcceptRules}
              className="w-full min-h-[44px] px-4 rounded-xl text-sm font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {fi ? 'Hyväksy ja siirry chattiin' : 'Accept and enter chat'}
            </button>
          </div>
        )}
      </dialog>
    </div>
  );
};
