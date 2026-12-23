// 뉴스 관심도: 사진 기사·같은 제목 반복 거르기 (tools/trendpick.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import { isPhoto, dropRepeats, pickLatest } from "../tools/trendpick.mjs";

const yna = (n, t) => ({ t, title: "'사람처럼'", link: `https://www.yna.co.kr/view/PYH2026122319${n}00053?input=1196m` });

test("사진 기사만 거르고 일반 기사는 둔다", () => {
  assert.ok(isPhoto(yna(63, 1)));
  assert.ok(isPhoto({ title: "휴머노이드 로봇", link: "https://www.newsis.com/view/NISI20261222_0002327388" }));
  assert.ok(isPhoto({ title: "휴머노이드 로봇", link: "https://www.news1.kr/photos/8277346" }));
  assert.ok(isPhoto({ title: "[포토] 스페이스X 로켓 1·2단 전부회수 첫 성공", link: "https://www.etnews.com/20261223000010" }));
  assert.ok(!isPhoto({ title: "휴머노이드 상용화", link: "https://www.newsis.com/view/NISX20261223_0003921202" }));
  assert.ok(!isPhoto({ title: "휴머노이드 상용화", link: "https://www.yna.co.kr/view/AKR20261223161100017?input=1195m" }));
  assert.ok(!isPhoto({ title: "포토레지스트 국산화", link: "https://www.etnews.com/1" }));
});

test("같은 언론사의 같은 제목은 한 건, 다른 언론사는 따로 센다", () => {
  const a = { t: 2, title: "'마이풀' 해킹…", link: "https://www.dailysecu.com/a?idxno=210447" };
  const b = { t: 1, title: "'마이풀' 해킹…", link: "https://www.dailysecu.com/a?idxno=210446" };
  const c = { t: 3, title: "'마이풀' 해킹…", link: "https://www.boannews.com/1" };
  assert.deepEqual(dropRepeats([a, b, c]), [b, c]);
});

test("최신 기사 3줄은 제목이 겹치지 않고, 모자라면 지난 목록으로 채운다", () => {
  const hr = (t, h) => ({ t, title: "[인사] 한국수력원자력", link: `https://${h}/1` });
  const prev = [yna(65, 9), { t: 2, title: "가", link: "https://a/1" }, { t: 1, title: "나", link: "https://b/1" }];
  assert.deepEqual(pickLatest([hr(5, "x"), hr(4, "y")], prev).map((x) => x.title), ["[인사] 한국수력원자력", "가", "나"]);
});
