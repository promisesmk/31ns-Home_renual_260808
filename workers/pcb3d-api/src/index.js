// Download server for PCB 3D Builder and PCB Viewer-Lite (Cloudflare Worker + D1). Overview: docs/PCB3D-DOWNLOAD.md
//
// Two products share this server (PRODUCTS below). Visitor endpoints take `product` ('pcb3d' | 'viewer');
// a missing value means 'pcb3d'. The file sent by /download is decided by the request the code belongs to.
//
// Visitor
//   GET  /api/release        latest release info from the private GitHub repo (no file URLs)
//   POST /api/request        leave a question / use case → one-time download code sent by email
//   POST /api/resend-code    send a new code for the same request (old unused codes stop working)
//   POST /api/code-check     tells whether a code can still be used (does not consume it)
//   POST /download           form post with the code → consumes it and streams the installer
//   GET  /manual             user manual PDF (no code needed)
//   GET  /api/qna            approved, publish-consented posts for the static Q&A pages
//   POST /api/inquiry        development inquiry from the main page form → saved and mailed to ADMIN_EMAIL
//   GET/POST /unsubscribe?e=&t= stop update notices (signed link in every notice; POST also serves one-click unsubscribe)
// Operator
//   GET/POST /admin/r/:id?t= review one post (signed link from the notification mail; no password)
//   GET  /admin              list of posts (HTTP Basic, password = ADMIN_SECRET)
//   GET/POST /admin/notify   send the new-version notice to subscribers, once per release tag (HTTP Basic)
//   GET/POST /admin/cancel-notice?tag=&t= stop the automatic notice for one release (signed link in the preview mail)
//   GET/POST /admin/notes-approve?pr=&sha=&exp=&t= publish one Technical Notes draft = merge its pull request
//                            (signed link in the draft mail; bound to one commit and an expiry; GET never publishes)
// Cron: personal data (email, company) is cleared after RETENTION_DAYS; old codes are deleted.
//   Update-notice subscribers (opt-in) are kept until they unsubscribe.
//   New release: the first daily run mails a preview to ADMIN_EMAIL; a run at least NOTICE_DELAY_HOURS later
//   sends the notice to subscribers unless it was cancelled or already sent by hand.

const PRODUCTS = {
  pcb3d: { id: 'pcb3d', name: 'PCB 3D Builder', path: '/pcb-3d-builder/', repo: (env) => env.RELEASE_REPO },
  viewer: { id: 'viewer', name: 'PCB Viewer-Lite', path: '/pcb-viewer/', repo: (env) => env.VIEWER_RELEASE_REPO || 'promisesmk/PCB-Viewer-Releases' }
};
const productOf = (id) => (Object.hasOwn(PRODUCTS, String(id ?? '')) ? PRODUCTS[id] : PRODUCTS.pcb3d);
const productUrl = (env, product, lang) => `${env.SITE_ORIGIN}${lang === 'en' ? '/en' : ''}${product.path}`;
// notices / notice_plans key and signed-link subject. pcb3d keeps the plain value it always had, so earlier
// records and links stay valid; the prefix keeps equal tags (or emails) of the two products apart.
const scoped = (product, value) => (product.id === 'pcb3d' ? value : `${product.id}:${value}`);

const CATEGORIES = ['question', 'usecase', 'feature'];
const CATEGORY_KO = { question: '질문', usecase: '활용 사례', feature: '기능 요청' };
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const LIMIT_PER_EMAIL = 3;
const LIMIT_PER_IP = 5;
const MAX_CODES_PER_REQUEST = 3;   // first code + 2 resends
const RESEND_INTERVAL = 30 * 1000;
const INQUIRY_LIMIT_PER_IP = 10;
const DAY = 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

// ---------- small helpers ----------

const now = () => Date.now();

function randomString(length, alphabet) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
}

function newCode() {
  const raw = randomString(8, CODE_ALPHABET);
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

function normalizeCode(value) {
  const raw = String(value || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  return raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : null;
}

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function esc(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function clean(value, max) {
  return String(value ?? '').replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }
  });
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim());
  if (!origin || !allowed.includes(origin)) return {};
  return { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST',
    'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}

function page(status, title, bodyHtml, { lang = 'ko' } = {}) {
  const html = `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${esc(title)}</title>
<style>body{font-family:system-ui,-apple-system,"Apple SD Gothic Neo",sans-serif;max-width:720px;margin:8vh auto;padding:0 20px;color:#1d1d1f;line-height:1.7}
h1{font-size:22px}p,li{color:#3a3a42}.box{border:1px solid #ddd;border-radius:10px;padding:16px 18px;margin:16px 0;white-space:pre-wrap;word-break:break-word}
label{display:block;font-weight:600;margin:14px 0 6px}input[type=text],textarea{width:100%;box-sizing:border-box;font:inherit;padding:10px;border:1px solid #ccc;border-radius:8px}
textarea{min-height:140px}button{font:inherit;padding:10px 18px;border-radius:8px;border:1px solid #1d1d1f;background:#1d1d1f;color:#fff;cursor:pointer;margin:6px 6px 0 0}
button.secondary{background:#fff;color:#1d1d1f}button:disabled{background:#ccc;border-color:#ccc;color:#666;cursor:not-allowed}.muted{color:#777;font-size:14px}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid #eee;padding:8px 6px;text-align:left;vertical-align:top}
.tag{display:inline-block;font-size:12px;padding:2px 8px;border-radius:99px;background:#eee}.ok{background:#d9f2e3}.no{background:#f6dcdc}a{color:#0b5cad}</style>
<h1>${esc(title)}</h1>${bodyHtml}</html>`;
  return new Response(html, {
    status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }
  });
}

function backLink(env, lang, product) {
  const text = lang === 'en' ? 'Back to the download page' : '다운로드 페이지로 돌아가기';
  return `<p><a href="${esc(productUrl(env, product, lang))}#download">${text}</a></p>`;
}

// ---------- GitHub release (private repo, token stays on the server) ----------

const FAKE_RELEASES = {
  pcb3d: {
    // 먼 미래 날짜: 시험 중에 동의한 계정이 '나오기 전에 동의한 사람'이 되어 안내 대상에 들어감(viewer는 그 반대)
    tag: 'v0.0-dev', name: 'PCB 3D Builder (로컬 시험)', publishedAt: '2099-01-01T00:00:00Z',
    installer: { name: 'PCB3D_Builder_Setup_DEV.txt', size: 64, apiUrl: 'fake:installer' },
    manual: { name: 'PCB3D_Builder_Manual_DEV.txt', size: 48, apiUrl: 'fake:manual' }
  },
  viewer: {
    tag: 'v0.0-dev', name: 'PCB Viewer-Lite (로컬 시험)', publishedAt: '2026-01-01T00:00:00Z',
    installer: { name: 'PCB_Viewer-Lite_Setup_DEV.txt', size: 64, apiUrl: 'fake:viewer-installer' },
    manual: null
  }
};

// GitHub 인증. 두 가지 방식을 받습니다.
//  1) GitHub App (권장, 만료 없음): GITHUB_APP_ID · GITHUB_APP_INSTALLATION_ID · GITHUB_APP_PRIVATE_KEY(PEM)
//     → 요청 때마다 1시간짜리 설치 토큰을 새로 받아 씁니다. 앱 개인 키는 만료되지 않습니다.
//  2) 개인 토큰 GITHUB_TOKEN (예전 방식, 만든 사람이 정한 날 만료)
function githubConfigured(env) {
  return Boolean((env.GITHUB_APP_ID && env.GITHUB_APP_INSTALLATION_ID && env.GITHUB_APP_PRIVATE_KEY) || env.GITHUB_TOKEN);
}

const ghB64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ghB64urlText = (text) => ghB64url(new TextEncoder().encode(text));

function derLength(n) {
  if (n < 0x80) return [n];
  const out = [];
  while (n > 0) { out.unshift(n & 0xff); n >>= 8; }
  return [0x80 | out.length, ...out];
}

// GitHub가 주는 키는 PKCS#1("BEGIN RSA PRIVATE KEY"), WebCrypto는 PKCS#8만 읽으므로 감싸서 넘깁니다.
function pemToPkcs8(pem) {
  const isPkcs1 = /BEGIN RSA PRIVATE KEY/.test(pem);
  const body = String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  if (!isPkcs1) return der;
  const algo = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const octet = [0x04, ...derLength(der.length)];
  const inner = [0x02, 0x01, 0x00, ...algo, ...octet];
  const total = inner.length + der.length;
  const out = new Uint8Array(1 + derLength(total).length + total);
  out.set([0x30, ...derLength(total), ...inner]);
  out.set(der, out.length - der.length);
  return out;
}

