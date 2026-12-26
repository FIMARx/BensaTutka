import {
  CHAT_EMOJIS,
  type ChatEmoji,
  type ChatFeedState,
  type ChatMessage,
  type ChatStationAttachment,
} from '../engine/chat';
import type { FuelType } from '../types/fuel';
import { supabase } from './supabaseClient';

export type ChatServerAnswer<T = Record<string, never>> =
  | ({ ok: true } & T)
  | { ok: false; error: string; mutedUntil?: string | null };

const ALLOWED_FUELS = new Set<FuelType>(['95E10', '98E5', 'diesel', 'RE85']);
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
  const myReactions = Array.isArray(raw.myReactions)
    ? (raw.myReactions.filter((e): e is ChatEmoji => typeof e === 'string' && ALLOWED_EMOJIS.has(e)))
    : [];
  const fuel = typeof raw.fuelType === 'string' && ALLOWED_FUELS.has(raw.fuelType as FuelType)
    ? (raw.fuelType as FuelType)
    : null;
  return {
    id: Number(raw.id ?? 0),
    handle: String(raw.handle ?? 'Driver'),
    avatarUrl: ownAvatar(typeof raw.avatarUrl === 'string' ? raw.avatarUrl : null),
    leagueId: Number(raw.leagueId ?? 1),
    finlandRank: typeof raw.finlandRank === 'number' ? raw.finlandRank : null,
    isAdmin: Boolean(raw.isAdmin),
    isMine: Boolean(raw.isMine),
    body: String(raw.body ?? ''),
    stationId: typeof raw.stationId === 'string' ? raw.stationId : null,
    stationName: typeof raw.stationName === 'string' ? raw.stationName : null,
    stationPrice: typeof raw.stationPrice === 'number' ? raw.stationPrice : null,
    fuelType: fuel,
    reactions,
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
  return {
    ok: true,
    feed: {
      chatEnabled: ans.chatEnabled !== false,
      onlineCount: Math.max(0, Number(ans.onlineCount ?? 0)),
      isAdmin: Boolean(ans.isAdmin),
      emailVerified: Boolean(ans.emailVerified),
      reportsCount: Number(ans.reportsCount ?? 0),
      mutedUntil: typeof ans.mutedUntil === 'string' ? ans.mutedUntil : null,
      messages: list,
    },
  };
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
  attachment?: ChatStationAttachment | null
): Promise<ChatServerAnswer<{ id: number; message?: ChatMessage }>> {
  const client = db();
  const { data: sess } = await client.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) return { ok: false, error: 'auth_required' };

  const { data, error } = await client.functions.invoke('post-chat-message', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: {
      body,
      stationId: attachment?.stationId ?? null,
      stationName: attachment?.stationName ?? null,
      stationPrice: attachment?.stationPrice ?? null,
      fuelType: attachment?.fuelType ?? null,
    },
  });

  if (error) {
    // Parse structured moderation JSON from non-2xx Edge Function responses
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') {
        const parsed = (await ctx.json()) as { error?: string; mutedUntil?: string };
        if (parsed?.error) {
          return { ok: false, error: parsed.error, mutedUntil: parsed.mutedUntil ?? null };
        }
      }
    } catch {
      // Fall through to generic error
    }
    return { ok: false, error: 'server_error' };
  }

  const ans = data as {
    ok?: boolean;
    id?: number;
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
    message: ans.message ? normalizeMessage(ans.message) : undefined,
  };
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
  | 'mute_user'
  | 'unmute_user'
  | 'pause_chat'
  | 'resume_chat';

export async function adminModerateChat(
  action: ChatAdminAction,
  options?: { messageId?: number; targetHandle?: string; hours?: number }
): Promise<ChatServerAnswer<object>> {
  const { data, error, status } = await db().rpc('admin_moderate_chat', {
    p_action: action,
    p_message_id: options?.messageId ?? null,
    p_target_handle: options?.targetHandle ?? null,
    p_hours: options?.hours ?? 24,
  });
  if (error) {
    if (status === 401) return { ok: false, error: 'auth_required' };
    return { ok: false, error: 'server_error' };
  }
  const ans = data as { ok?: boolean; error?: string } | null;
  if (!ans?.ok) return { ok: false, error: ans?.error ?? 'server_error' };
  return { ok: true };
}
