'use strict';

// #4: the API key rides every request as X-AIBuddy-API-Key, so a base URL that
// is not https would send it in cleartext. Refuse it at startup; loopback hosts
// stay allowed for local gateway development and the test helpers.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createApiClient, normaliseBaseUrl, DEFAULT_BASE_URL } = require('../src/api');
const { ConfigError } = require('../src/errors');
const { runCli } = require('../src/cli');

test('a plain http base URL is refused with a message that names the fix', () => {
  for (const url of ['http://api.example.com', 'http://api.example.com/production/', 'HTTP://API.EXAMPLE.COM']) {
    assert.throws(() => createApiClient({ apiKey: 'k', baseUrl: url }), (err) => {
      assert.ok(err instanceof ConfigError, url);
      assert.match(err.message, /AIBUDDY_API_URL must use https/);
      assert.doesNotMatch(err.message, /\bk\b/, 'never echo the key');
      return true;
    });
  }
});

test('other schemes and unparseable values are refused too', () => {
  for (const url of ['ftp://api.example.com', 'api.example.com', 'not a url']) {
    assert.throws(() => normaliseBaseUrl(url), ConfigError, url);
  }
});

test('https and loopback http are accepted, and the default is unchanged', () => {
  assert.equal(normaliseBaseUrl('https://x.test/production/'), 'https://x.test/production');
  for (const url of ['http://127.0.0.1:3000', 'http://localhost:8080/v2', 'http://[::1]:9000']) {
    assert.doesNotThrow(() => normaliseBaseUrl(url), url);
  }
  assert.equal(normaliseBaseUrl(undefined), DEFAULT_BASE_URL);
  assert.equal(normaliseBaseUrl('  '), DEFAULT_BASE_URL);
});

test('cli: an http AIBUDDY_API_URL exits 2 with the message and never calls the network', async () => {
  let calls = 0;
  let err = '';
  const code = await runCli(['models'], {
    config: { AIBUDDY_API_KEY: 'k', AIBUDDY_API_URL: 'http://api.example.com' },
    stdout: { write() {} },
    stderr: { write: (c) => { err += c; } },
    fetchImpl: async () => { calls += 1; throw new Error('network reached'); },
  });
  assert.equal(code, 2);
  assert.equal(calls, 0);
  assert.match(err, /AIBUDDY_API_URL must use https/);
});

test('bin: serve with an http AIBUDDY_API_URL exits non-zero with the message, not a stack', async () => {
  const bin = path.join(__dirname, '..', 'bin', 'aibuddy-mcp.js');
  const child = spawn(process.execPath, [bin], {
    env: { PATH: process.env.PATH, AIBUDDY_API_URL: 'http://api.example.com' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (c) => { stderr += c; });
  child.stdin.end();
  const code = await new Promise((r) => child.on('close', r));
  assert.notEqual(code, 0);
  assert.match(stderr, /AIBUDDY_API_URL must use https/);
  assert.doesNotMatch(stderr, /\n\s+at /, 'a configuration error prints one line, not a stack trace');
});
