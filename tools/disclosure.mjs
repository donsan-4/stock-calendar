// 주요 공시 알리미: 금융감독원 DART 오픈API에서 새 공시를 받아, 주가에 영향이 큰 유형만 골라 disclosure.json 으로 저장합니다.
// GitHub Actions(.github/workflows/disclosure.yml)가 장 시간엔 약 1분마다 실행해 disclosure-data 브랜치에 올립니다.
//
// 고르는 기준 (RULES 배열)
//  · 코스피·코스닥 상장사 공시만 (코넥스·비상장 제외). [기재정정]·[첨부정정] 같은 정정 공시는 뺍니다.
//  · 유형: 수주(단일판매·공급계약), 실적(잠정실적·손익 30% 변동), 무상증자, 자사주 취득·소각, 공개매수, 경영사항(임상·기술이전 등)
//          / 유상증자, CB·BW·EB, 감자, 자사주 처분, 계약 해지, 거래정지·관리종목·상장폐지·횡령 등
//  · 수주 공시는 원문을 받아 계약금액·최근 매출액·매출액 대비(%)·계약 상대를 뽑습니다(돈의 크기로 강도 판단).
// 공시 제목·회사명·숫자 같은 사실만 저장하고, 원문은 DART 링크로 보냅니다.
//
// 사용법: DART_API_KEY=... node disclosure.mjs <출력 disclosure.json> [이전 disclosure.json]
//         node disclosure.mjs --demo <출력>   (키 없이 화면 확인용 예시)
import { readFile, writeFile } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { naverLatest } from "./tgnews.mjs";

const KEY = process.env.DART_API_KEY;
const API = "https://opendart.fss.or.kr/api";
const KEEP_DAYS = 10;
const KST = 9 * 3600e3;

// cat: 화면 분류 / tone: up(호재성)·down(악재성)·flat(방향은 내용 따라)
export const RULES = [
  // 거래소 시장경보(2026-12-03 사용자: 갑자기 지정되면 단타에 치명적 → 빠르게 알림). DART '거래소공시'로 들어오는 시장조치
  { re: /투자위험종목.*해제|투자경고종목.*해제|투자주의환기종목.*해제|단기과열.*해제/, cat: "시장경보", tone: "flat", warn: "해제" },
  { re: /투자위험종목/, cat: "시장경보", tone: "down", warn: "투자위험" },
  { re: /투자경고종목/, cat: "시장경보", tone: "down", warn: "투자경고" },
  { re: /단기과열/, cat: "시장경보", tone: "down", warn: "단기과열" },
  { re: /투자주의환기종목|투자주의종목/, cat: "시장경보", tone: "down", warn: "투자주의" },
  { re: /단일판매.?공급계약해지/, cat: "계약해지", tone: "down" },
  { re: /단일판매.?공급계약체결/, cat: "수주", tone: "up", detail: "contract" },
  { re: /영업\(잠정\)실적|매출액또는손익구조|손익구조.*변동/, cat: "실적", tone: "flat" },
  // 유무상증자결정은 '무상증자결정'을 글자로 품고 있어 먼저 검사(12-20 시험: 유무상증자가 무상증자·호재로 잡히던 것)
  { re: /유무상증자결정/, cat: "유상증자", tone: "down" },
  { re: /무상증자결정/, cat: "무상증자", tone: "up" },
  { re: /유상증자결정/, cat: "유상증자", tone: "down" },
  { re: /전환사채권발행결정|신주인수권부사채권발행결정|교환사채권발행결정/, cat: "CB·BW", tone: "down" },
  { re: /감자결정/, cat: "감자", tone: "down" },
  { re: /자기주식취득결정|자기주식취득신탁계약체결결정|주식소각결정/, cat: "자사주", tone: "up" },
  { re: /자기주식처분결정/, cat: "자사주처분", tone: "down" },
  { re: /공개매수/, cat: "공개매수", tone: "up" },
  { re: /최대주주변경|경영권변경등에관한계약/, cat: "최대주주변경", tone: "flat" },
  { re: /경영권분쟁소송/, cat: "경영권분쟁", tone: "flat" },
  { re: /투자판단관련주요경영사항/, cat: "경영사항", tone: "flat" },
  { re: /관리종목지정|상장적격성|상장폐지|불성실공시법인|회생절차|파산|횡령|배임|감사의견|해산사유/, cat: "거래정지·위험", tone: "down" },
];
const SKIP = /^\[(기재정정|첨부정정|첨부추가|변경등록|연장결정)\]/;

