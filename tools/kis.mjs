// 한국투자증권 KIS Open API(REST, 시세 조회 전용 · 주문 기능 없음)로 장중 거래대금 상위·시장 전체 거래대금을 받아
// movers-data 브랜치에 올립니다. 노트북 키움 수집기가 꺼져 있어도 GitHub 서버에서 돌게 하려는 백업 수집기.
//
//   node tools/kis.mjs probe   접속 시험: 토큰·API별 건수와 필드 이름만 출력 (키·토큰은 출력 안 함)
//   node tools/kis.mjs snap    장중 스냅샷 → intraday/kis-latest.json (15:20 이후엔 intraday/kis-날짜.json 도)
//   node tools/kis.mjs asnap   NXT 애프터마켓(15:35~20:00) 레이더 자료 → intraday/kis-after.json
//   node tools/kis.mjs inv [est|close]  종목별 외인·기관 수급(장중 추정 / 마감 잠정) → intraday/inv-latest.json
//   node tools/kis.mjs pre     NXT 프리마켓(08:00~08:50) 거래대금 순위 → intraday/kis-pre.json (KRX 정규장 값과 따로 보관)
//   node tools/kis.mjs history 코스피·코스닥 전체 거래대금 일별(2021-10~) → movers/kis-market_amt.json + 60일 배수 분포 출력
//   node tools/kis.mjs close   장마감 기록 → movers/kis-날짜.json (키움 movers/날짜.json 과 같은 형식, 빠진 날 대체용)
//
// 형식은 노트북 키움 donsan_intraday.py / donsan_movers.py 출력과 같게 맞춤 (사이트가 두 파일을 합쳐 씀, 키움 우선).
// 환경 변수: KIS_APP_KEY, KIS_APP_SECRET (GitHub Secrets), GH_TOKEN, REPO, KIS_TOKEN_FILE(토큰 캐시, 암호화 저장)
import { readFile, writeFile } from "node:fs/promises";
import { createHash, createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { afterAmt } from "./kwalign.mjs";
import { mdJson, mdWrite, mdList } from "./md.mjs";
import { logText, logList } from "./logrepo.mjs";
import { kwFresh, kwAlign, expNeed } from "./kwalign.mjs";
import { coMove, readGroups, readOwnGroups, wideRows } from "./cothemes.mjs";
import { breadthDays, forScreen, isCommon, mergeDays, withToday } from "./breadth.mjs";
import { closePath, encrypt, fixClose, keepClose, packClose, rowsFromBars } from "./closeall.mjs";

const HOST = "https://openapi.koreainvestment.com:9443";
const KEY = process.env.KIS_APP_KEY, SECRET = process.env.KIS_APP_SECRET;
const BRANCH = "movers-data";
const TOKEN_FILE = process.env.KIS_TOKEN_FILE || "/tmp/kis-token.bin";
const INV_DIV = 100; // 투자자 매매 대금 단위 백만원 → 억
const TOP_N = 60, HIGH_MIN_AMT = 900; // 키움 수집기와 같은 값
const MKTS = [["KOSPI", "0001"], ["KOSDAQ", "1001"]];
// 대상 제외(10자리): 투자위험/경고/주의, 관리, 정리매매, 불성실공시, 우선주, 거래정지, ETF, ETN, 신용주문불가, SPAC
const EXCL = "0000001101";
// 키움 쪽 BAD 와 같은 취지: 이름으로 한 번 더 거름 (ETF·ETN·스팩·리츠 등)
const BAD = /(KODEX|TIGER|KBSTAR|RISE|ACE|SOL|HANARO|KOSEF|ARIRANG|PLUS|TIMEFOLIO|KIWOOM|1Q|ETN|스팩|리츠|인버스|레버리지|선물)/;

if (!KEY || !SECRET) { console.error("KIS_APP_KEY / KIS_APP_SECRET 시크릿이 없습니다."); process.exit(1); }

// 1분 수집(12-07 사용자)이라 파일이 커지지 않게: 최근 60분은 1분마다, 그 전은 5분 간격(+12:00)만 남김
const toM = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const thin = (snaps, hm) => snaps.filter((x) => toM(hm) - toM(x.t) <= 60 || toM(x.t) % 5 === 0 || x.t === "12:00");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kstNow = () => new Date(Date.now() + 9 * 3600e3);
const kDay = () => kstNow().toISOString().slice(0, 10);
const kHM = () => kstNow().toISOString().slice(11, 16);
const num = (v) => { const n = parseFloat(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;

// ── 토큰: 하루 1번 발급(유효 24시간, 재발급은 1분에 1번 제한) → 앱 시크릿으로 암호화해 Actions 캐시에 보관 ──
const ck = createHash("sha256").update("kis-token:" + SECRET).digest();
async function cachedToken() {
  try {
    const b = await readFile(TOKEN_FILE);
    const d = createDecipheriv("aes-256-gcm", ck, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const j = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
    if (j.exp > Date.now() + 3600e3) return j.token;
  } catch {}
  return null;
}
async function saveToken(token, exp) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", ck, iv);
  const enc = Buffer.concat([c.update(JSON.stringify({ token, exp })), c.final()]);
  await writeFile(TOKEN_FILE, Buffer.concat([iv, c.getAuthTag(), enc]));
}
// 한투 서버에 아예 못 붙은 오류(fetch failed)는 표시해 둠 → 끝날 때 종료 코드 75. kis.yml 이 보고 다른 기계로 새로 켬
//  12-23 07:30~08:07: 배정된 Actions 기계에서 한투 접속이 안 돼 프리마켓·조회순위가 멈춤(같은 시각 다른 기계는 정상)
const NET_EXIT = 75;
const kisFetch = (url, opt) => fetch(url, opt).catch((e) => { throw Object.assign(new Error(`한투 접속 안 됨 (${e.cause?.code || e.message})`), { kisNet: true }); });
let TOKEN = null;
// 동시에 여러 작업자가 불러도 발급은 한 번만(12-09: 1분당 1회 제한 EGW00133으로 첫 묶음 일봉이 빠짐)
let TOKEN_P = null;
function token() { return (TOKEN_P ||= tokenOnce().catch((e) => { TOKEN_P = null; throw e; })); }
async function tokenOnce() {
  if (TOKEN) return TOKEN;
  TOKEN = await cachedToken();
  if (TOKEN) { console.log("토큰: 캐시 사용"); return TOKEN; }
  const r = await kisFetch(`${HOST}/oauth2/tokenP`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ grant_type: "client_credentials", appkey: KEY, appsecret: SECRET }),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error(`토큰 발급 실패 (HTTP ${r.status}) ${j.error_code || ""} ${j.error_description || j.msg1 || ""}`.trim());
  const exp = j.access_token_token_expired ? Date.parse(j.access_token_token_expired.replace(" ", "T") + "+09:00") : Date.now() + 23 * 3600e3;
  TOKEN = j.access_token;
  await saveToken(TOKEN, exp);
  console.log("토큰: 새로 발급");
  return TOKEN;
}

// ── 조회 (초당 20건 제한 → 호출 사이 0.1초) ──
const GAP = Math.max(65, +process.env.KIS_GAP || 65);
let nextAt = 0; // 동시에 불러도 전체가 초당 약 15건을 넘지 않게(호출 시작 간격 65ms)
async function get(path, trId, params) {
  for (let i = 0; i < 4; i++) {
    const w = Math.max(0, nextAt - Date.now()); nextAt = Math.max(Date.now(), nextAt) + GAP;
    await sleep(w || 1);
    const r = await kisFetch(`${HOST}${path}?${new URLSearchParams(params)}`, {
      headers: { "content-type": "application/json; charset=utf-8", authorization: `Bearer ${await token()}`, appkey: KEY, appsecret: SECRET, tr_id: trId, custtype: "P" },
    });
    const j = await r.json().catch(() => ({}));
    if (j.rt_cd === "0") return j;
    const msg = `${trId} 실패 (HTTP ${r.status}) ${j.msg_cd || ""} ${j.msg1 || ""}`.trim();
    if (/EGW00201|초당/.test(msg)) { await sleep(1000); continue; } // 초당 건수 초과 → 잠깐 쉬고 다시
    throw new Error(msg);
  }
  throw new Error(`${trId} 재시도 초과`);
}

// 거래대금 순위(거래금액순) — 한 번에 30개까지라 코스피·코스닥 따로 받아 합침
async function amountRank() {
  const out = [];
  for (const [mkt, iscd] of MKTS) {
    const j = await get("/uapi/domestic-stock/v1/quotations/volume-rank", "FHPST01710000", {
      FID_COND_MRKT_DIV_CODE: "J", FID_COND_SCR_DIV_CODE: "20171", FID_INPUT_ISCD: iscd, FID_DIV_CLS_CODE: "0",
      FID_BLNG_CLS_CODE: "3", FID_TRGT_CLS_CODE: "111111111", FID_TRGT_EXLS_CLS_CODE: EXCL,
      FID_INPUT_PRICE_1: "", FID_INPUT_PRICE_2: "", FID_VOL_CNT: "", FID_INPUT_DATE_1: "",
    });
    for (const r of j.output || []) {
      const code = String(r.mksc_shrn_iscd || "").trim(), name = String(r.hts_kor_isnm || "").trim();
      if (!code || !name || BAD.test(name)) continue;
      out.push({ code, name, market: mkt, close: num(r.stck_prpr), ret: r2(num(r.prdy_ctrt)), amt_eok: r1(num(r.acml_tr_pbmn) / 1e8) });
    }
  }
  return out.sort((a, b) => b.amt_eok - a.amt_eok);
}

// NXT(넥스트레이드) 거래대금 순위 — 프리마켓용. 시장 구분 "NX", 전체(0000) 30개
async function nxtRank() {
  const j = await get("/uapi/domestic-stock/v1/quotations/volume-rank", "FHPST01710000", {
    FID_COND_MRKT_DIV_CODE: "NX", FID_COND_SCR_DIV_CODE: "20171", FID_INPUT_ISCD: "0000", FID_DIV_CLS_CODE: "0",
    FID_BLNG_CLS_CODE: "3", FID_TRGT_CLS_CODE: "111111111", FID_TRGT_EXLS_CLS_CODE: EXCL,
    FID_INPUT_PRICE_1: "", FID_INPUT_PRICE_2: "", FID_VOL_CNT: "", FID_INPUT_DATE_1: "",
  });
  const out = [];
  for (const r of j.output || []) {
    const code = String(r.mksc_shrn_iscd || "").trim(), name = String(r.hts_kor_isnm || "").trim();
    if (!code || !name || BAD.test(name)) continue;
    out.push([code, name, r2(num(r.prdy_ctrt)), r1(num(r.acml_tr_pbmn) / 1e8)]);
  }
  return out.sort((a, b) => b[3] - a[3]);
}

// 등락률 순위 — fid_prc_cls_code "1" = 전일 종가 대비(12-08 확인: "0"은 저가 대비라 갭 상승·상한가 직행 종목(코난테크·솔트룩스·인스피언 등)이 빠졌음)
// sort "0" 상승률순, "1" 하락률순 (한 글자, 0000은 OPSQ2002 오류) (시장별 30개)
async function rateRank(sort, lo = "", hi = "") {
  const out = [];
  for (const [mkt, iscd] of MKTS) {
    const j = await get("/uapi/domestic-stock/v1/ranking/fluctuation", "FHPST01700000", {
      fid_cond_mrkt_div_code: "J", fid_cond_scr_div_code: "20170", fid_input_iscd: iscd, fid_rank_sort_cls_code: sort,
      fid_input_cnt_1: "0", fid_prc_cls_code: "1", fid_input_price_1: "", fid_input_price_2: "", fid_vol_cnt: "",
      fid_trgt_cls_code: "0", fid_trgt_exls_cls_code: "0", fid_div_cls_code: "0", fid_rsfl_rate1: lo, fid_rsfl_rate2: hi,
    });
    for (const r of j.output || []) {
      const code = String(r.stck_shrn_iscd || r.mksc_shrn_iscd || "").trim(), name = String(r.hts_kor_isnm || "").trim();
      if (!code || !name || BAD.test(name)) continue;
      const price = num(r.stck_prpr), amt = r.acml_tr_pbmn != null ? num(r.acml_tr_pbmn) / 1e8 : (price * num(r.acml_vol)) / 1e8;
      out.push({ code, name, market: mkt, close: price, ret: r2(num(r.prdy_ctrt)), amt_eok: r1(amt), high: num(r.stck_hgpr), base: num(r.stck_sdpr) });
    }
  }
  return out;
}

// 여러 종목 시가·고가·저가 등락률(기준가 대비 %) + 현재가 — 관심종목 멀티 시세(30개씩)
async function ohlcMap(codes) {
  const out = new Map();
  for (let i = 0; i < codes.length; i += 30) {
    const part = codes.slice(i, i + 30), q = {};
    part.forEach((c, k) => { q[`FID_COND_MRKT_DIV_CODE_${k + 1}`] = "J"; q[`FID_INPUT_ISCD_${k + 1}`] = c; });
    const j = await get("/uapi/domestic-stock/v1/quotations/intstock-multprice", "FHKST11300006", q);
    for (const r of j.output || []) {
      const code = String(r.inter_shrn_iscd || "").trim(), base = num(r.inter2_sdpr) || num(r.inter2_prdy_clpr);
      const pc = (v) => (num(v) && base ? r2((num(v) / base - 1) * 100) : null);
      if (code && base) out.set(code, { h: pc(r.inter2_hgpr), o: pc(r.inter2_oprc), l: pc(r.inter2_lwpr), p: num(r.inter2_prpr) });
    }
  }
  return out;
}

// 종목 현재가 → 고가 등락률 (기준가 대비)
async function highRate(code) {
  const j = await get("/uapi/domestic-stock/v1/quotations/inquire-price", "FHKST01010100", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: code });
  const o = j.output || {}, high = num(o.stck_hgpr), base = num(o.stck_sdpr);
  return high && base ? r2((high / base - 1) * 100) : null;
}

// 시장 전체 누적 거래대금(억) — 업종 지수 현재가의 acml_tr_pbmn (단위 백만원)
// 같은 응답의 지수 값도 IDX 에 남겨 '지수·수급' 탭 그래프에 씀 ([지수, 등락률, 전일대비])
const IDX = {};
async function marketAmt() {
  const res = {};
  for (const [mkt, iscd] of MKTS) {
    const j = await get("/uapi/domestic-stock/v1/quotations/inquire-index-price", "FHPUP02100000", { FID_COND_MRKT_DIV_CODE: "U", FID_INPUT_ISCD: iscd });
    res[mkt] = Math.round(num(j.output?.acml_tr_pbmn) / 100);
    const o = j.output || {};
    if (num(o.bstp_nmix_prpr)) IDX[mkt] = [r2(num(o.bstp_nmix_prpr)), r2(num(o.bstp_nmix_prdy_ctrt)), r2(num(o.bstp_nmix_prdy_vrss))];
  }
  return res;
}

// 시장별 투자자 매매동향(HTS 0403 시장별 시간동향 윗표) — 오늘 누적 개인·외국인·기관계 [매도, 매수, 순매수] (억)
// 시장 코드는 12-07 09:12 장중 시험으로 확인: 코스피 (KSP, 0001) · 코스닥 (KSQ, 1001). 장 시작 전엔 0만 옴.
// (999, S001/S101)은 값이 훨씬 작게 나와(다른 묶음으로 보임) 안 씀. 대금 단위 백만원(코스피 개인 매수 4,825억 / 시장 1조 3,865억으로 확인)
const INV_CODE = { KOSPI: ["KSP", "0001"], KOSDAQ: ["KSQ", "1001"] };
async function investors() {
  const res = {};
  for (const [mkt, [m, sec]] of Object.entries(INV_CODE)) {
    const j = await get("/uapi/domestic-stock/v1/quotations/inquire-investor-time-by-market", "FHPTJ04030000", { FID_INPUT_ISCD: m, FID_INPUT_ISCD_2: sec });
    const o = (Array.isArray(j.output) ? j.output[0] : j.output) || {};
    const g = (k) => [k + "_seln_tr_pbmn", k + "_shnu_tr_pbmn", k + "_ntby_tr_pbmn"].map((f) => Math.round(num(o[f]) / INV_DIV));
    res[mkt] = { p: g("prsn"), f: g("frgn"), o: g("orgn") };
  }
  return res;
}

// 선물 수급(12-07 사용자: "어디랑 커플링되는지가 중요") — 같은 FHPTJ04030000, 코스피200 선물 (K2I, F001) · 주식선물 전 종목 합산 (999, S001)
// · 코스닥150 선물 (KQI, F002): 12-29 장중 시험으로 확인(대금÷계약 = 약 1,207만원, 1계약 = 지수 × 1만원). 코스닥 탭이 코스피200 값을 보여 주던 것 대체
// 개인·외국인·기관 [순매수 계약, 순매수 대금(억)]. 셋을 같이 불러 수집 시간이 안 늘게 하고, 하나가 실패해도 나머지는 남김
const FUT_CODE = { K200F: ["K2I", "F001"], STKF: ["999", "S001"], K150F: ["KQI", "F002"] };
async function futInvestors() {
  const got = await Promise.all(Object.entries(FUT_CODE).map(async ([key, [m, sec]]) => {
    try {
      const j = await get("/uapi/domestic-stock/v1/quotations/inquire-investor-time-by-market", "FHPTJ04030000", { FID_INPUT_ISCD: m, FID_INPUT_ISCD_2: sec });
      const o = (Array.isArray(j.output) ? j.output[0] : j.output) || {};
      const g = (k) => [Math.round(num(o[k + "_ntby_qty"])), Math.round(num(o[k + "_ntby_tr_pbmn"]) / INV_DIV)];
      return [key, { p: g("prsn"), f: g("frgn"), o: g("orgn") }];
    } catch (e) { console.log(`선물 수급 ${key} 실패: ${e.message}`); return null; }
  }));
  const res = Object.fromEntries(got.filter(Boolean));
  return Object.keys(res).length ? res : null;
}

// 나스닥100 선물(NQ=F) 현재가·전일 대비 % — 코스피와 같은 % 축에 겹쳐 커플링을 봄 (Yahoo 공개 차트, market.mjs 와 같은 출처)
async function nasdaqFut() {
  for (const host of ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]) {
    try {
      const r = await fetch(`https://${host}/v8/finance/chart/NQ%3DF?range=1d&interval=1m`, { headers: { "user-agent": "Mozilla/5.0" } });
      if (!r.ok) continue;
      const m = (await r.json())?.chart?.result?.[0]?.meta;
      const p = m?.regularMarketPrice, b = m?.chartPreviousClose ?? m?.previousClose;
      // 12-14 사용자 "나스닥선물 실시간 반영 안 됨": 야후 CME 시세는 10분 늦음 → 시세 실제 시각(한국 HH:MM)을 3번째 값으로 같이 저장,
      //   화면(invest.js)이 그 시각 자리에 그려 코스피와 시각을 맞추고 'HH:MM 기준'을 보여 줌
      const t = m?.regularMarketTime ? new Date((m.regularMarketTime + 9 * 3600) * 1000).toISOString().slice(11, 16) : null;
      if (p && b) return [r2(p), r2((p / b - 1) * 100), ...(t ? [t] : [])];
    } catch {}
  }
  return null;
}

