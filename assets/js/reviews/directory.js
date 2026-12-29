// Personal codes authenticate an expert. Assignment IDs scope task access.
const WB_ROSTER_KEY = STORE_KEY + '_experts_v1';

let wbRoster = [],
  wbRosterRevision = 0;
function wbLocalRoster() {
  const roster = JSON.parse(localStorage.getItem(WB_ROSTER_KEY) || 'null') || wbCloneData(WB_ROSTER_SEED);
  let changed = false;
  if (roster.some((p) => !p.loginCode)) {
    for (const seed of WB_ROSTER_SEED.slice(4))
      if (!roster.some((p) => p.id === seed.id)) roster.push({ ...seed });
    for (const p of roster) {
      delete p.field;
      p.loginCode ||= wbNewCode();
    }
    changed = true;
  }
  for (const p of roster)
    if (!p.createdAt) {
      p.createdAt = WB_ROSTER_SEED.find((seed) => seed.id === p.id)?.createdAt || new Date().toISOString();
      changed = true;
    }
  for (const p of roster)
    if ('active' in p || p.enabled == null) {
      delete p.active;
      p.enabled ??= true;
      changed = true;
    }
  if (changed) localStorage.setItem(WB_ROSTER_KEY, JSON.stringify(roster));
  return roster;
}
function wbLocalProfile(profile, reset = false) {
  const roster = wbLocalRoster(),
    i = roster.findIndex((p) => p.id === profile.id);
  if ((roster[i]?.version || 0) !== profile.version) throw Error('档案已变更，请重新打开后再试');
  const next = {
    id: profile.id,
    createdAt: i < 0 ? new Date().toISOString() : roster[i].createdAt,
    name: profile.name,
    org: profile.org,
    enabled: profile.enabled ?? roster[i]?.enabled ?? true,
    version: profile.version + 1,
    loginCode: reset || i < 0 ? wbNewCode() : roster[i].loginCode,
  };
  if (i < 0) roster.unshift(next);
  else roster[i] = next;
  localStorage.setItem(WB_ROSTER_KEY, JSON.stringify(roster));
  return roster;
}
async function wbResetPersonalCode(id) {
  const p = wbProfile(id);
  if (!p || !confirm(`重置 ${id}（${p.name}）的个人登录码？原码立即失效，已交评分保留。`)) return;
  try {
    await wbPersistProfile(p, true);
    UI.closeSheet();
    renderApp();
    if (wbCanAssign(wbProfile(id))) wbShowInvite(id);
    else UI.snackbar('登录码已重置');
  } catch (e) {
    UI.snackbar(e.message);
  }
}
async function wbLoadRoster() {
  const revision = ++wbRosterRevision;
  try {
    const roster = await wbDispatchRequest('roster');
    if (revision !== wbRosterRevision || JSON.stringify(roster) === JSON.stringify(wbRoster)) return;
    wbRoster = roster;
    const credentials = document.querySelector?.('#sheetBody .wb-profile-code');
    if (credentials?.dataset?.personId) {
      const p = wbProfile(credentials.dataset.personId);
      if (!wbCanAssign(p) || credentials.querySelector('.wb-login-code span').textContent !== p.loginCode)
        UI.closeSheet();
    }
    const invite = document.querySelector?.('#sheetBody #wbInviteText');
    if (invite?.dataset?.personId) {
      const p = wbProfile(invite.dataset.personId);
      if (!wbCanAssign(p) || invite.textContent !== wbInviteText(p)) UI.closeSheet();
    }
    wbRefreshAllocation();
    if (view.module === 'directory' || view.module === 'reviews') renderApp();
  } catch (e) {
    UI.snackbar('专家名单加载失败，' + e.message);
  }
}
function wbProfile(id) {
  return wbRoster.find((p) => p.id === id);
}
function wbProfileStats(p) {
  const jobs = wbDispatches.filter((d) => d.profileId === p.id);
  const submitted = jobs.reduce((n, d) => n + Object.keys(d.reviews).length, 0);
  const pending = jobs
    .filter((d) => !d.disabled)
    .reduce((n, d) => n + d.keys.filter((k) => !d.reviews[k]).length, 0);
  return { jobs, submitted, pending };
}
function wbCanAssign(p) {
  return !!p && p.enabled !== false;
}
function wbAccountStatus(p) {
  return wbCanAssign(p) ? UI.status('已启用', 'success') : UI.status('已禁用', 'neutral');
}
function wbProfileCreated(p) {
  return p.createdAt ? wbDate(p.createdAt) : '—';
}
function wbDirectoryList() {
  const { col, link, actions } = UI,
    rows = wbRoster;
  const departments = [...new Set(rows.map((p) => p.org).filter(Boolean))];
  return {
    label: '专家管理',
    rows,
    flexMin: 76,
    search: ['expertSearch', '搜索编号、姓名或组织', (p) => [p.id, p.name, p.org]],
    filters: [
      ['expertField', '组织', [['', '全部组织'], ...departments.map((f) => [f, f])], (p, v) => p.org === v],
    ],
    columns: [
      col('编号', (p) => p.id, [110, 160]),
      { ...UI.titleCol('姓名', (p) => p.name), kind: 'name' },
      col('组织', (p) => p.org || '—', [84, 226]),
      col(
        '登录码',
        (p) => (wbCanAssign(p) && p.loginCode ? { type: 'loginCode', id: p.id, code: p.loginCode } : '—'),
        [128, 168],
      ),
      col('账户状态', wbAccountStatus, [86, 112]),
      col('创建时间', wbProfileCreated, [98, 165], 'date'),
      actions(
        (p) => [
          wbCanAssign(p) && link('复制邀请', `wbCopyInvite(${assetArg(p.id)})`),
          link('编辑', `wbProfileEditor(${assetArg(p.id)})`),
          link(wbCanAssign(p) ? '禁用' : '启用', `wbSetAccountEnabled(${assetArg(p.id)})`),
          UI.remove(`wbDeleteProfile(${assetArg(p.id)})`),
        ],
        [214, 240],
      ),
    ],
    empty: { title: '暂无符合条件的专家账号', desc: '请调整搜索词或筛选条件，也可以新增专家。' },
  };
}
function wbProfileEditor(id) {
  const p = wbProfile(id),
    field = (label, key, value, max, placeholder) =>
      UI.field(
        label,
        key,
        `<input class="m3-input" maxlength="${max}" value="${esc(value || '')}" placeholder="${placeholder}">`,
      );
  const code = wbCanAssign(p)
    ? `<div class="m3-field"><div class="m3-label">个人登录码</div><div class="wb-profile-code" data-person-id="${esc(id)}">
    <span class="wb-sample-id wb-login-code">${wbCopyableId(p.loginCode, '登录码')}</span>
    ${UI.button({ label: '重置', variant: 'link', action: `wbResetPersonalCode(${assetArg(id)})` })}</div></div>`
    : '';
  UI.openSheet({
    title: p ? '编辑专家信息' : '新增专家',
    showClose: false,
    bodyHtml: `<div class="wb-profile-form">
      ${field('姓名', 'profileName', p?.name, 32, '填写姓名')}
      ${field('组织', 'profileOrg', p?.org, 64, '填写组织（选填）')}
      ${code}
      <div id="wbProfileError" role="alert"></div></div>`,
    footerHtml:
      wbBtn('取消', 'UI.closeSheet()') +
      wbBtn(
        p ? '保存' : '创建并生成邀请',
        `wbSaveProfile(this,${assetArg(p?.id || '')},${p?.version || 0})`,
        true,
      ),
  });
}
async function wbSaveProfile(button, id, version) {
  const get = (key) => document.getElementById(key).value.trim();
  const name = get('profileName'),
    error = document.getElementById('wbProfileError');
  if (!name) {
    error.textContent = '请填写姓名';
    document.getElementById('profileName').focus();
    return;
  }
  const profile = {
    id: id || 'EX-' + wbNewCode().slice(0, 6),
    version,
    name,
    org: get('profileOrg'),
    enabled: wbProfile(id)?.enabled !== false,
  };
  button.disabled = true;
  try {
    await wbPersistProfile(profile);
    if (!id) Object.assign(view, { expertSearch: '', expertField: '' });
    UI.closeSheet();
    renderApp();
    if (!id) wbShowInvite(profile.id);
    else UI.snackbar('账号资料已更新');
  } catch (e) {
    error.textContent = e.message;
    button.disabled = false;
  }
}
async function wbPersistProfile(profile, reset = false) {
  const roster = await wbDispatchRequest('profile', { profile, reset });
  ++wbRosterRevision;
  wbRoster = roster;
}
async function wbSetAccountEnabled(id) {
  const p = wbProfile(id);
  if (!p) return;
  const enabled = p.enabled === false;
  if (
    !confirm(
      enabled
        ? `启用 ${id}（${p.name}）的账号？原登录码将恢复使用。`
        : `禁用 ${id}（${p.name}）的账号？该专家将无法登录、打开题目或提交，历史记录保留。`,
    )
  )
    return;
  try {
    await wbPersistProfile({ ...p, enabled });
    UI.closeSheet();
    renderApp();
    UI.snackbar(enabled ? '账号已启用' : '账号已禁用');
  } catch (e) {
    UI.snackbar(e.message);
    await wbLoadRoster();
  }
}
function wbInviteText(p) {
  return `${p.name}，您好！邀请您参与智能体评测。请打开下方链接，输入登录码即可查看您的评审题目。\n\n专家端链接\n${wbExpertUrl()}\n\n个人登录码　${p.loginCode}\n\n登录码仅供本人使用，请勿转发。感谢您的支持！`;
}
function wbShowInvite(id, manual = false) {
  const p = wbProfile(id);
  if (!wbCanAssign(p)) return UI.snackbar('账号不可用，请刷新后重试');
  const note = !WB_SERVICE
    ? '当前邀请仅限此浏览器使用。跨设备邀请请使用协作版。'
    : /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
      ? '当前链接仅限本机。请从专家可访问的地址打开管理端后复制。'
      : '';
  UI.openSheet({
    title: '邀请消息',
    bodyHtml: `<div class="wb-invite" id="wbInviteText" data-person-id="${id}">${esc(wbInviteText(p))}</div>${note ? `<p class="wb-invite-note">${note}</p>` : ''}`,
    footerHtml: wbBtn('关闭', 'UI.closeSheet()') + wbBtn('复制完整消息', `wbCopyInvite('${id}')`, true),
  });
  if (manual) {
    const range = document.createRange();
    range.selectNodeContents(document.getElementById('wbInviteText'));
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    UI.snackbar('已选中邀请消息，请手动复制');
  }
}
async function wbCopyInvite(id) {
  const p = wbProfile(id);
  if (!wbCanAssign(p)) return UI.snackbar('账号不可用，请刷新后重试');
  const text = wbInviteText(p);
  if (!(await wbWriteClipboard(text))) return wbShowInvite(id, true);
  UI.snackbar(WB_SERVICE ? '邀请消息已复制' : '邀请消息已复制，仅限此浏览器使用');
}
async function wbDeleteProfile(id) {
  const p = wbProfile(id);
  if (
    !p ||
    !confirm(
      `删除 ${id}（${p.name}）的账号？登录码将失效，未完成的分发将停用，已交评分与历史记录保留。删除后无法恢复。`,
    )
  )
    return;
  try {
    const { roster, items } = await wbDispatchRequest('removeProfile', { id, version: p.version });
    ++wbRosterRevision;
    ++wbSyncVersion;
    wbRoster = roster;
    wbDispatches = items;
    wbReconcile();
    UI.closeSheet();
    renderApp();
    UI.snackbar('专家账号已删除');
  } catch (e) {
    UI.snackbar(e.message);
    await wbLoadRoster();
  }
}
