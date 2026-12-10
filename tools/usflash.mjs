// 미장노트 주요뉴스 '시간대별 브리핑'(12-11 사용자 "주요뉴스란을 이렇게 요약으로만", "어차피 사람들 원문 안 봐")
//  한국 시각 매시 첫 실행 때, 지난 브리핑 이후 모인 해외 기사 제목(번역·점수 40↑) + 우리 시세 숫자로 Claude가 '제목 한 줄 + 서너 문장'을 씀
//  market.json usflash = { list: [{ at, t: 제목, body, px: {id: 가격}, src: [{ ko, url, s }] }] } 최신순, 36시간·30개 보관
//  기사 본문은 안 읽음(제목만) → 제목·시세에 없는 숫자는 못 쓰게 함. 장 안 열리고 새 기사 3건 미만인 시간은 건너뜀
import { askJson } from "./claude.mjs";
import { usMode } from "./usbrief.mjs";

const IDS = [["ixic", "나스닥"], ["spx", "S&P500"], ["dji", "다우"], ["sox", "반도체지수"], ["nqf", "나스닥선물"], ["vix", "VIX"], ["us10y", "미국채10년(%)"], ["dxy", "달러인덱스"], ["usdkrw", "원/달러"], ["gold", "금"], ["wti", "WTI"], ["btc", "비트코인"]];
const kstHour = (t) => new Date(t + 9 * 36e5).toISOString().slice(0, 13);
const r2 = (v) => Math.round(v * 100) / 100;

export async function usFlash(prev, { items = [], us, usnews, now = Date.now() } = {}) {
  const list = (prev?.list || []).filter((x) => now - x.at < 36 * 36e5);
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
    "body: 3~4문장, 230자 이내, 기사체 평서문(~했다, ~다). 첫 문장에 가장 중요한 사실, 그다음 관련 시세 숫자, 마지막에 다른 자산이나 다른 소식 하나.",
    "숫자는 입력에 있는 것만 쓰고, 제목에 없는 원인·전망·세부 수치를 지어내지 마라. 기사 제목은 그대로 베끼지 말고 사실만 풀어서 써라. post 모드에서 지수는 '마감' 기준으로 말하라.",
    "가운뎃점(·) 금지. 매수, 매도, 추천, 유망, 주목 같은 투자 권유 표현 금지. 이모지 금지.",
    "use: body에 반영한 news의 i 번호 배열(최대 4개).",
    '답은 JSON 하나만: {"t":"...","body":"...","use":[0,2]}',
  ].join("\n");
  const r = await askJson("미장 브리핑", sys, JSON.stringify(F), 1500);
  const t = String(r?.t || "").replace(/·/g, ", ").trim(), body = String(r?.body || "").replace(/·/g, ", ").replace(/\s+/g, " ").trim();
  if (t.length < 4 || body.length < 40) return prev || null;
  const src = (Array.isArray(r.use) ? r.use : []).map((i) => news[i]).filter(Boolean).slice(0, 4).map((x) => ({ ko: x.ko, url: x.url, s: x.src }));
  return { list: [{ at: now, t: t.slice(0, 40), body: body.slice(0, 320), mode, px, src }, ...list].slice(0, 30) };
}
