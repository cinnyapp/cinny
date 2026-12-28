import assert from 'node:assert/strict';
import { test } from 'node:test';
import { navigation, isLoginCallback, isAppFrame } from '../dist/navigation.js';
import { APP_URL } from '../dist/protocol.js';

const login = `${APP_URL}login/example.org`;

test('restricts permissions to Cinny and its bundled call frame', () => {
  const widget = 'public/element-call/index.html';
  assert.equal(isAppFrame(APP_URL, undefined, true), false);
  assert.equal(isAppFrame(APP_URL, 'https://example.org/', true), false);
  assert.equal(isAppFrame(APP_URL, `in.cinny.desktop://app.invalid/${widget}`, false), false);
  assert.equal(isAppFrame(APP_URL, `${APP_URL}${widget}.other`, false), false);
  assert.equal(isAppFrame(APP_URL, login, false), false);
  assert.equal(isAppFrame(APP_URL, login, true), true);
  assert.equal(isAppFrame(APP_URL, `${APP_URL}${widget}?widgetId=call-embed`, false), true);
});

const sso = (callback) =>
  `https://id.example.org/_matrix/client/v3/login/sso/redirect/provider?redirectUrl=${encodeURIComponent(
    callback
  )}`;

test('blocks unsafe URLs, lookalike origins and invalid SSO requests', () => {
  [
    ...['file', 'javascript', 'data', 'about'].map((scheme) => `${scheme}:test`),
    'in.cinny.desktop://app.evil/home',
    'in.cinny.desktop://app:1234/',
    'https://example.org@evil.invalid/',
    'invalid',
    sso('https://evil.invalid/'),
    sso(`${APP_URL}login/other.org`),
    sso(`${APP_URL}home/`),
    'https://example.org/auth/m.login.sso/fallback/web',
  ].forEach((url) => assert.equal(navigation(url, APP_URL, login), 'deny', url));
  assert.equal(navigation(sso(login), APP_URL, `${APP_URL}home/`), 'deny');
});

test('only accepts a login token at the expected callback', () => {
  [
    login,
    `${login}?loginToken=`,
    `${login}?loginToken=a&loginToken=b`,
    `${APP_URL}login/other.org?loginToken=a`,
    'https://evil.invalid/?loginToken=a',
  ].forEach((url) => assert.equal(isLoginCallback(url, login), false, url));
  assert.equal(isLoginCallback(`${login}?loginToken=abc`, login), true);
});

test('keeps app and development routes internal and sends ordinary links outside', () => {
  const dev = 'http://127.0.0.1:5173/';
  assert.equal(navigation(login, APP_URL, APP_URL), 'internal');
  assert.equal(navigation(`${dev}home/`, dev, dev), 'internal');
  ['http://127.0.0.1:5174/', 'https://cinny.in/', 'mailto:test@example.org'].forEach((url) =>
    assert.equal(navigation(url, dev, dev), 'external')
  );
});

test('recognizes login, registration, hash routing and account verification', () => {
  assert.deepEqual(navigation(sso(login), APP_URL, `${login}/`), { callback: login });
  assert.deepEqual(navigation(sso(login), APP_URL, `${APP_URL}register/example.org`), {
    callback: login,
  });
  const hashLogin = `${APP_URL}#/login/example.org`;
  assert.deepEqual(navigation(sso(hashLogin), APP_URL, hashLogin), { callback: hashLogin });
  assert.equal(isLoginCallback(`${APP_URL}?loginToken=test#/login/example.org`, hashLogin), true);
  assert.equal(
    navigation('https://example.org/auth/m.login.sso/fallback/web?session=abc', APP_URL, APP_URL),
    'verify'
  );
});
