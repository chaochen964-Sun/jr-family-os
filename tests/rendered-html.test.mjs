import assert from "node:assert/strict";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} });
}

test("server-renders 家庭 OS 模板 and finance navigation", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /家庭 OS 模板/);
  assert.match(html, /财务/);
  assert.match(html, /我的日程 Agenda/);
  assert.equal((html.match(/>一键更新短租日历<\/button>/g)||[]).length,1);
  assert.match(html, /日历首页/);
  assert.match(html, /待安排日期/);
  assert.doesNotMatch(html, /codex-preview/);
  assert.match(html, /href="\/icon\.svg"/);
});
