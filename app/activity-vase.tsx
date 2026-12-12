import type {useCalendarIcons} from './calendar-icons';
import {vaseFlowerChoices, vaseForDay, vaseKey, type VaseFlowerKey} from '../lib/activity-vase';

const stems = [[8, 15], [18, 7], [30, 8], [40, 16]];
const petals = "M0-4.8C2.5-6 4-3.8 3.3-1.8C6.1-1.6 6 1.8 3.3 2C4 4.8 1.4 6 0 3.9C-1.8 6-4.1 4.5-3.3 2C-6 1.8-6.1-1.3-3.4-1.8C-4.6-4.5-1.9-6 0-4.8Z";

export function ActivityVase({flowers, className}: {flowers: VaseFlowerKey[]; className?: string}) {
  return <svg className={className} viewBox={flowers.length ? "0 0 48 48" : "8 19 32 32"} aria-hidden="true" focusable="false">
    <ellipse cx="24" cy="25.5" rx="8.4" ry="2.8" fill="#46563c" stroke="#987143" strokeWidth="1.35"/>
    {vaseFlowerChoices.map(({key, color}, i) => {
      if (!flowers.includes(key)) return null;
      const [x, y] = stems[i];
      return <g key={key}>
        <path d={`M25 30Q${x} 25 ${x} ${y}`} fill="none" stroke="#46674a" strokeWidth="1.6" strokeLinecap="round"/>
        <g transform={`translate(${x} ${y})`}>
          <path d={petals} fill={color} stroke="#643b35" strokeWidth=".55"/>
          <circle r="1.65" fill="#ffe1a0"/>
        </g>
      </g>;
    })}
    <path d="M15.6 25.7c3.1 2.8 12.6 2.9 16.8-.2c-.5 3.9 4.5 6.5 4.7 11.2c.3 3.7-2.2 7.6-6.3 9.5c-2.9 1.4-10.8 1.3-13.8-.1c-4.6-2.1-6.9-5.8-6.6-9.6c.4-4.4 5.2-7.2 5.2-10.8Z" fill="#d5aa71" stroke="#685537" strokeWidth="1.3"/>
    <path d="M16.2 27.9c4.3 1.8 11.4 1.8 15.6-.2c1 3.3 4.9 5.7 4.6 10.4c-4.6 3.7-14.1 5.5-23.7 2.8c-3.8-6.1 1.7-9.4 3.5-13Z" fill="#60866c"/>
    <path d="M17.8 31.6c-1.7 1.8-2.8 4-2.6 6.5M20 43.7c2.5.6 5.7.6 8.2-.2" fill="none" stroke="#e9cf99" strokeWidth="1.3" strokeLinecap="round"/>
  </svg>;
}

export function ActivityVasePanel({day, icons, disabled}: {
  day: string; icons: ReturnType<typeof useCalendarIcons>; disabled?: boolean;
}) {
  const {placed, flowers} = vaseForDay(icons.vaseMarks, day);
  const locked = disabled || icons.busy || !icons.ready;
  return <section className="activity-vase-panel" aria-label="花瓶打卡">
    <div className="activity-vase-intro">
      {placed && <ActivityVase className="activity-vase-art" flowers={flowers}/>}
      <div className="activity-vase-heading">
        <h4>花瓶打卡</h4>
        <p>{placed ? '做完一项就放一朵花，再点一次可取出。' : '想在哪天打卡，就在哪天放一只花瓶。'}</p>
      </div>
      {(!placed || flowers.length === 0) &&
        <button className="activity-vase-action" type="button" disabled={locked} onClick={() => void icons.toggleVaseMark(day, vaseKey, '花瓶')}>
          {placed ? '收起空花瓶' : '放花瓶'}
        </button>}
    </div>
    {placed && <div className="activity-vase-choices">
      {vaseFlowerChoices.map(({key, label, color, colorName}) => {
        const selected = flowers.includes(key);
        return <button type="button" key={key} aria-label={`${label}（${colorName}）`} aria-pressed={selected} disabled={locked}
          onClick={() => void icons.toggleVaseMark(day, key, label)}>
          <svg width="21" height="21" viewBox="-8 -8 16 16" aria-hidden="true"><path d={petals} fill={color}/><circle r="1.65" fill="#ffe1a0"/></svg>
          <span>{label}</span><small>{selected ? '已放花' : '放花'}</small>
        </button>;
      })}
    </div>}
    {(icons.loading || icons.busy || icons.error || placed) &&
      <p className="activity-vase-feedback" role="status">{icons.loading ? '正在读取打卡…' : icons.busy ? '正在保存…' :
        icons.error ? '请用下方的「刷新图标」核对这一天的打卡。' : `已放 ${flowers.length} / 4 朵`}</p>}
  </section>;
}
