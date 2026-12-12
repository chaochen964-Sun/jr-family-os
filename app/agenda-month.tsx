"use client";
import { onDay, isRentalItem, rentalDayTitle, rentalDaySort, type AgendaItem } from "../lib/agenda";
import {calendarIconImage, type CalendarIconDay, type CalendarIconMeaning} from "../lib/calendar-icons";
import {vaseFlowerChoices, vaseForDay, type VaseMark} from "../lib/activity-vase";
import {ActivityVase} from "./activity-vase";

export function AgendaMonth({ month, day, today, items, loading, onSelect, iconDays = [], iconMeanings = [], vaseMarks = [] }: {
  month: string; day: string; today: string; items: AgendaItem[]; loading: boolean; onSelect: (day: string) => void;
  iconDays?: CalendarIconDay[]; iconMeanings?: CalendarIconMeaning[]; vaseMarks?: VaseMark[];
}) {
  const first = new Date(month + "-01T00:00:00Z"), offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return <section className="panel agenda-month" aria-label="月历">
    <p className="agenda-month-help">点日期查看完整安排，也可在下方图标栏添加小记号。数字为来源记录数，不含图标；同一住宿可能有多条记录。</p>
    <div className="agenda-grid">
      {["一", "二", "三", "四", "五", "六", "日"].map(d => <span className="agenda-weekday" key={d}>周{d}</span>)}
      {Array.from({ length: offset }, (_, i) => <span className="agenda-blank" key={"blank" + i} aria-hidden="true" />)}
      {Array.from({ length: days }, (_, i) => {
        const date = month + "-" + String(i + 1).padStart(2, "0");
        const list = items.filter(item => onDay(item, date));
        const plans = list.filter(item => !isRentalItem(item)), rentals = list.filter(isRentalItem).sort((a, b) => rentalDaySort(a, b, date));
        const entries = [...plans, ...rentals], kinds = [...new Set(entries.map(item => isRentalItem(item) ? "stay" : item.provider === "health" ? "health" : "plan"))];
        const symbols = iconMeanings.filter(icon => iconDays.some(value => value.day === date && value.iconKey === icon.key));
        const {placed, flowers} = vaseForDay(vaseMarks, date);
        const vaseLabel = placed ? `，花瓶打卡：${flowers.length ? vaseFlowerChoices.filter(choice => flowers.includes(choice.key)).map(choice => choice.label).join("、") : "空花瓶"}` : "";
        return <button type="button" key={date} className={"agenda-cell" + (date === day ? " selected" : "") + (date === today ? " today" : "")}
          aria-pressed={date === day} aria-current={date === today ? "date" : undefined}
          aria-label={`${date}${date === today ? "，今天" : ""}，${loading ? "正在载入" : `${plans.length} 项安排，${rentals.length} 条短租来源记录`}${symbols.length ? "，图标：" + symbols.map(icon => icon.label).join("、") : ""}${vaseLabel}，查看当天详情`}
          onClick={() => onSelect(date)}>
          <span className="agenda-cell-top"><span className="agenda-day-number">{i + 1}</span>{!loading && list.length > 0 && <span className="agenda-count">{list.length}</span>}</span>
          {(symbols.length > 0 || placed) && <span className="agenda-cell-symbols" aria-hidden="true">
            {placed && <ActivityVase className="agenda-activity-vase" flowers={flowers}/>}
            {symbols.map(icon => <img key={icon.key} src={calendarIconImage(icon.key)} width="24" height="24" alt="" title={icon.label}/>)}{symbols.length > 2 && <span className="agenda-symbol-more">+{symbols.length - 2}</span>}
          </span>}
          {loading ? <span aria-hidden="true">…</span> : <>
            <span className="agenda-dots" aria-hidden="true">{kinds.map(kind => <i className={kind} key={kind} />)}</span>
            <span className="agenda-previews" aria-hidden="true">{entries.slice(0, 2).map(item => <span key={item.id} className={"agenda-preview " + (isRentalItem(item) ? "stay" : item.provider === "health" ? "health" : "plan")}>{isRentalItem(item) ? rentalDayTitle(item, date) : item.title}</span>)}{list.length > 2 && <span className="agenda-overflow">还有 {list.length - 2} 项</span>}</span>
          </>}
        </button>;
      })}
    </div>
    <p className="agenda-legend"><span><i className="plan" />家庭 / 工作</span><span><i className="health" />健康预约</span><span><i className="stay" />短租</span></p>
  </section>;
}
