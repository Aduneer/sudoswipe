"""Fetch Repology package data for each candidate (cached, 1 req/s per Repology's rules)."""
import json, os, sys, time, urllib.request
here = os.path.dirname(os.path.abspath(__file__))
cache = os.path.join(here, '.cache', 'repology'); os.makedirs(cache, exist_ok=True)
for line in open(os.path.join(here, 'candidates.txt'), encoding='utf-8'):
    line = line.strip()
    if not line: continue
    tid, proj, gh = line.split('|')
    out = os.path.join(cache, proj + '.json')
    if os.path.exists(out): continue
    req = urllib.request.Request(f'https://repology.org/api/v1/project/{proj}', headers={'User-Agent': 'cli-tools-dataset/0.1'})
    data = urllib.request.urlopen(req, timeout=30).read()
    open(out, 'wb').write(data)
    print(tid, len(data), flush=True)
    time.sleep(1.2)
