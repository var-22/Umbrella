{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const FEATS = [
  ['Parent groups', 'Class, section, bus route, club or event groups, with each student\'s parent and WhatsApp number.'],
  ['One message, every parent', 'Write once; each parent gets it privately with their own and their child\'s name.'],
  ['Admin approval', 'Teachers submit messages; an admin approves, edits or sends them back with a comment.'],
  ['Many WhatsApp numbers', 'Link any number of school numbers. Each sends 50 messages on its first day, then 40 a day.'],
  ['Live sending', 'See who is being messaged right now, by which number, and how many are left today.'],
  ['Delivery report', 'Sent, delivered, read or failed for every parent. Retry failed ones; download as CSV.'],
  ['AI Writer', 'Describe the message and get a draft in one of 10 Indian and world languages.'],
  ['Photos, videos, PDFs', 'Attach up to 100 files, sent together with the message.'],
  ['Scheduling', 'Pick a date and time; the message goes out on its own.'],
  ['Templates', 'Ready messages for fees, attendance, holidays, exams, meetings and homework.'],
  ['Phone app and alerts', 'Install it on the phone; notifications with Approve and Send buttons.'],
  ['Staff and security', 'Admin and teacher roles, strong passwords, sign-in protection, nightly backups.'],
];
$('feats').innerHTML = FEATS.map(([t, d], i) => `<div class="feat"><i>${i + 1}</i><b>${t}</b><span>${d}</span></div>`).join('');

const MODS = [
  ['signin', 'Sign in', 'Opening screen', 'Everyone', [
    'Sign in with your school email or phone number and password',
    'Tap the eye icon to show or hide the password',
    'You stay signed in on this device; sign-ins end after 30 days without use',
    'Forgot your password? Ask an admin to set a new one in Settings → Staff & roles',
  ], 'Wrong password 10 times in 15 minutes pauses sign-in for 15 minutes.'],
  ['home', 'Home', 'Menu → Home', 'Everyone', [
    'Totals at a glance: students, parents, groups, messages sent, drafts and failed messages',
    'Quick buttons: Send message, Create group, View reports',
    'Search across students, parents and messages',
    'Notification bell with approvals, replies and sending updates',
    'Admins also see the WhatsApp numbers card (sent today out of each number\'s daily amount) and the live sending board',
  ], 'Teachers see only their own groups and messages here; admins see the whole school.'],
  ['groups', 'Groups', 'Menu → Groups', 'Everyone', [
    'Create a group with + and choose its type: Class, Section, Bus route, Club, Event or Custom',
    'Add students one by one: student name, parent name, parent\'s WhatsApp number',
    'Add a whole class at once by uploading a CSV file (from Excel: File → Save As → CSV)',
    'Pick students already in the school list instead of typing them again',
    'The app flags missing names or wrong numbers before saving',
    'Archive a group you don\'t need now and restore it later, or delete it',
    'Admins choose which teachers can message a group and can merge groups',
  ], 'Numbers without a country code get +91 automatically.'],
  ['compose', 'Compose a message', 'Messages → Compose, or Send message on Home', 'Everyone', [
    'Pick one or more groups; leave out individual parents for this message',
    'Type, start from a template, or ask the AI Writer: choose a tone and a language',
    'Tap {parent_name}, {student_name} or {date} to personalise it for each parent',
    'Attach photos, videos or PDFs; see a WhatsApp-style preview',
    'Schedule it for a later date and time, or keep it as a draft',
    'Teachers tap Submit for approval; admins tap Send',
  ], 'The AI Writer supports English, Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati and Urdu.'],
  ['messages', 'Messages', 'Menu → Messages', 'Everyone', [
    'Messages are sorted by status: Drafts, Pending, Ready to send, Scheduled, Sending and Sent',
    'Open a draft to finish it, or delete it',
    'Withdraw a submitted message back to drafts to change it',
    'Admins see the Approvals list of messages waiting for them',
  ], ''],
  ['approval', 'Approvals', 'Messages → Approvals, or the phone notification', 'Admin', [
    'Read the message, the groups it goes to and the teacher\'s note',
    'Edit the wording yourself, then Approve',
    'Or Reject with a comment: the teacher sees what to change',
    'Approve straight from the phone notification without opening the app',
  ], 'JOURNEY'],
  ['history', 'History and reports', 'Menu → History', 'Everyone', [
    'Every sent message, filterable by group and by sender',
    'Open one to see each parent: Queued, Sent, Delivered, Read or Failed',
    'See which school number sent to each parent',
    'Retry failed parents with one tap',
    'Download the report as a CSV file for Excel',
    'For a scheduled message: Send now or change the time',
  ], 'Teachers see their own messages; admins see everyone\'s.'],
  ['whatsapp', 'WhatsApp numbers', 'Settings → WhatsApp numbers', 'Admin', [
    'Tap Add a WhatsApp number and give it a name, for example "Office phone"',
    'Link it with a code: enter the number, then in WhatsApp go to Linked devices → Link with phone number and type the 8-character code. Or scan the QR code',
    'Each number shows Connected or Not linked, and how many it has sent today',
    'Tap a number to rename it, set its Messages per day (50 on the first day, then 40), relink, log out or remove it',
    'Messages are split in blocks across the numbers, and all of them send at the same time',
  ], 'SIM'],
  ['live', 'Live sending', 'Home (admins), while a message is going out', 'Admin', [
    'One lane per number: the parent being messaged now and the next three',
    'Each number\'s count for today, for example "50 sent successfully"',
    'A feed of the latest sends and failures',
  ], ''],
  ['staff', 'Staff and roles', 'Settings → Staff & roles', 'Admin', [
    'Add staff with +: name, email or phone, password (8 or more characters) and role',
    'Edit a person\'s name, classes or role, or set a new password (it signs them out)',
    'Remove someone: their messages and groups are kept and move to you',
    'Each person is either Admin or Teacher; you can\'t change your own role',
  ], ''],
  ['templates', 'Templates', 'Settings → Message templates', 'Everyone', [
    'Six ready templates: fee reminder, attendance, holiday, exam schedule, parent-teacher meeting, homework',
    'Admins add new templates with a name, an icon and the text',
    'Use {parent_name} and {student_name} in templates too',
  ], ''],
  ['settings', 'Settings and notifications', 'Menu → Settings', 'Everyone', [
    'Change your password (it signs you out on other devices)',
    'Pick the app colour',
    'Turn on phone notifications and tap Send a test',
    'Install the app: on the phone, tap Install the app to add it to the home screen',
    'Sign out',
  ], ''],
];

const STEPS = [
  ['Write', 'Teacher writes', 'The teacher picks groups, writes the message and adds files.'],
  ['Submit', 'Sent for approval', 'Every admin gets a notification with an Approve button.'],
  ['Approve', 'Admin reviews', 'The admin approves, edits, or sends it back with a comment.'],
  ['Send', 'Teacher taps Send', 'Parents are split across the WhatsApp numbers.'],
  ['Track', 'Report per parent', 'Sent, delivered, read or failed for each parent.'],
];
const journey = `<p style="margin:14px 0 0;font-weight:600">A teacher's message in five steps (tap a step):</p>
  <div class="journey" id="steps">${STEPS.map(([t, s, d], i) => `<button class="step" data-i="${i}" aria-pressed="${i === 2}"><span class="sn">${i + 1}</span><b>${t}</b><span>${s}</span><span class="more">${d}</span></button>`).join('')}</div>
  <div class="detail" id="detail" aria-live="polite"></div>`;

const sim = `<p style="margin:16px 0 0;font-weight:600">Try it: how many messages your numbers send</p>
  <div class="ctrls" style="grid-template-columns:minmax(0,1fr)">
    <div class="ctrl"><label for="numbers">WhatsApp numbers linked <output id="oNumbers"></output></label><input type="range" id="numbers" min="1" max="6" value="3"></div>
  </div>
  <div class="result" id="headline" aria-live="polite"></div>
  <div class="lanes" id="lanes"></div><div class="simfoot" id="stats"></div>`;

$('mods').innerHTML = MODS.map(([id, name, where, who, items, tip], i) => {
  const pill = who === 'Admin' ? '<span class="pill">Admin</span>' : who === 'Everyone' ? '<span class="pill t">Admin + Teacher</span>' : '';
  const extra = tip === 'JOURNEY' ? journey : tip === 'SIM' ? sim : tip ? `<div class="tip"><b>Tip:</b> ${esc(tip)}</div>` : '';
  return `<article class="card mod" id="m-${id}"><div class="mhead"><span class="n">${i + 1}</span><h3>${name}</h3><p class="meta"><b>Where:</b> ${esc(where)}</p><p class="meta">${pill}</p></div>
    <div><ul class="tick">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>${extra}</div></article>`;
}).join('');

const showStep = (i) => {
  document.querySelectorAll('.step').forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
  $('detail').innerHTML = `<b>${i + 1}. ${STEPS[i][1]}.</b> ${STEPS[i][2]}`;
};
$('steps').addEventListener('click', (e) => { const b = e.target.closest('.step'); if (b) showStep(+b.dataset.i); });
showStep(2);

function split() {
  const N = +$('numbers').value;
  $('oNumbers').textContent = N;
  let rows = '';
  for (let i = 1; i <= N; i++) {
    rows += `<div class="lane"><div class="lname"><span class="num">${i}</span>Number ${i}</div><div class="track"><div class="fill" style="width:100%">First day: 50</div></div><div class="lcount">50<small>first day</small></div></div>`
      + `<div class="lane"><div class="lname" style="padding-left:36px;color:var(--soft)">then</div><div class="track"><div class="fill" style="width:80%">40 a day</div></div><div class="lcount">40<small>each day after</small></div></div>`;
  }
  $('lanes').innerHTML = rows;
  $('headline').innerHTML = `First day <b>${N * 50}</b> messages, then <b>${N * 40}</b> a day`;
  $('stats').innerHTML = [[N * 50, 'messages on the first day'], [N * 40, 'messages every day after'], [N * 50 + 6 * N * 40, 'messages in the first week'], [fmt(50 * 6.5 / 60), 'to send 50 from one number']]
    .map(([v, t]) => `<div class="stat"><b>${v}</b><span>${t}</span></div>`).join('');
}
const fmt = (m) => `${Math.round(m)} min`;
$('numbers').addEventListener('input', split);
split();

const FAQ = [
  ['Do the numbers send one after another?', 'No. All linked numbers send at the same time: the first 50 parents from number 1, the next 50 from number 2, the next 50 from number 3. Number 2 does not wait for number 1.'],
  ['How many messages can each number send?', 'Each number sends 50 messages on its first day, then 40 a day. With three numbers, that is 150 on the first day and 120 a day after. Set it in Settings → WhatsApp → tap the number → Messages per day.'],
  ['A WhatsApp number shows "Not linked". What do I do?', 'Open Settings → WhatsApp, tap the number and link it again with the code or QR. Check the phone has internet. Until then, the other numbers keep sending.'],
  ['I forgot my password.', 'Ask an admin to set a new one in Settings → Staff & roles. You\'ll be signed out on other devices; then sign in with the new password.'],
  ['It says "Too many sign-in attempts".', 'After 10 wrong passwords in 15 minutes, sign-in pauses for 15 minutes to protect the account. Wait, then try again carefully.'],
  ['Can I send a photo or PDF with the message?', 'Yes. Attach up to 100 files when composing: photos (JPG, PNG, WEBP, HEIC), videos (MP4, MOV, MKV, WEBM, AVI, 3GP) and PDFs, each up to 2 GB. A video over 16 MB arrives as a video file the parent taps to download.'],
  ['Can I add a whole class at once?', 'Yes. In the group, upload a CSV with student name, parent name and WhatsApp number. From Excel use File → Save As → CSV.'],
  ['How do I get notifications on my phone?', 'Open the app on your phone, tap Install the app, then turn on notifications in Settings. Tap "Send a test" to check.'],
  ['A parent shows "Failed".', 'Usually the number is wrong or not on WhatsApp. Correct it in the group, then open the message in History and tap Retry.'],
];
function faq() {
  const term = $('q').value.trim().toLowerCase();
  const list = FAQ.filter(([q, a]) => !term || (q + ' ' + a).toLowerCase().includes(term));
  $('faqlist').innerHTML = list.map(([q, a]) => `<div class="qa"><h3>${esc(q)}</h3><p>${esc(a)}</p></div>`).join('');
  $('empty').style.display = list.length ? 'none' : 'block';
}
$('q').addEventListener('input', faq);
faq();
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
