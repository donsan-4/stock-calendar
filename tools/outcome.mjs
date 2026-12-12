/* 재료 결과 장부 — 판정 장부(ledger-data)의 기사×종목마다 "발행 뒤 실제로 어떻게 됐나"를 붙임 (내부 기록용 · 화면엔 안 붙임)
 * ------------------------------------------------------------
 * 12-12 사용자: 판정은 가격 보기 전에 잠그고(ledger.mjs), 결과는 여기서 따로 붙인다. 판정 장부는 절대 고치지 않음.
 *
 * 공식 반응 기준 (12-12 확정, 2027-03-31까지 변경 금지 · 스펙 v1.1 §0.1)
 *   진입 뒤 고가 +5% 이상 그리고 발행 뒤 2시간 대금 ≥ 그 종목 평소 속도(직전 20거래일 평균 하루 대금 ÷ 390분)의 3배
 *   → 아래 OFFICIAL. 값 바꾸지 말 것(바꾸면 그 전 기록과 비교가 깨짐). 다른 창·배수는 w 칸에 다 남아 있으니 그걸로 따로 보기.
 *
 * 진입가
 *   장전·장후·휴일 기사(판정 시각이 거래일 09:00 전, 또는 15:20 뒤·휴일) → 반응일 시가, 창은 09:00부터
 *   장중 기사(거래일 09:00~15:20) → 판정 시각 직후 1분봉 시가, 창은 판정 시각부터
 *
 * 한 줄(기사×종목) 칸
 *   id stock code mode(pre|intra) at entry
 *   pre  진입 전 정보: gap 진입가/전일종가-1 · r5 직전 5일 등락(사전과열) · env 전일 지수 등락(코스피·코스닥 평균) · a20 20일 평균 하루 대금(억, 체급)
 *        · ph 전일 고가%(그 전날 종가 대비) · pm 전일 대금 배수(그 앞 20일 평균 대비) — 어제 이미 돈이 들어온 종목인지
 *   w    {"10","30","60","120","close"}: [진입 뒤 고가%, 대금 평소 속도 배수]
 *   d    {"0","1","3","5"}: [진입 뒤 그날까지 고가%, 그날 종가%, 종가% - 지수(같은 기간)%]   (D+N은 다음 날들 실행 때 채워짐)
 *   real (고가+종가)/2 / 진입 - 1 (스펙 1.0 참고값, d0 기준)
 *   react 공식 반응 1/0 · void 거래정지 등(그날 시세 없음) → 통계에서 분자·분모 모두 제외
 *   sp   확산 기록(발행 뒤 정보라 판정과 분리): nws 2시간 안 같은 종목 '특징주' 기사 수 · n2 2시간 안 같은 종목 기사 수 · n2b 그 앞 2시간 기사 수
 *        · sec 같은 섹터 기사 2시간 쏠림(그날 2시간 평균 대비 배수)
 * 결과는 참고 통계용 기록(투자 권유 아님).
 * ============================================================ */

export const OFFICIAL = Object.freeze({ win: 120, pace: 3, hi: 0.05 }); // 2027-03-31까지 고정
export const WINS = [10, 30, 60, 120];

const r1 = (v) => Math.round(v * 10) / 10;
const pct = (a, b) => (b > 0 ? r1((a / b - 1) * 100) : null);
const toM = (hhmm) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(2, 4);

// 판정 시각(한국, "YYYY-MM-DDTHH:MM:SS") → 반응일·모드. tdays = 오름차순 거래일 "YYYY-MM-DD"
export function reactionOf(at, tdays) {
  const d = at.slice(0, 10), hm = at.slice(11, 16);
  if (tdays.includes(d)) {
    if (hm < "09:00") return { d0: d, mode: "pre" };
    if (hm < "15:20") return { d0: d, mode: "intra" };
  }
  const nx = tdays.find((x) => x > d);
  return nx ? { d0: nx, mode: "pre" } : null;
}

export function parseLedger(text) {
  const out = [];
  for (const l of String(text || "").split("\n")) { if (!l.trim()) continue; try { out.push(JSON.parse(l)); } catch {} }
  return out;
}

