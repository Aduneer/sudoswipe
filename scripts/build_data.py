"""Merge hand-written card copy (data/tools.src.json) with verified package names
(Repology cache) and GitHub stats into data/tools.json, the file the site loads.

Run fetch_repology.py and fetch_github.py first. Usage: python scripts/build_data.py
"""
import json, os, datetime

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
cache = os.path.join(here, '.cache')

cand = {}
for line in open(os.path.join(here, 'candidates.txt'), encoding='utf-8'):
    if line.strip():
        tid, proj, gh = line.strip().split('|')
        cand[tid] = (proj, gh)

src = json.load(open(os.path.join(root, 'data', 'tools.src.json'), encoding='utf-8'))
gh = json.load(open(os.path.join(cache, 'github.json'), encoding='utf-8'))

# Nix attribute names, each checked against nixpkgs master (pkgs/by-name or all-packages.nix).
NIX = {'yq': 'yq-go', 'jj': 'jujutsu', 'rga': 'ripgrep-all', 'qalc': 'libqalculate', 'taskwarrior': 'taskwarrior3',
       'bore': 'bore-cli'}
# Where Repology lists several binaries, the one a user actually installs.
PICK = {'pandoc': {'arch': 'pandoc-cli', 'brew': 'pandoc', 'apt': 'pandoc'},
        'ffmpeg': {'brew': 'ffmpeg', 'arch': 'ffmpeg', 'apt': 'ffmpeg', 'aur': None},
        'uv': {'arch': 'uv'}, 'ollama': {'arch': 'ollama', 'aur': None}, 'atuin': {'arch': 'atuin'},
        'llm': {'aur': 'python-llm'}, 'topgrade': {'aur': 'topgrade'}, 'viddy': {'aur': 'viddy'},
        'posting': {'aur': 'posting'}, 'bpftop': {'brew': None},
        'qalc': {'brew': 'libqalculate', 'arch': 'libqalculate', 'apt': 'qalc'}}
# Checked by hand: Repology merges pandoc's apt package into another project and cava's into a
# Java library; Debian's llm sits in contrib only (checked on api.ftp-master.debian.org/madison).
APT_FIX = {'pandoc': {'apt': 'pandoc', 'aptWhere': 'ubuntu24'}, 'cava': {'apt': 'cava', 'aptWhere': 'debian13'},
           'llm': {}}
LICENSE_FIX = {'duf': 'MIT', 'jq': 'MIT', 'miller': 'BSD-2-Clause', 'tokei': 'MIT/Apache-2.0',
               'neovim': 'Apache-2.0', 'ouch': 'MIT', 'ffmpeg': 'LGPL-2.1+', 'fish': 'GPL-2.0',
               'nvtop': 'GPL-3.0', 'ripgrep': 'MIT/Unlicense', 'entr': 'ISC', 'rga': 'AGPL-3.0',
               'xonsh': 'BSD-2-Clause', 'qalc': 'GPL-2.0'}
LANG_FIX = {'posting': 'Python', 'neovim': 'C/Lua', 'browsh': 'Go'}
# In Omarchy's install/omarchy-base.packages (basecamp/omarchy, checked 2026-12-09).
OMARCHY = {'ripgrep', 'fd', 'bat', 'eza', 'zoxide', 'fzf', 'btop', 'jq', 'lazygit', 'starship',
           'gum', 'tmux', 'uv', 'fastfetch', 'yt-dlp', 'ffmpeg', 'mise', 'neovim'}
BAD = ('lib', 'golang-')
BAD_SUFFIX = ('-dev', '-doc', '-common', '-runtime', '-data', '-prof', '-xfont', '-git', '-server',
              '-completion', '-docs')


def names(e):
    if 'binnames' in e: return e['binnames']
    if 'binname' in e: return [e['binname']]
    return [e.get('srcname')]


def ok(n):
    return n and not n.startswith(BAD) and not n.endswith(BAD_SUFFIX)


def choose(opts, tid, t):
    opts = [o for o in opts if ok(o)]
    if not opts: return None
    for pref in (tid, t.get('cmd'), cand[tid][0]):
        if pref in opts: return pref
    return sorted(opts, key=len)[0]


# Blind-date tools (niche: true) name the main-deck tools that signal a fit; every one has to exist.
main_ids = {t['id'] for t in src if not t.get('niche')}
for t in src:
    if t.get('niche'):
        bad = [k for k in t.get('kin', []) if k not in main_ids]
        assert t.get('kin') and not bad, (t['id'], bad)

out = []
for t in src:
    tid = t['id']
    proj, repo = cand[tid]
    rep = json.load(open(os.path.join(cache, 'repology', proj + '.json'), encoding='utf-8'))
    per = {}
    for e in rep:
        key = {'homebrew': 'brew', 'arch': 'arch', 'aur': 'aur', 'ubuntu_24_04': 'u24',
               'debian_13': 'd13', 'ubuntu_26_04': 'u26', 'nix_unstable': 'nix'}.get(e['repo'])
        if not key or (e.get('status') == 'rolling' and key != 'aur'): continue
        for n in names(e):
            per.setdefault(key, [])
            if n not in per[key]: per[key].append(n)
    pick = PICK.get(tid, {})
    pk = {}
    pk['brew'] = pick.get('brew', choose(per.get('brew', []), tid, t))
    pk['pacman'] = pick.get('arch', choose(per.get('arch', []), tid, t))
    if not pk['pacman']:
        pk['aur'] = pick.get('aur', choose([n for n in per.get('aur', []) if not n.endswith('-git')], tid, t))
    apt = None
    for where in ('u24', 'u26', 'd13'):
        a = pick.get('apt') if pick.get('apt') in per.get(where, []) else choose(per.get(where, []), tid, t)
        if a:
            apt = apt or {'name': a}
            apt[where] = True
    if apt:
        pk['apt'] = apt['name']
        pk['aptWhere'] = 'ubuntu24' if apt.get('u24') else ('ubuntu26' if apt.get('u26') else 'debian13')
    if tid in APT_FIX:
        pk.pop('apt', None); pk.pop('aptWhere', None); pk.update(APT_FIX[tid])
    pk['nix'] = NIX.get(tid, tid)
    pk = {k: v for k, v in pk.items() if v}

    g = gh[tid]
    rec = {k: v for k, v in t.items()}
    rec.setdefault('name', tid)
    rec.update({
        'repo': g['nameWithOwner'],
        'home': g['homepageUrl'] or ('https://github.com/' + g['nameWithOwner']),
        'stars': g['stargazerCount'],
        'lang': LANG_FIX.get(tid, (g['primaryLanguage'] or {}).get('name')),
        'license': LICENSE_FIX.get(tid, (g['licenseInfo'] or {}).get('spdxId')),
        'pkgs': pk,
    })
    if tid in OMARCHY: rec['omarchy'] = True
    out.append(rec)

meta = {'generated': datetime.date.today().isoformat(),
        'sources': 'Package names: Repology API (repology.org), nixpkgs master. Stats: GitHub API.',
        'tools': out}
json.dump(meta, open(os.path.join(root, 'data', 'tools.json'), 'w', encoding='utf-8'),
          ensure_ascii=False, separators=(',', ':'))
for r in out:
    print(r['id'].ljust(11), json.dumps(r['pkgs']), r['license'], r['lang'])
