import { resolve } from 'node:path';

function integer(env, name, value, min, max) {
  const raw = env[name] ?? String(value);
  const n = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(n) || n < min || n > max) {
    throw new Error('Invalid ' + name);
  }
  return n;
}

export function config(env = process.env) {
  const mode = env.SOURCE_MODE ?? 'fixture';
  if (!['fixture', 'mock-http'].includes(mode)) throw new Error('Unsupported SOURCE_MODE');
  const base = new URL(env.MOCK_SOURCE_URL ?? 'http://127.0.0.1:4180/');
  if (base.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(base.hostname) ||
      base.username || base.password || base.search || base.hash || base.pathname !== '/') {
    throw new Error('MOCK_SOURCE_URL must be a loopback HTTP origin');
  }
  const cookie = env.COOKIE_SECURE ?? 'false';
  if (!['true','false'].includes(cookie)) throw new Error('Invalid COOKIE_SECURE');
  return {
    mode, base, port: integer(env,'PORT',4173,1,65535), host: env.HOST ?? '127.0.0.1',
    interval: integer(env,'REPLAY_INTERVAL_MS',320,5,5000),
    limit: integer(env,'MAX_STREAMS',64,1,500), secureCookie:cookie === 'true',
    db: resolve(env.STATE_DIR ?? './var', 'reviews.sqlite')
  };
}
