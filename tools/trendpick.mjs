// 뉴스 관심도에서 겹치는 기사 거르기 (tools/trend.mjs 가 씀)
// 2026-12-23: 휴머노이드 목록 세 줄이 모두 제목 '사람처럼'(같은 시각에 잡힌 연합뉴스 사진 3장으로 추정)으로 채워지고 3건으로 세어졌음
//  · 사진 한 장짜리 기사는 세지도 보여주지도 않음 (같은 행사 사진이 장마다 한 건씩 올라옴)
//  · 같은 언론사가 같은 제목으로 여러 번 올린 기사는 한 건으로 셈
//  · 화면의 최신 기사 3줄은 언론사가 달라도 같은 제목이면 한 번만
const PHOTO_URL = /yna\.co\.kr\/view\/PYH\d|newsis\.com\/view\/NISI\d|news1\.kr\/photos\//i;
const PHOTO_TITLE = /^\s*[[<(【]\s*(포토|사진|화보)/;
export const isPhoto = (x) => PHOTO_URL.test(x.link) || PHOTO_TITLE.test(x.title);

const titleKey = (s) => String(s || "").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const host = (u) => { try { return new URL(u).hostname.replace(/^(www|m)\./, ""); } catch { return u; } };

// 같은 언론사 + 같은 제목은 가장 먼저 나온 것만 남김
export function dropRepeats(items) {
  const first = new Map();
  for (const x of [...items].sort((a, b) => a.t - b.t)) {
    const k = host(x.link) + "|" + (titleKey(x.title) || x.link);
    if (!first.has(k)) first.set(k, x);
  }
  return [...first.values()];
}

// 화면에 보여줄 최신 기사 n건. 새 기사가 모자라면 지난번 목록(prev)으로 채움
export function pickLatest(items, prev = [], n = 3) {
  const out = [], seen = new Set();
  for (const x of [...items, ...prev].filter((x) => !isPhoto(x)).sort((a, b) => b.t - a.t)) {
    const k = titleKey(x.title) || x.link;
    if (seen.has(k)) continue;
    seen.add(k); out.push({ t: x.t, title: x.title, link: x.link });
    if (out.length === n) break;
  }
  return out;
}
