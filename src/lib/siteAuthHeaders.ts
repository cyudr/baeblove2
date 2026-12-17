import { getSiteToken } from '../utils/authConfig';
import { supabase } from './supabase';

/**
 * Headers that prove to our own server routes (photos, push) that this device may use them:
 * the token from /api/login when the site password was entered, otherwise the email sign-in
 * session. Empty when the site has no gate.
 */
export async function siteAuthHeaders(): Promise<Record<string, string>> {
  const token = getSiteToken();
  if (token) return { 'x-site-password': token };
  try {
    const session = (await supabase?.auth.getSession())?.data.session;
    if (session?.access_token) return { Authorization: `Bearer ${session.access_token}` };
  } catch {
    // No session: the server decides.
  }
  return {};
}
