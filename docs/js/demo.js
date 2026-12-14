// Demo data (open the app with ?demo): the example dataset from the Figma plan (board 10),
// placed around the real today so it always looks current. No sign-in, nothing is saved.
import { norm, normCats, normEvent, todayStr, addDays } from './model.js?v=0.5.0';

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
    { id: 'e6', title: 'Concert', type: 'offline', date: d(5), start: '20:00', end: '22:30', cat: 'personal' },
    { id: 'e7', title: 'NYE party', type: 'offline', date: d(17), start: '21:00', end: '23:59', cat: 'personal' },
  ].map((e) => normEvent({ created: now, ...e }));
  return { tasks, folders, events };
}
