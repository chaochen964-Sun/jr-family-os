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

test("server-renders 杰克宝石 and finance navigation", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /杰克宝石/);
  assert.match(html, /财务/);
  assert.match(html, /我的日程 Agenda/);
  assert.match(html, /class="topbar atelier-topbar"/);
  assert.match(html, /class="atelier-painting" aria-hidden="true"/);
  assert.match(html, /src="\/jr-starry-wheatfields.jpg"/);
  assert.match(html, /<button type="button" disabled="">开启动效<\/button>/);
  assert.match(html, /正在准备画面动效/);
  assert.equal((html.match(/>一键更新短租日历<\/button>/g)||[]).length,1);
  assert.match(html, /日历首页/);
  assert.match(html, /待安排日期/);
  const mobileNav = html.match(/<nav class="mobile-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(mobileNav, "mobile navigation is server-rendered");
  assert.equal((mobileNav.match(/<button/g) || []).length, 9, "all remaining destinations are reachable");
  assert.equal((mobileNav.split("<details")[0].match(/<button/g) || []).length, 4, "four daily destinations before More");
  assert.equal((mobileNav.match(/aria-current="page"/g) || []).length, 1);
  assert.match(mobileNav, /<summary[^>]*>[\s\S]*?>更多<\/span>/);
  for (const label of ["总管周报", "Action Lab", "经营", "家庭记事", "AI 参谋"]) assert.ok(mobileNav.includes(label));
  assert.doesNotMatch(html, /知识与写作|财经双线|《国富论》/);
  assert.match(html, /花瓶打卡/);
  assert.match(html, /放花瓶/);
  assert.doesNotMatch(html, /class="agenda-activity-vase"/);
  assert.doesNotMatch(mobileNav, />人脉</);
  assert.match(html, /class="skip-content" href="#jr-main"/);
  assert.match(html, /<main id="jr-main" tabindex="-1"/);

  assert.doesNotMatch(html, /codex-preview/);
  assert.match(html, /<link[^>]*rel="apple-touch-icon"[^>]*href="\/jr-ring-apple-touch\.png"/);
  assert.match(html, /<link[^>]*rel="icon"[^>]*href="\/jr-ring-favicon\.png"/);
  assert.match(html, /<img[^>]*src="\/jr-ring-logo\.png"[^>]*alt="JR 红宝石戒指"/);
  assert.doesNotMatch(html, /(?:src|href)="\/(?:jr-ruby-icon|jr-ruby-touch|jr-mobile-icon-cobalt)\.png"/);
});