const appTokenCache = new Map(); // 앱 번호:설치 번호 → { token, expiresAt(ms) } — 같은 Worker 인스턴스 안에서만 재사용

async function appInstallationToken({ appId, installationId, privateKey }) {
  const cacheKey = `${appId}:${installationId}`;
  const cached = appTokenCache.get(cacheKey);
  if (cached && cached.expiresAt - Date.now() > 5 * 60 * 1000) return cached.token;
  const iat = Math.floor(Date.now() / 1000) - 60;
  const header = ghB64urlText(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = ghB64urlText(JSON.stringify({ iat, exp: iat + 9 * 60, iss: String(appId) }));
  const key = await crypto.subtle.importKey('pkcs8', pemToPkcs8(privateKey),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${payload}`));
  const res = await fetch(`https://api.github.com/app/installations/${installationId}/access_tokens`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${header}.${payload}.${ghB64url(sig)}`, Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'pcb3d-api (31ns.kr)' }
  });
  if (!res.ok) throw new Error(`github app token ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  appTokenCache.set(cacheKey, { token: data.token, expiresAt: Date.parse(data.expires_at) || Date.now() + 50 * 60 * 1000 });
  return data.token;
}

async function githubHeaders(env, accept) {
  const useApp = env.GITHUB_APP_ID && env.GITHUB_APP_INSTALLATION_ID && env.GITHUB_APP_PRIVATE_KEY;
  const token = useApp ? await appInstallationToken({
    appId: env.GITHUB_APP_ID, installationId: env.GITHUB_APP_INSTALLATION_ID, privateKey: env.GITHUB_APP_PRIVATE_KEY
  }) : env.GITHUB_TOKEN;
  return { Authorization: `Bearer ${token}`, Accept: accept,
    'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'pcb3d-api (31ns.kr)' };
}

// 마지막으로 설치 파일을 찾지 못한 이유(상태 점검 메일에 씀)
const lastReleaseProblem = {}; // 제품 id → 이유

async function latestRelease(env, product) {
  const repo = product.repo(env);
  if (!githubConfigured(env)) {
    lastReleaseProblem[product.id] = 'GitHub 인증 정보가 서버에 없습니다';
    return env.DEV_FAKE_RELEASE === '1' ? FAKE_RELEASES[product.id] : null;
  }
  const cache = caches.default;
  const cacheKey = new Request(`https://pcb3d-api.internal/release/${repo}`);
  const hit = await cache.match(cacheKey);
  if (hit) return hit.json();

  let res;
  try {
    res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`,
      { headers: await githubHeaders(env, 'application/vnd.github+json') });
  } catch (e) {
    lastReleaseProblem[product.id] = `GitHub 인증 실패: ${e?.message || e}`;
    console.log(`[release] ${lastReleaseProblem[product.id]}`);
    return null;
  }
  if (!res.ok) {
    lastReleaseProblem[product.id] = res.status === 401
      ? 'GitHub 토큰이 만료되었거나 잘못되었습니다 (401)'
      : `GitHub 응답 ${res.status} (저장소 ${repo})`;
    console.log(`[release] ${lastReleaseProblem[product.id]}`);
    return null;
  }
  const rel = await res.json();
  const pick = (re) => {
    const a = (rel.assets || []).find((x) => re.test(x.name));
    return a ? { name: a.name, size: a.size, apiUrl: a.url } : null;
  };
  const release = { tag: rel.tag_name, name: rel.name || rel.tag_name, publishedAt: rel.published_at,
    notes: rel.body || '', installer: pick(/\.exe$/i), manual: pick(/\.pdf$/i) };
  if (!release.installer) {
    lastReleaseProblem[product.id] = `최신 릴리스 ${release.tag}에 설치 파일(.exe)이 없습니다`;
    return null;
  }
  lastReleaseProblem[product.id] = null;
  await cache.put(cacheKey, new Response(JSON.stringify(release), { headers: { 'Cache-Control': 'max-age=600' } }));
  return release;
}

// Returns a streaming Response body source for one release asset, or null if it cannot be fetched.
async function openAsset(env, asset) {
  if (asset.apiUrl.startsWith('fake:')) {
    return new Response({
      'fake:installer': 'This is a local test file, not the real PCB 3D Builder installer.\n',
      'fake:viewer-installer': 'This is a local test file, not the real PCB Viewer-Lite installer.\n'
    }[asset.apiUrl] || 'Local test manual placeholder.\n');
  }
  // GitHub answers with a redirect to a short-lived storage URL. Follow it here so neither the
  // token nor the reusable URL ever reaches the browser.
  const first = await fetch(asset.apiUrl, { headers: await githubHeaders(env, 'application/octet-stream'), redirect: 'manual' });
  let res = first;
  if (first.status >= 300 && first.status < 400) {
    const location = first.headers.get('Location');
    if (!location) return null;
    res = await fetch(location);
  }
  return res.ok && res.body ? res : null;
}

function fileResponse(upstream, fileName, size) {
  const headers = new Headers({
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${String(fileName).replace(/[^A-Za-z0-9._-]/g, '_')}"`,
    'Cache-Control': 'no-store, private', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff'
  });
  const length = upstream.headers.get('Content-Length') || (size ? String(size) : null);
  if (length) headers.set('Content-Length', length);
  // Piped through without buffering, so a ~180MB installer does not hit Worker memory limits.
  return new Response(upstream.body, { status: 200, headers });
}

// ---------- spam check, mail ----------

async function turnstileOk(env, token, ip) {
  if (!env.TURNSTILE_SECRET || !token) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    const data = await res.json();
    return data.success === true;
  } catch {
    return false;
  }
}

async function sendMail(env, { to, subject, html, replyTo }) {
  if (!env.RESEND_API_KEY) {
    console.log(`[mail skipped: RESEND_API_KEY not set] to=${to} subject=${subject}`);
    return false;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], reply_to: replyTo || env.ADMIN_EMAIL, subject, html })
  });
  if (!res.ok) console.log(`[mail failed] ${res.status} ${await res.text()}`);
  return res.ok;
}

async function reviewUrl(env, origin, id, action) {
  const t = await hmac(env.ADMIN_SECRET, `review:${id}`);
  return `${origin}/admin/r/${id}?t=${t}${action ? `&a=${action}` : ''}`;
}

async function notifyAdmin(env, origin, row) {
  const product = productOf(row.product);
  const [approve, reject, answer] = await Promise.all(['approve', 'reject', null].map((a) => reviewUrl(env, origin, row.id, a)));
  const button = (href, text, bg) =>
    `<a href="${href}" style="display:inline-block;padding:10px 18px;margin:4px 6px 4px 0;border-radius:8px;background:${bg};color:#fff;text-decoration:none">${text}</a>`;
  const buttons = row.publish_ok
    ? button(approve, '승인 (Q&amp;A 공개)', '#1f7a45') + button(reject, '거절', '#a33') + button(answer, '답변 쓰기', '#1d1d1f')
    : button(answer, '확인 · 메모', '#1d1d1f') + '<p style="color:#777;font-size:13px">작성자가 공개에 동의하지 않아 Q&amp;A에는 올릴 수 없습니다.</p>';
  const html = `<div style="font-family:system-ui,sans-serif;line-height:1.7;color:#1d1d1f;max-width:640px">
<p style="color:#777;margin:0">${product.name} 다운로드 신청 · ${CATEGORY_KO[row.category]}</p>
<h2 style="margin:6px 0 12px">${esc(row.title)}</h2>
<div style="white-space:pre-wrap;border:1px solid #ddd;border-radius:10px;padding:14px">${esc(row.body)}</div>
<p>작성자: ${esc(row.company)} · ${esc(row.email)}<br>공개 동의: ${row.publish_ok ? '예' : '아니요'} · 업데이트 알림: ${row.updates_ok ? '받음' : '안 받음'} · 언어: ${row.lang}</p>
${buttons}
<p style="color:#777;font-size:13px">버튼을 누르면 관리 화면이 열리고, 그 화면에서 [승인 · 공개] 또는 [거절]을 한 번 더 눌러야 처리됩니다. 처리하지 않은 글은 공개되지 않습니다.</p></div>`;
  await sendMail(env, { to: env.ADMIN_EMAIL, subject: `[${product.name}] 새 글: ${row.title}`, html });
}

function maskEmail(email) {
  const [user, domain] = String(email).split('@');
  return `${user.slice(0, 2)}${'*'.repeat(Math.max(1, user.length - 2))}@${domain}`;
}

