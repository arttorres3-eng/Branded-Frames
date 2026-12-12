const express = require('express'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const app = express(), PORT = process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const ADMIN = process.env.ADMIN_PASSWORD;
if (!ADMIN) { console.error('Set the ADMIN_PASSWORD environment variable.'); process.exit(1); }
fs.mkdirSync(path.join(DATA, 'img'), { recursive: true });
const DBF = path.join(DATA, 'db.json');
let db = { events: {}, subs: {} };
try { db = JSON.parse(fs.readFileSync(DBF, 'utf8')); } catch (e) {}
let timer = null;
const save = () => { clearTimeout(timer); timer = setTimeout(() => fs.writeFile(DBF, JSON.stringify(db), () => {}), 150); };
const uid = () => crypto.randomBytes(5).toString('hex');
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const token = r => (r.get('authorization') || '').replace(/^Bearer /, '') || String(r.query.t || '');
const isAdmin = r => same(token(r), ADMIN);
const admin = (q, s, n) => isAdmin(q) ? n() : s.status(401).json({ error: 'Unauthorized' });
const hits = {};
const limited = ip => { const n = Date.now(), a = (hits[ip] = (hits[ip] || []).filter(t => n - t < 600000)); if (a.length >= 12) return true; a.push(n); return false; };

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/login', (q, s) => same(str(q.body.password, 200), ADMIN) ? s.json({ ok: true }) : s.status(401).json({ error: 'Wrong password' }));

app.get('/api/events', (q, s) => admin(q, s, () => s.json(Object.values(db.events).sort((a, b) => b.createdAt - a.createdAt))));
app.post('/api/events', (q, s) => admin(q, s, () => {
  const name = str(q.body.name, 80); if (!name) return s.status(400).json({ error: 'Name required' });
  const color = /^#[0-9a-f]{6}$/i.test(q.body.color) ? q.body.color : '#b8862b';
  const e = { id: uid(), name, type: str(q.body.type, 30), color, text: str(q.body.text, 40) || name, closed: false, createdAt: Date.now() };
  db.events[e.id] = e; save(); s.json(e);
}));
app.get('/api/events/:id', (q, s) => { const e = db.events[q.params.id]; e ? s.json(e) : s.status(404).json({ error: 'Not found' }); });
app.patch('/api/events/:id', (q, s) => admin(q, s, () => { const e = db.events[q.params.id]; if (!e) return s.status(404).end(); if (typeof q.body.closed === 'boolean') e.closed = q.body.closed; save(); s.json(e); }));

const subsOf = id => Object.values(db.subs).filter(x => x.eventId === id);
const pub = x => ({ id: x.id, name: x.name, caption: x.caption, createdAt: x.createdAt });
app.get('/api/events/:id/feed', (q, s) => s.json(subsOf(q.params.id).filter(x => x.status === 'approved').sort((a, b) => b.createdAt - a.createdAt).map(pub)));
app.get('/api/events/:id/all', (q, s) => admin(q, s, () => s.json(subsOf(q.params.id).sort((a, b) => b.createdAt - a.createdAt).map(x => ({ ...pub(x), status: x.status })))));
app.post('/api/events/:id/subs', (q, s) => {
  const e = db.events[q.params.id]; if (!e) return s.status(404).json({ error: 'Event not found' });
  if (e.closed) return s.status(403).json({ error: 'This event is closed' });
  if (q.body.adult !== true) return s.status(400).json({ error: 'Guests must be 18 or older' });
  if (limited(q.ip)) return s.status(429).json({ error: 'Too many posts. Try again later.' });
  if (subsOf(e.id).length >= 100) return s.status(403).json({ error: 'Submission limit reached' });
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(q.body.image || ''); if (!m) return s.status(400).json({ error: 'Bad image' });
  const buf = Buffer.from(m[1], 'base64'); if (buf.length > 600000 || buf[0] !== 0xff || buf[1] !== 0xd8) return s.status(400).json({ error: 'Bad image' });
  const x = { id: uid(), eventId: e.id, name: str(q.body.name, 30), caption: str(q.body.caption, 120), status: 'pending', createdAt: Date.now() };
  fs.writeFile(path.join(DATA, 'img', x.id + '.jpg'), buf, err => { if (err) return s.status(500).json({ error: 'Save failed' }); db.subs[x.id] = x; save(); s.json({ ok: true }); });
});
app.post('/api/subs/:sid/status', (q, s) => admin(q, s, () => { const x = db.subs[q.params.sid]; if (!x || !['approved', 'rejected'].includes(q.body.status)) return s.status(400).end(); x.status = q.body.status; save(); s.json({ ok: true }); }));
app.delete('/api/events/:id/subs', (q, s) => admin(q, s, () => { subsOf(q.params.id).forEach(x => { fs.unlink(path.join(DATA, 'img', x.id + '.jpg'), () => {}); delete db.subs[x.id]; }); save(); s.json({ ok: true }); }));
app.get('/api/img/:sid', (q, s) => {
  const x = db.subs[q.params.sid]; if (!x || !/^[a-f0-9]+$/.test(x.id)) return s.status(404).end();
  if (x.status !== 'approved' && !isAdmin(q)) return s.status(403).end();
  s.set('Cache-Control', 'private, max-age=3600').type('jpeg').sendFile(path.join(DATA, 'img', x.id + '.jpg'));
});
app.get('*', (q, s) => s.sendFile(path.join(__dirname, 'public', 'index.html')));
app.listen(PORT, () => console.log('Branded Frames on :' + PORT));
