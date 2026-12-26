import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowClockwise,
  CaretRight,
  ChatCircleDots,
  Check,
  Clock,
  Crown,
  Flag,
  GasPump,
  PaperPlaneRight,
  PauseCircle,
  PlayCircle,
  Prohibit,
  ShieldCheck,
  ShieldStar,
  Trash,
  Trophy,
  UserMinus,
  UserPlus,
  X,
} from '@phosphor-icons/react';
import { FUEL_LABELS, type DriverAccount, type EvaluatedStation, type FuelType } from '../types/fuel';
import { leagueTier } from '../engine/gamification';
import { getCleanStationTitle } from '../engine/stationDisplay';
import {
  CHAT_EMOJIS,
  CHAT_MAX_LENGTH,
  describeChatError,
  formatChatTime,
  formatMuteRemaining,
  isChatMuted,
  sanitizeChatDraft,
  type ChatEmoji,
  type ChatFeedState,
  type ChatMessage,
  type ChatModerationRoster,
  type ChatStationAttachment,
} from '../engine/chat';
import { formatPriceNum, type Language } from '../i18n/translations';
import {
  adminModerateChat,
  deleteOwnChatMessage,
  fetchChatFeed,
  fetchChatModerationRoster,
  leaveChatPresence,
  postChatMessage,
  reportChatMessage,
  toggleChatReaction,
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
  onSignIn: () => void;
  onNotify?: (fiText: string, enText: string) => void;
}

