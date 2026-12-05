// 折扣率模型平台前端
const $ = s => document.querySelector(s);
const pct = (v, d = 2) => v == null ? '—' : (v * 100).toFixed(d) + '%';
const num = (v, d = 0) => v == null ? '—' : Number(v).toLocaleString('en-US', {maximumFractionDigits: d, minimumFractionDigits: d});
const mny = v => v == null ? '—' : (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : num(v));
const C = {ac: '#7c5cff', ac2: '#22d3ee', ok: '#34d399', warn: '#fbbf24', bad: '#f87171', tx2: '#9aa6c2', grid: 'rgba(255,255,255,.06)'};
const charts = {};
const S = {funds: [], method: 'option1', last: null};

const api = (url, opt) => window.staticApi(url, opt);
function toast(m, ms = 3500) { const t = $('#toast'); t.innerHTML = m; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', ms); }
function chart(id) { if (!charts[id]) charts[id] = echarts.init(document.getElementById(id), null, {renderer: 'canvas'}); return charts[id]; }
window.addEventListener('resize', () => Object.values(charts).forEach(c => c.resize()));
const axis = {axisLine: {lineStyle: {color: 'rgba(255,255,255,.15)'}}, axisLabel: {color: C.tx2}, splitLine: {lineStyle: {color: C.grid}}};
const base = {backgroundColor: 'transparent', textStyle: {color: C.tx2, fontFamily: 'Inter,PingFang SC'}, grid: {left: 60, right: 24, top: 36, bottom: 36},
  tooltip: {trigger: 'axis', backgroundColor: '#1b2440', borderColor: 'rgba(255,255,255,.1)', textStyle: {color: '#e7ecf7'}}, legend: {textStyle: {color: C.tx2}, top: 0}};

// 导航
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#nav button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.sec').forEach(s => s.classList.toggle('on', s.id === 's-' + b.dataset.s));
  ({calc: runCalc, compare: runCompare, prices: loadSecs, recalc: loadReports, import: loadImports})[b.dataset.s]?.();
  setTimeout(() => Object.values(charts).forEach(c => c.resize()), 50);
});
$('#logout').onclick = async e => { e.preventDefault(); await api('/api/logout', {method: 'POST'}); location.href = '/login'; };

async function init() {
  const o = await api('/api/overview');
  S.funds = o.funds;
  $('#dbinfo').textContent = `${o.securities} 条序列 · ${num(o.prices)} 条收盘价`;
  if (!o.auth) $('#logout').style.display = 'none';
  const opts = o.funds.map(f => `<option value="${f.id}">${f.name}</option>`).join('');
  ['#d-fund', '#c-fund', '#m-fund'].forEach(s => $(s).innerHTML = opts);
  renderImports(o.imports);
  if (!o.funds.length) { $('#kpis').innerHTML = '<div class="card">尚无基金数据，请到“数据导入”上传底稿。</div>'; return; }
  loadDash();
}
$('#d-fund').onchange = loadDash; $('#d-ext').onchange = loadDash;
document.querySelectorAll('#d-method button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#d-method button').forEach(x => x.classList.toggle('on', x === b)); S.method = b.dataset.v; loadDash();
});

