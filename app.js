// 折扣率模型平台前端
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pct = (v, d = 2) => v == null ? '—' : (v * 100).toFixed(d) + '%';
const num = (v, d = 0) => v == null ? '—' : Number(v).toLocaleString('en-US', {maximumFractionDigits: d, minimumFractionDigits: d});
const mny = v => v == null ? '—' : (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : num(v));
const f4 = v => v == null ? '—' : Number(v).toFixed(4);
const C = {ac: '#5b5bf6', ac2: '#0ea5e9', ok: '#10b981', warn: '#f59e0b', bad: '#ef4444', pink: '#ec4899', tx2: '#5b6478', grid: '#eef1f6'};
const PAL = ['#5b5bf6', '#0ea5e9', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6', '#f97316', '#14b8a6', '#e11d48', '#84cc16', '#6366f1', '#06b6d4'];
const METHOD = {option1: 'Option1', option2: 'Option2'};
const charts = {};
const S = {funds: [], method: 'option1', last: null, cfg: null, cmp: null};

const api = (url, opt) => window.staticApi(url, opt);
function toast(m, ms = 3500) { const t = $('#toast'); t.innerHTML = m; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', ms); }
function chart(id) { if (!charts[id]) charts[id] = echarts.init(document.getElementById(id), null, {renderer: 'canvas'}); return charts[id]; }
window.addEventListener('resize', () => Object.values(charts).forEach(c => c.resize()));
const axis = {axisLine: {lineStyle: {color: '#d5dae6'}}, axisLabel: {color: C.tx2}, splitLine: {lineStyle: {color: C.grid}}};
const base = {backgroundColor: 'transparent', textStyle: {color: C.tx2, fontFamily: 'Inter,PingFang SC'}, grid: {left: 60, right: 24, top: 36, bottom: 36},
  tooltip: {trigger: 'axis', backgroundColor: '#ffffff', borderColor: '#e6e9f2', textStyle: {color: '#1d2433'}, extraCssText: 'box-shadow:0 8px 24px rgba(20,30,60,.12);border-radius:10px'}, legend: {textStyle: {color: C.tx2}, top: 0}};
async function busy(btn, fn) { const t = btn.innerHTML; btn.innerHTML = '<span class="spin"></span>'; btn.disabled = true;
  try { return await fn(); } catch (e) { toast(esc(e.message)); } finally { btn.innerHTML = t; btn.disabled = false; } }

// 导航
function go(s) {
  $$('#nav button').forEach(x => x.classList.toggle('on', x.dataset.s === s));
  $$('.sec').forEach(x => x.classList.toggle('on', x.id === 's-' + s));
  ({dash: loadDash, config: loadConfig, calc: runCalc, compare: runCompare, prices: loadSecs, log: () => loadLog()})[s]?.();
  setTimeout(() => Object.values(charts).forEach(c => c.resize()), 50);
}
$$('#nav button').forEach(b => b.onclick = () => go(b.dataset.s));
document.addEventListener('click', e => { const a = e.target.closest('[data-go]'); if (a) { e.preventDefault(); go(a.dataset.go); } });
$('#logout').onclick = async e => { e.preventDefault(); await api('/api/logout', {method: 'POST'}); location.href = '/login'; };

async function refreshFunds(keep) {
  const o = await api('/api/overview');
  S.funds = o.funds;
  $('#dbinfo').innerHTML = `${o.securities} 个代码 · ${num(o.prices)} 条收盘价<br>${o.last_fetch ? '最近抓取 ' + esc(o.last_fetch.finished_at || o.last_fetch.started_at).replace('T', ' ') + ' UTC' : ''}`;
  if (!o.auth) $('#logout').style.display = 'none';
  const opts = o.funds.map(f => `<option value="${f.id}">${esc(f.code)} · ${esc(f.name)}</option>`).join('');
  $$('.fundsel').forEach(s => { const v = s.value; s.innerHTML = opts; if (keep && v && o.funds.some(f => f.id == v)) s.value = v; });
  return o;
}
async function init() { await refreshFunds(); loadDash(); }

// ---------------- 总览 ----------------
$('#d-fund').onchange = loadDash; $('#d-ext').onchange = loadDash;
$$('#d-method button').forEach(b => b.onclick = () => { $$('#d-method button').forEach(x => x.classList.toggle('on', x === b)); S.method = b.dataset.v; loadDash(); });
async function loadDash() {
  const has = S.funds.length > 0;
  $('#d-empty').hidden = has; $('#d-body').hidden = !has;
  if (!has) return;
  const f = S.funds.find(x => x.id == $('#d-fund').value);
  if (!f.periods.length) { $('#kpis').innerHTML = `<div class="card empty" style="grid-column:1/-1">该产品尚无 Portfolio。<a href="#" data-go="config">去配置</a></div>`; return; }
  const r = await api('/api/run', {method: 'POST', json: {fund_id: f.id, ext_years: +$('#d-ext').value, method: S.method}});
  const ps = r.periods, lt = ps[0];
  $('#kpis').innerHTML = [
    ['综合折扣率', `<span class="grad">${pct(lt.discount_rate)}</span>`, `${lt.period_end} · 到期日 ${lt.maturity} · L ${lt.L} 天`],
    ['总估值', mny(lt.total_fmv), `${lt.holdings.length} 项持仓`],
    ['估值下降', mny(lt.decrease), `剩余 ${mny(lt.remaining)}`],
    ['ITD Carry（折后）', mny(lt.carry.itd_after), `YTD ${mny(lt.carry.ytd_after)} · 减少 ${mny(lt.carry.movement)}`],
  ].map(([l, v, d]) => `<div class="card kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="d">${d}</div></div>`).join('');
  const xs = ps.map(p => p.period_end).reverse();
  chart('c-rate').setOption({...base, xAxis: {type: 'category', data: xs, ...axis}, yAxis: {type: 'value', ...axis, axisLabel: {color: C.tx2, formatter: v => (v * 100) + '%'}},
    tooltip: {...base.tooltip, valueFormatter: v => pct(v)},
    series: [{name: '综合折扣率', type: 'line', smooth: true, symbolSize: 9, data: ps.map(p => p.discount_rate).reverse(), lineStyle: {width: 3, color: C.ac},
      itemStyle: {color: C.ac}, areaStyle: {color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{offset: 0, color: 'rgba(91,91,246,.28)'}, {offset: 1, color: 'rgba(91,91,246,0)'}])},
      label: {show: true, color: '#3730a3', fontWeight: 600, formatter: p => pct(p.value, 1)}},
      {name: '剩余比例', type: 'bar', barWidth: 18, data: ps.map(p => p.remaining_ratio).reverse(), itemStyle: {color: 'rgba(14,165,233,.35)', borderRadius: [6, 6, 0, 0]}}]}, true);
  chart('c-carry').setOption({...base, xAxis: {type: 'category', data: xs, ...axis}, yAxis: {type: 'value', ...axis, axisLabel: {color: C.tx2, formatter: v => (v / 1e6) + 'M'}},
    tooltip: {...base.tooltip, valueFormatter: v => mny(v)},
    series: [{name: 'ITD（折前）', type: 'bar', data: ps.map(p => p.carry.itd_carry).reverse(), itemStyle: {color: '#cbd5e1', borderRadius: [6, 6, 0, 0]}},
      {name: 'ITD（折后）', type: 'bar', data: ps.map(p => p.carry.itd_after).reverse(), itemStyle: {color: C.ac2, borderRadius: [6, 6, 0, 0]}},
      {name: 'YTD（折后）', type: 'line', data: ps.map(p => p.carry.ytd_after).reverse(), itemStyle: {color: C.warn}, lineStyle: {width: 3}}]}, true);
  const hs = lt.holdings.filter(h => h.fmv > 0).sort((a, b) => b.fmv - a.fmv);
  chart('c-contrib').setOption({...base, grid: {left: 60, right: 60, top: 36, bottom: 70},
    xAxis: {type: 'category', data: hs.map(h => h.code === 'US' ? (h.company || '').split(' ')[0] : h.code), ...axis, axisLabel: {color: C.tx2, rotate: 35}},
    yAxis: [{type: 'value', ...axis, axisLabel: {color: C.tx2, formatter: v => (v / 1e6) + 'M'}}, {type: 'value', max: 1, ...axis, splitLine: {show: false}, axisLabel: {color: C.tx2, formatter: v => v * 100 + '%'}}],
    series: [{name: '估值', type: 'bar', data: hs.map(h => h.fmv), itemStyle: {color: 'rgba(91,91,246,.25)', borderRadius: [6, 6, 0, 0]}},
      {name: '折扣额', type: 'bar', barGap: '-100%', data: hs.map(h => h.decrease), itemStyle: {color: C.ac, borderRadius: [6, 6, 0, 0]}},
      {name: '折扣率', type: 'scatter', yAxisIndex: 1, symbolSize: 12, data: hs.map(h => h.discount), itemStyle: {color: C.pink, borderColor: '#fff', borderWidth: 2}}]}, true);
}