// ── GitHub movers-data 브랜치 읽기·쓰기 (노트북 키움도 같은 브랜치에 올리므로 contents API로 파일 단위만) ──
const ghRead = (path) => mdJson(path, "donsan-kis"); // movers-data = tools/md.mjs
// 내부 기록(ledger-data·reaction-log)은 옮긴 곳에서 읽음(tools/logrepo.mjs). 못 읽으면 로그 남기고 null
const logRead = (branch, path) => logText(branch, path).catch((e) => { console.warn(`(${e.message})`); return null; });
// 12-20: movers-data 는 공개 저장소 + 비공개 저장소(DATA_TOKEN 있을 때) 같이 — tools/md.mjs
const ghWrite = (path, text, message) => mdWrite(path, text, message, "donsan-kis");

// 오늘이 거래일인지: 삼성전자 일별 시세 첫 줄 날짜가 오늘이면 장이 열린 날 (휴장일에 어제 순위를 오늘로 적지 않게)
async function tradingToday() {
  const j = await get("/uapi/domestic-stock/v1/quotations/inquire-daily-price", "FHKST01010400", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: "005930", FID_PERIOD_DIV_CODE: "D", FID_ORG_ADJ_PRC: "0" });
  return String(j.output?.[0]?.stck_bsop_date || "") === kDay().replace(/-/g, "");
}

// ── 장중 스냅샷 ──
async function snap() {
  const day = kDay(), hm = kHM();
  if (!(await tradingToday())) { console.log(`${day} 휴장일 — 수집 안 함`); return; }
  const wideJob = hm >= "09:00" ? wide(Date.now() + 25000).catch((e) => { console.log(`전 종목 실패(순위표만): ${e.message}`); return null; }) : null; // 순위표 수집과 같이 돌고, 늦거나 실패하면 순위표만으로 그대로 올림
  const rank = (await amountRank()).slice(0, TOP_N);
  if (!rank.length) throw new Error("거래대금 순위가 비어 있음");
  // 행 = [코드, 이름, 등락률, 대금억, 고가%, 시가%, 저가%, 현재가] — 시가·저가·현재가는 레이더 가로 일봉 막대용(12-08 사용자)
  let ohlc = new Map();
  try { ohlc = await ohlcMap(rank.map((x) => x.code)); } catch (e) { console.log(`시가·고가·저가 실패: ${e.message}`); }
  const s = [];
  for (const x of rank) {
    const row = [x.code, x.name, x.ret, x.amt_eok];
    const o = ohlc.get(x.code);
    if (o) row.push(o.h, o.o, o.l, x.close || o.p);
    else if (x.amt_eok >= HIGH_MIN_AMT) { try { const h = await highRate(x.code); if (h != null) row.push(h); } catch (e) { console.log(`고가 실패 ${x.name}: ${e.message}`); } }
    s.push(row);
  }
  const mk = (x) => [x.code, x.name, x.ret, x.amt_eok];
  let up = [], dn = [];
  try { up = (await rateRank("0")).filter((x) => x.ret > 0 && x.amt_eok >= 30).sort((a, b) => b.ret - a.ret).slice(0, 30).map(mk); } catch (e) { console.log(`등락률 상위 실패: ${e.message}`); }
  // 등락률 상위는 시장마다 30개뿐이라 +5~10%대 작은 종목이 빠짐(12-10 하승훈 비교: 우주항공·광통신 통째로 놓침) → 5~10% 구간을 한 번 더 받아 up2
  //  12-14 하승훈 비교: 30억 미만 잡주가 30칸을 채워 +13~16% 중형주(제이앤티씨·펨트론·지투지바이오·에스와이스틸)도 빠짐 → 10~30%도 구간별로 받음
  let up2 = [];
  try { const seen = new Set(up.map((r) => r[0])); up2 = (await rateRank("0", "20", "30")).concat(await rateRank("0", "15", "20"), await rateRank("0", "12", "15"), await rateRank("0", "10", "12"), await rateRank("0", "7", "10"), await rateRank("0", "5", "7")).filter((x) => x.ret >= 5 && x.amt_eok >= 30 && !seen.has(x.code)).filter((x, i, a) => a.findIndex((y) => y.code === x.code) === i).sort((a, b) => b.ret - a.ret).slice(0, 100).map(mk); } catch (e) { console.log(`등락률 5~30% 실패: ${e.message}`); }
  try { dn = (await rateRank("1")).filter((x) => x.ret < 0 && x.amt_eok >= 30).sort((a, b) => a.ret - b.ret).slice(0, 30).map(mk); } catch (e) { console.log(`등락률 하위 실패: ${e.message}`); }
  let view = [], vpx = [];
  try { ({ view, vpx } = await viewRank()); } catch (e) { console.log(`조회순위 실패: ${e.message}`); }
  // 키움 조회순위(ka00198)엔 거래대금이 없음 → 위 순위들에 없는 키움 조회순위 종목만 멀티시세로 대금 채움(12-07 사용자 "이스트소프트는 왜 대금 안 나오냐")
  let vamt = [], vw = [];
  try {
    const kw = await ghRead("intraday/latest.json");
    const kv = kw && kw.date === day ? ((kw.snaps || []).filter((x) => x.view?.length).pop()?.view || []) : [];
    // 키움 대금·등락률 상위에만 있는 종목도(한투 순위는 950 외국기업 등을 빼서 12-10 코오롱티슈진 상한가 1,480억이 하루 종일 빠짐)
    const ks = kw && kw.date === day ? (kw.snaps || []).at(-1) : null;
    const kx = ks ? [...(ks.s || []), ...(ks.up || [])].filter((r) => r[2] >= 2) : [];
    const known = new Set([...s, ...up, ...up2, ...dn, ...view].map((r) => r[0]));
    const miss = [...new Set([...kv, ...kx].map((r) => r[0]).filter((c) => c && !known.has(c)))].slice(0, 60);
    if (miss.length) {
      const mp = (await multiPrice(miss.map((code) => ({ code })))).filter((x) => x.amt_eok > 0);
      vamt = mp.map((x) => [x.code, x.amt_eok]);
      // 레이더용 전체 줄(12-10 사용자 "뭉터기로 움직이는 애들은 테마카드에"): [코드, 이름, 등락률, 대금, 고가%]
      vw = mp.filter((x) => x.name && x.ret != null).map((x) => [x.code, x.name, x.ret, x.amt_eok, ...(x.high_ret != null ? [x.high_ret] : [])]);
    }
  } catch (e) { console.log(`키움 조회순위 대금 실패: ${e.message}`); }
  let nws = [];
  try { nws = await newsRows(day, [...s, ...up, ...dn].map((r) => r[0])); } catch (e) { console.log(`[특징주] 종목 시세 실패: ${e.message}`); }
  // 12-18 사용자 "삼현 거래대금 뭐냐", "이건 진짜 틀리면 안 된다고": 키움 통합 1,391억인데 앱 390억 — 순위 API는 KRX 대금만 줌
  // 12-18 다비오 대금이 두 개(6,988 vs 10,222억) → 한투 현재가로 확인하니 정답 7,503억(KRX=통합, NXT 미상장). 등락률 순위 API는 누적 대금을 안 줘서
  //  rateRank가 '거래량×현재가'로 추정 → 오른 종목일수록 부풀려짐(다비오 3,469만주×29,500원=1.02조). 등락률 줄(up·up2·dn)도 멀티시세 실제 누적 대금으로 바꿈
  try {
    const real = new Map(s.map((r) => [r[0], r[3]]));
    for (const L of [view, vw, nws]) for (const r of L) if (r[3] != null && !real.has(r[0])) real.set(r[0], r[3]);
    const need = [...new Set([up, up2, dn].flat().map((r) => r[0]).filter((c) => !real.has(c)))];
    if (need.length) for (const x of await multiPrice(need.map((code) => ({ code })))) real.set(x.code, x.amt_eok);
    let n = 0;
    for (const L of [up, up2, dn]) for (const r of L) if (real.has(r[0])) { r[3] = real.get(r[0]); n++; }
    console.log(`등락률 줄 실제 대금으로 ${n}종목`);
  } catch (e) { console.log(`등락률 줄 실제 대금 실패(추정값 그대로): ${e.message}`); }
  //  → 행마다 NXT 오늘 누적 대금(프리 08:00~·정규 시간)을 더해 KRX+NXT 통합 대금으로(애프터 asnap과 같은 기준). 등락률·현재가는 KRX 그대로
  try {
    const rowsAll = [s, up, up2, dn, view, vw, nws];
    const codes = [...new Set(rowsAll.flat().map((r) => r[0]).concat(vamt.map((r) => r[0])))];
    const nxa = new Map((await multiPrice(codes.map((code) => ({ code })), "NX")).filter((x) => x.amt_eok > 0).map((x) => [x.code, x.amt_eok]));
    // 12-28 08:59 한 분 동안 대금이 키움의 딱 2배(삼성전자 8,974억 vs 4,487억): 정규장 전엔 순위 대금이 이미 NXT 프리 누적이라 NXT를 또 더함 → 09:00 전엔 안 더함
    if (hm < "09:00") nxa.clear();
    for (const L of rowsAll) for (const r of L) if (nxa.has(r[0]) && r[3] != null) r[3] = r1(r[3] + nxa.get(r[0]));
    for (const r of vamt) if (nxa.has(r[0])) r[1] = r1(r[1] + nxa.get(r[0]));
    console.log(`NXT 대금 더함 ${nxa.size}/${codes.length}종목`);
  } catch (e) { console.log(`NXT 대금 실패(KRX만): ${e.message}`); }
  // 실시간 대조(12-18 사용자 "이거 실시간으로 체크해라"): 키움 서버(intraday/latest.json, ka10032 = KRX+NXT 통합 대금)와 매분 비교,
  //  → 12-20부터는 대조가 아니라 키움 값으로 맞춤(아래 kwAlign), 몇 개가 달랐는지는 snapshot.amtchk에 남김. 키움 자료가 3분 넘게 묵었으면 한투 그대로
  let amtchk = null, KW_CODES = new Set();
  try {
    const kw = await ghRead("intraday/latest.json");
    const ks = kw && kw.date === day ? (kw.snaps || []).at(-1) : null;
    // 12-18 사용자 "대금 안 뜨는 거 수정"(매드업·KBI동양철관 '–'): 수집이 도는 1분 사이 키움 조회순위에 새로 들어온 종목은 대금이 없었음
    //  → 쓰기 직전에 키움 조회순위를 다시 보고 빠진 종목만 KRX+NXT 대금을 받아 vamt에 붙임
    if (ks?.view?.length) {
      const have = new Set([s, up, up2, dn, view, vw, nws].flat().map((r) => r[0]).concat(vamt.map((r) => r[0])));
      const late = [...new Set(ks.view.map((r) => r[0]).filter((c) => c && !have.has(c)))].slice(0, 30);
      if (late.length) {
        const [kp, np] = await Promise.all([multiPrice(late.map((code) => ({ code }))), multiPrice(late.map((code) => ({ code })), "NX")]);
        const na = new Map(np.filter((x) => x.amt_eok > 0).map((x) => [x.code, x.amt_eok]));
        for (const x of kp) if (x.amt_eok > 0 || na.has(x.code)) vamt.push([x.code, r1((x.amt_eok || 0) + (na.get(x.code) || 0))]);
        console.log(`늦게 들어온 키움 조회순위 ${late.length}종목 대금 채움`);
      }
    }
    // 12-20 사용자 "키움 메인으로 통일": 키움 서버 값(KRX+NXT 통합)이 3분 안쪽이면 키움에 있는 종목은 대금·등락률 전부 키움 값으로(작을 때만 고치던 것 → 늘).
    //  15:30 뒤 키움 등락률은 NXT 애프터 가격이라 KRX 마감 줄(15:30~15:50)은 등락률만 한투 KRX 마감 값 유지. 키움에만 있는 대금 상위 종목은 s 에 더함
    const fresh = kwFresh(kw, day, hm);
    if (fresh) {
      const al = kwAlign([s, up, up2, dn, view, vw, nws], fresh, { rate: hm < "15:30", vamt });
      if (al.missing.length) {
        const hi = new Map();
        try { for (const x of await multiPrice(al.missing.map((r) => ({ code: r[0] })))) hi.set(x.code, x); } catch (e) { console.log(`키움에만 있는 종목 고가 실패: ${e.message}`); }
        for (const r of al.missing) { const h = hi.get(r[0])?.high_ret; const hr = Math.max(r[4] ?? -99, h ?? -99, r[2]); s.push([r[0], r[1], r[2], r[3], hr]); al.codes.add(r[0]); }
      }
      KW_CODES = al.codes;
      amtchk = { kt: al.kt, n: al.n, bad: al.bad, rfix: al.rfix, add: al.missing.length, ex: al.ex };
      console.log(`키움 맞춤(${al.kt}): 대금 ${al.n}종목 중 ${al.bad}개 5% 넘게 달랐음 · 등락률 ${al.rfix}개 고침 · 키움에만 있던 ${al.missing.length}종목 더함${al.ex.length ? ` · ${al.ex.slice(0, 5).map((b) => `${b[0]} ${b[1]}→${b[2]}억`).join(", ")}` : ""}`);
    } else console.log("키움 자료 없음·3분 넘게 묵음 → 한투 값 그대로(예비)");
  } catch (e) { console.log(`대금 대조 실패: ${e.message}`); }
  // 12-18 사용자 "왜 두 개 대금 달라": 위에서 등락률 줄도 실제 누적 대금으로 바꿨고, 받은 시각 차이(몇 초)만 남으니 종목마다 가장 최근(큰) 값 하나로 통일
  {
    const mx = new Map();
    for (const L of [s, up, up2, dn, view, vw, nws]) for (const r of L) if (r[3] != null && !KW_CODES.has(r[0])) mx.set(r[0], Math.max(mx.get(r[0]) || 0, r[3])); // 키움으로 맞춘 종목은 키움 값 그대로
    for (const [c, a] of vamt) if (!KW_CODES.has(c)) mx.set(c, Math.max(mx.get(c) || 0, a));
    for (const L of [s, up, up2, dn, view, vw, nws]) for (const r of L) if (mx.has(r[0])) r[3] = mx.get(r[0]);
    for (const r of vamt) if (mx.has(r[0])) r[1] = mx.get(r[0]);
  }
  s.sort((a, b) => b[3] - a[3]);
  // 순위표에 없던 종목(w)과 같이 오르는 테마(co)
  let w = [], co = null, co2 = null; // co2 = 남의 자료 없이 센 것(독립 준비, 화면은 안 씀)
  const all = await wideJob;
  if (all) try {
    const L = [s, up, up2, dn, view, vw, nws], fr = kwFresh(await ghRead("intraday/latest.json"), day, hm);
    for (const l of [...L].reverse()) for (const r of l) if (r[2] != null && r[3] > 0) all.set(r[0], r.slice(0, 5)); // 이미 키움으로 맞춘 줄이 정답
    if (fr) kwAlign([[...all.values()]], fr, { rate: hm < "15:30" });
    // 대금 상위(s)도 통합 대금 순위로: 한투 순위는 KRX 대금 순이라 NXT가 절반인 종목(에코프로 KRX 148억 + NXT 157억)이 밀려 빠졌음(12-29 사용자 "krx+nxt 종합으로 봐야지")
    const inS = new Set(s.map((r) => r[0]));
    for (const r of [...all.values()].sort((a, b) => b[3] - a[3]).slice(0, 100)) if (!inS.has(r[0])) s.push(r.slice());
    s.sort((a, b) => b[3] - a[3]);
    const pw = await ghRead("intraday/kis-latest.json"), m = coMove(all, readGroups(await masterCached()).groups, hm, pw?.date === day ? pw.snaps?.filter((x) => x.t < hm && x.co).at(-1)?.co : null);
    const was = new Set(pw?.date === day ? (pw.snaps || []).flatMap((x) => (x.w || []).map((r) => r[0])) : []);
    co = m.co;
    try { co2 = coMove(all, readOwnGroups(await masterCached(), day), hm, pw?.date === day ? pw.snaps?.filter((x) => x.t < hm && x.co2).at(-1)?.co2 : null).co; } catch (e) { console.log(`우리 근거로 센 테마 실패: ${e.message}`); }
    w = wideRows(all, new Set(L.flat().map((r) => r[0])), { ...co, _: Object.values(co2 || {}).flat() }, was);
    console.log(`전 종목 ${all.size} · 순위표 밖 ${w.length}종목 더함 · 같이 오르는 갈래 ${m.act.map((x) => `${x.th}(${x.b}) ${x.up}/${x.n}`).join(", ") || "없음"}`);
  } catch (e) { w = []; co = null; console.log(`같이 오르는 테마 실패: ${e.message}`); }
  let mkt = null, inv = null;
  try { mkt = await marketAmt(); } catch (e) { console.log(`시장 거래대금 실패: ${e.message}`); }
  try { inv = await investors(); } catch (e) { console.log(`투자자 수급 실패: ${e.message}`); }
  const idx = Object.keys(IDX).length ? { ...IDX } : null;
  let fut = null, nq = null;
  try { fut = await futInvestors(); } catch (e) { console.log(`선물 수급 실패: ${e.message}`); }
  try { nq = await nasdaqFut(); } catch (e) { console.log(`나스닥선물 실패: ${e.message}`); }

  const prev = await ghRead("intraday/kis-latest.json");
  const data = prev && prev.date === day ? prev : { date: day, source: "kis volume-rank", unit: "억", fields: ["code", "name", "rate", "amt", "high_rate", "open_rate", "low_rate", "price"], snaps: [] };
  data.snaps = thin(data.snaps.filter((x) => x.t !== hm).concat([{ t: hm, s, up, dn, view, ...(vpx.length ? { vpx } : {}), ...(up2.length ? { up2 } : {}), ...(vamt.length ? { vamt } : {}), ...(vw.length ? { vw } : {}), ...(nws.length ? { nws } : {}), ...(w.length ? { w } : {}), ...(co ? { co } : {}), ...(co2 ? { co2 } : {}), ...(mkt ? { mkt } : {}), ...(idx ? { idx } : {}), ...(inv ? { inv } : {}), ...(fut ? { fut } : {}), ...(nq ? { nq } : {}), ...(amtchk ? { amtchk } : {}) }]), hm);
  data.made = kstNow().toISOString().slice(0, 19);
  const text = JSON.stringify(data);
  await ghWrite("intraday/kis-latest.json", text, `한투 장중 ${day} ${hm}`);
  // 12-08 앱 최적화: 앱이 매분 kis-latest 전체(약 800KB)를 받던 것 → 처음 한 번만 전체, 그다음은 최근 3분만 담은 kis-tail.json(수십 KB)을 붙임
  try { await ghWrite("intraday/kis-tail.json", JSON.stringify({ ...data, snaps: data.snaps.slice(-3) }), `한투 장중 꼬리 ${day} ${hm}`); } catch (e) { console.log(`꼬리 업로드 실패: ${e.message}`); }
  if (hm >= "15:20") await ghWrite(`intraday/kis-${day}.json`, text, `한투 장중 ${day}`);
  console.log(`${hm} 상위 ${s.length}종목 (1위 ${s[0][1]} ${Math.round(s[0][3]).toLocaleString()}억) · 등락 상위 ${up.length} · 하위 ${dn.length} · 조회순위 ${view.length}${mkt ? ` · 코스피 ${mkt.KOSPI.toLocaleString()}억 코스닥 ${mkt.KOSDAQ.toLocaleString()}억` : ""}${inv ? ` · 코스피 개인 ${inv.KOSPI.p[2]} 외인 ${inv.KOSPI.f[2]} 기관 ${inv.KOSPI.o[2]}억` : ""}`);
}

