import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { test } from 'node:test';
import { promisify } from 'node:util';
import electron from 'electron';
import { _electron as automation } from 'playwright-core';
import { writePreferences } from '../dist/preferences.js';
import { APP_URL } from '../dist/protocol.js';

const executable = process.env.CINNY_DESKTOP_EXECUTABLE;

function callRoom() {
  const sender = '@alice:test.invalid';
  const event = (type, content, stateKey = '') => ({
    type,
    content,
    sender,
    state_key: stateKey,
    event_id: `$${type}`,
    origin_server_ts: Date.now(),
  });
  return {
    state: {
      events: [
        event('m.room.create', {
          creator: sender,
          room_version: '10',
          type: 'org.matrix.msc3417.call',
        }),
        event('m.room.member', { membership: 'join' }, sender),
        event('m.room.name', { name: 'Local Call' }),
        event('m.room.power_levels', { users: { [sender]: 100 } }),
      ],
    },
    timeline: { events: [], limited: false, prev_batch: 'start' },
  };
}

function homeserver(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
  res.setHeader('Content-Type', 'application/json');
  const send = (data, status = 200) => res.writeHead(status).end(JSON.stringify(data));

  if (req.method === 'OPTIONS') return res.end();
  if (path === '/.well-known/matrix/client' || path.endsWith('/register')) {
    return send({ errcode: 'M_NOT_FOUND' }, 404);
  }
  if (path === '/_matrix/client/versions') return send({ versions: ['v1.11'] });
  if (path === '/auth/m.login.sso/fallback/web') {
    return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Verify</title>');
  }
  if (path.endsWith('/login/sso/redirect')) {
    const callback = url.searchParams.get('redirectUrl');
    if (!callback?.startsWith(`${APP_URL}login/`)) return send({}, 400);
    const redirect = new URL(callback);
    redirect.searchParams.set('loginToken', 'local-sso');
    return res.writeHead(302, { Location: redirect.href }).end();
  }
  if (path.endsWith('/login')) {
    if (req.method === 'GET') {
      return send({
        flows: [{ type: 'm.login.password' }, { type: 'm.login.sso' }, { type: 'm.login.token' }],
      });
    }
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    return req.on('end', () => {
      const { type, identifier, password, token } = JSON.parse(body);
      const alice =
        type === 'm.login.password' && identifier.user === 'alice' && password === 'test';
      const bob = type === 'm.login.token' && token === 'local-sso';
      if (!alice && !bob) return send({ errcode: 'M_FORBIDDEN' }, 403);
      const user = alice ? 'alice' : 'bob';
      return send({ user_id: `@${user}:test.invalid`, device_id: 'TEST', access_token: user });
    });
  }
  const user = req.headers.authorization?.match(/^Bearer (alice|bob)$/)?.[1];
  if (!user) return send({ errcode: 'M_UNKNOWN_TOKEN' }, 401);
  if (path === '/_matrix/client/v1/media/download/test.invalid/file') return send(user);
  if (path.endsWith('/sync')) {
    const since = url.searchParams.get('since');
    if (since === 'second') return undefined;
    const rooms = !since && user === 'alice' ? { join: { '!call:test.invalid': callRoom() } } : {};
    return send({
      next_batch: since ? 'second' : 'first',
      rooms,
      device_one_time_keys_count: { signed_curve25519: 50 },
    });
  }
  if (path.endsWith('/keys/upload'))
    return send({ one_time_key_counts: { signed_curve25519: 50 } });
  if (path.endsWith('/keys/query')) return send({ device_keys: {}, failures: {} });
  if (path.endsWith('/members')) return send({ chunk: [] });
  if (path.endsWith('/capabilities')) return send({ capabilities: {} });
  if (path.endsWith('/media/config')) return send({ 'm.upload.size': 1000000 });
  return send({ errcode: 'M_NOT_FOUND' }, 404);
}

function launchOptions(profile) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.CINNY_DEV_URL;
  return {
    executablePath: executable || electron,
    chromiumSandbox: true,
    env,
    args: [
      ...(executable ? [] : ['desktop']),
      `--user-data-dir=${profile}`,
      '--no-proxy-server',
      '--use-fake-device-for-media-stream',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ],
  };
}

function launch(profile) {
  return automation.launch(launchOptions(profile));
}