// ---------------- 产品配置 ----------------
async function loadConfig(selectId) {
  await refreshFunds(true);
  const id = selectId ?? S.cfg?.id ?? S.funds[0]?.id;
  $('#g-list').innerHTML = S.funds.map(f => `<div class="it ${f.id == id ? 'on' : ''}" data-id="${f.id}"><b>${esc(f.code)}</b><span>${esc(f.name)} · ${f.periods.length} 个报表日</span></div>`).join('') || '<div class="muted small">—</div>';
  $$('#g-list .it').forEach(x => x.onclick = () => loadConfig(+x.dataset.id));
  if (id && S.funds.some(f => f.id == id)) openFund(id); else newFund();
}
function newFund() {
  S.cfg = null; $$('#g-list .it').forEach(x => x.classList.remove('on'));
  $('#g-title').textContent = '新建产品'; $('#g-del').hidden = true; $('#g-pf-card').hidden = true; $('#g-px-card').hidden = true;
  $('#g-code').value = ''; $('#g-name').value = ''; $('#g-term').value = ''; $('#g-rule').value = 'round365'; $('#g-ext').value = 0.5; $('#g-ccy').value = 'USD'; $('#g-proxy').value = 'XBI, NBI';
  renderTiers([[0.99, 0.2]]);
}
$('#g-new').onclick = newFund;
function renderTiers(ts) {
  $('#g-tiers').innerHTML = '<tr><th>LP 份额</th><th>Carry 比例</th><th></th></tr>' + ts.map(t =>
    `<tr><td><input type="number" step="0.00001" value="${t[0]}"></td><td><input type="number" step="0.01" value="${t[1]}"></td><td><a href="#" class="rm">删除</a></td></tr>`).join('');
  $$('#g-tiers .rm').forEach(a => a.onclick = e => { e.preventDefault(); a.closest('tr').remove(); });
}
$('#g-tier-add').onclick = () => renderTiers([...readTiers(), [0, 0.2]]);
const readTiers = () => $$('#g-tiers tr').slice(1).map(tr => [...tr.querySelectorAll('input')].map(i => +i.value));
async function openFund(id) {
  const f = S.cfg = await api(`/api/funds/${id}`);
  $('#g-title').textContent = `${f.code} · ${f.name}`; $('#g-del').hidden = false;
  $('#g-code').value = f.code; $('#g-name').value = f.name; $('#g-term').value = f.initial_termination || ''; $('#g-rule').value = f.maturity_rule;
  $('#g-ext').value = f.default_ext_years ?? 0.5; $('#g-ccy').value = f.currency || 'USD'; $('#g-proxy').value = f.proxy_codes.join(', ');
  renderTiers(f.carry_tiers);
  $('#g-pf-card').hidden = false; $('#g-px-card').hidden = false;
  $('#g-period').innerHTML = f.periods.map(p => `<option>${p.period_end}</option>`).join('');
  loadPortfolio(); loadCoverage();
}
$('#g-save').onclick = () => busy($('#g-save'), async () => {
  const body = {code: $('#g-code').value, name: $('#g-name').value, initial_termination: $('#g-term').value, maturity_rule: $('#g-rule').value,
    default_ext_years: +$('#g-ext').value, currency: $('#g-ccy').value, carry_tiers: readTiers(), proxy_codes: $('#g-proxy').value.split(/[,，\s]+/).filter(Boolean)};
  if (!body.initial_termination) throw new Error('请填写初始到期日');
  const f = S.cfg ? await api(`/api/funds/${S.cfg.id}`, {method: 'PUT', json: body}) : await api('/api/funds', {method: 'POST', json: body});
  toast('已保存'); loadConfig(f.id);
});
$('#g-del').onclick = () => busy($('#g-del'), async () => {
  if (!confirm(`删除产品 ${S.cfg.code}？其 Portfolio 与计算记录将一并删除。`)) return;
  await api(`/api/funds/${S.cfg.id}`, {method: 'DELETE'}); S.cfg = null; loadConfig();
});
$('#g-period').onchange = loadPortfolio;
$('#g-addpe').onclick = () => {
  const v = $('#g-newpe').value; if (!v) return;
  if (![...$('#g-period').options].some(o => o.value === v)) $('#g-period').insertAdjacentHTML('afterbegin', `<option>${v}</option>`);
  $('#g-period').value = v; renderHold([]); ['#g-itd', '#g-ytd', '#g-gg', '#g-pr'].forEach(s => $(s).value = ''); $('#g-adj').value = 0;
};
async function loadPortfolio() {
  const pe = $('#g-period').value;
  $('#g-tpl').href = `/api/templates/portfolio.xlsx?fund_id=${S.cfg.id}${pe ? '&period_end=' + pe : ''}`;
  if (!pe) { renderHold([]); return; }
  const hs = await api(`/api/funds/${S.cfg.id}/holdings?period_end=${pe}`);
  const c = S.cfg.carry_inputs[pe] || {};
  $('#g-itd').value = c.itd_carry ?? ''; $('#g-ytd').value = c.ytd_carry ?? ''; $('#g-adj').value = c.other_adj ?? 0; $('#g-gg').value = c.itd_gross_gain ?? ''; $('#g-pr').value = c.itd_pr ?? '';
  renderHold(hs);
}
function renderHold(hs) {
  $('#g-hold').innerHTML = '<tr><th style="width:38%">公司</th><th>代码</th><th class="n">估值</th><th></th></tr>' + hs.map(h =>
    `<tr><td><input type="text" value="${esc(h.company)}"></td><td><input type="text" value="${esc(h.code)}" style="text-transform:uppercase"></td><td><input type="number" value="${h.fmv}" style="text-align:right"></td><td><a href="#" class="rm">删除</a></td></tr>`).join('');
  $$('#g-hold .rm').forEach(a => a.onclick = e => { e.preventDefault(); a.closest('tr').remove(); sumHold(); });
  $$('#g-hold input').forEach(i => i.oninput = sumHold); sumHold();
}
const readHold = () => $$('#g-hold tr').slice(1).map(tr => { const [a, b, c] = tr.querySelectorAll('input'); return {company: a.value.trim(), code: b.value.trim().toUpperCase(), fmv: +c.value || 0}; }).filter(h => h.code);
function sumHold() { const hs = readHold(); $('#g-sum').textContent = `${hs.length} 项 · 合计 ${num(hs.reduce((a, h) => a + h.fmv, 0))}`; }
$('#g-row').onclick = () => renderHold([...readHold(), {company: '', code: '', fmv: 0}]);
$('#g-paste').onclick = () => $('#g-paste-box').hidden = !$('#g-paste-box').hidden;
$('#g-paste-ok').onclick = () => {
  const rows = $('#g-paste-t').value.split(/\r?\n/).map(l => l.split('\t')).filter(c => c.length >= 3 && c[1].trim())
    .map(c => ({company: c[0].trim(), code: c[1].trim().toUpperCase(), fmv: +String(c[2]).replace(/[,\s]/g, '') || 0}));
  renderHold(rows); $('#g-paste-box').hidden = true; $('#g-paste-t').value = '';
};
const optNum = s => $(s).value === '' ? null : +$(s).value;
$('#g-savepf').onclick = () => busy($('#g-savepf'), async () => {
  const pe = $('#g-period').value; if (!pe) throw new Error('请先添加报表日');
  await api(`/api/funds/${S.cfg.id}/portfolio`, {method: 'PUT', json: {period_end: pe, holdings: readHold(), itd_carry: optNum('#g-itd'), ytd_carry: optNum('#g-ytd'),
    other_adj: optNum('#g-adj') || 0, itd_gross_gain: optNum('#g-gg'), itd_pr: optNum('#g-pr')}});
  toast('Portfolio 已保存'); await loadConfig(S.cfg.id); $('#g-period').value = pe; loadPortfolio();
});
$('#g-delpe').onclick = () => busy($('#g-delpe'), async () => {
  const pe = $('#g-period').value; if (!pe || !confirm(`删除 ${pe} 的 Portfolio？`)) return;
  await api(`/api/funds/${S.cfg.id}/portfolio/${pe}`, {method: 'DELETE'}); loadConfig(S.cfg.id);
});
async function loadCoverage() {
  const secs = Object.fromEntries((await api('/api/securities')).map(s => [s.code, s]));
  const need = S.cfg.required_start;
  $('#g-need').textContent = need ? `需要 ${need} 起的数据` : '';
  $('#g-cov').innerHTML = '<tr><th>代码</th><th>行情代码</th><th class="n">条数</th><th>起</th><th>止</th><th>状态</th></tr>' + S.cfg.codes.map(c => {
    const s = secs[c] || {}; const ok = s.n && (!need || s.first <= need);
    return `<tr><td><b>${esc(c)}</b></td><td><input type="text" value="${esc(s.ticker || '')}" data-code="${esc(c)}" class="tk" style="min-width:0;width:110px;padding:5px 8px"></td>
      <td class="n">${num(s.n || 0)}</td><td>${s.first || '—'}</td><td>${s.last || '—'}</td><td>${s.n ? (ok ? '<span class="pill ok">完整</span>' : '<span class="pill D1">历史不足</span>') : '<span class="pill bad">无数据</span>'}</td></tr>`;
  }).join('');
  $$('#g-cov .tk').forEach(i => i.onchange = async () => { await api('/api/securities', {method: 'POST', json: {code: i.dataset.code, ticker: i.value}}); toast(`${esc(i.dataset.code)} 行情代码已更新`); });
}
$('#g-fetch').onclick = () => busy($('#g-fetch'), async () => {
  const r = await api('/api/prices/fetch', {method: 'POST', json: {fund_id: S.cfg.id}});
  const bad = r.items.filter(i => i.error);
  toast(`抓取完成：${r.ok}/${r.requested} 个代码，${num(r.rows)} 条` + (bad.length ? `<br>失败：${bad.map(b => esc(b.code)).join('、')}` : ''), 6000);
  loadCoverage(); refreshFunds(true);
});
$('#g-calc').onclick = () => { $('#c-fund').value = S.cfg.id; $('#c-ext').value = S.cfg.default_ext_years ?? 0.5; go('calc'); };

