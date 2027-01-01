// 새 버전 안내 메일 시험. 실제 코드를 메모리 DB(node:sqlite)와 가짜 GitHub · Resend 로 돌리고 날짜를 하루씩 넘겨,
// 누구에게 어떤 메일이 나가는지 그대로 봅니다. 서버 · 인터넷이 필요 없습니다: node --test tests/notice-auto.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../workers/pcb3d-api/${path}`, import.meta.url), 'utf8');
const worker = (await import(`data:text/javascript;base64,${Buffer.from(read('src/index.js')).toString('base64')}#notice`)).default;
const HOUR = 36e5;
const realNow = Date.now;
const ADMIN = 'admin@31ns.test';
const PUBLISHED = Date.parse('2026-12-28T05:36:00Z');

// D1과 같은 모양으로 감싼 메모리 DB. 쿼리의 ?1, ?2 … 자리에 순서대로 넣습니다.
function d1(db) {
  const statement = (sql, args = []) => {
    const named = () => Object.fromEntries(args.map((v, i) => [`?${i + 1}`, v]).filter(([k]) => new RegExp(`\\${k}(?!\\d)`).test(sql)));
    return {
      bind: (...values) => statement(sql, values),
      first: async () => db.prepare(sql).get(named()) ?? null,
      all: async () => ({ results: db.prepare(sql).all(named()) }),
      run: async () => ({ meta: { changes: Number(db.prepare(sql).run(named()).changes) } })
    };
  };
  return { prepare: (sql) => statement(sql), batch: (list) => Promise.all(list.map((q) => q.run())) };
}

let db, env, clock, mails, release, resendDown;
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
beforeEach(() => {
  db = new DatabaseSync(':memory:');
  db.exec(read('schema.sql'));
  clock = PUBLISHED; mails = []; resendDown = false;
  release = { tag_name: 'v0.2.0', name: 'PCB Viewer-Lite 0.2.0', published_at: new Date(PUBLISHED).toISOString(), body: '- **인쇄** 추가',
    assets: [{ name: 'Setup.exe', size: 1, url: 'https://api.github.com/x' }] };
  env = { DB: d1(db), SITE_ORIGIN: 'https://31ns.kr', WORKER_ORIGIN: 'https://w.test', ADMIN_EMAIL: ADMIN, MAIL_FROM: 'noreply@31ns.test',
    ADMIN_SECRET: 'secret', GITHUB_TOKEN: 't', RESEND_API_KEY: 'k', RELEASE_REPO: 'o/pcb3d', VIEWER_RELEASE_REPO: 'o/viewer', NOTICE_DELAY_HOURS: '20', RETENTION_DAYS: '365' };
});
Date.now = () => clock;
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  // 이 시험은 PCB Viewer만 봅니다. 3D Builder 쪽은 동의자가 없어 아무 메일도 나가지 않습니다.
  if (url.startsWith('https://api.github.com/')) return new Response(JSON.stringify(release));
  assert.ok(url.startsWith('https://api.resend.com/'), url);
  if (resendDown) return new Response('down', { status: 500 });
  const sent = [].concat(JSON.parse(init.body));
  mails.push(...sent.map((m) => ({ to: m.to[0], subject: m.subject, html: m.html })));
  return new Response('{}');
};

const consent = (email, at, lang = 'ko') => db.prepare('insert into update_subscribers (product, email, lang, created_at) values (?, ?, ?, ?)').run('viewer', email, lang, at);
// 하루 한 번(03:00 KST) 도는 점검을 그 시각으로 실행하고, 그때 나간 메일만 돌려줍니다.
async function daily(day) {
  clock = Date.parse('2026-12-28T18:00:00Z') + day * 24 * HOUR;
  const before = mails.length; const jobs = [];
  await worker.scheduled({}, env, { waitUntil: (p) => jobs.push(p) });
  await Promise.all(jobs);
  return mails.slice(before);
}
const adminPage = async () => (await worker.fetch(new Request('https://w.test/admin/notify?p=viewer',
  { headers: { Authorization: `Basic ${btoa('a:secret')}` } }), env, {})).text();