async function sendCodeMail(env, row, code, ttlMinutes) {
  const en = row.lang === 'en';
  const product = productOf(row.product);
  const page = `${productUrl(env, product, row.lang)}?code=${code}#download`;
  const t = en
    ? { subject: `${product.name} download code: ${code}`, lead: `Here is your one-time download code for ${product.name}.`,
        valid: `Valid once, for ${ttlMinutes} minutes.`, button: 'Open the download page', how: 'Open the link below on the Windows PC where you will install it, then press "Download installer". The code is already filled in.',
        ignore: 'If you did not request this, you can ignore this email.' }
    : { subject: `[31NS-Tech] ${product.name} 다운로드 코드: ${code}`, lead: `${product.name} 1회용 다운로드 코드입니다.`,
        valid: `${ttlMinutes}분 동안 한 번만 쓸 수 있습니다.`, button: '다운로드 페이지 열기', how: '설치할 Windows PC에서 아래 버튼으로 다운로드 페이지를 열고 [설치 파일 다운로드]를 누르세요. 코드는 자동으로 입력됩니다.',
        ignore: '직접 신청하지 않으셨다면 이 메일은 무시하셔도 됩니다.' };
  const html = `<div style="font-family:system-ui,sans-serif;line-height:1.7;color:#1d1d1f;max-width:560px">
<p>${t.lead}</p>
<p style="font:600 30px/1.3 ui-monospace,Menlo,monospace;letter-spacing:.08em;margin:18px 0">${code}</p>
<p><b>${t.valid}</b><br>${t.how}</p>
<p><a href="${page}" style="display:inline-block;padding:11px 20px;border-radius:8px;background:#1d1d1f;color:#fff;text-decoration:none">${t.button}</a></p>
<p style="color:#777;font-size:13px">${t.ignore}<br>31NS-Tech · <a href="${env.SITE_ORIGIN}" style="color:#777">31ns.kr</a></p></div>`;
  return sendMail(env, { to: row.email, subject: t.subject, html });
}

// Issues a new code for a request and mails it. Earlier unused codes of the same request stop working.
async function issueCode(env, row) {
  const t = now();
  const ttlMinutes = Number(env.CODE_TTL_MINUTES || 10);
  const code = newCode();
  const expiresAt = t + ttlMinutes * 60 * 1000;
  await env.DB.batch([
    env.DB.prepare('update codes set expires_at = ?2 where request_id = ?1 and used_at is null and expires_at > ?2').bind(row.id, t),
    env.DB.prepare('insert into codes (code_hash, request_id, created_at, expires_at) values (?1, ?2, ?3, ?4)')
      .bind(await sha256(code), row.id, t, expiresAt)
  ]);
  // Local test without a mail key: hand the code back so the flow can be tried (never in production).
  const dev = !env.RESEND_API_KEY && env.DEV_FAKE_RELEASE === '1';
  const sent = dev || await sendCodeMail(env, row, code, ttlMinutes);
  return { sent, expiresAt, devCode: dev ? code : undefined };
}

// ---------- visitor endpoints ----------

async function handleRelease(env, product) {
  const release = await latestRelease(env, product);
  if (!release) return json({ available: false });
  return json({
    available: true, product: product.id, tag: release.tag, name: release.name, publishedAt: release.publishedAt,
    installer: { name: release.installer.name, size: release.installer.size },
    manual: release.manual ? { name: release.manual.name, size: release.manual.size } : null
  });
}

async function handleRequest(request, env, cors, ctx) {
  let input;
  try {
    input = await request.json();
  } catch {
    return json({ error: 'bad_request' }, 400, cors);
  }
  const product = productOf(input.product);
  const lang = input.lang === 'en' ? 'en' : 'ko';
  const email = clean(input.email, 254).toLowerCase();
  const company = clean(input.company, 100);
  const category = CATEGORIES.includes(input.category) ? input.category : null;
  const title = clean(input.title, 100);
  const body = clean(input.body, 3000);

  if (!EMAIL_RE.test(email)) return json({ error: 'invalid_email' }, 400, cors);
  if (!company) return json({ error: 'invalid_company' }, 400, cors);
  if (!category) return json({ error: 'invalid_category' }, 400, cors);
  if (title.length < 4) return json({ error: 'title_too_short' }, 400, cors);
  if (body.replace(/\s/g, '').length < 20) return json({ error: 'body_too_short' }, 400, cors);
  if (input.consentPrivacy !== true) return json({ error: 'consent_required' }, 400, cors);
  // Honeypot field: hidden from people, filled in by simple bots.
  if (clean(input.website, 200)) return json({ error: 'spam_suspected' }, 400, cors);

  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (!(await turnstileOk(env, input.turnstileToken, ip))) return json({ error: 'captcha_failed' }, 400, cors);

  const release = await latestRelease(env, product);
  if (!release) return json({ error: 'not_available' }, 503, cors);

  const t = now();
  const ipHash = (await sha256(`${ip}|${env.ADMIN_SECRET}`)).slice(0, 32);
  const counts = await env.DB.prepare(
    'select (select count(*) from requests where email = ?1 and product = ?4 and created_at > ?3) as by_email, ' +
    '(select count(*) from requests where ip_hash = ?2 and created_at > ?3) as by_ip'
  ).bind(email, ipHash, t - DAY, product.id).first();
  if (counts.by_email >= LIMIT_PER_EMAIL || counts.by_ip >= Number(env.LIMIT_PER_IP || LIMIT_PER_IP)) return json({ error: 'rate_limited' }, 429, cors);

  const id = randomString(10, 'abcdefghijkmnpqrstuvwxyz23456789');
  const row = { id, product: product.id, lang, email, company, category, title, body, publish_ok: input.consentPublish === true ? 1 : 0,
    updates_ok: input.consentUpdates === true ? 1 : 0 };
  await env.DB.prepare('insert into requests (id, created_at, lang, email, company, category, title, body, publish_ok, ip_hash, product) values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)')
    .bind(id, t, lang, email, company, category, title, body, row.publish_ok, ipHash, product.id).run();

  // Optional: new-version notices. Kept apart from the request so it outlives the 1-year deletion,
  // until the person unsubscribes.
  if (input.consentUpdates === true) {
    await env.DB.prepare('insert into update_subscribers (product, email, lang, created_at, request_id) values (?1, ?2, ?3, ?4, ?5) ' +
      'on conflict(product, email) do update set lang = excluded.lang').bind(product.id, email, lang, t, id).run();
  }

  const origin = new URL(request.url).origin;
  if (env.ADMIN_SECRET) {
    const task = notifyAdmin(env, origin, row).catch((e) => console.log(`[notify failed] ${e}`));
    if (ctx) ctx.waitUntil(task); else await task;
  }
  const issued = await issueCode(env, row);
  const result = { requestId: id, email: maskEmail(email), expiresAt: issued.expiresAt, devCode: issued.devCode };
  // The post is saved either way; if the mail failed the visitor can press "send again".
  return issued.sent ? json(result, 200, cors) : json({ ...result, error: 'mail_failed' }, 502, cors);
}

async function handleResendCode(request, env, cors) {
  let input;
  try {
    input = await request.json();
  } catch {
    return json({ error: 'bad_request' }, 400, cors);
  }
  const id = String(input.requestId || '');
  if (!/^[a-z0-9]{10}$/.test(id)) return json({ error: 'not_found' }, 404, cors);
  const row = await env.DB.prepare(
    'select r.id, r.product, r.lang, r.email, r.created_at, count(c.code_hash) as sent, max(c.created_at) as last_sent ' +
    'from requests r left join codes c on c.request_id = r.id where r.id = ?1 group by r.id'
  ).bind(id).first();
  if (!row || !row.email || row.created_at < now() - DAY) return json({ error: 'not_found' }, 404, cors);
  if (row.sent >= MAX_CODES_PER_REQUEST) return json({ error: 'resend_limit' }, 429, cors);
  if (row.last_sent && now() - row.last_sent < Number(env.RESEND_INTERVAL_MS ?? RESEND_INTERVAL)) return json({ error: 'too_soon' }, 429, cors);

  const issued = await issueCode(env, row);
  const result = { requestId: id, email: maskEmail(row.email), expiresAt: issued.expiresAt, devCode: issued.devCode };
  return issued.sent ? json(result, 200, cors) : json({ ...result, error: 'mail_failed' }, 502, cors);
}

// productId: the page the code was typed on. A code of the other product counts as unknown there.
async function codeState(env, code, productId) {
  const row = await env.DB.prepare('select c.expires_at, c.used_at, r.product from codes c join requests r on r.id = c.request_id where c.code_hash = ?1')
    .bind(await sha256(code)).first();
  if (!row || (productId && row.product !== productId)) return 'unknown';
  if (row.used_at) return 'used';
  if (row.expires_at <= now()) return 'expired';
  return 'valid';
}