$('#g-up').onchange = async e => {
  const f = e.target.files[0]; if (!f || !S.cfg) return; e.target.value = '';
  const fd = new FormData(); fd.append('file', f);
  try { const r = await api(`/api/funds/${S.cfg.id}/portfolio/upload`, {method: 'POST', body: fd});
    toast(`已导入 ${r.period_end} 的 Portfolio：${r.holdings} 项持仓`, 5000);
    await loadConfig(S.cfg.id); $('#g-period').value = r.period_end; loadPortfolio(); }
  catch (er) { toast('上传失败：' + esc(er.message), 8000); }
};
$('#g-wb').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  const code = (S.cfg?.code || $('#g-code').value || '').trim().toUpperCase();
  if (!code) return toast('请先选择产品，或在新建产品里填好产品代码和名称');
  if (!confirm(`把底稿「${f.name}」导入到产品 ${code}？将更新收盘价、各报表日持仓和 Carry 数据。`)) return;
  const fd = new FormData(); fd.append('file', f); fd.append('fund_code', code); fd.append('fund_name', S.cfg?.name || $('#g-name').value || code);
  const tiers = readTiers(); if (tiers[0]) { fd.append('lp_share', tiers[0][0]); fd.append('carry_rate', tiers[0][1]); }
  toast('<span class="spin"></span> 解析底稿中…', 120000);
  try { const r = await api('/api/import/fund-workbook', {method: 'POST', body: fd});
    toast(`导入完成：报表日 ${r.periods.join('、')}，持仓 ${r.holdings} 条` + (r.prices ? `，收盘价 ${num(r.prices.rows)} 条` : ''), 6000); loadConfig(r.fund_id); }
  catch (er) { toast('导入失败：' + esc(er.message), 8000); }
};

