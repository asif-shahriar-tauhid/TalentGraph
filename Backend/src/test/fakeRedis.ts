import { redisClient } from "../app/lib/redis";

/** Replaces the shared redis client's commands with an in-memory implementation (no TTL clock). */
export const installFakeRedis = () => {
  const strings = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  const ttls = new Map<string, number>();

  const fake = {
    async get(k: string) {
      return strings.get(k) ?? null;
    },
    async set(k: string, v: string, opts?: { EX?: number }) {
      strings.set(k, v);
      if (opts?.EX) ttls.set(k, opts.EX);
      return "OK";
    },
    async del(keys: string | string[]) {
      let n = 0;
      for (const k of Array.isArray(keys) ? keys : [keys]) {
        n += Number(strings.delete(k)) + Number(sets.delete(k));
        ttls.delete(k);
      }
      return n;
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
