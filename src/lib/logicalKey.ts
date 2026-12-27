/**
 * Deterministic positive 52-bit safe integer hash for mapping logical string keys
 * (e.g. "profile:profile-123") onto Postgres `int8` primary keys without precision loss in JS.
 */
export function logicalKeyToInt8(logicalKey: string): number {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < logicalKey.length; i++) {
    const ch = logicalKey.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const high = (h1 >>> 0) & 0x000fffff; // 20 bits
  const low = h2 >>> 0; // 32 bits
  const combined = high * 4294967296 + low; // 52 bits (< Number.MAX_SAFE_INTEGER)
  return combined === 0 ? 1 : combined;
}
