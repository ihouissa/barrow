// Sample content: a made-up builder, two made-up subcontractors, about four working weeks on site.
// `d` is how many working days ago, `t` the time on site. People are the part of the email before the @.
import type { IssueKind, IssueStatus, NewsKind, Outcome, Priority } from '@barrow/shared';

export interface SeedSite { key: string; company: string; name: string; address: string; status?: 'finished'; areas: string[] }
export const SITES: SeedSite[] = [
  { key: 'harbour', company: 'brackenhope', name: 'Harbour Lane Apartments', address: '14 Harbour Lane', areas: ['Gate and yard', 'Basement', 'Level 1', 'Level 2', 'Level 3', 'Level 4', 'Stair core', 'Crane pad', 'Site office'] },
  { key: 'millbrook', company: 'brackenhope', name: 'Millbrook School hall', address: '2 Weir Street', areas: ['Hall floor', 'Roof', 'Changing rooms', 'School gate'] },
  { key: 'depot', company: 'brackenhope', name: 'Depot Road warehouse', address: '88 Depot Road', areas: ['Loading dock', 'Main floor', 'Office fit-out'] },
  { key: 'ohm-harbour', company: 'ohmfield', name: 'Harbour Lane wiring', address: '14 Harbour Lane', areas: ['Risers', 'Level 1', 'Level 2', 'Switch room'] },
  { key: 'tall-harbour', company: 'tallgate', name: 'Harbour Lane scaffold', address: '14 Harbour Lane', areas: ['East face', 'Lift shaft'] },
];

export interface SeedNote { site: string; d: number; t: string; who: string; area?: string; text: string; crew?: true; photos?: string[]; issue?: SeedIssue }
export interface SeedIssue {
  site?: string; d?: number; t?: string; who?: string; area?: string; text?: string; kind: IssueKind; priority: Priority; status: IssueStatus; owner?: string; photos?: string[];
  comments?: { d: number; t: string; who: string; text: string }[]; done?: { d: number; t: string; who: string; outcome: Outcome; note: string; photos?: string[] };
}