// [특징주] 기사 전체에서 뽑은 종목(radarnews.mjs sw:1) 중 대금·등락률 순위 밖 종목 → 멀티시세로 행 [코드, 이름, 등락률, 대금억, 고가%]
//  (12-08 사용자 "코난테크·솔트룩스·셀바스AI 얘넨 재료 이슈에도 있을텐데?" — 대금 300억 안 되는 재료 종목도 레이더가 테마 카드에 붙이게)
//  종목 목록은 러너 안에서 하루 한 번만 받음(/tmp 캐시)
async function masterCached() {
  const { readFileSync, writeFileSync } = await import("node:fs");
  const f = "/tmp/kis-master-cache.json";
  try { const j = JSON.parse(readFileSync(f, "utf8")); if (j.day === kDay() && j.list?.length > 1000) return j.list; } catch {}
  const list = await master();
  try { writeFileSync(f, JSON.stringify({ day: kDay(), list })); } catch {}
  return list;
}
async function newsRows(day, known) {
  const nw = await ghRead(`intraday/radar-news-${day}.json`);
  // sw(기사 전체 훑기로 찾은 종목) + 장중 종목별 검색으로 찾은 종목 중 지금 순위 밖으로 밀린 것(솔트룩스·인스피언처럼)
  const sw = Object.entries(nw || {}).filter(([, v]) => v?.title && /특징주/.test(v.title)).map(([n]) => n);
  if (!sw.length) return [];
  const byName = new Map((await masterCached()).map((x) => [x.name, x.code]));
  const have = new Set(known), want = new Map();
  for (const n of sw) {
    // '솔트룩스가'처럼 제목에서 조사가 붙어 뽑힌 이름은 꼬리를 떼고 맞춰 봄
    const nm = byName.has(n) ? n : [n.replace(/(이|가|은|는|도|와|과|의)$/, "")].find((x) => byName.has(x));
    const code = nm && byName.get(nm);
    if (code && !have.has(code) && !want.has(code)) want.set(code, nm);
  }
  if (!want.size) return [];
  const list = await multiPrice([...want].slice(0, 60).map(([code, name]) => ({ code, name })));
  return list.filter((x) => x.ret > 0 && x.amt_eok > 0).map((x) => [x.code, x.name, x.ret, x.amt_eok, x.high_ret]);
}

// ── NXT 프리마켓 스냅샷 (KRX 정규장 파일과 섞지 않음) ──
async function pre() {
  const day = kDay(), hm = kHM();
  // 장 시작 전엔 일별 시세에 오늘 줄이 없을 수 있어 휴장일 조회 API(하루 1번 권장)를 씀 → 결과는 kis-pre.json 에 적어 재사용
  const prev = await ghRead("intraday/kis-pre.json");
  // 새 날 첫 저장 전에 지난 거래일 프리를 날짜별 사본으로 남김(12-24: 지난 날 되감기도 08:00부터)
  if (prev?.date && prev.date !== day && prev.snaps?.length) { try { await ghWrite(`intraday/kis-pre-${prev.date}.json`, JSON.stringify(prev), `한투 NXT 프리마켓 사본 ${prev.date}`); } catch (e) { console.log(`프리 사본 실패: ${e.message}`); } }
  let open = prev?.date === day ? prev.open : undefined;
  if (open === undefined) {
    const h = await get("/uapi/domestic-stock/v1/quotations/chk-holiday", "CTCA0903R", { BASS_DT: day.replace(/-/g, ""), CTX_AREA_FK: "", CTX_AREA_NK: "" });
    open = (h.output || []).find((x) => x.bass_dt === day.replace(/-/g, ""))?.opnd_yn === "Y";
  }
  if (!open) {
    if (prev?.date !== day) await ghWrite("intraday/kis-pre.json", JSON.stringify({ ...(prev || {}), date: day, open: false, snaps: [] }), `한투 NXT ${day} 휴장`);
    console.log(`${day} 휴장일 — 수집 안 함`); return;
  }
  const s = await nxtRank();
  if (!s.length) { console.log("NXT 순위 비어 있음"); return; }
  const data = prev && prev.date === day && prev.snaps ? prev : { date: day, source: "kis volume-rank NXT", market: "NXT 프리마켓", unit: "억", fields: ["code", "name", "rate", "amt"], snaps: [] };
  data.open = true;
  // 12-29 사용자 "실시간 조회순위에 있으면 대금 좀 적어도 카드에 반영하는거 로직에 넣어": 장전 레이더도 조회순위 종목을 보게
  //  키움 장전 조회순위(kw-pre.json)에만 있는 종목을 NXT 멀티시세로 [코드, 이름, 등락률, 대금, 고가%] 줄(vw)에
  let vw = [];
  try {
    const kp = await ghRead("intraday/kw-pre.json");
    const kv = kp && kp.date === day ? ((kp.snaps || []).filter((x) => x.view?.length).pop()?.view || []) : [];
    const have = new Set(s.map((r) => r[0])), miss = [...new Set(kv.map((r) => r[0]).filter((c) => c && !have.has(c)))].slice(0, 30);
    // 순위(s)에 이미 있는 종목도 조회순위라는 표시가 필요해서 그 줄을 그대로 같이 담음
    vw = s.filter((r) => kv.some((v) => v[0] === r[0]));
    if (miss.length) vw = vw.concat((await multiPrice(miss.map((code) => ({ code })), "NX")).filter((x) => x.name && x.ret != null && x.amt_eok > 0).map((x) => [x.code, x.name, x.ret, x.amt_eok, ...(x.high_ret != null ? [x.high_ret] : [])]));
  } catch (e) { console.log(`장전 조회순위 줄 실패: ${e.message}`); }
  data.snaps = data.snaps.filter((x) => x.t !== hm).concat([{ t: hm, s, ...(vw.length ? { vw } : {}) }]);
  data.made = kstNow().toISOString().slice(0, 19);
  await ghWrite("intraday/kis-pre.json", JSON.stringify(data), `한투 NXT 프리마켓 ${day} ${hm}`);
  console.log(`${hm} NXT 프리마켓 ${s.length}종목 (1위 ${s[0][1]} ${Math.round(s[0][3]).toLocaleString()}억)`);
}

// ── 시장 전체 거래대금 일별 기록 (돈의 양 기준, 2026-12-05 사용자: 한투 거래대금 기준으로) ──
const MKT_FILE = "movers/kis-market_amt.json";
async function indexDaily(iscd, from, to) {
  const j = await get("/uapi/domestic-stock/v1/quotations/inquire-daily-indexchartprice", "FHKUP03500100", {
    FID_COND_MRKT_DIV_CODE: "U", FID_INPUT_ISCD: iscd, FID_INPUT_DATE_1: from, FID_INPUT_DATE_2: to, FID_PERIOD_DIV_CODE: "D",
  });
  return (j.output2 || []).filter((r) => r.stck_bsop_date).map((r) => [r.stck_bsop_date, num(r.acml_tr_pbmn)]);
}
const ymd8 = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");
const dash = (s8) => `${s8.slice(0, 4)}-${s8.slice(4, 6)}-${s8.slice(6)}`;
async function history(start = "2021-10-01") {
  const rows = {};
  for (const [mkt, iscd] of MKTS) {
    let end = new Date(Date.parse(kDay() + "T00:00:00Z"));
    const stop = Date.parse(start + "T00:00:00Z");
    for (let guard = 0; guard < 60 && end.getTime() >= stop; guard++) {
      const from = new Date(Math.max(stop, end.getTime() - 65 * 864e5)); // 65일 ≈ 45거래일 (한 번에 50줄까지)
      const got = await indexDaily(iscd, ymd8(from), ymd8(end));
      for (const [d, v] of got) (rows[d] ||= {})[mkt] = v;
      end = new Date(from.getTime() - 864e5);
    }
  }
  // 단위 맞추기: 오늘(또는 마지막 거래일) 지수 현재가의 거래대금(백만원)과 비교해 억으로
  const cur = await marketAmt(); // 억
  const last = Object.keys(rows).sort().at(-1);
  const rawLast = rows[last]?.KOSPI || 0;
  const div = [1e2, 1e8, 1e5].find((k) => Math.abs(rawLast / k / cur.KOSPI - 1) < 0.05) || 1e2;
  const days = Object.keys(rows).sort().filter((d) => rows[d].KOSPI && rows[d].KOSDAQ)
    .map((d) => ({ d: dash(d), kospi: Math.round(rows[d].KOSPI / div), kosdaq: Math.round(rows[d].KOSDAQ / div) }));
  const out = { made: kstNow().toISOString().slice(0, 19), unit: "억", source: "한국투자 업종 일별(FHKUP03500100) 코스피 0001·코스닥 1001 누적 거래대금", days };
  await ghWrite(MKT_FILE, JSON.stringify(out, null, 0).replace(/\},\{/g, "},\n{"), `한투 시장 거래대금 ${days.length}거래일`);
  console.log(`시장 거래대금 기록 ${days.length}거래일 (${days[0]?.d} ~ ${days.at(-1)?.d}), 단위 나눔 ${div}`);
  // 60거래일 평균 대비 배수 분포 — 1.2배↑ 많음, 0.8배↓ 적음 기준이 한투 값에서도 맞는지
  const r = [];
  for (let i = 60; i < days.length; i++) {
    const base = days.slice(i - 60, i), avg = base.reduce((a, x) => a + x.kospi + x.kosdaq, 0) / 60;
    r.push((days[i].kospi + days[i].kosdaq) / avg);
  }
  const pct = (f) => (r.filter(f).length / r.length * 100).toFixed(1);
  const q = (p) => [...r].sort((a, b) => a - b)[Math.floor(p * (r.length - 1))].toFixed(2);
  console.log(`배수 분포(${r.length}일): 1.2배↑ ${pct((x) => x >= 1.2)}% · 0.8배↓ ${pct((x) => x <= 0.8)}% · 하위17% ${q(0.17)} · 상위20% ${q(0.8)}`);
}
async function appendMarket(day, m) {
  const j = (await ghRead(MKT_FILE)) || { unit: "억", days: [] };
  j.days = j.days.filter((x) => x.d !== day).concat([{ d: day, kospi: m.KOSPI, kosdaq: m.KOSDAQ }]).sort((a, b) => a.d.localeCompare(b.d));
  j.made = kstNow().toISOString().slice(0, 19);
  await ghWrite(MKT_FILE, JSON.stringify(j, null, 0).replace(/\},\{/g, "},\n{"), `한투 시장 거래대금 ${day}`);
}

// ── 장마감 기록 (키움 movers/날짜.json 형식) ──
// 전 종목 목록: 한투 종목 마스터(코스피·코스닥 .mst.zip, 매일 갱신) → 그룹코드 ST(주권)만, 스팩·리츠 등 이름으로 한 번 더 거름
async function master() {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const dir = mkdtempSync("/tmp/kismst-");
  const out = [];
  for (const [mkt, file, tail] of [["KOSPI", "kospi_code", 227], ["KOSDAQ", "kosdaq_code", 221]]) {
    const r = await fetch(`https://new.real.download.dws.co.kr/common/master/${file}.mst.zip`);
    if (!r.ok) throw new Error(`종목 마스터 다운로드 실패 ${file} HTTP ${r.status}`);
    await writeFile(`${dir}/${file}.zip`, Buffer.from(await r.arrayBuffer()));
    execFileSync("unzip", ["-o", "-q", `${dir}/${file}.zip`, "-d", dir]);
    // 고정 길이는 '바이트' 기준(cp949 한글 2바이트) → 줄을 바이트로 자른 뒤 이름만 디코딩
    const buf = readFileSync(`${dir}/${file}.mst`), dec = new TextDecoder("euc-kr");
    const g = {};
    let p0 = 0;
    while (p0 < buf.length) {
      let p1 = buf.indexOf(10, p0); if (p1 < 0) p1 = buf.length;
      let row = buf.subarray(p0, p1); p0 = p1 + 1;
      if (row.at(-1) === 13) row = row.subarray(0, row.length - 1);
      if (row.length < tail + 21) continue;
      const grp = row.subarray(row.length - tail, row.length - tail + 2).toString("latin1");
      g[grp] = (g[grp] || 0) + 1;
      const code = row.subarray(0, 9).toString("latin1").trim(), name = dec.decode(row.subarray(21, row.length - tail)).trim();
      if (grp !== "ST" || !/^[0-9A-Z]{6}$/.test(code) || /스팩|리츠/.test(name)) continue;
      out.push({ code, name, market: mkt });
    }
    if (process.env.KIS_DEBUG) console.log(`${file}: 그룹 ${JSON.stringify(g)}`);
  }
  return out;
}

// 여러 종목 시세 한 번에(30개까지) — 관심종목 멀티 시세
async function multiPrice(list, mk = "J") {
  const res = [];
  for (let i = 0; i < list.length; i += 30) {
    const part = list.slice(i, i + 30), q = {};
    part.forEach((x, k) => { q[`FID_COND_MRKT_DIV_CODE_${k + 1}`] = mk; q[`FID_INPUT_ISCD_${k + 1}`] = x.code; });
    let j;
    try { j = await get("/uapi/domestic-stock/v1/quotations/intstock-multprice", "FHKST11300006", q); } catch (e) { console.log(`멀티 시세 실패 ${i}: ${e.message}`); continue; }
    const by = new Map(part.map((x) => [x.code, x]));
    for (const r of j.output || []) {
      const x = by.get(String(r.inter_shrn_iscd || "").trim());
      if (!x) continue;
      const close = num(r.inter2_prpr), high = num(r.inter2_hgpr), base = num(r.inter2_sdpr) || num(r.inter2_prdy_clpr);
      res.push({ ...x, name: x.name || String(r.inter_kor_isnm || "").trim(), close, ret: r2(num(r.prdy_ctrt)), high_ret: high && base ? r2((high / base - 1) * 100) : null, amt_eok: r1(num(r.acml_tr_pbmn) / 1e8) });
    }
  }
  return res;
}

// ── 장마감 기록: 전 종목(약 2,700개)을 30개씩 조회해 직접 순위 (키움 donsan_movers 와 같은 형식) ──
//   2026-12-05 사용자: 한투 우선, 키움은 백업. 순위 API(시장별 30개 제한) 대신 전 종목 계산
async function close(dry = false) {
  const day = kDay();
  if (!dry && !(await tradingToday())) { console.log(`${day} 휴장일 — 기록 안 함`); return; }
  const list = await master();
  const all = await multiPrice(list);
  if (all.length < list.length * 0.9) throw new Error(`시세 ${all.length}/${list.length}종목만 받음 — 기록 안 함`);
  const MIN = 100;
  // 16:00부터는 현재가가 시간외 값이라 등락률을 정규장 종가로 고정: 15:40~16:00에 만든 첫 기록(reg)을 지킴
  //  (당일 일봉도 그날 밤까지는 시간외 값이라 못 씀, 12-23 22:50 확인: 두산에너빌리티 일봉 +10.21%, KRX 종가 +7.71%)
  const prev = dry ? null : await ghRead(`movers/kis-${day}.json`), hm = kHM();
  const kept = prev?.date === day && prev.reg ? keepClose(prev, all) : null;
  let reg = kept ? prev.reg : hm >= "15:30" && hm < "16:00" ? "first" : "";
  if (!reg && !dry) console.log("16시 전 첫 기록이 없어 등락률이 시간외 값일 수 있음 — 다음 날 새벽 closebars로 바로잡을 것");
  const top_rate = kept ? kept.top_rate : all.filter((x) => x.amt_eok >= MIN).sort((a, b) => b.ret - a.ret).slice(0, 40);
  const top_amount = kept ? kept.top_amount : [...all].sort((a, b) => b.amt_eok - a.amt_eok).slice(0, 40);
  const m = await marketAmt();
  const out = {
    date: day, source: "kis", made: kstNow().toISOString().slice(0, 19), min_amt_eok: MIN, n_stocks: all.length, ...(reg ? { reg } : {}),
    top_rate, top_amount, market_amt_eok: { KOSPI: m.KOSPI, KOSDAQ: m.KOSDAQ },
    note: "한국투자 전 종목 시세(주권, ETF·ETN·스팩·리츠 제외) 기준 · KRX 정규장",
  };
  const text = JSON.stringify(out, null, 1);
  if (dry) {
    console.log(`(시험, 업로드 안 함) ${all.length}/${list.length}종목 · 대금 상위 ${top_amount.slice(0, 5).map((x) => `${x.name} ${Math.round(x.amt_eok)}억`).join(", ")}`);
    console.log(`등락 상위(100억↑) ${top_rate.slice(0, 5).map((x) => `${x.name} ${x.ret}% 고가 ${x.high_ret}%`).join(", ")}`);
    return;
  }
  await ghWrite(`movers/kis-${day}.json`, text, `한투 장마감 ${day}`);
  await ghWrite("movers/kis-latest.json", text, `한투 장마감 ${day}`);
  // 전 종목 종가(암호화) — 장마감 특징테마 표 쓰기용. 실패해도 장마감 기록은 그대로
  if (!kept) try { await ghWrite(closePath(day), encrypt(JSON.stringify(packClose(day, all))), `전 종목 종가 ${day} (암호화)`); } catch (e) { console.log(`전 종목 종가 실패: ${e.message}`); }
  await appendMarket(day, m);
  console.log(`장마감 ${day}: ${all.length}/${list.length}종목 · 대금 1위 ${top_amount[0]?.name} ${Math.round(top_amount[0]?.amt_eok || 0).toLocaleString()}억 · 등락 1위 ${top_rate[0]?.name} ${top_rate[0]?.ret}% · 코스피 ${m.KOSPI.toLocaleString()}억 코스닥 ${m.KOSDAQ.toLocaleString()}억`);
}

