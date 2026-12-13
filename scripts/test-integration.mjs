import { startLocalDatabases } from './local-databases.mjs';
import { createPool } from '../server/db.mjs';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
await mkdir('docs', { recursive: true });
const databases = await startLocalDatabases({
  root: '.qa/integration-db',
  pgPort: 55433,
  mongoPort: 57018,
});
try {
  const p = createPool(databases.databaseUrl);
  try {
    if (!(await p.query("SELECT 1 FROM pg_database WHERE datname='bloodbank_test'")).rowCount)
      await p.query('CREATE DATABASE bloodbank_test');
  } finally {
    await p.end();
  }
  const child = spawn(
    process.execPath,
    ['--test', '--test-concurrency=1', 'tests/integration.test.mjs'],
    {
      env: {
        ...process.env,
        TEST_DATABASE_URL: databases.databaseUrl.replace('/postgres', '/bloodbank_test'),
        TEST_MONGODB_URI: databases.mongoUri.replace('/bloodbank', '/bloodbank_test'),
      },
    },
  );
  let output = '';
  child.stdout.on('data', (d) => {
    process.stdout.write(d);
    output += d;
  });
  child.stderr.on('data', (d) => {
    process.stderr.write(d);
    output += d;
  });
  const code = await new Promise((r) => child.on('exit', r));
  const portableOutput = output
    .replaceAll(process.cwd().replaceAll('\\', '/'), '.')
    .replaceAll(process.cwd(), '.');
  await writeFile('docs/integration-test-results.txt', portableOutput);
  process.exitCode = code;
} finally {
  await databases.stop();
}