async function loadDash() {
  const r = await api('/api/run', {method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({fund_id: +$('#d-fund').value, ext_years: +$('#d-ext').value, method: S.method})});
  const ps = r.periods, lt = ps[0];
  $('#kpis').innerHTML = [
    ['最新综合折扣率', `<span class="grad">${pct(lt.discount_rate)}</span>`, `${lt.period_end} · 到期日 ${lt.maturity}（L=${lt.L} 天）`],
    ['报表日总估值', mny(lt.total_fmv), `${lt.holdings.length} 项持仓`],
    ['估值下降（折扣额）', mny(lt.decrease), `剩余价值 ${mny(lt.remaining)}`],
    ['ITD Carry（折后）', mny(lt.carry.itd_after), `YTD ${mny(lt.carry.ytd_after)} · 减少 ${mny(lt.carry.movement)}`],
  ].map(([l, v, d]) => `<div class="card kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="d">${d}</div></div>`).join('');
  const xs = ps.map(p => p.period_end).reverse();
  chart('c-rate').setOption({...base, xAxis: {type: 'category', data: xs, ...axis}, yAxis: {type: 'value', ...axis, axisLabel: {color: C.tx2, formatter: v => (v * 100) + '%'}},
    tooltip: {...base.tooltip, valueFormatter: v => pct(v)},
    series: [{name: '综合折扣率', type: 'line', smooth: true, symbolSize: 9, data: ps.map(p => p.discount_rate).reverse(), lineStyle: {width: 3, color: C.ac},
      itemStyle: {color: C.ac}, areaStyle: {color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{offset: 0, color: 'rgba(124,92,255,.45)'}, {offset: 1, color: 'rgba(124,92,255,0)'}])},
      label: {show: true, color: '#e7ecf7', formatter: p => pct(p.value, 1)}},
      {name: '剩余比例', type: 'bar', barWidth: 18, data: ps.map(p => p.remaining_ratio).reverse(), itemStyle: {color: 'rgba(34,211,238,.35)', borderRadius: [6, 6, 0, 0]}}]}, true);
  chart('c-carry').setOption({...base, xAxis: {type: 'category', data: xs, ...axis}, yAxis: {type: 'value', ...axis, axisLabel: {color: C.tx2, formatter: v => (v / 1e6) + 'M'}},
    tooltip: {...base.tooltip, valueFormatter: v => mny(v)},
    series: [{name: 'ITD（折前）', type: 'bar', data: ps.map(p => p.carry.itd_carry).reverse(), itemStyle: {color: 'rgba(255,255,255,.18)', borderRadius: [6, 6, 0, 0]}},
      {name: 'ITD（折后）', type: 'bar', data: ps.map(p => p.carry.itd_after).reverse(), itemStyle: {color: C.ac2, borderRadius: [6, 6, 0, 0]}},
      {name: 'YTD（折后）', type: 'line', data: ps.map(p => p.carry.ytd_after).reverse(), itemStyle: {color: C.warn}, lineStyle: {width: 2}}]}, true);
  const hs = lt.holdings.filter(h => h.fmv > 0).sort((a, b) => b.fmv - a.fmv);
  chart('c-contrib').setOption({...base, grid: {left: 60, right: 60, top: 36, bottom: 70},
    xAxis: {type: 'category', data: hs.map(h => h.code === 'US' ? h.company.split(' ')[0] : h.code), ...axis, axisLabel: {color: C.tx2, rotate: 35}},
    yAxis: [{type: 'value', ...axis, axisLabel: {color: C.tx2, formatter: v => (v / 1e6) + 'M'}}, {type: 'value', max: 1, ...axis, splitLine: {show: false}, axisLabel: {color: C.tx2, formatter: v => v * 100 + '%'}}],
    series: [{name: '估值', type: 'bar', data: hs.map(h => h.fmv), itemStyle: {color: 'rgba(124,92,255,.55)', borderRadius: [6, 6, 0, 0]}},
      {name: '折扣额', type: 'bar', barGap: '-100%', data: hs.map(h => h.decrease), itemStyle: {color: C.ac, borderRadius: [6, 6, 0, 0]}},
      {name: '折扣率', type: 'scatter', yAxisIndex: 1, symbolSize: 12, data: hs.map(h => h.discount), itemStyle: {color: C.ac2}}]}, true);
}