async function handleCodeCheck(request, env, cors) {
  let input;
  try {
    input = await request.json();
  } catch {
    return json({ error: 'bad_request' }, 400, cors);
  }
  const code = normalizeCode(input.code);
  if (!code) return json({ state: 'unknown' }, 200, cors);
  return json({ state: await codeState(env, code, input.product ? productOf(input.product).id : null) }, 200, cors);
}

async function handleDownload(request, env) {
  const form = await request.formData().catch(() => null);
  const lang = form?.get('lang') === 'en' ? 'en' : 'ko';
  const formProduct = productOf(form?.get('product')); // only for the way back; the file follows the code
  const code = normalizeCode(form?.get('code'));
  const L = lang === 'en'
    ? { badTitle: 'This code cannot be used', bad: 'The code is wrong, already used or expired (codes are valid for 10 minutes). Request a new code on the download page.',
        failTitle: 'The file could not be prepared', fail: 'Your code has not been used. Please try again in a moment.' }
    : { badTitle: '사용할 수 없는 코드입니다', bad: '코드가 틀렸거나, 이미 사용했거나, 유효 시간(10분)이 지났습니다. 다운로드 페이지에서 새 코드를 받아 주세요.',
        failTitle: '파일을 준비하지 못했습니다', fail: '코드는 사용되지 않았습니다. 잠시 후 같은 코드로 다시 시도해 주세요.' };
  if (!code) return page(400, L.badTitle, `<p>${L.bad}</p>${backLink(env, lang, formProduct)}`, { lang });

  const hash = await sha256(code);
  const t = now();
  // Atomic: only one request can flip used_at from null, even if the form is posted twice at once.
  const claimed = await env.DB.prepare(
    'update codes set used_at = ?2 where code_hash = ?1 and used_at is null and expires_at > ?2 returning request_id'
  ).bind(hash, t).first();
  if (!claimed) return page(410, L.badTitle, `<p>${L.bad}</p>${backLink(env, lang, formProduct)}`, { lang });

  const owner = await env.DB.prepare('select product from requests where id = ?1').bind(claimed.request_id).first();
  const product = productOf(owner?.product);
  const release = await latestRelease(env, product);
  const upstream = release ? await openAsset(env, release.installer).catch(() => null) : null;
  if (!upstream) {
    // Nothing was sent: give the code back so the visitor can retry.
    await env.DB.prepare('update codes set used_at = null where code_hash = ?1 and used_at = ?2').bind(hash, t).run();
    return page(502, L.failTitle, `<p>${L.fail}</p>${backLink(env, lang, product)}`, { lang });
  }
  return fileResponse(upstream, release.installer.name, release.installer.size);
}

async function handleManual(env, product) {
  const release = await latestRelease(env, product);
  if (!release?.manual) return page(404, '설명서를 찾을 수 없습니다', '<p>잠시 후 다시 시도해 주세요.</p>');
  const upstream = await openAsset(env, release.manual).catch(() => null);
  if (!upstream) return page(502, '설명서를 준비하지 못했습니다', '<p>잠시 후 다시 시도해 주세요.</p>');
  const res = fileResponse(upstream, release.manual.name, release.manual.size);
  if (release.manual.name.toLowerCase().endsWith('.pdf')) {
    // Open the PDF in the browser instead of forcing a download.
    res.headers.set('Content-Type', 'application/pdf');
    res.headers.set('Content-Disposition', `inline; filename="${release.manual.name.replace(/[^A-Za-z0-9._-]/g, '_')}"`);
  }
  return res;
}

async function handleInquiry(request, env, cors) {
  let input;
  try {
    input = await request.json();
  } catch {
    return json({ error: 'bad_request' }, 400, cors);
  }
  const lang = input.lang === 'en' ? 'en' : 'ko';
  const f = {
    company: clean(input.company, 120), email: clean(input.email, 254).toLowerCase(),
    service: clean(input.service, 120), stage: clean(input.stage, 60), schedule: clean(input.schedule, 100),
    topic: clean(input.topic, 200), message: clean(input.message, 4000)
  };
  if (!f.company) return json({ error: 'invalid_company' }, 400, cors);
  if (!EMAIL_RE.test(f.email)) return json({ error: 'invalid_email' }, 400, cors);
  if (!f.service) return json({ error: 'invalid_service' }, 400, cors);
  if (!f.message) return json({ error: 'invalid_message' }, 400, cors);
  if (clean(input.website, 200)) return json({ error: 'spam_suspected' }, 400, cors);

  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (!(await turnstileOk(env, input.turnstileToken, ip))) return json({ error: 'captcha_failed' }, 400, cors);
  const t = now();
  const ipHash = (await sha256(`${ip}|${env.ADMIN_SECRET}`)).slice(0, 32);
  const recent = await env.DB.prepare('select count(*) as n from inquiries where ip_hash = ?1 and created_at > ?2').bind(ipHash, t - DAY).first();
  if (recent.n >= Number(env.INQUIRY_LIMIT_PER_IP || INQUIRY_LIMIT_PER_IP)) return json({ error: 'rate_limited' }, 429, cors);

  const id = randomString(10, 'abcdefghijkmnpqrstuvwxyz23456789');
  await env.DB.prepare('insert into inquiries (id, created_at, lang, company, email, service, stage, schedule, topic, message, ip_hash) values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)')
    .bind(id, t, lang, f.company, f.email, f.service, f.stage, f.schedule, f.topic, f.message, ipHash).run();

  const row = (label, value) => value ? `<tr><td style="padding:6px 12px 6px 0;color:#777;white-space:nowrap;vertical-align:top">${label}</td><td style="padding:6px 0">${esc(value)}</td></tr>` : '';
  const html = `<div style="font-family:system-ui,sans-serif;line-height:1.7;color:#1d1d1f;max-width:640px">
<p style="color:#777;margin:0">31ns.kr 개발 상담 문의 · ${new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</p>
<table style="border-collapse:collapse;margin:12px 0">${row('회사명 / 담당자', f.company)}${row('회신 이메일', f.email)}${row('개발 분야', f.service)}${row('현재 단계', f.stage)}${row('희망 일정', f.schedule)}${row('관련 주제', f.topic)}</table>
<div style="white-space:pre-wrap;border:1px solid #ddd;border-radius:10px;padding:14px">${esc(f.message)}</div>
<p style="color:#777;font-size:13px">이 메일에 [답장]하면 문의한 분(${esc(f.email)})에게 바로 보내집니다.</p></div>`;
  const mailed = env.RESEND_API_KEY || env.DEV_FAKE_RELEASE !== '1'
    ? await sendMail(env, { to: env.ADMIN_EMAIL, replyTo: f.email, subject: `[31NS-Tech 문의] ${f.company} · ${f.topic || f.service}`, html })
    : true;
  if (mailed) await env.DB.prepare('update inquiries set mailed = 1 where id = ?1').bind(id).run();
  // Saved either way; a failed mail is still visible in the admin list, so the visitor is told it was received.
  return json({ ok: true, id }, 200, cors);
}

async function handleQna(env, cors) {
  const { results } = await env.DB.prepare(
    "select id, product, created_at, reviewed_at, lang, category, title, body, answer, author_label from requests " +
    "where status = 'approved' and publish_ok = 1 order by reviewed_at desc limit 500"
  ).all();
  return json({ items: results }, 200, { ...cors, 'Cache-Control': 'public, max-age=60' });
}

// ---------- operator endpoints ----------

