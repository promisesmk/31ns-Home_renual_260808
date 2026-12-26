// 기술 노트 승인 시험. GitHub를 흉내 내므로 서버 · 인터넷이 필요 없습니다: node --test tests/notes-approve.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../workers/pcb3d-api/src/index.js', import.meta.url), 'utf8');
const worker = (await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`)).default;
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const REPO = 'owner/site';
const SHA = 'a'.repeat(40);
const env = {
  SITE_ORIGIN: 'https://31ns.kr', NOTES_REPO: REPO, NOTES_APPROVE_SECRET: 's3cret', NOTES_APP_ID: '1', NOTES_APP_INSTALLATION_ID: '2',
  NOTES_APP_PRIVATE_KEY: privateKey.export({ type: 'pkcs1', format: 'pem' })
};
let pull, files, mergeStatus, merges;
beforeEach(() => {
  pull = { title: '기술 노트: <시험> 글', state: 'open', merged: false, changed_files: 2, base: { ref: 'main' },
    head: { sha: SHA, ref: 'notes/2027-01-09-x', repo: { full_name: REPO } } };
  files = [{ filename: 'content/notes/2027-01-09-x.md', status: 'added' }, { filename: 'index.html', status: 'modified' }];
  mergeStatus = 200; merges = [];
});
globalThis.fetch = async (url, init = {}) => {
  const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });
  if (url.endsWith('/access_tokens')) return reply({ token: 'tok', expires_at: new Date(Date.now() + 36e5).toISOString() });
  assert.ok(url.startsWith(`https://api.github.com/repos/${REPO}/pulls/7`), url);
  assert.equal(init.headers.Authorization, 'Bearer tok');
  if (url.endsWith('/merge')) { merges.push({ method: init.method, ...JSON.parse(init.body) }); return reply({}, mergeStatus); }
  return reply(url.includes('/files') ? files : pull);
};
const future = Math.floor(Date.now() / 1000) + 3600;
function call(method = 'GET', { pr = '7', sha = SHA, exp = future, t, e = env } = {}) {
  t ??= createHmac('sha256', 's3cret').update(`notes-approve:${pr}:${sha}:${exp}`).digest('base64url');
  return worker.fetch(new Request(`https://w.dev/admin/notes-approve?${new URLSearchParams({ pr, sha, exp, t })}`, { method }), e, {});
}

test('링크를 열기만 하면 공개되지 않고, 제목과 공개하기 버튼이 보인다', async () => {
  const res = await call(); const html = await res.text();
  assert.equal(res.status, 200); assert.match(html, /공개하기<\/button>/); assert.match(html, /&lt;시험&gt; 글/); assert.equal(merges.length, 0);
});
test('공개하기를 누르면 메일에 적힌 커밋 그대로 Merge한다', async () => {
  const res = await call('POST');
  assert.equal(res.status, 200); assert.deepEqual(merges, [{ method: 'PUT', sha: SHA, merge_method: 'merge' }]);
});
test('서명이 틀리거나, 값을 바꾸거나, 비밀값이 없으면 거절한다', async () => {
  const other = createHmac('sha256', 's3cret').update(`notes-approve:8:${SHA}:${future}`).digest('base64url');
  assert.equal((await call('POST', { t: 'x' })).status, 403);
  assert.equal((await call('POST', { t: other })).status, 403);
  assert.equal((await call('POST', { e: { ...env, NOTES_APPROVE_SECRET: '' } })).status, 403);
  assert.equal(merges.length, 0);
});
test('기한이 지나면 거절한다', async () => {
  assert.equal((await call('POST', { exp: 1700000000 })).status, 410); assert.equal(merges.length, 0);
});
test('이미 공개했거나, 닫혔거나, 글이 바뀌었으면 다시 Merge하지 않는다', async () => {
  pull.merged = true; assert.match(await (await call('POST')).text(), /이미 공개한/);
  pull.merged = false; pull.state = 'closed'; assert.equal((await call('POST')).status, 409);
  pull.state = 'open'; pull.head.sha = 'b'.repeat(40); assert.equal((await call('POST')).status, 409);
  assert.equal(merges.length, 0);
});
test('글이 아닌 파일 · 다른 브랜치 · 복사본 저장소의 요청은 거절한다', async () => {
  for (const f of ['.github/workflows/deploy.yml', 'workers/pcb3d-api/src/index.js', 'content/notes/../x.md']) {
    files[1] = { filename: f, status: 'modified' }; assert.equal((await call('POST')).status, 409, f);
  }
  files[1] = { filename: 'index.html', status: 'removed' }; assert.equal((await call('POST')).status, 409);
  files[1] = { filename: 'index.html', status: 'modified' };
  pull.head.ref = 'feature'; assert.equal((await call('POST')).status, 409);
  pull.head.ref = 'notes/x'; pull.head.repo.full_name = 'evil/site'; assert.equal((await call('POST')).status, 409);
  assert.equal(merges.length, 0);
});
test('GitHub가 Merge를 거절하면 공개했다고 하지 않는다', async () => {
  mergeStatus = 409; const res = await call('POST');
  assert.equal(res.status, 409); assert.match(await res.text(), /공개하지 못했습니다/);
});
test('승인 권한이 아직 없으면 GitHub로 안내한다', async () => {
  assert.equal((await call('GET', { e: { ...env, NOTES_APP_ID: '' } })).status, 503);
});
