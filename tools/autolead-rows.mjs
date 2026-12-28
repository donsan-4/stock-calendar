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

// 그날 사람이 직접 정한 테마(sectormap.js SECTOR_TODAY)가 맨 먼저. '개별이슈'는 묶을 테마가 아니라 null
export function dayTheme(today, name, fallback) {
  const t = today?.[name] || today?.[name.replace(/\d?우[B-C]?$/, "")];
  return t ? (/개별/.test(t) ? null : t) : fallback;
}

// 주도1, 2 번호를 대금 순서로 박음(rank). 안 박으면 화면마다 순서가 갈림: 카드 순서는 대금, 1분시황은 등락률 15% 넘은 종목 먼저(12-28 안랩, 제논)
export function rankLeads(secs, isLead) {
  secs.slice(0, 2).forEach((s, i) => { const x = s.stocks.find(isLead); if (x) x.rank = i + 1; });
  return secs;
}