async function mockMediaDialogs(app, allow) {
  await app.evaluate(
    ({ BrowserWindow, desktopCapturer, dialog, Menu, systemPreferences }, consent) => {
      const main = BrowserWindow.getAllWindows()[0];
      globalThis.prompts = [];
      Object.assign(systemPreferences, { askForMediaAccess: async () => true });
      Object.assign(dialog, {
        showMessageBox: async (parent, options) => {
          globalThis.prompts.push(options.detail);
          return { response: consent ? 1 : 0, checkboxChecked: false };
        },
      });
      Object.assign(desktopCapturer, {
        getSources: async () => [
          { id: 'window:0:0', name: 'Other window' },
          { id: main.getMediaSourceId(), name: 'Test window' },
        ],
      });
      Object.assign(Menu.prototype, {
        popup({ callback }) {
          this.items.find((item) => item.label === 'Test window').click();
          callback();
        },
      });
    },
    allow
  );
}

async function capture(constraints) {
  try {
    const stream =
      constraints === 'screen'
        ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
        : await navigator.mediaDevices.getUserMedia(constraints);
    return stream
      .getTracks()
      .map((track) => {
        const result = [track.kind, track.readyState];
        track.stop();
        return result;
      })
      .sort();
  } catch (error) {
    return error.name;
  }
}

async function checkMedia(page, url, user) {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const result = await page.evaluate(async (src) => (await fetch(src)).json(), url);
  assert.equal(result, user);
}

async function checkNavigation(app, page, base) {
  await app.evaluate(({ shell }) => {
    globalThis.openedLinks = [];
    Object.assign(shell, { openExternal: async (url) => globalThis.openedLinks.push(url) });
  });
  const initial = page.url();
  await page.evaluate(() => {
    window.open('file:///blocked', '_blank');
    window.open('https://example.invalid/new', '_blank');
    window.location.assign('https://example.invalid/current');
  });
  const [popup] = await Promise.all([
    app.waitForEvent('window'),
    page.evaluate((url) => {
      const child = window.open(url, '_blank');
      window.addEventListener('message', (event) => {
        if (
          event.source === child &&
          event.origin === new URL(url).origin &&
          event.data === 'authDone'
        ) {
          child.close();
        }
      });
    }, `${base}/auth/m.login.sso/fallback/web?session=test`),
  ]);
  await popup.waitForURL(`${base}/auth/m.login.sso/fallback/web?session=test`);
  assert.equal(await popup.evaluate(capture, { audio: true, video: true }), 'NotAllowedError');
  assert.equal(await popup.evaluate(capture, 'screen'), 'NotAllowedError');
  assert.deepEqual(await app.evaluate(() => globalThis.prompts), []);
  assert.equal(await popup.evaluate(() => typeof window.require), 'undefined');
  assert.equal(await popup.evaluate(() => typeof window.cinnyDesktop), 'undefined');
  assert.equal(
    await popup.evaluate(() => window.open('https://example.invalid/nested') === null),
    true
  );
  await Promise.all([
    popup.waitForEvent('close'),
    popup.evaluate((origin) => window.opener.postMessage('authDone', origin), APP_URL),
  ]);
  assert.deepEqual(await app.evaluate(() => globalThis.openedLinks), [
    'https://example.invalid/new',
    'https://example.invalid/current',
  ]);
  assert.equal(page.url(), initial);
  assert.equal(app.windows().length, 1);
}

async function checkAssets(page) {
  const locale = await page.evaluate(async () => (await fetch('/public/locales/de.json')).json());
  assert.ok(locale.Organisms.RoomCommon.changed_room_name);
  const action = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const worker = new Worker('/pdf.worker.min.js', { type: 'module' });
        worker.onerror = (event) => reject(new Error(event.message));
        worker.onmessage = ({ data }) => {
          worker.terminate();
          resolve(data.action);
        };
      })
  );
  assert.equal(action, 'ready');
}

