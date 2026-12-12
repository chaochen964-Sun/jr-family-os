import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const plan = JSON.parse(readFileSync(new URL('../data/academy-weeks.json', import.meta.url), 'utf8'));

test('the International 2026 academy has the complete eight-course route', () => {
  assert.equal(plan.name, '文哲写作学院');
  assert.equal(plan.edition, 'International 2026');
  assert.equal(plan.structure, '8+1+1');
  assert.deepEqual(plan.courses.map(course => course.code), [
    'RT101', 'WR201', 'HUM102', 'LIT202', 'PH301', 'HS302', 'LT401', 'TH499',
  ]);
  assert.equal(plan.courses.slice(0, 7).reduce((total, course) => total + course.weeks.length, 0), 84);
  assert.deepEqual(plan.courses.at(-1).weeks.map(week => week.w), [
    'W01-02', 'W03-04', 'W05-06', 'W07-08', 'W09-10', 'W11-12',
  ]);
  const taughtWeeks = plan.courses.reduce((total, course) => total + course.weeks.reduce((weeks, item) => weeks + (item.w.includes('-') ? 2 : 1), 0), 0);
  assert.equal(taughtWeeks, 96);

  for (const course of plan.courses) {
    for (const field of ['id', 'code', 'cn', 'en', 'tagline', 'goal', 'benchmark']) {
      assert.ok(course[field]?.trim(), `${course.code}: ${field}`);
    }
    assert.ok(course.readings.length, `${course.code}: readings`);
    assert.ok(course.outputs.length, `${course.code}: outputs`);
    for (const week of course.weeks) {
      for (const field of ['w', 'theme', 'method', 'skill', 'output']) {
        assert.ok(week[field]?.trim(), `${course.code} ${week.w}: ${field}`);
      }
    }
  }
});

test('week three retains its curriculum record after completion', () => {
  const week = plan.courses.find(course => course.code === 'RT101').weeks.find(item => item.w === 'W03');
  assert.equal(week.theme, '沉默与未言');
  assert.equal(week.method, '? 问题化：作者回避什么');
  assert.equal(week.skill, '问题的等级');
  assert.equal(week.output, '?清单');
});

test('the current position is RT101 week four with confirmed reading and learning content', () => {
  const week = plan.courses.find(course => course.code === 'RT101').weeks.find(item => item.w === 'W04');
  assert.equal(week.theme, '不可靠叙述与伦理边界');
  assert.match(week.reading, /芥川龙之介《竹林中》/);
  assert.match(week.reading, /契诃夫《万卡》/);
  assert.match(week.method, /证词不等于事实/);
  assert.match(week.skill, /证据、反例与伦理边界/);
  assert.match(week.output, /证词表/);

  const currentData = readFileSync(new URL('../data/academy.ts', import.meta.url), 'utf8');
  assert.match(currentData, /courseCode: "RT101"/);
  assert.match(currentData, /weekCode: "W01"/);
  assert.match(currentData, /课程示例/);
  assert.doesNotMatch(currentData, /第四周已完成/);

  const currentView = readFileSync(new URL('../app/academy-curriculum.tsx', import.meta.url), 'utf8');
  assert.match(currentView, /\["本周阅读", week.reading\]/);
  assert.match(currentView, /\["本周主题", week.theme\]/);
});

test('retired course codes and the old degree plan stay absent', () => {
  const currentData = readFileSync(new URL('../data/academy.ts', import.meta.url), 'utf8');
  const currentView = readFileSync(new URL('../app/academy-curriculum.tsx', import.meta.url), 'utf8');
  const currentPlan = readFileSync(new URL('../data/academy-weeks.json', import.meta.url), 'utf8');
  assert.doesNotMatch(currentData + currentView + currentPlan, /RW101|RW103|INT401|CAP499|私人文学学位|legacyAcademy/);
});
