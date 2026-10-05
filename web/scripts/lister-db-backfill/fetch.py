"""Lister DB backfill, step 1 of 3 — READ-ONLY dump of every source into $BACKFILL_DIR/raw/*.json.
No writes to Sheets or Shopify. Then: `node master.mjs`, `python3 build.py`, and run each
$BACKFILL_DIR/sql/*.sql in name order (e.g. `supabase db query --linked -f <file>` after
`supabase link --project-ref xiriytsyufovfwfymcpz`). Every statement is idempotent (ON CONFLICT on
change_events.source_key / job_runs.id), so re-running refreshes rows instead of duplicating them.
Secrets come from web/.env.local and the theme repo .env; nothing is printed; auth_users passwords are dropped."""
import json, os, re, sys, warnings, urllib.request, urllib.parse
warnings.filterwarnings('ignore')
from google.oauth2 import service_account
import google.auth.transport.requests

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('BACKFILL_DIR', '/tmp/lister-db-backfill')
RAW = os.path.join(WORK, 'raw'); os.makedirs(RAW, exist_ok=True)
LISTER = '/Users/saadaa/Documents/shopify-product-lister'
THEME_ENV = '/Users/saadaa/Documents/Shopify Main Theme Pull/.env'
MASTER = '1svmsaU2ixm8rL0gYO3jmZGvOqRZ5h_3pTz9NNjxwxxI'

def env(path):
    out, key = {}, None
    for line in open(path):
        m = re.match(r'^([A-Za-z_][A-Za-z0-9_]*)=(.*)$', line.rstrip('\n'))
        if m: out[m.group(1)] = m.group(2).strip().strip('"').strip("'")
    return out

le = env(f'{LISTER}/web/.env.local')
te = env(THEME_ENV)

def creds(info):
    c = service_account.Credentials.from_service_account_info(info, scopes=['https://www.googleapis.com/auth/spreadsheets.readonly'])
    c.refresh(google.auth.transport.requests.Request()); return c.token

lister_info = None
for p in [os.path.join(LISTER, 'web', le['GOOGLE_SHEETS_CREDENTIALS_PATH']), os.path.join(LISTER, le['GOOGLE_SHEETS_CREDENTIALS_PATH'])]:
    if os.path.exists(p): lister_info = json.load(open(p)); break
tok_l = creds(lister_info) if lister_info else None
tok_t = creds(json.loads(te['GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON']))

def sget(tok, sid, rng, render='FORMATTED_VALUE'):
    url = f'https://sheets.googleapis.com/v4/spreadsheets/{sid}/values/{urllib.parse.quote(rng)}?valueRenderOption={render}'
    req = urllib.request.Request(url, headers={'Authorization': f'Bearer {tok}'})
    return json.load(urllib.request.urlopen(req)).get('values', [])

def tabs(tok, sid):
    url = f'https://sheets.googleapis.com/v4/spreadsheets/{sid}?fields=sheets.properties.title'
    req = urllib.request.Request(url, headers={'Authorization': f'Bearer {tok}'})
    return [s['properties']['title'] for s in json.load(urllib.request.urlopen(req))['sheets']]

def try_both(fn):
    for t in (tok_l, tok_t):
        if not t: continue
        try: return fn(t)
        except Exception as e: last = e
    raise last

T = "'Master Change Log 2.0'"
master = {
    'values': try_both(lambda t: sget(t, MASTER, f'{T}!A1:M')),
    'time': try_both(lambda t: sget(t, MASTER, f'{T}!C1:C', 'FORMULA')),
    'doc': try_both(lambda t: sget(t, MASTER, f'{T}!M1:M', 'FORMULA')),
}
json.dump(master, open(f'{RAW}/master.json', 'w'))
print('master rows', len(master['values']))

sid = le['GOOGLE_SHEET_ID']
print('lister tabs', try_both(lambda t: tabs(t, sid)))
for tab in ['change_log', 'auth_users', 'collection_changes']:
    try:
        v = try_both(lambda t: sget(t, sid, f'{tab}!A1:L'))
        if tab == 'auth_users':  # never keep the password column
            v = [r[:3] + [''] + r[4:] for r in v]
        json.dump(v, open(f'{RAW}/{tab}.json', 'w')); print(tab, len(v))
    except Exception as e: print(tab, 'ERR', e)

# Shopify — read-only GraphQL queries only
STORE = 'saadaa-design.myshopify.com'
def gql(q, v=None):
    req = urllib.request.Request(f'https://{STORE}/admin/api/2024-10/graphql.json', data=json.dumps({'query': q, 'variables': v or {}}).encode(),
        headers={'X-Shopify-Access-Token': te['admin_access_token'], 'Content-Type': 'application/json'})
    d = json.load(urllib.request.urlopen(req))
    if d.get('errors'): raise RuntimeError(d['errors'])
    return d['data']
mfs, after = [], None
while True:
    d = gql('query($a:String){ shop { metafields(namespace:"custom", first:100, after:$a){ pageInfo{hasNextPage endCursor} nodes{ key type updatedAt value } } } }', {'a': after})
    c = d['shop']['metafields']; mfs += c['nodes']
    if not c['pageInfo']['hasNextPage']: break
    after = c['pageInfo']['endCursor']
keep = [m for m in mfs if re.search(r'history|nav_rank', m['key'])]
json.dump({m['key']: m['value'] for m in keep}, open(f'{RAW}/shop_mf.json', 'w'))
for m in keep: print('mf', m['key'], len(m['value']))
