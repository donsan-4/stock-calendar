import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { linkKey, isPersonal } from "../tools/ticklink.mjs";

test("돈쏠림 링크 열쇠는 중계 서버, 수집 서버와 같은 식", () => {
  assert.equal(linkKey("t", "view"), createHmac("sha256", "t").update("donsan-tick-view-v1").digest("hex"));
  assert.match(readFileSync(new URL("../relay/src/tick.js", import.meta.url), "utf8"), /donsan-tick-\$\{what\}-v1/);
  assert.match(readFileSync(new URL("../server/kiwoom/src/donsan_tick.py", import.meta.url), "utf8"), /donsan-tick-\{what\}-v1/);
});
test("링크는 개인 채팅에만 보냄", () => {
  for (const c of ["@donsan4", "-1001234567890", ""]) assert.equal(isPersonal(c), false);
  assert.equal(isPersonal("123456789"), true);
});