const POLL_MS = 8_000;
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
  onSignIn,
  onNotify,
}) => {
  const fi = lang === 'fi';
  const sessionIdRef = useRef<string>(createSessionId());
  const listRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastNewestIdRef = useRef<number | null>(null);
  const forceScrollRef = useRef<boolean>(true);

  const [rulesAccepted, setRulesAccepted] = useState<boolean>(() => readRulesAccepted());
  const [rulesChecked, setRulesChecked] = useState<boolean>(false);
  const [feed, setFeed] = useState<ChatFeedState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [attached, setAttached] = useState<ChatStationAttachment | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);
  const [openModMsgId, setOpenModMsgId] = useState<number | null>(null);
  const [staffPanelOpen, setStaffPanelOpen] = useState(false);
  const [roster, setRoster] = useState<ChatModerationRoster | null>(null);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [targetHandleInput, setTargetHandleInput] = useState('');
  const [staffFeedback, setStaffFeedback] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<number>>(() => new Set());
  const mountedRef = useRef(true);

  const loadFeed = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const res = await fetchChatFeed(50, sessionIdRef.current);
    if (!mountedRef.current) return;
    if (res.ok) {
      setFeed((prev) => {
        const pending = prev ? prev.messages.filter((m) => m.id < 0) : [];
        return {
          ...res.feed,
          messages: pending.length > 0 ? [...res.feed.messages, ...pending] : res.feed.messages,
        };
      });
      setLoadError(null);
    } else if (!silent) {
      setLoadError(describeChatError(res.error, lang));
    }
    setLoading(false);
  }, [lang]);

  const loadRoster = useCallback(async () => {
    setRosterLoading(true);
    const res = await fetchChatModerationRoster();
    if (!mountedRef.current) return;
    setRosterLoading(false);
    if (res.ok) {
      setRoster(res.roster);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const sid = sessionIdRef.current;
    void loadFeed(false);

    const tick = () => {
      if (document.visibilityState === 'visible') {
        void loadFeed(true);
      }
    };
    const timer = window.setInterval(tick, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadFeed(true);
    };
    const onPageHide = () => {
      void leaveChatPresence(sid);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', onPageHide);
      void leaveChatPresence(sid);
    };
  }, [loadFeed, account?.id]);

  useEffect(() => {
    if (staffPanelOpen && feed?.isAdmin) {
      void loadRoster();
    }
  }, [staffPanelOpen, feed?.isAdmin, loadRoster]);

  // Closest priced station for 1-tap price card attachment
  const closestPriced = useMemo<ChatStationAttachment | null>(() => {
    const hit = nearbyEvaluated.find(
      (e) => e.hasPrice && e.priceEntry && Number.isFinite(e.priceEntry.price)
    );
    if (!hit || !hit.priceEntry) return null;
    return {
      stationId: hit.station.id,
      stationName: getCleanStationTitle(hit.station),
      stationPrice: hit.priceEntry.price,
      fuelType,
    };
  }, [nearbyEvaluated, fuelType]);

  // Top-to-bottom chronological order: oldest at top, newest at bottom
  const sortedMessages = useMemo(() => {
    if (!feed) return [];
    return [...feed.messages].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
    );
  }, [feed]);

  useEffect(() => {
    const newestId = sortedMessages.length > 0 ? sortedMessages[sortedMessages.length - 1].id : null;
    const prevId = lastNewestIdRef.current;
    lastNewestIdRef.current = newestId;
    if (newestId === null) return;

    const el = listRef.current;
    const nearBottom = el ? el.scrollHeight - el.scrollTop - el.clientHeight < 120 : true;
    if (forceScrollRef.current || (prevId !== newestId && nearBottom)) {
      forceScrollRef.current = false;
      bottomRef.current?.scrollIntoView({ behavior: prevId === null ? 'auto' : 'smooth', block: 'end' });
    }
  }, [sortedMessages]);

  const myRole = feed?.myRole ?? 'user';
  const isOwner = myRole === 'owner';
  const isStaff = myRole === 'owner' || myRole === 'mod';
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

  const submitDraft = async () => {
    if (!canPost || sending || !account) return;
    const clean = sanitizeChatDraft(draft);
    if (!clean) {
      setSendError(describeChatError('empty', lang));
      return;
    }

    const tempId = -Date.now();
    const prevDraft = draft;
    const prevAttached = attached;
    const myExisting = feed?.messages.find((m) => m.isMine);
    const optimistic: ChatMessage = {
      id: tempId,
      handle: account.handle,
      avatarUrl: account.avatarDataUrl ?? myExisting?.avatarUrl ?? null,
      leagueId: myExisting?.leagueId ?? 1,
      finlandRank: myExisting?.finlandRank ?? null,
      chatRole: myRole,
      isAdmin: isStaff,
      isMine: true,
      body: clean,
      stationId: prevAttached?.stationId ?? null,
      stationName: prevAttached?.stationName ?? null,
      stationPrice: prevAttached?.stationPrice ?? null,
      fuelType: prevAttached?.fuelType ?? null,
      reactions: {},
      myReactions: [],
      createdAt: new Date().toISOString(),
    };

    setSending(true);
    setSendError(null);
    setDraft('');
    setAttached(null);
    forceScrollRef.current = true;
    setFeed((prev) =>
      prev ? { ...prev, messages: [...prev.messages, optimistic] } : prev
    );

    const res = await postChatMessage(clean, prevAttached);
    if (!mountedRef.current) return;
    setSending(false);

    if (!res.ok) {
      setFeed((prev) =>
        prev
          ? {
              ...prev,
              mutedUntil: res.mutedUntil ?? prev.mutedUntil,
              isBanned: res.error === 'chat_banned' ? true : prev.isBanned,
              messages: prev.messages.filter((m) => m.id !== tempId),
            }
          : prev
      );
      setDraft(prevDraft);
      setAttached(prevAttached);
      setSendError(describeChatError(res.error, lang, res.mutedUntil));
      return;
    }

    if (res.message) {
      const confirmed = res.message;
      setFeed((prev) => {
        if (!prev) return prev;
        const withoutDupes = prev.messages.filter((m) => m.id !== confirmed.id);
        return {
          ...prev,
          messages: withoutDupes.map((m) => (m.id === tempId ? confirmed : m)),
        };
      });
    } else {
      setFeed((prev) =>
        prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== tempId) } : prev
      );
      void loadFeed(true);
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    void submitDraft();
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
          return { ...m, reactions: nextReactions, myReactions: nextMine };
        }),
      };
    });
    const res = await toggleChatReaction(msg.id, emoji);
    if (!res.ok) {
      void loadFeed(true);
    }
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
        prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== opts.messageId) } : prev
      );
      onNotify?.('Viesti poistettu.', 'Message deleted.');
    } else if (action === 'mute_user') {
      const hrs = opts?.hours ?? 24;
      setFeed((prev) =>
        prev
          ? { ...prev, messages: prev.messages.filter((m) => m.handle.toLowerCase() !== handle.toLowerCase()) }
          : prev
      );
      onNotify?.(`${handle} jäähyllä ${hrs} t.`, `${handle} muted for ${hrs}h.`);
    } else if (action === 'unmute_user') {
      onNotify?.(`${handle} jäähy poistettu.`, `${handle} unmuted.`);
    } else if (action === 'ban_user') {
      setFeed((prev) =>
        prev
          ? { ...prev, messages: prev.messages.filter((m) => m.handle.toLowerCase() !== handle.toLowerCase()) }
          : prev
      );
      onNotify?.(`${handle} estetty Bensabaarista.`, `${handle} banned from Lounge.`);
    } else if (action === 'unban_user') {
      onNotify?.(`${handle} esto poistettu.`, `${handle} unbanned.`);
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
      onNotify?.(`${handle} MOD-oikeudet poistettu.`, `${handle} removed from Moderators.`);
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

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      {/* Top Bar: Mobile switcher + compact chat header */}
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
                  title={fi ? 'Ylläpito, moderaattorit & estot' : 'Staff, moderators & bans'}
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

        {/* Expandable Staff / Moderation Drawer (Owner & Mods only) */}
        {isStaff && staffPanelOpen && (
          <div className="px-4 pb-3.5 pt-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] space-y-3 max-h-[52vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                {isOwner
                  ? fi
                    ? 'Omistajan hallintapaneeli'
                    : 'Owner Admin Panel'
                  : fi
                  ? 'Moderaattorin työkalut'
                  : 'Moderator Panel'}
              </span>
              <button
                type="button"
                onClick={() => setStaffPanelOpen(false)}
                aria-label={fi ? 'Sulje hallintapaneeli' : 'Close panel'}
                className="inline-flex items-center justify-center w-10 h-10 -my-2 -mr-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={16} weight="bold" />
              </button>
            </div>

            {/* Quick Action by Handle */}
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
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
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
                  <span>{fi ? 'Jäähy 24t' : 'Mute 24h'}</span>
                </button>
                <button
                  type="button"
                  disabled={adminBusy || !targetHandleInput.trim()}
                  onClick={() => void runModAction('ban_user', { targetHandle: targetHandleInput })}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--signal-danger-bg)] text-[var(--signal-danger)] border border-[var(--signal-danger-border)] disabled:opacity-40 cursor-pointer"
                >
                  <Prohibit size={14} weight="bold" />
                  <span>{fi ? 'Estä (Ban)' : 'Ban'}</span>
                </button>
              </div>
              {staffFeedback && (
                <p role="alert" className="text-xs text-[var(--signal-danger)] font-medium">
                  {staffFeedback}
                </p>
              )}
            </div>

            {/* Staff Roster */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">
                {fi ? 'Ylläpito & moderaattorit' : 'Owner & Moderators'}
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

            {/* Restricted (Banned / Muted) Users */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">
                {fi ? 'Estetyt & jäähyllä' : 'Banned & Muted'}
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
          </div>
        )}
      </div>

      {/* Scrollable Message Stream (oldest at top -> newest at bottom) */}
      <div
        ref={listRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-2.5"
        aria-label={fi ? 'Keskusteluviestit' : 'Lounge messages'}
      >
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
          sortedMessages.map((msg) => {
            const tier = leagueTier(msg.leagueId);
            const isReported = reportedIds.has(msg.id);
            const isPending = msg.id < 0;
            const canModThis = !isPending && !msg.isMine && canModerateTarget(msg.chatRole);
            const modMenuOpen = openModMsgId === msg.id;

            return (
              <article
                key={msg.id}
                className={`p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2 transition-opacity ${
                  isPending ? 'opacity-70' : ''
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

                  <span className="font-telemetry text-xs text-[var(--text-muted)] shrink-0">
                    {isPending ? (fi ? 'Lähetetään...' : 'Sending...') : formatChatTime(msg.createdAt, lang)}
                  </span>
                </div>

                {/* Message text */}
                <p className="text-sm text-[var(--text-primary)] leading-relaxed break-words whitespace-pre-wrap">
                  {msg.body}
                </p>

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
                          {FUEL_LABELS[msg.fuelType].short}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 font-telemetry text-xs font-extrabold text-[var(--accent-text)] shrink-0">
                      <span>{formatPriceNum(msg.stationPrice, lang)} €/L</span>
                      {onSelectStation && <CaretRight size={13} />}
                    </span>
                  </button>
                )}

                {/* Reactions + Moderation actions */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                  <div className="flex items-center gap-1">
                    {CHAT_EMOJIS.map((emoji) => {
                      const count = msg.reactions[emoji] ?? 0;
                      const active = msg.myReactions.includes(emoji);
                      return (
                        <button
                          key={emoji}
                          type="button"
                          disabled={isPending}
                          onClick={() => void handleToggleReaction(msg, emoji)}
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
                    {msg.isMine ? (
                      <button
                        type="button"
                        disabled={isPending || busyId === msg.id}
                        onClick={() => void handleDeleteOwn(msg)}
                        aria-label={fi ? 'Poista viesti' : 'Delete message'}
                        className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 rounded-lg text-xs text-[var(--text-muted)] hover:text-[var(--signal-danger)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                      >
                        <Trash size={15} weight="bold" />
                      </button>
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

                {/* Inline per-message Moderation Strip (Mute 1h/24h/7d, Ban, Promote/Demote Mod) */}
                {canModThis && modMenuOpen && (
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => void runModAction('mute_user', { targetHandle: msg.handle, hours: 1 })}
                      className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-semibold bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-[var(--signal-warn)] cursor-pointer"
                    >
                      <Clock size={13} weight="bold" />
                      <span>{fi ? 'Jäähy 1t' : 'Mute 1h'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => void runModAction('mute_user', { targetHandle: msg.handle, hours: 24 })}
                      className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-semibold bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-[var(--signal-warn)] cursor-pointer"
                    >
                      <Clock size={13} weight="bold" />
                      <span>{fi ? 'Jäähy 24t' : 'Mute 24h'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => void runModAction('mute_user', { targetHandle: msg.handle, hours: 168 })}
                      className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-semibold bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-[var(--signal-warn)] cursor-pointer"
                    >
                      <Clock size={13} weight="bold" />
                      <span>{fi ? 'Jäähy 7pv' : 'Mute 7d'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => void runModAction('ban_user', { targetHandle: msg.handle })}
                      className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-bold bg-[var(--signal-danger-bg)] border border-[var(--signal-danger-border)] text-[var(--signal-danger)] cursor-pointer"
                    >
                      <Prohibit size={13} weight="bold" />
                      <span>{fi ? 'Estä (Ban)' : 'Ban'}</span>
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
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Bottom-Docked Composer */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
        {feed && !feed.chatEnabled && !isStaff ? (
          <div className="px-3 py-2.5 rounded-xl bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-xs font-medium text-[var(--signal-warn)]">
            {fi
              ? 'Bensabaari on tilapäisesti tauolla. Palaa pian!'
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
          <form onSubmit={handleSend} className="space-y-2">
            {attached && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--accent-primary-faint)] border border-[var(--accent-primary)] text-xs">
                <div className="flex items-center gap-1.5 min-w-0">
                  <GasPump size={15} weight="duotone" className="text-[var(--accent-text)] shrink-0" />
                  <span className="font-semibold text-[var(--text-primary)] truncate">
                    {attached.stationName}
                  </span>
                  <span className="font-telemetry font-bold text-[var(--accent-text)] shrink-0">
                    {FUEL_LABELS[attached.fuelType].short} {formatPriceNum(attached.stationPrice, lang)} €/L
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

            <label htmlFor="bt-lounge-input" className="sr-only">
              {fi ? 'Kirjoita viesti Bensabaariin' : 'Write a message to the Driver Lounge'}
            </label>
            <textarea
              id="bt-lounge-input"
              rows={2}
              maxLength={CHAT_MAX_LENGTH}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (sendError) setSendError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void submitDraft();
                }
              }}
              placeholder={fi ? 'Kirjoita viesti...' : 'Say something...'}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)] resize-none"
            />

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {closestPriced && !attached && (
                  <button
                    type="button"
                    onClick={() => setAttached(closestPriced)}
                    className="inline-flex items-center gap-1.5 px-2.5 min-h-[44px] rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors truncate"
                  >
                    <GasPump size={14} weight="duotone" className="text-[var(--accent-text)] shrink-0" />
                    <span className="truncate">
                      {fi ? 'Liitä lähin hinta' : 'Attach nearby'}
                    </span>
                  </button>
                )}
                <span className="font-telemetry text-xs text-[var(--text-muted)] shrink-0">
                  {draft.length}/{CHAT_MAX_LENGTH}
                </span>
              </div>

              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] disabled:opacity-45 disabled:cursor-default transition-colors cursor-pointer shrink-0"
              >
                <PaperPlaneRight size={15} weight="bold" />
                <span>{sending ? (fi ? 'Lähetetään...' : 'Sending...') : fi ? 'Lähetä' : 'Send'}</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* First-visit Community Rules Popup (YouTube Live Chat style) */}
      {!rulesAccepted && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bt-lounge-rules-title"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)] p-5 space-y-4">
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
                    ? 'Viestit poistuvat automaattisesti 48 t jälkeen. Sääntöjen rikkominen johtaa jäähyyn.'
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
                className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent-primary)] ${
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
        </div>
      )}
    </div>
  );
};
