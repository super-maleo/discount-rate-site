// 折扣率引擎（浏览器版）：与 app/engine/discount.py、app/engine/fund.py、app/service.py 口径逐行一致。
// 日期统一用“自 1970-01-01 的天数”整数表示。
(function (root) {
  const DAY = 86400000;
  const toDay = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY);
  const toIso = d => new Date(d * DAY).toISOString().slice(0, 10);
  const Z = {0.9: 1.645, 0.95: 1.96, 0.99: 2.576};
  const excelRound = x => Math.sign(x) * Math.floor(Math.abs(x) + 0.5 + 1e-12);

  function maturity(initialIso, years, rule = 'round365') {
    const d0 = toDay(initialIso);
    if (rule === 'months') {
      const dt = new Date(d0 * DAY), m = Math.round(years * 12);
      const y = dt.getUTCFullYear() + Math.floor((dt.getUTCMonth() + m) / 12), mo = (dt.getUTCMonth() + m) % 12;
      const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
      return Math.round(Date.UTC(y, mo, Math.min(dt.getUTCDate(), last)) / DAY) - 1;
    }
    return d0 + excelRound(365 * years) - (rule === 'days365' ? 1 : 0);
  }

  class Series {
    constructor(days, closes) { this.d = days; this.c = closes; this.idx = new Map(); days.forEach((x, i) => this.idx.set(x, i)); }
    exact(day) { const i = this.idx.get(day); return i === undefined ? null : this.c[i]; }
    upper(day) { let lo = 0, hi = this.d.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.d[m] <= day) lo = m + 1; else hi = m; } return lo; }
    asof(day) { const i = this.upper(day); return i ? this.c[i - 1] : null; }
    between(startExcl, endIncl) { const a = this.upper(startExcl), b = this.upper(endIncl); const out = []; for (let i = a; i < b; i++) out.push([this.d[i], this.c[i]]); return out; }
  }

  function compute(series, p, withReturns = false) {
    const L = p.maturity - p.report, warnings = [];
    const z = Z[p.confidence] ?? 1.96;
    const method = p.method === 'option2' || p.method === 'min' ? 'min' : 'avg';
    const keepSe = !!p.keepSeInMin, exactLookup = (p.lookupMode || 'exact') === 'exact';
    const win = L > 0 ? series.between(p.report - L, p.report) : [];
    const rets = []; let nBase = 0;
    for (const [t, pt] of win) {
      const b = t - L, pb = exactLookup ? series.exact(b) : series.asof(b);
      if (pb !== null) nBase++;
      if (pb === null || pb <= 0 || pt <= 0) continue;
      rets.push([t, b, pt, pb, Math.log(pt / pb)]);
    }
    const rs = rets.map(r => r[4]), n = rs.length;
    let mean = null, minR = null, sd = null, se = null, center = null, fv = null, d2 = null;
    if (n) {
      mean = rs.reduce((a, b) => a + b, 0) / n; minR = Math.min(...rs);
      sd = Math.sqrt(rs.reduce((a, x) => a + (x - mean) ** 2, 0) / n); se = sd / Math.sqrt(n);
      if (method === 'min') { center = minR; fv = Math.exp(center - (keepSe ? z * se : 0)); }
      else { center = mean; fv = Math.exp(center - z * se); }
      d2 = 1 - fv;
    } else if (method === 'min') { center = 0; fv = 1; d2 = 0; warnings.push('窗口内无有效对数收益率（Excel 口径 MIN(空)=0，D2=0）'); }
    else warnings.push('窗口内无可配对的基准价，D2 不可算，取 D1');
    let high = 0, low = 0;
    if (win.length) { high = Math.max(...win.map(x => x[1])); low = Math.min(...win.map(x => x[1])); }
    else warnings.push('窗口内无收盘价（已退市或停牌），按 Excel 口径回撤率=100%');
    const close = series.asof(p.report);
    if (close === null) warnings.push('报表日及之前无收盘价');
    const d1 = close ? (close - low) / close : null;
    let disc, driver;
    if (d1 === null && d2 === null) { disc = null; driver = 'none'; }
    else if (d2 === null) { disc = d1; driver = 'D1'; }
    else if (d1 === null) { disc = d2; driver = 'D2'; }
    else if (d1 >= d2) { disc = d1; driver = 'D1'; } else { disc = d2; driver = 'D2'; }
    const res = {L, n, n_base: nBase, mean, min_r: minR, sd, se, z, center, fv, d2, high, low, close,
      max_drawdown: high ? (high - low) / high : 0, d1, discount: disc, driver, warnings};
    return withReturns ? [res, rets, win] : res;
  }

  // ------- 基金层 -------
  function aggregate(lines) {
    const total = lines.reduce((a, l) => a + l.fmv, 0), dec = lines.reduce((a, l) => a + l.fmv * (l.discount || 0), 0);
    return [total, dec, total ? dec / total : null];
  }

  function computeCarry(rows, tiers) {
    const coef = tiers.reduce((a, [s, r]) => a + s * r, 0);
    for (const r of rows) {
      r.decrease = r.discount_rate == null ? null : r.fmv * r.discount_rate;
      if (r.decrease != null) {
        r.movement = -tiers.reduce((a, [s, c]) => a + r.decrease * s * c, 0);
        r.itd_after = r.itd_carry == null ? null : r.itd_carry + r.movement + (r.other_adj || 0);
      }
    }
    rows.forEach((r, i) => { const nx = rows[i + 1]; r.ytd_after = nx && r.itd_after != null && nx.itd_after != null ? r.itd_after - nx.itd_after : null; });
    return coef;
  }

  class Model {
    constructor(data) {
      this.data = data; this.cache = new Map();
      this.secIndex = new Map(data.securities.map(s => [s.code, s]));
    }
    series(code) {
      if (!this.cache.has(code)) {
        const s = this.secIndex.get(code);
        if (!s) { this.cache.set(code, null); }
        else { let d = s.d0; const days = s.dd.map(x => (d += x)); this.cache.set(code, new Series(days, s.c)); }
      }
      return this.cache.get(code);
    }
    fund(id) { return this.data.funds.find(f => f.id === +id); }
    runPeriod(fundId, pe, ext, method = 'option1', confidence = 0.95, keepSeInMin = false) {
      const f = this.fund(fundId), report = toDay(pe), mat = maturity(f.initial_termination, ext, f.maturity_rule);
      const params = {report, maturity: mat, method, confidence, keepSeInMin};
      const hold = f.holdings[pe] || [];
      const codes = [...new Set(hold.map(h => h.code).filter(c => c !== 'US'))].concat(f.proxy_codes);
      const sec = {};
      for (const c of codes) { const s = this.series(c); sec[c] = s ? compute(s, params) : null; }
      const pv = f.proxy_codes.map(c => sec[c]?.discount).filter(v => v != null);
      const proxy = pv.length ? Math.max(...pv) : null;
      const lines = hold.map(h => {
        let d, src;
        if (h.code === 'US') { d = proxy; src = '指数代理 MAX(' + f.proxy_codes.join(',') + ')'; }
        else { const r = sec[h.code]; d = r ? r.discount : null; src = r ? r.driver : '无行情'; }
        return {...h, discount: d, source: src, decrease: (h.fmv || 0) * (d || 0)};
      });
      const [total, dec, rate] = aggregate(lines);
      return {period_end: pe, ext_years: ext, maturity: toIso(mat), L: mat - report, method, confidence, total_fmv: total, decrease: dec,
        discount_rate: rate, remaining: total - dec, remaining_ratio: rate == null ? null : 1 - rate, proxy_discount: proxy, holdings: lines, securities: sec};
    }
    runFund(fundId, ext, method = 'option1', confidence = 0.95, keepSeInMin = false) {
      const f = this.fund(fundId);
      const periods = Object.keys(f.holdings).sort().reverse();
      const per = periods.map(p => this.runPeriod(fundId, p, ext, method, confidence, keepSeInMin));
      const rows = per.map(p => { const c = f.carry_inputs[p.period_end] || {}; return {fmv: p.total_fmv, discount_rate: p.discount_rate, itd_carry: c.itd_carry ?? null, other_adj: c.other_adj || 0}; });
      computeCarry(rows, f.carry_tiers);
      per.forEach((p, i) => {
        const c = f.carry_inputs[p.period_end] || {};
        p.carry = {...rows[i], ytd_carry: c.ytd_carry ?? null};
        if (c.itd_gross_gain != null && c.itd_pr != null && p.discount_rate != null) {
          const after = c.itd_gross_gain - p.decrease * 0.98 * p.discount_rate, catchUp = c.itd_pr / 0.8 * 0.2;
          p.hurdle = {gross_gain_after: after, total_hurdle: catchUp + c.itd_pr, above_hurdle: after > catchUp + c.itd_pr};
        }
      });
      return {fund: {id: f.id, code: f.code, name: f.name}, ext_years: ext, method, periods: per};
    }
    detail(code, pe, matIso, method, confidence) {
      const s = this.series(code);
      const [res, rets, win] = compute(s, {report: toDay(pe), maturity: toDay(matIso), method, confidence, keepSeInMin: false}, true);
      return {result: res, window: win.map(([d, c]) => [toIso(d), c]), returns: rets.map(r => [toIso(r[0]), toIso(r[1]), r[2], r[3], r[4]])};
    }
    prices(code, start, end) {
      const s = this.series(code); if (!s) return [];
      const a = start ? toDay(start) - 1 : -1e9, b = end ? toDay(end) : 1e9;
      return s.between(a, b).map(([d, c]) => [toIso(d), c]);
    }
  }

  const api = {toDay, toIso, maturity, excelRound, Series, compute, computeCarry, aggregate, Model};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DiscountEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