// ---------------- 情景计算 ----------------
$('#c-run').onclick = runCalc; $('#c-period').onchange = renderCalcHold;
async function runCalc() {
  if (!S.funds.length) return;
  const f = S.funds.find(x => x.id == $('#c-fund').value); if (!f?.periods.length) { $('#t-periods').innerHTML = ''; $('#t-hold').innerHTML = ''; return; }
  const r = await busy($('#c-run'), () => api('/api/run', {method: 'POST', json: {
    fund_id: f.id, ext_years: +$('#c-ext').value, method: $('#c-method').value, confidence: +$('#c-conf').value, keep_se_in_min: $('#c-se').value ? true : null}}));
  if (!r) return;
  S.last = r;
  const ps = r.periods;
  $('#t-periods').innerHTML = `<tr><th>报表日</th><th>到期日</th><th class="n">L</th><th class="n">总估值</th><th class="n">估值下降</th><th class="n">综合折扣率</th><th class="n">ITD Carry</th><th class="n">Carry 减少</th><th class="n">ITD（折后）</th><th class="n">YTD（折后）</th><th>Hurdle</th></tr>` +
    ps.map(p => `<tr><td>${p.period_end}</td><td>${p.maturity}</td><td class="n">${p.L}</td><td class="n">${num(p.total_fmv)}</td><td class="n">${num(p.decrease)}</td>
      <td class="n"><b>${pct(p.discount_rate)}</b></td><td class="n">${num(p.carry.itd_carry)}</td><td class="n">${num(p.carry.movement)}</td><td class="n">${num(p.carry.itd_after)}</td><td class="n">${num(p.carry.ytd_after)}</td>
      <td>${p.hurdle ? `<span class="pill ${p.hurdle.above_hurdle ? 'ok' : 'bad'}">${p.hurdle.above_hurdle ? '高于' : '低于'}</span>` : '—'}</td></tr>`).join('');
  $('#c-period').innerHTML = ps.map(p => `<option>${p.period_end}</option>`).join('');
  renderCalcHold();
}
function renderCalcHold() {
  const p = S.last.periods.find(x => x.period_end === $('#c-period').value) || S.last.periods[0];
  const hs = [...p.holdings].sort((a, b) => b.fmv - a.fmv);
  $('#t-hold').innerHTML = `<tr><th>公司</th><th>代码</th><th class="n">估值</th><th class="n">D1</th><th class="n">D2</th><th class="n">折扣率</th><th>取值</th><th class="n">折扣额</th><th></th></tr>` +
    hs.map(h => { const s = p.securities[h.code] || {};
      return `<tr><td>${esc(h.company)}</td><td>${h.code === 'US' ? '<span class="pill px">指数代理</span>' : esc(h.code)}</td><td class="n">${num(h.fmv)}</td>
      <td class="n">${pct(s.d1)}</td><td class="n">${pct(s.d2)}</td><td class="n"><b>${pct(h.discount)}</b><div class="bar"><i style="width:${(h.discount || 0) * 100}%"></i></div></td>
      <td><span class="pill ${esc(h.source)}">${esc(h.source)}</span></td><td class="n">${num(h.decrease)}</td>
      <td>${h.code !== 'US' && s.n != null ? `<a href="#" onclick="detail('${esc(h.code)}','${p.period_end}','${p.maturity}');return false">明细 ›</a>` : ''}</td></tr>`; }).join('');
}
async function detail(code, report, maturity) {
  const d = await api(`/api/security/${encodeURIComponent(code)}/detail?report=${report}&maturity=${maturity}&method=${$('#c-method').value}&confidence=${$('#c-conf').value}`);
  const r = d.result;
  $('#dr').innerHTML = `<h1>${code}</h1><div class="sub">报表日 ${report} · 到期日 ${maturity} · L=${r.L} 天 · 样本 ${r.n}</div>
    <div class="grid g3" style="margin:16px 0">${[['标的折扣率', pct(r.discount)], ['D1 报表日回撤率', pct(r.d1)], ['D2 估值法', pct(r.d2)], ['平均对数收益率 μ', r.mean?.toFixed(4)], ['最低 r', r.min_r?.toFixed(4)], ['SE', r.se?.toFixed(5)],
      ['窗口最高', num(r.high, 2)], ['窗口最低', num(r.low, 2)], ['报表日收盘', num(r.close, 2)]].map(([l, v]) => `<div class="card kpi"><div class="l">${l}</div><div class="v" style="font-size:20px">${v ?? '—'}</div></div>`).join('')}</div>
    <div class="card"><h3>窗口收盘价</h3><div id="c-dw" class="chart sm"></div></div>
    <div class="card" style="margin-top:14px"><h3>对数收益率 r = ln(P(t)/P(t−L)) 分布</h3><div id="c-dr" class="chart sm"></div></div>
    ${r.warnings.length ? `<p class="small" style="color:var(--warn)">${r.warnings.join('；')}</p>` : ''}`;
  $('#drawer').classList.add('on');
  delete charts['c-dw']; delete charts['c-dr'];
  setTimeout(() => {
    chart('c-dw').setOption({...base, xAxis: {type: 'category', data: d.window.map(x => x[0]), ...axis}, yAxis: {type: 'value', scale: true, ...axis},
      series: [{type: 'line', showSymbol: false, data: d.window.map(x => x[1]), lineStyle: {color: C.ac2, width: 2},
        areaStyle: {color: 'rgba(14,165,233,.12)'}, markLine: {symbol: 'none', data: [{yAxis: r.low, name: '最低'}, {yAxis: r.close, name: '报表日'}], lineStyle: {color: C.warn}}}]});
    const rs = d.returns.map(x => x[4]); const mn = Math.min(...rs), mx = Math.max(...rs), k = 30, w = (mx - mn) / k || 1;
    const bins = Array(k).fill(0); rs.forEach(v => bins[Math.min(k - 1, Math.floor((v - mn) / w))]++);
    chart('c-dr').setOption({...base, xAxis: {type: 'category', data: bins.map((_, i) => (mn + w * (i + .5)).toFixed(2)), ...axis}, yAxis: {type: 'value', ...axis},
      series: [{type: 'bar', data: bins, itemStyle: {color: C.ac, borderRadius: [4, 4, 0, 0]}}]});
  }, 320);
}