export const NOTES: SeedNote[] = [
  // Harbour Lane
  { site: 'harbour', d: 0, t: '06:52', who: 'supervisor', area: 'Gate and yard', text: 'Yard swept and the north gate is clear for the crane. Mats are down. Two pallets of block still need to move before the afternoon.' },
  { site: 'harbour', d: 0, t: '07:20', who: 'omar', area: 'Level 3', text: 'Steel is tied for the Level 3 slab, east half. Chairs are in. Ready for the engineer to look before the pour.', photos: ['rebar'] },
  { site: 'harbour', d: 0, t: '07:41', who: 'electrician', area: 'Level 2', text: 'Conduit for units 2.03 and 2.04 is in. Box heights checked against the drawing.' },
  { site: 'harbour', d: 1, t: '15:35', who: 'worker', area: 'Stair core', text: 'Took the temporary rail off the stair landing to get the frames up. Needs to go back before anybody uses the stair.', photos: ['open-edge'],
    issue: { kind: 'hazard', priority: 'urgent', status: 'closed', owner: 'scaffolder', done: { d: 0, t: '07:05', who: 'scaffolder', outcome: 'fixed', note: 'New rail, mid-rail and toe board on the landing. Checked and tagged.', photos: ['rail-fixed'] } } },
  { site: 'harbour', d: 1, t: '13:10', who: 'sione', area: 'Crane pad', text: 'Wind sat around 35 all afternoon with gusts over 45. Stopped lifting at 1:10 and put the hook away.' },
  { site: 'harbour', d: 1, t: '10:05', who: 'mei', area: 'Level 1', text: 'Plasterboard for Level 1 is stacked in 1.02, off the floor and covered. 64 sheets, count is right.', photos: ['board-stack'] },
  { site: 'harbour', d: 2, t: '16:20', who: 'supervisor', text: 'Client walked Levels 1 and 2 today. Happy with the frames. Wants a sample bathroom in 1.01 before the end of next month.', crew: true },
  { site: 'harbour', d: 2, t: '09:12', who: 'worker', area: 'Level 2', text: 'Door frames for 2.01 to 2.04 are in and plumb. 2.05 opening is 15 mm too narrow, see photo.', photos: ['door-frame'],
    issue: { kind: 'defect', priority: 'normal', status: 'in_progress', owner: 'omar', comments: [{ d: 1, t: '08:30', who: 'omar', text: 'Will cut it back on Friday when the saw is up on Level 2.' }] } },
  { site: 'harbour', d: 3, t: '14:48', who: 'omar', area: 'Level 3', text: 'East half formwork finished. Props checked and pinned. West half starts tomorrow.', photos: ['formwork'] },
  { site: 'harbour', d: 3, t: '07:30', who: 'scaffolder', area: 'Level 3', text: 'Scaffold lift 3 on the east face is up, tied and tagged. The west side stays closed until tomorrow.', photos: ['scaffold'] },
  { site: 'harbour', d: 4, t: '11:22', who: 'leo', area: 'Level 1', text: 'Temporary lights are up in the Level 1 corridor. The switch is by the stair door.' },
  { site: 'harbour', d: 5, t: '15:50', who: 'mei', area: 'Basement', text: 'Water is coming in at the north wall again after the rain. About 20 mm at the lowest point. Pump is on.', photos: ['basement-water'],
    issue: { kind: 'damage', priority: 'high', status: 'in_progress', owner: 'supervisor', comments: [{ d: 4, t: '09:15', who: 'supervisor', text: 'Waterproofer is coming to look at the joint. Pump stays on overnight.' }, { d: 2, t: '14:00', who: 'supervisor', text: 'Joint was opened and injected. We watch it through the next rain, then close this.' }] } },
  { site: 'harbour', d: 6, t: '08:15', who: 'supervisor', area: 'Site office', text: 'Talked through the lift plan with the crane crew and the scaffolders. Everybody signed. The copy is on the wall in the office.' },
  { site: 'harbour', d: 7, t: '12:05', who: 'worker', area: 'Level 1', text: 'Units 1.01 to 1.03 framed. Insulation can start on Monday.' },
  { site: 'harbour', d: 8, t: '16:02', who: 'omar', area: 'Level 2', text: 'Level 2 cylinders came back at 34 MPa at 7 days. Props under the east bay can come out.' },
  { site: 'harbour', d: 10, t: '09:40', who: 'sione', area: 'Crane pad', text: 'Monthly crane check done. Rope and hook are good. Next one is due in four weeks.' },
  { site: 'harbour', d: 12, t: '14:30', who: 'supervisor', area: 'Level 2', text: 'Poured the Level 2 slab, 86 cubic metres. First truck 6:40, last truck 11:15. Finish is good, curing sheets are on.', photos: ['slab'] },
  { site: 'harbour', d: 14, t: '10:18', who: 'electrician', area: 'Basement', text: 'Main board location moved 300 mm to clear the sump. Agreed on site with Dev.' },
  { site: 'harbour', d: 16, t: '07:45', who: 'mei', area: 'Gate and yard', text: 'New sign-in board is up at the gate, with the phone numbers on it.' },
  // Millbrook
  { site: 'millbrook', d: 0, t: '07:15', who: 'grace', area: 'Hall floor', text: 'Moisture in the slab is down to 72 percent. The timber floor can start when it is under 70.' },
  { site: 'millbrook', d: 2, t: '13:25', who: 'mei', area: 'Roof', text: 'Last roof sheet is on. Flashing along the south side is still to do.' },
  { site: 'millbrook', d: 5, t: '15:10', who: 'grace', area: 'School gate', text: 'Agreed with the school: no deliveries from 8:20 to 9:10 and from 2:45 to 3:30.' },
  // Depot Road
  { site: 'depot', d: 3, t: '11:00', who: 'supervisor', area: 'Main floor', text: 'Racking contractor has finished rows A to F. Floor marks match the plan.' },
  { site: 'depot', d: 9, t: '15:30', who: 'omar', area: 'Loading dock', text: 'Dock leveller 2 is in and working. Leveller 3 arrives next week.' },
  // Subcontractors' own notes, never visible to the builder
  { site: 'ohm-harbour', d: 0, t: '07:30', who: 'leo', area: 'Level 2', text: 'Short two rolls of 2.5 mm cable. Picking up more at lunch.' },
  { site: 'ohm-harbour', d: 2, t: '16:40', who: 'electrician', area: 'Switch room', text: 'Board quote came back higher than we allowed. Call the supplier before Friday.' },
  { site: 'tall-harbour', d: 1, t: '16:10', who: 'ana', area: 'East face', text: 'Used 40 boards from the yard. Need another 25 for lift 4.' },
];