async function handleReview(request, env, id) {
  const url = new URL(request.url);
  const t = url.searchParams.get('t') || '';
  if (!env.ADMIN_SECRET || !safeEqual(t, await hmac(env.ADMIN_SECRET, `review:${id}`))) {
    return page(403, '권한이 없습니다', '<p>메일의 링크로 다시 열어 주세요.</p>');
  }
  const row = await env.DB.prepare('select * from requests where id = ?1').bind(id).first();
  if (!row) return page(404, '글을 찾을 수 없습니다', '<p>삭제되었거나 보유 기간이 지난 글입니다.</p>');

  let notice = '';
  if (request.method === 'POST') {
    const form = await request.formData();
    const action = form.get('action');
    const fields = {
      title: clean(form.get('title'), 100) || row.title,
      body: clean(form.get('body'), 3000) || row.body,
      answer: clean(form.get('answer'), 5000) || null,
      author_label: clean(form.get('author_label'), 60) || null
    };
    let status = row.status;
    if (action === 'approve' && row.publish_ok) status = 'approved';
    if (action === 'reject') status = 'rejected';
    await env.DB.prepare('update requests set title = ?2, body = ?3, answer = ?4, author_label = ?5, status = ?6, reviewed_at = ?7 where id = ?1')
      .bind(id, fields.title, fields.body, fields.answer, fields.author_label, status, now()).run();
    Object.assign(row, fields, { status });
    notice = status === 'approved'
      ? '<p class="box">저장했습니다. <b>승인됨</b> — 다음 홈페이지 배포(Run workflow) 때 Q&amp;A에 공개됩니다.</p>'
      : `<p class="box">저장했습니다. 상태: <b>${status === 'rejected' ? '거절(비공개)' : '대기'}</b></p>`;
  }

  const preset = url.searchParams.get('a');
  const statusTag = { pending: '<span class="tag">대기</span>', approved: '<span class="tag ok">승인 · 공개</span>', rejected: '<span class="tag no">거절</span>' }[row.status];
  const confirm = request.method === 'GET' && preset === 'approve' && row.publish_ok
    ? '<p class="box">이 글을 <b>승인</b>하려면 아래 [승인 · 공개]를 눌러 주세요. 필요하면 답변을 먼저 적을 수 있습니다.</p>'
    : request.method === 'GET' && preset === 'reject'
      ? '<p class="box">이 글을 <b>거절</b>하려면 아래 [거절]을 눌러 주세요.</p>' : '';
  const html = `${notice}${confirm}
<p class="muted">${productOf(row.product).name} · ${CATEGORY_KO[row.category]} · ${new Date(row.created_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} · ${statusTag}<br>
작성자: ${esc(row.company ?? '(보유 기간 지나 삭제됨)')} · ${esc(row.email ?? '-')} · 공개 동의: ${row.publish_ok ? '예' : '아니요'}</p>
<form method="post">
<label>제목 (공개 시 그대로 보임 · 개인정보가 있으면 고쳐 주세요)</label><input type="text" name="title" value="${esc(row.title)}" maxlength="100">
<label>본문</label><textarea name="body" maxlength="3000">${esc(row.body)}</textarea>
<label>답변 (공개 시 함께 보임)</label><textarea name="answer" maxlength="5000" placeholder="답변이 있으면 Q&amp;A의 가치가 크게 올라갑니다.">${esc(row.answer ?? '')}</textarea>
<label>작성자 표시 (공개용 · 비우면 "${productOf(row.product).name} 사용자")</label><input type="text" name="author_label" value="${esc(row.author_label ?? '')}" maxlength="60" placeholder="예: 전자부품 업체 하드웨어 엔지니어">
<p>${row.publish_ok ? '<button name="action" value="approve">승인 · 공개</button>' : ''}<button name="action" value="reject" class="secondary">거절</button><button name="action" value="save" class="secondary">저장만</button></p>
</form>`;
  return page(200, row.title, html);
}

function basicAuthOk(request, env) {
  const header = request.headers.get('Authorization') || '';
  if (!env.ADMIN_SECRET || !header.startsWith('Basic ')) return false;
  let decoded = '';
  try { decoded = atob(header.slice(6)); } catch { return false; }
  return safeEqual(decoded.slice(decoded.indexOf(':') + 1), env.ADMIN_SECRET);
}

async function handleAdminList(request, env) {
  if (!basicAuthOk(request, env)) {
    return new Response('관리자 비밀번호가 필요합니다.', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="pcb3d-admin", charset="UTF-8"', 'X-Robots-Tag': 'noindex' } });
  }
  const { results } = await env.DB.prepare(
    'select r.id, r.product, r.created_at, r.category, r.title, r.company, r.email, r.status, r.publish_ok, ' +
    '(select max(used_at) from codes c where c.request_id = r.id) as downloaded_at from requests r order by r.created_at desc limit 300'
  ).all();
  const origin = new URL(request.url).origin;
  const rows = await Promise.all(results.map(async (r) => `<tr>
<td>${new Date(r.created_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</td><td>${productOf(r.product).name}</td><td>${CATEGORY_KO[r.category]}</td>
<td><a href="${await reviewUrl(env, origin, r.id)}">${esc(r.title)}</a></td><td>${esc(r.company ?? '-')}<br><span class="muted">${esc(r.email ?? '-')}</span></td>
<td>${{ pending: '대기', approved: '승인', rejected: '거절' }[r.status]}${r.publish_ok ? '' : ' (비공개 희망)'}</td><td>${r.downloaded_at ? '받음' : '-'}</td></tr>`));
  const inquiries = (await env.DB.prepare('select * from inquiries order by created_at desc limit 100').all()).results;
  const inquiryRows = inquiries.map((q) => `<tr><td>${new Date(q.created_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</td>
<td>${esc(q.company ?? '-')}<br><span class="muted">${esc(q.email ?? '-')}</span></td><td>${esc(q.service)}${q.stage ? `<br><span class="muted">${esc(q.stage)}</span>` : ''}${q.schedule ? `<br><span class="muted">${esc(q.schedule)}</span>` : ''}</td>
<td style="white-space:pre-wrap">${esc(q.message ?? '')}</td><td>${q.mailed ? '보냄' : '<b>메일 실패</b>'}</td></tr>`);
  const subs = await Promise.all(Object.values(PRODUCTS).map(async (p) => {
    const n = (await env.DB.prepare('select count(*) as n from update_subscribers where product = ?1').bind(p.id).first())?.n || 0;
    return `${p.name} 새 버전 알림 받기 동의: <b>${n}명</b> · <a href="/admin/notify?p=${p.id}">새 버전 안내 메일 보내기 →</a>`;
  }));
  return page(200, '31ns.kr 신청 · 문의 목록',
    `<p class="box">${subs.join('<br>')}</p>
<h2>개발 상담 문의</h2><p class="muted">최근 100건 · 메일 = 관리자 메일 발송 여부</p><table><tr><th>시각</th><th>회사 · 이메일</th><th>분야</th><th>내용</th><th>메일</th></tr>${inquiryRows.join('')}</table>
<h2>프로그램 다운로드 신청</h2><p class="muted">최근 300건 · 다운로드 = 코드 사용 여부</p><table><tr><th>시각</th><th>프로그램</th><th>분류</th><th>제목</th><th>작성자</th><th>상태</th><th>다운로드</th></tr>${rows.join('')}</table>`);
}

// ---------- update notices (opt-in subscribers) ----------

const b64url = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (value) => new TextDecoder().decode(Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

async function unsubscribeUrl(env, origin, product, email) {
  return `${origin}/unsubscribe?p=${product.id}&e=${b64url(email)}&t=${await hmac(env.ADMIN_SECRET, `unsub:${scoped(product, email)}`)}`;
}

// GET shows a confirm button (mail scanners that open links do not unsubscribe anyone);
// POST removes the address — from that button, or from a mail app's one-click unsubscribe (RFC 8058).
async function handleUnsubscribe(request, env) {
  const url = new URL(request.url);
  const product = productOf(url.searchParams.get('p'));
  let email = '';
  try { email = fromB64url(url.searchParams.get('e') || ''); } catch { email = ''; }
  const t = url.searchParams.get('t') || '';
  const lang = url.searchParams.get('l') === 'en' ? 'en' : 'ko';
  const en = lang === 'en';
  if (!email || !env.ADMIN_SECRET || !safeEqual(t, await hmac(env.ADMIN_SECRET, `unsub:${scoped(product, email)}`))) {
    return page(403, en ? 'Invalid link' : '링크가 올바르지 않습니다', `<p>${en ? 'Please use the link in the email again.' : '메일의 링크로 다시 열어 주세요.'}</p>`, { lang });
  }
  if (request.method === 'POST') {
    await env.DB.prepare('delete from update_subscribers where product = ?1 and email = ?2').bind(product.id, email).run();
    return page(200, en ? 'Unsubscribed' : '수신을 거부했습니다',
      `<p>${en ? `${esc(maskEmail(email))} will no longer receive ${product.name} update notices. The address has been deleted from the list.` : `${esc(maskEmail(email))}로 더 이상 ${product.name} 업데이트 알림을 보내지 않습니다. 알림 명단에서 이메일을 삭제했습니다.`}</p>${backLink(env, lang, product)}`, { lang });
  }
  return page(200, en ? 'Stop update notices?' : '업데이트 알림을 그만 받으시겠어요?',
    `<p>${en ? `Stop sending ${product.name} update notices to ${esc(maskEmail(email))}.` : `${esc(maskEmail(email))}로 보내는 ${product.name} 업데이트 알림을 중단합니다.`}</p>
<form method="post"><button>${en ? 'Unsubscribe' : '수신 거부'}</button></form>`, { lang });
}

// Resend batch API: up to 100 separate emails per call (each recipient gets only their own copy and link),
// which stays within the per-second rate limit that one call per email would hit.
async function sendBatch(env, mails) {
  let ok = 0;
  let failed = 0;
  for (let i = 0; i < mails.length; i += 100) {
    const chunk = mails.slice(i, i + 100);
    if (!env.RESEND_API_KEY) {
      console.log(`[mail skipped: RESEND_API_KEY not set] notice x${chunk.length}`);
      failed += chunk.length;
      continue;
    }
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(chunk)
    });
    if (res.ok) ok += chunk.length;
    else { failed += chunk.length; console.log(`[notice batch failed] ${res.status} ${await res.text()}`); }
  }
  return { ok, failed };
}

