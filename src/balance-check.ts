import './ipv4.js';
import { config } from './config.js';
import { notify } from './notify.js';
import { targetDate } from './bot.js';
import { buildReservationPayload, fetchCourts, fetchWalletBalance } from './tta.js';

// Runs from cron 4 hours before the 00:01 booking run. Checks the date that run will book and
// warns on Telegram if the wallet cannot pay for it. Silent when the balance is enough.
const HOURS_BEFORE = 4;
// --date YYYY-MM-DD checks a specific booking date (for testing).
const dateArg = process.argv[process.argv.indexOf('--date') + 1];
const date = process.argv.includes('--date') && /^\d{4}-\d{2}-\d{2}$/.test(dateArg ?? '') ? dateArg : targetDate(new Date(Date.now() + HOURS_BEFORE * 3600_000));
try {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (!config.bookingWeekdays.includes(weekday)) {
    console.log(`Balance check: ${date} is not a booking day; nothing to check.`);
  } else {
    const [balance, courts] = await Promise.all([fetchWalletBalance(), fetchCourts(date)]);
    if (!courts.length) throw new Error('No indoor courts returned');
    // Highest price among the courts the bot may pick, for 60 minutes with the configured features.
    const needed = Math.max(...courts.map(court =>
      buildReservationPayload(court, { courtId: court.id, date, startTime: config.startTimes[0], durationMinutes: config.durationMinutes }).price));
    console.log(`Balance check for ${date}: wallet ${balance} TRY, booking needs ${needed} TRY.`);
    if (balance < needed) {
      console.log('Balance too low: sending warning.');
      await notify(`:warning: TTA: wallet balance is ${balance} TRY, but booking ${date} at 00:01 tonight needs ${needed} TRY. Top up at least ${needed - balance} TRY before midnight.`, { telegram: true });
    }
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error('BALANCE CHECK FAILED:', message);
  process.exitCode = 1;
  await notify(`:warning: TTA: could not check the wallet balance for ${date}: ${message}. Make sure the wallet has enough for tonight's 00:01 booking.`, { telegram: true });
}
