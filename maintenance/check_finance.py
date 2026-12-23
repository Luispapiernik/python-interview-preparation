"""Check the finance curriculum: unique lesson ids, prerequisites that exist, no cycles, and references in all finance files.

Run from anywhere:  python3 maintenance/check_finance.py [lesson or project ids]
With ids, it also prints how many lessons lead to each of them.
"""
import glob
import os
import re
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
SYLLABI = ["finance/01_GLOBAL_SYLLABUS.md", "finance/02_COLOMBIA_SYLLABUS.md", "finance/03_SWITZERLAND_SYLLABUS.md",
           "finance/06_COMPARATIVE_SYLLABUS.md"]
REFERENCE = {"G19"}      # its lessons are independent entries: each needs only the first one
REF = re.compile(r"(?<![\w/.-])([GCSKBR][1-9]\d?(?:\.\d{1,2})?)\b(?!\.\d)")

lessons, module_of, level, needs = {}, {}, {}, {}      # id -> title / module / level / set of ids
order, module_needs, module_title = {}, {}, {}
problems = []

for path in SYLLABI:
    module = None
    for line in open(path):
        m = re.match(r"^### ([GCSK]\d+) · (.+?)\s*$", line)
        if m:
            module = m.group(1)
            module_title[module], order[module], module_needs[module] = m.group(2), [], set()
            continue
        m = re.match(r"^\*\*Needs:\*\*\s*(.*?)(?:\. |$)", line)
        if m and module:
            module_needs[module] |= set(REF.findall(m.group(1)))
        m = re.match(r"^\| ([GCSK]\d+\.\d+) \| (.+?) \| ([FAX]) \| ?(.*?) ?\|$", line)
        if m:
            lid = m.group(1)
            if lid in lessons:
                problems.append(f"duplicate lesson {lid}")
            if lid.split(".")[0] != module:
                problems.append(f"{lid} is listed under {module}")
            lessons[lid], module_of[lid], level[lid] = m.group(2), module, m.group(3)
            needs[lid] = set(REF.findall(m.group(4)))
            order[module].append(lid)

projects = {}
for m in re.finditer(r"^\| (B\d+) \| \*\*(.+?)\*\*.*?\| (\d) \| (.*?) \|", open("finance/04_ENGINEERING_TRACK.md").read(), re.M):
    projects[m.group(1)] = (m.group(2), int(m.group(3)), set(REF.findall(m.group(4))))

references = set(re.findall(r"^\| (R\d+) \|", open("finance/07_REFERENCE_INDEX.md").read(), re.M))
known = set(lessons) | set(module_title) | set(projects) | references
for path in sorted(glob.glob("finance/**/*.md", recursive=True)):
    for number, line in enumerate(open(path), 1):
        for ref in REF.findall(line):
            if ref not in known:
                problems.append(f"{path}:{number}: unknown id {ref}")

# A whole module as prerequisite means its foundational lessons.
def expand(ref):
    return {ref} if ref in lessons else {x for x in order.get(ref, []) if level[x] == "F"}

graph = {}
for lid in lessons:
    before = set()
    for ref in needs[lid] | module_needs[module_of[lid]]:
        before |= expand(ref)
    # Inside a module, a lesson builds on the foundational lessons before it.
    module = order[module_of[lid]]
    earlier = module[:1] if module_of[lid] in REFERENCE else module[:module.index(lid)]
    before |= {x for x in earlier if level[x] == "F"}
    graph[lid] = before - {lid}
for pid, (_, _, refs) in projects.items():
    graph[pid] = {r for ref in refs for r in (expand(ref) if ref in known - set(projects) else {ref})}

state = {}
def visit(node, trail):
    if state.get(node) == "done":
        return
    if state.get(node) == "open":
        problems.append("cycle: " + " -> ".join(trail[trail.index(node):] + [node]))
        return
    state[node] = "open"
    for before in sorted(graph.get(node, ())):
        visit(before, trail + [node])
    state[node] = "done"
sys.setrecursionlimit(5000)
for node in graph:
    visit(node, [])

def closure(target):
    """every lesson and project needed before (and including) the target"""
    seen, stack = set(), [target]
    while stack:
        node = stack.pop()
        if node not in seen:
            seen.add(node)
            stack += graph.get(node, ())
    return seen

for lid in lessons:
    if level[lid] == "F":
        higher = sorted(x for x in closure(lid) if level.get(x) in ("A", "X"))
        if higher:
            problems.append(f"foundational lesson {lid} needs advanced lessons {higher[:6]}")
    elif level[lid] == "A" and any(level.get(x) == "X" for x in graph[lid]):
        problems.append(f"{lid} needs an optional lesson")

# a country lesson should build on at least one global lesson or say so with an empty cell
used = {r for refs in needs.values() for r in refs}
for prefix, name in (("G", "Global"), ("C", "Colombia"), ("S", "Switzerland"), ("K", "Comparison")):
    ids = [x for x in lessons if x.startswith(prefix)]
    levels = Counter(level[x] for x in ids)
    print(f"{name:12} modules {len({module_of[x] for x in ids}):3}  lessons {len(ids):4}  F {levels['F']:3}  A {levels['A']:3}  X {levels['X']:3}")
print(f"{'Total':12} lessons {len(lessons)}, projects {len(projects)}")
print("country lessons without a prerequisite:", [x for x in lessons if x[0] in "CSK" and not needs[x]])
if len(sys.argv) > 1:
    for target in sys.argv[1:]:
        path = closure(target)
        ids = sorted((x for x in path if x in lessons), key=lambda x: ("GCSK".index(x[0]), [int(n) for n in x[1:].split(".")]))
        print(f"{target}: {len(ids)} lessons, projects {sorted(x for x in path if x in projects)}")
print("problems:", len(problems))
for p in problems:
    print("  ", p)
sys.exit(bool(problems))
