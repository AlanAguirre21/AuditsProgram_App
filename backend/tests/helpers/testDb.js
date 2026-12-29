import { connectDb, disconnectDb } from '../../src/config/db.js';
import { startFakeDataHub } from './fakeDataHub.js';

let hub;

/** Empty in-memory database + stand-in Data-Hub, private to the test file. */
export async function startTestDb(options = {}) {
  hub = await startFakeDataHub();
  await connectDb({ file: ':memory:', hubUrl: hub.url, ...options });
  return hub;
}

export async function stopTestDb() {
  await disconnectDb();
  await hub.stop();
}
