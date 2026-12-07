const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../../backend/Code.gs'), 'utf8');
const testToken = 'token-for-local-test';
const responseBody = '僅供測試的 GitHub 回應內文';

function mockBackend({token = testToken, status = 204} = {}) {
  const properties = new Map(token ? [['GITHUB_TOKEN', token]] : []);
  const calls = [];
  const clock = {now: Date.parse('2026-12-07T00:00:00.000Z')};
  let locked = false;
  const lock = {
    waitLock() { assert.equal(locked, false); locked = true; },
    releaseLock() { assert.equal(locked, true); locked = false; }
  };
  const scriptProperties = {
    getProperty(key) {
      if (key === 'LAST_REFRESH_AT') assert.equal(locked, true);
      return properties.get(key) ?? null;
    },
    setProperty(key, value) {
      assert.equal(locked, true);
      properties.set(key, value);
    }
  };
  const ctx = vm.createContext({
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [clock.now])); }
      static now() { return clock.now; }
    },
    PropertiesService: {getScriptProperties: () => scriptProperties},
    LockService: {getScriptLock: () => lock},
    UrlFetchApp: {
      fetch(url, options) {
        assert.equal(locked, true);
        calls.push({url, options});
        return {getResponseCode: () => status, getContentText: () => responseBody};
      }
    },
    ContentService: {
      MimeType: {JSON: 'application/json'},
      createTextOutput(body) {
        return {
          setMimeType(type) {
            assert.equal(type, 'application/json');
            return body;
          }
        };
      }
    }
  });
  vm.runInContext(source, ctx);
  function refresh() {
    const output = ctx.doGet({parameter: {action: 'refresh'}});
    assert.equal(locked, false);
    return JSON.parse(output);
  }
  return {ctx, refresh, calls, properties, clock};
}

test('未設定權杖時 refresh 路由回傳指定錯誤', () => {
  const {refresh, calls} = mockBackend({token: null});
  assert.deepEqual(refresh(), {ok: false, error: 'refresh not configured'});
  assert.equal(calls.length, 0);
});

test('refresh 路由透過 GitHub API 觸發 main 的分析並記錄毫秒時間', () => {
  const {refresh, calls, properties, clock} = mockBackend();
  assert.deepEqual(refresh(), {
    ok: true, triggered: true, lastRefreshAt: new Date(clock.now).toISOString(), retryAfter: 300
  });
  assert.equal(properties.get('LAST_REFRESH_AT'), String(clock.now));
  assert.equal(calls.length, 1);
  const {url, options} = calls[0];
  assert.equal(url, 'https://api.github.com/repos/qwe111370-del/cardsort-replication/actions/workflows/analyze.yml/dispatches');
  assert.equal(options.method.toLowerCase(), 'post');
  assert.equal(options.contentType, 'application/json');
  assert.deepEqual(JSON.parse(options.payload), {ref: 'main'});
  assert.equal(options.headers.Authorization, 'Bearer ' + testToken);
  assert.equal(options.headers.Accept, 'application/vnd.github+json');
  assert.equal(options.headers['X-GitHub-Api-Version'], '2022-11-28');
  assert.equal(options.muteHttpExceptions, true);
});

test('五分鐘內再次要求更新只回傳剩餘秒數，冷卻屆滿可再次觸發', () => {
  const {refresh, calls, properties, clock} = mockBackend();
  const first = refresh();
  assert.equal(first.triggered, true);
  clock.now += 1234;
  assert.deepEqual(refresh(), {ok: true, triggered: false, lastRefreshAt: first.lastRefreshAt, retryAfter: 299});
  assert.equal(calls.length, 1);
  assert.equal(properties.get('LAST_REFRESH_AT'), String(Date.parse(first.lastRefreshAt)));
  clock.now = Date.parse(first.lastRefreshAt) + 300000;
  assert.equal(refresh().triggered, true);
  assert.equal(calls.length, 2);
});

test('GitHub 回應 401 時，錯誤不含權杖或回應內文，且不進入冷卻', () => {
  const {ctx, refresh, calls, properties} = mockBackend({status: 401});
  assert.throws(() => ctx.refreshResults(), err => {
    assert.match(err.message, /401/);
    assert.ok(!err.message.includes(testToken));
    assert.ok(!err.message.includes(responseBody));
    return true;
  });
  const result = refresh();
  assert.equal(result.ok, false);
  assert.equal(typeof result.error, 'string');
  assert.ok(!JSON.stringify(result).includes(testToken));
  assert.ok(!JSON.stringify(result).includes(responseBody));
  assert.equal(properties.has('LAST_REFRESH_AT'), false);
  assert.equal(calls.length, 2);
});