// 지난날 전 종목 종가 채우기(일봉) → tgread/close-날짜.enc. names 에 '시작일 끝일'(20261214 20261222)
async function closebars(arg = "") {
  const [from, to] = arg.trim().split(/\s+/);
  if (!/^\d{8}$/.test(from) || !/^\d{8}$/.test(to || "")) throw new Error("closebars: '시작일 끝일'(YYYYMMDD) 필요");
  const pre = ymd8(new Date(Date.parse(dash(from) + "T00:00:00Z") - 14 * 864e5)), all = await masterCached(), days = {}, list = [];
  let fail = 0;
  await pool(all, 8, async (x) => {
    try { const bars = await dailyBars(x.code, pre, to); list.push({ x, bars }); for (const [d, r] of Object.entries(rowsFromBars(x, bars, from))) (days[d] ||= []).push(r); } catch { fail++; }
  });
  if (fail > all.length * 0.1) throw new Error(`일봉 실패 ${fail}/${all.length} — 기록 안 함`);
  for (const d of Object.keys(days).sort()) {
    const day = dash(d);
    await ghWrite(closePath(day), encrypt(JSON.stringify(packClose(day, days[d]))), `전 종목 종가 ${day} (암호화)`);
    console.log(`전 종목 종가 ${day}: ${days[d].length}종목`);
    // 화면이 읽는 장마감 기록(movers/kis-날짜)도 정규장 종가로 바로잡음. 대금은 그대로
    const file = await ghRead(`movers/kis-${day}.json`);
    if (!file?.top_rate || day === kDay()) continue; // 당일 일봉은 시간외 값이 섞여 다음 날부터 바로잡음
    const fx = fixClose(file, list), was = new Map([...file.top_amount, ...file.top_rate].map((x) => [x.code, x.ret]));
    const diff = [...new Map([...fx.top_amount, ...fx.top_rate].map((x) => [x.code, x])).values()].filter((x) => was.has(x.code) && Math.abs(was.get(x.code) - x.ret) >= 0.3);
    await ghWrite(`movers/kis-${day}.json`, JSON.stringify(fx, null, 1), `한투 장마감 ${day} 정규장 종가로 바로잡음`);
    if ((await ghRead("movers/kis-latest.json"))?.date === day) await ghWrite("movers/kis-latest.json", JSON.stringify(fx, null, 1), `한투 장마감 ${day} 정규장 종가로 바로잡음`);
    console.log(`장마감 기록 ${day}: 등락률 ${diff.length}종목 바로잡음 · ${diff.slice(0, 5).map((x) => `${x.name} ${was.get(x.code)}→${x.ret}`).join(", ")}`);
  }
}

// HTS 조회 상위 20종목(실시간 조회순위, 12-07 사용자: 주도테마 탭에 1~20위를 테마 색으로) — 코드만 와서 이름·등락률은 멀티 시세로 붙임. ETF·ETN은 뺌
const ETF = /^(KODEX|TIGER|ACE|RISE|SOL|PLUS|HANARO|KIWOOM|KOSEF|ARIRANG|TIMEFOLIO|TIME|1Q|BNK|WON|KCGI|UNICORN|TRUSTON|FOCUS|VITA|HK|마이다스|에셋플러스|파워|히어로즈|대신343)\b|ETN|레버리지|인버스/;
//  → { view: [[코드, 이름, 등락률, 대금]], vpx: [[코드, 현재가, 등락률]] } — 주가는 등락률과 같은 시세 응답의 값(12-23 조회순위 '주가' 버튼, 키움이 멈췄을 때 예비)
async function viewRank() {
  const j = await get("/uapi/domestic-stock/v1/ranking/hts-top-view", "HHMCM000100C0", {});
  const rows = j.output1 || j.output || [];
  const codes = rows.map((r) => String(r.mksc_shrn_iscd || r.stck_shrn_iscd || "").trim()).filter(Boolean);
  // 08:00~09:00엔 KRX 시세가 전일 그대로(등락률 0)라 NXT 프리마켓 시세로(12-08 사용자 "등락률이 다 0") — NX가 비면 KRX로
  const hm = kHM(), nx = hm >= "08:00" && hm < "09:00";
  let list = nx ? (await multiPrice(codes.map((code) => ({ code })), "NX")).map((x) => (x.amt_eok > 0 ? x : { ...x, ret: null })) : []; // NXT에 없는·안 거래된 종목은 등락률 비움(0% 아님)
  if (nx) console.log(`NXT 시세 ${list.length}/${codes.length}종목 · 예: ${list.slice(0, 3).map((x) => `${x.name} ${x.ret}% ${x.amt_eok}억`).join(", ")}`);
  if (list.length < codes.length * 0.5) list = await multiPrice(codes.map((code) => ({ code })));
  const px = new Map(list.map((x) => [x.code, x]));
  const list2 = codes.map((c) => px.get(c)).filter((x) => x?.name && !ETF.test(x.name));
  return { view: list2.map((x) => [x.code, x.name, x.ret, x.amt_eok]), vpx: list2.filter((x) => x.ret != null && x.close > 0).map((x) => [x.code, x.close, x.ret]) };
}

// ── NXT 애프터마켓(15:40~20:00) 레이더 자료 (12-08 사용자 "넥장도 해야지", "다 넥장 nxt krx 다 돌아야돼") → intraday/kis-after.json
//    대금 = 지금 KRX 누적 + 지금 NXT 누적(프리·정규 시간·애프터) = KRX+NXT 통합(kwalign.mjs afterAmt). 'after'(애프터 유입 합)만 NXT 누적 − 처음 본 값 base0
//    등락률·현재가 = NXT 현재(NXT에 없는 종목은 KRX 마감 값 그대로). 고가·시가·저가 막대는 정규장 값.
//    kis-latest(종목압축·거래대금 줄)는 안 건드림. 앱 레이더는 kis-latest 뒤에 이 파일 스냅샷을 이어 붙여 씀
async function asnap() {
  const day = kDay(), hm = kHM();
  const base = await ghRead("intraday/kis-latest.json");
  if (!base || base.date !== day || !base.snaps?.length) { console.log(`${day} 오늘 정규장 자료 없음 — 애프터 수집 안 함`); return; }
  const last = base.snaps.filter((x) => x.s?.length).pop();
  const krx = new Map();
  for (const r of [...(last.w || []), ...(last.up || []), ...last.s]) krx.set(r[0], r); // s 값이 우선(같은 종목이면 덮어씀)
  let nx = [];
  try { nx = await nxtRank(); } catch (e) { console.log(`NXT 순위 실패: ${e.message}`); }
  const names = new Map([...krx.values()].map((r) => [r[0], r[1]]));
  for (const r of nx) if (!names.has(r[0])) names.set(r[0], r[1]);
  const codes = [...names.keys()];
  const nxp = new Map((await multiPrice(codes.map((code) => ({ code })), "NX")).map((x) => [x.code, x]));
  // KRX 누적 대금은 모든 종목을 다시 받음(kis-latest 대금은 이미 NXT가 든 통합이라 더하는 바탕으로 못 씀). 목록에 없던 종목은 등락률·고가도 여기서
  const krp = new Map((await multiPrice(codes.map((code) => ({ code })), "J")).map((x) => [x.code, x]));
  const prev = await ghRead("intraday/kis-after.json");
  const data = prev && prev.date === day ? prev : { date: day, source: "kis NXT after (KRX 누적 + NXT 누적 = 통합)", unit: "억", fields: ["code", "name", "rate", "amt", "high_rate", "open_rate", "low_rate", "price"], base0: {}, snaps: [] };
  const rows = [];
  for (const code of codes) {
    const k = krx.get(code), q = nxp.get(code), j = krp.get(code);
    const nAmt = q?.amt_eok || 0;
    if (q && !(code in data.base0)) data.base0[code] = nAmt;
    const live = q && q.close > 0;
    const rate = live ? q.ret : k ? k[2] : j?.ret ?? 0;
    // 12-17 사용자(안랩 KRX 3,805억 + NXT 3,822억 = 통합 7,627억인데 앱엔 4천억대): NXT 낮 거래(프리+정규 시간)까지 다 더해 KRX+NXT 통합 대금으로
    rows.push([code, names.get(code), rate, r1(afterAmt({ last: k?.[3], krx: j?.amt_eok > 0 ? j.amt_eok : null, nxt: nAmt, base: data.base0[code] })), k?.[4] ?? j?.high_ret ?? null, k?.[5] ?? null, k?.[6] ?? null, live ? q.close : k?.[7] ?? j?.close ?? null]);
  }
  // 12-20 사용자 "키움 메인으로 통일": 애프터도 키움 서버(통합, 20시까지 1분) 값이 3분 안쪽이면 대금·등락률(NXT 현재) 키움 값으로, 키움에만 있는 종목은 더함
  let kwal = null;
  try {
    const fresh = kwFresh(await ghRead("intraday/latest.json"), day, hm);
    if (fresh && fresh.t >= "15:31") {
      kwal = kwAlign([rows], fresh, { rate: true });
      for (const r of kwal.missing) rows.push([r[0], r[1], r[2], r[3], r[4] ?? null, null, null, null]);
      console.log(`키움 맞춤(${kwal.kt}): 대금 ${kwal.n}종목 중 ${kwal.bad}개 5% 넘게 달랐음 · 등락률 ${kwal.rfix}개 · 더함 ${kwal.missing.length}`);
    } else console.log("키움 애프터 자료 없음·묵음 → 한투 값 그대로(예비)");
  } catch (e) { console.log(`키움 맞춤 실패(한투 그대로): ${e.message}`); }
  rows.sort((a, b) => b[3] - a[3]);
  const s = rows.slice(0, 100), co = last.co; // 같이 오른 테마는 정규장 마지막 것 그대로(내려간 종목은 화면 쪽에서 빠짐)
  const w = co ? wideRows(new Map(rows.map((r) => [r[0], r.slice(0, 5)])), new Set(s.map((r) => r[0])), co) : [];
  const after = r1(rows.reduce((a, r) => a + Math.max(0, (nxp.get(r[0])?.amt_eok || 0) - (data.base0[r[0]] ?? 0)), 0));
  // 애프터 스냅샷은 최근 30분만 1분, 그 전은 5분 간격
  data.snaps = data.snaps.filter((x) => x.t !== hm).concat([{ t: hm, s, after, ...(w.length ? { w } : {}), ...(co ? { co } : {}) }]).filter((x) => toM(hm) - toM(x.t) <= 30 || toM(x.t) % 5 === 0);
  data.made = kstNow().toISOString().slice(0, 19);
  await ghWrite("intraday/kis-after.json", JSON.stringify(data), `한투 NXT 애프터 ${day} ${hm}`);
  // 12-19 사용자 "넥장까지 다 나온 건데 왜 15:49?": 지난 날 화면에도 애프터를 붙이게 날짜별 사본(5분마다·19:5x)
  if (toM(hm) % 5 === 0 || hm >= "19:55") { try { await ghWrite(`intraday/kis-after-${day}.json`, JSON.stringify({ ...data, base0: undefined }), `한투 NXT 애프터 사본 ${day} ${hm}`); } catch (e) { console.log(`애프터 사본 실패: ${e.message}`); } }
  try { await ghWrite("intraday/kis-after-tail.json", JSON.stringify({ ...data, base0: undefined, snaps: data.snaps.slice(-3) }), `한투 NXT 애프터 꼬리 ${day} ${hm}`); } catch (e) { console.log(`애프터 꼬리 실패: ${e.message}`); }
  console.log(`${hm} NXT 애프터 ${s.length}종목 · NXT 순위 ${nx.length} · 애프터 유입 합 ${Math.round(after).toLocaleString()}억 · 1위 ${s[0]?.[1]} ${Math.round(s[0]?.[3] || 0).toLocaleString()}억`);
}

// ── 장 끝난 뒤 조회순위만 (15:50~20:00, 12-07 사용자 "종가베팅·시간외로 계속 보는데 안 돌면 어쩌냐") → intraday/kis-view.json
//    장중 파일(kis-latest)은 건드리지 않음(종목압축·거래대금 줄은 정규장 마감 값 유지). 최근 60분만 1분 간격
async function vsnap() {
  const day = kDay(), hm = kHM();
  if (!(await tradingToday())) { console.log(`${day} 휴장일 — 수집 안 함`); return; }
  const { view, vpx } = await viewRank();
  if (!view.length) { console.log("조회순위 비어 있음"); return; }
  // 키움 조회순위(노트북, 대금 없음)에만 있는 종목은 멀티시세로 대금 채움 — 장중 snap과 같은 방식(12-07 사용자 "이거 대금 왜 안될까", 17:06 한컴·이수앱지스 등 '–')
  let vamt = [];
  try {
    const known = new Set(view.map((r) => r[0])), kv = [];
    for (const f of ["intraday/latest.json", "intraday/kw-view.json", "intraday/kw-pre.json"]) {
      const kw = await ghRead(f).catch(() => null);
      if (kw && kw.date === day) kv.push(...((kw.snaps || []).filter((x) => x.view?.length).pop()?.view || []));
    }
    const miss = [...new Set(kv.map((r) => r[0]).filter((c) => c && !known.has(c)))].slice(0, 30);
    // 09:00부터는 KRX + NXT 통합(12-29: 여기만 KRX 대금만 받고 있었음)
    if (miss.length) { const am = new Map(); for (const mk of hm < "09:00" ? ["NX"] : ["J", "NX"]) for (const x of await multiPrice(miss.map((code) => ({ code })), mk)) if (x.amt_eok > 0) am.set(x.code, r1((am.get(x.code) || 0) + x.amt_eok)); vamt = [...am]; }
  } catch (e) { console.log(`키움 조회순위 대금 실패: ${e.message}`); }
  // 08:30~09:00 KRX 동시호가: NXT에 없는 종목은 키움·NXT 등락률이 0/빈칸 → KRX 예상체결 등락률(12-08 사용자 "왜 0.0%", 한국정보인증·지니언스 등)
  let vexp = [];
  if (hm >= "08:30" && hm < "09:00") {
    try {
      const pre = await ghRead("intraday/kw-pre.json").catch(() => null);
      const need = expNeed(pre?.date === day ? pre.snaps : [], view);
      for (const code of need) {
        const j = await get("/uapi/domestic-stock/v1/quotations/inquire-asking-price-exp-ccn", "FHKST01010200", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: code }).catch(() => null);
        const o = j?.output2 || {};
        const r = o.antc_cntg_prdy_ctrt ?? o.antc_cntg_prdy_ctrt1;
        if (r != null && r !== "" && num(o.antc_cnpr) > 0) vexp.push([code, r2(num(r)), num(o.antc_cnpr)]);
      }
      console.log(`예상체결 ${vexp.length}/${need.length}종목 · 예: ${vexp.slice(0, 4).map((x) => x.join(" ")).join(", ")}`);
    } catch (e) { console.log(`예상체결 실패: ${e.message}`); }
  }
  const prev = await ghRead("intraday/kis-view.json");
  const data = prev && prev.date === day ? prev : { date: day, source: "kis hts-top-view (장 마감 뒤)", fields: ["code", "name", "rate", "amt"], snaps: [] };
  data.snaps = data.snaps.filter((x) => x.t !== hm).concat([{ t: hm, view, ...(vpx.length ? { vpx } : {}), ...(vamt.length ? { vamt } : {}), ...(vexp.length ? { vexp } : {}) }]).slice(-60);
  data.made = kstNow().toISOString().slice(0, 19);
  await ghWrite("intraday/kis-view.json", JSON.stringify(data), `한투 조회순위 ${day} ${hm}`);
  // 하루 보관(12-13 해자 점검): kis-view.json은 최근 60분만 남아 장전·장후 조회순위가 지워짐 → 5분마다 날짜 파일에 덧붙임(정규장은 intraday/kis-날짜.json view에 이미 있음)
  if (Number(hm.slice(3)) % 5 === 0) {
    try {
      const arcPath = `intraday/view-off-${day}.json`;
      const arc = (await ghRead(arcPath).catch(() => null)) || { date: day, source: "kis hts-top-view (장전·장후, 5분마다)", fields: ["code", "name", "rate", "amt"], snaps: [] };
      if (arc.date === day && !arc.snaps.some((x) => x.t === hm)) {
        arc.snaps.push({ t: hm, view, ...(vamt.length ? { vamt } : {}) });
        await ghWrite(arcPath, JSON.stringify(arc), `조회순위 보관 ${day} ${hm}`);
      }
    } catch (e) { console.log(`조회순위 보관 실패: ${e.message}`); }
  }
  console.log(`${hm} 장후 조회순위 ${view.length}종목 · 1위 ${view[0][1]} · 키움에만 있는 종목 대금 ${vamt.length}개`);
}

