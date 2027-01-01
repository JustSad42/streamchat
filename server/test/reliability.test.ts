import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnostics, detectRoom, retryDelay, rateLimited } from '../src/reliability.ts';

test('offline, inconclusive, stale and live checks', async () => {
  let calls = 0;
  const c = { fetchIsLive: async (): Promise<boolean> => false, fetchRoomId: async () => { calls++; return '123'; } };
  assert.equal(await detectRoom(c, 0, () => true), null);
  c.fetchIsLive = async () => { throw Error('unknown'); };
  await assert.rejects(detectRoom(c, 0, () => true));
  assert.equal(await detectRoom(c, 2, () => false), null);
  assert.equal(calls, 0);
  assert.equal(await detectRoom(c, 2, () => true), '123');
  c.fetchIsLive = async () => true;
  assert.equal(await detectRoom(c, 0, () => true), '123');
  c.fetchIsLive = async () => { throw Error('429'); };
  await assert.rejects(detectRoom(c, 2, () => true));
  assert.equal(calls, 2);
});
test('bounded retries and nested rate limits', () => {
  assert.ok(rateLimited({config:{requestErrs:[Error('429')]}}));
  assert.equal(retryDelay(0,false),15000);
  assert.equal(retryDelay(100,false),300000);
  assert.equal(retryDelay(100,true),900000);
});
test('offline waiting is healthy, errors and stalled connections degrade', () => {
  const status = { twitch:{state:'connected'}, kick:{state:'off'}, youtube:{state:'waiting'}, tiktok:{state:'connecting'} } as const;
  assert.ok(diagnostics(status,{tiktok:0},119999).ok);
  assert.ok(!diagnostics(status,{tiktok:0},120000).ok);
  assert.ok(!diagnostics({...status,tiktok:{state:'error'}},{},1).ok);
});
