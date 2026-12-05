/* 테마 뉴스 관심도 지표 계산 (trend.html 과 홈 화면 '뉴스 급증' 칩이 같이 씀)
 * stats(키워드, 지금 ms) → { k, last24, prev24, base, baseLbl, dod, diff, ratio, series } */
(() => {
  "use strict";
  const HOUR = 3600e3, DAY = 24 * HOUR, KST = 9 * HOUR;
  const kstHour = (t) => new Date(t + KST).toISOString().slice(0, 13);
  const kstDate = (t) => new Date(t + KST).toISOString().slice(0, 10);
  const DOD_MIN = 5;
  const isWeekend = (ds) => { const w = new Date(ds + "T00:00:00Z").getUTCDay(); return w === 0 || w === 6; };

  // 키워드 하나의 지표 계산
  function stats(k, now) {
    const h = k.hours || {}, d = k.days || {};
    const sumHours = (from, to) => { let s = 0, n = 0; for (let t = from; t < to; t += HOUR) { const v = h[kstHour(t)]; if (v != null) { s += v; n++; } } return { s, n }; };
    const cur = Math.floor(now / HOUR) * HOUR + HOUR; // 지금 시각이 든 칸까지 포함
    const a = sumHours(cur - DAY, cur), b = sumHours(cur - 2 * DAY, cur - DAY);
    const last24 = a.n >= 12 ? a.s : null;
    const prev24 = b.n >= 20 ? b.s : null;
    const today = kstDate(now);
    // 평소: 평일·주말을 따로 평균(평일은 오늘 전 최근 평일 7일, 주말은 최근 주말 4일)낸 뒤,
    // 최근 24시간 창이 평일·주말에 걸친 시간 비율대로 섞어 '이 24시간에 평소라면 나왔을 기사 수'를 만든다.
    // (토요일 새벽의 24시간은 대부분 금요일이라 평일 기준, 월요일 아침은 대부분 일요일이라 주말 기준이 된다)
    const avgOf = (weekend, n, min) => {
      const v = Object.keys(d).filter((x) => x < today && isWeekend(x) === weekend).sort().slice(-n).map((x) => d[x]);
      return v.length >= min ? v.reduce((x, y) => x + y, 0) / v.length : null;
    };
    const wkAvg = avgOf(false, 7, 3), weAvg = avgOf(true, 4, 2);
    let wkHours = 0;
    for (let t = cur - DAY; t < cur; t += HOUR) if (!isWeekend(kstDate(t))) wkHours++;
    const weHours = 24 - wkHours;
    let base = null;
    if (wkAvg != null && (weHours === 0 || weAvg != null)) base = (wkAvg * wkHours + (weAvg ?? 0) * weHours) / 24;
    else if (wkHours === 0 && weAvg != null) base = weAvg;
    const baseLbl = weHours > wkHours ? "주말 평균" : wkHours === 24 ? "평일 평균" : "평소";
    const series = [];
    for (let i = 29; i >= 0; i--) { const ds = kstDate(now - i * DAY); series.push({ d: ds, n: d[ds] ?? null, today: i === 0 }); }
    return {
      k, last24, prev24, base, baseLbl,
      dod: last24 != null && prev24 >= DOD_MIN ? (last24 - prev24) / prev24 : null,
      diff: last24 != null && prev24 != null && prev24 < DOD_MIN ? last24 - prev24 : null, // 전날이 너무 적으면 %가 과장돼서 건수 차이로
      ratio: last24 != null && base != null ? last24 / Math.max(base, 3) : null, // 평소가 3건 미만이면 3건으로 보고 나눔(배수 과장 방지)
      series,
    };
  }

  window.TrendStats = { stats, HOT_RATIO: 1.5, HOT_MIN: 10 };
})();
