"""raw/*.json -> sql/NN_<table>_<batch>.sql. Every insert is ON CONFLICT DO NOTHING (idempotent re-runs)."""
import json, os, re, uuid, datetime as dt, collections

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('BACKFILL_DIR', '/tmp/lister-db-backfill')
RAW, OUT = os.path.join(WORK, 'raw'), os.path.join(WORK, 'sql')
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))
NS = uuid.UUID('6f5dc179-d09d-4330-93ba-254f3f8a1599')
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
load = lambda n: json.load(open(os.path.join(RAW, n)))

def q(s):
    if s is None: return 'null'
    return "'" + str(s).replace("'", "''") + "'"
def j(v):
    return 'null' if v is None else q(json.dumps(v, ensure_ascii=False)) + '::jsonb'

# ── members ────────────────────────────────────────────────────────────────────────────────
au = load('auth_users.json')
H = au[0]
members = []
for r in au[1:]:
    r = r + [''] * (len(H) - len(r))
    row = dict(zip(H, r))
    if not row['email'].strip(): continue
    members.append(row)
email_of = {}
for m in members:
    email_of[m['name'].strip().lower()] = m['email'].strip().lower()
    email_of[m['email'].strip().lower()] = m['email'].strip().lower()
first = collections.defaultdict(set)
for m in members: first[m['name'].strip().split(' ')[0].lower()].add(m['email'].strip().lower())

def actor_email(label):
    l = (label or '').strip().lower()
    if not l: return None
    if l in email_of: return email_of[l]
    f = first.get(l.split(' ')[0])
    return next(iter(f)) if f and len(f) == 1 and ' ' not in l else None

def ts_or_null(s):
    s = (s or '').strip()
    return s if re.match(r'^\d{4}-\d{2}-\d{2}T', s) else None

stmts = []
for m in members:
    stmts.append('(' + ','.join([
        q(m['email'].strip().lower()), q(m['name'].strip() or m['email']), q(m['role'] if m['role'] in ('admin', 'uploader', 'graphic') else 'uploader') + '::member_role',
        q(m['position'] or None), q(m['picture'] or None), q(m['notes'] or None),
        q(ts_or_null(m['added_at']) or '2026-04-18T00:00:00Z'), q(ts_or_null(m['last_login'])),
        q('deactivated' if m['status'] == 'deactivated' else 'active')]) + ')')
member_sql = ('insert into public.members (email,name,role,position,picture_url,notes,added_at,last_login_at,status) values\n'
              + ',\n'.join(stmts) + '\non conflict (email) do nothing;\n')
# invited_by: the sheet stores an email or name
for m in members:
    inv = actor_email(m['invited_by'])
    if inv and inv != m['email'].lower():
        member_sql += f"update public.members set invited_by = (select id from public.members where email = {q(inv)}) where email = {q(m['email'].lower())} and invited_by is null;\n"
open(os.path.join(OUT, '01_members.sql'), 'w').write(member_sql)

# ── change events ──────────────────────────────────────────────────────────────────────────
events = []  # dicts
def ev(source_key, occurred_at, area, action, kind, tid, label, summary, before=None, after=None, actor=None, run_key=None, theme_id=None):
    events.append(dict(source_key=source_key, occurred_at=occurred_at, area=area, action=action, kind=kind, tid=str(tid or '—'),
                       label=label, summary=summary or action, before=before, after=after, actor=actor or 'unknown', run_key=run_key, theme_id=theme_id))