// ---------------- 方法对比 ----------------
// 颜色区分方法（Option1 蓝 / Option2 橙），深浅与线型区分延期年数；改任何参数自动重算
const MCOL = {option1: ['#2563eb', '#60a5fa', '#1e3a8a', '#93c5fd', '#3b82f6'], option2: ['#ea580c', '#fb923c', '#b91c1c', '#fdba74', '#f43f5e']};
const DASH = ['solid', 'dashed', 'dotted', [8, 4, 2, 4], [2, 2]];
let cmpTimer;
function cmpChanged() { clearTimeout(cmpTimer); cmpTimer = setTimeout(runCompare, 150); }
['#m-fund', '#m-conf'].forEach(s => $(s).addEventListener('change', cmpChanged));
$$('#m-methods input, #m-ext input').forEach(i => i.addEventListener('change', cmpChanged));
async function runCompare() {
  if (!S.funds.length) return;
  const methods = $$('#m-methods input:checked').map(i => i.value), ext = $$('#m-ext input:checked').map(i => +i.value).sort((a, b) => a - b);
  if (!methods.length || !ext.length) { $('#m-status').innerHTML = '<span class="pill bad">请至少勾选一种方法和一个延期年数</span>'; return; }
  $('#m-status').innerHTML = '<span class="spin"></span>';
  try { S.cmp = await api('/api/compare', {method: 'POST', json: {fund_id: +$('#m-fund').value, methods, ext_years: ext, confidence: +$('#m-conf').value}}); }
  catch (e) { $('#m-status').innerHTML = `<span class="pill bad">${esc(e.message)}</span>`; return; }
  $('#m-status').innerHTML = `<span class="muted small">${S.cmp.scenarios.length} 个情景 × ${S.cmp.periods.length} 个报表日</span>`;
  renderCompare();
}
function renderCompare() {
  const X = S.cmp, sc = X.scenarios, exts = [...new Set(sc.map(s => s.ext_years))], ms = [...new Set(sc.map(s => s.method))];
  const name = s => `${METHOD[s.method]} · 延期 ${s.ext_years} 年`, col = s => MCOL[s.method][exts.indexOf(s.ext_years) % 5], dash = s => DASH[exts.indexOf(s.ext_years) % 5];
  const latest = X.periods[0], get = (m, e, pe) => sc.find(s => s.method === m && s.ext_years === e)?.periods[pe];
  const sg = v => (v >= 0 ? '+' : '');
  // 最新报表日：每个延期一张卡，Option1 / Option2 并排
  $('#m-kpi').innerHTML = exts.map(e => {
    const a = get('option1', e, latest), b = get('option2', e, latest), any = a || b;
    return `<div class="card kpi"><div class="l">${latest} · 延期 ${e} 年</div>
      <div class="kv">${a ? `<div><small>Option1</small><b style="color:${MCOL.option1[0]}">${pct(a.discount_rate)}</b></div>` : ''}${b ? `<div><small>Option2</small><b style="color:${MCOL.option2[0]}">${pct(b.discount_rate)}</b></div>` : ''}</div>
      <div class="d">到期 ${any.maturity}${a || b ? ' · ' : ''}${a && b ? `差 ${sg(b.discount_rate - a.discount_rate)}${((b.discount_rate - a.discount_rate) * 100).toFixed(2)}pp · ` : ''}YTD（折后）${[a, b].filter(Boolean).map(x => mny(x.ytd_after)).join(' / ')}</div></div>`;
  }).join('');
  const xs = [...X.periods].reverse();
  chart('c-cmp-rate').setOption({...base, legend: {...base.legend, type: 'scroll'}, grid: {left: 56, right: 56, top: 44, bottom: 36},
    xAxis: {type: 'category', data: xs, ...axis}, yAxis: {type: 'value', ...axis, axisLabel: {color: C.tx2, formatter: v => v * 100 + '%'}},
    tooltip: {...base.tooltip, valueFormatter: v => pct(v)},
    series: sc.map(s => ({name: name(s), type: 'line', symbolSize: 8, data: xs.map(p => s.periods[p]?.discount_rate ?? null), itemStyle: {color: col(s)}, lineStyle: {color: col(s), width: 2.5, type: dash(s)},
      endLabel: {show: true, color: col(s), formatter: p => pct(p.value, 1)}}))}, true);
  chart('c-cmp-ytd').setOption({...base, legend: {...base.legend, type: 'scroll'}, grid: {left: 64, right: 24, top: 44, bottom: 36},
    xAxis: {type: 'category', data: xs, ...axis}, yAxis: {type: 'value', ...axis, axisLabel: {color: C.tx2, formatter: v => v / 1e6 + 'M'}},
    tooltip: {...base.tooltip, valueFormatter: v => mny(v)},
    series: sc.map(s => ({name: name(s), type: 'bar', barMaxWidth: 22, data: xs.map(p => s.periods[p]?.ytd_after ?? null), itemStyle: {color: col(s), borderRadius: [4, 4, 0, 0]}}))}, true);
  // 明细：按报表日分组，每个延期一行；两种方法都选时 Option1 / Option2 并排 + 差
  const both = ms.length === 2, span = both ? 3 : 1;
  const sub = both ? `<th class="n o1">Option1</th><th class="n o2">Option2</th><th class="n">差</th>` : `<th class="n">${METHOD[ms[0]]}</th>`;
  let h = `<tr><th rowspan="2">报表日</th><th rowspan="2">延期</th><th rowspan="2">到期日</th>` +
    ['综合折扣率', '估值下降', 'ITD Carry（折后）', 'YTD Carry（折后）'].map(t => `<th class="grp" colspan="${span}">${t}</th>`).join('') + `</tr><tr>${sub.repeat(4)}</tr>`;
  X.periods.forEach((pe, gi) => exts.forEach((e, i) => {
    const a = get('option1', e, pe), b = get('option2', e, pe), any = a || b;
    const cell = (f, fmt, isPct) => {
      if (!both) return `<td class="n">${fmt(any?.[f])}</td>`;
      const d = a?.[f] == null || b?.[f] == null ? null : b[f] - a[f];
      return `<td class="n o1">${fmt(a?.[f])}</td><td class="n o2">${fmt(b?.[f])}</td><td class="n diff">${d == null ? '—' : isPct ? sg(d) + (d * 100).toFixed(2) + 'pp' : sg(d) + num(d)}</td>`;
    };
    h += `<tr class="${i === 0 ? 'gs' : ''} ${gi % 2 ? 'alt' : ''}">${i === 0 ? `<td rowspan="${exts.length}"><b>${pe}</b></td>` : ''}<td>${e} 年</td><td>${any?.maturity || '—'}</td>` +
      cell('discount_rate', v => v == null ? '—' : `<b>${pct(v)}</b>`, true) + cell('decrease', num) + cell('itd_after', num) + cell('ytd_after', num) + '</tr>';
  }));
  $('#t-cmp').innerHTML = h;
}

