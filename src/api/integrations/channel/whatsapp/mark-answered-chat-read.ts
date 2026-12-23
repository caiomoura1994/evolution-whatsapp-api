import type { ReadMessageDto } from '@api/dto/chat.dto';
import { BadRequestException } from '@exceptions';
import type { WASocket } from 'baileys';

// Receipts and the linked devices' unread badge are separate operations.
// Anchor the app-state patch to the answered batch, never to the latest message in the chat.
export async function markAnsweredChatRead(
  socket: Pick<WASocket, 'chatModify' | 'readMessages'>,
  messages: ReadMessageDto['readMessages'],
) {
  const jid = messages[0]?.remoteJid;
  if (!/^\d+@(s\.whatsapp\.net|lid)$/.test(jid)) throw new BadRequestException('Conversa inválida.');
  const lastMessages = messages.map(({ remoteJid, fromMe, id, messageTimestamp }) => {
    if (
      remoteJid !== jid ||
      fromMe !== false ||
      !id ||
      !Number.isSafeInteger(messageTimestamp) ||
      messageTimestamp <= 0
    ) {
      throw new BadRequestException('Informe as mensagens recebidas de uma única conversa e seus horários.');
    }
    return { key: { remoteJid, fromMe, id }, messageTimestamp };
  });
  lastMessages.sort((a, b) => a.messageTimestamp - b.messageTimestamp);
  await socket.readMessages(lastMessages.map(({ key }) => key));
  await socket.chatModify({ markRead: true, lastMessages }, jid);
  return { message: 'Read messages', read: 'success', markedChatRead: true };
}
