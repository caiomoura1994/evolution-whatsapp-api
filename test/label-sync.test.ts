import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BufferJSON, proto, type WASocket } from 'baileys';

import { isLabelReplay, syncLabels } from '../src/api/integrations/channel/whatsapp/label-sync';
import type { CacheService } from '../src/api/services/cache.service';
import { AuthStateProvider } from '../src/utils/use-multi-file-auth-state-provider-files';
import { useMultiFileAuthStateRedisDb } from '../src/utils/use-multi-file-auth-state-redis-db';

test('persisted app state keys are restored as bytes after a cold read', async () => {
  const bytes = Buffer.alloc(32, 17);
  const key = proto.Message.AppStateSyncKeyData.create({ keyData: bytes });
  const saved = JSON.stringify(key, BufferJSON.replacer);
  const read = (field: string) => (field === 'app-state-sync-key-demo' ? JSON.parse(saved, BufferJSON.reviver) : null);
  const redis = await useMultiFileAuthStateRedisDb('test', {
    hGet: async (_instance: string, field: string) => read(field),
  } as CacheService);
  const files = await new AuthStateProvider({
    create: async () => [],
    read: async (_instance: string, field: string) => [{ data: read(field) }],
  } as unknown as ConstructorParameters<typeof AuthStateProvider>[0]).authStateProvider('test');

  for (const session of [redis, files]) {
    const keys = await session.state.keys.get('app-state-sync-key', ['demo']);
    assert.ok(keys.demo.keyData instanceof Uint8Array);
    assert.deepEqual(Buffer.from(keys.demo.keyData), bytes);
  }
});

function socket(resyncAppState: WASocket['resyncAppState']) {
  return { ws: { isOpen: true }, authState: { creds: { myAppStateKeyId: 'demo' } }, resyncAppState } as WASocket;
}

test('skip closed sockets and accounts still waiting for pairing keys', async () => {
  const closed = socket(async () => assert.fail('unexpected request'));
  const unpaired = socket(async () => assert.fail('unexpected request'));
  Object.assign(closed.ws, { isOpen: false });
  delete unpaired.authState.creds.myAppStateKeyId;
  await syncLabels(closed);
  await syncLabels(unpaired);
});

test('only events queued by the recovery sync are marked as replay', async () => {
  const events: boolean[] = [];
  let queue = Promise.resolve();
  const enqueue = () => {
    queue = queue.then(() => {
      events.push(isLabelReplay());
    });
  };
  const recovering = syncLabels(socket(async (collections, initial) => {
    assert.deepEqual(collections, ['regular']);
    assert.equal(initial, true);
    await Promise.resolve();
    enqueue();
  }));
  enqueue();
  await recovering;
  enqueue();
  await queue;
  assert.deepEqual(events, [false, true, false]);
});

test('a failed sync leaves subsequent live events unaffected', async () => {
  await assert.rejects(syncLabels(socket(async () => { throw new Error('offline'); })), /offline/);
  assert.equal(isLabelReplay(), false);
});
