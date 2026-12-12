import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { blankFamilyHealth, saveFamilyHealth } from "../lib/family-health.ts";
import { handleMuseJr } from "../lib/muse-jr.ts";

test("Muse credentials and projections enforce task, note, calendar, health and refresh boundaries", async (context) => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    for (const file of ["0005_lethal_mystique.sql", "0006_woozy_the_fallen.sql", "0009_safe_barracuda.sql", "0011_third_invaders.sql", "0012_operation_deletions.sql", "0013_weekly_report_kind.sql"])
      sqlite.exec(readFileSync(new URL("../drizzle/" + file, import.meta.url), "utf8"));
    const DB = {
      prepare(sql) {
        let args;
        const stmt = sqlite.prepare(sql);
        return {
          bind(...values) { args = values; return this; },
          async first() { return stmt.get(...args) ?? null; },
          async all() { return { results: stmt.all(...args) }; },
          async run() { return { meta: { changes: stmt.run(...args).changes } }; },
        };
      },
      async batch(statements) {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        return results;
      },
    };
    const token = "a".repeat(43), owner = "owner@example.test";
    const env = { DB, OPS_OWNER_EMAIL: owner, MUSE_LIVE_KEY_SHA256: Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))).toString("hex"), MUSE_LIVE_EXPIRES: "2099-01-01T00:00:00Z" };
    const invoke = (query, method = "GET", payload, key = token, runtime = env) => handleMuseJr(new Request(`https://test.example/api/muse-jr?resource=${query}`, {
      method, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: payload === undefined ? undefined : JSON.stringify(payload),
    }), runtime);
    for (const result of [await invoke("health", "GET", undefined, "b".repeat(43)), await invoke("tasks", "GET", undefined, token, { ...env, MUSE_LIVE_EXPIRES: "2000-01-01" })])
      assert.equal(result.status, 401);
    assert.equal((await invoke("tax")).status, 404);
    assert.equal((await invoke("notes&kind=weekly_report")).status, 400);
    assert.equal((await invoke("calendar", "PATCH", {})).status, 405);
    assert.equal((await invoke("health", "POST", {})).status, 405);
    assert.equal((await invoke("tasks", "DELETE")).status, 405);
    assert.equal((await invoke("notes", "PATCH", {})).status, 405);

    const requestId = crypto.randomUUID();
    const task = { requestId, title: "Fixture task", dueDate: "2026-11-28" };
    const created = await invoke("tasks", "POST", task);
    assert.equal(created.status, 201);
    assert.equal(created.headers.get("cache-control"), "private, no-store");
    const { task: { id } } = await created.json();
    const insert = sqlite.prepare("INSERT INTO ops_items (id,source_id,owner_email,external_id,title,body,occurred_at,kind,status,due_at,updated_at) VALUES (?,?,?,?,?,'NOT-SHARED','2026-11-20',?,'todo','2026-11-28','2026-11-20')");
    const ambiguous = crypto.randomUUID(), event = crypto.randomUUID();
    insert.run(ambiguous, `${owner}:manual`, owner, ambiguous, "Old date-only item", "task");
    insert.run(event, `${owner}:manual`, owner, "event:f", "Fixture calendar event", "event");
    insert.run(crypto.randomUUID(), `${owner}:manual`, "other@example.test", "task:f", "Other owner's task", "task");
    assert.equal((await invoke("tasks", "POST", task)).status, 201);
    assert.equal((await invoke("tasks", "PATCH", { id: ambiguous, complete: true })).status, 403);
    assert.equal((await invoke("tasks", "PATCH", { id: event, complete: true })).status, 404);
    assert.equal((await invoke("tasks", "PATCH", { id, dueDate: "2026-11-29", expectedDueAt: null })).status, 409);
    assert.equal((await invoke("tasks", "PATCH", { id, dueDate: "2026-11-29", expectedDueAt: "2026-11-28" })).status, 200);
    assert.equal((await invoke("tasks", "PATCH", { id, complete: true, title: "changed" })).status, 400);
    assert.equal((await invoke("tasks", "PATCH", { id, complete: true })).status, 200);
    const { tasks } = await (await invoke("tasks")).json();
    assert.deepEqual(tasks.map(t => t.title).sort(), ["Fixture task", "Old date-only item"]);
    assert.equal(tasks.find(t => t.id === id).status, "done");

    const note = { requestId: crypto.randomUUID(), title: "Fixture note", body: "Memo text" };
    assert.equal((await invoke("notes", "POST", { ...note, kind: "weekly_report" })).status, 400);
    assert.equal((await invoke("notes", "POST", note)).status, 201);
    assert.equal((await invoke("notes", "POST", { ...note, body: "Overwrite" })).status, 409);
    const insertNote = sqlite.prepare("INSERT INTO ops_notes (id,owner_email,title,body,kind,version,created_at,updated_at) VALUES (?,?,?,? ,?,1,'2026-11-20','2026-11-20')");
    insertNote.run(crypto.randomUUID(), owner, "Private report", "Not a memo", "weekly_report");
    insertNote.run(crypto.randomUUID(), owner, "店铺 BAS 签署记录｜2026 年 7–9 月", "期间：2026-07-01 至 2026-09-30\n签署完成邮件：fixture", "note");
    assert.deepEqual((await (await invoke("notes")).json()).notes.map(n => n.title), ["Fixture note"]);

    const makeHealth = (member, consent) => ({ ...blankFamilyHealth(member), consent, requestId: crypto.randomUUID(), medicalHistory: "Fixture history",
      appointments: [{ key: crypto.randomUUID(), title: "Fixture visit", startsAt: "2026-11-23", endsAt: null, status: "booked", practitioner: "Clinic", location: "", privateNote: "NOT-SHARED" }] });
    await saveFamilyHealth(DB, owner, makeHealth("taylor", "self"));
    await saveFamilyHealth(DB, owner, makeHealth("alex", "granted"));
    sqlite.exec("UPDATE family_health_revisions SET consent='pending' WHERE record_id LIKE '%:alex'");
    const source = sqlite.prepare("INSERT INTO ops_sources (id,owner_email,provider,label,feed_url) VALUES (?,?,?,?,?)");
    const saveCalendarNote = sqlite.prepare("UPDATE ops_items SET next_step=?,end_at=?,source_url=? WHERE id=?");
    const handoffNote = "退租人：住客甲\n退房日清洁负责人：清洁员乙";
    for (const [provider, kind] of [["airbnb_ical", "reservation"], ["booking_ical", "blocked"], ["vrbo_ical", "reservation"]]) {
      source.run(provider, owner, provider, "虚构房源", "https://example.test/PRIVATE-FEED");
      insert.run(provider, provider, owner, provider, "原始房态 NOT-SHARED", kind);
      saveCalendarNote.run(provider === "airbnb_ical" ? handoffNote : "", "2026-11-29", "https://example.test/PRIVATE-SOURCE-LINK", provider);
    }
    const marker = sqlite.prepare("INSERT INTO calendar_icon_days (owner_email,day,icon_key,created_at) VALUES (?,?,?,'2026-11-01')");
    for (const day of ["2026-10-31", "2026-11-28", "2026-11-29", "2026-11-30"]) marker.run(owner, day, "night-shift");
    marker.run(owner, "2026-10-31", "day-shift");
    marker.run(owner, "2026-11-26", "day-shift");
    marker.run(owner, "2026-11-27", "day-shift");
    marker.run(owner, "2026-11-25", "iph-shift");
    marker.run(owner, "2026-11-25", "training");
    marker.run(owner, "2026-11-25", "wheat");
    marker.run("other@example.test", "2026-11-21", "night-shift");
    const manualShift = crypto.randomUUID();
    insert.run(manualShift, `${owner}:manual`, owner, "event:shift", "HW 白班", "event");
    sqlite.prepare("UPDATE ops_items SET due_at=?,end_at=?,next_step=? WHERE id=?")
      .run("2026-11-27T07:15:00+10:00", "2026-11-27T19:30:00+10:00", "已手工确认的班次", manualShift);

    const calendar = await (await invoke("calendar&month=2026-11")).text();
    const { items } = JSON.parse(calendar);
    const shifts = items.filter(i => i.kind === "shift");
    const night = shifts.filter(i => i.title === "GE · 夜班");
    assert.deepEqual(night.map(i => [i.date,i.startsAt,i.endsAt]), [
      ["2026-10-31","2026-10-31T19:00:00+10:00","2026-11-01T07:30:00+10:00"],
      ["2026-11-28","2026-11-28T19:00:00+10:00","2026-11-29T07:30:00+10:00"],
      ["2026-11-29","2026-11-29T19:00:00+10:00","2026-11-30T07:30:00+10:00"],
      ["2026-11-30","2026-11-30T19:00:00+10:00","2026-12-01T07:30:00+10:00"],
    ]);
    const white = shifts.find(i => i.title === "HW · 白班"), iph = shifts.find(i => i.title === "IPH 班");
    assert.deepEqual([white.date,white.startsAt,white.endsAt], ["2026-11-26","2026-11-26T07:00:00+10:00","2026-11-26T19:30:00+10:00"]);
    assert.deepEqual([iph.date,iph.startsAt,iph.endsAt], ["2026-11-25","2026-11-25",null]);
    assert.equal(shifts.length, 6);
    assert.ok(shifts.every(i => i.source === "日历排班" && i.notes === ""));
    assert.equal(items.find(i => i.id === manualShift).notes, "已手工确认的班次");
    const december = await (await invoke("calendar&month=2026-12")).json();
    assert.deepEqual(december.items.filter(i => i.kind === "shift"), night.slice(-1));
    assert.deepEqual((await (await invoke("tasks")).json()).tasks, tasks);
    const airbnb = items.find(i => i.id === "airbnb_ical");
    assert.equal(airbnb.title, "虚构房源");
    assert.equal(airbnb.endsAt, "2026-11-29");
    assert.equal(airbnb.notes, handoffNote);
    assert.equal(airbnb.source, "Airbnb");
    assert.equal(items.find(i => i.id === "booking_ical").source, "Booking.com");
    assert.equal(items.find(i => i.id === "booking_ical").notes, "");
    assert.equal(items.find(i => i.id === "vrbo_ical").source, "Stayz");
    assert.equal(items.find(i => i.title === "Fixture calendar event").source, "我的安排");
    const visit = items.find(i => i.title.includes("Fixture visit"));
    assert.equal(visit.source, "健康预约");
    assert.equal(visit.notes, "");
    assert.doesNotMatch(calendar, /Alex|Fixture history|NOT-SHARED|source_id|PRIVATE-FEED|PRIVATE-SOURCE-LINK|Clinic/);
    const { profiles } = await (await invoke("health&member=taylor")).json();
    assert.equal(profiles[0].medicalHistory, "Fixture history");
    assert.equal(Object.hasOwn(profiles[0].appointments[0], "privateNote"), false);
    assert.deepEqual((await (await invoke("health&member=alex")).json()).profiles, []);

    const feed = sqlite.prepare("UPDATE ops_sources SET feed_url=? WHERE id=?");
    feed.run("https://www.airbnb.com/calendar/ical/airbnb.ics", "airbnb_ical");
    feed.run("https://ical.booking.com/v1/export?t=fixture", "booking_ical");
    feed.run("https://www.vrbo.com/icalendar/abc123.ics", "vrbo_ical");
    source.run("paused", owner, "airbnb_ical", "Paused", "https://www.airbnb.com/calendar/ical/paused.ics");
    sqlite.exec("UPDATE ops_sources SET enabled=0 WHERE id='paused'");
    source.run("other-rental", "other@example.test", "airbnb_ical", "Other", "https://www.airbnb.com/calendar/ical/other.ics");
    source.run("out-of-scope", owner, "apple_messages", "Other feed type", "https://ical.booking.com/v1/export?t=outside");
    sqlite.prepare("INSERT INTO ops_deleted_items (id,owner_email,source_id,external_id) VALUES (?,?,?,?)")
      .run("deleted", owner, "booking_ical", "already-deleted");

    const ics = (...uids) => "BEGIN:VCALENDAR\n" + uids.map(uid =>
      "BEGIN:VEVENT\nUID:" + uid + "\nDTSTART;VALUE=DATE:20261128\nDTEND;VALUE=DATE:20261130\nSUMMARY:Reserved\nEND:VEVENT\n"
    ).join("") + "END:VCALENDAR";
    const fetchMock = context.mock.method(globalThis, "fetch", async address => {
      const url = new URL(address);
      if (url.pathname.endsWith("/airbnb.ics")) return new Response(ics("airbnb_ical"));
      if (url.searchParams.get("t") === "fixture") return new Response(ics("booking-incoming", "already-deleted"));
      if (url.hostname === "www.vrbo.com") return new Response("Unavailable", { status: 502 });
      assert.fail("Unexpected calendar source");
    });
    assert.equal((await invoke("refresh", "POST", {}, "b".repeat(43))).status, 401);
    assert.equal((await invoke("refresh", "POST", {}, token, { ...env, MUSE_LIVE_EXPIRES: "2000-01-01" })).status, 401);
    assert.equal((await invoke("refresh")).status, 405);
    assert.equal((await invoke("refresh", "PATCH", {})).status, 405);
    assert.equal((await invoke("refresh&id=paused", "POST", {})).status, 400);
    assert.equal((await invoke("refresh&resource=calendar", "POST", {})).status, 400);
    assert.equal((await invoke("refresh", "POST", { url: "https://example.test/override.ics" })).status, 400);
    assert.equal(fetchMock.mock.callCount(), 0);

    const refreshed = await invoke("refresh", "POST");
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await refreshed.json(), { ok: false, updated: 2, succeededSources: 2, failedSources: 1 });
    assert.deepEqual(fetchMock.mock.calls.map(call => new URL(call.arguments[0]).hostname).sort(),
      ["ical.booking.com", "www.airbnb.com", "www.vrbo.com"]);
    const updatedCalendar = (await (await invoke("calendar&month=2026-11")).json()).items;
    assert.equal(updatedCalendar.find(i => i.id === "airbnb_ical").notes, handoffNote);
    assert.equal(updatedCalendar.find(i => i.id === "airbnb_ical").endsAt, "2026-11-30");
    assert.equal(updatedCalendar.find(i => i.id === "vrbo_ical").endsAt, "2026-11-29");
    const retried = await invoke("refresh", "POST", {});
    assert.deepEqual(await retried.json(), { ok: false, updated: 2, succeededSources: 2, failedSources: 1 });
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM ops_items WHERE external_id='booking-incoming'").get().n, 1);
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM ops_items WHERE external_id='already-deleted'").get().n, 0);
    sqlite.prepare("UPDATE ops_sources SET enabled=0 WHERE owner_email=? AND feed_url IS NOT NULL").run(owner);
    const noSources = await invoke("refresh", "POST");
    assert.deepEqual(await noSources.json(), { ok: true, updated: 0, succeededSources: 0, failedSources: 0 });
    assert.equal(fetchMock.mock.callCount(), 6);
  } finally { sqlite.close(); }
});
