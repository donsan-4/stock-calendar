// 미장노트 주요뉴스 '시간대별 브리핑'(12-11 사용자 "주요뉴스란을 이렇게 요약으로만", "어차피 사람들 원문 안 봐")
//  한국 시각 매시 첫 실행 때, 지난 브리핑 이후 모인 해외 기사 제목(번역·점수 40↑) + 우리 시세 숫자로 Claude가 '제목 한 줄 + 서너 문장'을 씀
//  market.json usflash = { list: [{ at, t: 제목, body, px: {id: 가격}, src: [{ ko, url, s }] }] } 최신순, 36시간·30개 보관
//  기사 본문은 안 읽음(제목만) → 제목·시세에 없는 숫자는 못 쓰게 함. 장 안 열리고 새 기사 3건 미만인 시간은 건너뜀
import { askJson } from "./claude.mjs";
import { usMode } from "./usbrief.mjs";

const IDS = [["ixic", "나스닥"], ["spx", "S&P500"], ["dji", "다우"], ["sox", "반도체지수"], ["nqf", "나스닥선물"], ["vix", "VIX"], ["us10y", "미국채10년(%)"], ["dxy", "달러인덱스"], ["usdkrw", "원/달러"], ["gold", "금"], ["wti", "WTI"], ["btc", "비트코인"]];
const kstHour = (t) => new Date(t + 9 * 36e5).toISOString().slice(0, 13);
const r2 = (v) => Math.round(v * 100) / 100;
// 말투(12-11 사용자 "너무 딱딱하다, 누가 누구한테 브리핑해 주는 느낌으로"): 기사체 대신 말로 짚어 주는 존댓말. 사용자 스레드 시황글 말투가 기준
const TONE = "말투: 진행자가 듣는 사람에게 말로 짚어 주는 브리핑이다. 존댓말 입말로 쓰고 어미를 섞어라(~습니다, ~네요, ~거죠, ~는데요, ~있구요). 기사체(~했다, ~다)와 보고서 말투 금지. 문장은 짧게, 숫자는 꾸밈 없이. 예: '나스닥이 3% 넘게 빠졌습니다. 앤트로픽이 쓰기로 한 데이터센터가 돈을 못 구했다는 거죠. 금리도 짐이었네요.' 과장, 감탄사, 물음표 남발, '여러분' 같은 호칭은 쓰지 마라.";

// 기사체로 이미 쌓인 브리핑(tn 없음)을 새 말투로 한 번에 다시 씀. 사실·숫자는 그대로, 말투만
async function retone(list) {
  const old = list.filter((x) => !x.tn);
  if (!old.length) return list;
  const sys = [
    "너는 한국 개인투자자용 미국 증시 앱 '돈산 미장노트'의 속보 브리핑 담당이다. 이미 쓴 브리핑 본문(body)들의 말투만 바꿔 다시 쓴다.",
    "사실, 숫자, 순서는 그대로 두고 새 사실을 보태거나 빼지 마라. 길이는 원문과 비슷하게, 250자 이내.",
    TONE,
    "가운뎃점(·) 금지. 매수, 매도, 추천, 유망, 주목 같은 투자 권유 표현 금지. 이모지 금지.",
    '답은 JSON 하나만: {"list":[{"i":0,"body":"..."}]}',
  ].join("\n");
  const r = await askJson("미장 브리핑 말투", sys, JSON.stringify({ list: old.map((x, i) => ({ i, t: x.t, body: x.body })) }), 6000);
  let n = 0;
  for (const x of Array.isArray(r?.list) ? r.list : []) {
    const o = old[x?.i], body = String(x?.body || "").replace(/·/g, ", ").replace(/\s+/g, " ").trim();
    if (o && !o.tn && body.length >= 30) { o.body = body.slice(0, 320); o.tn = 1; n++; }
  }
  console.log(`[미장 브리핑] 말투 다시 쓰기 ${n}/${old.length}건`);
  return n ? list : null;
}