/** Spoken notes. The words are not here: the speech service writes them down, like for everybody. Files: infra/seed/voice. */
export const VOICE_NOTES: { site: string; d: number; t: string; who: string; area?: string; file: string; corrected?: string; issue?: { priority: Priority; owner: string; fixed: { t: string; file: string } } }[] = [
  { site: 'harbour', d: 0, t: '07:55', who: 'mei', area: 'Basement', file: 'pump' },
  { site: 'harbour', d: 0, t: '07:48', who: 'omar', area: 'Level 3', file: 'noise' },
  { site: 'harbour', d: 1, t: '09:20', who: 'supervisor', area: 'Gate and yard', file: 'delivery' },
  { site: 'harbour', d: 2, t: '11:05', who: 'sione', area: 'Level 2', file: 'arabic', corrected: 'الدرابزين في الطابق الثاني غير ثابت. يجب إصلاحه اليوم قبل صب الخرسانة.' }, // the free Arabic voice is too robotic to be understood, so the author has corrected the words
  { site: 'harbour', d: 3, t: '10:12', who: 'worker', area: 'Stair core', file: 'rail', issue: { priority: 'high', owner: 'omar', fixed: { t: '13:25', file: 'rail-fixed' } } },
];

export const ISSUES: SeedIssue[] = [
  { site: 'harbour', d: 0, t: '07:34', who: 'worker', area: 'Gate and yard', text: 'Timber truck is parked across the gate and nobody else can get in. The driver is not in the cab.', kind: 'delivery', priority: 'high', status: 'open', photos: ['truck-gate'] },
  { site: 'harbour', d: 1, t: '11:48', who: 'electrician', area: 'Level 1', text: 'Extension leads run across the corridor in a puddle outside 1.04. I turned them off at the board.', kind: 'hazard', priority: 'high', status: 'open', photos: ['cable-puddle'] },
  { site: 'harbour', d: 4, t: '09:55', who: 'omar', area: 'Level 3', text: 'A prop slipped while we were setting the west bay. Nobody was under it. The base plate was sitting on loose offcuts.', kind: 'near_miss', priority: 'high', status: 'closed', owner: 'supervisor',
    comments: [{ d: 4, t: '10:30', who: 'supervisor', text: 'Stopped the bay, cleared the deck and reset all the props with Omar.' }], done: { d: 3, t: '08:10', who: 'supervisor', outcome: 'fixed', note: 'Deck cleared, props reset on clean packers. Went over it with the crew at the morning talk.' } },
  { site: 'harbour', d: 6, t: '13:40', who: 'mei', area: 'Level 1', text: 'Cut my hand on a stud edge. Cleaned and covered at the office, back to work after 20 minutes.', kind: 'injury', priority: 'normal', status: 'closed', owner: 'supervisor', done: { d: 6, t: '14:30', who: 'supervisor', outcome: 'made_safe', note: 'First aid given. Cut-resistant gloves handed out to the framing crew.' } },
  { site: 'harbour', d: 8, t: '07:02', who: 'supervisor', area: 'Gate and yard', text: 'Fence panel was open this morning and a box of copper pipe offcuts is gone.', kind: 'theft', priority: 'normal', status: 'closed', owner: 'manager', done: { d: 6, t: '12:00', who: 'manager', outcome: 'fixed', note: 'Panel is bolted at both ends now. Copper goes in the container at the end of the day.' } },
  { site: 'harbour', d: 9, t: '10:10', who: 'worker', area: 'Level 2', text: 'Honeycomb in the concrete at the base of column C4, about the size of a hand.', kind: 'defect', priority: 'normal', status: 'closed', owner: 'omar', photos: ['honeycomb'], done: { d: 5, t: '11:20', who: 'omar', outcome: 'fixed', note: 'Cut back to sound concrete and patched with the approved mortar. The engineer has seen it.' } },
  { site: 'harbour', d: 13, t: '08:20', who: 'sione', area: 'Crane pad', text: 'Soft spot at the edge of the crane mat after the rain.', kind: 'hazard', priority: 'urgent', status: 'closed', owner: 'supervisor', done: { d: 13, t: '12:45', who: 'supervisor', outcome: 'made_safe', note: 'Dug out, filled with hard fill and compacted. Extra mat added.' } },
  { site: 'millbrook', d: 1, t: '14:05', who: 'mei', area: 'Changing rooms', text: 'Two boxes of wall tiles arrived broken. The rest are fine.', kind: 'delivery', priority: 'low', status: 'open', owner: 'grace' },
  { site: 'millbrook', d: 7, t: '09:30', who: 'grace', area: 'Roof', text: 'Skylight 2 leaks at the corner.', kind: 'defect', priority: 'high', status: 'closed', owner: 'grace', done: { d: 4, t: '15:00', who: 'grace', outcome: 'fixed', note: 'Flashing resealed. Hose test for 20 minutes, dry inside.' } },
  { site: 'depot', d: 2, t: '10:00', who: 'omar', area: 'Loading dock', text: 'Bollard at dock 3 has been hit and is leaning.', kind: 'damage', priority: 'low', status: 'open' },
  { site: 'ohm-harbour', d: 3, t: '15:20', who: 'leo', area: 'Risers', text: 'Riser door on Level 2 does not lock.', kind: 'defect', priority: 'normal', status: 'open', owner: 'electrician' },
  { site: 'tall-harbour', d: 5, t: '12:00', who: 'ana', area: 'Lift shaft', text: 'Three couplers from the last load are bent. Put aside, do not use.', kind: 'damage', priority: 'normal', status: 'open', owner: 'scaffolder' },
];

