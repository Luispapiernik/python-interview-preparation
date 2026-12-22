#!/usr/bin/env python3
"""evidence — the lab notebook for every drill and project.

  python harness/evidence.py new u01-p1-lose-money --unit U1 --project P1.1 --title "Lose money four ways"
  python harness/evidence.py add u01-p1-lose-money Hypothesis "read-modify-write loses ~30% of debits at 50 clients"
  python harness/evidence.py run u01-p1-lose-money -- python harness/hammer.py http://localhost:8000/debit -c 50 -n 2000
  python harness/evidence.py check u01-p1-lose-money          # exit 1 until the file is complete
  python harness/evidence.py status .                         # every EVIDENCE.md under a folder, pass/fail

`run` executes the command, saves the full output under results/, and appends the tail plus the command
line to the Measurements section, timestamped — so your numbers always say how they were produced.

`check` requires: every section filled (template hints don't count), a number in Hypothesis, a number in
Measurements, Decisions written, an Interview answer of 60–220 words, and the Feeds-the-lab line.
Drills use `--drill` (shorter template: Question, Hypothesis, Observation, Takeaway).
"""
from __future__ import annotations

import argparse
import datetime as dt
import os
import re
import shlex
import subprocess
import sys

PROJECT_SECTIONS = {
    "Question": "The interview question this answers.",
    "Hypothesis": "What I expect, WITH A NUMBER, written before building.",
    "Wrong way": "What I built first, how I broke it, what I saw (numbers).",
    "Decisions": "Options → choice → cost. Written BEFORE the fix.",
    "Measurements": "| variant | correctness | throughput | p99 | notes |",
    "Conclusion": "What is true, under which conditions. Where my hypothesis was wrong.",
    "Interview answer": "The 60-second version in my own words (60–220 words).",
    "Feeds the lab": "Which pypay ADR / file this changes, or 'none — because …'.",
}
DRILL_SECTIONS = {
    "Question": "The one thing this drill answers.",
    "Hypothesis": "My prediction, with a number.",
    "Observation": "What actually happened (paste the number).",
    "Takeaway": "One or two sentences I could say in an interview.",
}
HINT_RE = re.compile(r"^<!-- hint: .* -->$", re.M)
NUM_RE = re.compile(r"\d")


def now():
    return dt.datetime.now().strftime("%Y-%m-%d %H:%M")


def path_of(d):
    return d if d.endswith(".md") else os.path.join(d, "EVIDENCE.md")


def parse(text):
    """-> (title, {section: body})"""
    title = (re.search(r"^# (.+)$", text, re.M) or [None, ""])[1]
    parts = re.split(r"^## (.+)$", text, flags=re.M)
    secs = {}
    for i in range(1, len(parts), 2):
        secs[parts[i].strip()] = parts[i + 1]
    return title, secs


def kind_of(secs):
    return "drill" if "Observation" in secs else "project"


def cmd_new(a):
    os.makedirs(a.dir, exist_ok=True)
    os.makedirs(os.path.join(a.dir, "results"), exist_ok=True)
    p = path_of(a.dir)
    if os.path.exists(p) and not a.force:
        sys.exit(f"{p} exists (use --force to overwrite)")
    sections = DRILL_SECTIONS if a.drill else PROJECT_SECTIONS
    ident = " · ".join(x for x in (a.unit, a.project) if x)
    lines = [f"# {ident} — {a.title}" if ident else f"# {a.title}", "",
             f"_started {now()} · {'drill' if a.drill else 'project'}_", ""]
    for s, hint in sections.items():
        lines += [f"## {s}", f"<!-- hint: {hint} -->", ""]
    open(p, "w").write("\n".join(lines))
    print(f"created {p}\nNext: write the Hypothesis (with a number) before any code.")


def append_to(p, section, text):
    content = open(p).read()
    m = re.search(rf"^## {re.escape(section)}\s*$", content, re.M)
    if not m:
        sys.exit(f"no section '## {section}' in {p}")
    nxt = re.search(r"^## ", content[m.end():], re.M)
    end = m.end() + (nxt.start() if nxt else len(content) - m.end())
    block = content[m.end():end].rstrip("\n")
    block += f"\n\n**{now()}** — {text}\n\n"
    open(p, "w").write(content[:m.end()] + block + content[end:])


def cmd_add(a):
    p = path_of(a.dir)
    sec = {s.lower(): s for s in list(PROJECT_SECTIONS) + list(DRILL_SECTIONS)}.get(a.section.lower(), a.section)
    append_to(p, sec, " ".join(a.text))
    print(f"added to {sec}")