// 처음 켰을 때 한 건뿐이라 비어 보임(12-11 사용자 "너무 비어 있는데?") → 지난 14시간을 한 번만 거슬러 채움
//  자료: usnews.hist(영어 제목 [t, 티커, 제목]) + 나스닥·S&P 1시간봉(그 시각까지의 당일 등락률). 번역·점수가 없는 제목이라 홍보성은 Claude가 거름
async function backfill(list, { usnews, chart, now }) {
  const oldest = list.length ? Math.min(...list.map((x) => x.at)) : now;
  const H = 36e5, top = Math.floor(oldest / H) * H; // 가장 오래된 브리핑이 쓰인 시각의 정시 = 그 브리핑이 다룬 시간대의 끝
  const hourPct = async (sym) => {
    try { const r = await chart(sym, "5d", "60m"), ts = r.timestamp || [], c = r.indicators?.quote?.[0]?.close || [], dayOf = (t) => new Date((t - 5 * 3600) * 1000).toISOString().slice(0, 10);
      const rows = ts.map((t, i) => ({ t: t * 1000, c: c[i], d: dayOf(t) })).filter((x) => x.c != null), lastOf = {};
      for (const x of rows) lastOf[x.d] = x.c;
      const days = Object.keys(lastOf).sort();
      return (end) => { const b = rows.filter((x) => x.t < end && end - x.t <= 2 * H).pop(); if (!b) return null; const pd = days[days.indexOf(b.d) - 1]; return pd ? r2((b.c / lastOf[pd] - 1) * 100) : null; };
    } catch { return () => null; }
  };
  const [nq, sp] = [await hourPct("^IXIC"), await hourPct("^GSPC")];
  const buckets = [];
  for (let end = top; end > now - 14 * H && buckets.length < 7; end -= H) {
    const seen = new Set(), titles = (usnews?.hist || []).filter((x) => x[0] >= end - H && x[0] < end && x[2] && !seen.has(x[2]) && seen.add(x[2])).slice(0, 25).map((x) => x[2]);
    if (titles.length < 3) continue;
    const k = new Date(end - H + 9 * H);
    buckets.push({ i: buckets.length, end, kst: `${k.getUTCMonth() + 1}.${k.getUTCDate()} ${k.getUTCHours()}시대`, nasdaqDayPct: nq(end), spxDayPct: sp(end), titles });
  }
  console.log(`[미장 브리핑] 채울 시간대 ${buckets.length}개: ${buckets.map((b) => `${b.kst}(${b.titles.length}건, 나스닥 ${b.nasdaqDayPct})`).join(", ")}`);
  if (!buckets.length) return [];
  const sys = [
    "너는 한국 개인투자자용 미국 증시 앱 '돈산 미장노트'의 속보 브리핑 담당이다. 지난 밤 시간대별로 미국 시장에서 무슨 일이 있었는지 시간대마다 브리핑 하나씩 쓴다.",
    "입력 buckets: 시간대(kst, 한국 시각)마다 그 시간에 나온 미국 기사 영어 제목들과 그 시각까지의 나스닥·S&P500 당일 등락률(nasdaqDayPct, spxDayPct, 없으면 null).",
    "시장 전체, 금리, 연준, 지표, 대형주, 섹터에 영향 있는 소식만 골라라. 종목 추천, 전망, 'Prediction', '살 만한 주식' 같은 홍보성 제목은 무시. 쓸 소식이 없는 시간대는 건너뛰어라.",
    "t: 가장 중요한 한 가지를 담은 제목, 26자 이내, 명사형으로 끝냄. 시간대끼리 같은 제목 반복 금지.",
    "body: 2~3문장, 200자 이내. 숫자는 입력(제목과 등락률)에 있는 것만. 제목에 없는 원인, 전망, 세부 수치를 지어내지 마라. 제목을 그대로 베끼지 말고 사실만 풀어 써라.",
    TONE,
    "가운뎃점(·) 금지. 매수, 매도, 추천, 유망, 주목 같은 투자 권유 표현 금지. 이모지 금지.",
    '답은 JSON 하나만: {"list":[{"i":0,"t":"...","body":"..."}]}',
  ].join("\n");
  const r = await askJson("미장 브리핑 채우기", sys, JSON.stringify({ buckets: buckets.map(({ end, ...b }) => b) }), 4000);
  const out = [];
  for (const x of Array.isArray(r?.list) ? r.list : []) {
    const b = buckets[x?.i], t = String(x?.t || "").replace(/·/g, ", ").trim(), body = String(x?.body || "").replace(/·/g, ", ").replace(/\s+/g, " ").trim();
    if (b && t.length >= 4 && body.length >= 30 && !out.some((o) => o.at === b.end + 60e3)) out.push({ at: b.end + 60e3, t: t.slice(0, 40), body: body.slice(0, 300), bf: 1, tn: 1, src: [] });
  }
  return out;
}

