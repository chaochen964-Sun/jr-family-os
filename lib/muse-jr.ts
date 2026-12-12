import { addDays, agendaStamp, localDay, shiftPreset } from "./agenda.ts";
import { getFamilyHealth, getHealthCalendar, healthDate, healthMembers, healthToday, validHealthMember } from "./family-health.ts";
import { listNotes, NoteError, saveNote } from "./notes.ts";
import { museBearer, museKeyMatches } from "./muse-access.ts";
import { syncRentalCalendars } from "./sync-rental-calendars.ts";

type Runtime = { DB: D1Database; OPS_OWNER_EMAIL?: string; MUSE_LIVE_KEY_SHA256?: string; MUSE_LIVE_EXPIRES?: string };
class RequestError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 400) { super(code); this.code = code; this.status = status; }
}
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const taskId = /^(?:(?:muse|note|capture):)?[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const bad = () => { throw new RequestError("invalid_parameters"); };
const dueDate = (v: unknown) => healthDate(v) ? v : bad();
type Task = { id: string; title: string; status: string; dueAt: string | null; editable: number };
type CalendarRow = { id: string; kind: string; title: string; startsAt: string; endsAt: string | null; status: string; notes: string; source: string };
// Older JR calendar entries and manual tasks sometimes share kind='task'. Only modify explicitly identified tasks.
const knownTask = "(external_id LIKE 'task:%' OR id LIKE 'muse:%' OR id LIKE 'note:%' OR id LIKE 'capture:%')";
const taskWhere = "owner_email=? AND source_id=? AND kind='task' AND status<>'ignored'";
const taskFields = `id,title,status,due_at AS dueAt,CASE WHEN end_at IS NULL AND ${knownTask} THEN 1 ELSE 0 END AS editable`;
const displayTask = (task: Task) => ({ ...task, editable: Boolean(task.editable) });
const pageSize = 50;

async function input(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new RequestError("expected_json", 415);
  const reader = request.body?.getReader();
  if (!reader) return bad();
  const decoder = new TextDecoder();
  let count = 0, raw = "";
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    count += chunk.value.length;
    if (count > 64_000) { await reader.cancel(); throw new RequestError("body_too_large", 413); }
    raw += decoder.decode(chunk.value, { stream: true });
  }
  try {
    const data = JSON.parse(raw + decoder.decode());
    return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : bad();
  } catch { return bad(); }
}
function onlyKeys(data: Record<string, unknown>, ...keys: string[]) {
  if (Object.keys(data).some(key => !keys.includes(key))) return bad();
}
function noExtra(params: URLSearchParams, ...keys: string[]) {
  const seen = new Set<string>();
  for (const [key] of params) {
    if (!keys.includes(key) || seen.has(key)) return bad();
    seen.add(key);
  }
}
function offsetOf(params: URLSearchParams) {
  const offset = params.get("offset") ?? "0";
  return /^\d{1,5}$/.test(offset) ? Number(offset) : bad();
}

