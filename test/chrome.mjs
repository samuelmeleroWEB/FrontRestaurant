import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { until } from './e2e-environment.mjs';

function chromePath() {
  const { CHROME_PATH, Path = process.env.PATH ?? '', ProgramFiles, LOCALAPPDATA } = process.env;
  const standardPaths = [ProgramFiles, process.env['ProgramFiles(x86)'], LOCALAPPDATA]
    .filter(Boolean).map(base => join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  const candidates = CHROME_PATH ? [CHROME_PATH] : [
    ...Path.split(delimiter).map(base => join(base, 'chrome.exe')),
    ...standardPaths,
  ];
  const executable = candidates.find(existsSync);
  assert.ok(executable, 'No se encontró Google Chrome. Configura CHROME_PATH.');
  return executable;
}

export async function startChrome(t) {
  const executable = chromePath();
  const profile = await mkdtemp(join(tmpdir(), 'restaurant-chrome-'));
  let browser;
  let socket;
  let exited;
  t.after(async () => {
    try {
      if (socket?.readyState === WebSocket.OPEN) {
        await Promise.race([browser.send('Browser.close').catch(() => {}), exited]);
      }
    } finally {
      socket?.close();
      if (browserProcess.exitCode === null) browserProcess.kill();
      await exited;
      await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
  const browserProcess = spawn(executable, [
    '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ...(process.env.E2E_CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  exited = new Promise(resolve => {
    browserProcess.once('error', resolve);
    browserProcess.once('close', resolve);
  });
  const endpoint = await until('Chrome no publicó su endpoint CDP local', () =>
    readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return false;
    }));
  const [port, path] = endpoint.split(/\r?\n/);
  assert.match(port, /^\d+$/);
  assert.match(path, /^\/devtools\/browser\/[\w-]+$/);
  socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await once(socket, 'open', { signal: AbortSignal.timeout(5000) });
  let id = 0;
  const pending = new Map();
  const handlers = new Map();
  socket.addEventListener('close', () => {
    for (const complete of pending.values()) complete({ error: { code: 'CDP cerrado' } });
  });
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) pending.get(message.id)?.(message);
    else handlers.get(message.sessionId)?.(message);
  });

  function send(method, params = {}, sessionId) {
    if (socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error(`CDP cerrado antes de ${method}`));
    const requestId = ++id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error(`Chrome no respondió a ${method}`));
      }, 5000);
      pending.set(requestId, ({ error, result }) => {
        clearTimeout(timer);
        pending.delete(requestId);
        if (error) reject(new Error(`Chrome rechazó ${method} (${error.code})`));
        else resolve(result);
      });
      socket.send(JSON.stringify({ id: requestId, method, params, sessionId }));
    });
  }
  browser = { send };

  return {
    async page(width, mobile) {
      const { browserContextId } = await send('Target.createBrowserContext');
      try {
        const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
        const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
        const command = (method, params) => send(method, params, sessionId);
        await command('Page.enable');
        await command('Emulation.setDeviceMetricsOverride', {
          width, height: mobile ? 800 : 1000, deviceScaleFactor: 1, mobile,
        });
        await command('Emulation.setTouchEmulationEnabled', { enabled: mobile });
        return {
          command,
          async close() {
            handlers.delete(sessionId);
            await send('Target.disposeBrowserContext', { browserContextId });
          },
          onEvent(handler) { handlers.set(sessionId, handler); },
          async evaluate(fn, ...args) {
            const expression = `(${fn})(...${JSON.stringify(args)})`;
            const { result, exceptionDetails } = await command('Runtime.evaluate', {
              expression, returnByValue: true, awaitPromise: true,
            });
            assert.ok(!exceptionDetails, 'Falló una evaluación en el navegador');
            return result.value;
          },
        };
      } catch (error) {
        await send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
        throw error;
      }
    },
  };
}

export async function key(page, keyName) {
  const keyCodes = { Tab: 9, Enter: 13, ArrowUp: 38 };
  const event = { key: keyName, code: keyName, windowsVirtualKeyCode: keyCodes[keyName] };
  await page.command('Input.dispatchKeyEvent', keyName === 'Enter'
    ? { ...event, type: 'keyDown', text: '\r' }
    : { ...event, type: 'rawKeyDown' });
  await page.command('Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
}

export async function activate(page, selector, name, touch = false) {
  const point = await until(`Control disponible y visible: ${name}`, () => page.evaluate((selector, name, touch) => {
    const element = [...document.querySelectorAll(selector)].find(el =>
      (el.getAttribute('aria-label') || el.textContent.trim()) === name);
    if (!element || element.disabled || element.closest('[inert], [aria-hidden=true]') ||
        element.getAttribute('aria-disabled') === 'true' || !element.getClientRects().length) return false;
    if (!touch) {
      element.focus();
      return document.activeElement === element;
    }
    element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const { x, y, width, height } = element.getBoundingClientRect();
    const point = { x: x + width / 2, y: y + height / 2 };
    return element.contains(document.elementFromPoint(point.x, point.y)) && point;
  }, selector, name, touch));
  if (!touch) return key(page, 'Enter');
  await page.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await page.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
