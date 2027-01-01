// 여러 화면이 같이 읽는 자료 파일은 버전 꼬리표도 같아야 함(12-29 사용자 "1위 원전 맞냐": 그날 묶음을 고친 PR이 tick.html만 빼고 올려 돈쏠림 추적이 옛 묶음으로 순위를 매김)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const PAGES = ["index.html", "race.html", "radar.html", "tick.html"], FILES = ["data/sectormap.js", "radar.js", "theme-color.js", "data/themes-hist.js"];
test("테마를 정하는 파일은 화면마다 같은 버전으로 읽는다", () => {
  for (const f of FILES) {
    const seen = {};
    for (const p of PAGES) { const m = fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8").match(new RegExp(`src="${f.replace(/[.]/g, "\\.")}(\\?v=[^"]*)?"`)); if (m) seen[p] = m[1] || ""; }
    assert.equal(new Set(Object.values(seen)).size <= 1, true, `${f} 버전이 화면마다 다름: ${JSON.stringify(seen)}`);
  }
});
