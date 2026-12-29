/** HTTP client of the Data-Hub: pages, partial failures and every kind of error. */
import http from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDataHubClient, HubRejectedError, HubUnavailableError } from '../../src/data/dataHub.js';
import { startFakeDataHub } from '../helpers/fakeDataHub.js';

let stop;
afterEach(() => stop?.());

/** Server with a fixed answer. */
async function serve(handler) {
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  stop = () => new Promise((r) => (server.closeAllConnections(), server.close(r)));
  return `http://127.0.0.1:${server.address().port}`;
}
const answer = (status, body) => (_req, res) => res.writeHead(status).end(typeof body === 'string' ? body : JSON.stringify(body));

describe('with the stand-in Data-Hub', () => {
  let hub;
  let client;
  beforeEach(async () => {
    hub = await startFakeDataHub();
    stop = hub.stop;
    client = createDataHubClient(`${hub.url}/`);
  });
  it('reads every page, saves without duplicating and removes', async () => {
    const all = Array.from({ length: 2300 }, (_, i) => ({ id: String(i).padStart(24, '0'), n: i }));
    await client.save('c', all);
    await client.save('c', all.slice(0, 10));
    expect(await client.count('c')).toBe(2300);
    expect((await client.find('c')).map((d) => d.n)).toEqual(all.map((d) => d.n));
    await client.remove('c', all[5].id);
    await client.remove('c', all[5].id); // already gone: not an error
    expect(await client.count('c')).toBe(2299);
  });
  it('reports a batch accepted only in part, although the answer is 200', async () => {
    hub.state.reject = (d) => d.id === 'b';
    await expect(client.save('c', [{ id: 'a' }, { id: 'b' }])).rejects.toBeInstanceOf(HubRejectedError);
    await expect(client.save('c', [{ sin: 'id' }])).rejects.toBeInstanceOf(HubRejectedError);
  });
});

describe('errors', () => {
  it.each([400, 409, 413, 422])('%i means the data is refused', async (s) => {
    await expect(createDataHubClient(await serve(answer(s, { error: 'no' }))).save('c', [{ id: 'a' }])).rejects.toThrow(HubRejectedError);
  });
  it.each([401, 404, 408, 429, 500, 502, 503])('%i means try again later', async (s) => {
    await expect(createDataHubClient(await serve(answer(s, { error: 'no' }))).save('c', [{ id: 'a' }])).rejects.toThrow(HubUnavailableError);
  });
  it.each([
    ['a web page instead of JSON', answer(200, '<html>proxy</html>')],
    ['an unexpected body', answer(200, { ok: true })],
    ['an empty body', answer(200, '')],
    ['a dropped connection', (req) => req.socket.destroy()],
    ['no answer in time', () => {}],
  ])('%s never counts as "no documents"', async (_name, handler) => {
    const client = createDataHubClient(await serve(handler), { timeoutMs: 150 });
    await expect(client.find('c')).rejects.toBeInstanceOf(HubUnavailableError);
    await expect(client.count('c')).rejects.toBeInstanceOf(HubUnavailableError);
  });
  it('a server that does not exist', async () => {
    await expect(createDataHubClient('http://127.0.0.1:1').count('c')).rejects.toBeInstanceOf(HubUnavailableError);
  });
});
