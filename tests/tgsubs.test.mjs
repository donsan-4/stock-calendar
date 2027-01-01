// 텔방 구독자 수 매일 쌓기(tools/tgsubs.mjs): 채널 쪽에서 숫자 읽기, 같은 날 덮어쓰기, 요약 한 줄
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSubs, readCsv, upsert, toCsv, subsLine } from "../tools/tgsubs.mjs";

test("채널 쪽 구독자 수: 띄어 쓴 천 단위와 쉼표 모두 숫자로", () => {
  assert.equal(parseSubs('<div class="tgme_page_extra">663 subscribers</div>'), 663);
  assert.equal(parseSubs('<div class="tgme_page_extra">1 234 subscribers</div>'), 1234);
  assert.equal(parseSubs('<div class="tgme_page_extra">구독자 1,234명</div>'), 1234);
});

test("구독자 글자가 없거나 쪽이 다르면 null (엉뚱한 숫자를 넣지 않음)", () => {
  assert.equal(parseSubs('<div class="tgme_page_extra">@donsan4</div>'), null);
  assert.equal(parseSubs("<html></html>"), null);
  assert.equal(parseSubs(""), null);
});

test("같은 날은 덮어쓰고 날짜순으로, CSV 왕복", () => {
  let rows = upsert([{ date: "2027-01-02", subs: 700 }], "2027-01-01", 690);
  rows = upsert(rows, "2027-01-02", 705);
  assert.deepEqual(rows, [{ date: "2027-01-01", subs: 690 }, { date: "2027-01-02", subs: 705 }]);
  assert.deepEqual(readCsv(toCsv(rows)), rows);
});

test("요약 한 줄: 직전 기록과 7일 전 대비", () => {
  const rows = [{ date: "2026-12-26", subs: 663 }, { date: "2027-01-01", subs: 690 }, { date: "2027-01-02", subs: 705 }];
  assert.equal(subsLine(rows), "텔방 구독자 705명 (직전 기록 01.01 대비 +15, 7일 전 대비 +42)");
  assert.equal(subsLine([{ date: "2027-01-02", subs: 705 }]), "텔방 구독자 705명");
  assert.equal(subsLine([]), null);
});
