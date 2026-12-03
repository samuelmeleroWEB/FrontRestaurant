import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer as createViteServer } from 'vite';

const backend = new URL('../../backend/', import.meta.url);
const frontend = new URL('../', import.meta.url);
const host = '127.0.0.1';
const fixtureRoles = ['admin', 'camarero', 'cocina'];

export async function until(description, probe) {
  const deadline = Date.now() + 15_000;
  do {
    const result = await probe();
    if (result) return result;
    await delay(50);
  } while (Date.now() < deadline);
  assert.fail(description);
}

async function availablePort() {
  const server = createServer().listen(0, host);
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

export async function startEnvironment(t) {
  const database = 'restaurant_manager_seed_test_' + randomUUID().replaceAll('-', '');
  const uri = `mongodb://${host}:27127/${database}?directConnection=true&replicaSet=restaurant-manager-dev`;
  const { mongo } = createRequire(backend)('mongoose');
  const client = new mongo.MongoClient(uri, { serverSelectionTimeoutMS: 3000, timeoutMS: 5000 });
  let ownsDatabase = false;
  let vite;
  let api;
  let apiExit;
  const originalApiUrl = process.env.VITE_API_URL;
  t.after(async () => {
    try {
      if (api) {
        api.kill();
        await apiExit;
      }
      await vite?.close();
    } finally {
      if (originalApiUrl === undefined) delete process.env.VITE_API_URL;
      else process.env.VITE_API_URL = originalApiUrl;
      try {
        if (ownsDatabase) {
          await client.db(database).dropDatabase({ timeoutMS: 20_000 });
          const { databases } = await client.db('admin').admin().listDatabases({ nameOnly: true, filter: { name: database } });
          assert.equal(databases.length, 0, 'Se eliminó la base propia del recorrido');
        }
      } finally {
        await client.close();
      }
    }
  });
  const hello = await client.db('admin').command({ hello: 1 });
  assert.equal(hello.setName, 'restaurant-manager-dev');
  assert.deepEqual(hello.hosts, [`${host}:27127`]);
  assert.ok(hello.isWritablePrimary && hello.logicalSessionTimeoutMinutes, 'MongoDB local debe ser primario y admitir sesiones');
  assert.equal((await client.db(database).listCollections().toArray()).length, 0);
  ownsDatabase = true;

  const passwords = Object.fromEntries(fixtureRoles.map(role => [role, randomBytes(24).toString('hex')]));
  const env = { ...process.env, NODE_ENV: 'test', MONGOURI: uri };
  const options = { cwd: backend, stdio: 'ignore', windowsHide: true };
  const seed = spawn(process.execPath, ['--run', 'seed:fixtures'], {
    ...options,
    env: { ...env, ...Object.fromEntries(fixtureRoles.map(role => [
      `FIXTURE_PASSWORD_${role.toUpperCase()}`, passwords[role],
    ])) },
  });
  const [seedCode] = await once(seed, 'close');
  assert.equal(seedCode, 0, 'El sembrado de fixtures debe finalizar correctamente');

  const port = await availablePort();
  const apiOrigin = `http://${host}:${port}`;
  process.env.VITE_API_URL = apiOrigin + '/api';
  vite = await createViteServer({
    root: fileURLToPath(frontend),
    envDir: false,
    server: { host, port: 0, hmr: false, allowedHosts: [] },
    logLevel: 'error',
  });
  // Vite trata el puerto cero como el puerto predeterminado en listen().
  await vite.listen(await availablePort(), true);
  const origin = `http://${host}:${vite.httpServer.address().port}`;
  api = spawn(process.execPath, ['src/app.js'], {
    ...options,
    env: { ...env, HOST: host, PORT: String(port), FRONTEND_ORIGIN: origin, JWT_SECRET: randomBytes(32).toString('hex') },
  });
  apiExit = new Promise(resolve => {
    api.once('error', resolve);
    api.once('close', resolve);
  });
  await until('La API aislada no respondió a /ping', async () => {
    assert.equal(api.exitCode, null, 'La API se detuvo durante el arranque');
    return fetch(apiOrigin + '/ping', { signal: AbortSignal.timeout(500) })
      .then(async response => response.ok && (await response.text()).startsWith('Pong!'), () => false);
  });
  return { origin, api: apiOrigin + '/api', passwords };
}
