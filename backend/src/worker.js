/**
 * Manual job runner (CLI only). The scheduler itself runs inside the API process (src/server.js),
 * so there is no separate worker service: this script runs one job and exits.
 * It re-runs the job even if it already completed for that date/year.
 *
 * Stop the API first: only one process can use the local database.
 *
 *   node src/worker.js --run daily [--date YYYY-MM-DD]
 *   node src/worker.js --run digest [--date YYYY-MM-DD]
 *   node src/worker.js --run year-close --year 2025
 */
import { parseArgs } from 'node:util';
import { connectDb, disconnectDb } from './config/db.js';
import { runWeeklyDigest } from './jobs/digest.job.js';
import { runDailyNotifications } from './jobs/notifications.job.js';
import { runJob } from './jobs/runtime.js';
import { runYearClose } from './jobs/yearClose.job.js';
import { isDateKey, todayKey } from './utils/dates.js';

const USAGE = 'Usage: node src/worker.js --run daily|digest [--date YYYY-MM-DD] | --run year-close --year YYYY';
const { values } = parseArgs({ options: { run: { type: 'string' }, date: { type: 'string' }, year: { type: 'string' }, demo: { type: 'boolean' } } });

const date = values.date ?? todayKey();
if (!isDateKey(date)) {
  console.error('--date must be YYYY-MM-DD');
  process.exit(1);
}
const force = { force: true };
const jobs = {
  daily: () => runJob('daily-notifications', date, () => runDailyNotifications(date), force),
  digest: () => runJob('weekly-digest', date, () => runWeeklyDigest(date), force),
  'year-close': () => runJob('year-close', values.year, () => runYearClose(Number(values.year)), force),
};
if (!values.run || !jobs[values.run] || (values.run === 'year-close' && !values.year)) {
  console.error(USAGE);
  console.error('The scheduler runs inside the API (npm start); this script only runs one job by hand.');
  process.exit(1);
}

await connectDb();
const run = await jobs[values.run]();
console.log(JSON.stringify(run, null, 2));
await disconnectDb();
process.exit(run?.status === 'FAILED' ? 1 : 0);