// 情景计算
$('#c-run').onclick = runCalc; $('#c-period').onchange = renderHold;
async function runCalc() {
  if (!S.funds.length) return;
  $('#c-run').innerHTML = '<span class="spin"></span> 计算中';
  try {
    const se = $('#c-se').value;
    S.last = await api('/api/run', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
      fund_id: +$('#c-fund').value, ext_years: +$('#c-ext').value, method: $('#c-method').value, confidence: +$('#c-conf').value,
      keep_se_in_min: se ? true : null})});
  } catch (e) { toast('计算失败：' + e.message); return; } finally { $('#c-run').textContent = '重新计算'; }
  const ps = S.last.periods;
  $('#t-periods').innerHTML = `<tr><th>报表日</th><th>到期日</th><th class="n">L(天)</th><th class="n">总估值</th><th class="n">估值下降</th><th class="n">综合折扣率</th><th class="n">ITD Carry</th><th class="n">Carry 减少</th><th class="n">ITD（折后）</th><th class="n">YTD（折后）</th><th>Hurdle</th></tr>` +
    ps.map(p => `<tr><td>${p.period_end}</td><td>${p.maturity}</td><td class="n">${p.L}</td><td class="n">${num(p.total_fmv)}</td><td class="n">${num(p.decrease)}</td>
      <td class="n"><b>${pct(p.discount_rate)}</b></td><td class="n">${num(p.carry.itd_carry)}</td><td class="n">${num(p.carry.movement)}</td><td class="n">${num(p.carry.itd_after)}</td><td class="n">${num(p.carry.ytd_after)}</td>
      <td>${p.hurdle ? `<span class="pill ${p.hurdle.above_hurdle ? 'ok' : 'bad'}">${p.hurdle.above_hurdle ? '高于 hurdle' : '低于 hurdle'}</span>` : '—'}</td></tr>`).join('');
  $('#c-period').innerHTML = ps.map(p => `<option>${p.period_end}</option>`).join('');
  renderHold();
}
function renderHold() {
  const p = S.last.periods.find(x => x.period_end === $('#c-period').value) || S.last.periods[0];
  const hs = [...p.holdings].sort((a, b) => b.fmv - a.fmv);
  $('#t-hold').innerHTML = `<tr><th>公司</th><th>代码</th><th class="n">估值</th><th class="n">D1 报表日回撤率</th><th class="n">D2 估值法</th><th class="n">标的折扣率</th><th>取值</th><th class="n">折扣额</th><th></th></tr>` +
    hs.map(h => { const s = p.securities[h.code] || {};
      return `<tr><td>${h.company}</td><td>${h.code === 'US' ? '<span class="pill px">指数代理</span>' : h.code}</td><td class="n">${num(h.fmv)}</td>
      <td class="n">${pct(s.d1)}</td><td class="n">${pct(s.d2)}</td><td class="n"><b>${pct(h.discount)}</b><div class="bar"><i style="width:${(h.discount || 0) * 100}%"></i></div></td>
      <td><span class="pill ${h.source}">${h.source}</span></td><td class="n">${num(h.decrease)}</td>
      <td>${h.code !== 'US' ? `<a href="#" onclick="detail('${h.code}','${p.period_end}','${p.maturity}');return false">明细 ›</a>` : ''}</td></tr>`; }).join('');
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
        areaStyle: {color: 'rgba(34,211,238,.12)'}, markLine: {symbol: 'none', data: [{yAxis: r.low, name: '最低'}, {yAxis: r.close, name: '报表日'}], lineStyle: {color: C.warn}}}]});
    const rs = d.returns.map(x => x[4]); const mn = Math.min(...rs), mx = Math.max(...rs), k = 30, w = (mx - mn) / k || 1;
    const bins = Array(k).fill(0); rs.forEach(v => bins[Math.min(k - 1, Math.floor((v - mn) / w))]++);
    chart('c-dr').setOption({...base, xAxis: {type: 'category', data: bins.map((_, i) => (mn + w * (i + .5)).toFixed(2)), ...axis}, yAxis: {type: 'value', ...axis},
      series: [{type: 'bar', data: bins, itemStyle: {color: C.ac, borderRadius: [4, 4, 0, 0]}}]});
  }, 320);
}

// 对比
$('#m-run').onclick = runCompare;
async function runCompare() {
  if (!S.funds.length) return;
  const rows = await api(`/api/compare?fund_id=${$('#m-fund').value}&ext_years=${encodeURIComponent($('#m-ext').value)}`);
  const xs = [...new Set(rows.map(r => r.period_end))].sort();
  const keys = [...new Set(rows.map(r => r.method + '·' + r.ext_years + 'y'))];
  const pal = [C.ac, C.ac2, C.warn, C.ok, '#f472b6', '#a3e635'];
  const ser = (f, type) => keys.map((k, i) => ({name: k, type, smooth: true, symbolSize: 8, itemStyle: {color: pal[i % 6]},
    data: xs.map(x => (rows.find(r => r.method + '·' + r.ext_years + 'y' === k && r.period_end === x) || {})[f] ?? null)}));
  chart('c-cmp-rate').setOption({...base, xAxis: {type: 'category', data: xs, ...axis}, yAxis: {type: 'value', ...axis, axisLabel: {color: C.tx2, formatter: v => v * 100 + '%'}},
    tooltip: {...base.tooltip, valueFormatter: v => pct(v)}, series: ser('discount_rate', 'line')}, true);
  chart('c-cmp-ytd').setOption({...base, xAxis: {type: 'category', data: xs, ...axis}, yAxis: {type: 'value', ...axis, axisLabel: {color: C.tx2, formatter: v => v / 1e6 + 'M'}},
    tooltip: {...base.tooltip, valueFormatter: v => mny(v)}, series: ser('ytd_after', 'bar')}, true);
  $('#t-cmp').innerHTML = `<tr><th>延期</th><th>方法</th><th>报表日</th><th class="n">综合折扣率</th><th class="n">ITD（折后）</th><th class="n">YTD（折后）</th></tr>` +
    rows.map(r => `<tr><td>${r.ext_years} 年</td><td>${r.method}</td><td>${r.period_end}</td><td class="n">${pct(r.discount_rate)}</td><td class="n">${num(r.itd_after)}</td><td class="n">${num(r.ytd_after)}</td></tr>`).join('');
}