export async function handleMuseJr(request: Request, env: Runtime): Promise<Response> {
  try {
    const method = request.method, token = museBearer(request);
    if (!(await museKeyMatches(token, env.MUSE_LIVE_KEY_SHA256, env.MUSE_LIVE_EXPIRES))) throw new RequestError("unauthorized", 401);
    const owner = env.OPS_OWNER_EMAIL?.toLowerCase();
    if (!owner || !env.DB) throw new RequestError("unavailable", 503);
    const db = env.DB, params = new URL(request.url).searchParams, resource = params.get("resource");
    if (resource === "refresh" && method === "POST") {
      noExtra(params, "resource");
      if (request.body !== null) onlyKeys(await input(request));
      const results = await syncRentalCalendars(db, owner);
      const succeeded = results.filter(r => r.ok);
      const failedSources = results.length - succeeded.length;
      return json({ ok: failedSources === 0, updated: succeeded.reduce((total, r) => total + (r.updated ?? 0), 0),
        succeededSources: succeeded.length, failedSources });
    }
    if (resource === "calendar" && method === "GET") {
      noExtra(params, "resource", "month");
      const month = params.get("month") ?? healthToday().slice(0, 7);
      if (!/^(19\d{2}|20\d{2})-(0[1-9]|1[0-2])$/.test(month)) return bad();
      const start = month + "-01", next = new Date(start + "T00:00:00Z");
      next.setUTCMonth(next.getUTCMonth() + 1);
      const end = next.toISOString().slice(0, 10);
      const [rows, health, shiftDays] = await Promise.all([
        db.prepare(`SELECT i.id,i.kind,CASE WHEN s.provider='manual' THEN i.title ELSE s.label END AS title,
          i.due_at AS startsAt,i.end_at AS endsAt,i.status,i.next_step AS notes,
          CASE s.provider WHEN 'airbnb_ical' THEN 'Airbnb' WHEN 'booking_ical' THEN 'Booking.com'
            WHEN 'vrbo_ical' THEN 'Stayz' ELSE '我的安排' END AS source
          FROM ops_items i JOIN ops_sources s ON s.id=i.source_id AND s.owner_email=i.owner_email
          WHERE i.owner_email=? AND s.enabled=1 AND i.status<>'ignored'
          AND ((s.provider='manual' AND i.kind IN ('event','task')) OR
            (s.provider IN ('airbnb_ical','booking_ical','vrbo_ical') AND i.kind IN ('reservation','blocked')))
          AND substr(i.due_at,1,10)<? AND substr(coalesce(i.end_at,i.due_at),1,10)>=?
          ORDER BY i.due_at,i.id LIMIT 501`).bind(owner, end, start).all<CalendarRow>(),
        getHealthCalendar(db, owner, month),
        // Include the prior month's last night shift when it runs into this month.
        db.prepare(`SELECT day,icon_key AS iconKey FROM calendar_icon_days WHERE owner_email=? AND day>=? AND day<?
          AND icon_key IN ('night-shift','day-shift','iph-shift') AND (day>=? OR icon_key='night-shift')
          ORDER BY day,icon_key`).bind(owner, addDays(start, -1), end, start).all<{ day: string; iconKey: "night-shift" | "day-shift" | "iph-shift" }>(),
      ]);
      const regular = rows.results.slice(0,500);
      const shiftName = (title: string) => title.replace(/[\s·]/g, "").toUpperCase();
      const shifts = shiftDays.results.flatMap(({ day, iconKey }) => {
        const preset = iconKey === "iph-shift" ? null : shiftPreset(iconKey === "night-shift" ? "GE" : "HW", day);
        const title = preset?.title ?? "IPH 班";
        // Prefer a timed manual event over an inferred copy of the same day's shift.
        if (regular.some(item => item.source === "我的安排" && shiftName(item.title) === shiftName(title) &&
          item.startsAt.length > 10 && item.endsAt && item.endsAt.length > 10 && localDay(item.startsAt) === day)) return [];
        return [{ id: `shift:${iconKey}:${day}`, kind: "shift", title, date: day,
          startsAt: preset ? agendaStamp(day, preset.start) : day, endsAt: preset ? agendaStamp(preset.endDate, preset.end) : null,
          status: "scheduled", notes: "", source: "日历排班" }];
      });
      const items = [...regular, ...health.items.filter(a => a.due_at && a.health_status !== "cancelled")
        .map(a => ({ id: a.id, title: a.title, kind: "appointment", startsAt: a.due_at, endsAt: a.end_at, status: a.health_status, notes: "", source: "健康预约" })), ...shifts];
      return json({ month, timezone: "Australia/Brisbane", items, truncated: rows.results.length > 500 || health.truncated });
    }
    if (resource === "health" && method === "GET") {
      noExtra(params, "resource", "member");
      const member = params.get("member");
      if (member !== null && !validHealthMember(member)) return bad();
      // Never share a pending family record; check the existing self/adult/guardian consent for each member.
      const profiles = (await Promise.all(healthMembers.filter(m => !member || m.key === member)
        .map(m => getFamilyHealth(db, owner, m.key)))).filter(p => p &&
          (p.member === "baby" ? p.consent === "guardian" : p.consent === "granted" || (p.member === "taylor" && p.consent === "self")));
      return json({ profiles: profiles.flatMap(p => !p ? [] : member ?
        [{ ...p, appointments: p.appointments.map(({ privateNote: _private, ...appointment }) => appointment) }] :
        [{ member: p.member, displayName: p.displayName }]) });
    }
    if (resource === "notes") {
      noExtra(params, "resource", ...(method === "GET" ? ["offset"] : []));
      if (method === "GET") {
        const offset = offsetOf(params), list = await listNotes(db, owner, offset, "note");
        return json({ ...list, nextOffset: list.hasMore ? offset + list.notes.length : null });
      }
      if (method === "POST") {
        const data = await input(request);
        onlyKeys(data, "requestId", "title", "body");
        // The existing version check accepts only a new note or an identical retry.
        const note = await saveNote(db, owner, { id: data.requestId, title: data.title ?? "", body: data.body, version: 0 }, "note");
        return json({ note }, 201);
      }
    }
    if (resource === "tasks") {
      noExtra(params, "resource", ...(method === "GET" ? ["offset"] : []));
      const source = `${owner}:manual`;
      if (method === "GET") {
        const offset = offsetOf(params);
        const rows = await db.prepare(`SELECT ${taskFields} FROM ops_items WHERE ${taskWhere}
          ORDER BY occurred_at DESC,id DESC LIMIT ${pageSize + 1} OFFSET ?`).bind(owner, source, offset).all<Task>();
        return json({ tasks: rows.results.slice(0, pageSize).map(displayTask), nextOffset: rows.results.length > pageSize ? offset + pageSize : null });
      }
      const lookup = (id: string) => db.prepare(`SELECT ${taskFields} FROM ops_items WHERE ${taskWhere} AND id=?`).bind(owner, source, id).first<Task>();
      if (method === "POST") {
        const data = await input(request);
        onlyKeys(data, "requestId", "title", "dueDate");
        if (typeof data.requestId !== "string" || !uuid.test(data.requestId) || typeof data.title !== "string" || !data.title.trim() || data.title.length > 300) return bad();
        const title = data.title.trim(), due = data.dueDate == null ? null : dueDate(data.dueDate);
        const id = `muse:${data.requestId.toLowerCase()}`, now = new Date().toISOString();
        await db.batch([
          db.prepare("INSERT INTO ops_sources (id,owner_email,provider,label,status) VALUES (?,?,'manual','我的安排','connected') ON CONFLICT(id) DO NOTHING").bind(source, owner),
          db.prepare(`INSERT INTO ops_items (id,source_id,owner_email,external_id,title,body,occurred_at,kind,status,due_at,updated_at)
            SELECT ?,?,?,?,?,'',?,'task','todo',?,? WHERE NOT EXISTS (SELECT 1 FROM ops_deleted_items WHERE id=? AND owner_email=?) ON CONFLICT(id) DO NOTHING`)
            .bind(id, source, owner, id, title, now, due, now, id, owner),
        ]);
        const saved = await lookup(id);
        if (!saved || saved.title !== title || saved.dueAt !== due) throw new RequestError("task_conflict", 409);
        return json({ task: displayTask(saved) }, 201);
      }
      if (method === "PATCH") {
        const data = await input(request);
        if (typeof data.id !== "string" || !taskId.test(data.id)) return bad();
        const id = data.id, now = new Date().toISOString(), complete = data.complete === true;
        onlyKeys(data, "id", ...(complete ? ["complete"] : ["dueDate", "expectedDueAt"]));
        const old = await lookup(id);
        if (!old) throw new RequestError("not_found", 404);
        if (!old.editable) throw new RequestError("task_read_only", 403);
        if (complete && old.status === "done") return json({ task: displayTask(old) });
        if (old.status === "done") throw new RequestError("task_conflict", 409);
        const condition = `${taskWhere} AND id=? AND ${knownTask} AND end_at IS NULL AND status<>'done'`;
        const update = complete
          ? db.prepare(`UPDATE ops_items SET status='done',updated_at=? WHERE ${condition}`).bind(now, owner, source, id)
          : (() => {
            const day = dueDate(data.dueDate);
            if (data.expectedDueAt !== old.dueAt) throw new RequestError("task_conflict", 409);
            return db.prepare(`UPDATE ops_items SET due_at=?,updated_at=? WHERE ${condition} AND due_at IS ?`)
              .bind(day + (old.dueAt?.slice(10) ?? ""), now, owner, source, id, old.dueAt);
          })();
        if (!(await update.run()).meta.changes) throw new RequestError("task_conflict", 409);
        const saved = await lookup(id);
        if (!saved) throw new RequestError("task_conflict", 409);
        return json({ task: displayTask(saved) });
      }
    }
    if (["calendar", "health", "notes", "tasks", "refresh"].includes(resource ?? "")) throw new RequestError("method_not_allowed", 405);
    throw new RequestError("unknown_resource", 404);
  } catch (error) {
    if (error instanceof RequestError) return json({ error: error.code }, error.status);
    if (error instanceof NoteError) return json({ error: error.status === 409 ? "note_conflict" : "invalid_note" }, error.status);
    return json({ error: "unavailable" }, 503);
  }
}