def cmd_run(a):
    cmd = a.cmd
    if not cmd:
        sys.exit("usage: evidence.py run DIR [--label X] -- command …")
    p = path_of(a.dir)
    res_dir = os.path.join(os.path.dirname(p) or ".", "results")
    os.makedirs(res_dir, exist_ok=True)
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    out_file = os.path.join(res_dir, f"{stamp}.txt")
    t0 = dt.datetime.now()
    proc = subprocess.run(cmd, capture_output=True, text=True)
    el = (dt.datetime.now() - t0).total_seconds()
    full = proc.stdout + (("\n[stderr]\n" + proc.stderr) if proc.stderr.strip() else "")
    open(out_file, "w").write(f"$ {shlex.join(cmd)}\n# exit {proc.returncode}, {el:.1f} s\n\n{full}")
    print(full, end="")
    tail = "\n".join(full.strip().splitlines()[-a.tail:])
    label = f" ({a.label})" if a.label else ""
    sec = "Observation" if kind_of(parse(open(p).read())[1]) == "drill" else "Measurements"
    append_to(p, sec, f"run{label}: `{shlex.join(cmd)}` → exit {proc.returncode}, saved `results/{stamp}.txt`\n\n"
                      f"```text\n{tail}\n```")
    print(f"\n→ appended to {sec}; full output in {out_file}")
    sys.exit(proc.returncode)


def problems(text):
    _, secs = parse(text)
    expected = DRILL_SECTIONS if kind_of(secs) == "drill" else PROJECT_SECTIONS
    out = []
    for s in expected:
        if s not in secs:
            out.append(f"missing section '## {s}'"); continue
        body = HINT_RE.sub("", secs[s]).strip()
        if not body:
            out.append(f"'{s}' is empty")
            continue
        if s in ("Hypothesis", "Measurements", "Observation") and not NUM_RE.search(body):
            out.append(f"'{s}' has no number in it")
        if s == "Interview answer":
            words = len(re.findall(r"\w+", body))
            if not 60 <= words <= 220:
                out.append(f"'Interview answer' has {words} words (aim for 60–220 ≈ one minute spoken)")
        if s == "Decisions" and len(body) < 80:
            out.append("'Decisions' is too thin — list at least two options and why you chose one")
    return out


def cmd_check(a):
    p = path_of(a.dir)
    pr = problems(open(p).read())
    if pr:
        print(f"✗ {p}")
        for x in pr:
            print(f"   - {x}")
        sys.exit(1)
    print(f"✓ {p} is complete")


def cmd_status(a):
    rows = []
    for root, dirs, files in os.walk(a.root):
        dirs[:] = [d for d in dirs if not d.startswith(".") and d not in ("harness", "node_modules", ".venv")]
        if "EVIDENCE.md" in files:
            p = os.path.join(root, "EVIDENCE.md")
            text = open(p).read()
            title, secs = parse(text)
            pr = problems(text)
            rows.append((title or root, kind_of(secs), "✓" if not pr else f"✗ {len(pr)} gaps"))
    rows.sort()
    if not rows:
        print("no EVIDENCE.md files found"); return
    w = max(len(r[0]) for r in rows)
    for t, k, s in rows:
        print(f"{t:<{w}}  {k:<7}  {s}")
    done = sum(1 for r in rows if r[2] == "✓")
    print(f"\n{done}/{len(rows)} complete")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd_name", required=True)
    s = sub.add_parser("new"); s.add_argument("dir"); s.add_argument("--unit", default="")
    s.add_argument("--project", default=""); s.add_argument("--title", default="Untitled")
    s.add_argument("--drill", action="store_true"); s.add_argument("--force", action="store_true")
    s.set_defaults(fn=cmd_new)
    s = sub.add_parser("add"); s.add_argument("dir"); s.add_argument("section"); s.add_argument("text", nargs="+")
    s.set_defaults(fn=cmd_add)
    s = sub.add_parser("run"); s.add_argument("dir"); s.add_argument("--label"); s.add_argument("--tail", type=int, default=15)
    s.set_defaults(fn=cmd_run)
    s = sub.add_parser("check"); s.add_argument("dir"); s.set_defaults(fn=cmd_check)
    s = sub.add_parser("status"); s.add_argument("root", nargs="?", default="."); s.set_defaults(fn=cmd_status)
    argv = list(sys.argv[1:] if argv is None else argv)
    rest = []
    if "--" in argv:
        i = argv.index("--")
        argv, rest = argv[:i], argv[i + 1:]
    a = ap.parse_args(argv)
    a.cmd = rest
    a.fn(a)


if __name__ == "__main__":
    main()