// 收盘价库
let secT; $('#p-q').oninput = () => { clearTimeout(secT); secT = setTimeout(loadSecs, 250); };
async function loadSecs() {
  const xs = await api('/api/securities' + ($('#p-q').value ? '?q=' + encodeURIComponent($('#p-q').value) : ''));
  $('#t-sec').innerHTML = `<tr><th>代码</th><th>类型</th><th class="n">条数</th><th>区间</th></tr>` +
    xs.map(s => `<tr style="cursor:pointer" onclick="showPx('${s.code}')"><td><b>${s.code}</b><div class="small muted">${(s.name || '').slice(0, 42)}</div></td><td><span class="pill ${s.kind === 'index' ? 'px' : ''}">${s.kind === 'index' ? '指数' : '股票'}</span></td><td class="n">${num(s.n)}</td><td class="small">${s.first || ''}<br>${s.last || ''}</td></tr>`).join('');
  if (xs.length && !S.px) showPx(xs[0].code);
}
$('#p-go').onclick = () => S.px && showPx(S.px);
async function showPx(code) {
  S.px = code;
  const q = new URLSearchParams(); if ($('#p-start').value) q.set('start', $('#p-start').value); if ($('#p-end').value) q.set('end', $('#p-end').value);
  const d = await api(`/api/prices/${encodeURIComponent(code)}?${q}`);
  $('#p-title').textContent = code; $('#p-csv').onclick = e => { e.preventDefault(); window.downloadCsv(code, $('#p-start').value, $('#p-end').value); };
  const v = d.data.map(x => x[1]);
  $('#p-stat').textContent = `${d.count} 条 · ${d.data[0]?.[0]} → ${d.data.at(-1)?.[0]} · 最高 ${num(Math.max(...v), 2)} · 最低 ${num(Math.min(...v), 2)}`;
  chart('c-price').setOption({...base, grid: {left: 60, right: 24, top: 20, bottom: 70}, xAxis: {type: 'category', data: d.data.map(x => x[0]), ...axis}, yAxis: {type: 'value', scale: true, ...axis},
    dataZoom: [{type: 'inside', start: 80, end: 100}, {type: 'slider', start: 80, end: 100, height: 22, bottom: 16, borderColor: 'transparent', textStyle: {color: C.tx2}}],
    series: [{type: 'line', showSymbol: false, data: v, lineStyle: {color: C.ac2, width: 1.6},
      areaStyle: {color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{offset: 0, color: 'rgba(34,211,238,.35)'}, {offset: 1, color: 'rgba(34,211,238,0)'}])}}]}, true);
}

