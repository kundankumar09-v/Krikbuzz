import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { test, expect } from '@playwright/test';

async function createWorkerHarness() {
  const script = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  const listeners = new Map();
  const cacheStore = new Map();
  let online = true;

  const caches = {
    async open(name) {
      if (!cacheStore.has(name)) {
        const entries = new Map();
        cacheStore.set(name, {
          async addAll() {},
          async put(request, response) {
            entries.set(request.url, response.clone());
          },
          async match(request) {
            return entries.get(request.url)?.clone();
          },
        });
      }
      return cacheStore.get(name);
    },
    async keys() {
      return Array.from(cacheStore.keys());
    },
    async delete(name) {
      return cacheStore.delete(name);
    },
    async match(request) {
      for (const cache of cacheStore.values()) {
        const response = await cache.match(request);
        if (response) return response;
      }
      return undefined;
    },
  };

  const self = {
    crypto: webcrypto,
    clients: { claim: async () => {} },
    skipWaiting: async () => {},
    addEventListener(event, handler) {
      listeners.set(event, handler);
    },
  };

  vm.runInNewContext(script, {
    self,
    caches,
    fetch: async () => {
      if (!online) throw new Error('offline');
      return new Response(JSON.stringify({ runs: 37, wickets: 2, overs: '6.2' }), {
        headers: { 'Content-Type': 'application/json' },
      });
    },
    URL,
    Request,
    Response,
    TextEncoder,
    console,
  });

  return {
    cacheStore,
    setOnline(value) {
      online = value;
    },
    async fetchScorecard(token) {
      let responsePromise;
      listeners.get('fetch')({
        request: new Request('https://app.test/api/matches/demo/scorecard', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        respondWith(promise) {
          responsePromise = promise;
        },
      });
      return responsePromise;
    },
    async clearUserCaches() {
      let completion;
      listeners.get('message')({
        data: { type: 'CLEAR_USER_API_CACHES' },
        waitUntil(promise) {
          completion = promise;
        },
      });
      await completion;
    },
  };
}

test('authenticated scorecard is cached per user for offline use and cleared on logout', async () => {
  const worker = await createWorkerHarness();
  const online = await worker.fetchScorecard('user-one');
  expect(await online.json()).toEqual({ runs: 37, wickets: 2, overs: '6.2' });
  expect((await worker.cacheStore.keys()).some((key) => key.startsWith('krikbuzz-api-user-'))).toBe(true);

  worker.setOnline(false);
  const offline = await worker.fetchScorecard('user-one');
  expect(offline.status).toBe(200);
  expect(await offline.json()).toEqual({ runs: 37, wickets: 2, overs: '6.2' });

  const anotherUserOffline = await worker.fetchScorecard('user-two');
  expect(anotherUserOffline.status).toBe(503);
  expect(await anotherUserOffline.json()).toEqual({ error: 'offline' });

  await worker.clearUserCaches();
  expect((await worker.cacheStore.keys()).some((key) => key.startsWith('krikbuzz-api-user-'))).toBe(false);
});
