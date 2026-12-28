import {
  CHAT_EMOJIS,
  type ChatEmoji,
  type ChatFeedState,
  type ChatMessage,
  type ChatModerationRoster,
  type ChatPinnedMessage,
  type ChatPoll,
  type ChatPollDraft,
  type ChatReplyRef,
  type ChatRole,
  type ChatStationAttachment,
  type ClientErrorRow,
} from '../engine/chat';
import type { FuelType } from '../types/fuel';
import { supabase } from './supabaseClient';

export type ChatServerAnswer<T = Record<string, never>> =
  | ({ ok: true } & T)
  | { ok: false; error: string; mutedUntil?: string | null };

const ALLOWED_FUELS = new Set<FuelType>(['95E10', '98E5', 'diesel', 'RE85', 'HVO', 'CNG', 'LPO', 'EV']);
const ALLOWED_EMOJIS = new Set<string>(CHAT_EMOJIS);

function db() {
  if (!supabase) throw new Error('No backend configured');
  return supabase;
}

function ownAvatar(url: string | null | undefined): string | null {
  if (!url || !supabase) return null;
  const folder = supabase.storage.from('avatars').getPublicUrl('').data.publicUrl;
  return url.startsWith(folder) || url.startsWith('data:image/') ? url : null;
}

function normalizeRole(val: unknown, fallbackAdmin?: unknown): ChatRole {
  if (val === 'owner' || val === 'mod' || val === 'user') return val;
  return fallbackAdmin ? 'owner' : 'user';
}

