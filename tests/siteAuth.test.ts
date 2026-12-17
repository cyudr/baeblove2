import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IncomingMessage } from 'node:http';
import { checkSiteAccess, checkSitePassword, isSitePassword, issueSiteToken } from '../api/_siteAuth.ts';

const req = (headers: Record<string, string>) => ({ headers, url: '/api/x' }) as unknown as IncomingMessage;

describe('site password and token (api/_siteAuth.ts)', () => {
  beforeEach(() => {
    vi.stubEnv('bae_Key', 'test-password-one');
    vi.stubEnv('bae_Key_Admin', 'test-password-two');
    vi.stubEnv('baepass_Key', '1');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('accepts each configured password and nothing else', () => {
    expect(isSitePassword('test-password-one')).toBe(true);
    expect(isSitePassword('test-password-two')).toBe(true);
    expect(isSitePassword('test-password')).toBe(false);
    expect(isSitePassword('')).toBe(false);
  });

  it('issues a token that is accepted in place of the password', () => {
    const issued = issueSiteToken();
    expect(issued).not.toBeNull();
    expect(checkSitePassword(req({ 'x-site-password': issued!.token })).ok).toBe(true);
  });

  it('rejects a changed, forged or expired token', () => {
    const issued = issueSiteToken()!;
    const [prefix, expires, signature] = issued.token.split('.');
    expect(checkSitePassword(req({ 'x-site-password': `${prefix}.${Number(expires) + 1}.${signature}` })).ok).toBe(false);
    expect(checkSitePassword(req({ 'x-site-password': `${prefix}.${expires}.AAAA` })).ok).toBe(false);
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 31 * 86_400_000);
    expect(checkSitePassword(req({ 'x-site-password': issued.token })).ok).toBe(false);
  });

  it('ends old tokens when a password changes', () => {
    const issued = issueSiteToken()!;
    vi.stubEnv('bae_Key', 'a-new-password');
    expect(checkSitePassword(req({ 'x-site-password': issued.token })).ok).toBe(false);
  });

  it('lets everyone through only when the site has no gate', async () => {
    expect((await checkSiteAccess(req({}))).ok).toBe(false);
    vi.stubEnv('baepass_Key', '0');
    expect((await checkSiteAccess(req({}))).ok).toBe(true);
  });
});
