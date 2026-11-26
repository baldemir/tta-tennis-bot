import { config } from './config.js';

const EMOJI: Record<string, string> = { ':white_check_mark:': '✅', ':warning:': '⚠️', ':x:': '❌', ':information_source:': 'ℹ️' };

/**
 * Posts to Slack, and to Telegram when `telegram` is true (final success/failure only, never dry runs).
 * Never throws: a notification outage must not break booking.
 */
export async function notify(text: string, { telegram = false } = {}): Promise<void> {
  const prefix = config.dryRun ? '[DRY RUN] ' : '';
  await Promise.all([
    config.slackWebhookUrl && post('Slack', config.slackWebhookUrl, { text: prefix + text }),
    telegram && !config.dryRun && config.telegramBotToken && config.telegramChatId &&
      post('Telegram', `https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`, {
        chat_id: config.telegramChatId,
        text: text.replace(/:[a-z_]+:/g, code => EMOJI[code] ?? code),
      }),
  ]);
}

async function post(name: string, url: string, body: object): Promise<void> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    // Never log the URL: the Telegram one contains the bot token.
    if (!response.ok) console.error(`${name} notification failed (${response.status})`);
  } catch (error) {
    console.error(`${name} notification failed:`, error instanceof Error ? error.message : String(error));
  }
}
