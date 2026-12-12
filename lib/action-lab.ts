export const actionStatuses = ["Clarify", "Test", "Continue", "Adjust", "Waiting", "Done", "Drop"] as const;
export const actionSources = ["自己", "Alex", "工作", "家庭", "其他"] as const;
export const reviewDecisions = ["加码", "优化", "自动化或委托", "维持现金流", "验证", "退出"] as const;
export type ActionStatus = typeof actionStatuses[number];
export type ActionSource = typeof actionSources[number];
export type ReviewDecision = typeof reviewDecisions[number];

export type ActionCard = {
  id: string; title: string; source: ActionSource; why: string; value: string; path: string; cost: string;
  test: string; goCriteria: string; stopCriteria: string; nextAction: string; feedbackDate: string | null;
  status: ActionStatus; created_at: string; updated_at: string;
};
export type BehaviorExperiment = {
  id: string; trigger: string; oldPattern: string; newPattern: string; experiment: string;
  result: string; learning: string; systemUpdate: string; status: ActionStatus; created_at: string; updated_at: string;
};
export type LifeProjectReview = {
  id: string; name: string; monthlyValue: string; capitalUsed: string; rubyHours: string; jackHours: string;
  stress: number | null; certainty: number | null; growth: number | null; rubyWillingness: number | null;
  biggestIssue: string; decision: ReviewDecision; updated_at: string;
};
export type HouseholdSnapshot = {
  cashOffset: string; investments: string; propertyValueDebt: string; monthlyFixedCost: string; businessCapital: string;
  rubyIncome: string; jackIncome: string; goals: string; updated_at: string | null;
};
export type WeeklyReview = {
  id: string; weekStart: string; completed: string; outcomes: string; delays: string; newPits: string;
  dropCandidates: string; nextThree: string; created_at: string; updated_at: string;
};
export class ActionLabError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const text = (value: unknown, limit: number, label: string, required = false) => {
  if (typeof value !== "string" || value.length > limit || (required && !value.trim())) throw new ActionLabError(`${label}格式不正确`);
  return value.trim();
};
const existingId = (value: unknown) => value === "" || value == null ? crypto.randomUUID() : typeof value === "string" && uuid.test(value) ? value : (() => { throw new ActionLabError("记录标识无效"); })();
const dateOrNull = (value: unknown, label: string) => {
  if (value === "" || value == null) return null;
  if (typeof value !== "string" || !dayPattern.test(value) || new Date(value).toISOString().slice(0, 10) !== value) throw new ActionLabError(`${label}日期无效`);
  return value;
};
const oneToFive = (value: unknown, label: string) => {
  if (value === "" || value == null) return null;
  const score = Number(value);
  if (!Number.isInteger(score) || score < 1 || score > 5) throw new ActionLabError(`${label}请填写 1–5`);
  return score;
};
const choice = <T extends readonly string[]>(value: unknown, choices: T, fallback: T[number]) => choices.includes(value as T[number]) ? value as T[number] : fallback;