test('나온 뒤에 동의한 사람에게는 그 버전 안내가 나가지 않는다(2026-12 결함)', async () => {
  assert.deepEqual(await daily(0), []);
  consent('later@example.com', PUBLISHED + 30 * HOUR);
  for (let day = 1; day <= 4; day++) assert.deepEqual(await daily(day), [], `${day}일째`);
  const html = await adminPage();
  assert.match(html, /알림 받기 동의: <b>1명<\/b> · 이 버전 안내 대상: <b>0명<\/b>/);
  assert.match(html, /자동 발송: <b>없음<\/b>/);
  assert.match(html, /<button disabled>/);
});

test('예전 코드가 남긴 일정이 있어도 나온 뒤에 동의한 사람에게는 나가지 않는다', async () => {
  db.prepare('insert into notice_plans (tag, detected_at) values (?, ?)').run('viewer:v0.2.0', PUBLISHED + 12 * HOUR);
  consent('later@example.com', PUBLISHED + 30 * HOUR);
  for (let day = 2; day <= 4; day++) assert.deepEqual(await daily(day), []);
});

test('나오기 전에 동의한 사람에게만: 첫날 관리자 예고, 다음 날 한 번 발송', async () => {
  consent('before@example.com', PUBLISHED - HOUR);
  consent('english@example.com', PUBLISHED - HOUR, 'en');
  consent('later@example.com', PUBLISHED + HOUR);
  const preview = await daily(0);
  assert.deepEqual(preview.map((m) => m.to), [ADMIN]);
  assert.match(preview[0].subject, /자동 발송 예정 \(2명\)/);
  const sent = await daily(1);
  assert.deepEqual(sent.map((m) => m.to).sort(), ['before@example.com', 'english@example.com']);
  const ko = sent.find((m) => m.to.startsWith('before'));
  assert.match(ko.subject, /PCB Viewer-Lite 0\.2\.0 업데이트 안내/);
  assert.match(ko.html, /• 인쇄 추가/); assert.match(ko.html, /unsubscribe/);
  assert.doesNotMatch(sent.find((m) => m.to.startsWith('english')).html, /[가-힣]/);
  assert.deepEqual(await daily(2), []);
});

test('나온 뒤에 동의한 사람도 다음 버전부터는 안내를 받는다', async () => {
  consent('later@example.com', PUBLISHED + HOUR);
  await daily(0); await daily(1);
  release = { ...release, tag_name: 'v0.3.0', name: 'PCB Viewer-Lite 0.3.0', published_at: new Date(PUBLISHED + 60 * HOUR).toISOString() };
  assert.deepEqual((await daily(3)).map((m) => m.to), [ADMIN]);
  assert.deepEqual((await daily(4)).map((m) => m.to), ['later@example.com']);
});

test('관리자 예고 메일이 실패하면 발송하지 않고, 다음 점검에서 예고부터 다시 한다', async () => {
  consent('before@example.com', PUBLISHED - HOUR);
  resendDown = true; assert.deepEqual(await daily(0), []);
  resendDown = false;
  assert.deepEqual((await daily(1)).map((m) => m.to), [ADMIN]);
  assert.deepEqual((await daily(2)).map((m) => m.to), ['before@example.com']);
});

test('예고를 보고 취소하면 나가지 않는다', async () => {
  consent('before@example.com', PUBLISHED - HOUR);
  const [preview] = await daily(0);
  const link = /href="([^"]*cancel-notice[^"]*)"/.exec(preview.html)[1].replaceAll('&amp;', '&');
  assert.equal((await worker.fetch(new Request(link, { method: 'POST' }), env, {})).status, 200);
  assert.deepEqual(await daily(1), []); assert.deepEqual(await daily(2), []);
});

test.after(() => { Date.now = realNow; });
