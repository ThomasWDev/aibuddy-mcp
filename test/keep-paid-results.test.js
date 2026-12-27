'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFiles } = require('../src/files');
const { createContext } = require('../src/context');
const { callTool } = require('../src/tools');
const { runCli } = require('../src/cli');
const { fakeFetch, makeCtx } = require('./helpers');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'aibuddy-mcp-'));
const IMAGE = { 'POST /v2/image/generate': { status: 200, body: { images: [{ base64: 'aGk=', mimeType: 'image/png' }], request_id: 'r1' } } };

test('#8 ~ is the home folder, for the save folder and for image_path', async () => {
  const homeDir = tmp();
  const files = createFiles({ outputDir: '~/Pictures/AIBuddy', homeDir });
  assert.equal(await files.saveBase64('aGk=', 'image/png', 'x'), path.join(homeDir, 'Pictures', 'AIBuddy', 'x.png'));
  assert.equal((await files.loadImage({ image_path: '~/Pictures/AIBuddy/x.png' })).base64, 'aGk=');
  assert.equal(await createFiles({ outputDir: '~', homeDir }).saveBase64('aGk=', 'image/png', 'y'), path.join(homeDir, 'y.png'));
});

test('#8 only a leading ~ on its own is the home folder', async () => {
  const homeDir = tmp();
  const dir = path.join(tmp(), '~');
  assert.equal(await createFiles({ outputDir: dir, homeDir }).saveBase64('aGk=', 'image/png', 'x'), path.join(dir, 'x.png'));
  // A file sits where a careless replacement of ~ would look.
  fs.mkdirSync(`${homeDir}other`);
  fs.writeFileSync(path.join(`${homeDir}other`, 'x.png'), 'hi');
  await assert.rejects(createFiles({ homeDir }).loadImage({ image_path: '~other/x.png' }), /Could not read image_path/);
  assert.deepEqual(fs.readdirSync(homeDir), []);
});

test('#8 a save folder that cannot be made is reported before the paid call', async () => {
  const blocker = path.join(tmp(), 'file');
  fs.writeFileSync(blocker, 'x');
  for (const [tool, args] of [['generate_image', { prompt: 'p' }], ['edit_image', { prompt: 'p', image_base64: 'QUJD' }]]) {
    const { fetchImpl, calls } = fakeFetch(IMAGE);
    const ctx = createContext({ AIBUDDY_API_KEY: 'k', AIBUDDY_OUTPUT_DIR: path.join(blocker, 'art') }, { fetchImpl });
    const res = await callTool(tool, args, ctx);
    assert.equal(res.isError, true);
    assert.match(res.content[0].text, /Could not write to the save folder ".*art" \(ENOTDIR\)\. Nothing was generated or charged\./);
    assert.equal(calls.length, 0, tool);
  }
});

test('#8 a save folder that cannot be written to is reported before the paid call', { skip: process.getuid?.() === 0 && 'root can write anywhere' }, async () => {
  const dir = tmp();
  fs.chmodSync(dir, 0o500);
  const { fetchImpl, calls } = fakeFetch(IMAGE);
  const res = await callTool('generate_image', { prompt: 'p' }, createContext({ AIBUDDY_API_KEY: 'k', AIBUDDY_OUTPUT_DIR: dir }, { fetchImpl }));
  assert.match(res.content[0].text, /Could not write to the save folder ".*" \(EACCES\)\. Nothing was generated or charged\./);
  assert.equal(calls.length, 0);
});

test('#8 when writing fails afterwards, the paid image is still returned with the reason', async () => {
  const { ctx } = makeCtx(IMAGE);
  ctx.files.saveBase64 = async () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); };
  const res = await callTool('generate_image', { prompt: 'p' }, ctx);
  assert.equal(res.isError, false);
  assert.deepEqual(res.content[1], { type: 'image', data: 'aGk=', mimeType: 'image/png' });
  assert.match(res.content[0].text, /Could not save image 1 \(ENOSPC\)\./);
  assert.deepEqual(res.structuredContent.save_errors, ['Could not save image 1 (ENOSPC).']);
});

test('#8 the command line exits 1 when the image could not be saved', async () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'image-r1-1.png')); // a folder where the file should go
  let out = '';
  const code = await runCli(['image', 'fox', '--out', dir], { config: { AIBUDDY_API_KEY: 'k' }, stdout: { write: (s) => { out += s; } }, stderr: { write() {} }, fetchImpl: fakeFetch(IMAGE).fetchImpl });
  assert.equal(code, 1);
  assert.match(out, /Could not save image 1 \(EISDIR\)\./);
});

const JOBS = [['generate_video', 'POST /v2/video/generate'], ['generate_music', 'POST /v2/music/generate']];
const DOWN = { status: 503, body: { message: 'Service Unavailable' } };
const running = { status: 200, body: { task_id: 't1', status: 'processing' } };
const done = { status: 200, body: { task_id: 't1', status: 'completed', result_url: 'https://x/v.mp4' } };

test('#9 a failed check is tried again, and the finished job is returned', async () => {
  for (const [tool, route] of JOBS) {
    const { ctx, sleeps } = makeCtx({ [route]: running, 'GET /v2/tasks/t1': [DOWN, running, DOWN, done] });
    const res = await callTool(tool, { prompt: 'p', wait_seconds: 60 }, ctx);
    assert.equal(res.structuredContent.status, 'completed', tool);
    assert.equal(sleeps.length, 3);
  }
});

test('#9 a started job always answers with its task id, whatever the checks say', async () => {
  for (const [tool, route] of JOBS) {
    for (const [reply, reason, checks] of [[DOWN, /Service Unavailable/, 3], [{ status: 401, body: { error: 'INVALID_API_KEY' } }, /new key/, 1]]) {
      const { ctx, calls } = makeCtx({ [route]: running, 'GET /v2/tasks/t1': reply });
      const res = await callTool(tool, { prompt: 'p', wait_seconds: 10 }, ctx);
      assert.equal(res.isError, false);
      assert.equal(res.structuredContent.task_id, 't1');
      assert.equal(res.structuredContent.status, 'processing');
      assert.match(res.content[0].text, /The job was started, so do not start it again\./);
      assert.match(res.content[0].text, reason);
      assert.equal(calls.length, 1 + checks, 'an error that will not go away is not repeated');
    }
  }
});

test('#9 get_task repeats a failed check while it waits, and still reports the error', async () => {
  const ok = makeCtx({ 'GET /v2/tasks/t1': [DOWN, done] });
  assert.equal((await callTool('get_task', { task_id: 't1', wait_seconds: 10 }, ok.ctx)).structuredContent.status, 'completed');
  const down = makeCtx({ 'GET /v2/tasks/t1': DOWN });
  const res = await callTool('get_task', { task_id: 't1' }, down.ctx);
  assert.equal(res.isError, true);
  assert.equal(res.structuredContent.status, 503);
  assert.equal(down.calls.length, 1);
});
