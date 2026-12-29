// The optional collaboration server sets the role on the document root.
const WB_SERVICE = document.documentElement?.dataset?.service || null;

// Keep demo logins tab-scoped so different experts can work in separate windows.
const WB_EXPERT_SESSION = STORE_KEY + '_expert_' + (WB_SERVICE || 'local');
const WB_ADMIN_SESSION = STORE_KEY + '_admin_demo';
function wbHasAdminSession() {
  if (WB_SERVICE) return WB_SERVICE === 'admin';
  if (['#expert', '#signed-out'].includes(globalThis.location?.hash)) return false;
  try {
    return sessionStorage.getItem(WB_ADMIN_SESSION) === '1';
  } catch {
    return false;
  }
}
let wbExpertMode = !wbHasAdminSession();
const WB_DISPATCH_STORE = STORE_KEY + '_dispatch_v1';
let wbDispatches = [],
  wbExpert = null,
  wbWriting = false,
  wbSyncVersion = 0;
const wbExpertUrl = () =>
  WB_SERVICE ? location.origin + '/expert' : location.href.split('#')[0] + '#expert';
const wbOpenExpert = () => window.open(wbExpertUrl(), '_blank', 'noopener');

/* Account Menu */
function renderAccountMenu(name) {
  const account = document.getElementById('account');
  const label = wbExpertMode ? String(name || '').trim() || '专家' : '管理员';
  account.innerHTML = `<button type="button" class="acct-btn" aria-expanded="false" aria-controls="accountMenu" onclick="toggleAccountMenu()">
          <span class="acct-avatar">${wbIcon('account')}</span>
          <span class="acct-name" title="${esc(label)}">${esc(label)}</span>${wbIcon('chevronDown')}
        </button>
        <div class="acct-menu" id="accountMenu">
          <button type="button" class="acct-item" onclick="wbAccountAction()">${wbIcon('logout')}退出登录</button>
        </div>`;
  account.onfocusout = (event) => {
    if (!account.contains(event.relatedTarget)) toggleAccountMenu(false);
  };
  account.onkeydown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      toggleAccountMenu(true);
      account.querySelector('.acct-item').focus();
    } else if (event.key === 'Escape' && account.querySelector('.acct-menu.open')) {
      event.preventDefault();
      toggleAccountMenu(false, true);
    }
  };
}
function toggleAccountMenu(open, restoreFocus = false) {
  const menu = document.getElementById('accountMenu');
  if (!menu) return;
  const expanded = menu.classList.toggle('open', open ?? !menu.classList.contains('open'));
  const trigger = menu.previousElementSibling;
  trigger.setAttribute('aria-expanded', String(expanded));
  if (restoreFocus) trigger.focus();
}
function wbAccountAction() {
  toggleAccountMenu(false, true);
  if (wbExpertMode) return wbExpertExit();
  if (wbWriting || !wbBusinessCanLeave() || !wbDiscardPlan() || !imageLeaveAllowed()) return;
  if (
    view.module === 'create' &&
    (wiz.name || wiz.description || wiz.benchTouched) &&
    !confirm('新建评测尚未保存，确定退出登录？')
  )
    return;
  window.removeEventListener('beforeunload', wbConfirmLeave);
  if (WB_SERVICE) {
    location.replace(wbExpertUrl());
    return;
  }
  try {
    sessionStorage.removeItem(WB_ADMIN_SESSION);
  } catch {}
  wbPageHash('expert');
  location.reload();
}
document.addEventListener('click', (event) => {
  if (!event.target.closest('.acct-wrap')) toggleAccountMenu(false);
});
