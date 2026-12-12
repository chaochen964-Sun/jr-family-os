"use client";
import {useCallback, useEffect, useRef, useState} from 'react';
import {calendarIcons, calendarIconImage as imageSource, type CalendarIconData, type CalendarIconKey, type CalendarIconMeaning} from '../lib/calendar-icons';
import {vaseKey, type VaseMarkKey} from '../lib/activity-vase';

export function useCalendarIcons(month: string) {
  const [data, setData] = useState<CalendarIconData>({month: '', days: [], vaseMarks: [], meanings: calendarIcons.map(icon => ({...icon, version: 0}))});
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [message, setMessage] = useState('');
  const lock = useRef(false), requestId = useRef(0);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const id = ++requestId.current;
    setLoading(true); setMessage('');
    try {
      const response = await fetch('/api/calendar-icons?month=' + month, {cache: 'no-store', signal});
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || '图标暂时无法读取');
      if (id !== requestId.current || signal?.aborted) return;
      setData(value); setError('');
    } catch (error) {
      if (id === requestId.current && !signal?.aborted) setError((error as Error).message);
    } finally {if (id === requestId.current && !signal?.aborted) setLoading(false);}
  }, [month]);
  useEffect(() => {const controller = new AbortController(); void refresh(controller.signal); return () => controller.abort();}, [refresh]);
  const ready = data.month === month && !loading && !error;
  async function change(input: Record<string, unknown>, apply: (value: any) => void, success: string) {
    if (lock.current || !ready) return false;
    lock.current = true; setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/calendar-icons', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(input)});
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || '保存结果未确认，请刷新核对');
      apply(value); setMessage(success); return true;
    } catch (error) {setError((error as Error).message + ' 如结果不确定，请先刷新图标核对。'); return false;}
    finally {lock.current = false; setBusy(false);}
  }
  function toggle(day: string, icon: CalendarIconMeaning) {
    const present = !data.days.some(value => value.day === day && value.iconKey === icon.key);
    return change({action: 'set_day', day, iconKey: icon.key, present}, value => {
      setData(current => ({...current, days: [
        ...current.days.filter(item => item.day !== value.day || item.iconKey !== value.iconKey),
        ...(value.present ? [{day: value.day, iconKey: value.iconKey}] : []),
      ]}));
    }, `${day} ${present ? '已添加' : '已移除'}「${icon.label}」`);
  }
  function rename(iconKey: CalendarIconKey, label: string, version: number) {
    return change({action: 'rename', iconKey, label, version}, (value: CalendarIconMeaning) => {
      setData(current => ({...current, meanings: current.meanings.map(icon => icon.key === value.key ? value : icon)}));
    }, '图标含义已保存，所有日期同步使用新含义。');
  }
  function toggleVaseMark(day: string, iconKey: VaseMarkKey, label: string) {
    const present = !(data.vaseMarks ?? []).some(item => item.day === day && item.iconKey === iconKey);
    return change({action: 'set_vase_mark', day, iconKey, present}, value => {
      setData(current => value.day.slice(0,7) !== current.month ? current : ({...current, vaseMarks: [
        ...(current.vaseMarks ?? []).filter(item => item.day !== value.day || item.iconKey !== value.iconKey),
        ...(value.present ? [{day: value.day, iconKey: value.iconKey}] : []),
      ]}));
    }, iconKey === vaseKey ? (present ? '已放好空花瓶。' : '已收起空花瓶。') : (present ? '已放入' : '已取出') + '「' + label + '」的花。');
  }
  return {meanings: data.meanings, days: data.month === month ? data.days : [], vaseMarks: data.month === month ? data.vaseMarks ?? [] : [], loading, busy, ready, error, message, refresh, toggle, rename, toggleVaseMark};
}

export function CalendarIconBar({day, icons, disabled = false}: {day: string; icons: ReturnType<typeof useCalendarIcons>; disabled?: boolean}) {
  const [drafts, setDrafts] = useState<Partial<Record<CalendarIconKey, {label: string; version: number}>>>({});
  const locked = disabled || icons.busy || !icons.ready;
  function discard(key: CalendarIconKey) {setDrafts(current => {const next = {...current}; delete next[key]; return next;});}
  return <section className="calendar-icon-bar" aria-label="日历图标栏">
    <header className="calendar-icon-heading"><div><h4>给这一天一个小记号</h4><p>点一下添加，再点取消。月历只显示图标，不改变原有安排。</p></div>
      <button type="button" disabled={disabled || icons.busy || icons.loading} onClick={() => void icons.refresh()}>刷新图标</button></header>
    <div className="calendar-icon-picker" aria-label={`${day} 的图标`}>
      {icons.meanings.map(icon => {
        const selected = icons.days.some(item => item.day === day && item.iconKey === icon.key);
        return <button type="button" key={icon.key} className="calendar-icon-choice" disabled={locked} aria-pressed={selected}
          aria-label={`${selected ? '移除' : '添加'} ${day} 的${icon.label}（${icon.name}）`} onClick={() => void icons.toggle(day, icon)}>
          <img src={imageSource(icon.key)} width="48" height="48" alt="" aria-hidden="true"/>
          <span>{icon.label}</span><small>{selected ? '已添加 · 再点移除' : '点一下添加'}</small>
        </button>;
      })}
    </div>
    {icons.loading && <p role="status">正在读取图标…</p>}
    {icons.busy && <p role="status">正在保存图标…</p>}
    {icons.error && <p className="ops-error" role="alert">{icons.error}</p>}
    {icons.message && <p className="jr-action-feedback" role="status">{icons.message}</p>}
    <details className="calendar-icon-editor"><summary>编辑图标含义</summary>
      <p>比如把向日葵改成「阅读」，把土豆改成「买菜」。改名会更新过去和未来所有已添加的同款图标；日期不会改变。</p>
      {icons.meanings.map(icon => {
        const draft = drafts[icon.key], conflict = !!draft && draft.version !== icon.version;
        return <form key={icon.key} className="calendar-icon-meaning" onSubmit={async event => {
          event.preventDefault(); if (!draft || conflict) return;
          if (await icons.rename(icon.key, draft.label, draft.version)) discard(icon.key);
        }}>
          <img src={imageSource(icon.key)} width="40" height="40" alt="" aria-hidden="true"/>
          <label>{icon.name}<input required maxLength={32} aria-label={`${icon.name}的含义`} disabled={locked} value={draft?.label ?? icon.label}
            onChange={event => {const label = event.target.value; setDrafts(current => ({...current, [icon.key]: {label, version: current[icon.key]?.version ?? icon.version}}));}}/></label>
          <button type="submit" disabled={locked || !draft || !draft.label.trim() || conflict}>保存</button>
          {draft && <button type="button" disabled={icons.busy} onClick={() => discard(icon.key)}>取消编辑</button>}
          {conflict && <div className="calendar-icon-conflict" role="alert"><p>另一处已更新，最新含义是「{icon.label}」。你的输入仍保留在上方。</p>
            <button type="button" disabled={locked} onClick={() => discard(icon.key)}>使用最新含义</button>{' '}
            <button type="button" disabled={locked || !draft.label.trim()} onClick={async () => {
              if (await icons.rename(icon.key, draft.label, icon.version)) discard(icon.key);
            }}>用我的输入覆盖</button></div>}
        </form>;
      })}
      <p className="calendar-icon-footnote">仅作日历标记，不自动重复或发送提醒。家庭纪念日可用 JR 戒指；具体事项仍可新增日程记录。</p>
    </details>
  </section>;
}
