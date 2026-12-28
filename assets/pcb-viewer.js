// Download area of the PCB 3D Builder and PCB Viewer pages (KO and EN): shows the latest release, takes a question / use case in exchange for a
// one-time download code sent by email, and posts the code to the download server. Server: workers/pcb3d-api.
// The program comes from the markup: data-product="viewer" data-product-name="PCB Viewer-Lite" (default: PCB 3D Builder).
(() => {
  'use strict';
  const EN = document.documentElement.lang === 'en';
  const CONFIG = window.PCB3D_CONFIG || {};
  const API = CONFIG.api;
  const configured = API && !API.includes('REPLACE_ME');

  const area = document.querySelector('.pv-download[data-download-area]');
  if (!area) return;
  const PRODUCT = area.dataset.product || 'pcb3d';
  const PRODUCT_NAME = area.dataset.productName || 'PCB 3D Builder';
  const title = area.querySelector('[data-release-title]');
  const details = area.querySelector('[data-release-details]');
  const manualArea = area.querySelector('[data-manual-area]');
  const installHelp = area.querySelector('[data-install-help]');
  const requestForm = area.querySelector('[data-request-form]');
  const submitButton = area.querySelector('[data-request-submit]');
  const hint = area.querySelector('[data-request-hint]');
  const codeResult = area.querySelector('[data-code-result]');
  const codeEmail = area.querySelector('[data-code-email]');
  const codeTimer = area.querySelector('[data-code-timer]');
  const resendButton = area.querySelector('[data-code-resend]');
  const redeemForm = area.querySelector('[data-redeem-form]');
  const message = area.querySelector('[data-download-message]');
  const turnstileBox = area.querySelector('[data-turnstile]');

  const T = EN ? {
    notConfigured: 'Download is being prepared. Please check back soon or contact us by email.',
    sending: 'Sending…',
    issued: 'We sent you the download code. Enter it below within 10 minutes.',
    resent: 'A new code has been sent. Earlier codes no longer work.',
    filled: 'The code from your email is filled in. Press "Download installer".',
    timeUp: 'The code has expired. Press "Send the code again" to get a new one.',
    checking: 'Checking the code…',
    starting: (mb) => `Your download is starting.${mb ? ` It is about ${mb} MB${mb >= 100 ? ', so it may take a few minutes' : ''}.` : ''}`,
    used: 'This code has already been used. Leave a new request to get a new code.',
    expired: 'This code has expired (10 minutes). Request a new code.',
    unknown: 'This code was not found. Check it and try again.',
    format: 'Enter the 8-character code, e.g. AB2C-D3EF.'
  } : {
    notConfigured: '다운로드를 준비하고 있습니다. 잠시 후 다시 방문하시거나 이메일로 문의해 주세요.',
    sending: '보내는 중…',
    issued: '다운로드 코드를 메일로 보냈습니다. 10분 안에 아래에 입력해 주세요.',
    resent: '새 코드를 보냈습니다. 이전 코드는 더 이상 쓸 수 없습니다.',
    filled: '메일의 코드가 입력되었습니다. [설치 파일 다운로드]를 눌러 주세요.',
    timeUp: '코드 유효 시간이 지났습니다. [코드 다시 보내기]를 눌러 새 코드를 받아 주세요.',
    checking: '코드를 확인하고 있습니다…',
    starting: (mb) => `다운로드를 시작합니다.${mb ? (mb >= 100 ? ` 약 ${mb}MB라 몇 분 걸릴 수 있습니다.` : ` 파일 크기는 약 ${mb}MB입니다.`) : ''}`,
    used: '이미 사용한 코드입니다. 새로 신청하면 새 코드를 받을 수 있습니다.',
    expired: '유효 시간(10분)이 지난 코드입니다. 새 코드를 받아 주세요.',
    unknown: '코드를 찾을 수 없습니다. 다시 확인해 주세요.',
    format: '8자리 코드를 입력해 주세요. 예: AB2C-D3EF'
  };

  const ERRORS = EN ? {
    invalid_email: 'Please check your email address.',
    invalid_company: 'Please enter your company name (or "Personal").',
    title_too_short: 'Please enter a title of at least 4 characters.',
    body_too_short: 'Please write at least 20 characters in the message.',
    consent_required: 'Please agree to the collection and use of personal information.',
    captcha_failed: 'The spam check failed. Please wait a moment and try again.',
    rate_limited: 'Too many requests today. Please try again tomorrow or contact us by email.',
    not_available: 'No installer is available at the moment. Please try again later.',
    mail_failed: 'Your request was saved, but the email could not be sent. Press "Send the code again" in a moment.',
    resend_limit: 'The code can be sent up to 3 times per request. Please contact us by email.',
    too_soon: 'Please wait 30 seconds before sending the code again.',
    not_found: 'This request has expired. Please leave a new request.',
    network_error: 'The request failed because of a network error. Check your connection and try again.',
    server_error: 'A temporary error occurred. Please try again shortly.'
  } : {
    invalid_email: '이메일 주소를 확인해 주세요.',
    invalid_company: "회사명을 입력해 주세요. 개인이면 '개인'이라고 적어 주세요.",
    title_too_short: '제목을 4자 이상 입력해 주세요.',
    body_too_short: '내용을 20자 이상으로 적어 주세요.',
    consent_required: '개인정보 수집 · 이용에 동의해 주세요.',
    captcha_failed: '스팸 방지 확인에 실패했습니다. 잠시 후 다시 시도해 주세요.',
    rate_limited: '오늘 신청 가능한 횟수를 넘었습니다. 내일 다시 시도하시거나 이메일로 문의해 주세요.',
    not_available: '지금은 받을 수 있는 설치 파일이 없습니다. 잠시 후 다시 시도해 주세요.',
    mail_failed: '신청은 저장되었지만 메일을 보내지 못했습니다. 잠시 후 [코드 다시 보내기]를 눌러 주세요.',
    resend_limit: '코드는 신청 1건당 3번까지 보낼 수 있습니다. 이메일로 문의해 주세요.',
    too_soon: '30초 뒤에 다시 보내 주세요.',
    not_found: '신청 정보가 만료되었습니다. 다시 신청해 주세요.',
    network_error: '네트워크 오류로 요청하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.',
    server_error: '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.'
  };

  let turnstileWidget = null;
  let requestId = null;
  let timer = null;
  let installerMb = 0;

  function showMessage(text, kind = '') {
    message.textContent = text;
    message.className = `pv-msg${kind ? ` is-${kind}` : ''}`;
    message.hidden = !text;
  }

  // Problems with the request form are shown right next to its button (blinking a few times), where the
  // visitor is looking, and the field to fix gets the focus. Cleared as soon as the form is edited.
  const FIELD = { invalid_email: 'email', invalid_company: 'company', title_too_short: 'title', body_too_short: 'body', consent_required: 'consentPrivacy' };
  function showHint(code) {
    hint.textContent = ERRORS[code] || ERRORS.server_error;
    hint.hidden = false;
    hint.classList.remove('is-blinking');
    void hint.offsetWidth; // restart the animation on repeated errors
    hint.classList.add('is-blinking');
    const field = FIELD[code] && requestForm.elements[FIELD[code]];
    if (field) field.focus({ preventScroll: true });
  }
  function clearHint() {
    hint.hidden = true;
    hint.textContent = '';
  }

  function formatSize(bytes) {
    if (!bytes) return '-';
    const mb = bytes / (1024 * 1024);
    return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  function normalizeCode(value) {
    const raw = String(value || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    return raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : null;
  }

  function setEnabled(enabled) {
    for (const el of area.querySelectorAll('input, select, textarea, button')) el.disabled = !enabled;
  }

  async function api(path, body) {
    try {
      const res = await fetch(API + path, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined
      });
      return { ok: res.ok, data: await res.json().catch(() => ({})) };
    } catch {
      return { ok: false, data: { error: 'network_error' } };
    }
  }

  async function loadRelease() {
    const { ok, data } = await api(`/api/release?product=${PRODUCT}`);
    // A server that does not know this product answers with the default one: never offer the wrong installer.
    if (!ok || !data.available || (data.product || 'pcb3d') !== PRODUCT) {
      showMessage(T.notConfigured);
      setEnabled(false);
      return;
    }
    const version = String(data.tag || '').replace(/^v/i, '');
    title.textContent = `${PRODUCT_NAME} ${version}`.trim();
    details.querySelector('[data-release="version"]').textContent = version || '-';
    details.querySelector('[data-release="size"]').textContent = formatSize(data.installer?.size);
    installerMb = Math.round((data.installer?.size || 0) / (1024 * 1024));
    if (data.manual) {
      manualArea.querySelector('[data-manual-link]').href = `${API}/manual?product=${PRODUCT}`;
      manualArea.hidden = false;
    }
    details.hidden = false;
  }

  function loadTurnstile() {
    if (!CONFIG.turnstileSiteKey || CONFIG.turnstileSiteKey.includes('REPLACE_ME')) return;
    window.pcb3dTurnstileReady = () => {
      turnstileWidget = window.turnstile.render(turnstileBox, {
        sitekey: CONFIG.turnstileSiteKey, language: EN ? 'en' : 'ko', appearance: 'interaction-only'
      });
    };
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=pcb3dTurnstileReady&render=explicit';
    script.async = true;
    document.head.appendChild(script);
  }

  function startTimer(expiresAt) {
    clearInterval(timer);
    const tick = () => {
      const left = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
      codeTimer.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
      if (left === 0) {
        clearInterval(timer);
        showMessage(T.timeUp, 'error');
      }
    };
    tick();
    timer = setInterval(tick, 1000);
  }

  // Shows "check your email" after a request or a resend. data.devCode only exists on a local test server.
  function showSent(data, okMessage) {
    requestId = data.requestId || requestId;
    requestForm.hidden = true;
    codeEmail.textContent = data.email || '';
    codeResult.hidden = false;
    if (data.devCode) redeemForm.elements.code.value = data.devCode;
    if (data.error) {
      showMessage(ERRORS[data.error] || ERRORS.server_error, 'error');
      return;
    }
    startTimer(data.expiresAt);
    showMessage(okMessage, 'ok');
    codeResult.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function resendCode() {
    if (!requestId) return;
    resendButton.disabled = true;
    const { ok, data } = await api('/api/resend-code', { requestId });
    resendButton.disabled = false;
    if (ok || data.error === 'mail_failed') showSent(data, T.resent);
    else showMessage(ERRORS[data.error] || ERRORS.server_error, 'error');
  }

  async function submitRequest(event) {
    event.preventDefault();
    const form = new FormData(requestForm);
    const payload = {
      product: PRODUCT,
      lang: EN ? 'en' : 'ko',
      category: form.get('category'),
      title: String(form.get('title') || '').trim(),
      body: String(form.get('body') || '').trim(),
      email: String(form.get('email') || '').trim(),
      company: String(form.get('company') || '').trim(),
      website: String(form.get('website') || ''),
      consentPrivacy: form.get('consentPrivacy') === 'on',
      consentPublish: form.get('consentPublish') === 'on',
      consentUpdates: form.get('consentUpdates') === 'on',
      turnstileToken: turnstileWidget !== null ? window.turnstile.getResponse(turnstileWidget) : ''
    };
    // Same checks as the server, so most mistakes are caught before sending.
    const local = !payload.email.includes('@') ? 'invalid_email'
      : !payload.company ? 'invalid_company'
        : payload.title.length < 4 ? 'title_too_short'
          : payload.body.replace(/\s/g, '').length < 20 ? 'body_too_short'
            : !payload.consentPrivacy ? 'consent_required' : null;
    if (local) {
      showHint(local);
      return;
    }
    clearHint();

    submitButton.disabled = true;
    const label = submitButton.textContent;
    submitButton.textContent = T.sending;
    const { ok, data } = await api('/api/request', payload);
    submitButton.disabled = false;
    submitButton.textContent = label;
    if (turnstileWidget !== null) window.turnstile.reset(turnstileWidget);

    if (ok || (data.error === 'mail_failed' && data.requestId)) {
      showSent(data, T.issued);
      return;
    }
    showHint(data.error);
  }

  async function submitRedeem(event) {
    event.preventDefault();
    const code = normalizeCode(redeemForm.elements.code.value);
    if (!code) {
      showMessage(T.format, 'error');
      return;
    }
    redeemForm.elements.code.value = code;
    showMessage(T.checking);
    // Check first so wrong / used codes get a message here instead of an error page.
    const { ok, data } = await api('/api/code-check', { code, product: PRODUCT });
    if (!ok) {
      showMessage(ERRORS[data.error] || ERRORS.server_error, 'error');
      return;
    }
    if (data.state !== 'valid') {
      showMessage(T[data.state] || T.unknown, 'error');
      return;
    }
    showMessage(T.starting(installerMb), 'ok');
    if (installHelp) installHelp.open = true; // the next step is installing: show how to get past the Windows warning
    // A regular form post: the browser downloads the file and stays on this page.
    redeemForm.action = `${API}/download`;
    redeemForm.submit();
  }

  if (!configured) {
    showMessage(T.notConfigured);
    setEnabled(false);
    return;
  }
  requestForm.addEventListener('submit', submitRequest);
  requestForm.addEventListener('input', clearHint);
  requestForm.addEventListener('change', clearHint);
  redeemForm.addEventListener('submit', submitRedeem);
  resendButton.addEventListener('click', resendCode);
  const releaseReady = loadRelease();
  loadTurnstile();
  // Opened from the link in the code email: ?code=XXXX-XXXX#download
  const linked = normalizeCode(new URLSearchParams(location.search).get('code'));
  if (linked) {
    redeemForm.elements.code.value = linked;
    showMessage(T.filled, 'ok');
    history.replaceState(history.state, '', location.pathname + location.hash);
    // Bring the code field and the download button to the middle of the screen. The release box above it is
    // filled in from the server and images / video settle late; both push the form down after the browser's
    // own jump to #download. So scroll once they are done, then keep the button in view for a few seconds
    // in case something still moves it — unless the visitor starts scrolling.
    const button = redeemForm.querySelector('[type="submit"]');
    let visitorScrolled = false;
    for (const type of ['wheel', 'touchstart', 'keydown']) {
      window.addEventListener(type, () => { visitorScrolled = true; }, { once: true, passive: true });
    }
    const inView = () => {
      const r = button.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight;
    };
    const toCode = (behavior) => {
      if (!visitorScrolled && !inView()) redeemForm.scrollIntoView({ behavior, block: 'center' });
    };
    const pageLoaded = document.readyState === 'complete'
      ? Promise.resolve()
      : new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
    const settled = Promise.all([releaseReady, pageLoaded]);
    Promise.race([settled, new Promise((resolve) => setTimeout(resolve, 4000))]).then(() => {
      toCode('smooth');
      button.focus({ preventScroll: true });
      for (const ms of [1200, 2500, 4000]) setTimeout(() => toCode('auto'), ms);
    });
  }
})();