export interface SeedNews { company: string; site: string | null; d: number; t: string; who: string; kind: NewsKind; urgent?: true; title: string; body: string; when?: { d: number; t: string }; read: string[] | 'all' }
export const NEWS: SeedNews[] = [
  { company: 'brackenhope', site: 'harbour', d: 0, t: '06:35', who: 'supervisor', kind: 'crane_lift', urgent: true, title: 'Crane lift over the east stair at 10:30', body: 'Level 3 precast stair goes in. The east stair and the yard below are closed from 10:15 to 11:30. Use the west stair.', when: { d: 0, t: '10:30' }, read: ['manager', 'omar', 'sione', 'scaffolder'] },
  { company: 'brackenhope', site: 'harbour', d: 1, t: '16:05', who: 'supervisor', kind: 'concrete_pour', title: 'Level 3 east slab pour, first truck 1:30', body: 'Pump sets up in the yard from 12:45. Park on Weir Street, not in the yard.', when: { d: 0, t: '13:30' }, read: ['manager', 'omar', 'worker', 'electrician', 'mei'] },
  { company: 'brackenhope', site: null, d: 1, t: '12:20', who: 'manager', kind: 'weather', title: 'Strong wind, tie everything down', body: 'Gusts to 60 from about 1 o’clock. Tie down sheets and boards. The crane stops at 45.', read: ['supervisor', 'omar', 'sione', 'worker', 'grace', 'mei', 'scaffolder'] },
  { company: 'brackenhope', site: 'harbour', d: 3, t: '06:45', who: 'supervisor', kind: 'toolbox_talk', title: 'Toolbox talk: props and clean decks', body: 'Ten minutes at the site office. We go through the prop that slipped yesterday and how to set one properly.', when: { d: 3, t: '07:15' }, read: 'all' },
  { company: 'brackenhope', site: 'harbour', d: 6, t: '15:15', who: 'manager', kind: 'road_closure', title: 'Harbour Lane closed at the top end', body: 'Council is digging from Thursday for two days. Come in from Weir Street. Deliveries use gate 2.', when: { d: 5, t: '07:00' }, read: 'all' },
  { company: 'brackenhope', site: 'harbour', d: 13, t: '15:40', who: 'supervisor', kind: 'concrete_pour', title: 'Level 2 slab pour tomorrow, early start', body: 'First truck at 6:40. The gate opens at 6.', when: { d: 12, t: '06:40' }, read: 'all' },
  { company: 'brackenhope', site: 'millbrook', d: 2, t: '08:00', who: 'grace', kind: 'delivery', title: 'Timber floor arrives on Monday', body: 'Two pallets for the hall. Keep the side door clear.', read: ['manager', 'mei'] },
  { company: 'ohmfield', site: 'ohm-harbour', d: 1, t: '15:00', who: 'electrician', kind: 'general', title: 'Test gear is back from calibration', body: 'It is in the van. Sign it out on the sheet.', read: 'all' },
  { company: 'tallgate', site: 'tall-harbour', d: 2, t: '07:00', who: 'scaffolder', kind: 'general', title: 'Lift 4 starts next week', body: 'Boards and couplers come from the yard on Monday morning.', read: [] },
];

