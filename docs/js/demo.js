// Demo data (open the app with ?demo): the example dataset from the Figma plan (board 10),
// placed around the real today so it always looks current. No sign-in, nothing is saved.
import { norm, normCats, normEvent, todayStr, addDays } from './model.js?v=1.0.133';
import { normGoal, logKey, weekday } from './goals-model.js?v=1.0.133';
import { normReminder, fromMs } from './reminders-model.js?v=1.0.133';

export function demoData() {
  const T = todayStr();
  const d = (n) => addDays(T, n);
  const now = Date.now();
  const tasks = [
    { id: 'd1', title: 'Pay supplier', cat: 'work', due: d(-3) },
    { id: 'd2', title: 'Pay electricity bill', cat: 'personal', due: d(-1) },
    { id: 'd3', title: 'Send invoice', cat: 'work', due: T },
    { id: 'd4', title: 'Essay: market analysis', cat: 'uni', due: T },
    { id: 'd5', title: 'Write 2 Reddit comments', cat: 'work', date: T, repeat: '1d' },
    { id: 'd6', title: 'Literature review ch.3', cat: 'thesis', date: T, parent: 'q2' },
    { id: 'd7', title: 'Gym — legs', cat: 'personal', date: T },
    { id: 'd8', title: 'Reply to Olena', cat: 'personal', date: T, status: 'done', closedAt: now - 3600e3 },
    { id: 'd9', title: 'Prepare Q1 plan', cat: 'work' },
    { id: 'd10', title: 'Draft slides', cat: 'work', due: d(3), parent: 'd9' },
    { id: 'd11', title: 'Review with Olena', cat: 'work', date: d(4), parent: 'd9' },
    { id: 'd12', title: 'Collect numbers', cat: 'work', parent: 'd9', status: 'done', closedAt: now - 2 * 864e5 },
    { id: 'd13', title: 'Update website copy', cat: 'work' },
    { id: 'q1', title: 'Get 20 clients', cat: 'work', due: d(17), kind: 'count', goal: 20, count: 12 },
    { id: 'q2', title: 'Submit thesis draft', cat: 'thesis', due: d(37) },
    { id: 'd14', title: 'Call accountant', cat: 'clients', date: d(1) },
    { id: 'd15', title: 'Renew domain', cat: 'admin', due: d(7) },
    { id: 'q2a', title: 'Outline', cat: 'thesis', parent: 'q2', status: 'done', closedAt: now - 9 * 864e5, order: 1 },
    { id: 'q2b', title: 'Methods chapter', cat: 'thesis', parent: 'q2', due: d(12), order: 3 },
    { id: 'q2c', title: 'Results chapter', cat: 'thesis', parent: 'q2', order: 4 },
    { id: 'q3', title: 'Learn Spanish to A2', cat: 'personal', due: d(70) },
    { id: 'q3a', title: 'Finish A1 course', cat: 'personal', parent: 'q3', order: 1 },
    { id: 'q3b', title: 'Book a tutor', cat: 'personal', parent: 'q3', order: 2 },
    { id: 'q4', title: 'Launch portfolio site', cat: 'work', due: d(-18), status: 'done', closedAt: now - 20 * 864e5 },
    { id: 'q5', title: 'Run a half marathon', cat: 'personal', due: d(120), kind: 'count', goal: 21, count: 8 },
    { id: 'n1', title: 'Register', cat: 'uni', parent: 'e8', due: d(-1), order: 1 },
    { id: 'n2', title: 'Print the ticket', cat: 'uni', parent: 'e8', due: d(1), order: 2 },
    { id: 'n3', title: 'Buy tickets', cat: 'personal', parent: 'e6', status: 'done', closedAt: now - 3 * 864e5, order: 1 },
    { id: 'n4', title: 'Ask Olena to come', cat: 'personal', parent: 'e6', due: d(3), order: 2 },
    { id: 'asktimee9', title: 'Schedule “Dinner with Olena”', cat: 'personal', parent: 'e9', due: d(2), order: 1 },
    { id: 'askplacee9', title: 'Find a place for “Dinner with Olena”', cat: 'personal', parent: 'e9', order: 2 },
    { id: 'n5', title: 'Bring the X-ray', cat: 'personal', parent: 'e2', order: 1 },
  ].map((t) => norm({ created: now, ...t }));
  const folders = normCats([
    { id: 'personal', name: 'Personal', color: '#D8B98A', icon: 'user' },
    { id: 'work', name: 'Work', color: '#8B7CF6', icon: 'briefcase' },
    { id: 'clients', name: 'Clients', color: '#8B7CF6', icon: 'briefcase', parent: 'work' },
    { id: 'admin', name: 'Admin', color: '#8B7CF6', icon: 'briefcase', parent: 'work' },
    { id: 'uni', name: 'Uni', color: '#22C3E6', icon: 'cap' },
    { id: 'thesis', name: 'Thesis', color: '#22C3E6', icon: 'cap', parent: 'uni' },
  ]);
  const events = [
    { id: 'e1', title: 'Team call', type: 'online', date: T, start: '10:00', end: '11:00', cat: 'work', link: 'https://meet.example.com/team' },
    { id: 'e2', title: 'Dentist', type: 'offline', date: T, start: '15:00', end: '16:30', cat: 'personal', place: 'Smile Clinic' },
    { id: 'e3', title: 'Anna’s birthday', type: 'birthday', date: T },
    { id: 'e4', title: 'Lecture', type: 'online', date: d(-7), start: '09:00', end: '10:30', cat: 'uni', repeat: '1w' },
    { id: 'e5', title: 'Mom’s birthday', type: 'birthday', date: d(4) },
    { id: 'e6', title: 'Concert', type: 'offline', date: d(5), start: '20:00', end: '22:30', cat: 'personal', needn4: 2 },
    { id: 'e8', title: 'Marketing conference', type: 'offline', date: d(2), start: '09:00', end: '17:00', cat: 'uni', place: 'Prague', needn1: 3, needn2: 1 },
    { id: 'e9', title: 'Dinner with Olena', type: 'offline', date: d(3), cat: 'personal' },
    { id: 'e7', title: 'NYE party', type: 'offline', date: d(17), start: '21:00', end: '23:59', cat: 'personal' },
  ].map((e) => normEvent({ created: now, ...e }));
  const goals = [
    { id: 'q1', type: 'quest', measure: 'count', unit: 'clients', focus: true, start: d(-25), doneWhen: 'Signed contract with the 20th client', why: 'Enough income to go full-time' },
    { id: 'q2', type: 'quest', measure: 'steps', focus: true, start: d(-40) },
    { id: 'q3', type: 'quest', measure: 'steps', focus: false, start: d(-50) },
    { id: 'q4', type: 'quest', measure: 'steps', trophy: true, start: d(-60) },
    { id: 'q5', type: 'quest', measure: 'count', unit: 'km', state: 'paused', start: d(-30) },
    { id: 'h1', type: 'habit', title: 'Read', target: 20, unit: 'minutes', per: 'day', cat: 'personal', start: d(-80) },
    { id: 'h2', type: 'habit', title: 'Gym', target: 3, unit: 'times', per: 'week', cat: 'personal', start: d(-40) },
    { id: 'h3', type: 'habit', title: 'Call leads', target: 2, unit: 'times', per: 'week', cat: 'work', quest: 'q1', start: d(-30) },
    { id: 'h4', type: 'habit', title: 'Water', target: 8, unit: 'glasses', per: 'day', days: [1, 2, 3, 4, 5], start: d(-20) },
  ].map((g) => normGoal(g));
  // Daily amounts for the last 5 weeks — a fixed pattern, so the demo always looks the same.
  const logs = {};
  const put = (id, date, a) => { if (a > 0) logs[logKey(id, date)] = a; };
  for (let i = 1; i <= 35; i++) {
    const date = d(-i), wd = weekday(date);
    put('h1', date, [25, 20, 30, 0, 22, 12, 40, 20, 35, 20, 0, 18, 26][i % 13]);
    if (wd === 2 || wd === 4 || (wd === 6 && i % 3)) put('h2', date, 1);
    if ((wd === 1 || wd === 3) && i % 4) put('h3', date, 1);
    if (wd <= 5 && i <= 20) put('h4', date, [8, 9, 6, 8, 0, 8, 7][i % 7]);
  }
  put('h1', T, 5);
  put('h4', T, 3);
  // Reminders: one that already went off (shows as missed), one soon, a habit in the evening.
  const hour = new Date().getHours();
  const reminders = [
    { kind: 'task', target: 'd3', at: fromMs(Date.now() - 50 * 6e4), created: now - 864e5 },
    { kind: 'event', target: 'e6', before: 60, created: now - 864e5 },
    { kind: 'habit', target: 'h1', time: hour < 21 ? '21:00' : '23:30', created: now - 864e5 },
    { kind: 'task', target: 'd15', before: 1440, created: now - 864e5 },
  ].map((r) => normReminder(r));
  return { tasks, folders, events, goals, logs, reminders };
}