export function validateActionCard(input: unknown): Omit<ActionCard, "created_at" | "updated_at"> {
  const payload = input as Partial<ActionCard>;
  return {
    id: existingId(payload.id),
    title: text(payload.title, 160, "标题", true),
    source: choice(payload.source, actionSources, "自己"),
    why: text(payload.why, 1200, "WHY"),
    value: text(payload.value, 1200, "VALUE"),
    path: text(payload.path, 1200, "PATH"),
    cost: text(payload.cost, 1200, "COST"),
    test: text(payload.test, 1200, "最小 TEST"),
    goCriteria: text(payload.goCriteria, 1200, "Go criteria"),
    stopCriteria: text(payload.stopCriteria, 1200, "Stop criteria"),
    nextAction: text(payload.nextAction, 1200, "Next Action"),
    feedbackDate: dateOrNull(payload.feedbackDate, "Feedback/Review"),
    status: choice(payload.status, actionStatuses, "Clarify"),
  };
}
export function validateBehaviorExperiment(input: unknown): Omit<BehaviorExperiment, "created_at" | "updated_at"> {
  const payload = input as Partial<BehaviorExperiment>;
  return {
    id: existingId(payload.id),
    trigger: text(payload.trigger, 800, "Trigger", true),
    oldPattern: text(payload.oldPattern, 1200, "旧模式"),
    newPattern: text(payload.newPattern, 1200, "新模式"),
    experiment: text(payload.experiment, 1200, "Experiment"),
    result: text(payload.result, 1200, "Result"),
    learning: text(payload.learning, 1200, "Learning"),
    systemUpdate: text(payload.systemUpdate, 1200, "System Update"),
    status: choice(payload.status, actionStatuses, "Test"),
  };
}
export function validateLifeProject(input: unknown): LifeProjectReview {
  const payload = input as Partial<LifeProjectReview>;
  return {
    id: existingId(payload.id),
    name: text(payload.name, 120, "项目名称", true),
    monthlyValue: text(payload.monthlyValue, 160, "每月净收入/价值"),
    capitalUsed: text(payload.capitalUsed, 160, "占用资金"),
    rubyHours: text(payload.rubyHours, 80, "Taylor 每周小时"),
    jackHours: text(payload.jackHours, 80, "Alex 每周小时"),
    stress: oneToFive(payload.stress, "压力"),
    certainty: oneToFive(payload.certainty, "确定性"),
    growth: oneToFive(payload.growth, "增长潜力"),
    rubyWillingness: oneToFive(payload.rubyWillingness, "Taylor 愿意长期做"),
    biggestIssue: text(payload.biggestIssue, 1000, "当前最大问题"),
    decision: choice(payload.decision, reviewDecisions, "验证"),
    updated_at: "",
  };
}
export function validateHouseholdSnapshot(input: unknown): Omit<HouseholdSnapshot, "updated_at"> {
  const payload = input as Partial<HouseholdSnapshot>;
  return {
    cashOffset: text(payload.cashOffset, 500, "现金/offset"),
    investments: text(payload.investments, 500, "投资资产"),
    propertyValueDebt: text(payload.propertyValueDebt, 500, "房产市值和贷款"),
    monthlyFixedCost: text(payload.monthlyFixedCost, 500, "每月固定开支"),
    businessCapital: text(payload.businessCapital, 500, "生意投入资本"),
    rubyIncome: text(payload.rubyIncome, 500, "Taylor 收入"),
    jackIncome: text(payload.jackIncome, 500, "Alex 收入"),
    goals: text(payload.goals, 1500, "家庭目标"),
  };
}
export function validateWeeklyReview(input: unknown): Omit<WeeklyReview, "created_at" | "updated_at"> {
  const payload = input as Partial<WeeklyReview>;
  return {
    id: existingId(payload.id),
    weekStart: dateOrNull(payload.weekStart, "周开始") || new Date().toISOString().slice(0, 10),
    completed: text(payload.completed, 1500, "本周完成"),
    outcomes: text(payload.outcomes, 1500, "结果"),
    delays: text(payload.delays, 1500, "拖延原因"),
    newPits: text(payload.newPits, 1500, "新坑"),
    dropCandidates: text(payload.dropCandidates, 1500, "该 Drop 项目"),
    nextThree: text(payload.nextThree, 1500, "下周最重要三件事"),
  };
}

const defaultLifeProjects = ["Taylor工作", "Alex主要工作/收入", "Store A", "Food Van", "Store B", "Airbnb/短租", "ProjectX", "JR系统", "读书/写作", "其他项目"];
async function ensureLifeProjects(db: D1Database, owner: string) {
  const now = new Date().toISOString();
  await db.batch(defaultLifeProjects.map((name) => db.prepare(`INSERT INTO life_project_reviews (id,owner_email,name,decision,created_at,updated_at)
    VALUES (?,?,?,?,?,?) ON CONFLICT(owner_email,name) DO NOTHING`).bind(crypto.randomUUID(), owner, name, "验证", now, now)));
}

export async function listActionLab(db: D1Database, owner: string) {
  await ensureLifeProjects(db, owner);
  const [cards, experiments, projects, snapshot, weekly] = await Promise.all([
    db.prepare(`SELECT id,title,source,why,value,path,cost,test,go_criteria AS goCriteria,stop_criteria AS stopCriteria,next_action AS nextAction,feedback_date AS feedbackDate,status,created_at,updated_at FROM action_cards WHERE owner_email=? ORDER BY updated_at DESC LIMIT 120`).bind(owner).all<ActionCard>(),
    db.prepare(`SELECT id,trigger,old_pattern AS oldPattern,new_pattern AS newPattern,experiment,result,learning,system_update AS systemUpdate,status,created_at,updated_at FROM behavior_experiments WHERE owner_email=? ORDER BY updated_at DESC LIMIT 120`).bind(owner).all<BehaviorExperiment>(),
    db.prepare(`SELECT id,name,monthly_value AS monthlyValue,capital_used AS capitalUsed,ruby_hours AS rubyHours,jack_hours AS jackHours,stress,certainty,growth,ruby_willingness AS rubyWillingness,biggest_issue AS biggestIssue,decision,updated_at FROM life_project_reviews WHERE owner_email=? ORDER BY name`).bind(owner).all<LifeProjectReview>(),
    db.prepare(`SELECT cash_offset AS cashOffset,investments,property_value_debt AS propertyValueDebt,monthly_fixed_cost AS monthlyFixedCost,business_capital AS businessCapital,ruby_income AS rubyIncome,jack_income AS jackIncome,goals,updated_at FROM household_snapshots WHERE owner_email=?`).bind(owner).first<HouseholdSnapshot>(),
    db.prepare(`SELECT id,week_start AS weekStart,completed,outcomes,delays,new_pits AS newPits,drop_candidates AS dropCandidates,next_three AS nextThree,created_at,updated_at FROM weekly_reviews WHERE owner_email=? ORDER BY week_start DESC,updated_at DESC LIMIT 20`).bind(owner).all<WeeklyReview>(),
  ]);
  return { cards: cards.results, experiments: experiments.results, projects: projects.results, snapshot: snapshot || null, weekly: weekly.results };
}

