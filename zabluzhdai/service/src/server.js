import { randomBytes, randomUUID } from 'node:crypto';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { ClickHouseStore } from './db/clickhouse.js';
import { createLlmClient } from './llm/client.js';
import { hashPassword } from './auth/passwords.js';

async function seedAdmin(store) {
  const existing = await store.findUserByUsername('admin');
  if (existing) return;
  await store.createUser({
    id: randomUUID(),
    username: 'admin',
    email: 'admin@zabluzh.ai',
    password_hash: hashPassword(randomBytes(24).toString('hex')),
    role: 'admin',
  });
}

async function main() {
  const config = loadConfig();
  const store = new ClickHouseStore(config);
  await store.initSchema();
  await seedAdmin(store);

  const llm = createLlmClient(config);
  const app = createApp({ config, store, llm });

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`Заблужд.AI web listening on :${config.port}`);
  });
}

main().catch((err) => {
  console.error('fatal startup error:', err);
  process.exit(1);
});
