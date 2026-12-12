import {isVaseMarkKey, vaseFlowerChoices, vaseKey, type VaseMark} from './activity-vase.ts';

export const calendarIcons = [
  {key: 'jr-ring', name: 'JR 戒指', label: '家庭纪念日'},
  {key: 'red-bin', name: '红盖垃圾桶', label: '推红盖垃圾桶'},
  {key: 'sunflower', name: '向日葵', label: '向日葵'},
  {key: 'potatoes', name: '土豆', label: '土豆'},
  {key: 'wheat', name: '麦穗', label: '麦穗'},
  // Keep the persisted key so existing dates and custom meanings survive the artwork swap.
  {key: 'iris', name: '星夜漩涡', label: '星夜漩涡'},
  {key: 'cypress', name: '白梅花枝', label: '白梅花枝'},
  {key: 'day-shift', name: '白班', label: '白班'},
  {key: 'night-shift', name: '夜班', label: '夜班'},
  {key: 'iph-shift', name: 'IPH 班', label: 'IPH 班'},
  {key: 'training', name: '培训', label: '培训'},
] as const;
export type CalendarIconKey = typeof calendarIcons[number]['key'];
const calendarIconOverrides: Partial<Record<CalendarIconKey, string>> = {
  'jr-ring': '/jr-ring-logo.png',
  iris: '/calendar-icons/starry-swirl.png',
  cypress: '/calendar-icons/plum-branch.png',
  'day-shift': '/calendar-icons/day-shift-full.svg',
  'night-shift': '/calendar-icons/night-shift-full.svg',
  'iph-shift': '/calendar-icons/iph-shift-single.svg',
  training: '/calendar-icons/training-full.svg',
};
export const calendarIconImage = (key: CalendarIconKey) => calendarIconOverrides[key] ?? `/calendar-icons/${key}.png`;
export type CalendarIconMeaning = {key: CalendarIconKey; name: string; label: string; version: number};
export type CalendarIconDay = {day: string; iconKey: CalendarIconKey};
export type CalendarIconData = {month: string; meanings: CalendarIconMeaning[]; days: CalendarIconDay[]; vaseMarks: VaseMark[]};
export class CalendarIconError extends Error {
  status: number;
  constructor(message: string, status = 400) {super(message); this.status = status;}
}
function iconKey(value: unknown): CalendarIconKey {
  if (!calendarIcons.some(icon => icon.key === value)) throw new CalendarIconError('请选择图标栏中的图标');
  return value as CalendarIconKey;
}
export function calendarIconMonth(value: unknown): string {
  if (typeof value !== 'string' || !/^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])$/.test(value)) throw new CalendarIconError('请选择有效月份（1900–2199 年）');
  return value;
}
export function calendarIconDay(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new CalendarIconError('请选择有效日期');
  calendarIconMonth(value.slice(0, 7));
  const parsed = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new CalendarIconError('请选择有效日期');
  return value;
}
export async function readCalendarIcons(db: D1Database, owner: string, input: unknown): Promise<CalendarIconData> {
  const month = calendarIconMonth(input);
  const [meanings, days] = await Promise.all([
    db.prepare('SELECT icon_key,label,version FROM calendar_icon_meanings WHERE owner_email=?').bind(owner).all<{icon_key: string; label: string; version: number}>(),
    db.prepare('SELECT day,icon_key AS iconKey FROM calendar_icon_days WHERE owner_email=? AND day>=? AND day<=? ORDER BY day,icon_key').bind(owner, month + '-01', month + '-31').all<{day: string; iconKey: string}>(),
  ]);
  return {month, meanings: calendarIcons.map(icon => {
    const saved = meanings.results.find(row => row.icon_key === icon.key);
    return {...icon, label: saved?.label ?? icon.label, version: saved?.version ?? 0};
  }), days: days.results.filter((row): row is CalendarIconDay => calendarIcons.some(icon => icon.key === row.iconKey)),
    vaseMarks: days.results.filter((row): row is VaseMark => isVaseMarkKey(row.iconKey)),
  };
}