// ── 종목별 수급(12-08 사용자 "장중 추정치를 집계하다가 장마감 뒤에 마감잠정") → intraday/inv-latest.json · inv-날짜.json
//    장중: 외인·기관 추정가집계(HHPTJ04160200, 하루 5번 갱신, 수량 → 현재가 곱해 억) — 개인 없음
//    마감 뒤: 종목별 투자자(FHKST01010900) 오늘 줄(개인·외인·기관 순매수 대금, 백만원)
//    대상 = 레이더가 보는 종목(오늘 kis-latest 마지막 스냅샷 대금 상위 + 등락 상위 5%↑·300억↑)
//    by: { 코드: [개인, 외인, 기관] }(억, 개인은 마감 뒤만)
async function inv(mode) {
  const day = kDay(), hm = kHM();
  const base = await ghRead("intraday/kis-latest.json");
  const last = base?.date === day ? base.snaps.filter((x) => x.s?.length).pop() : null;
  if (!last) { console.log(`${day} 오늘 장중 자료 없음 — 수급 안 받음`); return; }
  const rows = new Map();
  for (const r of last.s) rows.set(r[0], r);
  for (const r of last.up || []) if (!rows.has(r[0]) && r[2] >= 5 && r[3] >= 300) rows.set(r[0], r);
  const close = mode === "close";
  // 12-09 사용자 "잠정수급 안 나온다": 정해진 '그 1분'에만 받으면 이어달리기 사이 빈 1분(09:40 등)에 걸려 통째로 건너뜀
  // → 매분 불러도 되게: 지금 시각 기준 마지막 받을 시각(MARK)을 이미 받았으면 바로 끝(파일 하나만 읽음)
  const MARKS = close ? ["15:50", "16:20", "16:50", "17:20", "17:50", "18:20", "18:50"] : ["09:40", "10:10", "11:30", "13:30", "14:40", "15:00"];
  const mark = MARKS.filter((m) => m <= hm).pop();
  if (!mark) { console.log(`${hm} 수급 받을 시각 아님`); return; }
  const prev = await ghRead("intraday/inv-latest.json");
  if (prev?.date === day && prev.kind === (close ? "close" : "est") && prev.t >= mark) return;
  const by = {};
  let slot = 0, got = 0;
  for (const [code, r] of rows) {
    try {
      if (close) {
        const j = await get("/uapi/domestic-stock/v1/quotations/inquire-investor", "FHKST01010900", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: code });
        const o = (j.output || [])[0];
        if (!o || o.stck_bsop_date !== day.replace(/-/g, "")) continue;
        by[code] = [r1(num(o.prsn_ntby_tr_pbmn) / 100), r1(num(o.frgn_ntby_tr_pbmn) / 100), r1(num(o.orgn_ntby_tr_pbmn) / 100)];
      } else {
        const j = await get("/uapi/domestic-stock/v1/quotations/investor-trend-estimate", "HHPTJ04160200", { MKSC_SHRN_ISCD: code });
        const o2 = j.output2 || [];
        if (!o2.length) continue;
        const top = o2.reduce((a, x) => (+x.bsop_hour_gb > +a.bsop_hour_gb ? x : a));
        slot = Math.max(slot, +top.bsop_hour_gb || 0);
        const px = r[7] || 0;
        if (!px) continue;
        by[code] = [null, r1((num(top.frgn_fake_ntby_qty) * px) / 1e8), r1((num(top.orgn_fake_ntby_qty) * px) / 1e8)];
      }
      got++;
    } catch (e) { console.log(`수급 ${r[1]} 실패: ${e.message}`); }
  }
  if (!got) { console.log(`${hm} 수급 0종목 — 안 올림(${close ? "마감 잠정 아직" : "추정 없음"})`); return; }
  const data = { date: day, t: hm, kind: close ? "close" : "est", slot: close ? null : slot, note: close ? "마감 잠정" : "추정", hasP: close, by };
  const text = JSON.stringify(data);
  await ghWrite("intraday/inv-latest.json", text, `수급 ${close ? "마감" : "추정"} ${day} ${hm}`);
  await ghWrite(`intraday/inv-${day}.json`, text, `수급 ${day} ${hm}`);
  console.log(`${hm} 수급 ${close ? "마감 잠정" : `추정(${slot}번째)`} ${got}/${rows.size}종목`);
}

// ── 시험(12-08 사용자 "테마별 외인·기관 순매수 바"): 장중 잠정 수급 API 확인 → movers-data intraday/inv-test-날짜.json
//    ① 외인·기관 매매종목 가집계 순위(FHPTJ04400000) ② 종목별 외인·기관 추정가집계(HHPTJ04160200) ③ 종목별 투자자(FHKST01010900) 오늘 줄
async function invtest() {
  const day = kDay(), out = { date: day, made: kstNow().toISOString().slice(0, 19), rank: {}, est: {}, daily: {} };
  const keys = (o) => Object.keys(o || {}).join(",");
  for (const [etc, nm] of [["1", "외인"], ["2", "기관"]]) for (const [srt, sn] of [["0", "순매수"], ["1", "순매도"]]) {
    try {
      const j = await get("/uapi/domestic-stock/v1/quotations/foreign-institution-total", "FHPTJ04400000", { FID_COND_MRKT_DIV_CODE: "V", FID_COND_SCR_DIV_CODE: "16449", FID_INPUT_ISCD: "0000", FID_DIV_CLS_CODE: "1", FID_RANK_SORT_CLS_CODE: srt, FID_ETC_CLS_CODE: etc });
      const rows = j.output || [];
      if (!out.rankKeys) { out.rankKeys = keys(rows[0]); console.log(`순위 필드: ${out.rankKeys}`); }
      out.rank[`${nm}${sn}`] = rows;
      console.log(`${nm}${sn} ${rows.length}개 · 예: ${JSON.stringify(rows[0] || {}).slice(0, 400)}`);
    } catch (e) { console.log(`순위 ${nm}${sn} 실패: ${e.message}`); }
  }
  const base = await ghRead("intraday/kis-latest.json");
  const last = base?.date === day ? base.snaps.filter((x) => x.s?.length).pop() : null;
  const codes = (last?.s || []).slice(0, 60).map((r) => [r[0], r[1], r[7]]);
  for (const [code, name, price] of codes) {
    try {
      const j = await get("/uapi/domestic-stock/v1/quotations/investor-trend-estimate", "HHPTJ04160200", { MKSC_SHRN_ISCD: code });
      if (!out.estKeys) { out.estKeys = `${keys(j.output1)} | ${keys((j.output2 || [])[0])}`; console.log(`추정가집계 필드: ${out.estKeys}`); console.log(`예 ${name}: ${JSON.stringify(j).slice(0, 700)}`); }
      out.est[code] = { name, price, o1: j.output1 || null, o2: j.output2 || [] };
    } catch (e) { console.log(`추정 ${name} 실패: ${e.message}`); }
  }
  for (const [code, name] of codes) {
    try {
      const j = await get("/uapi/domestic-stock/v1/quotations/inquire-investor", "FHKST01010900", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: code });
      const r = (j.output || [])[0];
      out.daily[code] = { name, row: r };
      if (code === codes[0][0]) console.log(`투자자 ${name} 첫 줄: ${JSON.stringify(r || {}).slice(0, 300)}`);
    } catch (e) { console.log(`투자자 ${name} 실패: ${e.message}`); }
  }
  await ghWrite(`intraday/inv-test-${day}.json`, JSON.stringify(out), `수급 시험 ${day}`);
  console.log(`끝: 순위 ${Object.keys(out.rank).length}묶음 · 추정 ${Object.keys(out.est).length}종목`);
}

// ── 접속 시험: 숫자 대신 건수·필드 이름 위주로 출력 ──
async function probe() {
  await token();
  console.log(`오늘(${kDay()}) 장 열림: ${await tradingToday()}`);
  const a = await amountRank();
  console.log(`거래대금 순위: ${a.length}종목 · 1~3위 ${a.slice(0, 3).map((x) => `${x.name} ${Math.round(x.amt_eok)}억`).join(", ")}`);
  const u = await rateRank("0");
  console.log(`등락률 상위: ${u.length}종목 · 1위 ${u[0]?.name} ${u[0]?.ret}% · 대금 ${u[0]?.amt_eok}억`);
  const d = await rateRank("1");
  console.log(`등락률 하위: ${d.length}종목 · 1위 ${d[0]?.name} ${d[0]?.ret}%`);
  if (a[0]) console.log(`고가 등락률(${a[0].name}): ${await highRate(a[0].code)}%`);
  try { const n = await nxtRank(); console.log(`NXT 거래대금 순위: ${n.length}종목 · 1위 ${n[0]?.[1]} ${n[0]?.[3]}억`); } catch (e) { console.log(`NXT 순위 실패: ${e.message}`); }
  const m = await marketAmt();
  console.log(`시장 거래대금: 코스피 ${m.KOSPI.toLocaleString()}억 · 코스닥 ${m.KOSDAQ.toLocaleString()}억 (키움 market_amt.json 과 비교용)`);
  try { const v = await investors(); console.log(`투자자 순매수(억): 코스피 개인 ${v.KOSPI.p[2]} 외인 ${v.KOSPI.f[2]} 기관 ${v.KOSPI.o[2]} · 코스닥 개인 ${v.KOSDAQ.p[2]} 외인 ${v.KOSDAQ.f[2]} 기관 ${v.KOSDAQ.o[2]}`); } catch (e) { console.log(`투자자 수급 실패: ${e.message}`); }
  try { const f = await futInvestors(); console.log(`선물 수급 [계약, 억]: ${JSON.stringify(f)}`); } catch (e) { console.log(`선물 수급 실패: ${e.message}`); }
  console.log(`나스닥선물: ${JSON.stringify(await nasdaqFut())}`);
  const km = await ghRead("movers/market_amt.json");
  const last = km?.days?.at(-1);
  if (last) console.log(`키움 마지막 기록 ${last.d}: 코스피 ${last.kospi.toLocaleString()}억 · 코스닥 ${last.kosdaq.toLocaleString()}억`);
}

// ── 종가베팅 백테스트 자료(12-07 사용자: "14시 이후 1,000억 유입 + 종가 고가면 종베 사이즈") ──
//   1) 전 종목 일봉 1년(한투 일봉) → 그날 +5%↑ & 대금 300억↑ 종목(사건)
//   2) 사건마다 그날 분봉(한투 주식일별분봉, 최대 1년 보관)으로 14:00까지 대금 → 14시 이후 대금
//   3) 다음 날 시가·고가·저가·종가(사건일 종가 대비 %) + 지수(코스피·코스닥) 상태
//   결과는 movers-data backtest/closebet.json (분석은 따로). 시세 조회만, 화면엔 통계만 씀
async function dailyBars(code, from, to) {
  const out = [];
  let end = to;
  for (let g = 0; g < 4; g++) {
    const j = await get("/uapi/domestic-stock/v1/quotations/inquire-daily-itemchartprice", "FHKST03010100", {
      FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: code, FID_INPUT_DATE_1: from, FID_INPUT_DATE_2: end, FID_PERIOD_DIV_CODE: "D", FID_ORG_ADJ_PRC: "0",
    });
    const rows = (j.output2 || []).filter((r) => r.stck_bsop_date && num(r.stck_clpr) > 0);
    out.push(...rows.map((r) => [r.stck_bsop_date, num(r.stck_oprc), num(r.stck_hgpr), num(r.stck_lwpr), num(r.stck_clpr), r1(num(r.acml_tr_pbmn) / 1e8)]));
    if (rows.length < 100) break;
    const last = rows.at(-1).stck_bsop_date; // 최신→과거 순
    const d = new Date(Date.parse(dash(last) + "T00:00:00Z") - 864e5);
    end = ymd8(d);
    if (end < from) break;
  }
  const m = new Map(out.map((r) => [r[0], r]));
  return [...m.values()].sort((a, b) => a[0].localeCompare(b[0]));
}
async function minuteBars(code, d8, hhmmss) {
  const j = await get("/uapi/domestic-stock/v1/quotations/inquire-time-dailychartprice", "FHKST03010230", {
    FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: code, FID_INPUT_HOUR_1: hhmmss, FID_INPUT_DATE_1: d8, FID_PW_DATA_INCU_YN: "N", FID_FAKE_TICK_INCU_YN: "",
  });
  return (j.output2 || []).filter((r) => r.stck_bsop_date === d8).map((r) => ({ t: r.stck_cntg_hour, p: num(r.stck_prpr), h: num(r.stck_hgpr), l: num(r.stck_lwpr), v: num(r.cntg_vol), a: num(r.acml_tr_pbmn) }));
}
async function idxClose(iscd, from, to) {
  const rows = {};
  let end = new Date(Date.parse(dash(to) + "T00:00:00Z"));
  const stop = Date.parse(dash(from) + "T00:00:00Z");
  for (let g = 0; g < 20 && end.getTime() >= stop; g++) {
    const f = new Date(Math.max(stop, end.getTime() - 65 * 864e5));
    const j = await get("/uapi/domestic-stock/v1/quotations/inquire-daily-indexchartprice", "FHKUP03500100", {
      FID_COND_MRKT_DIV_CODE: "U", FID_INPUT_ISCD: iscd, FID_INPUT_DATE_1: ymd8(f), FID_INPUT_DATE_2: ymd8(end), FID_PERIOD_DIV_CODE: "D",
    });
    for (const r of j.output2 || []) if (r.stck_bsop_date) rows[r.stck_bsop_date] = [num(r.bstp_nmix_oprc), num(r.bstp_nmix_hgpr), num(r.bstp_nmix_lwpr), num(r.bstp_nmix_prpr)];
    end = new Date(f.getTime() - 864e5);
  }
  return rows;
}
// 여러 개를 동시에(작업자 n개) — 미국 서버↔한투 왕복이 길어 한 줄로 부르면 몇 시간 걸림(12-07 첫 실행)
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}
// ── 9:30 초반 돈 몰림 백테스트(12-10 사용자 "9시30분에 얼마가 터졌어야 주도주인지", "1년치") ──
//   1) 전 종목 일봉 1년 → 그날 고가 +15%↑ & 대금 300억↑ 종목(9:30에 15% 찍을 수 있는 후보 전부, 마감에 밀린 종목 포함)
//   2) 그날 분봉 08:01~10:00 한 번 → 09:00~10:00 분마다 [시각, 누적대금억, 그때까지 고가%, 현재%]
//   3) 정답 = 그날 마감 대금 2,000억↑ & 고가 +15%↑. 결과 movers-data backtest/open930.json(분석은 따로)
async function open930(arg = "") {
  // names: '시작일 종목수 고가하한' (빈칸=1년·전체·15). 고가하한 10이면 backtest/open930-10.json(12-10 사용자 "10%대 본다면?")
  const [fromArg, limArg, hrArg] = String(arg).split(/\s+/);
  const HRMIN = +hrArg || 15;
  const to = ymd8(new Date(Date.parse(kDay() + "T00:00:00Z")));
  const from = fromArg && fromArg !== "-" ? fromArg.replace(/-/g, "") : ymd8(new Date(Date.now() - 372 * 864e5));
  const all = await master();
  const list = limArg && limArg !== "-" ? all.slice(0, +limArg) : all;
  console.log(`종목 ${list.length}개 · ${from}~${to} · 고가 ${HRMIN}%↑`);
  const events = [];
  let n = 0;
  await pool(list, 12, async (x) => {
    let b;
    try { b = await dailyBars(x.code, from, to); } catch (e) { console.log(`일봉 실패 ${x.name}: ${e.message}`); return; }
    for (let i = 1; i < b.length; i++) {
      const [d, o, h, l, c, amt] = b[i], pc = b[i - 1][4];
      const hr = (h / pc - 1) * 100;
      if (hr < HRMIN || amt < 300) continue;
      const nx = b[i + 1];
      events.push({ d, code: x.code, name: x.name, mkt: x.market, pc, rate: r2((c / pc - 1) * 100), hr: r2(hr), amt, gap: r2((o / pc - 1) * 100),
        nx: nx ? [r2((nx[1] / c - 1) * 100), r2((nx[2] / c - 1) * 100), r2((nx[3] / c - 1) * 100), r2((nx[4] / c - 1) * 100), nx[5]] : null });
    }
    if (++n % 200 === 0) console.log(`일봉 ${n}/${list.length} · 후보 ${events.length} · ${kHM()}`);
  });
  let k = 0, fail = 0;
  await pool(events, 12, async (e) => {
    try {
      const m = (await minuteBars(e.code, e.d, "100000")).sort((a, b) => a.t.localeCompare(b.t)).filter((x) => x.t >= "090000" && x.t <= "100000");
      if (!m.length) { e.m = null; return; }
      const cum = m.every((x, i) => i === 0 || x.a >= m[i - 1].a);
      let acc = 0, hi = 0;
      e.m = m.map((x) => { acc = cum ? x.a : acc + x.a; hi = Math.max(hi, x.h); return [x.t.slice(0, 4), r1(acc / 1e8), r2((hi / e.pc - 1) * 100), r2((x.p / e.pc - 1) * 100)]; });
      e.cum = cum;
      // 그 뒤 시세(12-10 사용자 "9:30 기준 주가보다 10:30·11:30 얼마나 수익·손실"): 10:01~12:00 분봉 → [HHMM, 그때 %, 그 구간 고가%, 저가%]
      const m2 = (await minuteBars(e.code, e.d, "120000")).sort((a, b) => a.t.localeCompare(b.t)).filter((x) => x.t > "100000" && x.t <= "120000");
      e.m2 = m2.map((x) => [x.t.slice(0, 4), r2((x.p / e.pc - 1) * 100), r2((x.h / e.pc - 1) * 100), r2(((x.l ?? x.p) / e.pc - 1) * 100)]);
    } catch (err) { fail++; e.m = null; if (fail < 5) console.log(`분봉 실패 ${e.name} ${e.d}: ${err.message}`); }
    if (++k % 500 === 0) console.log(`분봉 ${k}/${events.length} (실패 ${fail}) · ${kHM()}`);
  });
  const out = { made: kstNow().toISOString().slice(0, 19), from, to, note: "후보 = 그날 고가 +15%↑·대금 300억↑(KRX), m = 09:00~10:00 분마다 [HHMM, 누적대금억, 그때까지 고가%, 그때 %], m2 = 10:01~12:00 분마다 [HHMM, 그때 %, 고가%, 저가%], rate = 그날 종가 %, nx = 다음 날 [시가,고가,저가,종가 %(종가 대비), 대금억]", events };
  await ghWrite(HRMIN === 15 ? "backtest/open930.json" : `backtest/open930-${HRMIN}.json.gz`, HRMIN === 15 ? JSON.stringify(out) : (await import("node:zlib")).gzipSync(JSON.stringify(out)), `9:30 초반 돈 몰림 백테스트 ${events.length}건`);
  console.log(`끝: 후보 ${events.length}건, 분봉 실패 ${fail}`);
}
async function closebet(arg = "") {
  const [fromArg, limArg] = String(arg).split(/\s+/);
  const to = ymd8(new Date(Date.parse(kDay() + "T00:00:00Z")));
  const from = fromArg ? fromArg.replace(/-/g, "") : ymd8(new Date(Date.now() - 372 * 864e5));
  const all = await master();
  const list = limArg ? all.slice(0, +limArg) : all;
  console.log(`종목 ${list.length}개 · ${from}~${to}`);
  const idx = { KOSPI: await idxClose("0001", from, to), KOSDAQ: await idxClose("1001", from, to) };
  const events = [], dayAmt = {}; // dayAmt[날짜] = 그날 전 종목 대금 목록(순위 계산)
  let n = 0;
  await pool(list, 12, async (x) => {
    let b;
    try { b = await dailyBars(x.code, from, to); } catch (e) { console.log(`일봉 실패 ${x.name}: ${e.message}`); return; }
    for (let i = 1; i < b.length; i++) {
      const [d, o, h, l, c, amt] = b[i], pc = b[i - 1][4];
      (dayAmt[d] ||= []).push(amt);
      const rate = (c / pc - 1) * 100;
      if (rate < 5 || amt < 300) continue;
      const nx = b[i + 1];
      events.push({ d, code: x.code, name: x.name, mkt: x.market, rate: r2(rate), hr: r2((h / pc - 1) * 100), amt, gap: r2((o / pc - 1) * 100),
        nx: nx ? [r2((nx[1] / c - 1) * 100), r2((nx[2] / c - 1) * 100), r2((nx[3] / c - 1) * 100), r2((nx[4] / c - 1) * 100), nx[5]] : null });
    }
    if (++n % 200 === 0) console.log(`일봉 ${n}/${list.length} · 사건 ${events.length} · ${kHM()}`);
  });
  // 그날 대금 순위
  for (const d in dayAmt) dayAmt[d].sort((a, b) => b - a);
  for (const e of events) e.rank = dayAmt[e.d].findIndex((v) => v <= e.amt) + 1;
  // 분봉: 13:31~15:30(120개) 한 번 → 14:00 대금·14:00 가격·14시 이후 고가
  let k = 0, fail = 0;
  await pool(events, 12, async (e) => {
    try {
      const m = await minuteBars(e.code, e.d, "153000");
      if (!m.length) { e.m = null; return; }
      m.sort((a, b) => a.t.localeCompare(b.t));
      const cum = m.every((x, i) => i === 0 || x.a >= m[i - 1].a); // 누적값인지(분마다 값인지) 판단
      const at14 = m.filter((x) => x.t <= "140000").at(-1);
      const after = m.filter((x) => x.t > "140000");
      const aft = cum ? (m.at(-1).a - (at14?.a ?? m[0].a)) : after.reduce((t, x) => t + x.a, 0);
      e.m = { cum, aft: r1(aft / 1e8), p14: at14?.p ?? null, n: m.length, first: m[0].t, last: m.at(-1).t };
    } catch (err) { fail++; e.m = null; if (fail < 5) console.log(`분봉 실패 ${e.name} ${e.d}: ${err.message}`); }
    if (++k % 500 === 0) console.log(`분봉 ${k}/${events.length} (실패 ${fail}) · ${kHM()}`);
  });
  const out = { made: kstNow().toISOString().slice(0, 19), from, to, note: "사건 = +5%↑·대금 300억↑, nx = 다음 날 [시가,고가,저가,종가 %(사건일 종가 대비), 대금억], m.aft = 14시 이후 대금(억)", idx, events };
  await ghWrite("backtest/closebet.json", JSON.stringify(out), `종가베팅 백테스트 자료 ${events.length}건`);
  console.log(`끝: 사건 ${events.length}건, 분봉 실패 ${fail}`);
}