# 1. Master Change Log 2.0 → area 'website'
URLKIND = {'collections': 'collection', 'pages': 'page', 'products': 'product', 'blogs': 'blog'}
for e in load('master_entries.json'):
    occurred = dt.datetime.fromtimestamp(e['ts'] / 1000, dt.timezone.utc).isoformat()
    impact = e['impact'].strip()
    if impact and impact not in ('—', '-'):
        kind, tid = 'template', impact
    else:
        m = re.search(r'/(collections|pages|products|blogs)/([^\s?#]+)', e['page'])
        kind, tid = (URLKIND[m.group(1)], m.group(2)) if m else ('module', e['page'] or 'general')
    after = {'text': e['after'] or None, 'files': e['files'] or None, 'status': e['status'] or None, 'stage': e['stage'] or None,
             'doc': e['doc'], 'code_url': e['codeUrl'] or None, 'page': e['page'] or None, 'sheet_row': e['row']}
    after = {k: v for k, v in after.items() if v is not None}
    ev(f"master:{e['row']}", occurred, 'website', (e['status'] or 'logged').lower(), kind, tid, e['pageLabel'],
       e['description'] or e['title'], {'text': e['before']} if e['before'] else None, after, e['by'])

# 2. Lister metafield histories (richer than the sheet rows, so these win the dedupe below)
mf = {k: json.loads(v) for k, v in load('shop_mf.json').items()}
mf_marks = []  # (area, actor, epoch) for dedupe against the change_log tab
def mark(area, actor, iso):
    mf_marks.append((area, (actor or '').strip().lower(), dt.datetime.fromisoformat(iso.replace('Z', '+00:00')).timestamp()))

HISTORY_AREA = {'collections': 'collections', 'pdp_categories': 'pdp_categories', 'customer_tags': 'customer_tags',
                'product_master': 'product_master', 'users': 'users', 'prelaunch': 'prelaunch'}
for key, val in mf.items():
    m = re.match(r'lister_history_(\w+)$', key)
    if not m: continue
    area = HISTORY_AREA.get(m.group(1), m.group(1))
    for e in val:
        kind = {'collections': 'collection', 'users': 'member', 'pdp_categories': 'pdp_category', 'customer_tags': 'customer'}.get(area, 'item')
        imgs = e.get('images') or []
        ev(f"mf:{key}:{e['id']}", e['at'], area, e['action'], kind, e.get('subjectId') or e.get('subject') or e['action'], e.get('subject'),
           f"{e['action']}: {'; '.join(e.get('changes') or [])}",
           {'images': [{'field': i['field'], 'urls': i['before']} for i in imgs if i.get('before')]} if any(i.get('before') for i in imgs) else None,
           {'changes': e.get('changes'), **({'images': [{'field': i['field'], 'urls': i['after']} for i in imgs]} if imgs else {}), 'role': e.get('role')},
           e.get('by'))
        mark(area, e.get('by'), e['at'])

for i, e in enumerate(mf.get('prelaunch_history', [])):
    act = 'Pre-Launch Pricing Applied' if e['action'] == 'apply' else 'Pre-Launch Pricing Cleared'
    price = f" ₹{e.get('price')}" + (f" (was ₹{e['compareAt']})" if e.get('compareAt') else '') if e.get('price') else ''
    ev(f"mf:prelaunch_history:{e['ts']}:{e['tag']}:{e['action']}", e['ts'], 'prelaunch', act, 'tag', e['tag'], e['tag'],
       f"{act}: tag {e['tag']}{price} on {e.get('count', 0)} products", None,
       {k: e[k] for k in ('price', 'compareAt', 'count') if k in e}, e.get('user'))
    mark('prelaunch', e.get('user'), e['ts'])

for chart, entries in (mf.get('size_chart_history') or {}).items():
    for k, e in enumerate(entries):
        ev(f"mf:size_chart_history:{chart}:{e['at']}:{e['action']}", e['at'], 'size_charts', f"size_chart.{e['action']}", 'size_chart', chart,
           (e.get('after') or e.get('before') or {}).get('name') or f'Size chart {chart}',
           f"Size chart {chart} {e['action']}: {'; '.join(e.get('changes') or [])}", e.get('before'),
           {**(e.get('after') or {}), **({'products': e['products']} if e.get('products') else {})} or None, e.get('by'))
        mark('size_charts', e.get('by'), e['at'])

runs = []  # job_runs
def run_status(ok, failed):
    return 'failed' if ok == 0 and failed > 0 else 'partial' if failed > 0 else 'ok'