export function classify(title) {
  const t = String(title || "").replace(/\s+/g, "");
  if (SKIP.test(t)) return null;
  // '…해제'는 경계 신호가 아님. '주권매매거래정지(무상증자·단일판매공급계약 등)'는 중요 공시 때문에 잠깐 멈춘 것이라
  // 원래 공시(무상증자결정·공급계약)로 이미 잡히므로 제외. 위험 사유(상장적격성·횡령 등)가 붙은 정지만 아래 규칙으로 잡힘
  if (/해제/.test(t) && /거래정지|관리종목/.test(t) && !/투자경고|투자위험|단기과열/.test(t)) return null;
  if (/매매거래정지/.test(t) && !/상장적격성|불성실|회생|파산|감사의견|횡령|배임|상장폐지|관리종목|투자경고|투자위험|단기과열/.test(t)) return null;
  if (/증권발행결과|권리락|발행가액확정|유동성공급계약/.test(t)) return null; // 결정 공시에서 이미 잡힘 / 절차 공시
  for (const r of RULES) if (r.re.test(t)) return r;
  return null;
}

const ymd = (t) => new Date(t + KST).toISOString().slice(0, 10).replace(/-/g, "");

async function getJSON(path, params) {
  const u = new URL(`${API}/${path}`);
  u.searchParams.set("crtfc_key", KEY);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const res = await fetch(u, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${path} HTTP ${res.status}`);
  return res.json();
}

// 오늘(한국 시간) 공시 중 아직 안 본 것만 받음
//  12-10 고침: 예전엔 "지난번 본 접수번호(lastNo)까지 내려가면 멈춤"이었는데, 접수번호는 계열이 섞임
//  (거래소 시장안내 …90xxxx, 회사 거래소 공시 …80xxxx, 금감원 보고서 …00xxxx) → 아침에 90 계열이 한 번 들어오면
//  그날 낮에 들어온 80 계열(단일판매·공급계약 수주 등)이 전부 lastNo보다 작아 보여 통째로 빠졌음(12-03~12-09 장중 수주 0건)
//  → 본 번호 목록(seen)을 두고, DART가 주는 전체 건수(total_count)와 본 건수 차이만큼 새 공시를 찾을 때까지 넘김
//    (새 게 없으면 1번 호출로 끝, 순서와 상관없음)
async function fetchNew(lastNo, now, seen) {
  const out = [];
  const today = ymd(now);
  const bgn = lastNo && lastNo.slice(0, 8) < today ? lastNo.slice(0, 8) : today;
  const have = [...seen].filter((n) => n.slice(0, 8) >= bgn).length;
  let need = Infinity;
  for (let page = 1; page <= 30; page++) {
    const j = await getJSON("list.json", { bgn_de: bgn, end_de: today, page_no: page, page_count: 100, sort: "date", sort_mth: "desc" });
    if (j.status === "013") break; // 조회된 데이터 없음
    if (j.status !== "000") throw new Error(`list.json status ${j.status} ${j.message}`);
    if (page === 1) need = (+j.total_count || 0) - have;
    for (const it of j.list || []) if (!seen.has(it.rcept_no)) out.push(it);
    if (out.length >= need || page >= (j.total_page || 1)) break;
  }
  return out;
}

// --- 수주 공시 원문(zip 안의 XML)에서 숫자 뽑기 ---
function unzipFirst(buf) {
  // DART zip은 로컬 헤더에 압축 크기를 0으로 두고 뒤(data descriptor)에 적는 경우가 있어
  // 로컬 헤더만 읽으면 빈 데이터를 풀다 'unexpected end of file'로 실패함(2026-12-03 확인) → 끝의 중앙 디렉터리에서 크기를 읽음
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("zip 끝 정보 없음");
  const n = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = [];
  for (let k = 0; k < n && buf.readUInt32LE(p) === 0x02014b50; k++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString();
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const data = buf.slice(start, start + csize);
    files.push({ name, data: method === 8 ? inflateRawSync(data) : data });
    p += 46 + nlen + xlen + clen;
  }
  return files;
}
function decodeXml(b) {
  const head = b.slice(0, 200).toString("latin1");
  const enc = /encoding="([^"]+)"/i.exec(head)?.[1]?.toLowerCase() || "utf-8";
  try { return new TextDecoder(enc.includes("euc") ? "euc-kr" : enc).decode(b); } catch { return b.toString("utf8"); }
}
// 12-20 단위 시험에서 찾음: 값을 못 찾으면(null) Number("") = 0 이 돼서 금액·매출 대비가 0으로 채워졌음
//  → '금액 못 찾음' 재시도가 안 돌고, 매출 대비 0%로 텔방·공시 페이지에서 숨겨짐. 못 찾으면 null 로 둠
const toNum = (s) => { if (s == null) return null; const c = String(s).replace(/[^\d.-]/g, ""); if (!c) return null; const n = Number(c); return Number.isFinite(n) ? n : null; };

export function parseContract(text) {
  // 표를 글자로 펼친 뒤 '항목 값' 순서로 찾음
  const t = text.replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
  const after = (label, re) => { const m = new RegExp(label + "[^0-9가-힣A-Za-z]{0,40}" + re).exec(t); return m ? m[1] : null; };
  const amt = toNum(after("계약금액\\s*(?:총액)?\\s*\\(원\\)", "([\\d,]{4,})") ?? after("확정\\s*계약금액", "([\\d,]{4,})") ?? after("계약금액", "([\\d,]{4,})"));
  const sales = toNum(after("최근\\s*매출액\\s*\\(원\\)", "([\\d,]{4,})") ?? after("최근\\s*매출액", "([\\d,]{4,})"));
  let ratio = toNum(after("매출액\\s*대비\\s*\\(%\\)", "([\\d.,]+)") ?? after("매출액\\s*대비", "([\\d.,]+)"));
  if (ratio == null && amt && sales) ratio = Math.round((amt / sales) * 1000) / 10;
  const pm = /계약\s*상대(?:방)?\s*([^\s].{0,60}?)\s*(?:-\s*)?(?:최근\s*매출액|회사와의\s*관계|판매ㆍ공급지역|계약기간|$)/.exec(t);
  const party = pm ? pm[1].replace(/^[-:\s]+/, "").trim().slice(0, 50) : null;
  const what = /체결계약명\s*(.{1,60}?)\s*(?:2\.|계약내역|$)/.exec(t)?.[1]?.trim() || /판매ㆍ공급계약\s*내용\s*(.{1,60}?)\s*(?:2\.|계약내역|$)/.exec(t)?.[1]?.trim() || null;
  return { amt, sales, ratio, party, what };
}

async function contractDetail(rcept_no) {
  const u = new URL(`${API}/document.xml`);
  u.searchParams.set("crtfc_key", KEY);
  u.searchParams.set("rcept_no", rcept_no);
  const res = await fetch(u, { signal: AbortSignal.timeout(30000) });
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.readUInt32LE(0) !== 0x04034b50) throw new Error("document.xml: zip 아님 " + buf.slice(0, 300).toString());
  const files = unzipFirst(buf);
  const main = files.sort((a, b) => b.data.length - a.data.length)[0];
  return parseContract(decodeXml(main.data));
}

const MARKET = { Y: "코스피", K: "코스닥" };
// 처음 15번(약 15분)은 매번, 그 뒤엔 5분마다 공시 후 12시간까지 다시 읽음.
// 15번 넘으면 nodetail 표시 → 텔레그램엔 안 보내고, 화면은 나중에라도 채움
// (2026-12-03 17:03 비츠로넥스텍: 15분 안에 원문이 안 올라와 매출 대비가 끝내 빈칸)
const DETAIL_TRIES = 15, DETAIL_LATE_GAP = 5 * 60e3, DETAIL_MAX_AGE = 12 * 3600e3;
const needsDetail = (x, now = Date.now()) => x.cat === "수주" && x.amt == null && x.ratio == null
  && now - Date.parse(x.seen) < DETAIL_MAX_AGE && (!x.nodetail || !x.lastTry || now - x.lastTry >= DETAIL_LATE_GAP);
async function fillContract(x) {
  try {
    const d = await contractDetail(x.no);
    if (d.amt == null && d.ratio == null) throw new Error("금액 못 찾음");
    Object.assign(x, d); delete x.tries; delete x.lastTry; delete x.nodetail;
  } catch (e) {
    x.tries = (x.tries || 0) + 1; x.lastTry = Date.now();
    if (x.tries >= DETAIL_TRIES) x.nodetail = true;
    const st = e.message.match(/<status>(\d+)<\/status>\s*<message>([^<]*)/);
    console.log("원문 읽기 실패", x.no, x.tries, st ? `status ${st[1]} ${st[2]}` : e.message.slice(0, 80));
  }
}

// --- 돈산 텔레그램 채널로 보내기 (TELEGRAM_BOT_TOKEN·TELEGRAM_CHAT 이 있을 때만) ---
// 보내는 것: 아래 TG_SEND 에 적힌 것만(나머지는 공시 페이지에만), 잡주(아래 junkReason)는 빼고, 하루 최대 TG_DAILY_MAX 건. 종목 추천 표현 없이 사실만.
const TG_DAILY_MAX = 20;
const TG_RATIO_MIN = 10, TG_AMT_MIN = 100e8, TG_AMT_BIG = 5000e8; // 수주: 매출 대비 10%↑ 이면서 100억↑, 또는 비율과 상관없이 5,000억↑
const TG_SITE = "https://donsan.kr/disclosure.html?ref=telegram";
const h = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const eok = (n) => { const e = n / 1e8; return e >= 10000 ? `${(e / 10000).toFixed(1)}조` : `${Math.round(e).toLocaleString("ko-KR")}억`; };
// ── 텔방에 보낼 공시 ── (12-23 사용자 "이딴게 주요공시냐", "잘 필터해라 짜치는거 하지말고")
// 빼는 목록 대신 보낼 것만 적음. 여기 없는 유형은 공시 페이지에만 보임(CB·BW, 자사주 취득·처분, 잠정실적, 담보계약, 뒷서류 등).
//  "yes" = 보냄(잡주 거르기만) / "big" = 평소 대금이 큰 종목(BIG_TV_MIN 억↑)만 / null = 안 보냄
export const TG_SEND = {
  시장경보: (x) => (x.warn === "투자주의" ? null : "yes"), // 투자주의는 하루 몇십 개라 공시 페이지에만(12-07)
  수주: (x) => {
    if (x.amt == null) return null; // 원문 금액이 채워지면 그때 다시 봄(끝내 못 읽으면 안 보냄)
    if (/정비사업|재건축|재개발|조합/.test(x.party || "")) return null; // 아파트 도급(12-21 사용자, 뉴스 쪽 PR 775와 같은 기준)
    if (x.amt >= TG_AMT_BIG) return "yes";
    return x.amt >= TG_AMT_MIN && (x.ratio == null || x.ratio >= TG_RATIO_MIN) ? "yes" : null;
  },
  공개매수: (x, t) => (/공개매수신고서/.test(t) ? "yes" : null), // 설명서·결과보고서는 뒷서류
  무상증자: () => "yes",
  // '투자판단관련주요경영사항'은 제목에 알맹이(기술수출·허가·마일스톤 등)가 적힌 것만. 제목뿐인 것과 임상 계획 신청은 안 보냄
  경영사항: (x, t) => (/기술수출|기술이전|라이선스|품목허가|판매승인|승인권고|허가승인|신약승인|마일스톤|기한이익의?상실/.test(t) && !/계획승인|승인신청|허가신청/.test(t) ? "yes" : null),
  최대주주변경: (x, t) => (/담보|소유주식변동신고서/.test(t) ? null : "yes"),
  자사주: (x, t) => (/소각/.test(t) ? "big" : null),
  유상증자: () => "big",
  감자: () => "big",
  계약해지: () => "big",
  경영권분쟁: () => "big",
  "거래정지·위험": () => "big",
};
export function tgLevel(x) {
  if (x.sub) return null;
  return TG_SEND[x.cat]?.(x, String(x.title || "").replace(/\s+/g, "")) ?? null;
}
export const tgWorthy = (x) => tgLevel(x) != null;
export function tgText(x) {
  const lines = [`${x.cat === "시장경보" ? "⚠️ " : ""}<b>[${h(x.cat === "시장경보" ? x.warn || x.cat : x.cat)}] ${h(x.corp)}</b>${x.mkt ? ` <i>${h(x.mkt)}</i>` : ""}`, h(x.title.replace(/^주요사항보고서/, ""))];
  if (x.cat === "수주") {
    const bits = [];
    if (x.amt != null) bits.push(`계약 ${eok(x.amt)}`);
    if (x.ratio != null) bits.push(`매출 대비 ${x.ratio.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}%`);
    if (bits.length) lines.push(bits.join(" · "));
    if (x.party) lines.push(`상대: ${h(x.party)}`);
  }
  lines.push(x.url ? `<a href="${h(x.url)}">관련 기사</a> · <a href="${TG_SITE}">돈산 주요공시</a>` : `<a href="https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${x.no}">공시 원문</a> · <a href="${TG_SITE}">돈산 주요공시</a>`);
  return lines.join("\n");
}

// ── 잡주 거르기(12-09 사용자 "에쎈테크 상장폐지우려, 더코디 이런 이상한 잡주들 텔레에 공시 안가게") ──
// 텔레방에만 적용, 공시 페이지엔 그대로 다 보임. 기준 = 돈(최근 20거래일 평균 거래대금, 네이버 일봉)
//  1. 거래정지·위험(상장적격성·상폐·불성실공시·관리종목·회생·횡령 등) 공시: 평균 거래대금 RISK_TV_MIN 억 이상인 종목만
//  2. 최근 10일 안에 거래정지·위험 공시가 나온 회사는 다른 공시(수주·경보 등)도 같은 기준(RISK_TV_MIN)
//  3. 유상증자·주식소각 등 TG_SEND 에서 "big"인 유형: 평균 거래대금 BIG_TV_MIN 억 이상만(시세 없으면 안 보냄)
//  4. 나머지 공시: 평균 거래대금 JUNK_TV_MIN 억 미만이거나 주가 JUNK_PRICE_MIN 원 미만(동전주)이면 안 보냄
//  시세를 못 받으면: 1·2·3은 안 보냄, 4는 보냄(좋은 공시를 놓치지 않게)
const RISK_TV_MIN = 300, BIG_TV_MIN = 300, JUNK_TV_MIN = 30, JUNK_PRICE_MIN = 1000;
const liqCache = new Map();
export async function liquidity(code) {
  if (!/^[0-9A-Z]{6}$/.test(code || "")) return null;
  if (liqCache.has(code)) return liqCache.get(code);
  let out = null;
  try {
    const res = await fetch(`https://fchart.stock.naver.com/sise.nhn?symbol=${code}&timeframe=day&count=20&requestType=0`, { signal: AbortSignal.timeout(10000) });
    const rows = [...(await res.text()).matchAll(/data="(\d{8})\|([\d.]+)\|([\d.]+)\|([\d.]+)\|([\d.]+)\|([\d.]+)"/g)]
      .map((m) => ({ h: +m[3], l: +m[4], c: +m[5], v: +m[6] })).filter((r) => r.c > 0);
    if (rows.length) {
      const tv = rows.reduce((a, r) => a + (r.v * (r.h + r.l + r.c)) / 3, 0) / rows.length / 1e8;
      out = { tv: Math.round(tv * 10) / 10, price: rows[rows.length - 1].c };
    }
  } catch (e) { console.log("시세 실패", code, e.message); }
  liqCache.set(code, out);
  return out;
}
export function junkReason(x, liq, risky) {
  if (x.cat === "거래정지·위험" || risky) {
    if (!liq) return "위험 공시·시세 없음";
    if (liq.tv < RISK_TV_MIN) return `위험 공시 회사·평균 거래대금 ${liq.tv}억`;
    return null;
  }
  if (tgLevel(x) === "big" && !(liq?.tv >= BIG_TV_MIN)) return liq ? `큰 종목만 보내는 유형·평균 거래대금 ${liq.tv}억` : "큰 종목만 보내는 유형·시세 없음";
  if (!liq) return null;
  if (liq.tv < JUNK_TV_MIN) return `평균 거래대금 ${liq.tv}억`;
  if (liq.price < JUNK_PRICE_MIN) return `동전주 ${liq.price}원`;
  return null;
}
async function sendTelegram(added, oldItems) {
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT;
  if (!token || !chat) return;
  const today = ymd(Date.now());
  let sent = oldItems.filter((x) => x.tg && x.d === today).length;
  const riskCorp = new Set([...oldItems, ...added].filter((x) => x.cat === "거래정지·위험").map((x) => x.corp));
  for (const x of added) {
    if (!tgWorthy(x) || sent >= TG_DAILY_MAX) continue;
    const why = junkReason(x, await liquidity(x.code), riskCorp.has(x.corp));
    if (why) { x.tgSkip = why; console.log("텔레그램 거름(잡주)", x.corp, x.title, why); continue; }
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: tgText(x), parse_mode: "HTML", disable_web_page_preview: true }),
        signal: AbortSignal.timeout(15000),
      });
      const j = await res.json();
      if (j.ok) { x.tg = true; sent++; } else console.log("텔레그램 실패", j.error_code, j.description);
    } catch (e) { console.log("텔레그램 실패", e.message); }
  }
}

