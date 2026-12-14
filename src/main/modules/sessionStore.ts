import {RedisStore} from 'connect-redis';
import type Redis from 'ioredis';

export const createSessionStore = (client: Redis) => {
  const store = new RedisStore({client, prefix: 'citizen-ui-session:', ttl: 86400});
  // Rolling requests can refresh the key without rewriting the stored cookie expiry.
  return Object.assign(store, {remainingMs: (id: string) => client.pttl(store.prefix + id)});
};