async function savePlacement<Key extends string>(db: D1Database, owner: string, day: string, key: Key, present: boolean) {
  // Explicit desired state and a compound primary key make double taps/retries safe.
  if (present) await db.prepare('INSERT INTO calendar_icon_days (owner_email,day,icon_key,created_at) VALUES (?,?,?,?) ON CONFLICT(owner_email,day,icon_key) DO NOTHING').bind(owner, day, key, new Date().toISOString()).run();
  else await db.prepare('DELETE FROM calendar_icon_days WHERE owner_email=? AND day=? AND icon_key=?').bind(owner, day, key).run();
  return {day, iconKey: key, present};
}
export async function setCalendarIconDay(db: D1Database, owner: string, input: Record<string, unknown>) {
  const key = iconKey(input.iconKey), day = calendarIconDay(input.day);
  if (typeof input.present !== 'boolean') throw new CalendarIconError('图标操作无效');
  return savePlacement(db, owner, day, key, input.present);
}
export async function setVaseMark(db: D1Database, owner: string, input: Record<string, unknown>) {
  const day = calendarIconDay(input.day), key = input.iconKey, present = input.present;
  if (!isVaseMarkKey(key) || typeof present !== 'boolean') throw new CalendarIconError('请选择花瓶或四种打卡花');
  const exists = (mark: string) => db.prepare('SELECT 1 FROM calendar_icon_days WHERE owner_email=? AND day=? AND icon_key=?').bind(owner, day, mark).first();
  if (key === vaseKey && !present) {
    // A second device may have added a flower since the page last loaded.
    const removed = await db.prepare(`DELETE FROM calendar_icon_days WHERE owner_email=? AND day=? AND icon_key=?
      AND NOT EXISTS (SELECT 1 FROM calendar_icon_days WHERE owner_email=? AND day=? AND icon_key IN (?,?,?,?))`)
      .bind(owner, day, key, owner, day, ...vaseFlowerChoices.map(choice => choice.key)).run();
    if (!removed.meta.changes && await exists(vaseKey)) throw new CalendarIconError('请先取出花，再收起花瓶。', 409);
  } else if (key !== vaseKey && present) {
    const added = await db.prepare(`INSERT INTO calendar_icon_days (owner_email,day,icon_key,created_at)
      SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM calendar_icon_days WHERE owner_email=? AND day=? AND icon_key=?)
      ON CONFLICT(owner_email,day,icon_key) DO NOTHING`)
      .bind(owner, day, key, new Date().toISOString(), owner, day, vaseKey).run();
    if (!added.meta.changes && !await exists(key)) throw new CalendarIconError('请先给这一天放一只花瓶。', 409);
  } else {
    return savePlacement(db, owner, day, key, present);
  }
  return {day, iconKey: key, present};
}
export async function renameCalendarIcon(db: D1Database, owner: string, input: Record<string, unknown>) {
  const key = iconKey(input.iconKey);
  if (typeof input.label !== 'string' || !input.label.trim() || input.label.trim().length > 32 || /[\u0000-\u001f\u007f]/.test(input.label)) throw new CalendarIconError('图标含义请填写 1–32 字，不要换行');
  if (!Number.isSafeInteger(input.version) || Number(input.version) < 0 || Number(input.version) > 1_000_000_000) throw new CalendarIconError('图标版本无效，请刷新后重试');
  const label = input.label.trim(), version = Number(input.version), now = new Date().toISOString();
  if (version === 0) await db.prepare('INSERT INTO calendar_icon_meanings (owner_email,icon_key,label,version,updated_at) VALUES (?,?,?,1,?) ON CONFLICT(owner_email,icon_key) DO NOTHING').bind(owner, key, label, now).run();
  const get = () => db.prepare('SELECT label,version FROM calendar_icon_meanings WHERE owner_email=? AND icon_key=?').bind(owner, key).first<{label: string; version: number}>();
  let current = await get();
  if (current?.label !== label) {
    const saved = await db.prepare('UPDATE calendar_icon_meanings SET label=?,version=version+1,updated_at=? WHERE owner_email=? AND icon_key=? AND version=?').bind(label, now, owner, key, version).run();
    if (!saved.meta.changes) throw new CalendarIconError('另一台设备已修改这个含义。输入仍保留，请刷新核对后再保存。', 409);
    current = await get();
  }
  if (!current) throw new CalendarIconError('图标含义未保存，请重试', 503);
  return {...calendarIcons.find(icon => icon.key === key)!, ...current};
}