for e in mf.get('color_launch_history', []):
    rk = f"color_launch:{e['id']}"
    runs.append(dict(key=rk, job='color_launch', actor=e.get('user'), started=e['ts'], status=run_status(e.get('success', 0), e.get('failed', 0)),
                     summary={'source': f"mf:color_launch_history:{e['id']}", 'family': e.get('family'), 'colors': e.get('colors'),
                              'success': e.get('success'), 'failed': e.get('failed'), 'errors': e.get('errors')}, error='; '.join(e.get('errors') or []) or None))
    ev(f"mf:color_launch_history:{e['id']}", e['ts'], 'color_launch', 'New Color Launch', 'family', e.get('family') or e['id'], e.get('family'),
       f"New colour launch {e.get('family') or ''}: {', '.join(c['name'] for c in e.get('colors') or [])} — {e.get('success', 0)} created, {e.get('failed', 0)} failed",
       None, {'colors': e.get('colors'), 'sources': e.get('sources'), 'created': e.get('created'), 'familyUpdated': e.get('familyUpdated'), 'errors': e.get('errors')},
       e.get('user'), rk)
    mark('color_launch', e.get('user'), e['ts'])
    for what in ('undone', 'activated'):
        if e.get(f'{what}At'):
            ev(f"mf:color_launch_history:{e['id']}:{what}", e[f'{what}At'], 'color_launch', f'Color Launch {what.capitalize()}', 'family', e.get('family') or e['id'],
               e.get('family'), f"Colour launch {e.get('family') or e['id']} {what}", None, None, e.get(f'{what}By'), rk)

uploads = []  # upload_rows
for e in mf.get('upload_history', []):
    rk = f"upload:{e['id']}"
    runs.append(dict(key=rk, job='upload', actor=e.get('user'), started=e['ts'], status=run_status(e.get('created', 0) + e.get('partial', 0), e.get('failed', 0)),
                     summary={'source': f"mf:upload_history:{e['id']}", 'filename': e.get('filename'), 'templateSuffix': e.get('templateSuffix'), 'rows': e.get('rows'),
                              'created': e.get('created'), 'partial': e.get('partial'), 'failed': e.get('failed'), 'families': e.get('families'), 'sheetLog': e.get('sheetLog')}, error=None))
    failed_rows = {f['row']: f['data'] for f in e.get('failedRows') or []}
    seen = set()
    for p in e.get('products') or []:
        if p['row'] in seen: continue
        seen.add(p['row'])
        uploads.append(dict(run=rk, row=p['row'], status=p['status'], error='; '.join(p.get('issues') or []) or None,
                            raw={**p, **({'sheet': failed_rows[p['row']]} if p['row'] in failed_rows else {})}))
    ev(f"mf:upload_history:{e['id']}", e['ts'], 'upload', 'Product Upload', 'upload', e['id'], e.get('filename'),
       f"Product Upload {e.get('filename') or ''}: {e.get('created', 0)}/{e.get('rows', 0)} created ({e.get('partial', 0)} partial, {e.get('failed', 0)} failed)",
       None, {'families': e.get('families'), 'products': [{'id': p['id'], 'title': p['title'], 'status': p['status']} for p in e.get('products') or []]}, e.get('user'), rk)
    mark('upload', e.get('user'), e['ts'])
    for what in ('undone', 'activated'):
        if e.get(f'{what}At'):
            ev(f"mf:upload_history:{e['id']}:{what}", e[f'{what}At'], 'upload', f'Upload {what.capitalize()}', 'upload', e['id'], e.get('filename'),
               f"Upload {e.get('filename') or e['id']} {what}", None, None, e.get(f'{what}By'), rk)

for e in mf.get('nav_history', []):
    ev(f"mf:nav_history:{e['id']}", e['ts'], 'home_nav', 'Home Nav Pushed', 'menu', 'drawer', e.get('theme'),
       f"Home Nav — drawer menu: {'; '.join(e.get('changes') or [])}", None,
       {k: e.get(k) for k in ('changes', 'edited', 'added', 'removed', 'reordered')}, e.get('user'))
    mark('home_nav', e.get('user'), e['ts'])