export async function saveActionCard(db: D1Database, owner: string, input: unknown) {
  const card = validateActionCard(input), now = new Date().toISOString();
  await db.prepare(`INSERT INTO action_cards (id,owner_email,title,source,why,value,path,cost,test,go_criteria,stop_criteria,next_action,feedback_date,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,source=excluded.source,why=excluded.why,value=excluded.value,path=excluded.path,cost=excluded.cost,test=excluded.test,go_criteria=excluded.go_criteria,stop_criteria=excluded.stop_criteria,next_action=excluded.next_action,feedback_date=excluded.feedback_date,status=excluded.status,updated_at=excluded.updated_at WHERE owner_email=?`)
    .bind(card.id, owner, card.title, card.source, card.why, card.value, card.path, card.cost, card.test, card.goCriteria, card.stopCriteria, card.nextAction, card.feedbackDate, card.status, now, now, owner).run();
  return card.id;
}
export async function saveBehaviorExperiment(db: D1Database, owner: string, input: unknown) {
  const experiment = validateBehaviorExperiment(input), now = new Date().toISOString();
  await db.prepare(`INSERT INTO behavior_experiments (id,owner_email,trigger,old_pattern,new_pattern,experiment,result,learning,system_update,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET trigger=excluded.trigger,old_pattern=excluded.old_pattern,new_pattern=excluded.new_pattern,experiment=excluded.experiment,result=excluded.result,learning=excluded.learning,system_update=excluded.system_update,status=excluded.status,updated_at=excluded.updated_at WHERE owner_email=?`)
    .bind(experiment.id, owner, experiment.trigger, experiment.oldPattern, experiment.newPattern, experiment.experiment, experiment.result, experiment.learning, experiment.systemUpdate, experiment.status, now, now, owner).run();
  return experiment.id;
}
export async function saveLifeProject(db: D1Database, owner: string, input: unknown) {
  const project = validateLifeProject(input), now = new Date().toISOString();
  await db.prepare(`INSERT INTO life_project_reviews (id,owner_email,name,monthly_value,capital_used,ruby_hours,jack_hours,stress,certainty,growth,ruby_willingness,biggest_issue,decision,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,monthly_value=excluded.monthly_value,capital_used=excluded.capital_used,ruby_hours=excluded.ruby_hours,jack_hours=excluded.jack_hours,stress=excluded.stress,certainty=excluded.certainty,growth=excluded.growth,ruby_willingness=excluded.ruby_willingness,biggest_issue=excluded.biggest_issue,decision=excluded.decision,updated_at=excluded.updated_at WHERE owner_email=?`)
    .bind(project.id, owner, project.name, project.monthlyValue, project.capitalUsed, project.rubyHours, project.jackHours, project.stress, project.certainty, project.growth, project.rubyWillingness, project.biggestIssue, project.decision, now, now, owner).run();
  return project.id;
}
export async function saveHouseholdSnapshot(db: D1Database, owner: string, input: unknown) {
  const snapshot = validateHouseholdSnapshot(input), now = new Date().toISOString();
  await db.prepare(`INSERT INTO household_snapshots (owner_email,cash_offset,investments,property_value_debt,monthly_fixed_cost,business_capital,ruby_income,jack_income,goals,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(owner_email) DO UPDATE SET cash_offset=excluded.cash_offset,investments=excluded.investments,property_value_debt=excluded.property_value_debt,monthly_fixed_cost=excluded.monthly_fixed_cost,business_capital=excluded.business_capital,ruby_income=excluded.ruby_income,jack_income=excluded.jack_income,goals=excluded.goals,updated_at=excluded.updated_at`)
    .bind(owner, snapshot.cashOffset, snapshot.investments, snapshot.propertyValueDebt, snapshot.monthlyFixedCost, snapshot.businessCapital, snapshot.rubyIncome, snapshot.jackIncome, snapshot.goals, now).run();
}
export async function saveWeeklyReview(db: D1Database, owner: string, input: unknown) {
  const review = validateWeeklyReview(input), now = new Date().toISOString();
  await db.prepare(`INSERT INTO weekly_reviews (id,owner_email,week_start,completed,outcomes,delays,new_pits,drop_candidates,next_three,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET week_start=excluded.week_start,completed=excluded.completed,outcomes=excluded.outcomes,delays=excluded.delays,new_pits=excluded.new_pits,drop_candidates=excluded.drop_candidates,next_three=excluded.next_three,updated_at=excluded.updated_at WHERE owner_email=?`)
    .bind(review.id, owner, review.weekStart, review.completed, review.outcomes, review.delays, review.newPits, review.dropCandidates, review.nextThree, now, now, owner).run();
  return review.id;
}