// 하승훈 특징테마 9개월 분석용: tools/hsh-names.json 종목 일봉 + 지수 → movers-data backtest/hsh-bars.json (개인 분석, 화면 X)
async function hshbars(fromArg = "20260201") {
  const { readFileSync } = await import("node:fs");
  const names = JSON.parse(readFileSync(new URL("./hsh-names.json", import.meta.url), "utf8"));
  const to = ymd8(new Date(Date.parse(kDay() + "T00:00:00Z")));
  const from = String(fromArg || "20260201").replace(/-/g, "");
  const all = await master();
  const norm = (x) => String(x).replace(/\s+/g, "").toUpperCase();
  const by = new Map(all.map((x) => [norm(x.name), x]));
  const hit = [], miss = [];
  for (const n of names) { const x = by.get(norm(n)); x ? hit.push({ n, ...x }) : miss.push(n); }
  console.log(`이름 ${names.length} · 찾음 ${hit.length} · 못 찾음 ${miss.length}`);
  const idx = { KOSPI: await idxClose("0001", from, to), KOSDAQ: await idxClose("1001", from, to) };
  const bars = {}; let k = 0, fail = 0;
  await pool(hit, 12, async (x) => {
    try { bars[x.n] = { code: x.code, mkt: x.market, b: (await dailyBars(x.code, from, to)).sort((a, b) => a[0].localeCompare(b[0])) }; }
    catch (e) { fail++; if (fail < 5) console.log(`일봉 실패 ${x.n}: ${e.message}`); }
    if (++k % 200 === 0) console.log(`일봉 ${k}/${hit.length} · ${kHM()}`);
  });
  const out = { made: kstNow().toISOString().slice(0, 19), from, to, note: "b = [날짜,시가,고가,저가,종가,대금억] (수정주가 X), idx = {날짜:[시,고,저,종]}", miss, idx, bars };
  await ghWrite("backtest/hsh-bars.json", JSON.stringify(out), `하승훈 특징테마 종목 일봉 ${Object.keys(bars).length}종목`);
  console.log(`끝: ${Object.keys(bars).length}종목, 실패 ${fail}, 못 찾음: ${miss.join(", ")}`);
}

// 긴 기간 일봉 묶음(개인 분석, 화면 X): tools/bars-names.json [[종목명, 코드|null], …] → movers-data backtest/long-bars.json.gz
//   코드가 없으면 한투 종목 마스터에서 이름으로 찾음. 수정주가, b = [날짜,시가,고가,저가,종가,대금억]
async function longbars(fromArg = "20230801") {
  const { readFileSync } = await import("node:fs");
  const list = JSON.parse(readFileSync(new URL("./bars-names.json", import.meta.url), "utf8"));
  const to = ymd8(new Date(Date.parse(kDay() + "T00:00:00Z")));
  const from = String(fromArg || "20230801").replace(/-/g, "");
  const all = await master();
  const norm = (x) => String(x).replace(/\s+/g, "").toUpperCase();
  const by = new Map(all.map((x) => [norm(x.name), x])), byCode = new Map(all.map((x) => [x.code, x]));
  const hit = [], miss = [];
  for (const [n, c] of list) { const x = by.get(norm(n)) || (c ? { code: c, name: byCode.get(c)?.name || "", market: byCode.get(c)?.market || "" } : null); x ? hit.push({ n, ...x }) : miss.push(n); }
  console.log(`이름 ${list.length} · 찾음 ${hit.length} · 못 찾음 ${miss.length}`);
  const idx = { KOSPI: await idxClose("0001", from, to), KOSDAQ: await idxClose("1001", from, to) };
  const bars = {}; let k = 0, fail = 0;
  await pool(hit, 12, async (x) => {
    try {
      const m = new Map(); let end = to;
      for (let g = 0; g < 12; g++) {
        const j = await get("/uapi/domestic-stock/v1/quotations/inquire-daily-itemchartprice", "FHKST03010100", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: x.code, FID_INPUT_DATE_1: from, FID_INPUT_DATE_2: end, FID_PERIOD_DIV_CODE: "D", FID_ORG_ADJ_PRC: "0" });
        const rows = (j.output2 || []).filter((r) => r.stck_bsop_date && num(r.stck_clpr) > 0);
        for (const r of rows) m.set(r.stck_bsop_date, [r.stck_bsop_date, num(r.stck_oprc), num(r.stck_hgpr), num(r.stck_lwpr), num(r.stck_clpr), r1(num(r.acml_tr_pbmn) / 1e8)]);
        if (rows.length < 100) break;
        end = ymd8(new Date(Date.parse(dash(rows.at(-1).stck_bsop_date) + "T00:00:00Z") - 864e5));
        if (end < from) break;
      }
      bars[x.n] = { code: x.code, now: x.name, mkt: x.market, b: [...m.values()].sort((a, b) => a[0].localeCompare(b[0])) };
    } catch (e) { fail++; if (fail < 8) console.log(`일봉 실패 ${x.n}: ${e.message}`); }
    if (++k % 200 === 0) console.log(`일봉 ${k}/${hit.length} · ${kHM()}`);
  });
  const out = { made: kstNow().toISOString().slice(0, 19), from, to, note: "b = [날짜,시가,고가,저가,종가,대금억] (수정주가), idx = {날짜:[시,고,저,종]}", miss, idx, bars };
  await ghWrite("backtest/long-bars.json.gz", (await import("node:zlib")).gzipSync(JSON.stringify(out)), `긴 기간 일봉 ${Object.keys(bars).length}종목`);
  console.log(`끝: ${Object.keys(bars).length}종목, 실패 ${fail}, 못 찾음 ${miss.length}: ${miss.join(", ")}`);
}

// 전 종목 긴 기간 일봉(개인 분석, 화면 X): 한투 마스터 보통주 전부, 수정주가 → movers-data backtest/allbars-{0..3}.json.gz
//   b = [날짜,시가,고가,저가,종가,대금억]. names에 시작일(기본 20220601)
async function allbars(fromArg = "20220601") {
  const zlib = await import("node:zlib");
  const to = ymd8(new Date(Date.parse(kDay() + "T00:00:00Z")));
  const from = String(fromArg || "20220601").replace(/-/g, "");
  const all = (await master()).filter((x) => /^\d{5}0$/.test(x.code));
  console.log(`종목 ${all.length} · ${from}~${to}`);
  const idx = { KOSPI: await idxClose("0001", from, to), KOSDAQ: await idxClose("1001", from, to) };
  const bars = {}; let k = 0, fail = 0;
  await pool(all, 12, async (x) => {
    try {
      const m = new Map(); let end = to;
      for (let g = 0; g < 14; g++) {
        const j = await get("/uapi/domestic-stock/v1/quotations/inquire-daily-itemchartprice", "FHKST03010100", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: x.code, FID_INPUT_DATE_1: from, FID_INPUT_DATE_2: end, FID_PERIOD_DIV_CODE: "D", FID_ORG_ADJ_PRC: "0" });
        const rows = (j.output2 || []).filter((r) => r.stck_bsop_date && num(r.stck_clpr) > 0);
        for (const r of rows) m.set(r.stck_bsop_date, [r.stck_bsop_date, num(r.stck_oprc), num(r.stck_hgpr), num(r.stck_lwpr), num(r.stck_clpr), r1(num(r.acml_tr_pbmn) / 1e8)]);
        if (rows.length < 100) break;
        end = ymd8(new Date(Date.parse(dash(rows.at(-1).stck_bsop_date) + "T00:00:00Z") - 864e5));
        if (end < from) break;
      }
      bars[x.code] = { n: x.name, m: x.market, b: [...m.values()].sort((a, b) => a[0].localeCompare(b[0])) };
    } catch (e) { fail++; if (fail < 8) console.log(`일봉 실패 ${x.name}: ${e.message}`); }
    if (++k % 200 === 0) console.log(`일봉 ${k}/${all.length} · ${kHM()}`);
  });
  const codes = Object.keys(bars).sort();
  for (let c = 0; c < 4; c++) {
    const part = {}; codes.forEach((code, i) => { if (i % 4 === c) part[code] = bars[code]; });
    const out = { made: kstNow().toISOString().slice(0, 19), from, to, note: "b = [날짜,시가,고가,저가,종가,대금억] (수정주가)", ...(c === 0 ? { idx } : {}), bars: part };
    await ghWrite(`backtest/allbars-${c}.json.gz`, zlib.gzipSync(JSON.stringify(out)), `전 종목 일봉 ${c + 1}/4 (${Object.keys(part).length}종목)`);
  }
  console.log(`끝: ${codes.length}종목, 실패 ${fail}`);
}

// 뉴스 → 그날 테마·종목 반응 기록(12-09 사용자 "장전뉴스와 신연확 라벨이 장후 테마와 종목 주가등락에 어떤 영향을 미치는지가 핵심")
//   계산은 tools/newsreact.mjs. 인자 없으면 오늘(장 마감 뒤), 'YYYY-MM-DD YYYY-MM-DD'면 그 사이 기록된 날 전부(지난날 채우기)
//   → movers-data backtest/newsreact/날짜.json + backtest/newsreact-summary.json·.md (화면 X, 참고 통계)
// ── 재료 결과 장부(12-12, tools/outcome.mjs): 판정 장부(ledger-data) 기사×종목의 발행 뒤 결과 → movers-data backtest/outcome/YYYY-MM-DD.json
//   인자 없으면(평일 장마감 뒤) 최근 6거래일을 다시(D+1·3·5 채우기, 분봉은 이미 있으면 다시 안 받음). '시작일 끝일'이면 그 반응일들
async function outcome(arg = "") {
  const OC = await import("./outcome.mjs");
  const today8 = kDay().replace(/-/g, "");
  const from8 = ymd8(new Date(Date.parse(kDay() + "T00:00:00Z") - 70 * 864e5));
  const K = await idxClose("0001", from8, today8), Q = await idxClose("1001", from8, today8);
  const ds = Object.keys(K).sort();
  const index = {};
  ds.forEach((d, i) => { index[d] = { K: [K[d][0], K[d][3], K[ds[i - 1]]?.[3] || 0], Q: Q[d] ? [Q[d][0], Q[d][3], Q[ds[i - 1]]?.[3] || 0] : null }; });
  const tdays = ds.map(dash);
  const codeMap = new Map((await masterCached()).map((x) => [x.name, x.code]));
  const ledCache = new Map();
  const io = {
    tdays, index,
    codeOf: (n) => codeMap.get(n) || null,
    ledgerDay: (d) => {
      if (!ledCache.has(d)) ledCache.set(d, logRead("ledger-data", `ledger/${d}.jsonl`));
      return ledCache.get(d);
    },
    daily: (code) => dailyBars(code, from8, today8),
    minute: async (code, d8) => {
      const bars = new Map();
      let hour = "153000";
      for (let g = 0; g < 5; g++) {
        const rows = await minuteBars(code, d8, hour);
        for (const b of rows) bars.set(b.t, { t: b.t, o: b.p, h: b.h, p: b.p, a: b.a });
        if (!rows.length) break;
        const first = rows.map((b) => b.t).sort()[0];
        if (first <= "090100") break;
        const m = +first.slice(0, 2) * 60 + +first.slice(2, 4) - 1;
        hour = String(Math.floor(m / 60)).padStart(2, "0") + String(m % 60).padStart(2, "0") + "00";
      }
      return [...bars.values()].filter((b) => b.t >= "090000" && b.t <= "153000").sort((a, b) => a.t.localeCompare(b.t));
    },
    prev: (d) => ghRead(`backtest/outcome/${d}.json`),
  };
  const [a, b] = String(arg).trim().split(/\s+/).filter(Boolean);
  let days;
  if (a) days = tdays.filter((d) => d >= a && d <= (b || a));
  else {
    if (kHM() < "15:45") { console.log("장 마감(15:45) 전이라 결과 장부 안 만듦"); return; }
    days = tdays.filter((d) => d >= "2026-12-10").slice(-6);
  }
  console.log(`결과 장부: ${days.join(", ") || "(없음)"}`);
  for (const d of days) {
    const J = await OC.buildDay(d, io, { pool: (xs, fn) => pool(xs, 8, fn) });
    if (!J || !J.count) { console.log(`${d}: 반응할 판정 없음`); continue; }
    J.made = kstNow().toISOString().slice(0, 16);
    await ghWrite(`backtest/outcome/${d}.json`, JSON.stringify(J), `결과 장부 ${d}`);
    console.log(`${d}: 기사×종목 ${J.count} (제외 ${J.void}) · 공식 반응 ${J.reactN}`);
  }
}
async function newsreact(arg = "") {
  const NR = await import("./newsreact.mjs");
  const TR = NR.loadThemeRecent(new URL("../data/themes-recent.js", import.meta.url));
  const all = await master();
  const codeMap = new Map(all.map((x) => [x.name, x.code]));
  const rCache = new Map();
  const io = {
    reactionDay: (d) => { if (!rCache.has(d)) rCache.set(d, logRead("reaction-log", `reaction/${d}.json`).then((s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } })); return rCache.get(d); },
    codeOf: (n) => codeMap.get(n) || null,
    bars: (code, f, t) => dailyBars(code, f, t > ymd8(new Date(Date.parse(kDay() + "T00:00:00Z"))) ? ymd8(new Date(Date.parse(kDay() + "T00:00:00Z"))) : t),
    minute: (code, day8, hhmmss) => minuteBars(code, day8, hhmmss),
    index: async (f, t) => ({ KOSPI: await idxClose("0001", f, t), KOSDAQ: await idxClose("1001", f, t) }),
  };
  const [a, b] = String(arg).trim().split(/\s+/).filter(Boolean);
  let days;
  if (a) {
    const ls = await logList("reaction-log", "reaction");
    days = ls.map((x) => x.name.replace(/\.json$/, "")).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= a && d <= (b || a)).sort();
    // reaction 파일은 당일뉴스 묶음 날짜 → 장후 기사는 다음 거래일 반응이라 하루 더
    if (days.length) { const nx = new Date(Date.parse(days.at(-1) + "T00:00:00Z") + 864e5); while ([0, 6].includes(nx.getUTCDay())) nx.setUTCDate(nx.getUTCDate() + 1); const nd = nx.toISOString().slice(0, 10); if (nd <= kDay() && nd <= (b || a)) days.push(nd); }
  } else {
    if (kHM() < "15:45") { console.log("장 마감(15:45) 전이라 오늘 기록 안 함"); return; }
    // 전 거래일도 다시(그날 '다음 날 테마 평균'이 오늘에야 채워짐)
    const pv = new Date(Date.parse(kDay() + "T00:00:00Z") - 864e5); while ([0, 6].includes(pv.getUTCDay())) pv.setUTCDate(pv.getUTCDate() - 1);
    days = [pv.toISOString().slice(0, 10), kDay()];
  }
  console.log(`뉴스 반응 기록: ${days.join(", ") || "(없음)"}`);
  for (const d of days) {
    const J = await NR.buildDay(d, io, TR, { pool: (xs, fn) => pool(xs, 12, fn) });
    if (!J) { console.log(`${d}: 이날 반응하는 기사 없음(휴장일이거나 기록 전)`); continue; }
    J.made = kstNow().toISOString().slice(0, 16);
    await ghWrite(`backtest/newsreact/${d}.json`, JSON.stringify(J, null, 1), `뉴스 반응 기록 ${d}`);
    const withTheme = J.news.filter((x) => x.themeOut).length, withReact = J.news.filter((x) => [...x.cos, ...x.lead].some((c) => c.react)).length;
    console.log(`${d}: 기사 ${J.count} (장전 ${J.news.filter((x) => x.group === "장전").length}·장중 ${J.news.filter((x) => x.group === "장중").length}) · 테마 결과 ${withTheme} · 분봉 반응 ${withReact} · 시장 ${J.mkt.mood}`);
  }
  // 요약 다시 만들기(쌓인 날 전부)
  const ls = await mdList("backtest/newsreact", "donsan-kis");
  const files = Array.isArray(ls) ? ls.map((x) => x.name).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort() : [];
  const dayData = [];
  for (const f of files) { const j = await ghRead(`backtest/newsreact/${f}`); if (j?.news) dayData.push(j); }
  if (!dayData.length) return;
  const S = NR.summarize(dayData);
  await ghWrite("backtest/newsreact-summary.json", JSON.stringify(S, null, 1), `뉴스 반응 요약 ${dayData.length}일`);
  const md = NR.summaryMd(S);
  await ghWrite("backtest/newsreact-summary.md", md, `뉴스 반응 요약 ${dayData.length}일`);
  console.log(md);
}