for e in mf.get('subpage_snapshot_history', []):
    ev(f"mf:subpage_snapshot_history:{e['id']}", e['ts'], 'subpages', 'Sub-page snapshots rebuilt', 'theme', e.get('theme') or 'live', e.get('theme'),
       'Sub-page snapshots rebuilt: ' + ' / '.join(e.get('lines') or []), None,
       {k: e.get(k) for k in ('lines', 'rows', 'written', 'failed')}, e.get('user'))
    mark('subpages', e.get('user'), e['ts'])

# 3. The Lister's own Google Sheet change_log tab (the permanent record), deduped against 2.
def area_of(action):
    a = action.lower()
    for pat, area in [(r'size chart', 'size_charts'), (r'^image ', 'images'), (r'collection|metaobject', 'collections'), (r'product (created|upload)', 'upload'),
                      (r'duplicate', 'duplicate'), (r'nav', 'home_nav'), (r'pre-launch|countdown', 'prelaunch'), (r'pdp category', 'pdp_categories'),
                      (r'colou?r family', 'colors'), (r'new colou?r launch', 'color_launch'), (r'member|role|password|signed in', 'users'),
                      (r'size chart', 'size_charts'), (r'sub-page', 'subpages'), (r'bundle', 'bundles'), (r'customer', 'customer_tags')]:
        if re.search(pat, a): return area
    return 'lister'
KIND = {'images': 'product', 'collections': 'collection', 'upload': 'product', 'duplicate': 'product', 'home_nav': 'menu', 'prelaunch': 'tag',
        'pdp_categories': 'pdp_category', 'colors': 'family', 'color_launch': 'family', 'users': 'member', 'size_charts': 'size_chart', 'subpages': 'theme'}

def parse_ist(s):
    s = s.strip()
    m = re.match(r'^(\d{1,2})/(\d{1,2})/(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?m\.?)?$', s, re.I)
    if not m: return None
    d, mo, y, h, mi, se, ap = m.groups()
    h = int(h)
    if ap:
        h = h % 12 + (12 if ap.lower().startswith('p') else 0)
    return dt.datetime(int(y), int(mo), int(d), h, int(mi), int(se or 0), tzinfo=IST)

marks_by = collections.defaultdict(list)
for area, actor, t in mf_marks: marks_by[(area, actor)].append(t)
used = set()
skipped_dup = skipped_bad = 0
cl = load('change_log.json')
for i, r in enumerate(cl[1:], start=2):
    r = r + [''] * (6 - len(r))
    ts, user, role, action, details, typ = r[:6]
    if not (ts.strip() or action.strip()): continue
    t = parse_ist(ts)
    if not t: skipped_bad += 1; continue
    area = area_of(action)
    if action.strip() == 'Signed in':
        details = re.sub(r'(?i)(token|password)\S*', '[redacted]', details)
    hit = next((x for x in marks_by.get((area, user.strip().lower()), []) if abs(x - t.timestamp()) <= 180 and (area, user.strip().lower(), x) not in used), None)
    if hit is not None:
        used.add((area, user.strip().lower(), hit)); skipped_dup += 1; continue
    pid = re.search(r'from product (\d+)|— id (\d+)', details)
    added = re.search(r'added to "([^"]+)"', details)
    gid = re.search(r'gid://shopify/\w+/\d+', details)
    email = re.search(r'[\w.+-]+@[\w-]+\.[\w.]+', details)
    tag = re.search(r'tag "([^"]+)"', details)
    quoted = re.search(r'"([^"]+)"', details)
    code = re.match(r'([A-Z][A-Z0-9]{2,}):', details)
    chart = re.match(r'Size chart (\d+)', action)
    label = (added or tag or quoted).group(1) if (added or tag or quoted) else None
    tid = ((chart.group(1) if chart else None) or (f'gid://shopify/Product/{pid.group(1) or pid.group(2)}' if pid else None) or (added.group(1) if added else None)
           or (gid.group(0) if gid else None) or (email.group(0) if email else None) or (tag.group(1) if tag else None)
           or (quoted.group(1) if quoted else None) or (code.group(1) if code else None) or action)
    ev(f'change_log:{i}', t.isoformat(), area, action.strip(), 'file' if tid.startswith('gid://shopify/MediaImage/') else KIND.get(area, 'item'), tid, label,
       f"{action.strip()}: {details.strip()}" if details.strip() else action.strip(), None,
       {k: v for k, v in (('role', role), ('type', typ)) if v} or None, user)

