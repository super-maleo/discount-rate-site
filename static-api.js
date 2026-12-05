// 把平台 /api 路由映射到浏览器内引擎（静态站使用）
(function () {
  let M = null;
  const model = () => (M = M || new DiscountEngine.Model(window.SITE_DATA));
  const nf = (msg) => { throw new Error(msg); };
  window.staticApi = async function (url, opt = {}) {
    const u = new URL(url, location.href), p = u.pathname.replace(/^.*\/api\//, '/api/'), q = u.searchParams, D = window.SITE_DATA, m = model();
    const body = opt.json ?? (typeof opt.body === 'string' ? JSON.parse(opt.body) : {});
    if (p === '/api/overview') {
      const n = D.securities.reduce((a, s) => a + s.c.length, 0);
      return {securities: D.securities.length, prices: n, funds: D.funds.map(f => ({id: f.id, code: f.code, name: f.name, default_ext_years: 0.5, periods: Object.keys(f.holdings).sort().reverse()})),
        imports: D.imports, auth: true, last_fetch: null};
    }
    if (p === '/api/logout') { sessionStorage.removeItem('drp_pw'); location.reload(); return {}; }
    if (p === '/api/run') {
      if (!['option1', 'option2'].includes(body.method)) nf('method 只能是 option1 / option2');
      return m.runFund(body.fund_id, +body.ext_years, body.method, +(body.confidence || 0.95), !!body.keep_se_in_min);
    }
    if (p === '/api/compare') {
      const exts = [...new Set(body.ext_years || [])].sort((a, b) => a - b), methods = body.methods || [];
      if (!exts.length || !methods.length) nf('至少选择一个延期年数和一种方法');
      if (exts.length * methods.length > 12) nf('情景数不能超过 12 个');
      const scenarios = [];
      for (const e of exts) for (const mt of methods) {
        const r = m.runFund(body.fund_id, e, mt, +(body.confidence || 0.95), false), periods = {};
        for (const x of r.periods) periods[x.period_end] = {discount_rate: x.discount_rate, decrease: x.decrease, maturity: x.maturity, L: x.L, total_fmv: x.total_fmv,
          itd_after: x.carry.itd_after, ytd_after: x.carry.ytd_after, movement: x.carry.movement, itd_carry: x.carry.itd_carry,
          holdings: x.holdings.map(h => ({company: h.company, code: h.code, fmv: h.fmv, discount: h.discount, d1: x.securities[h.code]?.d1, d2: x.securities[h.code]?.d2, source: h.source}))};
        scenarios.push({key: mt + '|' + e, method: mt, ext_years: e, periods});
      }
      const all = [...new Set(scenarios.flatMap(s => Object.keys(s.periods)))].sort().reverse();
      return {fund_id: body.fund_id, confidence: body.confidence || 0.95, periods: all, scenarios};
    }
    let mm = p.match(/^\/api\/security\/([^/]+)\/detail$/);
    if (mm) { const c = decodeURIComponent(mm[1]); if (!m.series(c)) nf('没有 ' + c + ' 的收盘价'); return {code: c, ...m.detail(c, q.get('report'), q.get('maturity'), q.get('method'), +q.get('confidence'))}; }
    if (p === '/api/securities') {
      const s = (q.get('q') || '').toLowerCase();
      return D.securities.filter(x => !s || x.code.toLowerCase().includes(s) || (x.name || '').toLowerCase().includes(s))
        .map(x => { const d = m.prices(x.code); return {code: x.code, name: x.name, kind: x.kind, ticker: /^\d+$/.test(x.code) ? x.code.padStart(4, '0') + '.HK' : (['NBI', 'SPX', 'GSPC', 'IXIC', 'DJI', 'HSI', 'RUT'].includes(x.code) ? '^' + x.code : x.code), n: d.length, first: d[0]?.[0], last: d.at(-1)?.[0]}; })
        .sort((a, b) => (a.kind === b.kind ? a.code.localeCompare(b.code) : a.kind === 'stock' ? 1 : -1));
    }
    mm = p.match(/^\/api\/prices\/([^/]+)$/);
    if (mm) { const c = decodeURIComponent(mm[1]); const d = m.prices(c, q.get('start'), q.get('end')); if (!d.length) nf('没有 ' + c + ' 的收盘价'); return {code: c, count: d.length, data: d}; }
    if (p === '/api/reports') return D.reports;
    nf('静态站不支持：' + p);
  };
  window.downloadCsv = (code, start, end) => {
    const d = model().prices(code, start, end);
    const blob = new Blob(['code,date,close\n' + d.map(([t, c]) => `${code},${t},${c}`).join('\n') + '\n'], {type: 'text/csv'});
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = code + '.csv'; a.click();
  };
})();