async function checkCall(app, page, base) {
  await page.getByRole('link', { name: /Local Call/ }).click();
  await Promise.all([
    page.waitForRequest(`${base}/_matrix/client/v1/rtc/transports`),
    page.getByRole('button', { name: 'Join', exact: true }).click(),
  ]);
  const src = await page.locator('iframe[title="Call Embed"]').getAttribute('src');
  const container = page.locator('[data-call-embed-container]');
  await container.waitFor();
  const call = await container.boundingBox();
  const bar = await page.locator('#root > header').boundingBox();
  assert.ok(call.y >= bar.height);
  assert.ok(call.x + call.width <= bar.width + 0.01);
  assert.ok(src.startsWith(`${APP_URL}public/element-call/index.html?`));
  assert.equal(
    new URL(src).searchParams.get('parentUrl'),
    await page.evaluate(() => window.location.origin)
  );
  const frame = page.frame({ url: src });
  assert.equal(await frame.evaluate(() => typeof window.cinnyDesktop), 'undefined');
  assert.deepEqual(await frame.evaluate(capture, { audio: true, video: true }), [
    ['audio', 'live'],
    ['video', 'live'],
  ]);
  assert.ok(await app.evaluate(() => globalThis.prompts.length > 0));
  await mockMediaDialogs(app, false);
  assert.equal(await frame.evaluate(capture, 'screen'), 'AbortError');
  assert.deepEqual(await app.evaluate(() => globalThis.prompts), ['Test window']);
  await mockMediaDialogs(app, true);
  const tracks = await frame.evaluateHandle(async () => {
    const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    const devices = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    return [...screen.getTracks(), ...devices.getTracks()];
  });
  const hidden = await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.close();
    return !window.isDestroyed() && !window.isVisible();
  });
  assert.equal(hidden, true);
  assert.deepEqual(
    await tracks.evaluate((active) => active.map((track) => [track.kind, track.readyState]).sort()),
    [
      ['audio', 'live'],
      ['video', 'live'],
      ['video', 'live'],
    ]
  );
  await tracks.evaluate((active) => active.forEach((track) => track.stop()));
  await tracks.dispose();
  await app.evaluate(({ app: main }) => main.emit('activate'));
  await page.waitForFunction(() => !document.hidden);
  assert.deepEqual(await app.evaluate(() => globalThis.prompts), ['Test window']);
  await app.evaluate(({ Menu }) => {
    Object.assign(Menu.prototype, { popup: ({ callback }) => callback() });
  });
  assert.equal(await frame.evaluate(capture, 'screen'), 'AbortError');
  await app.evaluate(({ desktopCapturer }) => {
    Object.assign(desktopCapturer, { getSources: async () => [] });
  });
  assert.equal(await frame.evaluate(capture, 'screen'), 'AbortError');
  assert.deepEqual(await app.evaluate(() => globalThis.prompts), ['Test window']);
}

async function checkDesktopPreferences(page, profile) {
  await page.getByRole('button', { name: /^a$/i }).click();
  await page.getByText('User Settings', { exact: true }).click();
  const tray = page.getByLabel('Enable System Tray');
  const minimize = page.getByLabel('Minimize to Tray');
  const close = page.getByLabel('Close to Tray');
  await tray.waitFor();
  const bar = await page.locator('#root > header').boundingBox();
  const overlay = await page
    .locator('#portalContainer > :not([role="tooltip"])')
    .first()
    .boundingBox();
  assert.ok(overlay.y >= bar.height);
  assert.equal(await tray.isChecked(), false);
  assert.ok(await minimize.isDisabled());
  assert.ok(await close.isDisabled());
  const blocked = join(profile, 'preferences.json.tmp');
  mkdirSync(blocked);
  await tray.click();
  const error = page.getByText('Could not save desktop settings. Please try again.');
  await error.waitFor();
  assert.equal(await tray.isChecked(), false);
  assert.ok(await minimize.isDisabled());
  assert.ok(await close.isDisabled());
  rmdirSync(blocked);
  await tray.click();
  await error.waitFor({ state: 'hidden' });
  await minimize.click();
  await close.click();
  await tray.click();
  await page.locator('[aria-label="Enable System Tray"]:enabled').waitFor();
  assert.ok(await minimize.isDisabled());
  assert.ok(await close.isDisabled());
  assert.ok(await minimize.isChecked());
  assert.ok(await close.isChecked());
  await tray.click();
  await minimize.click();
}

async function checkTitleBarBackground(app, page, expected, native = expected) {
  await page.waitForFunction((rgb) => {
    const bar = document.querySelector('#root > header');
    return bar && getComputedStyle(bar).backgroundColor === rgb;
  }, `rgb(${Buffer.from(expected.slice(1), 'hex').join(', ')})`);
  const background = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].getBackgroundColor()
  );
  assert.equal(background.toLowerCase(), native);
}

