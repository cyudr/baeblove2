/**
 * Ask Gemini conversations in the `ai_messages` table (one row per message), so a chat is
 * still there after the pop-up closes and on other devices. If the table is missing the chat
 * simply behaves as before (kept until the pop-up closes).
 */
import { APP_CONFIG } from '../appConfig';
import { supabase } from './supabase';

const TABLE = APP_CONFIG.storage.tables.aiMessages;
let unavailable = false;

export interface SavedChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
}

function noteError(error: { code?: string | null; message?: string } | null) {
  if (!error) return;
  if (error.code === 'PGRST205' || error.code === '42P01' || /could not find the table|does not exist/i.test(error.message ?? '')) {
    unavailable = true;
  }
}

export const newConversationId = () => `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** The most recent conversation of a profile, oldest message first; null when there is none. */
export async function loadLastConversation(
  profileId: number | null
): Promise<{ conversationId: string; messages: SavedChatMessage[] } | null> {
  if (!supabase || unavailable) return null;
  try {
    let latest = supabase.from(TABLE).select('conversation_id').order('id', { ascending: false }).limit(1);
    latest = profileId === null ? latest.is('profile_id', null) : latest.eq('profile_id', profileId);
    const first = await latest;
    noteError(first.error);
    const conversationId = (first.data?.[0] as { conversation_id?: string } | undefined)?.conversation_id;
    if (first.error || !conversationId) return null;
    const { data, error } = await supabase
      .from(TABLE)
      .select('id, role, content')
      .eq('conversation_id', conversationId)
      .order('id', { ascending: true })
      .limit(APP_CONFIG.ai.savedChatMaxMessages);
    noteError(error);
    if (error || !data) return null;
    const messages = (data as Array<{ id: number; role: string; content: string | null }>)
      .filter((r) => (r.role === 'user' || r.role === 'model') && r.content)
      .map((r) => ({ id: `saved-${r.id}`, role: r.role as 'user' | 'model', text: String(r.content) }));
    return messages.length > 0 ? { conversationId, messages } : null;
  } catch {
    return null;
  }
}

/** Saves one message. Never throws: the chat itself must not depend on it. */
export async function saveChatMessage(
  profileId: number | null,
  conversationId: string,
  role: 'user' | 'model',
  text: string
): Promise<void> {
  if (!supabase || unavailable) return;
  try {
    const { error } = await supabase
      .from(TABLE)
      .insert({ profile_id: profileId, conversation_id: conversationId, role, content: text });
    noteError(error);
  } catch {
    /* not saved; the chat carries on */
  }
}