// ── 내일 투자경고 지정 후보(12-09 사용자: 종베 전에 텔방으로, 15:10 현재가 + 19:50 확정 종가 둘 다) — 계산은 tools/warnpred.mjs ──
//   warnbars: 전 종목 최근 약 40거래일 종가 + 지수 → movers-data warn/bars.json (19:40 무렵 하루 1번, 다음 날 15:10이 씀)
//   warnpred live|final|test YYYYMMDD
const WARN_BARS = "warn/bars.json";
async function warnbars() {
  const to = ymd8(new Date(Date.parse(kDay() + "T00:00:00Z"))), from = ymd8(new Date(Date.now() - 62 * 864e5));
  const all = await masterCached();
  const s = {}; let fail = 0;
  await pool(all, 8, async (x) => {
    try { const b = await dailyBars(x.code, from, to); if (b.length) s[x.code] = [x.name, x.market, b.map((r) => [r[0], r[4]])]; } catch { fail++; }
  });
  const idx = { KOSPI: await idxClose("0001", from, to), KOSDAQ: await idxClose("1001", from, to) };
  for (const m in idx) for (const d in idx[m]) idx[m][d] = idx[m][d][3];
  const asOf = Object.values(s).reduce((m, v) => (v[2].at(-1)?.[0] > m ? v[2].at(-1)[0] : m), "");
  await ghWrite(WARN_BARS, JSON.stringify({ made: kstNow().toISOString().slice(0, 16), asOf, idx, s }), `투경 후보용 종가 ${Object.keys(s).length}종목 (${asOf})`);
  console.log(`투경 후보용 종가 ${Object.keys(s).length}종목, 실패 ${fail}, 마지막 날 ${asOf}`);
  return { asOf, idx, s };
}
// ── 마켓 브레드스(12-26 사용자): 20일선 위 종목 비율, 코스피·코스닥 각각 → movers-data breadth/kis-latest.json (키움 서버 donsan_breadth.py 가 메인, 이건 예비. 계산은 tools/breadth.mjs) ──
//   평소: 어제까지 종가(warn/bars.json, 19:45에 받아 둔 것) + 오늘 정규장 종가(15:45~16:00). 16시 뒤에 처음 돌면 시간외 값이 조금 섞이고, 다음 거래일에 바로잡힘
//   'YYYYMMDD'(시작일)를 주면 일봉으로 그날부터 지난날 채우기(약 6분)
const BREADTH = "breadth/kis-latest.json";
async function breadth(arg = "") {
  const day = kDay(), today = day.replace(/-/g, ""), fill = arg.trim();
  if (fill && !/^\d{8}$/.test(fill)) throw new Error("breadth: 시작일(YYYYMMDD) 필요");
  const bars = async (from, to) => { // 전 종목 일봉 → { 코드: [시장, [[날짜8, 종가]]] }
    const all = (await masterCached()).filter((x) => isCommon(x.code)), out = {}; let todo = all;
    for (let t = 0; t < 3 && todo.length; t++) { // 가끔 몇십 종목이 실패함(12-27 코스닥 71종목 빠짐) → 못 받은 것만 두 번 더
      const miss = [];
      await pool(todo, 8, async (x) => { try { const b = await dailyBars(x.code, from, to); if (b.length) out[x.code] = [x.market, b.map((r) => [r[0], r[4]])]; } catch { miss.push(x); } });
      if (miss.length) console.log(`일봉 못 받음 ${miss.length}종목(${t + 1}번째)`);
      todo = miss;
    }
    if (todo.length > all.length * 0.02) throw new Error(`일봉 실패 ${todo.length}/${all.length} — 기록 안 함`);
    return out;
  };
  const back = (d8, n) => ymd8(new Date(Date.parse(dash(d8) + "T00:00:00Z") - n * 864e5));
  let list;
  if (fill) {
    // 오늘 일봉은 밤까지 시간외 값이라 어제까지만
    list = Object.values(await bars(back(fill, 45), back(today, 1))).map(([market, b]) => ({ market, bars: b }));
  } else {
    if (!(await tradingToday())) { console.log(`${day} 휴장일 — 브레드스 안 함`); return; }
    if (kHM() < "15:35") { console.log("장 마감 전 — 브레드스 안 함"); return; }
    const last = (await dailyBars("005930", back(today, 20), today)).map((r) => r[0]).filter((d) => d < today).at(-1);
    const W = await ghRead(WARN_BARS);
    let past = W?.s && W.asOf >= last ? Object.fromEntries(Object.entries(W.s).filter(([c]) => isCommon(c)).map(([c, [, m, b]]) => [c, [m, b]])) : null;
    if (!past) { console.log(`지난 종가가 ${W?.asOf || "없음"}까지라 일봉을 새로 받음`); past = await bars(back(today, 62), last); }
    const now = await multiPrice(Object.entries(past).map(([code, [market]]) => ({ code, market })));
    if (now.length < Object.keys(past).length * 0.9) throw new Error(`시세 ${now.length}/${Object.keys(past).length}종목만 받음 — 기록 안 함`);
    // 어제 종가가 없는 종목(중간에 빠진 자료)은 20일이 안 맞아 뺌
    list = now.filter((x) => x.close > 0 && x.ret != null && past[x.code][1].some((r) => r[0] === last))
      .map((x) => ({ market: x.market, bars: withToday(past[x.code][1], today, x.close, x.close / (1 + x.ret / 100)) }));
  }
  const fresh = breadthDays(list).filter((x) => !fill || x.d >= dash(fill));
  const end = fresh.at(-1);
  if (!end || end.kospi[1] < 500 || end.kosdaq[1] < 1000) throw new Error(`센 종목이 너무 적음 ${JSON.stringify(end || null)} — 기록 안 함`);
  const old = await ghRead(BREADTH), days = mergeDays(old?.days, fresh);
  await ghWrite(BREADTH, JSON.stringify({ made: kstNow().toISOString().slice(0, 19), source: "kis", note: "[20일선 위 종목 수, 센 종목 수] · KRX 정규장 종가 · 보통주", days }).replace(/\},\{/g, "},\n{"), `20일선 위 종목 비율 ${end.d}`);
  if (fill) for (const x of fresh) console.log(`${x.d} 코스피 ${x.kospi.join("/")} ${(x.kospi[0] / x.kospi[1] * 100).toFixed(1)}% · 코스닥 ${x.kosdaq.join("/")} ${(x.kosdaq[0] / x.kosdaq[1] * 100).toFixed(1)}%`);
  console.log(`브레드스: ${JSON.stringify(forScreen(days))}`);
}
async function idxNow() {
  const out = {};
  for (const [mkt, iscd] of MKTS) {
    const j = await get("/uapi/domestic-stock/v1/quotations/inquire-index-price", "FHPUP02100000", { FID_COND_MRKT_DIV_CODE: "U", FID_INPUT_ISCD: iscd });
    out[mkt] = num(j.output?.bstp_nmix_prpr) || null;
  }
  return out;
}
async function warnpred(mode = "live", testDay = "") {
  const W = await import("./warnpred.mjs");
  const today = testDay || kDay().replace(/-/g, "");
  if (!testDay && !(await tradingToday())) { console.log("휴장일 — 투경 후보 안 함"); return; }
  const state = (await ghRead(`warn/sent-${today}.json`)) || {};
  if (!testDay && state[mode]) { console.log(`투경 후보 ${mode} 이미 보냄`); return; }
  let B = await ghRead(WARN_BARS);
  if (!testDay && mode === "final" && B?.asOf !== today) B = await warnbars();
  if (testDay && !B) B = await warnbars();
  if (!B?.s) { console.log("종가 자료(warn/bars.json) 없음"); return; }
  const live = mode === "live";
  // 15:10: 어제까지 종가 + 지금 가격 / 19:50·시험: 그날 종가까지
  const series = [];
  for (const [code, [name, mkt, rows]] of Object.entries(B.s)) {
    const past = rows.filter((r) => (live ? r[0] < today : r[0] <= today));
    if (past.length < 6) continue;
    if (live) { if (!W.maybe(past.map((r) => r[1]))) continue; }
    else if (past.at(-1)[0] !== today) continue;
    series.push({ code, name, mkt, past });
  }
  if (live) {
    const px = new Map((await multiPrice(series.map((x) => ({ code: x.code, name: x.name, market: x.mkt })))).map((x) => [x.code, x.close]));
    const I = await idxNow();
    for (const x of series) { x.p = px.get(x.code); x.ip = I[x.mkt]; }
  }
  // 시험: 그날 15:10 가격(분봉)으로도 계산
  if (testDay) for (const x of series) {
    if (!W.maybe(x.past.slice(0, -1).map((r) => r[1]))) continue;
    try { const m = (await minuteBars(x.code, today, "151000")).sort((a, b) => a.t.localeCompare(b.t)); x.p1510 = m.at(-1)?.p || null; } catch {}
  }
  const calc = (x, lastP, lastI) => {
    const rows = live ? x.past : x.past.slice(0, -1);
    const S = [...rows.map((r) => r[1]), lastP];
    const I = [...rows.map((r) => B.idx[x.mkt]?.[r[0]] ?? null), lastI];
    return W.warnToday(S, I.every((v) => v) ? I : null);
  };
  const out = [];
  for (const x of series) {
    const fin = x.past.at(-1);
    const lastP = live ? x.p : fin[1], lastI = live ? x.ip : B.idx[x.mkt]?.[today];
    if (!lastP) continue;
    const w = calc(x, lastP, lastI);
    const w1510 = testDay && x.p1510 ? calc(x, x.p1510, lastI) : null;
    if (w || w1510) out.push({ code: x.code, name: x.name, mkt: x.mkt, ...(w || {}), hit: !!w, ...(testDay ? { at1510: w1510 ? w1510.why : null } : {}) });
  }
  // 이미 투자경고·위험인 종목은 뺌(현재가 조회의 시장경고 코드: 02 경고, 03 위험)
  for (const x of out) {
    try { const o = (await get("/uapi/domestic-stock/v1/quotations/inquire-price", "FHKST01010100", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: x.code })).output || {}; x.warnCode = o.mrkt_warn_cls_code ?? null; } catch {}
  }
  const list = out.filter((x) => !["02", "03"].includes(String(x.warnCode)));
  console.log(`투경 후보 ${mode} ${today}: ${out.map((x) => `${x.name}(${x.why || "-"}${testDay ? ` / 15:10 ${x.at1510 || "아님"}` : ""}, 경고코드 ${x.warnCode})`).join(", ") || "없음"}`);
  if (testDay) { await ghWrite(`warn/test-${today}.json`, JSON.stringify(out), `투경 후보 시험 ${today}`); return; }
  const send = list.filter((x) => x.hit);
  if (send.length) {
    const strict = send.filter((x) => x.strict), loose = send.filter((x) => !x.strict);
    const line = (x, k) => `${k + 1}. <b>${x.name}</b> ${x.mkt === "KOSPI" ? "코스피" : "코스닥"} · ${x.why}`;
    const msg = [`⚠️ <b>투자경고 지정 가능 종목</b> (${live ? `${kHM()} 현재가` : "오늘 종가"} 기준)`, ...strict.map(line)];
    if (loose.length) msg.push("", "불건전 거래 요건이 붙으면 지정 가능", ...loose.map(line));
    msg.push("", live ? "종가가 이대로 15일 최고가로 끝나면 거래소 요건에 닿아요. 종가베팅 전에 확인하세요." : "거래소 요건을 오늘 종가로 계산했어요.", "<i>거래소 발표가 아닌 요건 계산 참고 자료</i>");
    const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT;
    if (token && chat) {
      const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text: msg.join("\n"), parse_mode: "HTML", disable_web_page_preview: true }) });
      const j = await r.json().catch(() => ({}));
      console.log(j.ok ? "텔레그램 보냄" : `텔레그램 실패 ${j.description || r.status}`);
    } else console.log(msg.join("\n"));
  }
  await ghWrite(`warn/sent-${today}.json`, JSON.stringify({ ...state, [mode]: kHM(), [`${mode}List`]: list }), `투경 후보 ${mode} ${today}`);
}

// ── 투자경고·위험 지정 확정(12-09 사용자: 아침 07:50 한투로 확인, 기사 판단 X) ──
//   한투 현재가의 시장경고 코드(mrkt_warn_cls_code 00 없음·01 주의·02 경고·03 위험)는 지정 효력일부터 바뀜
//   → 07:45 무렵 전 종목(약 2,600개, 약 3분) 확인, 어제 기록(movers-data warn/state.json)에 없던 02·03만 텔방. 첫 실행은 기록만
async function warnstate() {
  if (!(await tradingTodayOrPre())) { console.log("휴장일 — 투경 확인 안 함"); return; }
  const day = kDay(), prev = await ghRead("warn/state.json");
  if (prev?.d === day) { console.log("오늘 이미 확인함"); return; }
  const all = await masterCached();
  const codes = {}; let fail = 0, down = 0; // down = 연달아 접속이 안 된 수. 12-23: 접속 안 되는 기계에서 2,600종목을 10초씩 기다려 전체 수집이 20분 넘게 묶임
  await pool(all, 8, async (x) => { // 한 줄로 부르면 미국 서버↔한투 왕복 때문에 10분 넘게 걸림
    if (down >= 16) return;
    try { const o = (await get("/uapi/domestic-stock/v1/quotations/inquire-price", "FHKST01010100", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: x.code })).output || {}; const c = String(o.mrkt_warn_cls_code ?? ""); if (c === "02" || c === "03") codes[x.code] = c; down = 0; } catch (e) { fail++; if (e.kisNet) down++; }
  });
  if (down >= 16) throw Object.assign(new Error("한투 접속 안 됨, 투경 확인 멈춤"), { kisNet: true });
  if (fail > all.length / 10) { console.log(`조회 실패가 많음(${fail}) — 이번엔 안 보냄`); return; }
  const fresh = prev?.codes ? Object.entries(codes).filter(([c, v]) => prev.codes[c] !== v) : [];
  console.log(`투경·투위 ${Object.keys(codes).length}종목, 새로 ${fresh.length} (실패 ${fail})${prev?.codes ? "" : " — 첫 실행: 기록만"}`);
  const by = new Map(all.map((x) => [x.code, x]));
  for (const [code, v] of fresh) {
    const x = by.get(code), warn = v === "03" ? "투자위험" : "투자경고";
    const h = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    const text = `⚠️ <b>[${warn}] ${h(x.name)}</b> <i>${x.market === "KOSPI" ? "코스피" : "코스닥"}</i>\n오늘부터 ${warn}종목\n<a href="https://donsan.kr/disclosure.html?ref=telegram">돈산 주요공시</a>`;
    const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT;
    if (!token || !chat) { console.log(text); continue; }
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }) });
    const j = await r.json().catch(() => ({}));
    console.log(j.ok ? `텔레그램 보냄: ${x.name} ${warn}` : `텔레그램 실패 ${j.description || r.status}`);
  }
  await ghWrite("warn/state.json", JSON.stringify({ d: day, t: kHM(), codes }), `투경·투위 상태 ${day}`);
}
// 장 열기 전(07:45)엔 오늘 일봉이 아직 없어 tradingToday가 거짓 → 평일이면서 어제가 아닌 날인지만 봄(휴장일은 KIS 휴장일 조회)
async function tradingTodayOrPre() {
  try {
    const d8 = kDay().replace(/-/g, "");
    const j = await get("/uapi/domestic-stock/v1/quotations/chk-holiday", "CTCA0903R", { BASS_DT: d8, CTX_AREA_NK: "", CTX_AREA_FK: "" });
    const row = (j.output || []).find((r) => r.bass_dt === d8);
    return row ? row.opnd_yn === "Y" : true;
  } catch { return true; }
}

// 수동 시장경보 한 건 → 텔방(12-09 사용자 "지금도 에리얼 보내줘"): names에 '종목명' (공시 알림과 같은 모양)
async function tgwarn(name, warn = "투자경고") {
  const x = (await masterCached()).find((m) => m.name === name);
  if (!x) { console.log(`종목 못 찾음: ${name}`); return; }
  const h = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const text = `⚠️ <b>[${h(warn)}] ${h(x.name)}</b> <i>${x.market === "KOSPI" ? "코스피" : "코스닥"}</i>\n${h(warn)}종목 지정\n<a href="https://donsan.kr/disclosure.html?ref=telegram">돈산 주요공시</a>`;
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT;
  if (!token || !chat) { console.log(text); return; }
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }) });
  const j = await r.json().catch(() => ({}));
  console.log(j.ok ? `텔레그램 보냄: ${x.name}` : `텔레그램 실패 ${j.description || r.status}`);
}

