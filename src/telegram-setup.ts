import './ipv4.js';
import { config } from './config.js';

// npm run telegram-chat-id: lists chats that messaged the bot (they must press Start first).
// npm run telegram-test:    sends a test message to TELEGRAM_CHAT_ID.
if (!config.telegramBotToken) throw new Error('Set TELEGRAM_BOT_TOKEN in .env');
const api = (method: string, body?: object) => fetch(`https://api.telegram.org/bot${config.telegramBotToken}/${method}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(10000),
}).then(r => r.json() as Promise<{ ok: boolean; result?: any; description?: string }>);

if (process.argv.includes('--test')) {
  if (!config.telegramChatId) throw new Error('Set TELEGRAM_CHAT_ID in .env');
  const res = await api('sendMessage', { chat_id: config.telegramChatId, text: '✅ TTA bot: Telegram notifications are working.' });
  console.log(res.ok ? 'Test message sent.' : `Telegram error: ${res.description}`);
} else {
  const res = await api('getUpdates');
  if (!res.ok) throw new Error(`Telegram error: ${res.description}`);
  const chats = new Map<number, string>();
  for (const u of res.result) { const c = (u.message ?? u.my_chat_member)?.chat; if (c) chats.set(c.id, c.username ? `@${c.username}` : c.title ?? c.first_name ?? ''); }
  if (!chats.size) console.log('No chats yet. Open the bot in Telegram as @bisgetu, press Start, then rerun.');
  for (const [id, name] of chats) console.log(`TELEGRAM_CHAT_ID=${id}   # ${name}`);
}
