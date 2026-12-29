// Test files run in parallel: each worker keeps its evidence files in its own folder.
process.env.LOCAL_STORAGE_PATH = `./tests/.storage/${process.env.VITEST_POOL_ID ?? process.pid}`;