// ── 거래소 시장경보(투자경고·위험·단기과열 등) ──
// DART에는 안 올라오고(2026-12-03 하루 0건 확인), KIND는 Actions 접속을 막음(Access Denied) →
// 경보가 나오면 바로 나오는 자동 기사('OO, 투자경고종목 지정예고')를 네이버 뉴스에서 받아 씀
// 투자주의종목(하루 몇십 개, 장 끝나고 다음 날 지정)도 받음 — 12-07 사용자 "지니언스 투자주의 달았다는데 왜 반영 안 됨"
const WARN_Q = ["투자경고종목", "투자위험종목", "단기과열", "투자주의환기종목", "투자주의종목"];
const WARN_KIND = [
  [/투자위험종목/, "투자위험"], [/투자경고종목/, "투자경고"], [/단기과열/, "단기과열"], [/투자주의환기종목/, "투자주의환기"], [/투자주의\s?종목/, "투자주의"],
];
export function warnOf(title) {
  const t = title.replace(/\s+/g, " ").trim();
  if (/\?|왜|이유|잇따|속출|무더기|종목들|관련주|테마|분석|기자수첩|사설|칼럼|\d+개 종목|\d+곳/.test(t)) return null;
  const k = WARN_KIND.find(([re]) => re.test(t));
  if (!k) return null;
  // '예고'가 붙으면 아직 정지·지정이 아님(12-10 안랩·드림시큐리티 '매매거래정지 예고' 기사를 '매매거래정지'로 잘못 표기 → 사용자 "예고인데 왜 거래정지")
  const halt = /매매거래\s?정지|거래\s?정지/.test(t), pre = /예고/.test(t);
  const step = /해제/.test(t) ? "해제" : halt && pre ? "매매거래정지 예고" : pre ? "지정예고" : halt ? "매매거래정지" : /지정/.test(t) ? "지정" : null;
  if (!step) return null;
  const m = t.replace(/^(\[[^\]]*\]\s*)+/, "").match(/^([^\s,·…'"‘“][^,·…'"]{0,18}?)\s*(?:[,·]|\s(?:주가|주식|주권))/);
  if (!m) return null;
  const corp = m[1].trim();
  // 주어가 거래소·시장 자체인 기사만 뺌. '한국'이 들어간 회사(한국정보인증·한국카본 등)는 살림(12-20 시험에서 찾음)
  if (!corp || /거래소|시장본부|^(한국|코스닥|코스피|증시|시장|국내 ?증시)$|^(코스닥|코스피)\s?시장/.test(corp)) return null;
  return { corp, warn: k[1], step };
}
async function warnNews(now, oldItems) {
  if (!process.env.NAVER_CLIENT_ID) return [];
  const d = ymd(now), since = now - 60 * 60e3, out = [];
  const have = new Set(oldItems.filter((x) => x.cat === "시장경보").map((x) => x.key));
  for (const q of WARN_Q) {
    let list = [];
    try { list = await naverLatest(q); } catch (e) { console.log("시장경보 뉴스", q, e.message); continue; }
    for (const it of list) {
      if (!(it.t >= since)) continue;
      const w = warnOf(it.title);
      console.log("시장경보 뉴스", w ? "→" : "×", it.title);
      if (!w) continue;
      const key = `${d}|${w.corp}|${w.warn}|${w.step}`;
      if (have.has(key)) continue;
      have.add(key);
      out.push({
        no: `W${d}${String(now).slice(-6)}${out.length}`, d, seen: new Date(now).toISOString(), corp: w.corp, code: "", mkt: "",
        title: `${w.warn === "단기과열" ? "단기과열종목" : w.warn + "종목"} ${w.step}`,
        cat: "시장경보", tone: w.step === "해제" ? "flat" : "down", rm: "", warn: w.step === "해제" ? "해제" : w.warn, key, url: it.url, src: it.title,
      });
    }
    await new Promise((ok) => setTimeout(ok, 200));
  }
  return out;
}

async function run(outPath, oldPath) {
  const now = Date.now();
  let old = { items: [], lastNo: null };
  try { old = JSON.parse(await readFile(oldPath, "utf8")); } catch {}
  // 본 접수번호 목록이 아직 없으면(이 방식 첫 실행) 오늘 것 전부를 본 것으로 넣되, 알림은 예전 기준(lastNo보다 큰 것)만 → 몰아서 보내지 않음
  // 본 번호 목록은 화면이 읽는 disclosure.json 을 키우지 않게 옆 파일(disclosure-seen.json)에 따로 둠
  const seenOld = await readFile(oldPath.replace(/[^/]*$/, "old-seen.json"), "utf8").then((t) => JSON.parse(t).seen).catch(() => null);
  const seen = new Set(seenOld || []);
  let fresh = await fetchNew(old.lastNo, now, seen);
  if (!seenOld && old.lastNo) { fresh.forEach((x) => seen.add(x.rcept_no)); fresh = fresh.filter((x) => x.rcept_no > old.lastNo); }
  fresh.forEach((x) => seen.add(x.rcept_no));
  const seenAt = new Date(now).toISOString();
  const known = new Set((old.items || []).map((x) => x.no));
  const added = [];
  for (const it of fresh.reverse()) { // 오래된 것부터
    if (!MARKET[it.corp_cls] || known.has(it.rcept_no)) continue;
    const r = classify(it.report_nm);
    if (/투자경고|투자위험|투자주의|단기과열|시장경보/.test(it.report_nm)) console.log("시장경보 후보", it.corp_name, it.report_nm, r ? "→ " + r.cat : "(안 잡힘)");
    if (!r) continue;
    const item = {
      no: it.rcept_no, d: it.rcept_dt, seen: seenAt, corp: it.corp_name, code: it.stock_code, mkt: MARKET[it.corp_cls],
      title: it.report_nm.replace(/\s+/g, " ").trim(), cat: r.cat, tone: r.tone, rm: it.rm || "",
      sub: /자회사|종속회사/.test(it.report_nm) || undefined,
      warn: r.warn,
    };
    if (r.detail === "contract") await fillContract(item);
    added.push(item);
  }
  // 12-10 '매매거래정지 예고'를 '매매거래정지'로 잘못 올린 항목 정정(한 번만 바뀌고 그 뒤엔 아무 일 없음)
  for (const x of old.items || []) {
    if (x.cat === "시장경보" && x.d === "20261210" && /^(안랩|드림시큐리티)$/.test(x.corp) && x.title === "투자경고종목 매매거래정지") {
      x.title = "투자경고종목 매매거래정지 예고"; x.key = x.key.replace(/매매거래정지$/, "매매거래정지 예고");
    }
  }
  try { added.push(...(await warnNews(now, old.items || []))); } catch (e) { console.log("시장경보 뉴스 실패", e.message); }
  // 공시 직후엔 DART 원문(document.xml)이 아직 없어서(status 014) 금액·매출 대비·상대가 비는 일이 많음(2026-12-03 수주 6건 모두 빈칸)
  // → 다음 실행(1분 뒤)부터 최대 DETAIL_TRIES 번 다시 읽음. 그동안 텔레그램은 금액이 채워질 때까지 기다림
  const retried = [];
  for (const x of old.items || []) if (needsDetail(x)) { await fillContract(x); if (x.amt != null || x.ratio != null || x.tries === DETAIL_TRIES) retried.push(x); }
  // 직전 기록이 20분 넘게 비었으면(이어달리기 끊김 뒤 재시작) 밀린 공시를 텔방에 몰아 보내지 않음 — 본 것으로만 처리
  //  (12-14 하루 끊겼다 20:11 재시작 → 낮 공시 15건이 한꺼번에 나감. 공시 페이지엔 그대로 다 보임)
  const gapMin = (now - Date.parse(old.updated || 0)) / 60e3;
  if (old.lastNo && gapMin <= 20) await sendTelegram([...retried.filter((x) => !x.tg), ...added], old.items || []); // 첫 실행(기록 없음)엔 몰아서 보내지 않음
  else if (old.lastNo) console.log(`직전 기록 ${Math.round(gapMin)}분 전 → 밀린 공시 ${added.length}건 텔레그램 안 보냄`);
  const lastNo = [old.lastNo, ...fresh.map((x) => x.rcept_no)].filter(Boolean).sort().pop() || null;
  const cut = ymd(now - KEEP_DAYS * 86400e3);
  const items = [...(old.items || []), ...added].filter((x) => x.d >= cut).sort((a, b) => (a.no < b.no ? 1 : -1));
  const seenKeep = [...seen].filter((n) => n.slice(0, 8) >= ymd(now - 3 * 86400e3)).sort();
  await writeFile(outPath, JSON.stringify({ updated: seenAt, lastNo, items }));
  await writeFile(outPath.replace(/[^/]*$/, "disclosure-seen.json"), JSON.stringify({ updated: seenAt, seen: seenKeep }));
  console.log(`새 공시 ${fresh.length}건 중 주요 ${added.length}건 추가 (보관 ${items.length}건)`);
  for (const x of added) console.log(" ·", x.cat, x.corp, x.title, x.ratio != null ? `매출대비 ${x.ratio}%` : "");
  return added.length;
}

async function demo(outPath) {
  const now = Date.now(), d = ymd(now);
  const mk = (i, corp, title, extra = {}) => {
    const r = classify(title);
    return { no: `${d}8${String(100 - i).padStart(5, "0")}`, d, seen: new Date(now - i * 7 * 60e3).toISOString(), corp, code: "", mkt: i % 2 ? "코스닥" : "코스피", title, cat: r.cat, tone: r.tone, rm: "", ...extra };
  };
  const items = [
    mk(1, "예시전선", "단일판매ㆍ공급계약체결", { amt: 182_400_000_000, sales: 410_000_000_000, ratio: 44.5, party: "미국 전력회사", what: "초고압 케이블 공급" }),
    mk(2, "예시바이오", "투자판단관련주요경영사항(기술이전계약체결)"),
    mk(3, "예시반도체", "연결재무제표기준영업(잠정)실적(공정공시)"),
    mk(4, "예시로봇", "전환사채권발행결정(제3회차)"),
    mk(5, "예시조선", "단일판매ㆍ공급계약체결", { amt: 52_000_000_000, sales: 1_900_000_000_000, ratio: 2.7, party: "국내 선사" }),
    mk(6, "예시지주", "자기주식취득결정"),
    mk(7, "예시소재", "유상증자결정"),
    mk(8, "예시게임", "무상증자결정"),
  ];
  await writeFile(outPath, JSON.stringify({ updated: new Date(now).toISOString(), lastNo: null, demo: true, items }));
}

const [a1, a2, a3] = process.argv.slice(2);
if (a1 === "--demo") await demo(a2);
else if (a1) {
  if (!KEY) { console.log("DART_API_KEY 없음"); process.exit(0); }
  await run(a1, a2);
}