# events → SQL
def ev_sql(e):
    email = actor_email(e['actor'])
    return '(' + ','.join([
        q(e['source_key']), q(e['occurred_at']), q(e['area']), q(e['action']), q(e['kind']), q(e['tid']), q(e['label']),
        j(e['before']), j(e['after']), q(e['summary']),
        f"(select id from public.members where email = {q(email)})" if email else 'null',
        q(e['actor']), f"'{uuid.uuid5(NS, e['run_key'])}'::uuid" if e['run_key'] else 'null', q(e['theme_id'])]) + ')'

# job runs first (events reference them)
rs = []
for r in runs:
    email = actor_email(r['actor'])
    rs.append('(' + ','.join([f"'{uuid.uuid5(NS, r['key'])}'::uuid", q(r['job']), "'manual'::run_trigger",
        f"(select id from public.members where email = {q(email)})" if email else 'null', q(r['status']) + '::run_status',
        q(r['started']), q(r['started']), j({**r['summary'], 'actor': r['actor']}), q(r['error'])]) + ')')
open(os.path.join(OUT, '02_job_runs.sql'), 'w').write(
    'insert into public.job_runs (id,job_key,trigger,actor_id,status,started_at,finished_at,summary,error) values\n' + ',\n'.join(rs) + '\non conflict (id) do nothing;\n')
ur = [f"('{uuid.uuid5(NS, u['run'])}'::uuid,{u['row']},{q(u['status'])},{q(u['error'])},{j(u['raw'])})" for u in uploads]
open(os.path.join(OUT, '03_upload_rows.sql'), 'w').write(
    'insert into public.upload_rows (run_id,row_no,status,error,raw) values\n' + ',\n'.join(ur) + '\non conflict (run_id,row_no) do nothing;\n')

COLS = 'source_key,occurred_at,area,action,target_kind,target_id,target_label,before,after,summary,actor_id,actor_label,run_id,theme_id'
B = 200
for n in range(0, len(events), B):
    chunk = events[n:n + B]
    open(os.path.join(OUT, f'10_change_events_{n // B:03d}.sql'), 'w').write(
        f'insert into public.change_events ({COLS}) values\n' + ',\n'.join(ev_sql(e) for e in chunk) + '\non conflict (source_key) do update set ' + ', '.join(f'{c} = excluded.{c}' for c in COLS.split(',')[1:]) + ';\n')

# nav_rank_rules ← custom.nav_rank_hidden (keep list: custom.nav_rank_keep, absent on the shop)
nr = {}
for h in mf.get('nav_rank_hidden', []):
    if h.get('handle'): nr[h['handle']] = h
for h in mf.get('nav_rank_keep', []) or []:
    pass  # keep entries carry blockId/title only, no handle — see report
vals = [f"({q(h['handle'])},'hidden_zero_stock',{q(h.get('reason', '') + (' · ' + h['sub'] if h.get('sub') else ''))},{q(h.get('hiddenAt'))})" for h in nr.values()]
if vals:
    open(os.path.join(OUT, '04_nav_rank_rules.sql'), 'w').write(
        'insert into public.nav_rank_rules (collection_handle,rule,reason,set_at) values\n' + ',\n'.join(vals) + '\non conflict (collection_handle) do nothing;\n')

c = collections.Counter(e['area'] for e in events)
print('members', len(members), 'runs', len(runs), 'upload_rows', len(uploads), 'nav_rank', len(vals))
print('events', len(events), dict(c))
print('change_log rows skipped as dup of metafield history:', skipped_dup, 'unparseable ts:', skipped_bad)
print('unmatched actors:', collections.Counter(e['actor'] for e in events if not actor_email(e['actor'])).most_common())