// ---------------- 收盘价库 ----------------
let secT; $('#p-q').oninput = () => { clearTimeout(secT); secT = setTimeout(loadSecs, 250); };
async function loadSecs() {
  const xs = await api('/api/securities' + ($('#p-q').value ? '?q=' + encodeURIComponent($('#p-q').value) : ''));
  $('#t-sec').innerHTML = `<tr><th>代码</th><th>行情代码</th><th class="n">条数</th><th>区间</th></tr>` +
    xs.map(s => `<tr style="cursor:pointer" onclick="showPx('${esc(s.code)}')"><td><b>${esc(s.code)}</b><div class="small muted">${esc((s.name || '').slice(0, 42))}</div></td><td class="small">${esc(s.ticker || '')}</td><td class="n">${num(s.n)}</td><td class="small">${s.first || ''}<br>${s.last || ''}</td></tr>`).join('');
  if (xs.length && !S.px) showPx(xs.find(s => s.n)?.code || xs[0].code);
}
$('#p-go').onclick = () => S.px && showPx(S.px);
$('#p-fetch').onclick = () => S.px && busy($('#p-fetch'), async () => {
  const r = await api('/api/prices/fetch', {method: 'POST', json: {codes: [S.px]}});
  toast(r.items[0].error ? esc(r.items[0].error) : `${esc(S.px)}：${num(r.rows)} 条`); showPx(S.px); loadSecs();
});
async function showPx(code) {
  S.px = code; $('#p-title').textContent = code;
  const q = new URLSearchParams(); if ($('#p-start').value) q.set('start', $('#p-start').value); if ($('#p-end').value) q.set('end', $('#p-end').value);
  $('#p-csv').onclick = e => { e.preventDefault(); window.downloadCsv(code, $('#p-start').value, $('#p-end').value); };
  $('#p-tpl').href = `/api/templates/prices.xlsx?codes=${encodeURIComponent(code)}&${q}`;
  let d; try { d = await api(`/api/prices/${encodeURIComponent(code)}?${q}`); } catch { d = {count: 0, data: []}; }
  const v = d.data.map(x => x[1]);
  $('#p-stat').textContent = d.count ? `${d.count} 条 · ${d.data[0][0]} → ${d.data.at(-1)[0]} · 最高 ${num(Math.max(...v), 2)} · 最低 ${num(Math.min(...v), 2)}` : '无数据';
  chart('c-price').setOption({...base, grid: {left: 60, right: 24, top: 20, bottom: 70}, xAxis: {type: 'category', data: d.data.map(x => x[0]), ...axis}, yAxis: {type: 'value', scale: true, ...axis},
    dataZoom: [{type: 'inside', start: 80, end: 100}, {type: 'slider', start: 80, end: 100, height: 22, bottom: 16, borderColor: 'transparent', textStyle: {color: C.tx2}}],
    series: [{type: 'line', showSymbol: false, data: v, lineStyle: {color: C.ac2, width: 1.6},
      areaStyle: {color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{offset: 0, color: 'rgba(14,165,233,.30)'}, {offset: 1, color: 'rgba(14,165,233,0)'}])}}]}, true);
  S.edit = {code, rows: d.data.slice(-60).reverse().map(([t, c]) => ({d: t, c, o: c})), del: new Set()};
  renderEdit();
}
// 在线编辑：默认显示当前区间最近 60 个交易日；新增/修改/删除后统一保存
function renderEdit() {
  const E = S.edit; if (!E) return;
  $('#e-code').textContent = E.code;
  $('#t-edit').innerHTML = '<tr><th>日期</th><th class="n">收盘价</th><th class="n">原值</th><th></th></tr>' + E.rows.map((r, i) => {
    const del = E.del.has(r.d), chg = r.o == null || r.c !== r.o;
    return `<tr class="${del ? 'del' : chg ? 'chg' : ''}"><td>${r.d}${r.o == null ? ' <span class="pill ok">新增</span>' : ''}</td>
      <td class="n"><input type="number" step="0.0001" value="${r.c}" data-i="${i}" style="width:140px;text-align:right" ${del ? 'disabled' : ''}></td>
      <td class="n muted">${r.o == null ? '—' : num(r.o, 4)}</td><td><a href="#" data-x="${i}">${del ? '撤销' : '删除'}</a></td></tr>`;
  }).join('');
  $$('#t-edit input').forEach(inp => inp.onchange = () => { E.rows[+inp.dataset.i].c = +inp.value; renderEdit(); });
  $$('#t-edit a[data-x]').forEach(a => a.onclick = e => { e.preventDefault(); const r = E.rows[+a.dataset.x];
    if (r.o == null) E.rows.splice(+a.dataset.x, 1); else E.del.has(r.d) ? E.del.delete(r.d) : E.del.add(r.d); renderEdit(); });
  const n = E.rows.filter(r => !E.del.has(r.d) && (r.o == null || r.c !== r.o)).length + E.del.size;
  $('#e-dirty').textContent = n ? `${n} 处未保存` : '';
  $('#e-note').textContent = `最近 ${E.rows.length} 个交易日`;
}
$('#e-add').onclick = () => {
  const E = S.edit, d = $('#e-date').value, c = +$('#e-close').value;
  if (!E) return toast('请先在右侧选择代码');
  if (!d || !(c > 0)) return toast('请填写日期和大于 0 的收盘价');
  const r = E.rows.find(x => x.d === d);
  if (r) { r.c = c; E.del.delete(d); } else { E.rows.push({d, c, o: null}); E.rows.sort((a, b) => b.d.localeCompare(a.d)); }
  $('#e-close').value = ''; renderEdit();
};
$('#e-save').onclick = () => S.edit && busy($('#e-save'), async () => {
  const E = S.edit, upsert = E.rows.filter(r => !E.del.has(r.d) && (r.o == null || r.c !== r.o)).map(r => [r.d, r.c]);
  if (upsert.some(([, c]) => !(c > 0))) throw new Error('收盘价必须大于 0');
  if (!upsert.length && !E.del.size) return toast('没有需要保存的修改');
  if (E.del.size && !confirm(`确认删除 ${E.del.size} 条收盘价？`)) return;
  const r = await api(`/api/prices/${encodeURIComponent(E.code)}`, {method: 'PUT', json: {upsert, delete: [...E.del]}});
  toast(`已保存：修改/新增 ${r.upsert} 条，删除 ${r.delete} 条`); showPx(E.code); loadSecs();
});
$('#p-up').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  const fd = new FormData(); fd.append('file', f);
  toast('<span class="spin"></span> 上传中…', 60000);
  try { const r = await api('/api/import/prices', {method: 'POST', body: fd});
    toast(`已导入 ${r.securities} 个代码、${num(r.rows)} 条收盘价` + (r.skipped ? `，跳过 ${r.skipped} 行无效数据` : ''), 6000);
    loadSecs(); if (S.px) showPx(r.codes?.includes(S.px) ? S.px : (r.codes?.[0] || S.px)); refreshFunds(true); }
  catch (er) { toast('上传失败：' + esc(er.message), 8000); }
};
async function loadJobs() {
  const js = await api('/api/fetch-jobs');
  const st = {ok: ['ok', '成功'], partial: ['D1', '部分成功'], failed: ['bad', '失败'], running: ['', '进行中']};
  $('#t-jobs').innerHTML = '<tr><th>开始（UTC）</th><th class="n">代码</th><th class="n">新增/更新</th><th>状态</th><th>失败</th></tr>' +
    js.map(j => `<tr><td>${(j.started_at || '').replace('T', ' ')}</td><td class="n">${j.ok ?? '—'}/${j.requested}</td><td class="n">${num(j.rows)}</td>
      <td><span class="pill ${st[j.status]?.[0] || ''}">${st[j.status]?.[1] || esc(j.status)}</span></td><td class="small">${j.detail.filter(i => i.error).map(i => esc(i.code)).join('、')}</td></tr>`).join('');
}
function renderImports(xs) {
  $('#t-imp').innerHTML = `<tr><th>时间（UTC）</th><th>来源</th><th class="n">代码</th><th class="n">收盘价</th><th class="n">跳过</th></tr>` +
    (xs || []).map(i => `<tr><td>${(i.imported_at || '').replace('T', ' ')}</td><td class="small">${esc((i.file_name || '').split('/').pop())}</td><td class="n">${i.securities}</td><td class="n">${num(i.rows)}</td><td class="n">${num(i.skipped)}</td></tr>`).join('');
}
async function loadImports() { renderImports((await api('/api/overview')).imports); }