function noticeMail(env, product, release, notes, lang, unsubscribe) {
  const en = lang === 'en';
  const version = String(release.tag || '').replace(/^v/i, '');
  const pageUrl = productUrl(env, product, lang);
  const keeps = product.id === 'pcb3d';
  const t = en
    ? { subject: `${product.name} ${version} is available`, lead: `${product.name} ${version} has been released.`, changes: 'What changed',
        how: `${keeps ? 'Run the new installer over the current version; your parts library, settings and projects are kept. ' : ''}To download it, leave a short note on the download page and you will receive a one-time code.`,
        button: 'Open the download page', guide: 'User guide', why: `You are receiving this because you asked to be notified of new versions when you downloaded ${product.name}.`, unsub: 'Unsubscribe' }
    : { subject: `[31NS-Tech] ${product.name} ${version} 업데이트 안내`, lead: `${product.name} ${version}이 나왔습니다.`, changes: '바뀐 점',
        how: `${keeps ? '지금 쓰는 버전 위에 새 설치 파일을 그대로 설치하면 부품 라이브러리 · 설정 · 프로젝트 파일은 유지됩니다. ' : ''}다운로드 페이지에서 짧은 글을 남기면 1회용 다운로드 코드를 받을 수 있습니다.`,
        button: '다운로드 페이지 열기', guide: '사용 가이드', why: `${product.name}를 받을 때 새 버전 알림 받기에 동의하셔서 보내 드리는 메일입니다.`, unsub: '수신 거부' };
  const html = `<div style="font-family:system-ui,sans-serif;line-height:1.7;color:#1d1d1f;max-width:560px">
<p style="font-size:18px;font-weight:600;margin:0 0 12px">${esc(t.lead)}</p>
${notes ? `<p style="margin:0;font-weight:600">${t.changes}</p><div style="white-space:pre-wrap;border:1px solid #ddd;border-radius:10px;padding:14px;margin:6px 0 14px">${esc(notes)}</div>` : ''}
<p>${t.how}</p>
<p><a href="${pageUrl}#download" style="display:inline-block;padding:11px 20px;border-radius:8px;background:#1d1d1f;color:#fff;text-decoration:none">${t.button}</a>
&nbsp;<a href="${pageUrl}guide/" style="color:#0b5cad">${t.guide}</a></p>
<p style="color:#777;font-size:13px;margin-top:24px">${t.why}<br><a href="${unsubscribe}" style="color:#777">${t.unsub}</a> · 31NS-Tech · <a href="${env.SITE_ORIGIN}" style="color:#777">31ns.kr</a></p></div>`;
  return { subject: t.subject, html };
}

