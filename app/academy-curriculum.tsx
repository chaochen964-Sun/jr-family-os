"use client";

import { useState } from "react";
import { academy } from "../data/academy";

export function AcademyCurriculum() {
  const [courseCode, setCourseCode] = useState<string>(academy.current.courseCode);
  const [weekCode, setWeekCode] = useState<string>(academy.current.weekCode);
  const course = academy.courses.find(item => item.code === courseCode) ?? academy.courses[0];
  const week = course.weeks.find(item => item.w === weekCode) ?? course.weeks[0];
  const isCurrent = course.code === academy.current.courseCode && week.w === academy.current.weekCode;

  function selectCourse(nextCode: string) {
    const nextCourse = academy.courses.find(item => item.code === nextCode) ?? academy.courses[0];
    setCourseCode(nextCourse.code);
    setWeekCode(nextCourse.weeks[0].w);
  }

  function returnToCurrent() {
    setCourseCode(academy.current.courseCode);
    setWeekCode(academy.current.weekCode);
  }

  return <>
    <section className="academy-hero academy-program-hero">
      <div className="academy-title">
        <div className="academy-seal">文哲</div>
        <div><p>READ · THINK · WRITE</p><h2>{academy.name}</h2><span>阅读 → 理解 → 判断 → 反驳 → 修订 → 表达</span></div>
      </div>
      <div className="academy-status">
        <small>{academy.edition} · {academy.structure}</small>
        <strong>{academy.duration.courses} 门核心课 · {academy.duration.totalWeeks} 周</strong>
        <em>{academy.current.note} · {academy.current.courseCode} / {academy.current.weekCode}</em>
      </div>
    </section>

    <section className="panel academy-catalog">
      <div className="panel-head"><div><p>COURSE MAP</p><h3>八门核心课 · 从细读到独立研究</h3></div><span className="catalog-count">按顺序完成</span></div>
      <div className="academy-course-grid">{academy.courses.map((item, index) => <button key={item.code} type="button" aria-pressed={item.code === course.code} onClick={() => selectCourse(item.code)}>
        <span>{String(index + 1).padStart(2, "0")}</span>
        <div><b>{item.code}</b><strong>{item.cn}</strong></div>
        {item.code === academy.current.courseCode && <em>当前</em>}
      </button>)}</div>
    </section>

    <section className="panel academy-course-brief">
      <div className="panel-head"><div><p>{course.code} · {course.en}</p><h3>{course.cn}</h3></div><span className="catalog-count">{course.weeks.length === 12 ? "12 周" : "12 周 · 双周阶段"}</span></div>
      <p className="academy-tagline">“{course.tagline}”</p>
      <p className="academy-goal">{course.goal}</p>
      <div className="academy-course-meta">
        <details><summary>核心阅读 · {course.readings.length} 项</summary><ul>{course.readings.map(item => <li key={item}>{item}</li>)}</ul></details>
        <details><summary>主要产出 · {course.outputs.length} 项</summary><ul>{course.outputs.map(item => <li key={item}>{item}</li>)}</ul></details>
        <details><summary>国际对标</summary><p>{course.benchmark}</p></details>
      </div>
    </section>

    <section className="panel academy-week">
      <div className="panel-head">
        <div><p>{course.code} · {week.w}</p><h3>{week.theme}</h3></div>
        {!isCurrent && <button className="academy-return" type="button" onClick={returnToCurrent}>回到当前学习</button>}
        {isCurrent && <span className="academy-current">正在学习</span>}
      </div>
      <label className="academy-week-select">选择周次 <select value={week.w} onChange={event => setWeekCode(event.target.value)}>{course.weeks.map(item => <option key={item.w} value={item.w}>{item.w} · {item.theme}</option>)}</select></label>
      <div className="academy-week-grid">{[
        "reading" in week && typeof week.reading === "string" ? ["本周阅读", week.reading] : ["本周主题", week.theme],
        ["阅读方法", week.method],
        ["写作技能", week.skill],
        ["本周产出", week.output],
      ].map(([label, content]) => <article key={label}><h4>{label}</h4><p>{content}</p></article>)}</div>
      <p className="academy-week-note">每周约 {academy.weeklyHours.total} 小时：阅读 {academy.weeklyHours.reading} 小时，写作 {academy.weeklyHours.writing} 小时，讨论与修订 {academy.weeklyHours.discussionAndRevision} 小时。常规截止为周日 22:00。浏览其他课程不会改变当前学习位置。</p>
    </section>

    <section className="panel academy-supplements">
      <div className="panel-head"><div><p>FOUNDATION & PARALLEL READING</p><h3>前置工具与全球阅读</h3></div><span className="catalog-count">补充模块</span></div>
      <div className="academy-supplement-grid">{academy.supplements.map(item => <article key={item.code}><div><b>{item.code}</b><span>{item.timing}</span></div><h4>{item.title}</h4><p>{item.summary}</p><small>产出：{item.output}</small></article>)}</div>
      <details className="academy-rubric"><summary>查看四项评估标准</summary><div>{academy.rubric.map((item, index) => <span key={item}><b>0{index + 1}</b>{item}</span>)}</div><p>JR 只呈现课程结构和学习轨迹，不自动替你评分。</p></details>
    </section>
  </>;
}
