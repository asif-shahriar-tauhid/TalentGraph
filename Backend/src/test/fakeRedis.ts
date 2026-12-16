import { redisClient } from "../app/lib/redis";

/** Replaces the shared redis client's commands with an in-memory implementation (no TTL clock). */
export const installFakeRedis = () => {
  const strings = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  const ttls = new Map<string, number>();

  const delKeys = (keys: string | string[]) => {
    let n = 0;
    for (const k of Array.isArray(keys) ? keys : [keys]) {
      n += Number(strings.delete(k)) + Number(sets.delete(k));
      ttls.delete(k);
    }
    return n;
  };

  const fake = {
    async get(k: string) {
      return strings.get(k) ?? null;
    },
    async getDel(k: string) {
      const value = strings.get(k) ?? null;
      strings.delete(k);
      ttls.delete(k);
      return value;
    },
    async set(k: string, v: string, opts?: { EX?: number; PX?: number }) {
      strings.set(k, v);
      if (opts?.EX) ttls.set(k, opts.EX);
      else if (opts?.PX) ttls.set(k, Math.ceil(opts.PX / 1000));
      return "OK";
    },
    async del(keys: string | string[]) {
      return delKeys(keys);
    },
    async incr(k: string) {
      const next = Number(strings.get(k) ?? 0) + 1;
      strings.set(k, String(next));
      return next;
    },
    async expire(k: string, s: number) {
      ttls.set(k, s);
      return 1;
    },
    async ttl(k: string) {
      return ttls.get(k) ?? -1;
    },
    async exists(k: string) {
      return Number(strings.has(k) || sets.has(k));
    },
    async sAdd(k: string, m: string) {
      const set = sets.get(k) ?? new Set<string>();
      const before = set.size;
      set.add(m);
      sets.set(k, set);
      return set.size - before;
    },
    async sRem(k: string, m: string) {
      return Number(sets.get(k)?.delete(m) ?? false);
    },
    async sIsMember(k: string, m: string) {
      return Number(sets.get(k)?.has(m) ?? false);
    },
    /** Synchronous atomic emulation of the project's Lua scripts in unit tests. */
    async eval(script: string, opts: { keys?: string[]; arguments?: string[] } = {}) {
      const keys = opts.keys ?? [];
      const args = opts.arguments ?? [];

      // Atomic OTP verify-and-consume script
      if (script.includes("local otpKey = KEYS[1]")) {
        const otpKey = keys[0]!;
        const expKey = keys[1]!;
        const attemptsKey = keys[2]!;
        const provided = args[0] ?? "";
        const nowMs = Number(args[1] ?? 0);
        const maxAttempts = Number(args[2] ?? 5);
        const expirySeconds = Number(args[3] ?? 300);

        const raw = strings.get(otpKey);
        if (raw === undefined) return "MISSING";

        let storedCode = raw;
        let expiresAtMs = strings.has(expKey) ? Number(strings.get(expKey)) : Number.NaN;
        const sep = raw.indexOf("|");
        if (sep !== -1) {
          storedCode = raw.slice(0, sep);
          expiresAtMs = Number(raw.slice(sep + 1));
        }

        if (Number.isFinite(expiresAtMs) && nowMs >= expiresAtMs) {
          delKeys([otpKey, expKey, attemptsKey]);
          return "EXPIRED";
        }

        if (storedCode === provided) {
          delKeys([otpKey, expKey, attemptsKey]);
          return "OK";
        }

        const attempts = Number(strings.get(attemptsKey) ?? 0) + 1;
        strings.set(attemptsKey, String(attempts));
        if (attempts === 1) ttls.set(attemptsKey, expirySeconds);
        if (attempts >= maxAttempts) {
          delKeys(keys);
          return "LOCKED";
        }
        return "INVALID";
      }

      // Atomic GET + DEL script (for single-use OAuth state consumption)
      if (script.includes('redis.call("GET", KEYS[1])') && script.includes('redis.call("DEL", KEYS[1])')) {
        const key = keys[0]!;
        const val = strings.get(key) ?? null;
        if (val !== null) delKeys([key]);
        return val;
      }

      throw new Error(`Unsupported Lua script in fakeRedis: ${script.slice(0, 60)}`);
    },
  };

  Object.assign(redisClient as object, fake);

  return {
    strings,
    sets,
    ttls,
    reset() {
      strings.clear();
      sets.clear();
      ttls.clear();
    },
  };
};