export const CHAT: { d: number; t: string; who: string; company: string; text?: string; shareIssue?: string }[] = [
  { d: 4, t: '16:30', who: 'supervisor', company: 'brackenhope', text: 'Hi all. One chat for everybody working at Harbour Lane, so we stop losing messages. Site news still goes in News.' },
  { d: 4, t: '16:42', who: 'scaffolder', company: 'tallgate', text: 'Good. We have four on site until Friday, then two.' },
  { d: 4, t: '16:55', who: 'electrician', company: 'ohmfield', text: 'Two of us every day. We need Level 2 clear by Wednesday for the ceiling boxes.' },
  { d: 3, t: '07:50', who: 'scaffolder', company: 'tallgate', text: 'East face lift 3 is tagged. Please keep off the west side until tomorrow.' },
  { d: 3, t: '08:05', who: 'supervisor', company: 'brackenhope', text: 'Thanks Callum. I have told the framing crew.' },
  { d: 2, t: '12:15', who: 'leo', company: 'ohmfield', text: 'Can somebody move the board stack out of 2.03? We cannot reach the wall.' },
  { d: 2, t: '12:31', who: 'supervisor', company: 'brackenhope', text: 'Moving it after lunch.' },
  { d: 1, t: '15:52', who: 'supervisor', company: 'brackenhope', shareIssue: 'Took the temporary rail off', text: 'Callum, can your crew put a proper rail back first thing?' },
  { d: 1, t: '16:01', who: 'scaffolder', company: 'tallgate', text: 'Yes. We will do it before 7:15.' },
  { d: 0, t: '07:08', who: 'scaffolder', company: 'tallgate', text: 'Rail is back on the stair landing, with a toe board. Safe to use.' },
  { d: 0, t: '07:12', who: 'supervisor', company: 'brackenhope', text: 'Great work. Remember the east stair is closed from 10:15 for the lift.' },
];

export const TEMPLATES: { company: string; name: string; kind: NewsKind; title: string; body: string; urgent?: true }[] = [
  { company: 'brackenhope', name: 'Crane lift', kind: 'crane_lift', title: 'Crane lift at [time]', body: 'What is lifted: \nClosed area: \nUse this way instead: ', urgent: true },
  { company: 'brackenhope', name: 'Concrete pour', kind: 'concrete_pour', title: '[Level] slab pour', body: 'First truck at: \nPump sets up at: \nPark at: ' },
  { company: 'brackenhope', name: 'Site stopped', kind: 'weather', title: 'Site stopped because of weather', body: 'Leave the work area and go to the site office. We will send news when work starts again.', urgent: true },
  { company: 'brackenhope', name: 'Toolbox talk', kind: 'toolbox_talk', title: 'Toolbox talk: [topic]', body: 'Ten minutes at the site office.' },
  { company: 'ohmfield', name: 'Power off', kind: 'general', title: 'Power off on [level]', body: 'From: \nUntil: ', urgent: true },
  { company: 'tallgate', name: 'Scaffold closed', kind: 'general', title: 'Scaffold closed: [face]', body: 'Do not use it until it is tagged again.', urgent: true },
];