// 전일 움직임(12-12 지니어스G 4년 반 검증: 다음 날 반응은 재료보다 '어제 돈이 들어왔나'가 더 잘 맞힘 → 통계 낼 때 이 칸으로 나눠 봄)
//   ph 전일 고가%(그 전날 종가 대비) · pm 전일 대금 ÷ 그 앞 20일 평균
export function prevMove(dl, i0) {
  if (!dl || i0 < 2) return {};
  const b = dl[i0 - 1], pc2 = dl[i0 - 2][4], past = dl.slice(Math.max(0, i0 - 21), i0 - 1);
  const avg = past.length ? past.reduce((s, x) => s + x[5], 0) / past.length : 0;
  return { ph: pct(b[2], pc2), pm: avg > 0 ? r1(b[5] / avg) : null };
}

// 확산: 같은 종목·같은 섹터 기사 수(판정 장부의 기사 시각 t 기준)
function spread(row, stock, all) {
  const t0 = Date.parse(row.at + "+09:00"), H2 = 2 * 3600e3;
  let nws = 0, n2 = 0, n2b = 0, sec2 = 0;
  for (const r of all) {
    if (r.id === row.id) continue;
    const t = Date.parse((r.t || r.at) + "+09:00");
    if (!Number.isFinite(t)) continue;
    const has = r.stocks?.includes(stock);
    if (t > t0 && t <= t0 + H2) { if (has) { n2++; if (/특징주/.test(r.title)) nws++; } if (r.sector && r.sector === row.sector) sec2++; }
    else if (has && t > t0 - H2 && t <= t0) n2b++;
  }
  // 섹터 평소: 그날 판정 장부에서 이 섹터 기사 수 ÷ 12(하루 24시간 / 2시간)
  const day = row.at.slice(0, 10);
  const secDay = all.filter((r) => r.sector === row.sector && (r.at || "").slice(0, 10) === day).length;
  return { nws, n2, n2b, sec: secDay ? r1(sec2 / (secDay / 12)) : null };
}

/* io:
 *   ledgerDay(date) → 그 날짜 ledger jsonl 글 | null
 *   codeOf(name) → 종목코드 | null
 *   daily(code) → [[YYYYMMDD, 시가, 고가, 저가, 종가, 대금억], ...] 오름차순 (d0 전 25거래일 ~ 오늘)
 *   minute(code, d8) → [{t:"HHMMSS", o, h, p, a(누적 대금 원)}] 그날 09:00~15:30 오름차순
 *   index → {YYYYMMDD: {K:[시가, 종가, 전일종가], Q:[...]}}  (코스피 K, 코스닥 Q)
 *   tdays → 거래일 목록
 *   prev(d0) → 이미 만든 그날 결과(있으면 분봉 다시 안 받음) | null
 */