async function checkThemeChanges(app, page) {
  await page.emulateMedia({ colorScheme: 'dark' });
  await checkTitleBarBackground(app, page, '#1a1a1a');
  await page.emulateMedia({ colorScheme: 'light' });
  await checkTitleBarBackground(app, page, '#f2f2f2');
  await page
    .getByText('System Theme', { exact: true })
    .locator('../..')
    .getByRole('switch')
    .click();
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  await page.getByText('Silver', { exact: true }).click();
  await checkTitleBarBackground(app, page, '#dedede');
  await page.getByRole('button', { name: 'Silver', exact: true }).click();
  await page.getByText('Butter', { exact: true }).click();
  await checkTitleBarBackground(app, page, '#1a1916');
  const monochrome = page
    .getByText('Monochrome Mode', { exact: true })
    .locator('../..')
    .getByRole('switch');
  await monochrome.click();
  await page.waitForFunction(() => document.documentElement.style.filter === 'grayscale(1)');
  await checkTitleBarBackground(app, page, '#1a1916', '#191919');
  await monochrome.click();
  await page.waitForFunction(() => !document.documentElement.style.filter);
  await checkTitleBarBackground(app, page, '#1a1916');
}

async function closeToTray(app) {
  const hidden = await app.evaluate(({ BrowserWindow }) => {
    const main = BrowserWindow.getAllWindows()[0];
    main.close();
    return !main.isVisible();
  });
  assert.ok(hidden);
}

async function checkTrayNotifications(app, page, sync) {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  await page.evaluate(() => {
    window.notifications = {};
    window.Notification = class {
      static permission = 'granted';

      constructor(title) {
        window.notifications[title] = this;
      }

      close() {
        this.onclick = null;
      }
    };
  });
  await closeToTray(app);
  const create = {
    type: 'm.room.create',
    sender: '@alice:test.invalid',
    state_key: '',
    content: { creator: '@alice:test.invalid', room_version: '10' },
  };
  const invite = {
    type: 'm.room.member',
    sender: '@alice:test.invalid',
    state_key: '@bob:test.invalid',
    content: { membership: 'invite' },
  };
  await sync.fulfill({
    json: {
      next_batch: 'third',
      rooms: {
        invite: { '!invite:test.invalid': { invite_state: { events: [create, invite] } } },
        join: {
          '!call:test.invalid': {
            ...callRoom(),
            unread_notifications: { notification_count: 1, highlight_count: 0 },
          },
        },
      },
    },
  });
  await page.waitForFunction(
    () => window.notifications.Invitation?.onclick && window.notifications['New message']?.onclick,
    null,
    { polling: 100 }
  );
  const visible = () =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible());
  await page.evaluate(() => window.notifications.Invitation.onclick());
  await page.waitForURL(`${APP_URL}inbox/invites/`);
  assert.ok(await visible());
  await closeToTray(app);
  await page.evaluate(() => window.notifications['New message'].onclick());
  await page.waitForURL(`${APP_URL}inbox/notifications/`);
  assert.ok(await visible());
  await session.detach();
}

async function checkTitleBar(page) {
  const bar = page.locator('#root > header');
  assert.equal(await bar.count(), 1);
  assert.equal(await bar.textContent(), 'Cinny');
  const layout = await bar.evaluate((element) => {
    const overlay = navigator.windowControlsOverlay;
    const area = overlay.getTitlebarAreaRect();
    const bounds = element.getBoundingClientRect();
    const title = element.firstElementChild.getBoundingClientRect();
    const style = getComputedStyle(element);
    const dividerWidth = parseFloat(style.borderBottomWidth);
    return {
      controls: overlay.visible,
      draggable: style.getPropertyValue('app-region'),
      fits: title.left >= area.left - 0.01 && title.right <= area.right + 0.01,
      fullWidth: bounds.left === 0 && Math.abs(bounds.right - window.visualViewport.width) < 0.01,
      dividerWidth,
      dividerTop: bounds.bottom - dividerWidth,
      controlsBottom: area.bottom,
      height: bounds.height,
      contentTop: element.nextElementSibling.getBoundingClientRect().top,
    };
  });
  assert.ok(layout.controls);
  assert.equal(layout.draggable, 'drag');
  assert.ok(layout.fits);
  assert.ok(layout.fullWidth);
  assert.ok(layout.dividerWidth > 0);
  assert.ok(layout.dividerTop >= layout.controlsBottom + 0.5);
  assert.ok(layout.height > 0);
  assert.equal(layout.contentTop, layout.height);
}