// Release notes are written in Markdown on GitHub; mails get plain text with simple bullets.
function plainNotes(markdown) {
  return String(markdown || '').replace(/\r/g, '').split('\n').map((line) => line
    .replace(/^\s{0,3}#{1,6}\s*/, '')
    .replace(/^\s*[-*+]\s+/, '• ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/(\*\*|__|`)/g, '')
    .trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 3000);
}

// Default notes per language. Korean-only notes are not sent to English subscribers (they get the plain notice).
function defaultNotes(release) {
  const text = plainNotes(release.notes);
  return { ko: text, en: /[\uac00-\ud7a3]/.test(text) ? '' : text };
}

// Who gets the notice for `release`: people who opted in before it was published. Anyone who opted in later
// did so while downloading this very version, so "a new version is out" would be wrong for them.
// The audience can therefore only shrink after the release (unsubscribes), never grow.
async function noticeAudience(env, product, release) {
  const { results } = await env.DB.prepare('select email, lang from update_subscribers where product = ?1 and created_at < ?2')
    .bind(product.id, Date.parse(release.publishedAt) || 0).all();
  return results;
}

// Sends the notice for `release` to its audience. The caller must have claimed the tag in `notices`.
// Records the result; if nothing went out the claim is released so it can be tried again.
async function deliverNotice(env, origin, product, release, notes) {
  const audience = await noticeAudience(env, product, release);
  const mails = await Promise.all(audience.map(async (r) => {
    const unsub = `${await unsubscribeUrl(env, origin, product, r.email)}&l=${r.lang}`;
    const mail = noticeMail(env, product, release, r.lang === 'en' ? notes.en : notes.ko, r.lang, unsub);
    return { from: env.MAIL_FROM, to: [r.email], reply_to: env.ADMIN_EMAIL, subject: mail.subject, html: mail.html,
      headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
  }));
  const { ok, failed } = await sendBatch(env, mails);
  if (ok === 0 && failed > 0) await env.DB.prepare('delete from notices where tag = ?1').bind(scoped(product, release.tag)).run();
  else await env.DB.prepare('update notices set recipients = ?2, failed = ?3 where tag = ?1').bind(scoped(product, release.tag), ok, failed).run();
  return { ok, failed };
}

const noticeDelay = (env) => Number(env.NOTICE_DELAY_HOURS ?? 20) * 60 * 60 * 1000;
const workerOrigin = (env) => env.WORKER_ORIGIN || 'https://pcb3d-api.31ns-tech.workers.dev';
const kst = (ms) => new Date(ms).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
// The daily run after `ms` + the delay, as a KST date (e.g. "10월 25일").
const sendDay = (env, ms) => new Date(ms + noticeDelay(env) + 4 * 60 * 60 * 1000).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' });

// Daily (cron): announce a new release to subscribers with a one-day grace period.
// 1st run after the release: record it and mail the operator a preview with a cancel link.
// A later run, NOTICE_DELAY_HOURS after that: send, unless cancelled or already sent by hand.
// No audience means no plan and no mail, so nothing ever goes out without a preview first.
async function autoNotice(env, product) {
  const release = await latestRelease(env, product);
  if (!release || !env.ADMIN_SECRET) return;
  const tag = scoped(product, release.tag);
  if (await env.DB.prepare('select 1 from notices where tag = ?1').bind(tag).first()) return;
  const plan = await env.DB.prepare('select * from notice_plans where tag = ?1').bind(tag).first();
  const subs = (await noticeAudience(env, product, release)).length;
  if (!subs) return;
  const notes = defaultNotes(release);

  if (!plan) {
    await env.DB.prepare('insert into notice_plans (tag, detected_at) values (?1, ?2) on conflict(tag) do nothing').bind(tag, now()).run();
    const cancel = `${workerOrigin(env)}/admin/cancel-notice?p=${product.id}&tag=${encodeURIComponent(release.tag)}&t=${await hmac(env.ADMIN_SECRET, `cancel:${tag}`)}`;
    const sample = noticeMail(env, product, release, notes.ko, 'ko', '#');
    const html = `<div style="font-family:system-ui,sans-serif;line-height:1.7;color:#1d1d1f;max-width:600px">
<p><b>${esc(release.name)}</b> 안내 메일이 <b>${sendDay(env, now())} 새벽 3시쯤</b> 알림 동의자 <b>${subs}명</b>에게 자동으로 나갑니다.</p>
<p><a href="${cancel}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#a33;color:#fff;text-decoration:none">자동 발송하지 않기</a>
&nbsp;<a href="${workerOrigin(env)}/admin/notify?p=${product.id}" style="color:#0b5cad">문구를 고쳐 지금 보내기</a></p>
<p style="color:#777;font-size:13px">아래는 받는 분께 갈 메일입니다(한국어). 영어 수신자에게는 ${notes.en ? '같은 바뀐 점이' : '바뀐 점 없이 새 버전 소식과 다운로드 링크만'} 갑니다.</p>
<div style="border:1px solid #ddd;border-radius:10px;padding:16px">${sample.html}</div></div>`;
    const previewed = await sendMail(env, { to: env.ADMIN_EMAIL, subject: `[${product.name}] ${release.name} 안내 메일 자동 발송 예정 (${subs}명)`, html })
      .catch((e) => { console.log(`[notice preview failed] ${e}`); return false; });
    // The operator has not seen the preview: forget the plan so the next run starts over instead of sending.
    if (!previewed && env.RESEND_API_KEY) await env.DB.prepare('delete from notice_plans where tag = ?1 and cancelled_at is null').bind(tag).run();
    return;
  }
  if (plan.cancelled_at || now() - plan.detected_at < noticeDelay(env)) return;
  const claimed = await env.DB.prepare('insert into notices (tag, sent_at, recipients, failed) values (?1, ?2, 0, 0) on conflict(tag) do nothing').bind(tag, now()).run();
  if (claimed.meta.changes) await deliverNotice(env, workerOrigin(env), product, release, notes);
}

async function handleCancelNotice(request, env) {
  const url = new URL(request.url);
  const product = productOf(url.searchParams.get('p'));
  const tag = url.searchParams.get('tag') || '';
  if (!tag || !env.ADMIN_SECRET || !safeEqual(url.searchParams.get('t') || '', await hmac(env.ADMIN_SECRET, `cancel:${scoped(product, tag)}`))) {
    return page(403, '권한이 없습니다', '<p>메일의 링크로 다시 열어 주세요.</p>');
  }
  if (request.method === 'POST') {
    await env.DB.prepare('insert into notice_plans (tag, detected_at, cancelled_at) values (?1, ?2, ?2) on conflict(tag) do update set cancelled_at = ?2').bind(scoped(product, tag), now()).run();
    return page(200, '자동 발송을 취소했습니다', `<p>${product.name} ${esc(tag)} 안내 메일은 자동으로 나가지 않습니다. 보내려면 <a href="/admin/notify?p=${product.id}">관리 화면</a>에서 직접 보내 주세요.</p>`);
  }
  return page(200, '자동 발송을 취소할까요?', `<p>${product.name} ${esc(tag)} 안내 메일을 알림 동의자에게 자동으로 보내지 않습니다. 나중에 관리 화면에서 직접 보낼 수는 있습니다.</p>
<form method="post"><button>자동 발송하지 않기</button></form>`);
}

async function handleNotify(request, env) {
  if (!basicAuthOk(request, env)) {
    return new Response('관리자 비밀번호가 필요합니다.', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="pcb3d-admin", charset="UTF-8"', 'X-Robots-Tag': 'noindex' } });
  }
  const product = productOf(new URL(request.url).searchParams.get('p'));
  const release = await latestRelease(env, product);
  if (!release) return page(503, '릴리스 정보를 읽지 못했습니다', '<p>잠시 후 다시 열어 주세요.</p>');
  const tag = release.tag;
  const key = scoped(product, tag);
  const formToken = await hmac(env.ADMIN_SECRET, `notify:${key}`);
  const counts = await env.DB.prepare('select count(*) as n from update_subscribers where product = ?1').bind(product.id).first();
  const sent = await env.DB.prepare('select * from notices where tag = ?1').bind(key).first();
  const when = (ms) => new Date(ms).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  let notice = '';

  if (request.method === 'POST') {
    const form = await request.formData();
    // The form token stops another site from making the browser post here with the saved password.
    if (!safeEqual(String(form.get('token') || ''), formToken) || form.get('tag') !== tag) {
      return page(403, '다시 시도해 주세요', '<p>화면을 새로 고친 뒤 다시 보내 주세요.</p>');
    }
    if (sent) {
      notice = `<p class="box">${esc(tag)} 안내는 이미 ${when(sent.sent_at)}에 보냈습니다. 같은 버전은 다시 보내지 않습니다.</p>`;
    } else {
      // Claim the tag first, so a double click cannot send twice.
      const claimed = await env.DB.prepare('insert into notices (tag, sent_at, recipients, failed) values (?1, ?2, 0, 0) on conflict(tag) do nothing').bind(key, now()).run();
      if (!claimed.meta.changes) {
        notice = '<p class="box">다른 창에서 이미 보내고 있습니다.</p>';
      } else {
        const notes = { ko: clean(form.get('notes_ko'), 3000), en: clean(form.get('notes_en'), 3000) };
        const { ok, failed } = await deliverNotice(env, new URL(request.url).origin, product, release, notes);
        notice = ok === 0 && failed > 0
          ? `<p class="box">메일을 보내지 못했습니다(${failed}명). 잠시 후 다시 보내 주세요.</p>`
          : `<p class="box">보냈습니다: ${ok}명${failed ? ` · 실패 ${failed}명` : ''}</p>`;
      }
    }
  }

  const after = await env.DB.prepare('select * from notices where tag = ?1').bind(key).first();
  const history = (await env.DB.prepare("select * from notices where (tag like 'viewer:%') = ?1 order by sent_at desc limit 20").bind(product.id === 'viewer' ? 1 : 0).all()).results
    .map((n) => `<tr><td>${esc(n.tag.replace(/^viewer:/, ''))}</td><td>${when(n.sent_at)}</td><td>${n.recipients}${n.failed ? ` · 실패 ${n.failed}` : ''}</td></tr>`).join('');
  const consented = counts?.n || 0;
  const audience = await noticeAudience(env, product, release);
  const total = audience.length;
  const defaults = defaultNotes(release);
  const plan = await env.DB.prepare('select * from notice_plans where tag = ?1').bind(key).first();
  const auto = after ? '' : plan?.cancelled_at
    ? `<p class="box">자동 발송: <b>취소됨</b> (${kst(plan.cancelled_at)}). 보내려면 아래에서 직접 보내 주세요.</p>`
    : !total
      ? `<p class="box">자동 발송: <b>없음</b>. 이 버전이 나오기 전에 동의한 분이 없습니다.</p>`
    : plan
      ? `<p class="box">자동 발송: <b>${sendDay(env, plan.detected_at)} 새벽 3시쯤</b> 릴리스 설명 그대로 나갑니다. 지금 보내도 되고, 미리보기 메일의 [자동 발송하지 않기]로 멈출 수 있습니다.</p>`
      : '<p class="box">자동 발송: 다음 새벽 3시 점검 때 새 버전을 확인하고 관리자에게 미리보기 메일을 보낸 뒤, 그다음 날 새벽 3시에 자동으로 보냅니다.</p>';
  const form = after
    ? `<p class="box">${esc(tag)} 안내는 ${when(after.sent_at)}에 보냈습니다. 다음 버전이 올라오면 이 화면에서 다시 보낼 수 있습니다.</p>`
    : `<form method="post"><input type="hidden" name="token" value="${formToken}"><input type="hidden" name="tag" value="${esc(tag)}">
<label>바뀐 점 (한국어 수신자) · 릴리스 설명에서 가져왔습니다. 고쳐서 보낼 수 있습니다.</label><textarea name="notes_ko" maxlength="3000">${esc(defaults.ko)}</textarea>
<label>바뀐 점 (영어 수신자 ${audience.filter((r) => r.lang === 'en').length}명) · 비워 두면 바뀐 점 없이 새 버전 소식과 다운로드 링크만 갑니다.</label><textarea name="notes_en" maxlength="3000">${esc(defaults.en)}</textarea>
<p class="muted">메일에는 다운로드 페이지 · 사용 가이드 링크와 수신 거부 링크가 함께 들어갑니다. 같은 버전은 한 번만 보낼 수 있습니다.</p>
<button ${total ? '' : 'disabled'}>${esc(release.name)} 안내 메일 보내기 (${total}명)</button></form>`;
  return page(200, `${product.name} 새 버전 안내 메일`,
    `${notice}<p>최신 릴리스: <b>${esc(release.name)}</b> (${esc(tag)}) · 알림 받기 동의: <b>${consented}명</b> · 이 버전 안내 대상: <b>${total}명</b></p>
<p class="muted">안내 대상은 이 버전이 나오기 전에 동의한 분입니다. 나온 뒤에 동의한 분은 이미 이 버전을 받은 분이라 빠지고, 다음 버전부터 안내를 받습니다.</p>${auto}${form}
<h2>보낸 기록</h2><table><tr><th>버전</th><th>보낸 시각</th><th>받은 사람</th></tr>${history || '<tr><td colspan="3" class="muted">아직 없습니다</td></tr>'}</table>
<p><a href="/admin">← 신청 · 문의 목록</a></p>`);
}

// ---------- technical notes: approve a draft (merge its pull request) ----------

// 글을 만들 때 바뀌는 파일만 허용합니다. 코드 · 설정이 섞인 요청은 GitHub에서 직접 승인해야 합니다.
// tools/notes_mail.py의 APPROVABLE과 같은 규칙이어야 합니다.
const NOTE_FILES = /^(content\/notes\/[\w.-]+\.md|notes\/([\w-]+\/)?index\.html|index\.html|sitemap\.xml|tools\/notes_index\.json)$/;

async function notesGithub(env, path, init = {}) {
  const token = await appInstallationToken({
    appId: env.NOTES_APP_ID, installationId: env.NOTES_APP_INSTALLATION_ID, privateKey: env.NOTES_APP_PRIVATE_KEY
  });
  return fetch(`https://api.github.com/repos/${env.NOTES_REPO}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'pcb3d-api (31ns.kr)' }
  });
}

async function handleNotesApprove(request, env) {
  const q = new URL(request.url).searchParams;
  const [pr, sha, exp] = ['pr', 'sha', 'exp'].map((k) => q.get(k) || '');
  const wellFormed = /^\d{1,7}$/.test(pr) && /^[0-9a-f]{40}$/.test(sha) && /^\d{10}$/.test(exp);
  if (!wellFormed || !env.NOTES_APPROVE_SECRET
    || !safeEqual(q.get('t') || '', await hmac(env.NOTES_APPROVE_SECRET, `notes-approve:${pr}:${sha}:${exp}`))) {
    return page(403, '권한이 없습니다', '<p>메일의 버튼으로 다시 열어 주세요.</p>');
  }
  if (Number(exp) * 1000 < now()) {
    return page(410, '기한이 지난 버튼입니다', '<p>글은 공개되지 않았습니다. 새 메일을 요청하거나 GitHub에서 승인해 주세요.</p>');
  }
  const prUrl = `https://github.com/${env.NOTES_REPO}/pull/${pr}`;
  const github = `<p><a href="${esc(prUrl)}">GitHub에서 보기</a></p>`;
  if (!env.NOTES_APP_ID || !env.NOTES_APP_INSTALLATION_ID || !env.NOTES_APP_PRIVATE_KEY) {
    return page(503, '아직 준비 중입니다', `<p>승인 권한이 연결되지 않았습니다. 이번 글은 GitHub에서 승인해 주세요.</p>${github}`);
  }
  const res = await notesGithub(env, `/pulls/${pr}`);
  if (!res.ok) throw new Error(`notes pull ${res.status}`);
  const pull = await res.json();
  const title = esc(String(pull.title || '').replace(/^기술 노트:\s*/, ''));
  const live = `<p><a href="${esc(env.SITE_ORIGIN)}/notes/">31ns.kr 기술 노트 열기</a></p>`;

  if (pull.merged) return page(200, '이미 공개한 글입니다', `<p class="box">${title}</p>${live}`);
  if (pull.state !== 'open') return page(409, '닫힌 요청입니다', `<p>이 글은 공개되지 않았습니다.</p>${github}`);
  if (pull.head?.sha !== sha) {
    return page(409, '메일을 보낸 뒤 글이 바뀌었습니다', `<p>공개하지 않았습니다. 가장 최근에 받은 메일의 버튼을 눌러 주세요.</p>${github}`);
  }
  let allowed = pull.base?.ref === 'main' && pull.head?.repo?.full_name === env.NOTES_REPO
    && /^notes\//.test(pull.head?.ref || '') && pull.changed_files > 0 && pull.changed_files <= 100;
  if (allowed) {
    const filesRes = await notesGithub(env, `/pulls/${pr}/files?per_page=100`);
    if (!filesRes.ok) throw new Error(`notes files ${filesRes.status}`);
    const files = await filesRes.json();
    allowed = files.every((f) => NOTE_FILES.test(f.filename) && ['added', 'modified'].includes(f.status))
      && files.some((f) => f.filename.startsWith('content/notes/'));
  }
  if (!allowed) return page(409, 'GitHub에서 승인해 주세요', `<p>글이 아닌 변경이 함께 들어 있어 여기서는 공개할 수 없습니다.</p>${github}`);

  if (request.method === 'POST') {
    // sha를 함께 보내므로, 그사이 글이 바뀌었으면 GitHub가 거절합니다.
    const merge = await notesGithub(env, `/pulls/${pr}/merge`, { method: 'PUT', body: JSON.stringify({ sha, merge_method: 'merge' }) });
    if (!merge.ok) {
      console.log(`[notes approve] pr ${pr} merge ${merge.status}: ${(await merge.text()).slice(0, 200)}`);
      return page(409, '공개하지 못했습니다', `<p>글은 공개되지 않았습니다. GitHub에서 확인해 주세요.</p>${github}`);
    }
    return page(200, '승인했습니다', `<p class="box">${title}</p><p>몇 분 뒤 사이트에 공개됩니다.</p>${live}`);
  }
  return page(200, '이 글을 공개할까요?', `<p class="box">${title}</p>
<form method="post"><button style="width:100%;padding:16px;font-size:18px;font-weight:600">공개하기</button></form>
<p class="muted">누르면 몇 분 뒤 31ns.kr에 공개됩니다. 공개하지 않으려면 이 화면을 닫으세요.</p>${github}`);
}

// ---------- scheduled cleanup ----------

async function cleanup(env) {
  const t = now();
  const cutoff = t - Number(env.RETENTION_DAYS || 365) * DAY;
  await env.DB.batch([
    env.DB.prepare('update requests set email = null, company = null, ip_hash = null where created_at < ?1 and (email is not null or company is not null)').bind(cutoff),
    env.DB.prepare('update inquiries set email = null, company = null, ip_hash = null where created_at < ?1 and (email is not null or company is not null)').bind(cutoff),
    env.DB.prepare('delete from codes where expires_at < ?1').bind(t - 7 * DAY)
  ]);
}

// 매일 새벽 점검: 설치 파일을 받을 수 없으면 관리자에게 메일로 알립니다 (토큰 만료 등을 바로 알기 위함).
async function releaseHealthCheck(env, product) {
  if (env.DEV_FAKE_RELEASE === '1') return;
  const release = await latestRelease(env, product);
  if (release) return;
  const reason = lastReleaseProblem[product.id] || '원인 불명';
  console.log(`[health] ${product.id} download unavailable: ${reason}`);
  await sendMail(env, {
    to: env.ADMIN_EMAIL,
    subject: `[31ns.kr] ${product.name} 다운로드가 멈췄습니다`,
    html: `<p>새벽 점검에서 다운로드 서버가 설치 파일을 찾지 못했습니다. 지금 방문자는 ${product.name}를 다운로드할 수 없습니다.</p>
<p><b>원인:</b> ${esc(reason)}</p>
<p>조치 방법은 홈페이지 저장소의 <code>docs/PCB3D-DOWNLOAD.md</code> ‘다운로드가 멈췄을 때’를 보세요.</p>`
  });
}

// ---------- router ----------

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const cors = corsHeaders(request, env);
    try {
      if (request.method === 'OPTIONS' && path.startsWith('/api/')) return new Response(null, { status: 204, headers: cors });
      if (path === '/api/release' && request.method === 'GET') {
        const res = await handleRelease(env, productOf(url.searchParams.get('product')));
        for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
        return res;
      }
      if (path === '/api/request' && request.method === 'POST') return await handleRequest(request, env, cors, ctx);
      if (path === '/api/resend-code' && request.method === 'POST') return await handleResendCode(request, env, cors);
      if (path === '/api/code-check' && request.method === 'POST') return await handleCodeCheck(request, env, cors);
      if (path === '/api/inquiry' && request.method === 'POST') return await handleInquiry(request, env, cors);
      if (path === '/api/qna' && request.method === 'GET') return await handleQna(env, cors);
      if (path === '/download' && request.method === 'POST') return await handleDownload(request, env);
      if (path === '/manual' && request.method === 'GET') return await handleManual(env, productOf(url.searchParams.get('product')));
      const review = /^\/admin\/r\/([a-z0-9]{10})$/.exec(path);
      if (review && (request.method === 'GET' || request.method === 'POST')) return await handleReview(request, env, review[1]);
      if (path === '/admin' && request.method === 'GET') return await handleAdminList(request, env);
      if (path === '/admin/notify' && (request.method === 'GET' || request.method === 'POST')) return await handleNotify(request, env);
      if (path === '/unsubscribe' && (request.method === 'GET' || request.method === 'POST')) return await handleUnsubscribe(request, env);
      if (path === '/admin/cancel-notice' && (request.method === 'GET' || request.method === 'POST')) return await handleCancelNotice(request, env);
      if (path === '/admin/notes-approve' && (request.method === 'GET' || request.method === 'POST')) return await handleNotesApprove(request, env);
      if (path === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n');
      return new Response('Not found', { status: 404 });
    } catch (e) {
      console.log(`[error] ${path}: ${e?.stack || e}`);
      return path.startsWith('/api/') ? json({ error: 'server_error' }, 500, cors) : page(500, '일시적인 오류', '<p>잠시 후 다시 시도해 주세요.</p>');
    }
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(cleanup(env));
    for (const product of Object.values(PRODUCTS)) {
      ctx.waitUntil(autoNotice(env, product).catch((e) => console.log(`[auto notice failed] ${product.id}: ${e?.stack || e}`)));
      ctx.waitUntil(releaseHealthCheck(env, product).catch((e) => console.log(`[health check failed] ${product.id}: ${e?.stack || e}`)));
    }
  }
};