export async function usFlash(prev, { items = [], us, usnews, chart, now = Date.now() } = {}) {
  let list = (prev?.list || []).filter((x) => now - x.at < 36 * 36e5);
  if (!prev?.bf && list.length && list.length < 5 && chart && process.env.ANTHROPIC_API_KEY) {
    let add = [];
    try { add = await backfill(list, { usnews, chart, now }); } catch (e) { console.warn(`[미장 브리핑] 거슬러 채우기 실패: ${e.message}`); return prev; } // 실패하면 다음 실행 때 다시
    console.log(`[미장 브리핑] 지난 시간대 ${add.length}건 채움`);
    if (!add.length) return prev; // 못 썼으면 다음 실행 때 다시
    list = [...list, ...add].sort((a, b) => b.at - a.at).slice(0, 30);
    return { bf: 1, list };
  }
  if (list.some((x) => !x.tn) && process.env.ANTHROPIC_API_KEY && now - (prev?.rt || 0) > 20 * 60e3) { // 실패하면 20분 뒤 다시
    let done = null;
    try { done = await retone(list); } catch (e) { console.warn(`[미장 브리핑] 말투 다시 쓰기 실패: ${e.message}`); }
    return { ...prev, list, ...(done ? {} : { rt: now }) };
  }
  const last = list[0];
  if (last && kstHour(last.at) === kstHour(now)) return prev;
  if (!process.env.ANTHROPIC_API_KEY) return prev || null;
  const since = Math.max(last?.at || 0, now - 3 * 36e5);
  const used = new Set(list.slice(0, 6).flatMap((x) => (x.src || []).map((s) => s.url)));
  const news = (usnews?.list || []).filter((x) => x.ko && x.s != null && x.s >= 40 && x.t > since && !used.has(x.url)).sort((a, b) => b.s - a.s).slice(0, 10);
  const mode = usMode(now);
  if (mode === "post" && news.length < 3) return prev || null; // 장 닫혀 있고 새 소식도 없으면 이 시간은 건너뜀
  const px = {}, ix = [];
  for (const [id, n] of IDS) {
    const it = items.find((x) => x.id === id && x.price != null);
    if (!it) continue;
    px[id] = it.price;
    const was = last?.px?.[id];
    ix.push({ n, p: it.price, dayPct: it.pct, ...(was ? { sinceLastPct: r2((it.price / was - 1) * 100) } : {}) });
  }
  const V = mode === "live" && us?.live?.at && now - us.live.at < 25 * 60e3 ? us.live : us || {};
  const F = {
    mode, kstNow: new Date(now + 9 * 36e5).toISOString().slice(0, 16).replace("T", " "),
    hoursSinceLast: last ? r2((now - last.at) / 36e5) : null, lastTitle: last?.t || "",
    ix, sec: [...(V.sec || []), ...(V.wk || [])].map((x) => ({ n: x.n, pct: x.pct })),
    stk: mode === "pre" ? [] : (V.stk || []).slice(0, 4).map((x) => ({ s: x.s, n: x.n, pct: x.pct })),
    news: news.map((x, i) => ({ i, t: x.ko, en: x.en, k: x.k || "", src: x.src, brk: x.b ? 1 : 0 })),
  };
  const sys = [
    "너는 한국 개인투자자용 미국 증시 앱 '돈산 미장노트'의 속보 브리핑 담당이다. 지난 브리핑 이후 한 시간 남짓 동안 미국 시장에서 일어난 일을 브리핑 하나로 쓴다.",
    "입력: ix(지수·자산. dayPct=오늘 등락률, sinceLastPct=지난 브리핑 이후 변화), sec(섹터 등락률), stk(특징 종목), news(이 시간에 나온 해외 기사 제목 번역). mode는 pre(장 시작 전), live(정규장 중), post(장 마감 뒤).",
    "t: 가장 중요한 한 가지를 담은 제목, 26자 이내, 명사형으로 끝냄(예: '나스닥 3% 하락, 반도체 급락'). lastTitle과 같은 말 반복 금지.",
    "body: 3~4문장, 230자 이내. 첫 문장에 가장 중요한 사실, 그다음 관련 시세 숫자, 마지막에 다른 자산이나 다른 소식 하나.",
    "숫자는 입력에 있는 것만 쓰고, 제목에 없는 원인·전망·세부 수치를 지어내지 마라. 기사 제목은 그대로 베끼지 말고 사실만 풀어서 써라. post 모드에서 지수는 '마감' 기준으로 말하라.",
    "가운뎃점(·) 금지. 매수, 매도, 추천, 유망, 주목 같은 투자 권유 표현 금지. 이모지 금지.",
    TONE,
    "use: body에 반영한 news의 i 번호 배열(최대 4개).",
    '답은 JSON 하나만: {"t":"...","body":"...","use":[0,2]}',
  ].join("\n");
  const r = await askJson("미장 브리핑", sys, JSON.stringify(F), 1500);
  const t = String(r?.t || "").replace(/·/g, ", ").trim(), body = String(r?.body || "").replace(/·/g, ", ").replace(/\s+/g, " ").trim();
  if (t.length < 4 || body.length < 40) return prev || null;
  const src = (Array.isArray(r.use) ? r.use : []).map((i) => news[i]).filter(Boolean).slice(0, 4).map((x) => ({ ko: x.ko, url: x.url, s: x.src }));
  return { ...(prev?.bf ? { bf: 1 } : {}), list: [{ at: now, t: t.slice(0, 40), body: body.slice(0, 320), mode, px, src, tn: 1 }, ...list].slice(0, 30) };
}