export async function buildDay(d0, io, { pool = async (xs, fn) => { for (const x of xs) await fn(x); } } = {}) {
  const ti = io.tdays.indexOf(d0);
  if (ti < 0) return null;
  // d0에 반응하는 판정: 전 거래일 ~ d0 사이 날짜의 장부 파일
  const from = io.tdays[ti - 1] || d0, files = [];
  for (let t = Date.parse(from + "T00:00:00Z"); t <= Date.parse(d0 + "T00:00:00Z"); t += 864e5) files.push(new Date(t).toISOString().slice(0, 10));
  const all = [];
  for (const f of files) all.push(...parseLedger(await io.ledgerDay(f)));
  const seen = new Set(), rows = [];
  for (const r of all) {
    if (seen.has(r.id) || !r.stocks?.length) continue;
    seen.add(r.id);
    const ro = reactionOf(r.at, io.tdays);
    if (!ro || ro.d0 !== d0) continue;
    for (const s of r.stocks) { const code = io.codeOf(s); if (code) rows.push({ r, stock: s, code, mode: ro.mode }); }
  }
  const prev = await io.prev?.(d0);
  const prevMap = new Map((prev?.rows || []).map((x) => [x.id + "|" + x.code, x]));
  const d8 = d0.replace(/-/g, "");
  const codes = [...new Set(rows.map((x) => x.code))];
  const D = {}, M = {};
  await pool(codes, async (c) => { try { D[c] = await io.daily(c); } catch { D[c] = null; } });
  const needMin = codes.filter((c) => rows.some((x) => x.code === c && !prevMap.get(x.r.id + "|" + c)?.w));
  await pool(needMin, async (c) => { try { M[c] = await io.minute(c, d8); } catch { M[c] = null; } });

  const after = (n) => io.tdays[ti + n] ? io.tdays[ti + n].replace(/-/g, "") : null;
  const out = [];
  for (const { r, stock, code, mode } of rows) {
    const base = { id: r.id, stock, code, mode, at: r.at };
    const dl = D[code];
    const i0 = dl ? dl.findIndex((b) => b[0] === d8) : -1;
    if (!dl || i0 < 1 || !(dl[i0][5] > 0)) { out.push({ ...base, void: 1 }); continue; }
    const bar = dl[i0], pc = dl[i0 - 1][4], past = dl.slice(Math.max(0, i0 - 20), i0);
    const a20 = past.reduce((s, b) => s + b[5], 0) / past.length; // 억
    const old = prevMap.get(r.id + "|" + code);
    let entry, w;
    if (old?.w) { entry = old.entry; w = old.w; }
    else {
      const mb = M[code] || [];
      const t0 = mode === "pre" ? "090000" : r.at.slice(11, 13) + r.at.slice(14, 16) + "00";
      const aft = mb.filter((b) => b.t > t0);
      const bef = mb.filter((b) => b.t <= t0);
      entry = mode === "pre" ? bar[1] : aft[0]?.o || aft[0]?.p;
      if (!entry) { out.push({ ...base, void: 1 }); continue; }
      const a0 = mode === "pre" ? 0 : bef.at(-1)?.a || 0;
      const speed = (a20 * 1e8) / 390; // 원/분
      w = {};
      for (const m of [...WINS, "close"]) {
        const lim = m === "close" ? 1e9 : toM(t0) + m;
        const bs = aft.filter((b) => toM(b.t) <= lim);
        if (!bs.length) { w[m] = null; continue; }
        const mins = Math.max(1, Math.min(m === "close" ? 390 : m, toM("1530") - toM(t0)));
        w[m] = [pct(Math.max(...bs.map((b) => b.h)), entry), speed > 0 ? r1((bs.at(-1).a - a0) / (speed * mins)) : null];
      }
      if (mode === "pre" && w.close) w.close[0] = pct(bar[2], entry); // 장전은 하루 고가 그대로
    }
    // 지수: 코스피·코스닥 등락률 평균
    const iret = (ka, kb) => { const v = ["K", "Q"].map((m) => { const a = io.index[ka]?.[m], b = io.index[kb]?.[m]; return a && b && a[0] > 0 ? b[1] / a[0] - 1 : null; }).filter((x) => x != null); return v.length ? (v.reduce((x, y) => x + y, 0) / v.length) * 100 : null; };
    const ichg = (k) => { const v = ["K", "Q"].map((m) => { const a = io.index[k]?.[m]; return a && a[2] > 0 ? a[1] / a[2] - 1 : null; }).filter((x) => x != null); return v.length ? r1((v.reduce((x, y) => x + y, 0) / v.length) * 100) : null; };
    const env = ichg(dl[i0 - 1][0]);
    const hi0 = w.close?.[0] != null ? entry * (1 + w.close[0] / 100) : bar[2]; // 진입 뒤 그날 고가
    const d = {};
    for (const n of [0, 1, 3, 5]) {
      const k = n ? after(n) : d8;
      const j = k ? dl.findIndex((b) => b[0] === k) : -1;
      if (j < 0) continue;
      const hi = Math.max(hi0, ...dl.slice(i0 + 1, j + 1).map((b) => b[2]));
      const cl = pct(dl[j][4], entry), im = iret(d8, k);
      d[n] = [pct(hi, entry), cl, cl != null && im != null ? r1(cl - im) : null];
    }
    const hiD0 = w.close?.[0] ?? pct(bar[2], entry);
    const real = r1((((entry * (1 + (hiD0 ?? 0) / 100)) + bar[4]) / 2 / entry - 1) * 100);
    const wo = w[OFFICIAL.win];
    const react = hiD0 != null && hiD0 >= OFFICIAL.hi * 100 && wo?.[1] != null && wo[1] >= OFFICIAL.pace ? 1 : 0;
    const p5 = dl[i0 - 6]?.[4];
    out.push({
      ...base, entry,
      pre: { gap: pct(entry, pc), r5: p5 ? pct(pc, p5) : null, env, a20: Math.round(a20), ...prevMove(dl, i0) },
      w, d, real, react, sp: spread(r, stock, all),
    });
  }
  const ok = out.filter((x) => !x.void);
  return {
    date: d0, official: OFFICIAL, count: out.length, void: out.length - ok.length,
    reactN: ok.filter((x) => x.react).length,
    note: "판정 장부(ledger-data) 기사×종목의 발행 뒤 결과. 공식 반응 = 진입 뒤 고가 +5% & 발행 뒤 2시간 대금 평소 속도 3배(2027-03-31까지 고정). 참고 통계용, 투자 권유 아님",
    rows: out,
  };
}
