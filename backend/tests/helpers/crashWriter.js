// Writes pairs of documents that must always match, until it is killed (tests/integration/integrity.test.js).
import { openLocalStore } from '../../src/data/localStore.js';

const store = openLocalStore(process.argv[2]);
for (let n = 1; ; n += 1) {
  store.atomic(() => {
    store.put('pair', 'a', { _id: 'a', n });
    store.queue({ coll: 'groups', id: 'b', op: 'put', doc: { n } });
  });
  if (n === 20) process.stdout.write('ready');
}