// 复算
async function loadReports() {
  const R = await api('/api/reports');
  const a = R.recalc_240630, b = R.recalc_cycle1;
  if (!a || !b) { $('#r-kpi').innerHTML = '<div class="card">尚未生成复算报告</div>'; return; }
  const kp = (l, x, y, d) => `<div class="card kpi"><div class="l">${l}</div><div class="v"><span class="grad">${x}</span><span class="muted" style="font-size:16px"> / ${y}</span></div><div class="d">${d}</div></div>`;
  const cx = b.cross_file || [];
  $('#r-kpi').innerHTML = kp('240630 底稿 · 一致单元格', num(a.ok), num(a.checks), a.file) + kp('Cycle1 底稿 · 一致项', num(b.ok), num(b.checks), `${b.file.slice(0, 40)}…`) +
    kp('跨文件验证 · 一致', cx.filter(x => x.ok).length, cx.length, 'Option1 / Option2 × 4 个报表日');
  $('#t-cross').innerHTML = `<tr><th>方法</th><th>报表日</th><th class="n">240630 底稿</th><th class="n">平台</th><th class="n">差</th><th></th></tr>` +
    cx.map(x => `<tr><td>${x.method}</td><td>${x.period_end}</td><td class="n">${pct(x.excel, 4)}</td><td class="n">${pct(x.platform, 4)}</td><td class="n">${x.diff?.toExponential(1)}</td><td><span class="pill ${x.ok ? 'ok' : 'bad'}">${x.ok ? '一致' : '差异'}</span></td></tr>`).join('');
  const tb = s => `<tr><th>Tab</th><th>项目</th><th class="n">项数</th><th class="n">一致</th><th class="n">最大绝对差</th></tr>` +
    s.map(x => `<tr><td>${x.sheet}</td><td>${x.item}</td><td class="n">${x.n}</td><td class="n"><span class="pill ${x.ok === x.n ? 'ok' : 'bad'}">${x.ok}</span></td><td class="n">${x.max_abs_diff.toExponential(1)}</td></tr>`).join('');
  $('#r1-title').textContent = a.file; $('#t-r1').innerHTML = tb(a.summary);
  $('#r2-title').textContent = 'Cycle1 上市企业模型底稿'; $('#t-r2').innerHTML = tb(b.summary);
  const ms = [...a.mismatches, ...b.mismatches];
  $('#r-mis').innerHTML = ms.length ? ms.map(m => `<div style="padding:6px 0;border-bottom:1px solid rgba(255,255,255,.05)"><b>${m.sheet}!${m.cell}</b> ${m.item}：Excel ${m.excel} / 平台 ${m.platform}<div class="muted">${m.explanation || ''}</div></div>`).join('') : '无差异';
}

// 导入
function renderImports(xs) {
  $('#t-imp').innerHTML = `<tr><th>#</th><th>文件</th><th>工作表</th><th>时间(UTC)</th><th class="n">序列</th><th class="n">收盘价</th><th class="n">跳过</th></tr>` +
    (xs || []).map(i => `<tr><td>${i.id}</td><td class="small">${(i.file_name || '').split('/').pop()}</td><td>${i.sheet}</td><td>${i.imported_at}</td><td class="n">${i.securities}</td><td class="n">${num(i.rows)}</td><td class="n">${num(i.skipped)}</td></tr>`).join('');
}
async function loadImports() { renderImports((await api('/api/overview')).imports); }
$('#i-px').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; const fd = new FormData(); fd.append('file', f); fd.append('sheet', $('#i-sheet').value);
  $('#i-px-r').innerHTML = '<span class="spin"></span> 导入中…';
  try { const r = await api('/api/import/prices', {method: 'POST', body: fd}); $('#i-px-r').innerHTML = `<span class="pill ok">完成</span> ${r.securities} 条序列，${num(r.rows)} 条收盘价，跳过 ${r.skipped}`; loadImports(); }
  catch (er) { $('#i-px-r').innerHTML = `<span class="pill bad">失败</span> ${er.message}`; }
};
$('#i-wb').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; const fd = new FormData(); fd.append('file', f);
  fd.append('fund_code', $('#i-fc').value); fd.append('fund_name', $('#i-fn').value); fd.append('lp_share', $('#i-lp').value); fd.append('carry_rate', $('#i-cr').value);
  $('#i-wb-r').innerHTML = '<span class="spin"></span> 解析底稿中（大文件约 1 分钟）…';
  try { const r = await api('/api/import/fund-workbook', {method: 'POST', body: fd}); $('#i-wb-r').innerHTML = `<span class="pill ok">完成</span> 报表日 ${r.periods.join('、')}；持仓 ${r.holdings} 条`; init(); }
  catch (er) { $('#i-wb-r').innerHTML = `<span class="pill bad">失败</span> ${er.message}`; }
};

window.unlocked.then(init).catch(e => toast('加载失败：' + e.message));
