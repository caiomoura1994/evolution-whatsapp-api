import { AsyncLocalStorage } from 'node:async_hooks';

import type { WASocket } from 'baileys';

// Only events emitted by this resync are replays. Live events can arrive concurrently.
const replay = new AsyncLocalStorage<boolean>();

export function isLabelReplay(): boolean {
  return replay.getStore() === true;
}

export async function syncLabels(socket: WASocket): Promise<void> {
  if (!socket.ws.isOpen || !socket.authState.creds.myAppStateKeyId) return;

  // Baileys requests a snapshot for a missing cursor and deltas for an existing one.
  await replay.run(true, () => socket.resyncAppState(['regular'], true));
}