test('title bar fits at different zoom levels and stays hidden on fullscreen reload', async (t) => {
  const profile = mkdtempSync(join(tmpdir(), 'cinny-title-bar-'));
  const app = await launch(profile);
  t.after(async () => {
    await app.close();
    rmSync(profile, { recursive: true, maxRetries: 3 });
  });
  const page = await app.firstWindow();
  await page.waitForURL(`${APP_URL}login/*`);
  const bar = page.locator('#root > header');
  await bar.waitFor();
  const checkZoom = async (zoom) => {
    const previous = await page.evaluate(() => window.devicePixelRatio);
    await app.evaluate(({ BrowserWindow }, factor) => {
      BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(factor);
    }, zoom);
    await page.waitForFunction((ratio) => window.devicePixelRatio !== ratio, previous);
    await checkTitleBar(page);
  };
  await checkZoom(0.8);
  await checkZoom(1.25);
  await checkZoom(1);

  const fullscreen = (enabled) =>
    app.evaluate(({ BrowserWindow }, value) => {
      BrowserWindow.getAllWindows()[0].setFullScreen(value);
    }, enabled);
  await fullscreen(true);
  await bar.waitFor({ state: 'hidden' });
  assert.equal(await bar.evaluate((el) => el.nextElementSibling.getBoundingClientRect().top), 0);
  await page.reload();
  await bar.waitFor({ state: 'attached' });
  assert.equal(await bar.isVisible(), false);
  assert.equal(await bar.evaluate((el) => el.nextElementSibling.getBoundingClientRect().top), 0);
  await fullscreen(false);
  await bar.waitFor({ state: 'visible' });
  await checkTitleBar(page);
});

test('relaunch and activation restore Cinny from the tray', { timeout: 45000 }, async (t) => {
  const profile = mkdtempSync(join(tmpdir(), 'cinny-relaunch-'));
  writePreferences(profile, { trayEnabled: true, minimizeToTray: true, closeToTray: true });
  const app = await launch(profile);
  t.after(async () => {
    await app.close();
    rmSync(profile, { recursive: true, maxRetries: 3 });
  });
  const page = await app.firstWindow();
  await page.waitForURL(`${APP_URL}login/*`);
  await checkTitleBar(page);
  assert.equal(await app.evaluate(({ app: main }) => main.hasSingleInstanceLock()), true);
  assert.ok(await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.items.length));
  if (process.platform !== 'darwin') {
    const menuVisible = () =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMenuBarVisible());
    assert.equal(await menuVisible(), false);
    await app.evaluate(({ BrowserWindow }) => {
      const { webContents } = BrowserWindow.getAllWindows()[0];
      webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Alt' });
      webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Alt' });
    });
    assert.equal(await menuVisible(), false);
  }
  const { id, bounds } = await app.evaluate(async ({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    const normalBounds = window.getNormalBounds();
    window.maximize();
    await new Promise((resolve) => {
      window.once('hide', () => resolve());
      window.minimize();
    });
    return { id: window.id, bounds: normalBounds };
  });
  const { executablePath, args, env } = launchOptions(profile);
  await promisify(execFile)(executablePath, args, { env, timeout: 15000 });
  await page.waitForFunction(() => !document.hidden);
  await app.evaluate(({ app: main, BrowserWindow }, windowId) => {
    BrowserWindow.fromId(windowId).hide();
    main.emit('activate');
  }, id);
  await page.waitForFunction(() => !document.hidden);
  assert.deepEqual(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((window) => ({
        id: window.id,
        visible: window.isVisible(),
        minimized: window.isMinimized(),
        maximized: window.isMaximized(),
        bounds: window.getNormalBounds(),
      }))
    ),
    [{ id, visible: true, minimized: false, maximized: true, bounds }]
  );
  await checkTitleBar(page);
});