// ── 시간대별 투자자 수급표 → 텔방(12-10 사용자 "10시 12시 14시 16시 18시 20시 텔방에 수급표") ──
//   HTS 화면을 퍼오지 않고 한투 FHPTJ04030000(시장별 투자자 매매동향) 값으로 표를 새로 만듦. 단위 억원(대금 백만원 ÷ 100)
//   코스피·코스닥 현물 + 코스피200 선물. 행: 개인·외인·기관 + 기관 세부(금투·투신·연기금)
//   보낸 시각은 movers-data tgflow/sent-날짜.json 에 적어 같은 시각 두 번 안 보냄. 각 시각 15분 안에만 보냄(늦게 깨어나 몰아 보내지 않게)
const FLOW_MARKS = ["10:00", "12:00", "14:00", "16:00", "18:00", "20:00"];
const FLOW_ROWS = [["개인", "prsn"], ["외인", "frgn"], ["기관", "orgn"], ["금투", "scrt"], ["투신", "ivtr"], ["연기금", "fund"]];
async function flowRaw(m, sec) {
  const j = await get("/uapi/domestic-stock/v1/quotations/inquire-investor-time-by-market", "FHPTJ04030000", { FID_INPUT_ISCD: m, FID_INPUT_ISCD_2: sec });
  return (Array.isArray(j.output) ? j.output[0] : j.output) || {};
}
function flowMsg(cols, hm, day) {
  const fmt = (v) => (v == null ? "-" : v.toLocaleString("en-US"));
  const W = 8, pad = (t) => " ".repeat(Math.max(0, W - [...String(t)].reduce((a, ch) => a + (/[가-힣]/.test(ch) ? 2 : 1), 0))) + t; // 한글은 두 칸으로 셈(머리줄 맞춤)
  const has = (k) => cols.some((c) => c.o[k + "_ntby_tr_pbmn"] != null);
  const rows = FLOW_ROWS.filter(([, k]) => has(k)).map(([name, k]) => cols.map((c) => pad(fmt(c.o[k + "_ntby_tr_pbmn"] == null ? null : Math.round(num(c.o[k + "_ntby_tr_pbmn"]) / INV_DIV)))).join("") + "  " + name);
  const head = cols.map((c) => pad(c.name)).join("");
  const dt = new Date(day + "T00:00:00Z"), wd = "일월화수목금토"[dt.getUTCDay()];
  const tag = hm >= "18:00" ? "시간외 포함" : hm >= "16:00" ? "KRX 마감" : "장중 잠정";
  const h = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  return [`📊 <b>투자자 수급</b> ${+day.slice(5, 7)}.${+day.slice(8, 10)}(${wd}) ${hm}`, `<i>순매수 억원, ${tag}</i>`, `<pre>${h([head, ...rows].join("\n"))}</pre>`, `<a href="https://donsan.kr/?ref=telegram">돈산 국장노트 지수 수급 탭</a>`].join("\n");
}
async function tgflow(test = false) {
  const day = kDay(), hm = kHM();
  const mark = test ? hm : FLOW_MARKS.find((m) => toM(hm) >= toM(m) && toM(hm) < toM(m) + 15);
  if (!mark) return;
  const state = test ? {} : (await ghRead(`tgflow/sent-${day}.json`)) || {};
  if (state[mark]) return;
  if (!test && !(await tradingTodayOrPre())) { console.log("휴장일 — 수급표 안 보냄"); return; }
  const cols = [];
  for (const [name, m, sec] of [["코스피", "KSP", "0001"], ["코스닥", "KSQ", "1001"], ["선물", "K2I", "F001"]]) {
    const o = await flowRaw(m, sec);
    if (test) console.log(`${name} 필드: ${Object.entries(o).filter(([k]) => /ntby_tr_pbmn/.test(k)).map(([k, v]) => `${k}=${v}`).join(" ")}`);
    cols.push({ name, o });
  }
  if (!cols[0].o.prsn_ntby_tr_pbmn || num(cols[0].o.prsn_seln_tr_pbmn) === 0) { console.log("수급 값이 아직 0 — 안 보냄"); return; }
  // 12-11 사용자 "둘이 외인 수급 데이터 왜 다르냐"(20:00 코스피 외인 우리 -26,647 vs 키움앱 -30,804억): 한투는 KRX만 →
  //   키움 서버가 1분마다 올리는 KRX+NXT 통합(intraday/kw-flow.json, ka10051, 억원)이 5분 안 것이면 코스피·코스닥 칸을 그 값으로. 선물은 NXT 없음 → 한투 그대로
  try {
    const kw = await ghRead("intraday/kw-flow.json");
    const s = kw?.date === day ? [...(kw.snaps || [])].reverse().find((x) => toM(x.t) <= toM(hm) + 1 && toM(hm) - toM(x.t) <= 5) : null;
    if (s) {
      for (const [i, mk] of [[0, "KOSPI"], [1, "KOSDAQ"]]) {
        const u = s.u?.[mk];
        if (!u) continue;
        FLOW_ROWS.forEach(([, k], j) => { cols[i].o[k + "_ntby_tr_pbmn"] = u[j] == null ? null : u[j] * INV_DIV; });
      }
      console.log(`수급표: 코스피·코스닥 KRX+NXT 통합(키움 ${s.t})`);
    } else console.log("수급표: 키움 통합 자료 없음 → 한투 KRX");
  } catch (e) { console.log(`키움 통합 읽기 실패(한투 KRX로): ${e.message}`); }
  const text = flowMsg(cols, mark, day);
  // 이미지(12-10 사용자 "이쁘게 이미지로, 아주 잘 보이게") — 실패하면 글 표로 대신 보냄
  const tag = mark >= "18:00" ? "시간외 포함" : mark >= "16:00" ? "KRX 마감" : "장중 잠정";
  let png = null;
  try {
    const { flowPng } = await import("./flowimg.mjs");
    png = await flowPng({ day, hm: mark, tag, cols: cols.map((c) => ({ name: c.name, v: Object.fromEntries(FLOW_ROWS.map(([n, k]) => [n, c.o[k + "_ntby_tr_pbmn"] == null ? null : Math.round(num(c.o[k + "_ntby_tr_pbmn"]) / INV_DIV)])) })) });
  } catch (e) { console.log(`수급표 이미지 실패(글로 보냄): ${e.message}`); }
  const caption = `📊 <b>투자자 수급</b> ${mark} ${tag}\n<a href="https://donsan.kr/?ref=telegram">돈산 국장노트에서 지수 수급 흐름 보기</a>`;
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT;
  if (test) {
    console.log(png ? `이미지 ${png.length}바이트\n${caption}` : text);
    if (png) await ghWrite(`tgflow/test-${day}.png.b64`, png.toString("base64"), `수급표 이미지 시험 ${day} ${hm}`);
    return;
  }
  if (!token || !chat) { console.log(text); return; }
  let r;
  if (png) {
    const fd = new FormData();
    fd.append("chat_id", chat); fd.append("caption", caption); fd.append("parse_mode", "HTML");
    fd.append("photo", new Blob([png], { type: "image/png" }), `flow-${day}-${mark.replace(":", "")}.png`);
    r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", body: fd });
  } else r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }) });
  const j = await r.json().catch(() => ({}));
  console.log(j.ok ? `텔레그램 보냄: 수급표 ${mark}` : `텔레그램 실패 ${j.description || r.status}`);
  if (j.ok) await ghWrite(`tgflow/sent-${day}.json`, JSON.stringify({ ...state, [mark]: hm, [`v${mark}`]: cols.map((c) => [c.name, ...FLOW_ROWS.map(([, k]) => c.o[k + "_ntby_tr_pbmn"] ?? null)]) }), `수급표 텔방 ${day} ${mark}`);
}

// 전 종목 시세(KRX 등락률 + KRX+NXT 통합 대금) → Map(코드 → [코드, 이름, 등락률, 대금억, 고가%]). 12-29 실측: 약 2,660종목, 호출 89번씩, 키움 대금 상위 60과 대조해 어긋남 0
//  end(그 시각)까지 다 못 받으면 null = 반쪽 자료로 '같이 오른다'를 판단하지 않게
async function wide(end) {
  const list = await masterCached(), out = new Map(), t0 = Date.now();
  const cut = (l) => { const a = []; for (let i = 0; i < l.length; i += 30) a.push(l.slice(i, i + 30)); return a; };
  let late = false, n = 0;
  await pool(cut(list), 8, async (p) => { if (late || (late = Date.now() > end)) return; for (const x of await multiPrice(p)) { n++; if (x.amt_eok > 0) out.set(x.code, [x.code, x.name, x.ret, x.amt_eok, x.high_ret]); } });
  // NXT는 600종목쯤만 거래됨 → 순위표·카드에 쓸 만한 종목(KRX 20억↑, 1%↑ 오르면 3억↑)만 물어봄
  const nx = [...out.values()].filter((r) => r[3] >= 20 || (r[3] >= 3 && r[2] >= 1)).map((r) => ({ code: r[0] })); let k = 0;
  await pool(cut(nx), 8, async (p) => { if (late || (late = Date.now() > end)) return; for (const x of await multiPrice(p, "NX")) { const r = out.get(x.code); if (r && x.amt_eok > 0) { r[3] = r1(r[3] + x.amt_eok); k++; } } });
  console.log(`전 종목 시세 ${n}/${list.length} · 거래 ${out.size} · NXT ${k}/${nx.length} · ${Date.now() - t0}ms${late ? " · 늦어서 버림" : ""}`);
  return late || n < list.length * 0.9 || (nx.length > 50 && !k) ? null : out; // NXT를 하나도 못 받았으면 KRX만이라 안 씀
}
// 시험: 비공개 자료(intraday/allprobe-날짜.json)에 시각별로 쌓음(names에 '몇 번 몇 분 간격'). 매분 42초에 시작해 장중 수집과 안 겹치게
async function allProbe(n = 1, gap = 10) {
  const day = kDay(), p = `intraday/allprobe-${day}.json`; await token(); const list = await masterCached();
  for (let i = 0; i < n; i++) {
    await sleep(((102 - (Date.now() / 1000) % 60) % 60) * 1000);
    const t = kHM(), m = await wide(Date.now() + 60000);
    if (m) {
      const g = readGroups(list), c = coMove(m, g.groups, t), f = (await ghRead(p)) || {};
      console.log(`${t} ${m.size}종목 · 사전에 코드 없음 ${g.miss.length}: ${g.miss.join(",")} · 갈래 ${c.act.map((x) => `${x.th}(${x.b}) ${x.up}/${x.n}`).join(", ")}`);
      await ghWrite(p, JSON.stringify({ date: day, at: { ...(f.at || {}), [t]: [...m.values()].filter((r) => r[2] >= 0.5 || r[3] >= 30) }, co: { ...(f.co || {}), [t]: c.co } }), `전 종목 시세 시험 ${day} ${t}`);
    }
    if (i < n - 1) await sleep(Math.max(0, gap * 60000 - 30000));
  }
}

// 시험: 지난 날 테마사전 종목의 10분 간격 등락률·통합 누적 대금(비공개 intraday/allmin-날짜.json). 카드 묶기 규칙을 여러 시각, 여러 날로 다시 돌려 볼 때 씀
async function allMin(day = kDay()) {
  await token(); const list = await masterCached(), d8 = day.replace(/-/g, ""), nm = new Map(list.map((x) => [x.code, x.name]));
  const codes = [...new Set(readGroups(list).groups.flatMap((g) => g.m.map((x) => x.code)))], T = []; for (let m = 550; m <= 920; m += 10) T.push(`${String(Math.floor(m / 60)).padStart(2, "0")}${String(m % 60).padStart(2, "0")}`);
  const out = {}, t0 = Date.now(); let bad = 0, nx = 0;
  const one = async (code, mk) => {
    const rows = new Map(); let base = 0;
    for (const h of ["153000", "133000", "113000", "093000"]) {
      const j = await get("/uapi/domestic-stock/v1/quotations/inquire-time-dailychartprice", "FHKST03010230", { FID_COND_MRKT_DIV_CODE: mk, FID_INPUT_ISCD: code, FID_INPUT_HOUR_1: h, FID_INPUT_DATE_1: d8, FID_PW_DATA_INCU_YN: "N", FID_FAKE_TICK_INCU_YN: "" });
      base ||= num(j.output1?.stck_prdy_clpr);
      const o = (j.output2 || []).filter((r) => r.stck_bsop_date === d8); if (!o.length) break;
      for (const r of o) rows.set(r.stck_cntg_hour.slice(0, 4), [num(r.stck_prpr), num(r.acml_tr_pbmn) / 1e8]);
    }
    const S = [...rows].sort((a, b) => a[0].localeCompare(b[0]));
    return { base, v: T.map((t) => S.filter(([x]) => x <= t).at(-1)?.[1] || null) };
  };
  await pool(codes, 10, async (c) => {
    try {
      const k = await one(c, "J"); if (!k.base || !k.v.some(Boolean)) return;
      let n = null; if ((k.v.at(-1)?.[1] || 0) >= 20) try { n = await one(c, "NX"); if (n.v.some(Boolean)) nx++; } catch {}
      out[c] = [nm.get(c), k.v.map((x, i) => (x ? [r2((x[0] / k.base - 1) * 100), r1(x[1] + (n?.v[i]?.[1] || 0))] : null))];
    } catch { bad++; }
  });
  console.log(`${day} 분봉 ${Object.keys(out).length}/${codes.length}종목 · NXT ${nx} · 실패 ${bad} · ${Math.round((Date.now() - t0) / 1000)}초`);
  await ghWrite(`intraday/allmin-${day}.json`, JSON.stringify({ date: day, T, rows: out }), `테마사전 종목 10분 자료 시험 ${day}`);
}

const cmd = process.argv[2] || "probe";
try {
  if (cmd === "amtprobe") { // 12-18 대금 정답 확인: 한 종목 대금을 API마다 찍어 봄(names에 코드)
    await token();
    const code = process.argv[3] || "005930";
    for (const mk of ["J", "NX", "UN"]) {
      try { const o = (await get("/uapi/domestic-stock/v1/quotations/inquire-price", "FHKST01010100", { FID_COND_MRKT_DIV_CODE: mk, FID_INPUT_ISCD: code })).output || {}; console.log(`현재가 ${mk}: 가격 ${o.stck_prpr} 누적거래량 ${o.acml_vol} 누적대금 ${o.acml_tr_pbmn} (${r1(num(o.acml_tr_pbmn) / 1e8)}억) 시가 ${o.stck_oprc}`); } catch (e) { console.log(`현재가 ${mk} 실패: ${e.message}`); }
      try { const m = await multiPrice([{ code }], mk); console.log(`멀티 ${mk}: ${JSON.stringify(m[0] || null)}`); } catch (e) { console.log(`멀티 ${mk} 실패: ${e.message}`); }
    }
    try { const j = await get("/uapi/domestic-stock/v1/quotations/inquire-daily-price", "FHKST01010400", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: code, FID_PERIOD_DIV_CODE: "D", FID_ORG_ADJ_PRC: "0" }); const d = (j.output || [])[0] || {}; console.log(`일별 J 오늘: ${JSON.stringify(d)}`); } catch (e) { console.log(`일별 실패: ${e.message}`); }
    try { const a = (await amountRank()).find((x) => x.code === code); console.log(`대금순위 행: ${JSON.stringify(a || null)}`); } catch (e) { console.log(`대금순위 실패: ${e.message}`); }
    try { const a = (await rateRank("0")).find((x) => x.code === code); console.log(`등락률순위 행: ${JSON.stringify(a || null)}`); } catch (e) { console.log(`등락률순위 실패: ${e.message}`); }
  } else if (cmd === "allprobe") await allProbe(+process.argv[3] || 1, +process.argv[4] || 10);
  else if (cmd === "allmin") for (const d of process.argv.length > 3 ? process.argv.slice(3) : [kDay()]) await allMin(d);
  else if (cmd === "snap") await snap();
  else if (cmd === "pre") await pre();
  else if (cmd === "history") await history(process.argv[3]);
  else if (cmd === "close") await close();
  else if (cmd === "closetest") await close(true);
  else if (cmd === "closebars") await closebars(process.argv.slice(3).join(" "));
  else if (cmd === "vsnap") await vsnap();
  else if (cmd === "asnap") await asnap();
  else if (cmd === "invtest") await invtest();
  else if (cmd === "inv") await inv(process.argv[3] || (kHM() >= "15:40" ? "close" : "est")); // 인자 없으면 시각으로(수동 실행용)
  else if (cmd === "ohlc") { const a = (await amountRank()).slice(0, 5); const m = await ohlcMap(a.map((x) => x.code)); for (const x of a) console.log(x.name, x.ret, x.close, JSON.stringify(m.get(x.code))); }
  else if (cmd === "nwstest") { const d = process.argv[3] || kDay(); const f = await ghRead(`intraday/kis-${d}.json`); const last = (f?.snaps || []).filter((x) => x.s?.length).pop(); const rows = await newsRows(d, [...(last?.s || []), ...(last?.up || []), ...(last?.dn || [])].map((r) => r[0])); const d8 = d.replace(/-/g, ""); for (const r of rows) { try { const b = (await dailyBars(r[0], d8, d8)).find((x) => x[0] === d8); if (b) r[3] = b[5]; } catch {} } /* 밤엔 멀티시세 대금이 이상해서(시험용) 일봉 대금으로 */ console.log(`[특징주] 종목 ${rows.length}: ${rows.map((r) => `${r[1]} ${r[2]}% ${r[3]}억`).join(", ")}`); await ghWrite(`intraday/nws-test-${d}.json`, JSON.stringify({ t: kHM(), nws: rows }), `특징주 종목 시세 시험 ${d}`); }
  else if (cmd === "hshbars") await hshbars(process.argv[3]);
  else if (cmd === "longbars") await longbars(process.argv[3]);
  else if (cmd === "allbars") await allbars(process.argv[3]);
  else if (cmd === "newsreact") await newsreact(process.argv.slice(3).join(" "));
  else if (cmd === "outcome") await outcome(process.argv.slice(3).join(" "));
  else if (cmd === "closebet") await closebet(process.argv.slice(3).join(" "));
  else if (cmd === "open930") await open930(process.argv.slice(3).join(" "));
  else if (cmd === "breadth") await breadth(process.argv[3]);
  else if (cmd === "warnbars") await warnbars();
  else if (cmd === "warnstate") await warnstate();
  else if (cmd === "tgflow") await tgflow();
  else if (cmd === "tgflowtest") await tgflow(true);
  else if (cmd === "tgwarn") await tgwarn(process.argv[3], process.argv[4]);
  else if (cmd === "warnpred") { const a = process.argv[3] || "live"; await (a === "test" ? warnpred("final", process.argv[4]) : warnpred(a)); }
  else if (cmd === "views") { await token(); { const j = await get("/uapi/domestic-stock/v1/quotations/inquire-asking-price-exp-ccn", "FHKST01010200", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: "005930" }); const o = j.output2 || {}; console.log(`예상체결 필드: ${Object.entries(o).filter(([k]) => /antc|prdy|ctrt/.test(k)).map(([k, v]) => `${k}=${v}`).join(" ")}`); } const { view: v } = await viewRank(); console.log(`조회순위: ${v.length}종목 · ${v.map((x) => `${x[1]} ${x[2]}%`).join(", ")}`); }
  else await probe();
} catch (e) {
  console.error(`실패: ${e.message}`);
  process.exit(e.kisNet ? NET_EXIT : 1);
}
