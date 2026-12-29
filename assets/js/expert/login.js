function wbLoginArtwork() {
  return `<svg class="wb-login-art" viewBox="0 0 480 440" aria-hidden="true" fill="none">
    <defs>
      <linearGradient id="wbFolder" x2="1" y2="1"><stop stop-color="#8bbdff"/><stop offset="1" stop-color="#3479ed"/></linearGradient>
      <linearGradient id="wbSeal" x2=".6" y2="1"><stop stop-color="#589eff"/><stop offset="1" stop-color="currentColor"/></linearGradient>
      <filter id="wbPaperShadow" x="-50%" y="-50%" width="200%" height="210%">
        <feDropShadow dx="0" dy="12" stdDeviation="13" flood-color="#174fba" flood-opacity=".18"/>
      </filter>
    </defs>
    <circle cx="241" cy="220" r="169" stroke="white" stroke-width="1.5" opacity=".75"/>
    <circle cx="241" cy="220" r="143" stroke="#9fc2ff" stroke-dasharray="3 6"/>
    <circle cx="88" cy="148" r="6" fill="#79aeff" stroke="white" stroke-width="2"/>
    <circle cx="399" cy="280" r="5" fill="#79aeff" stroke="white" stroke-width="2"/>
    <path d="M371 70q1 17 17 18-16 1-17 18-1-17-17-18 16-1 17-18M99 298q1 11 12 12-11 1-12 12-1-11-12-12 11-1 12-12" fill="#659fff"/>
    <g filter="url(#wbPaperShadow)">
      <rect x="145" y="101" width="186" height="236" rx="19" fill="url(#wbFolder)" transform="rotate(-14 238 219)"/>
      <rect x="150" y="95" width="186" height="236" rx="19" fill="#c2dcff" stroke="white" transform="rotate(-5 243 213)"/>
      <g transform="rotate(6 247 215)">
        <rect x="154" y="97" width="186" height="236" rx="19" fill="white"/>
        <path d="M182 129h63" stroke="#538df0" stroke-width="9" stroke-linecap="round"/>
        <path d="M182 146h96" stroke="#dbe8fc" stroke-width="6" stroke-linecap="round"/>
        <rect x="178" y="162" width="138" height="81" rx="10" fill="#eff5ff"/>
        <path d="M198 221v-14m24 14v-32m24 32v-23m24 23v-39m24 39v-52" stroke="url(#wbFolder)" stroke-width="13" stroke-linecap="round"/>
        <path d="M181 266l5 5 9-11m-14 34 5 5 9-11" stroke="#4887ed" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
        <path d="M210 266h76m-76 28h48" stroke="#dbe8fc" stroke-width="7" stroke-linecap="round"/>
      </g>
    </g>
    <circle cx="330" cy="299" r="46" fill="url(#wbSeal)" stroke="white" stroke-width="5" filter="url(#wbPaperShadow)"/>
    <path d="M311 299l13 13 25-27" stroke="white" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}
let wbLoginCode = '',
  wbLoginVersion = 0;
let wbInboxRows = [],
  wbInboxFilter = {},
  wbInboxName = '';
function wbResetExpertView() {
  ++wbLoginVersion;
  wbClearReviewEdits();
  if (!WB_SERVICE) {
    try {
      sessionStorage.removeItem(WB_ADMIN_SESSION);
    } catch {}
  }
  document.getElementById('account').innerHTML = '';
  wbLoginCode = '';
  wbExpert = null;
  state = { runs: [], models: [], humanBatches: [] };
  wbInboxRows = [];
  wbInboxFilter = {};
  wbInboxName = '';
  document.getElementById('pageHeader').innerHTML = '';
  Object.assign(view, { module: 'reviews', businessCase: null, businessForm: null });
  document.title = '登录 · Agent 评测工作台';
  document.body.classList.remove('wb-review-active');
  document.body.classList.add('wb-expert', 'wb-login');
}
function wbLoginPage(message = '', admin = false) {
  wbResetExpertView();
  try {
    sessionStorage.removeItem(WB_EXPERT_SESSION);
  } catch {}
  const modeButton = (label, active, action) =>
    `<button type="button" aria-pressed="${active}"${active ? '' : ` onclick="${action}"`}>${label}</button>`;
  const fields = admin
    ? `
    <label class="m3-label" for="adminAccount">账号</label>
    <input id="adminAccount" class="m3-input" placeholder="请输入账号" autocomplete="off" spellcheck="false" required>
    <label class="m3-label" for="adminPassword">密码</label>
    <input id="adminPassword" class="m3-input" type="password" placeholder="请输入密码" autocomplete="off" required>`
    : `
    <label class="m3-label" for="expertCode">个人登录码</label>
    <input id="expertCode" class="m3-input" placeholder="请输入管理员提供的登录码" autocomplete="off" spellcheck="false" required maxlength="32">`;
  document.getElementById('pageBody').innerHTML = `<div class="wb-login-page">
    ${wbLoginArtwork()}
    <section class="wb-login-form">
      <h1>${wbLoginBrand()}</h1>
      <div class="wb-access" role="group" aria-label="登录方式">
        ${modeButton('专家登录', !admin, 'wbLoginPage()')}
        ${modeButton('管理员登录', admin, 'wbChooseAdmin()')}
      </div>
      <form autocomplete="off" aria-describedby="wbLoginMessage" oninput="document.getElementById('wbLoginMessage').textContent=''" onsubmit="event.preventDefault();${admin ? 'wbAdminLogin' : 'wbExpertLogin'}(this)">
        ${fields}
        <div id="wbLoginMessage" role="alert">${esc(message)}</div>
        <button type="submit" class="m3-btn m3-btn-filled">登录</button>
      </form>
    </section>
  </div>`;
  document.getElementById(admin ? 'adminAccount' : 'expertCode').focus?.();
}
function wbChooseAdmin() {
  if (WB_SERVICE) {
    location.assign('/');
    return;
  }
  wbLoginPage('', true);
}
function wbAdminLogin(form) {
  if (WB_SERVICE || !wbExpertMode) return;
  const account = document.getElementById('adminAccount'),
    password = document.getElementById('adminPassword');
  if (!account.value.trim() || !password.value.trim()) {
    document.getElementById('wbLoginMessage').textContent = '请输入账号和密码';
    (!account.value.trim() ? account : password).focus();
    return;
  }
  form.reset();
  try {
    sessionStorage.setItem(WB_ADMIN_SESSION, '1');
  } catch {}
  ++wbLoginVersion;
  wbExpertMode = false;
  document.body.classList.remove('wb-expert', 'wb-login');
  document.title = '智能体评测平台 — Agent 全生命周期评测';
  if (!location.hash || ['#expert', '#signed-out'].includes(location.hash)) wbPageHash('runs');
  view.module = 'runs';
  wbStartAdmin();
}
async function wbRestoreExpert() {
  let code;
  try {
    code = sessionStorage.getItem(WB_EXPERT_SESSION);
  } catch {}
  if (!code || location.hash === '#signed-out') return wbLoginPage();
  wbResetExpertView();
  const version = wbLoginVersion,
    body = document.getElementById('pageBody');
  body.innerHTML = '<div class="wb-restoring" role="status">正在加载评审题目…</div>';
  try {
    const inbox = await wbDispatchRequest('login', { code });
    if (version !== wbLoginVersion) return;
    wbLoginCode = code;
    wbShowInbox(inbox);
  } catch (e) {
    if (version !== wbLoginVersion) return;
    if (e.message.includes('登录码无效')) return wbLoginPage(e.message);
    body.innerHTML = `<div class="wb-restoring" role="alert">暂时无法加载评审题目
      ${UI.button({ label: '重试', action: 'wbRestoreExpert()' })}
      ${UI.button({ label: '退出登录', action: 'wbExpertExit()' })}</div>`;
  }
}
async function wbExpertLogin(form) {
  const code = document.getElementById('expertCode').value.trim().toUpperCase();
  if (!code) {
    document.getElementById('wbLoginMessage').textContent = '请输入个人登录码';
    return;
  }
  const version = ++wbLoginVersion,
    submit = form.querySelector('button');
  submit.disabled = true;
  try {
    const inbox = await wbDispatchRequest('login', { code });
    if (version !== wbLoginVersion) return;
    wbLoginCode = code;
    // Retire only the old review keys belonging to this signed-in expert's assignments.
    for (const job of inbox.jobs)
      for (const { key } of job.questions) {
        try {
          localStorage.removeItem(
            STORE_KEY + '_draft_' + JSON.stringify([WB_SERVICE || 'local', job.profileId, job.id, key]),
          );
        } catch {}
      }
    wbShowInbox(inbox);
    if (location.hash === '#signed-out') wbPageHash('expert');
    try {
      sessionStorage.setItem(WB_EXPERT_SESSION, code);
    } catch {}
  } catch (e) {
    if (version !== wbLoginVersion) return;
    wbLoginCode = '';
    document.getElementById('wbLoginMessage').textContent = e.message;
    submit.disabled = false;
  }
}

function wbLoginBrand() {
  return `<span class="wb-login-brand m3-brand-title"><span class="m3-logo" aria-hidden="true">${document.querySelector('.m3-brand .m3-logo').innerHTML}</span>Agent 评测工作台</span>`;
}
function wbExpertHeader(name, title = '') {
  document.title = (title || '专家评审') + ' · Agent 评测工作台';
  document.getElementById('topBreadcrumb').innerHTML = title
    ? `${wbLoginBrand()}<div class="wb-review-path">
        <button type="button" class="wb-breadcrumb-link" title="返回评审列表" onclick="wbMyTasks()">评审列表</button>
        <span aria-hidden="true">/</span><h1 aria-current="page">${esc(title)}</h1>
      </div>`
    : `${wbLoginBrand()}<span class="wb-expert-section">专家评审</span>`;
  renderAccountMenu(name);
}
