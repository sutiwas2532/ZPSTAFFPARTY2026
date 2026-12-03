// ROCK AS ONE Party: static Seat Finder (public/) + Best Costume Awards scoring API (/api/score/*)
const CATS = [
  { id: 'male', th: 'ชาย', en: 'Male' },
  { id: 'female', th: 'หญิง', en: 'Female' },
  { id: 'lgbt', th: 'LGBTQ+', en: 'LGBTQ+' },
  { id: 'group', th: 'กลุ่ม', en: 'Group' },
];
const JUDGES = [
  'พี่แนน (พักตร์นลิน บูลกุล)',
  'พี่เพิร์ล (สุนัยนา กิจเกษตรไพศาล)',
  'อาชวี สุวรรณชีพ',
  'Benjamin (เบนจามิน ฮัดซิก)',
  'ดุษฎี สุริยพรรณพงศ์',
  'พี่เอ๋ (กรกมล ตันตินาม)',
  'ลักษมัณ ชูศิริ',
  'พี่ธเนศ (ธเนศ ชูวัฒนะเดช)',
  'วราธร แสงเดือน',
  'ปัฎฐมา คงรังสรรค์',
  'ประภัสสร ตันติพงศ์วิวัฒน์',
  'ฤทธิชัย สินธุวงศ์ภูษา',
  'Hywel (ฮีเวล บรีซ)',
  'นพ.นิธิ ตั้งศิริทรัพย์',
];
const W = [4, 3, 3]; // theme 40%, creativity 30%, stage 30% on a 1–10 scale -> total out of 100

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const bad = (msg, status = 400) => json({ ok: false, error: msg }, status);

async function keys(env) {
  const r = await env.DB.prepare("SELECT k, v FROM config WHERE k IN ('judge_key','admin_key')").all();
  const o = {};
  for (const row of r.results) o[row.k] = row.v;
  return o;
}
async function finalists(env) {
  const r = await env.DB.prepare('SELECT cat, no, name, ord FROM finalists ORDER BY cat, ord').all();
  const out = {};
  for (const c of CATS) out[c.id] = [];
  for (const row of r.results) if (out[row.cat]) out[row.cat].push({ no: row.no, name: row.name || '' });
  return out;
}
const cleanNo = (v) => String(v || '').trim().replace(/^#/, '').replace(/\s+/g, '').toUpperCase().slice(0, 8);
const validNo = (v) => /^[0-9A-Za-z-]{1,8}$/.test(v);

async function api(req, env, url) {
  const path = url.pathname.replace(/\/+$/, '');
  const K = await keys(env);
  let body = {};
  if (req.method === 'POST') {
    try { body = await req.json(); } catch (e) { return bad('invalid json'); }
  }
  const k = url.searchParams.get('k') || body.k || '';
  const a = url.searchParams.get('a') || body.a || '';
  const isJudge = k && k === K.judge_key;
  const isAdmin = a && a === K.admin_key;

  if (path === '/api/score/config' && req.method === 'GET') {
    if (!isJudge && !isAdmin) return bad('unauthorized', 401);
    return json({ ok: true, cats: CATS, judges: JUDGES, weights: W, finalists: await finalists(env) });
  }

  if (path === '/api/score/mine' && req.method === 'GET') {
    if (!isJudge) return bad('unauthorized', 401);
    const judge = url.searchParams.get('judge') || '';
    const r = await env.DB.prepare('SELECT cat, no, s1, s2, s3, total FROM scores WHERE judge = ?').bind(judge).all();
    return json({ ok: true, scores: r.results });
  }

  if (path === '/api/score/submit' && req.method === 'POST') {
    if (!isJudge) return bad('unauthorized', 401);
    const judge = String(body.judge || '');
    const cat = String(body.cat || '');
    const no = cleanNo(body.no);
    const s = [body.s1, body.s2, body.s3].map((x) => Number(x));
    if (!JUDGES.includes(judge)) return bad('unknown judge');
    if (!CATS.some((c) => c.id === cat)) return bad('unknown category');
    if (!validNo(no)) return bad('invalid contestant number');
    if (s.some((x) => !Number.isInteger(x) || x < 1 || x > 10)) return bad('scores must be 1-10');
    const fin = (await finalists(env))[cat];
    if (fin.length && !fin.some((f) => f.no === no)) return bad('not a finalist in this category');
    const total = s[0] * W[0] + s[1] * W[1] + s[2] * W[2];
    await env.DB.prepare(
      'INSERT INTO scores (judge, cat, no, s1, s2, s3, total, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ' +
      'ON CONFLICT(judge, cat, no) DO UPDATE SET s1 = excluded.s1, s2 = excluded.s2, s3 = excluded.s3, total = excluded.total, ts = excluded.ts'
    ).bind(judge, cat, no, s[0], s[1], s[2], total, new Date().toISOString()).run();
    return json({ ok: true, total });
  }

  if (path === '/api/score/results' && req.method === 'GET') {
    if (!isAdmin) return bad('unauthorized', 401);
    const fin = await finalists(env);
    const r = await env.DB.prepare(
      'SELECT cat, no, COUNT(*) AS n, AVG(total) AS avg, AVG(s1) AS a1, AVG(s2) AS a2, AVG(s3) AS a3, GROUP_CONCAT(judge, \'|\') AS judges, MAX(ts) AS last FROM scores GROUP BY cat, no'
    ).all();
    const out = {};
    for (const c of CATS) {
      const rows = r.results.filter((x) => x.cat === c.id).map((x) => ({
        no: x.no,
        name: (fin[c.id].find((f) => f.no === x.no) || {}).name || '',
        n: x.n, avg: x.avg, a1: x.a1, a2: x.a2, a3: x.a3,
        judges: (x.judges || '').split('|').filter(Boolean), last: x.last,
      }));
      for (const f of fin[c.id]) if (!rows.some((x) => x.no === f.no)) rows.push({ no: f.no, name: f.name, n: 0, avg: null, judges: [] });
      rows.sort((p, q) => (q.avg ?? -1) - (p.avg ?? -1));
      out[c.id] = rows;
    }
    return json({ ok: true, cats: CATS, judges: JUDGES, results: out, at: new Date().toISOString() });
  }

  if (path === '/api/score/finalists' && req.method === 'POST') {
    if (!isAdmin) return bad('unauthorized', 401);
    const cat = String(body.cat || '');
    if (!CATS.some((c) => c.id === cat)) return bad('unknown category');
    const items = Array.isArray(body.items) ? body.items : [];
    const seen = new Set();
    const clean = [];
    for (const it of items) {
      const no = cleanNo(it.no);
      if (!validNo(no) || seen.has(no)) continue;
      seen.add(no);
      clean.push({ no, name: String(it.name || '').trim().slice(0, 80) });
    }
    if (clean.length > 10) return bad('too many finalists');
    const stmts = [env.DB.prepare('DELETE FROM finalists WHERE cat = ?').bind(cat)];
    clean.forEach((f, i) => stmts.push(env.DB.prepare('INSERT INTO finalists (cat, no, name, ord) VALUES (?, ?, ?, ?)').bind(cat, f.no, f.name, i)));
    await env.DB.batch(stmts);
    return json({ ok: true, finalists: clean });
  }

  return bad('not found', 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/score/')) {
      try { return await api(req, env, url); } catch (e) { return bad('server error', 500); }
    }
    return env.ASSETS.fetch(req);
  },
};
