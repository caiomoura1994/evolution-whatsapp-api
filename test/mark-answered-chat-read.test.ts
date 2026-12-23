import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatModificationToAppPatch } from 'baileys';

import { markAnsweredChatRead } from '../src/api/integrations/channel/whatsapp/mark-answered-chat-read';

const incoming = { remoteJid: '12345@lid', fromMe: false, id: 'abc', messageTimestamp: 100 };
for (const remoteJid of ['12345@lid', '12345@s.whatsapp.net']) {
  test('sync only the answered range for ' + remoteJid, async () => {
    const calls = [];
    const socket = {
      async readMessages(keys) {
        calls.push(keys);
      },
      async chatModify(mod, jid) {
        const patch = chatModificationToAppPatch(mod, jid);
        assert.deepEqual(patch.index, ['markChatAsRead', remoteJid]);
        assert.equal(patch.syncAction.markChatAsReadAction.read, true);
        assert.equal(patch.syncAction.markChatAsReadAction.messageRange.lastMessageTimestamp, 102);
        calls.push({ mod, jid });
      },
    };
    const first = { ...incoming, remoteJid };
    const last = { ...first, id: 'def', messageTimestamp: 102 };
    const result = await markAnsweredChatRead(socket, [last, first]);
    assert.ok(result.markedChatRead);
    const keys = [first, last].map(({ id, remoteJid, fromMe }) => ({ id, remoteJid, fromMe }));
    assert.deepEqual(calls, [
      keys,
      {
        mod: { markRead: true, lastMessages: keys.map((key, i) => ({ key, messageTimestamp: i ? 102 : 100 })) },
        jid: remoteJid,
      },
    ]);
  });
}
test('reject outgoing, missing timestamp, group or different chat before sending receipts', async () => {
  let called = false;
  const track = async () => {
    called = true;
  };
  for (const invalid of [
    { fromMe: true },
    { messageTimestamp: undefined },
    { remoteJid: '123@g.us' },
    { remoteJid: '987@lid' },
  ]) {
    await assert.rejects(
      markAnsweredChatRead({ readMessages: track, chatModify: track }, [incoming, { ...incoming, ...invalid }]),
    );
  }
  assert.equal(called, false);
});
