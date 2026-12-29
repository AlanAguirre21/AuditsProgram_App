import '../models/index.js';
import * as runtime from '../data/runtime.js';
import { env } from './env.js';
import { logger } from './logger.js';

export { hubStatus, isDataReady, isOpen, withTransaction } from '../data/runtime.js';

/** Opens the local file and loads the audits from the Data-Hub (never in demo mode). */
export async function connectDb({ file = env.LOCAL_DB_PATH, hubUrl = env.isDemo ? '' : env.DATAHUB_URL, refreshMs = env.DATAHUB_REFRESH_SECONDS * 1000 } = {}) {
  // Safety net: automated tests can only talk to a Data-Hub running on this machine.
  if (env.isTest && hubUrl && !['127.0.0.1', 'localhost'].includes(new URL(hubUrl).hostname)) throw new Error('Tests must not use the real Data-Hub');
  await runtime.open({ file, hubUrl, refreshMs });
  logger.info({ file, dataHub: runtime.hubStatus() }, 'Database open');
}

export const disconnectDb = (options) => runtime.close(options);