// ---------------- 操作日志 ----------------
const LOGN = 100;
['#l-action', '#l-actor', '#l-start', '#l-end'].forEach(s => $(s).addEventListener('change', () => loadLog()));
let logT; $('#l-q').oninput = () => { clearTimeout(logT); logT = setTimeout(() => loadLog(), 300); };
$('#l-more').onclick = () => loadLog(true);
function logText(r) {
  const d = r.detail || {}, f = v => esc(String(v ?? ''));
  switch (r.action) {
    case 'login': return '登录系统';
    case 'fund_create': case 'fund_update': case 'fund_delete': return `产品 ${f(d.code || d.id)}`;
    case 'portfolio_save': return `${f(d.fund)} · ${f(d.period_end)} · ${f(d.n)} 项持仓${d.total_fmv != null ? '，合计 ' + num(d.total_fmv) : ''}${d.source ? ' · 来源：' + f(d.source) : ''}`;
    case 'portfolio_delete': return `产品 #${f(d.fund_id)} · ${f(d.period_end)}`;
    case 'import_prices': return `${f(d.file)} · ${f(d.securities)} 个代码，${num(d.rows)} 条${d.skipped ? '，跳过 ' + d.skipped : ''}`;
    case 'import_fund_workbook': return `${f(d.file)} · 产品 ${f(d.fund)} · 报表日 ${(d.periods || []).map(f).join('、')}`;
    case 'fetch_prices': return `${d.status === 'ok' ? '成功' : d.status === 'partial' ? '部分成功' : '失败'} · ${num(d.rows)} 条`;
    case 'edit_prices': return `${f(d.code)} · 修改/新增 ${f(d.upsert)} 条，删除 ${f(d.delete)} 条`;
    case 'calc': return `计算 #${f(d.run_id)} · ${f((d.key || '').split('|').slice(1, 3).join(' · '))}`;
    default: return f(typeof d === 'string' ? d : JSON.stringify(d));
  }
}
async function loadLog(more) {
  S.log = more ? S.log : [];
  const q = new URLSearchParams({limit: LOGN, offset: S.log.length});
  [['action', '#l-action'], ['actor', '#l-actor'], ['start', '#l-start'], ['end', '#l-end'], ['q', '#l-q']].forEach(([k, s]) => $(s).value && q.set(k, $(s).value));
  const r = await api('/api/audit-log?' + q);
  if (!more) {
    const a = $('#l-action').value, u = $('#l-actor').value;
    $('#l-action').innerHTML = '<option value="">全部</option>' + Object.entries(r.actions).map(([k, v]) => `<option value="${k}">${v}</option>`).join(''); $('#l-action').value = a;
    $('#l-actor').innerHTML = '<option value="">全部</option>' + r.actors.map(x => `<option>${esc(x)}</option>`).join(''); $('#l-actor').value = u;
  }
  S.log = S.log.concat(r.rows);
  const tone = {login: '', calc: 'px', fetch_prices: 'ok', import_prices: 'ok', import_fund_workbook: 'ok', edit_prices: 'D1', portfolio_save: 'D2', fund_create: 'D2', fund_update: 'D2', fund_delete: 'bad', portfolio_delete: 'bad'};
  $('#t-log').innerHTML = '<tr><th>时间（UTC）</th><th>操作人</th><th>操作</th><th>内容</th></tr>' +
    S.log.map(x => `<tr><td>${x.at.replace('T', ' ')}</td><td>${esc(x.actor || '')}</td><td><span class="pill ${tone[x.action] ?? ''}">${esc(x.label)}</span></td><td class="small" style="white-space:normal">${logText(x)}</td></tr>`).join('');
  $('#l-count').textContent = `共 ${r.total} 条，已显示 ${S.log.length} 条`;
  $('#l-more').hidden = S.log.length >= r.total;
}

window.unlocked.then(init).catch(e => toast('加载失败：' + esc(e.message)));
