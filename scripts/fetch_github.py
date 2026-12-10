"""Fetch stars/language/license/homepage/description for each candidate via `gh api graphql`."""
import json, os, subprocess
here = os.path.dirname(os.path.abspath(__file__))
rows = [l.strip().split('|') for l in open(os.path.join(here, 'candidates.txt'), encoding='utf-8') if l.strip()]
cache_file = os.path.join(here, '.cache', 'github.json')
out = json.load(open(cache_file, encoding='utf-8')) if os.path.exists(cache_file) else {}  # merge, so a partial run never drops tools
for i in range(0, len(rows), 30):
    chunk = rows[i:i+30]
    parts = []
    for j, (tid, proj, gh) in enumerate(chunk):
        o, n = gh.split('/')
        parts.append(f'r{j}: repository(owner:"{o}", name:"{n}") {{ nameWithOwner stargazerCount isArchived homepageUrl description primaryLanguage {{ name }} licenseInfo {{ spdxId name }} pushedAt }}')
    q = 'query {' + '\n'.join(parts) + '}'
    res = subprocess.run(['gh', 'api', 'graphql', '-f', 'query=' + q], capture_output=True, text=True, encoding='utf-8')
    d = json.loads(res.stdout)
    if 'errors' in d: print(d['errors'])
    for j, (tid, proj, gh) in enumerate(chunk):
        out[tid] = d['data'][f'r{j}']
json.dump(out, open(cache_file, 'w', encoding='utf-8'), indent=1)
for k, v in out.items():
    if not v: print(k, 'NONE'); continue
    print(k.ljust(12), v['nameWithOwner'].ljust(32), v['stargazerCount'], (v['primaryLanguage'] or {}).get('name'), (v['licenseInfo'] or {}).get('spdxId'), 'ARCHIVED' if v['isArchived'] else '', v['pushedAt'][:10])