function normalizeMessage(raw: Record<string, unknown>): ChatMessage {
  const rawReactions = (raw.reactions && typeof raw.reactions === 'object'
    ? raw.reactions
    : {}) as Record<string, unknown>;
  const reactions: Partial<Record<ChatEmoji, number>> = {};
  for (const [k, v] of Object.entries(rawReactions)) {
    if (ALLOWED_EMOJIS.has(k) && typeof v === 'number' && v > 0) {
      reactions[k as ChatEmoji] = v;
    }
  }
  const rawReactionUsers = (raw.reactionUsers && typeof raw.reactionUsers === 'object'
    ? raw.reactionUsers
    : {}) as Record<string, unknown>;
  const reactionUsers: Partial<Record<ChatEmoji, string[]>> = {};
  for (const [k, v] of Object.entries(rawReactionUsers)) {
    if (ALLOWED_EMOJIS.has(k) && Array.isArray(v)) {
      reactionUsers[k as ChatEmoji] = v.map((u) => String(u)).filter(Boolean);
    }
  }
  const myReactions = Array.isArray(raw.myReactions)
    ? (raw.myReactions.filter((e): e is ChatEmoji => typeof e === 'string' && ALLOWED_EMOJIS.has(e)))
    : [];
  const fuel = typeof raw.fuelType === 'string' && ALLOWED_FUELS.has(raw.fuelType as FuelType)
    ? (raw.fuelType as FuelType)
    : null;
  const rawReply = raw.replyTo && typeof raw.replyTo === 'object'
    ? (raw.replyTo as Record<string, unknown>)
    : null;
  const replyTo: ChatReplyRef | null =
    rawReply && typeof rawReply.id === 'number' && typeof rawReply.body === 'string'
      ? {
          id: rawReply.id,
          handle: String(rawReply.handle ?? 'Driver'),
          body: rawReply.body,
        }
      : null;
  const rawPoll = raw.poll && typeof raw.poll === 'object'
    ? (raw.poll as Record<string, unknown>)
    : null;
  const poll: ChatPoll | null =
    rawPoll && typeof rawPoll.question === 'string' && Array.isArray(rawPoll.options)
      ? {
          question: rawPoll.question,
          options: rawPoll.options.map((o) => String(o)),
          counts:
            rawPoll.counts && typeof rawPoll.counts === 'object'
              ? Object.fromEntries(
                  Object.entries(rawPoll.counts as Record<string, unknown>).map(([k, v]) => [
                    k,
                    Number(v ?? 0),
                  ])
                )
              : {},
          myVote: typeof rawPoll.myVote === 'number' ? rawPoll.myVote : null,
        }
      : null;
  const chatRole = normalizeRole(raw.chatRole, raw.isAdmin);
  return {
    id: Number(raw.id ?? 0),
    handle: String(raw.handle ?? 'Driver'),
    avatarUrl: ownAvatar(typeof raw.avatarUrl === 'string' ? raw.avatarUrl : null),
    leagueId: Number(raw.leagueId ?? 1),
    finlandRank: typeof raw.finlandRank === 'number' ? raw.finlandRank : null,
    chatRole,
    isAdmin: chatRole === 'owner' || chatRole === 'mod',
    isMine: Boolean(raw.isMine),
    body: String(raw.body ?? ''),
    stationId: typeof raw.stationId === 'string' ? raw.stationId : null,
    stationName: typeof raw.stationName === 'string' ? raw.stationName : null,
    stationPrice: typeof raw.stationPrice === 'number' ? raw.stationPrice : null,
    fuelType: fuel,
    replyTo,
    poll,
    reactions,
    reactionUsers,
    myReactions,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

export async function fetchChatFeed(
  limit = 50,
  sessionId?: string | null
): Promise<ChatServerAnswer<{ feed: ChatFeedState }>> {
  if (!supabase) return { ok: false, error: 'no_answer' };
  const { data, error, status } = await supabase.rpc('list_chat_messages', {
    p_limit: limit,
    p_session_id: sessionId ?? null,
  });
  if (error) {
    if (status === 0) return { ok: false, error: 'no_answer' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as Record<string, unknown> | null;
  if (!ans?.ok) return { ok: false, error: String(ans?.error ?? 'server_error') };
  const list = Array.isArray(ans.messages)
    ? (ans.messages as Record<string, unknown>[]).map(normalizeMessage)
    : [];
  const myRole = normalizeRole(ans.myRole, ans.isAdmin);
  const rawPinned =
    ans.pinnedMessage && typeof ans.pinnedMessage === 'object'
      ? (ans.pinnedMessage as Record<string, unknown>)
      : null;
  const pinnedMessage: ChatPinnedMessage | null =
    rawPinned && typeof rawPinned.id === 'number' && typeof rawPinned.body === 'string'
      ? {
          id: rawPinned.id,
          handle: String(rawPinned.handle ?? 'Admin'),
          chatRole: normalizeRole(rawPinned.chatRole),
          body: rawPinned.body,
          createdAt:
            typeof rawPinned.createdAt === 'string' ? rawPinned.createdAt : new Date().toISOString(),
        }
      : null;
  const latestMessageId = Math.max(
    Number(ans.latestMessageId ?? 0),
    list.reduce((max, m) => (m.id > max ? m.id : max), 0)
  );
  return {
    ok: true,
    feed: {
      chatEnabled: ans.chatEnabled !== false,
      onlineCount: Math.max(0, Number(ans.onlineCount ?? 0)),
      myRole,
      isAdmin: myRole === 'owner' || myRole === 'mod',
      isBanned: Boolean(ans.isBanned),
      emailVerified: Boolean(ans.emailVerified),
      reportsCount: Number(ans.reportsCount ?? 0),
      mutedUntil: typeof ans.mutedUntil === 'string' ? ans.mutedUntil : null,
      pinnedMessage,
      latestMessageId,
      messages: list,
    },
  };
}

/** Lightweight check for the Lounge unread dot — reads the single public chat_settings row. */
export async function fetchLatestChatMessageId(): Promise<number | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('chat_settings')
      .select('last_message_id')
      .eq('id', 1)
      .maybeSingle();
    if (error || !data) return null;
    const id = Number((data as { last_message_id?: unknown }).last_message_id ?? 0);
    return Number.isFinite(id) ? id : 0;
  } catch {
    return null;
  }
}

/**
 * Subscribes to instant Realtime updates on the single `chat_settings` pulse row (zero PII).
 * Fires whenever any message, reaction, poll vote, pin, or pause happens.
 */
export function subscribeChatPulse(
  onPulse: (info: { latestMessageId: number }) => void
): () => void {
  if (!supabase) return () => {};
  try {
    const channel = supabase
      .channel(`bt-lounge-pulse-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'chat_settings', filter: 'id=eq.1' },
        (payload) => {
          const next = payload.new as { last_message_id?: unknown } | undefined;
          const latestMessageId = Number(next?.last_message_id ?? 0);
          onPulse({ latestMessageId: Number.isFinite(latestMessageId) ? latestMessageId : 0 });
        }
      )
      .subscribe();
    return () => {
      try {
        void supabase?.removeChannel(channel);
      } catch {
        // ignore teardown errors
      }
    };
  } catch {
    return () => {};
  }
}

export async function leaveChatPresence(sessionId: string): Promise<void> {
  if (!supabase || !sessionId) return;
  try {
    await supabase.rpc('leave_chat_presence', { p_session_id: sessionId });
  } catch {
    // Best-effort cleanup; server expires presence after 45s anyway
  }
}

export async function postChatMessage(
  body: string,
  attachment?: ChatStationAttachment | null,
  options?: {
    clientUid?: string;
    replyToId?: number | null;
    poll?: ChatPollDraft | null;
  }
): Promise<ChatServerAnswer<{ id: number; duplicate?: boolean; message?: ChatMessage }>> {
  const client = db();
  const { data: sess } = await client.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) return { ok: false, error: 'auth_required' };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, error: 'no_answer' };
  }

  let data: unknown;
  let error: unknown;
  try {
    const res = await client.functions.invoke('post-chat-message', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        body,
        stationId: attachment?.stationId ?? null,
        stationName: attachment?.stationName ?? null,
        stationPrice: attachment?.stationPrice ?? null,
        fuelType: attachment?.fuelType ?? null,
        clientUid: options?.clientUid ?? null,
        replyToId: options?.replyToId ?? null,
        pollQuestion: options?.poll?.question ?? null,
        pollOptions: options?.poll?.options ?? null,
      },
    });
    data = res.data;
    error = res.error;
  } catch {
    return { ok: false, error: 'no_answer' };
  }

  if (error) {
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') {
        const parsed = (await ctx.json()) as { error?: string; mutedUntil?: string };
        if (parsed?.error) {
          return { ok: false, error: parsed.error, mutedUntil: parsed.mutedUntil ?? null };
        }
      }
    } catch {
      // Fall through
    }
    const errName = (error as { name?: string }).name ?? '';
    if (errName === 'FunctionsFetchError' || errName === 'TypeError') {
      return { ok: false, error: 'no_answer' };
    }
    return { ok: false, error: 'server_error' };
  }

  const ans = data as {
    ok?: boolean;
    id?: number;
    duplicate?: boolean;
    message?: Record<string, unknown>;
    error?: string;
    mutedUntil?: string;
  } | null;
  if (!ans?.ok) {
    return { ok: false, error: ans?.error ?? 'server_error', mutedUntil: ans?.mutedUntil ?? null };
  }
  return {
    ok: true,
    id: Number(ans.id ?? 0),
    duplicate: Boolean(ans.duplicate),
    message: ans.message ? normalizeMessage(ans.message) : undefined,
  };
}

export async function voteChatPoll(
  messageId: number,
  optionIdx: number
): Promise<ChatServerAnswer<{ myVote: number | null }>> {
  const { data, error, status } = await db().rpc('vote_chat_poll', {
    p_message_id: messageId,
    p_option_idx: optionIdx,
  });
  if (error) {
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; myVote?: number | null; error?: string } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true, myVote: typeof ans.myVote === 'number' ? ans.myVote : null };
}

export async function fetchClientErrors(
  limit = 25
): Promise<ChatServerAnswer<{ errors: ClientErrorRow[] }>> {
  const { data, error, status } = await db().rpc('list_client_errors', { p_limit: limit });
  if (error) {
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; error?: string; errors?: ClientErrorRow[] } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true, errors: Array.isArray(ans.errors) ? ans.errors : [] };
}

export async function clearClientErrors(): Promise<ChatServerAnswer<object>> {
  const { data, error, status } = await db().rpc('clear_client_errors');
  if (error) {
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; error?: string } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true };
}

export async function toggleChatReaction(
  messageId: number,
  emoji: ChatEmoji
): Promise<ChatServerAnswer<{ added: boolean }>> {
  const { data, error, status } = await db().rpc('toggle_chat_reaction', {
    p_message_id: messageId,
    p_emoji: emoji,
  });
  if (error) {
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; added?: boolean; error?: string } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true, added: Boolean(ans.added) };
}

export async function reportChatMessage(
  messageId: number
): Promise<ChatServerAnswer<{ hidden: boolean }>> {
  const { data, error, status } = await db().rpc('report_chat_message', {
    p_message_id: messageId,
  });
  if (error) {
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; hidden?: boolean; error?: string } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true, hidden: Boolean(ans.hidden) };
}

export async function deleteOwnChatMessage(messageId: number): Promise<ChatServerAnswer<object>> {
  const { data, error, status } = await db().rpc('delete_own_chat_message', {
    p_message_id: messageId,
  });
  if (error) {
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; error?: string } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true };
}

export type ChatAdminAction =
  | 'delete_message'
  | 'pin_message'
  | 'unpin_message'
  | 'mute_user'
  | 'unmute_user'
  | 'ban_user'
  | 'unban_user'
  | 'promote_mod'
  | 'demote_mod'
  | 'pause_chat'
  | 'resume_chat';

export async function adminModerateChat(
  action: ChatAdminAction,
  options?: { messageId?: number; targetHandle?: string; hours?: number }
): Promise<ChatServerAnswer<{ handle?: string }>> {
  const { data, error, status } = await db().rpc('admin_moderate_chat', {
    p_action: action,
    p_message_id: options?.messageId ?? null,
    p_target_handle: options?.targetHandle?.replace(/^@+/, '').trim() ?? null,
    p_hours: options?.hours ?? 24,
  });
  if (error) {
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; handle?: string; error?: string } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true, handle: ans.handle };
}

export async function fetchChatModerationRoster(): Promise<
  ChatServerAnswer<{ roster: ChatModerationRoster }>
> {
  const { data, error, status } = await db().rpc('list_chat_moderation_roster');
  if (error) {
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as {
    ok?: boolean;
    error?: string;
    myRole?: string;
    staff?: Array<{ handle?: string; role?: string }>;
    restricted?: Array<{ handle?: string; banned?: boolean; mutedUntil?: string | null }>;
  } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return {
    ok: true,
    roster: {
      myRole: normalizeRole(ans.myRole, true),
      staff: Array.isArray(ans.staff)
        ? ans.staff.map((s) => ({
            handle: String(s.handle ?? ''),
            role: normalizeRole(s.role),
          }))
        : [],
      restricted: Array.isArray(ans.restricted)
        ? ans.restricted.map((r) => ({
            handle: String(r.handle ?? ''),
            banned: Boolean(r.banned),
            mutedUntil: typeof r.mutedUntil === 'string' ? r.mutedUntil : null,
          }))
        : [],
    },
  };
}
