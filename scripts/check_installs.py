"""Check that every install command in data/tools.json still works on paper: does each package
name still exist where the site says it does? Changes nothing, only reports.

Asks the package managers' own indexes, not Repology, so it doesn't repeat the mistakes the data
was built with:
  brew    formulae.brew.sh, the whole formula list (also renamed, deprecated and disabled ones)
  pacman  the core and extra databases from Arch's own mirror
  aur     the AUR's RPC (also orphaned and out-of-date ones)
  apt     the Packages index of the release each tool names (Ubuntu 24.04, 26.04, Debian 13)
  nix     nixpkgs master: pkgs/by-name, else all-packages.nix; aliases.nix for renames

It doesn't install anything, so a package that exists but doesn't build is not caught.

Usage: python scripts/check_installs.py        (about a minute, exit code 1 if a name is gone)
"""
import collections, concurrent.futures, gzip, io, json, lzma, os, re, sys, tarfile
import urllib.error, urllib.parse, urllib.request

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {'User-Agent': 'cli-tools-dataset/0.1'}
NIXPKGS = 'https://raw.githubusercontent.com/NixOS/nixpkgs/master/pkgs/'
# universe and multiverse are switched on in a normal Ubuntu; Debian's contrib and non-free aren't.
APT = {'ubuntu24': ('http://archive.ubuntu.com/ubuntu/dists/noble', ('main', 'universe', 'multiverse')),
       'ubuntu26': ('http://archive.ubuntu.com/ubuntu/dists/resolute', ('main', 'universe', 'multiverse')),
       'debian13': ('http://deb.debian.org/debian/dists/trixie', ('main',))}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()


def brew():
    names, gone, notes = set(), {}, {}
    for f in json.loads(get('https://formulae.brew.sh/api/formula.json')):
        n = f['name']
        names.add(n)
        names.update(f.get('aliases') or [])
        for old in f.get('oldnames') or []:
            notes[old] = f'renamed to {n}'
            names.add(old)
        if f.get('disabled'):
            gone[n] = f'disabled: {f.get("disable_reason")}'
        elif f.get('deprecated'):
            notes[n] = f'deprecated: {f.get("deprecation_reason")}'
    return names, gone, notes


def pacman():
    names = set()
    for repo in ('core', 'extra'):
        raw = get(f'https://geo.mirror.pkgbuild.com/{repo}/os/x86_64/{repo}.db')
        with tarfile.open(fileobj=io.BytesIO(raw)) as t:
            for m in t:
                if m.name.endswith('/desc'):
                    d = t.extractfile(m).read().decode()
                    names.add(re.search(r'%NAME%\n(.+)', d)[1])
    return names, {}, {}


def aur(wanted):
    if not wanted:
        return set(), {}, {}
    q = urllib.parse.urlencode([('arg[]', n) for n in sorted(wanted)])
    names, notes = set(), {}
    for p in json.loads(get('https://aur.archlinux.org/rpc/v5/info?' + q))['results']:
        names.add(p['Name'])
        bad = [w for w, on in (('orphaned', not p['Maintainer']), ('flagged out of date', p['OutOfDate'])) if on]
        if bad:
            notes[p['Name']] = ', '.join(bad)
    return names, {}, notes


def apt(where):
    base, parts = APT[where]
    names = set()
    for part in parts:
        text = lzma.decompress(get(f'{base}/{part}/binary-amd64/Packages.xz')).decode('utf-8', 'replace')
        names.update(re.findall(r'^Package: (\S+)', text, re.M))
    return names, {}, {}


def nix(wanted):
    top = get(NIXPKGS + 'top-level/all-packages.nix').decode()
    aliases = get(NIXPKGS + 'top-level/aliases.nix').decode()

    def one(n):
        try:
            get(f'{NIXPKGS}by-name/{n[:2].lower()}/{n}/package.nix')
            return n, True, None
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
        alias = re.search(rf'^  "?{re.escape(n)}"? = (.+)', aliases, re.M)
        if alias:
            return n, 'throw' not in alias[1], 'alias in aliases.nix: ' + alias[1][:120]
        hit = re.search(rf'^  {re.escape(n)} =|^    {re.escape(n)}$|inherit [^;]*\b{re.escape(n)}\b[^;]*;', top, re.M)
        return n, bool(hit), None

    names, gone, notes = set(), {}, {}
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        for n, there, note in ex.map(one, sorted(wanted)):
            if there:
                names.add(n)
                if note:
                    notes[n] = note
            elif note:
                gone[n] = note
    return names, gone, notes


def main():
    tools = json.load(open(os.path.join(root, 'data', 'tools.json'), encoding='utf-8'))['tools']
    want = collections.defaultdict(dict)                    # source -> package name -> tool id
    for t in tools:
        for kind, name in t['pkgs'].items():
            if kind != 'aptWhere':
                want[t['pkgs']['aptWhere'] if kind == 'apt' else kind][name] = t['id']

    jobs = {'brew': brew, 'pacman': pacman, 'aur': lambda: aur(want['aur']), 'nix': lambda: nix(want['nix'])}
    jobs.update({w: (lambda w=w: apt(w)) for w in want if w in APT})
    unknown = set(want) - set(jobs)
    assert not unknown, f'no checker for {unknown}'

    failed = skipped = 0
    with concurrent.futures.ThreadPoolExecutor(len(jobs)) as ex:
        running = {s: ex.submit(f) for s, f in jobs.items()}
        for source, job in running.items():
            try:
                names, gone, notes = job.result()
            except Exception as e:
                print(f'{source:9} NOT CHECKED: {type(e).__name__}: {e}')
                skipped += 1
                continue
            missing = [n for n in want[source] if n not in names or n in gone]
            failed += len(missing)
            print(f'{source:9} {len(want[source])} checked, {len(missing)} gone, index has {len(names)} names')
            for n in missing:
                print(f'    GONE  {want[source][n]}: {n}  {gone.get(n, "not found")}')
            for n in want[source]:
                if n in notes and n not in missing:
                    print(f'    note  {want[source][n]}: {n}  {notes[n]}')
    if skipped:
        print(f'{skipped} source(s) could not be checked, so this run is incomplete')
    sys.exit(1 if failed else 2 if skipped else 0)


if __name__ == '__main__':
    main()