test(
  'Cinny handles authentication, session recovery and call permissions in Electron',
  { timeout: 60000 },
  async (t) => {
    const profile = mkdtempSync(join(tmpdir(), 'cinny-integration-'));
    const server = createServer(homeserver);
    let app;
    t.after(async () => {
      await app?.close();
      server.close();
      server.closeAllConnections();
      rmSync(profile, { recursive: true, maxRetries: 3 });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = `${APP_URL}login/${encodeURIComponent(base)}/`;
    const media = `${base}/_matrix/client/v1/media/download/test.invalid/file`;
    assert.equal((await fetch(media)).status, 401);
    app = await launch(profile);
    const page = await app.firstWindow();
    if (executable) {
      const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
      assert.equal(await app.evaluate(({ app: main }) => main.isPackaged), true);
      assert.equal(await app.evaluate(({ app: main }) => main.getVersion()), version);
    }
    await mockMediaDialogs(app, false);
    await page.waitForURL(`${APP_URL}login/*`);
    await checkNavigation(app, page, base);
    await page.goto(login);
    await page.locator('[name=usernameInput]').fill('alice');
    await page.locator('[name=passwordInput]').fill('wrong');
    await page.getByRole('button', { name: 'Login' }).click();
    await page.getByText('Invalid Username or Password.').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('client-sessions')), null);
    await checkAssets(page);
    assert.equal(await page.evaluate(capture, { video: true }), 'NotAllowedError');
    assert.equal(await app.evaluate(() => globalThis.prompts.length), 1);
    await mockMediaDialogs(app, true);
    assert.deepEqual(await page.evaluate(capture, { video: true }), [['video', 'live']]);
    assert.deepEqual(await page.evaluate(capture, { video: true }), [['video', 'live']]);
    assert.deepEqual(await page.evaluate(capture, { audio: true }), [['audio', 'live']]);
    assert.equal(await app.evaluate(() => globalThis.prompts.length), 2);

    await page.route(
      (url) => url.pathname.endsWith('/sync') && url.searchParams.get('since') === 'first',
      (route) => route.abort('connectionfailed'),
      { times: 1 }
    );
    await page.locator('[name=passwordInput]').fill('test');
    await page.getByRole('button', { name: 'Login' }).click();
    await page.waitForURL(`${APP_URL}home/`);
    await page.getByText('Welcome to Cinny').waitFor();
    await Promise.all([
      page.waitForRequest((req) => new URL(req.url()).searchParams.get('since') === 'second'),
      page.getByRole('button', { name: 'Retry' }).click(),
    ]);
    await checkMedia(page, media, 'alice');
    await checkTitleBar(page);
    await checkDesktopPreferences(page, profile);
    await checkThemeChanges(app, page);

    await page.goto(login);
    await checkTitleBarBackground(app, page, '#f2f2f2');
    const syncRequest = Promise.withResolvers();
    await page.route(
      (url) => url.pathname.endsWith('/sync') && url.searchParams.get('since') === 'second',
      (route) => syncRequest.resolve(route),
      { times: 1 }
    );
    await page.getByText('Continue with SSO').click();
    await page.waitForURL(`${APP_URL}home/`);
    await page.getByText('Welcome to Cinny').waitFor();
    await checkMedia(page, media, 'bob');
    await checkTitleBarBackground(app, page, '#f2f2f2');
    assert.equal(app.windows().length, 1);
    await checkTrayNotifications(app, page, await syncRequest.promise);

    const bounds = await app.evaluate(({ BrowserWindow, screen }) => {
      const main = BrowserWindow.getAllWindows()[0];
      const { x, y } = screen.getPrimaryDisplay().workArea;
      main.setBounds({ x: x + 24, y: y + 32, width: 900, height: 620 });
      main.maximize();
      return main.getNormalBounds();
    });
    await app.close();
    app = await launch(profile);
    const restored = await app.firstWindow();
    await mockMediaDialogs(app, true);
    await restored.route('https://test.invalid/.well-known/matrix/client', (route) =>
      route.fulfill({
        json: {
          'm.homeserver': { base_url: base },
          'org.matrix.msc4143.rtc_foci': [{ type: 'livekit', livekit_service_url: base }],
        },
      })
    );
    await restored.getByText('Choose an account to continue.').waitFor();
    assert.deepEqual(await restored.evaluate(() => window.cinnyDesktop.getPreferences()), {
      trayEnabled: true,
      minimizeToTray: false,
      closeToTray: true,
    });
    assert.equal(
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized()),
      true
    );
    assert.deepEqual(
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getNormalBounds()),
      bounds
    );
    const stores = await restored.evaluate(async () =>
      (await indexedDB.databases()).map((db) => db.name)
    );
    ['alice', 'bob'].forEach((user) => {
      assert.ok(stores.includes(`client@${user}:test.invalid`));
      assert.ok(stores.includes(`crypto@${user}:test.invalid::matrix-sdk-crypto`));
    });
    const [sync] = await Promise.all([
      restored.waitForRequest((req) => new URL(req.url()).pathname.endsWith('/sync')),
      restored.getByRole('button', { name: /alice/ }).click(),
    ]);
    assert.equal(new URL(sync.url()).searchParams.get('since'), 'second');
    await restored.getByText('Welcome to Cinny').waitFor();
    await checkMedia(restored, media, 'alice');
    await checkTitleBarBackground(app, restored, '#1a1916');
    await checkCall(app, restored, base);
  }
);
