import type { Task } from "../../src/shared/contracts";

const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai" });
export function agendaDay(value?: string | number | Date | null): string {
  if (value == null) return "";
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) ? calendar.format(date) : "";
}

export function agendaBucket(task: Task, today: string) {
  if (task.done) return "done";
  const due = agendaDay(task.dueAt);
  if (due) return due < today ? "overdue" : due === today ? "today" : "planned";
  return agendaDay(task.startAt) ? "planned" : "unscheduled";
}

export const agendaLabels = {
  overdue: "已逾期",
  today: "今天截止",
  unscheduled: "未排期",
  planned: "已排期",
  done: "已完成",
};

export function agendaOrder(tasks: Task[], today: string) {
  const ranks = { overdue: 0, today: 1, planned: 2, unscheduled: 3, done: 4 };
  return tasks.map(task => ({
    task, rank: ranks[agendaBucket(task, today)],
    time: Date.parse(task.dueAt || task.startAt || "") || Infinity,
  })).sort((a, b) => a.rank - b.rank || a.time - b.time).map(entry => entry.task);
}
