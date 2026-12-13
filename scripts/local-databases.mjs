import EmbeddedPostgres from 'embedded-postgres';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { mkdir, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const require = createRequire(import.meta.url);
const getBinaries = (
  await import(new URL('binary.js', pathToFileURL(require.resolve('embedded-postgres'))))
).default;
class PortablePostgres extends EmbeddedPostgres {
  async stop() {
    if (!this.process || this.process.exitCode !== null || this.process.signalCode !== null) {
      this.process = undefined;
      return;
    }
    // pg_ctl performs a graceful shutdown on Windows, avoiding taskkill/exit races.
    const binaries = await getBinaries();
    await promisify(execFile)(
      binaries.pg_ctl,
      ['-D', this.options.databaseDir, '-m', 'fast', '-w', 'stop'],
      { windowsHide: true, timeout: 15000 },
    );
    this.process = undefined;
  }
}
export async function startLocalDatabases({
  root = '.local',
  pgPort = 55432,
  mongoPort = 57017,
} = {}) {
  const directory = resolve(root);
  await mkdir(directory, { recursive: true });
  const pg = new PortablePostgres({
    databaseDir: resolve(directory, 'postgres'),
    user: 'bloodbank',
    password: 'local_demo_password',
    port: pgPort,
    persistent: true,
    authMethod: 'scram-sha-256',
    createPostgresUser: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-h', '127.0.0.1'],
    onLog: () => {},
    onError: (message) => console.error('PostgreSQL:', message),
  });
  let exists = true;
  try {
    await access(resolve(directory, 'postgres', 'PG_VERSION'));
  } catch {
    exists = false;
  }
  if (!exists) await pg.initialise();
  await pg.start();
  let mongo;
  try {
    const mongoPath = resolve(directory, 'mongo');
    await mkdir(mongoPath, { recursive: true });
    mongo = await MongoMemoryServer.create({
      binary: { version: '7.0.24', downloadDir: resolve('.local', 'binaries') },
      instance: {
        port: mongoPort,
        ip: '127.0.0.1',
        dbPath: mongoPath,
        storageEngine: 'wiredTiger',
      },
    });
    return {
      databaseUrl: `postgres://bloodbank:local_demo_password@127.0.0.1:${pgPort}/postgres`,
      mongoUri: mongo.getUri('bloodbank'),
      stop: async () => {
        await mongo.stop({ doCleanup: false });
        await pg.stop();
      },
    };
  } catch (err) {
    await pg.stop();
    throw err;
  }
}
