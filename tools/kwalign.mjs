// 키움 메인 맞춤(12-20 사용자 "자꾸 한투를 써서 데이터가 혼선", "키움 메인으로 통일"):
//  한투 수집기(kis.mjs snap·asnap)가 만든 줄을 키움 서버 장중 파일(intraday/latest.json, ka10032 stex_tp 3 = KRX+NXT 통합)의
//  같은 시각대 스냅샷 값으로 덮음. 키움에 있는 종목은 대금·등락률 모두 키움 값, 키움에 없는 종목만 한투 값(빈 곳 채우기).
//  키움 자료가 묵었으면(기본 3분 넘게) 아무것도 안 바꿈 = 한투가 예비로 그대로 씀.
//
//  12-18 자료로 비교(정규장 같은 분 2,891건): 484건이 대금 5%·등락률 0.3%p 넘게 어긋남, 아침엔 한투 대금이 키움의 1/4(NXT 프리 대금 빠짐),
//  에스피지·효성중공업·이수페타시스·티엘비·삼양식품 같은 대금 상위가 한투 줄에서 통째로 빠지는 분도 있었음 → 빠진 종목은 키움 줄로 더함(missing)

const toM = (t) => +String(t).slice(0, 2) * 60 + +String(t).slice(3, 5);

// 키움 스냅샷이 쓸 만큼 새것인지 (같은 날, hm 기준 maxLag 분 안쪽)
export function kwFresh(kw, day, hm, maxLag = 3) {
  const ks = kw && kw.date === day ? (kw.snaps || []).filter((x) => x.s?.length).at(-1) : null;
  if (!ks) return null;
  const lag = toM(hm) - toM(ks.t);
  return lag >= -1 && lag <= maxLag ? ks : null;
}

// 장후(15:35~20:00) 한투 통합 대금: 지금 KRX 누적(krx) + 지금 NXT 누적(nxt). 키움 대금 순위에 없는 종목이 이 값을 씀
//  장중 마지막 대금(last)은 이미 KRX+NXT 통합이라 거기에 NXT 누적을 또 더하면 두 번 셈(12-23 강원에너지: 약 590억이 993억으로 나옴)
//  KRX 시세를 못 받았으면 last에 NXT가 그 뒤로 늘어난 만큼(nxt − base)만 더함. 누적이라 last보다 작아질 수는 없음
export function afterAmt({ last = null, krx = null, nxt = 0, base = 0 }) {
  const v = krx != null ? krx + nxt : (last ?? 0) + (last == null ? nxt : Math.max(0, nxt - base));
  return Math.max(v, last ?? 0);
}

// lists: 한투 줄 묶음([[코드, 이름, 등락률, 대금, 고가%, ...], ...] 여러 개). 제자리에서 고침
// opt.rate: 등락률도 키움 값으로(정규장·애프터 true, 15:30~15:40 KRX 마감 값 유지할 땐 false)
// opt.vamt: [[코드, 대금], ...] 도 같이 맞춤
// 돌려줌: { kt, n, bad, rfix, ex, missing, codes } — missing = 키움 대금 상위에 있는데 한투 대금 순위 줄(lists[0])에 없는 키움 줄(복사본)
export function kwAlign(lists, ks, opt = {}) {
  const amt = new Map(), rate = new Map(), high = new Map(), byName = new Map();
  // 키움도 등락률 순위(up·dn) 대금은 거래량×가격 추정이라 대금은 대금 순위(s) 값만 정답, 등락률은 s 먼저·없으면 up·dn
  for (const r of ks.s || []) { if (r[0] && r[3] > 0) amt.set(r[0], r[3]); if (r[0] && r[2] != null) rate.set(r[0], r[2]); if (r[0] && r[4] != null) high.set(r[0], r[4]); if (r[1]) byName.set(r[1], r[0]); }
  for (const r of [...(ks.up || []), ...(ks.dn || [])]) { if (r[0] && r[2] != null && !rate.has(r[0])) rate.set(r[0], r[2]); if (r[1] && !byName.has(r[1])) byName.set(r[1], r[0]); }
  // 코드가 어긋나도(12-20 전 키움 서버는 0012G0 → 00120 처럼 잘랐음) 이름이 같으면 같은 종목
  const key = (code, name) => (amt.has(code) || rate.has(code) ? code : byName.get(name) ?? null);
  const bad = [], codes = new Set();
  let n = 0, rfix = 0;
  for (const L of lists) for (const r of L || []) {
    const k = key(r[0], r[1]);
    if (k == null) continue;
    if (amt.has(k) && r[3] != null) {
      const a = amt.get(k);
      codes.add(r[0]);
      n++;
      if (Math.abs(r[3] - a) > a * 0.05 && !bad.some((b) => b[0] === r[1])) bad.push([r[1], r[3], a]);
      r[3] = a;
    }
    if (opt.rate && rate.has(k)) {
      const v = rate.get(k);
      if (Math.abs((r[2] ?? 0) - v) > 0.3) rfix++;
      r[2] = v;
      // 고가%: 키움 대금 상위(900억↑ 종목은 키움 서버가 고가를 붙임)에 있으면 키움 값. 12-07 에스피지: 한투 대금 640억이라 고가 없이 등락률 8%만 → 키움 1,843억·고가 16%로 1,500억+15%에 들어가야 했음
      if (high.has(k)) { if (r.length < 4) r.length = 4; r[4] = high.get(k); }
      if (r.length > 4 && r[4] != null && r[4] < v) r[4] = v; // 고가%가 지금 등락률보다 낮으면 안 됨
    }
  }
  for (const r of opt.vamt || []) { const k = key(r[0], ""); if (k != null && amt.has(k)) { r[1] = amt.get(k); codes.add(r[0]); } }
  // 대금 순위 줄(lists[0] = s)에 없는 키움 대금 상위는 다른 줄(up 등)에 있어도 s 에 더해야 함(1초 종목압축·TOP10 은 s 만 봄)
  const inS = new Set((lists[0] || []).map((r) => key(r[0], r[1])).filter((k) => k != null));
  const missing = (ks.s || []).filter((r) => r[0] && !inS.has(r[0]) && r[3] > 0).map((r) => r.slice(0, 5));
  return { kt: ks.t, n, bad: bad.length, rfix, ex: bad.sort((a, b) => b[2] - a[2]).slice(0, 10), missing, codes };
}

// 장전 KRX 예상체결을 물어볼 종목: 등락률이 빈칸·0인 조회순위 종목. 키움 지금 순위 → 한투 순위 → 키움 5분 안에 있었던 종목(들락날락하는 종목) 순, 많아도 max개
export function expNeed(kwSnaps, view, max = 25) {
  const vs = (kwSnaps || []).filter((x) => x.view?.length).slice(-5).reverse().map((x) => x.view);
  const none = (v) => (v || []).filter((r) => !r[2]).map((r) => r[0]);
  const moved = new Set((vs[0] || []).filter((r) => r[2]).map((r) => r[0])); // 지금 등락률이 있으면 거래된 종목이라 안 물어봄
  return [...new Set([...none(vs[0]), ...none(view), ...vs.slice(1).flatMap(none)])].filter((c) => c && !moved.has(c)).slice(0, max);
}
