"""Integrity checks across the whole program: paths, practice ids, § references, exams, quizzes, calendars.

Run from anywhere:  python3 maintenance/check_refs.py
"""
import os, re, glob, json, collections
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # the program folder
os.chdir(ROOT)
SKIP = ("site/", "practice/harness/data", "maintenance/")
files = sorted(f for f in glob.glob("**/*.md", recursive=True) if not f.startswith(SKIP))
src = {f: open(f).read() for f in files}

def strip_code(s):
    return re.sub(r"^(```|~~~).*?^\1", "", s, flags=re.M | re.S)

# ---------------------------------------------------------------- headings per doc
def headings(s):
    out = []
    for m in re.finditer(r"^(#{1,6})\s+(.+?)\s*$", strip_code(s), re.M):
        out.append((len(m.group(1)), m.group(2)))
    return out
H = {f: headings(s) for f, s in src.items()}

# ---------------------------------------------------------------- 1. paths
FUTURE = re.compile(r"^(docs|src|legacy|indexing|security|tests|app|pypay|data|results|lab/pypay|harness/data|\.github)/")
bad_paths = []
for f, s in src.items():
    for m in re.finditer(r"`((?:\.{0,2}/)?(?:[\w.-]+/)+[\w.-]+\.(?:md|py|sh|sql|json|ya?ml|toml|race|html|js|css|txt|csv|jsonl))`", s):
        p = m.group(1)
        if FUTURE.match(p): continue
        cands = [p, os.path.join("practice", p), os.path.normpath(os.path.join(os.path.dirname(f), p)), os.path.join("practice/harness", p), os.path.join("site", p)]
        if not any(os.path.exists(c) for c in cands):
            bad_paths.append((f, p))
print("== unresolved paths:", len(bad_paths))
for b in bad_paths: print("  ", b)

# ---------------------------------------------------------------- 2. practice ids
ids = {}
for f in files:
    if re.match(r"practice/U\d\d_", f):
        for m in re.finditer(r"^### ([DP]\d+\.\d+) — (.+)$", src[f], re.M):
            ids[m.group(1)] = (f, m.group(2))
bad_ids = collections.defaultdict(set)
for f, s in src.items():
    for m in re.finditer(r"(?<![\w.])([DP]\d{1,2}\.\d{1,2})(?![\w.]*\d)", s):
        if m.group(1) not in ids:
            bad_ids[m.group(1)].add(f)
print("== practice ids defined:", len(ids), "| referenced but undefined:", len(bad_ids))
for k, v in sorted(bad_ids.items()): print("  ", k, sorted(v)[:5])

# ---------------------------------------------------------------- 3. § references
def has_section(f, sec):
    sec = sec.rstrip(".")
    for lvl, t in H.get(f, []):
        t2 = re.sub(r"^[^\w§]*", "", t)
        if re.match(r"(§\s*)?" + re.escape(sec) + r"[.\s)]", t2 + " ") or re.match(r"(Section|Day|Part)\s+" + re.escape(sec) + r"\b", t2):
            return True
    return False
bad_sec = []
for f, s in src.items():
    body = strip_code(s)
    for m in re.finditer(r"`((?:[\w.-]+/)*[\w.-]+\.md)`[^`\n§]{0,12}§\s?(\d+[a-z]?)", body):
        p, sec = m.group(1), m.group(2)
        cands = [c for c in [p, os.path.normpath(os.path.join(os.path.dirname(f), p))] if c in src]
        if not cands: bad_sec.append((f, p, sec, "no such doc")); continue
        if not has_section(cands[0], sec): bad_sec.append((f, p, sec, "no heading"))
    # bare § refs (same doc)
    for m in re.finditer(r"(?<![`\w])§\s?(\d+[a-z]?)", body):
        pre = body[max(0, m.start() - 60):m.start()]
        if re.search(r"`[^`]+\.md`[^`]*$", pre): continue      # handled above
        if not has_section(f, m.group(1)):
            bad_sec.append((f, "(self)", m.group(1), pre[-50:].replace("\n", " ")))
print("== § references not found:", len(bad_sec))
for b in bad_sec: print("  ", b)

# ---------------------------------------------------------------- 4. exams
print("== exams")
for ex in sorted(glob.glob("exams/EXAM_*.md")):
    if ex.endswith("_ANSWERS.md"): continue
    s = src[ex]; ans_f = ex.replace(".md", "_ANSWERS.md"); a = src.get(ans_f, "")
    qcodes = re.findall(r"^\*\*([A-Z]\d+)\.?\s*\((\d+)[^)]*\)\*\*", s, re.M)
    acodes = re.findall(r"^###\s+([A-Z]\d+)\b", a, re.M)
    q = [c for c, _ in qcodes]
    dupq = [c for c, n in collections.Counter(q).items() if n > 1]
    missing = [c for c in q if c not in acodes]
    extra = [c for c in acodes if c not in q]
    # section point sums
    secs = re.findall(r"^##\s+(.+?)$\n(.*?)(?=^##\s|\Z)", s, re.M | re.S)
    sec_issues = []
    base = 0
    for title, body in secs:
        pm = re.search(r"\((?:[Bb]onus,?\s*)?(\d+)\s*(?:bonus\s*)?(?:pts|points)", title)
        qs = re.findall(r"^\*\*([A-Z]\d+)\.?\s*\((\d+)[^)]*\)\*\*", body, re.M)
        tot = sum(int(n) for _, n in qs)
        if pm and qs and int(pm.group(1)) != tot: sec_issues.append((title, int(pm.group(1)), tot))
        if qs and not re.search(r"bonus", title, re.I): base += tot
    stated = re.search(r"Total:\s*\**\s*(\d+)\s*points", s)
    print(f"  {ex}: {len(q)} questions, base {base}{' (stated ' + stated.group(1) + ')' if stated else ''}; dup {dupq}; no answer {missing}; answer w/o question {extra}; section sums {sec_issues}")

# ---------------------------------------------------------------- 5. quizzes
bad_quiz = []
nq = 0
for f, s in src.items():
    for m in re.finditer(r"^```quiz\n(.*?)^```", s, re.M | re.S):
        blocks = re.split(r"^(?=Q:)", m.group(1), flags=re.M)
        for b in blocks:
            if not b.strip(): continue
            nq += 1
            opts = re.findall(r"^- \[( |x)\] ", b, re.M)
            if not b.startswith("Q:") or len(opts) < 2 or opts.count("x") != 1 or not re.search(r"^> ", b, re.M):
                bad_quiz.append((f, b[:80].replace("\n", " "), opts))
print("== quiz questions:", nq, "| malformed:", len(bad_quiz))
for b in bad_quiz: print("  ", b)

# ---------------------------------------------------------------- 6. calendars
print("== calendars")
for f in ["career/00_BERN_SPRINT.md", "SEMESTER_PLAN.md", "00_START_HERE.md", "tooling/00_TOOLING_TRACK.md", "workshop/00_WORKSHOP_TRACK.md"]:
    s = src.get(f, "")
    days = [int(x) for x in re.findall(r"^\|\s*(\d+)\s*\|", s, re.M)]
    gaps = [(a, b) for a, b in zip(days, days[1:]) if b != a + 1]
    print(f"  {f}: {len(days)} rows, {days[:1]}..{days[-1:]} gaps/repeats {gaps[:10]}")
