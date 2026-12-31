// 장마감 자동 채움(autolead.mjs)이 쓰는 순수 계산. 따로 떼어 시험함(tests/autolead.test.mjs)
//  장마감 전 종목 목록(movers/kis-날짜.json)의 대금은 KRX만 → 장중 파일 마감 스냅샷(KRX+NXT 통합, 키움 맞춤)으로 바꿈
//  12-28 LS에코에너지: 통합 4,222억·고가 +25%인데 KRX 1,546억으로 세어 주도에서 빠졌음

// 정규장 마감 스냅샷(15:30~15:55 중 마지막). 없으면 null → KRX 대금 그대로
export function closeSnap(file, day) {
  if (file?.date !== day) return null;
  return (file.snaps || []).filter((x) => x.s?.length && x.t >= "15:30" && x.t <= "15:55").at(-1) || null;
}

// 전 종목 목록 + 마감 스냅샷 → [{ name, ret, high_ret, amt_eok }]. 등락률은 전 종목 목록(KRX 종가)이 먼저, 목록에 없는 대금 상위만 스냅샷 값
export function closeRows(M, snap) {
  const seen = new Map();
  for (const r of [...(M?.top_amount || []), ...(M?.top_rate || [])]) if (r?.name && !seen.has(r.name)) seen.set(r.name, { name: r.name, ret: r.ret, high_ret: r.high_ret, amt_eok: r.amt_eok });
  // s(대금 순위)를 맨 먼저: 다른 줄보다 정확함
  const done = new Set();
  for (const k of ["s", "up", "up2", "nws"]) for (const [, name, rate, amt, high] of snap?.[k] || []) {
    if (!name || done.has(name) || !(amt > 0)) continue;
    done.add(name);
    const x = seen.get(name);
    if (x) x.amt_eok = amt; // 큰 값을 고르면 16시 뒤 다시 받은 목록의 장후 대금이 섞임(12-24 아주IB투자 3,361억, 마감 3,152억)
    else if (k === "s") seen.set(name, { name, ret: rate, high_ret: high ?? undefined, amt_eok: amt });
  }
  return [...seen.values()];
}

// 사람 표(leaders.js)의 특징테마 종목 중 표 어디에도 대금이 없는 것 → { 종목: 억 }. 1분시황 테마 대금이 이 값으로 빈 곳을 채움
//  반도체 대형주는 안 채움(radar.js MEGA와 같음, 12-10: 작은 반도체 묶음이 삼성전자 대금으로 늘 1위가 되는 것 막음)
const MEGA = new Set(["삼성전자", "삼성전자우", "SK하이닉스", "SK스퀘어"]);
export function themeAmts(L, rows) {
  const has = new Set([...(L?.features || []), ...(L?.highs || []), ...(L?.sectors || []).flatMap((s) => s.stocks || [])].filter((x) => x.amount != null).map((x) => x.name));
  const amt = new Map(rows.map((r) => [r.name, r.amt_eok])), out = {};
  for (const x of (L?.themes || []).flatMap((t) => t.stocks || [])) if (x.amount == null && !MEGA.has(x.name) && !has.has(x.name) && amt.get(x.name) > 0) out[x.name] = Math.round(amt.get(x.name));
  return out;
}

// 그날 사람이 직접 정한 테마(sectormap.js SECTOR_TODAY)가 맨 먼저. '개별이슈'는 묶을 테마가 아니라 null
export function dayTheme(today, name, fallback) {
  const t = today?.[name] || today?.[name.replace(/\d?우[B-C]?$/, "")];
  return t ? (/개별/.test(t) ? null : t) : fallback;
}

// 주도1, 2 번호를 대장주 대금 순서로 박음(rank). 안 박으면 화면마다 순서가 갈림: 카드 순서는 대금, 1분시황은 등락률 15% 넘은 종목 먼저(12-28 안랩, 제논)
//  12-30: 주도 종목 '합'으로 줄 세워 인터엑스(2,893억)가 주도1, 지니언스(4,781억)가 주도2로 나옴 → 대장주 한 종목의 대금으로
export function rankLeads(secs, isLead) {
  const top = (s) => Math.max(0, ...s.stocks.filter(isLead).map((x) => x.amount));
  secs.sort((a, b) => top(b) - top(a)); // 주도 종목이 없으면 모두 0이라 순서 그대로
  secs.slice(0, 2).forEach((s, i) => { const x = s.stocks.find(isLead); if (x) x.rank = i + 1; });
  return secs;
}

// 테마 이유 줄로 쓸 [특징주] 기사: 대금 큰 종목 것부터. 신규주는 '새로 상장해서' 오른 것이라 그 말이 있는 기사만(12-30 신규주 이유에 '소프트웨어株' 기사가 붙음)
export function reasonPick(g, theme, clean = (s) => s || "") {
  return g.filter((x) => x.nx?.title && /특징주/.test(x.nx.title) && clean(x.nx.title) !== x.name
    && (!/^신규/.test(theme || "") || /새내기|신규\s?상장|신규주|공모주|상장\s?(첫날|이후|후)/.test(x.nx.title)))
    .sort((a, b) => b.amount - a.amount)[0] || null;
}
