#!/usr/bin/env python3
"""
Rebuild the interactive senior-Python study hub.

Usage:  python3 site/rebuild.py        (needs: pip install markdown pygments)
Re-reads every .md file in the study folder and regenerates assets/content.js.
Hand-written files (index.html, app.js, styles.css, diagrams.js) are never touched.

Reads every markdown file in the study folder and emits a static, fully offline
site under site/ :  index.html + assets/{content.js,app.js,styles.css,...}

No CDN, no fetch(), no ES modules -> works when opened directly with file://
"""
import json, os, re, shutil, html, hashlib, datetime

# ROOT = the study folder (this script lives in <study folder>/site/)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "site")
ASSETS = os.path.join(OUT, "assets")

import markdown
from markdown.extensions.codehilite import CodeHiliteExtension
from markdown.extensions.toc import TocExtension
from pygments.formatters import HtmlFormatter

# --------------------------------------------------------------------------
# track definitions (order matters -> drives the sidebar)
# --------------------------------------------------------------------------
TRACKS = [
    dict(id="start", title="Program", subtitle="Plan, scorecard, calendar", color="#8b5cf6", icon="compass",
         files=["00_START_HERE.md", "SEMESTER_PLAN.md", "gc_summary_interview.md", "general.md", "CHEATSHEET.md"]),
    dict(id="bern", title="Bern Sprint · Career", subtitle="Active plan — 11 weeks, Swiss market, CV ownership", color="#e11d48", icon="compass",
         dir="career"),
    dict(id="lab", title="The Lab · pypay", subtitle="Payment-and-ledger platform — proofs under failure", color="#16a34a", icon="hexagon",
         dir="lab"),
    dict(id="practice", title="Practice · Build, Break, Measure", subtitle="88 drills, 34 projects and the harness — evidence before every exam", color="#d97706", icon="target",
         dir="practice", extra=["practice/harness/README.md"]),
    dict(id="domain", title="Domain · Payments & Swiss Finance", subtitle="Card payments, ISO 20022, regulation, CV stack refresh", color="#0891b2", icon="database",
         dir="domain"),
    dict(id="finance", title="Finance · Plan & Syllabi", subtitle="Architecture, syllabi, engineering track, sources", color="#0d9488", icon="compass",
         dir="finance"),
    dict(id="fin-global", title="Finance 1 · Global", subtitle="Money, accounting, payments, cards, financial engineering, rules and business", color="#0f766e", icon="database",
         dir="finance/global", tree=True),
    dict(id="fin-colombia", title="Finance 2 · Colombia", subtitle="Institutions, rails, Bre-B, cards, wallets, products, regulation", color="#ca8a04", icon="database",
         dir="finance/colombia", tree=True),
    dict(id="fin-switzerland", title="Finance 3 · Switzerland", subtitle="Institutions, SIC, QR-bill, TWINT, cards, products, regulation", color="#b91c1c", icon="database",
         dir="finance/switzerland", tree=True),
    dict(id="fin-compare", title="Finance 4 · Comparison", subtitle="Global, Colombia and Switzerland side by side, and the design studios", color="#7c3aed", icon="layers",
         dir="finance/compare", tree=True),
    dict(id="fin-build", title="Finance · Build Projects", subtitle="Fourteen projects, from a ledger to a launchable product", color="#ea580c", icon="hammer",
         dir="finance/build"),
    dict(id="fin-reference", title="Finance · Reference Shelf", subtitle="Fields, codes, formats, rules: to look up while building", color="#475569", icon="bookmark",
         dir="finance/reference"),
    dict(id="foundations", title="Foundations · From Scratch", subtitle="The prerequisite layer — machines to Python", color="#0ea5e9", icon="book",
         dir="foundations"),
    dict(id="week1", title="Week 1 · Databases", subtitle="The P0 gap — ACID, CAP, EXPLAIN", color="#3b82f6", icon="database",
         dir="week1_databases"),
    dict(id="week2", title="Week 2 · Python Core", subtitle="GIL, asyncio, internals", color="#eab308", icon="python",
         dir="week2_python"),
    dict(id="deep", title="Deep Dives · Python", subtitle="Long-form internals references", color="#f59e0b", icon="microscope",
         files=["python_concurrency.md", "python_memory_management.md", "python_metaclass_and_lazy_evaluation.md",
                "python_typing_modern_features.md"]),
    dict(id="week3", title="Week 3 · Infrastructure", subtitle="Docker, AWS, IaC, Unix", color="#06b6d4", icon="server",
         dir="week3_infra"),
    dict(id="week4", title="Week 4 · Architecture & Delivery", subtitle="Patterns, Pub/Sub, testing, STAR", color="#ec4899", icon="layers",
         dir="week4_architecture"),
    dict(id="week5", title="Week 5 · Architecture Depth", subtitle="DDD, hexagonal, SOLID, patterns", color="#a855f7", icon="hexagon",
         dir="week5_architecture"),
    dict(id="week6", title="Week 6 · Algorithms & DSA", subtitle="Patterns, structures, graphs, DP", color="#22c55e", icon="branch",
         dir="week6_algorithms"),
    dict(id="week7", title="Week 7 · Security & System Design", subtitle="OWASP, auth, design method, staff bar", color="#dc2626", icon="shield",
         dir="week7_security_design"),
    dict(id="tooling", title="Protocols & Tooling", subtitle="TCP, HTTP, MQTT, gRPC, observability", color="#14b8a6", icon="plug",
         dir="tooling"),
    dict(id="workshop", title="Workshop · Build & Operate", subtitle="Semester 2 — portfolio projects", color="#f43f5e", icon="hammer",
         dir="workshop"),
    dict(id="projects", title="Project Portfolio", subtitle="Your evidence layer", color="#f97316", icon="folder"),
    dict(id="exams", title="Exams & Mock", subtitle="Checkpoints and the final mock", color="#ef4444", icon="clipboard",
         dir="exams", extra=["FINAL_MOCK_INTERVIEW.md"]),
    dict(id="reference", title="Reference · Glossary", subtitle="Standard definitions, cross-linked everywhere", color="#10b981", icon="bookmark",
         files=["GLOSSARY.md"]),
    dict(id="code", title="Refactoring Project", subtitle="Hexagonal payment service source", color="#64748b", icon="code"),
]

SKIP_DIRS = {"site", "__pycache__", ".git", "quizzes", "harness", "maintenance"}

# --------------------------------------------------------------------------
# markdown -> html
# --------------------------------------------------------------------------
def make_md():
    return markdown.Markdown(extensions=[
        "extra", "sane_lists", "admonition", "attr_list", "md_in_html",
        CodeHiliteExtension(guess_lang=False, css_class="hl", linenums=False),
        TocExtension(toc_depth="2-4", permalink=False, slugify=lambda v, s: slug_head(v)),
    ], output_format="html5")

_slug_seen = {}
def slug_head(text):
    # GitHub-compatible: keep underscores, one hyphen per whitespace character
    s = re.sub(r"[^\w\s-]", "", text.lower().strip())
    s = re.sub(r"\s", "-", s).strip("-")
    return s or "section"

def render(md_text):
    m = make_md()
    out = m.convert(md_text)
    return out

# --------------------------------------------------------------------------
# post-processing of rendered html: callouts, code toolbars, tables
# --------------------------------------------------------------------------
CALLOUTS = [
    ("🎯", "goal"), ("⚠️", "warn"), ("❌", "bad"), ("✅", "good"),
    ("💡", "tip"), ("🔁", "loop"), ("📌", "pin"), ("🧠", "brain"),
]

def fence_langs(md_text):
    """languages of each opening fence, in document order"""
    out, inside = [], False
    for line in md_text.split("\n"):
        m = re.match(r"^\s*```(.*)$", line)
        if m:
            if not inside:
                out.append(m.group(1).strip().split()[0] if m.group(1).strip() else "")
            inside = not inside
    return out


def decorate(h, langs=None):
    # blockquote flavouring
    def bq(m):
        inner = m.group(1)
        cls = "note"
        for emoji, name in CALLOUTS:
            if emoji in inner[:220]:
                cls = name
                break
        if re.search(r"<strong>(Say this|Interview answer|Out loud|Say it)", inner):
            cls = "goal"
        return '<blockquote class="cal cal-%s">%s</blockquote>' % (cls, inner)
    h = re.sub(r"<blockquote>(.*?)</blockquote>", bq, h, flags=re.S)
    # wrap tables for horizontal scroll
    h = h.replace("<table>", '<div class="tw"><table>')
    h = h.replace("</table>", "</table></div>")
    # code blocks: add a toolbar with language + copy
    def code(m):
        block = m.group(0)
        lang = ""
        lm = re.search(r'class="hl"', block)
        lang_m = re.search(r'<code class="language-([\w+#-]+)"', block)
        if lang_m:
            lang = lang_m.group(1)
        return '<div class="cb" data-lang="%s">%s</div>' % (lang, block)
    h = re.sub(r'<div class="hl">.*?</div>\s*(?=<|$)', code, h, flags=re.S)
    if langs:
        seq = list(langs)

        def fill(m):
            return '<div class="cb" data-lang="%s">' % (seq.pop(0) if seq else "")
        h = re.sub(r'<div class="cb" data-lang="">', fill, h)
    # external links open in a new tab
    h = re.sub(r'<a href="(https?://[^"]+)"', r'<a target="_blank" rel="noopener" href="\1"', h)
    return h

# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
def strip_md(t):
    t = re.sub(r"```.*?```", " ", t, flags=re.S)
    t = re.sub(r"`([^`]*)`", r"\1", t)
    t = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", t)
    t = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", t)
    t = re.sub(r"[#>*|~]+", " ", t)
    t = re.sub(r"(?<!\w)_+|_+(?!\w)", " ", t)       # emphasis underscores, not snake_case
    t = re.sub(r"(?<!\w)-+(?!\w)|-{2,}", " ", t)     # bullets and rules, not take-home or dual-write
    t = re.sub(r"\s+", " ", t)
    return t.strip()

def strip_inline(t):
    """inline markdown -> plain text for short labels (keeps hyphens, slashes and snake_case)"""
    t = re.sub(r"`([^`]*)`", r"\1", t)
    t = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", t)
    t = re.sub(r"\*+|(?<![\w])_+|_+(?![\w])", "", t)
    return re.sub(r"\s+", " ", t).strip()

def code_text(t):
    return " ".join(re.findall(r"```[\w+-]*\n(.*?)```", t, flags=re.S))

def doc_id(relpath):
    return re.sub(r"[^a-z0-9]+", "-", relpath.lower().replace(".md", "")).strip("-")

def title_of(md_text, fallback):
    m = re.search(r"^#\s+(.+)$", md_text, flags=re.M)
    return re.sub(r"\*([^*]+)\*", r"\1", m.group(1).strip() if m else fallback)

def subtitle_of(md_text):
    body = re.sub(r"^#\s+.+$", "", md_text, count=1, flags=re.M).lstrip()
    m = re.match(r">\s*(.+?)(?:\n\n|\n>)", body, flags=re.S)
    if m:
        s = strip_md(m.group(1))
        return (s[:190] + "…") if len(s) > 190 else s
    m = re.match(r"\*\*(.+?)\*\*", body)
    if m:
        return strip_md(m.group(1))[:190]
    p = strip_md(body.split("\n\n")[0])
    return (p[:190] + "…") if len(p) > 190 else p

# --------------------------------------------------------------------------
# flashcard extraction
# --------------------------------------------------------------------------
def extract_cards(md_text, d):
    cards = []
    lines = md_text.split("\n")

    # pattern A:  **Q: "...."**  (answer follows, until blank-separated non-quote block)
    i = 0
    while i < len(lines):
        m = re.match(r'^\*\*Q:?\s*"?(.+?)"?\*\*\s*(.*)$', lines[i])
        if m and "Q:" in lines[i][:6]:
            q = m.group(1).rstrip('"').strip()
            tail = m.group(2).strip()
            buf = []
            if tail:
                buf.append(re.sub(r"^→\s*", "", tail))
            j = i + 1
            while j < len(lines):
                nl = lines[j]
                if re.match(r'^\*\*Q:', nl) or nl.startswith("## ") or nl.startswith("---") or nl.startswith("### "):
                    break
                if nl.strip() == "" and buf and not lines[j-1].startswith(">"):
                    # allow blank inside blockquote answers only
                    if j + 1 < len(lines) and lines[j+1].startswith(">"):
                        buf.append("")
                        j += 1
                        continue
                    break
                buf.append(nl)
                j += 1
            ans = "\n".join(buf).strip()
            if q:
                cards.append(dict(q=q, a=ans, kind="interview"))
            i = j
            continue
        i += 1

    # pattern B: ### Q1: "..."  blocks (deep dive files)
    for m in re.finditer(r'^###\s+Q(?:\d+[:.]?|:)\s*"?(.+?)"?\s*$\n(.*?)(?=^###\s|^##\s|\Z)',
                         md_text, flags=re.M | re.S):
        cards.append(dict(q=m.group(1).strip(), a=m.group(2).strip()[:2600], kind="interview"))

    # pattern C: self-check numbered questions
    for m in re.finditer(r"^##\s+.*?Self-check.*?$\n(.*?)(?=^##\s|\Z)", md_text, flags=re.M | re.S | re.I):
        for q in re.findall(r"^\d+\.\s+(.+)$", m.group(1), flags=re.M):
            cards.append(dict(q=q.strip(), a="", kind="recall"))

    out = []
    for n, c in enumerate(cards):
        if len(c["q"]) < 8:
            continue
        out.append(dict(
            id="%s-c%d" % (d["id"], n),
            q=c["q"], a=render(c["a"]) if c["a"] else "",
            kind=c["kind"], doc=d["id"], docTitle=d["title"], track=d["track"],
        ))
    return out

# --------------------------------------------------------------------------
# exam parsing
# --------------------------------------------------------------------------
def parse_answers(md_text):
    """EXAM_*_ANSWERS.md -> {code: html}"""
    ans = {}
    for m in re.finditer(r"^###\s+([A-Z]\d+)\b\s*(?:[—–-]\s*)?(.*?)$\n(.*?)(?=^###\s|^##\s|\Z)",
                         md_text, flags=re.M | re.S):
        ans[m.group(1)] = dict(title=m.group(2).strip(), html=decorate(render(m.group(3).strip())))
    return ans

def parse_exam(md_text, answers):
    head = md_text.split("\n## ", 1)[0]
    sections = []
    for sm in re.finditer(r"^##\s+(.+?)$\n(.*?)(?=^##\s|\Z)", md_text, flags=re.M | re.S):
        stitle, sbody = sm.group(1).strip(), sm.group(2)
        pm = re.search(r"\((\d+)\s*(?:bonus\s*)?(?:pts|points)", stitle, re.I)
        pts = int(pm.group(1)) if pm else 0
        qs = []
        parts = re.split(r"^\*\*([A-Z]\d+)\.?\s*\((\d+)[^)]*\)\*\*", sbody, flags=re.M)
        intro = parts[0]
        for k in range(1, len(parts), 3):
            code, qp, body = parts[k], int(parts[k + 1]), parts[k + 2]
            a = answers.get(code)
            qs.append(dict(code=code, points=qp,
                           html=decorate(render(body.strip())),
                           text=strip_md(body)[:400],
                           answer=a["html"] if a else "",
                           answerTitle=a["title"] if a else ""))
        sections.append(dict(id=slug_head(stitle), title=stitle, points=pts, bonus=bool(re.search(r"bonus", stitle, re.I)),
                             intro=decorate(render(intro.strip())) if strip_md(intro) else "",
                             questions=qs))
    return dict(head=decorate(render(head)), sections=sections)

# --------------------------------------------------------------------------
# glossary parsing + auto-linking
# --------------------------------------------------------------------------
# Single words that mean something else in everyday or other technical use ("hiring process",
# "port it into pypay", "a strong signal", "review queue", "tech stack", "GitHub repository",
# "Docker namespaces", "SQL aggregate"): never auto-linked bare, only in the unambiguous phrases below.
AMBIGUOUS_BARE = {"process", "signal", "port", "page", "operation", "scope", "namespace", "list", "queue",
                  "stack", "heap", "repository", "protocols", "generators", "normalization", "image",
                  "container", "aggregate", "entity", "transaction", "index", "snapshot",
                  "bit", "trie", "cursor", "lazy", "optimistic", "pessimistic", "structural", "future", "task", "frame",
                  "executor", "driving", "invariant", "variance", "precision", "recall", "certificate",
                  "authorization", "binding", "offset", "capture", "void", "drift", "region", "head",
                  "readiness", "saturation", "utilisation", "the knee", "london", "issuer", "wheel", "pickle",
                  "pod", "salting", "interchange", "churn", "hotspot", "ratchet", "ingress", "last will",
                  "testament", "compaction", "conflation", "shuffle", "cardinality", "aliasing", "profiler",
                  "spawn", "fork", "rebalance", "clearing", "settlement", "refund", "bin", "pan", "sic", "rfc",
                  "cid", "az", "ci", "cd", "redis", "metaclasses", "selectivity", "sentinel", "sweeper",
                  "fan-out", "lwt", "misfire", "nonce", "tombstone", "tokenization", "finalizer", "keyset"}
# Text in parentheses that only names the context of a term ("Offset (Kafka)"), so it is not an alias for it.
CONTEXT_ONLY = {"kafka", "payments", "messaging", "code", "python", "django", "spark", "container", "memory",
                "redis", "redis cluster", "amqp", "asyncio", "multiprocessing", "gil", "infrastructure",
                "data processing", "quality rule", "test anti-pattern", "web server", "in a join",
                "of a metric label or field", "of unit testing", "pgbouncer", "numpy", "mqtt", "ci/cd", "ci", "cd",
                "core", "supporting", "generic", "primary and secondary", "tracing and sampling", "on read",
                "card payment", "vector search", "`concurrent.futures`", "`contextvars`", "`traceparent`"}
EXTRA_ALIASES = {
    "process": ["OS process", "child process", "worker process"],
    "signal": ["Unix signal", "POSIX signal", "SIGTERM", "SIGKILL", "SIGINT"],
    "port": ["TCP port", "UDP port", "port number", "ephemeral port"],
    "page": ["memory page", "page fault", "page table"],
    "namespace-and-scope-legb": ["Python namespace", "variable scope", "local scope", "global scope", "enclosing scope"],
    "array-dynamic-array--list": ["Python list"],
    "stack-and-queue": ["monotonic stack", "LIFO stack"],
    "heap-priority-queue": ["binary heap", "min-heap", "max-heap"],
    "repository": ["repository pattern"],
    "duck-typing-and-protocols": ["structural typing", "structural subtyping"],
    "iterator-protocol-and-generators": ["generator function", "generator expression", "Python generator"],
    "normalization": ["database normalization", "normal form", "3NF"],
    "image-container-image": ["Docker image"],
    "container": ["Docker container", "Linux container"],
    "aggregate": ["DDD aggregate", "aggregate root", "aggregate boundary", "aggregate boundaries"],
    "entity-and-value-object": ["DDD entity"],
    "transaction": ["database transaction", "DB transaction"],
    "index": ["database index", "B-tree index", "composite index", "covering index", "partial index",
              "secondary index", "unique index", "GIN index", "BRIN index"],
    "snapshot": ["MVCC snapshot", "transaction snapshot"],
    "trie-prefix-tree": ["prefix trie"],
    "offset-kafka": ["Kafka offset", "consumer offset", "committed offset"],
    "certificate-x509": ["TLS certificate", "X.509 certificate"],
    "authorization-clearing-and-settlement": ["card authorization"],
    "capture-card-payment": ["partial capture"],
    "drift-infrastructure": ["configuration drift", "infrastructure drift"],
    "optimistic-and-pessimistic-locking": ["optimistic locking", "optimistic lock", "pessimistic lock"],
    "lazy-and-eager-loading": ["lazy loading"],
    "keyset-cursor-pagination": ["keyset pagination", "cursor pagination"],
    "structural-and-nominal-typing": ["nominal subtyping"],
    "readiness-and-liveness-probes": ["readiness probe", "liveness probe"],
    "cardinality-of-a-metric-label-or-field": ["label cardinality", "high cardinality"],
}
# phrases that contain a glossary alias but mean something else: matched first and left unlinked
NO_LINK = ["flame graph", "lock-in", "failure injection", "fault injection", "fault-injection",
           "contactless kernels", "NFC: kernels", "payment orchestration", "orchestration and smart routing",
           "orchestration layer", "gateways and orchestration", "aggregators and orchestration"]


# Sections whose terms are linked only in finance documents: "position", "break" or "float" mean something else
# in the rest of the program. Their aliases are the whole heading and acronyms in brackets, never single halves.
FINANCE_SECTIONS = {"Money, banking and accounting", "Payment systems and financial engineering"}
FINANCE_DOCS = ("finance/", "domain/", "exams/EXAM_finance")
FINANCE_AMBIGUOUS = {"circular", "break", "float", "acceptance", "confirmation", "compensation", "pivot", "submission",
                     "advice", "segmentation", "provisioning", "aggregator", "settlement account", "agent float",
                     "our", "sha", "ben", "mac", "rtp", "core", "three lines", "cohort", "watermark", "version token",
                     "failover", "prefunding", "recourse", "interoperability", "interlinking", "last mile",
                     "kill switch", "buyer protection", "own funds", "affiliate licence", "agent", "transfer",
                     "form a and form k", "position", "tie-out", "closed network", "presentment currency"}


def finance_aliases(heading):
    base = re.sub(r"\s*\(.*?\)", "", heading).strip()
    out = {base}
    for paren in re.findall(r"\((.*?)\)", heading):
        for part in re.split(r"\s*,\s*", paren):
            if re.match(r"^[A-Z][A-Z0-9/&+-]{1,9}$", part) or part == "NIM":
                out.add(part)
    return {a for a in out if a.lower() not in FINANCE_AMBIGUOUS}


def parse_glossary():
    """GLOSSARY.md -> entries [{id, term, aliases, html}], an alias->id map, and one with the finance terms too."""
    path = os.path.join(ROOT, "GLOSSARY.md")
    if not os.path.exists(path):
        return [], {}, {}
    src = open(path).read()
    entries, alias_map, finance_map = [], {}, {}
    sections = [(m.start(), m.group(1).strip()) for m in re.finditer(r"^##\s+(.+?)\s*$", src, flags=re.M)]
    for m in re.finditer(r"^###\s+(.+?)\s*$\n(.*?)(?=^###\s|^##\s|\Z)", src, flags=re.M | re.S):
        heading, body = m.group(1).strip(), m.group(2).strip()
        slug = slug_head(heading)
        section = next((t for pos, t in reversed(sections) if pos < m.start()), "")
        if section in FINANCE_SECTIONS:
            aliases = finance_aliases(heading)
            entries.append(dict(id=slug, term=heading, aliases=sorted(aliases), html=decorate(render(body))))
            for a in aliases:
                finance_map.setdefault(a, slug)
            continue
        # derive aliases from the heading
        aliases = set()
        base = heading
        paren = re.match(r"^(.*?)\s*\((.+?)\)\s*(.*)$", heading)
        if paren:
            aliases.add((paren.group(1) + " " + paren.group(3)).strip())
            for part in re.split(r"\s*/\s*|\s*,\s*", paren.group(2)):
                if part.strip().lower() not in CONTEXT_ONLY:
                    aliases.add(part.strip())
            base = paren.group(1).strip()
        for part in re.split(r"\s+and\s+|,\s+|\s+vs\s+|\s*/\s*", base):
            part = part.strip()
            if part:
                aliases.add(part)
        aliases.add(base)
        aliases = {a for a in aliases if len(a) >= 2 and not re.match(r"^(the|a|an)$", a, re.I)}
        aliases = {a for a in aliases if a.lower() not in AMBIGUOUS_BARE} | set(EXTRA_ALIASES.get(slug, []))
        entries.append(dict(id=slug, term=heading, aliases=sorted(aliases),
                            html=decorate(render(body))))
        for a in aliases:
            alias_map.setdefault(a, slug)
    return entries, alias_map, {**finance_map, **alias_map}


def build_autolinker(alias_map):
    """returns fn(html, self_id) -> html with first-mention-per-section glossary links."""
    if not alias_map:
        return lambda h, sid=None: h
    alias_map = dict(alias_map)
    for phrase in NO_LINK:
        alias_map.setdefault(phrase, None)
    aliases = sorted(alias_map.keys(), key=len, reverse=True)
    pat = re.compile(r"\b(" + "|".join(re.escape(a) for a in aliases) + r")(s|es)?\b",
                     re.IGNORECASE)
    exact = {a for a in aliases if a.isupper()}   # acronyms must match case exactly
    lower_map = {a.lower(): (a, alias_map[a]) for a in aliases}
    SKIP_OPEN = re.compile(r"<(a|code|pre|h1|h2|h3|h4|script|style|svg)\b", re.I)
    SKIP_CLOSE = re.compile(r"</(a|code|pre|h1|h2|h3|h4|script|style|svg)>", re.I)

    def link(html, self_id=None):
        out, linked, depth = [], set(), 0
        for tok in re.split(r"(<[^>]+>)", html):
            if tok.startswith("<"):
                if SKIP_OPEN.match(tok) and not tok.endswith("/>"):
                    depth += 1
                elif SKIP_CLOSE.match(tok):
                    depth = max(0, depth - 1)
                if re.match(r"<h2\b", tok, re.I):
                    linked = set()          # new section -> terms linkable again
                out.append(tok)
                continue
            if depth or not tok.strip():
                out.append(tok)
                continue

            def repl(m):
                word, plural = m.group(1), m.group(2) or ""
                entry = lower_map.get(word.lower())
                if not entry:
                    return m.group(0)
                canonical, slug = entry
                if slug is None:
                    return m.group(0)       # a NO_LINK phrase: consumed, left as plain text
                if canonical in exact and word != canonical:
                    return m.group(0)       # acronym case mismatch
                if slug in linked or slug == self_id:
                    return m.group(0)
                linked.add(slug)
                return ('<a class="gl" data-gl="%s" href="#/doc/glossary#%s">%s</a>'
                        % (slug, slug, word + plural))
            out.append(pat.sub(repl, tok))
        return "".join(out)
    return link

# --------------------------------------------------------------------------
# calendar parsing
# --------------------------------------------------------------------------
def parse_calendar():
    cal = []
    bpath = os.path.join(ROOT, "career/00_BERN_SPRINT.md")
    if os.path.exists(bpath):
        bsrc = open(bpath).read()
        for wm in re.finditer(r"^###\s+B-Week\s+(\d+)\s*[—–-]\s*(.+?)$\n(.*?)(?=^###\s|^##\s|\Z)",
                              bsrc, flags=re.M | re.S):
            wk, wtitle, body = int(wm.group(1)), wm.group(2).strip(), wm.group(3)
            days = []
            for row in re.findall(r"^\|\s*(\d+)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$", body, flags=re.M):
                files = re.findall(r"`([^`]+)`", row[2])
                days.append(dict(day=int(row[0]), topic=strip_inline(row[1]), files=files))
            if days:
                cal.append(dict(track="bern", week=wk, title="B-Week %d — %s" % (wk, wtitle), days=days))
    src = open(os.path.join(ROOT, "00_START_HERE.md")).read()
    for wm in re.finditer(r"^###\s+Week\s+(\d+)\s*[—–-]\s*(.+?)$\n(.*?)(?=^###\s|^##\s|\Z)",
                          src, flags=re.M | re.S):
        wk, wtitle, body = int(wm.group(1)), wm.group(2).strip(), wm.group(3)
        days = []
        for row in re.findall(r"^\|\s*(\d+)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$", body, flags=re.M):
            files = re.findall(r"`([^`]+)`", row[2])
            days.append(dict(day=int(row[0]), topic=strip_inline(row[1]), files=files))
        if days:
            cal.append(dict(track="main", week=wk, title="Week %d — %s" % (wk, wtitle), days=days))
    tsrc = open(os.path.join(ROOT, "tooling/00_TOOLING_TRACK.md")).read()
    for wm in re.finditer(r"^###\s+T-Week\s+(\d)\s*[—–-]\s*(.+?)$\n(.*?)(?=^###\s|^##\s|\Z)",
                          tsrc, flags=re.M | re.S):
        wk, wtitle, body = int(wm.group(1)), wm.group(2).strip(), wm.group(3)
        days = []
        for row in re.findall(r"^\|\s*(\d+)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$", body, flags=re.M):
            files = ["tooling/" + f if not f.startswith(("exams/", "tooling/")) else f
                     for f in re.findall(r"`([^`]+)`", row[2])]
            days.append(dict(day=int(row[0]), topic=strip_inline(row[1]), files=files))
        if days:
            cal.append(dict(track="tooling", week=wk, title="T-Week %d — %s" % (wk, wtitle), days=days))
    spath = os.path.join(ROOT, "SEMESTER_PLAN.md")
    if os.path.exists(spath):
        ssrc = open(spath).read()
        for wm in re.finditer(r"^###\s+S-Week\s+(\d+)\s*[—–-]\s*(.+?)$\n(.*?)(?=^###\s|^##\s|\Z)",
                              ssrc, flags=re.M | re.S):
            wk, wtitle, body = int(wm.group(1)), wm.group(2).strip(), wm.group(3)
            days = []
            for row in re.findall(r"^\|\s*(\d+)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$", body, flags=re.M):
                files = re.findall(r"`([^`]+)`", row[2])
                days.append(dict(day=int(row[0]), topic=strip_inline(row[1]), files=files))
            if days:
                cal.append(dict(track="semester", week=wk, title="S-Week %d — %s" % (wk, wtitle), days=days))
    wpath = os.path.join(ROOT, "workshop/00_WORKSHOP_TRACK.md")
    if os.path.exists(wpath):
        wsrc = open(wpath).read()
        for wm in re.finditer(r"^###\s+W-Week\s+([\d–—-]+)\s*[—–-]\s*(.+?)$\n(.*?)(?=^###\s|^##\s|\Z)",
                              wsrc, flags=re.M | re.S):
            wlabel, wtitle, body = wm.group(1).strip(), wm.group(2).strip(), wm.group(3)
            days = []
            # day-numbered rows: | 1 | work | `file` |
            for row in re.findall(r"^\|\s*([\d–—-]+)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$", body, flags=re.M):
                if re.match(r"^[-|: ]+$", row[0]) or row[0].lower() in ("day", "week"):
                    continue
                files = re.findall(r"`([^`]+)`", row[2])
                label = row[0] if "–" in row[0] or "—" in row[0] else "Day " + row[0]
                days.append(dict(day=label, topic=strip_inline(row[1]), files=files, pairs=""))
            if days:
                cal.append(dict(track="workshop", week=0,
                               title="W-Week %s — %s" % (wlabel, wtitle), days=days))
    psrc = open(os.path.join(ROOT, "projects/00_PROJECT_TRACK.md")).read()
    pdays = []
    for row in re.findall(r"^\|\s*\*\*(P\d)\*\*\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$", psrc, flags=re.M):
        pdays.append(dict(day=row[0], topic=strip_inline(row[1]), files=[], pairs=strip_md(row[2])))
    if pdays:
        cal.append(dict(track="projects", week=0, title="Project track — evenings, in parallel", days=pdays))
    return cal

# --------------------------------------------------------------------------
# scorecard (decoded from 00_START_HERE.md §1)
# --------------------------------------------------------------------------
def parse_scorecard():
    src = open(os.path.join(ROOT, "00_START_HERE.md")).read()
    rows = []
    for m in re.finditer(r"^\|\s*\*\*(.+?)\*\*\s*\|\s*(\d\s*/\s*4|N/A|B2)\s*\|(.*?)\|(.*?)\|\s*$",
                         src, flags=re.M):
        name, score, ev, prio = m.group(1), m.group(2).replace(" ", ""), strip_md(m.group(3)), strip_md(m.group(4))
        val = int(score[0]) if score[0].isdigit() else None
        rows.append(dict(area=name, score=val, raw=score, evidence=ev, priority=prio,
                         pri=(re.search(r"P(\d)", prio).group(0) if re.search(r"P\d", prio) else "")))
    return rows


# --------------------------------------------------------------------------
# quizzes: ```quiz fences inside docs + quizzes/QUIZ_BANK.md attached by path
# --------------------------------------------------------------------------
QUIZ_RE = re.compile(r"^```quiz[ \t]*\n(.*?)^```[ \t]*$", re.M | re.S)

def inline_md(text):
    h = render(text.strip()).strip()
    m = re.match(r"^<p>(.*)</p>$", h, flags=re.S)
    return m.group(1) if m and "<p>" not in m.group(1) else h

def parse_quiz_text(body):
    qs, cur = [], None
    for line in body.split("\n"):
        if line.startswith("Q:"):
            cur = dict(q=line[2:].strip(), opts=[], ex=[])
            qs.append(cur)
            continue
        if cur is None:
            continue
        m = re.match(r"^\s*-\s*\[( |x|X)\]\s*(.+)$", line)
        if m:
            cur["opts"].append((m.group(1).lower() == "x", m.group(2).strip()))
        elif line.startswith(">"):
            cur["ex"].append(line[1:].strip())
        elif line.strip() and not cur["opts"]:
            cur["q"] += " " + line.strip()
    return [q for q in qs if len(q["opts"]) >= 2 and any(c for c, _ in q["opts"])]

def quiz_items(qs, did, prefix, inline):
    out = []
    for n, q in enumerate(qs):
        out.append(dict(id="%s-%s%d" % (did, prefix, n), doc=did, inline=inline,
                        q=inline_md(q["q"]), text=strip_md(q["q"])[:300],
                        options=[dict(h=inline_md(t), c=c) for c, t in q["opts"]],
                        explain=inline_md(" ".join(q["ex"])) if q["ex"] else ""))
    return out

def extract_quizzes(src, did):
    """returns (src with quiz fences replaced by placeholders, quiz items, src with quiz text for search)"""
    items, block = [], [0]
    def repl(m):
        its = quiz_items(parse_quiz_text(m.group(1)), did, "qz%d-" % block[0], True)
        block[0] += 1
        items.extend(its)
        return '\n<div class="quiz-ph" data-qids="%s"></div>\n' % ",".join(i["id"] for i in its)
    clean = QUIZ_RE.sub(repl, src)
    text = QUIZ_RE.sub(lambda m: "\n" + " ".join(q["q"] for q in parse_quiz_text(m.group(1))) + "\n", src)
    return clean, items, text

def parse_quiz_bank():
    path = os.path.join(ROOT, "quizzes", "QUIZ_BANK.md")
    bank = {}
    if not os.path.exists(path):
        return bank
    src = open(path).read()
    for m in re.finditer(r"^##\s+doc:\s*(\S+)\s*$\n(.*?)(?=^##\s|\Z)", src, flags=re.M | re.S):
        qs = []
        for b in QUIZ_RE.finditer(m.group(2)):
            qs += parse_quiz_text(b.group(1))
        bank.setdefault(m.group(1).strip(), []).extend(qs)
    return bank

# --------------------------------------------------------------------------
# main walk
# --------------------------------------------------------------------------
def natural(name):
    """G5 before G14, G5.2 before G5.10"""
    return [int(x) if x.isdigit() else x for x in re.split(r"(\d+)", name)]


LESSON_FILE = re.compile(r"finance/(?:global|colombia|switzerland|compare|build|reference)/(?:[^/]+/)?([GCSKBR]\d+(?:\.\d+)?)_[^/]+\.md$")
LESSON_ID = re.compile(r"(?<![\w/.\-#])([GCSKBR]\d{1,2}(?:\.\d{1,2})?)(?![\w]|\.\d)")


def module_titles():
    """finance syllabi -> {"G5": "Anatomy of a payment", ...}"""
    out = {}
    d = os.path.join(ROOT, "finance")
    for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        if f.endswith("SYLLABUS.md"):
            for m in re.finditer(r"^### ([GCSK]\d+) · (.+?)\s*$", open(os.path.join(d, f)).read(), flags=re.M):
                out[m.group(1)] = m.group(2)
    return out


def link_lessons(html, targets, self_id):
    """lesson ids in running text (G5.4, C3.5, B7, R2) -> links to the lesson"""
    out, depth = [], 0
    for tok in re.split(r"(<[^>]+>)", html):
        if tok.startswith("<"):
            if re.match(r"<(a|code|pre|h1|h2|h3|h4|script|style|svg)\b", tok, re.I):
                depth += 1
            elif re.match(r"</(a|code|pre|h1|h2|h3|h4|script|style|svg)>", tok, re.I):
                depth = max(0, depth - 1)
        elif not depth:
            tok = LESSON_ID.sub(lambda m: '<a href="#/doc/%s">%s</a>' % (targets[m.group(1)], m.group(1))
                                if m.group(1) in targets and targets[m.group(1)] != self_id else m.group(0), tok)
        out.append(tok)
    return "".join(out)


def collect_files():
    """returns [(relpath, trackid)] in a deterministic order"""
    assigned = {}
    order = []
    for t in TRACKS:
        picked = []
        if t.get("dir"):
            d = os.path.join(ROOT, t["dir"])
            if t.get("tree"):                      # lessons live in one folder per module
                for sub in sorted(os.listdir(d), key=natural) if os.path.isdir(d) else []:
                    if os.path.isdir(os.path.join(d, sub)):
                        picked += [os.path.join(t["dir"], sub, f)
                                   for f in sorted(os.listdir(os.path.join(d, sub)), key=natural) if f.endswith(".md")]
            elif os.path.isdir(d):
                for f in sorted(os.listdir(d), key=natural):
                    if f.endswith(".md"):
                        picked.append(os.path.join(t["dir"], f))
        for f in t.get("files", []) + t.get("extra", []):
            if os.path.exists(os.path.join(ROOT, f)):
                picked.append(f)
        if t["id"] == "projects":
            for f in sorted(os.listdir(os.path.join(ROOT, "projects"))):
                if f.endswith(".md"):
                    picked.append("projects/" + f)
        for p in picked:
            if p not in assigned:
                assigned[p] = t["id"]
                order.append(p)
    # sweep: anything not yet assigned
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS and not d.startswith(".")]
        for f in sorted(filenames):
            if f.endswith(".md"):
                rel = os.path.relpath(os.path.join(dirpath, f), ROOT)
                if rel not in assigned:
                    assigned[rel] = "start"
                    order.append(rel)
                    print("  [sweep] unassigned ->", rel)
    return [(p, assigned[p]) for p in order]


UNIT_RE = re.compile(r"^#\s+(U\d+)\s*·\s*(.+?)\s*—\s*Practice\s*$", re.M)
ITEM_RE = re.compile(r"^###\s+([DP]\d+\.\d+)\s+—\s+(.+?)\s*$", re.M)


def _field(body, name):
    m = re.search(r"\*\*%s:\*\*\s*(.+?)(?:\s+·\s+\*\*|$)" % re.escape(name), body, flags=re.M)
    return re.sub(r"[`*]", "", m.group(1)).strip() if m else ""


def parse_practice(docs):
    """practice/Uxx_*.md -> units with drills and projects (ids, chapter links, anchors, gates)."""
    by_path = {d["path"]: d for d in docs.values()}
    units = []
    for path in sorted(by_path):
        if not re.match(r"practice/U\d\d_.*\.md$", path):
            continue
        d = by_path[path]
        src = open(os.path.join(ROOT, path)).read()
        um = UNIT_RE.search(src)
        if not um:
            print("  [practice] no unit title in", path)
            continue
        exam_row = re.search(r"^\|\s*\*\*Exam\*\*\s*\|(.+)\|\s*$", src, flags=re.M)
        exam_paths = re.findall(r"`(exams/[^`]+\.md)`", exam_row.group(1)) if exam_row else []
        exam_note = strip_md(exam_row.group(1)).strip() if exam_row else ""
        heads = {h["text"].split(" — ")[0].strip(): h["id"] for h in d["headings"] if h["level"] == 3}
        drills, projects = [], []
        parts = ITEM_RE.split(src)
        for k in range(1, len(parts), 3):
            iid, title, body = parts[k], parts[k + 1], parts[k + 2]
            body = re.split(r"^##\s", body, flags=re.M)[0]
            item = dict(id=iid, title=strip_inline(title), anchor=heads.get(iid, slug_head(iid + " — " + title)),
                        time=_field(body, "Time"), type=_field(body, "Type"), tools=_field(body, "Tools"),
                        question=_field(body, "Question"))
            if iid.startswith("D"):
                am = re.search(r"^- \*\*After:\*\*\s*`([^`]+)`", body, flags=re.M)
                item["after"] = am.group(1) if am else ""
                item["afterDoc"] = doc_id(item["after"]) if am else ""
                drills.append(item)
            else:
                item["done"] = len(re.findall(r"^- \[ \] ", body, flags=re.M))
                projects.append(item)
        units.append(dict(id=um.group(1), title=um.group(2).strip(), doc=d["id"], path=path,
                          exams=[doc_id(x) for x in exam_paths], examNote=exam_note,
                          drills=drills, projects=projects))
    units.sort(key=lambda u: int(u["id"][1:]))
    return units


READY_RE = re.compile(r"^- \*\*(R\d+)\s*·\s*(.+?)\*\*\s*—\s*(.+?)\s*$", re.M)
AUTO_RE = re.compile(r"\s*\*\(auto:\s*([^)]*)\)\*\s*$")


def parse_ready(docs):
    """career/04_ready_to_interview.md -> the bar: [{id, title, group, html, auto, by}]"""
    path = "career/04_ready_to_interview.md"
    if not os.path.exists(os.path.join(ROOT, path)):
        return []
    src = open(os.path.join(ROOT, path)).read()
    did = doc_id(path)
    bar_m = re.search(r"^## 1\. The bar\s*$(.*?)(?=^## )", src, flags=re.M | re.S)
    if not bar_m:
        print("  [ready] no '## 1. The bar' section")
        return []
    by = {m.group(1): int(m.group(2)) for m in re.finditer(r"^\|\s*(R\d+)\b[^|]*\|\s*(\d+)\s*\|", src, flags=re.M)}
    items, group = [], ""
    for line in bar_m.group(1).splitlines():
        g = re.match(r"^###\s+(.+?)\s*$", line)
        if g:
            group = g.group(1)
            continue
        m = READY_RE.match(line)
        if not m:
            continue
        rid, title, desc = m.group(1), m.group(2).strip(), m.group(3)
        auto = None
        am = AUTO_RE.search(desc)
        if am:
            desc = desc[:am.start()]
            parts = am.group(1).split()
            if parts and parts[0] == "practice":
                auto = dict(kind="practice", ids=parts[1:])
            elif len(parts) == 3 and parts[0] == "exam":
                auto = dict(kind="exam", exam=doc_id("exams/EXAM_%s.md" % parts[1]), pct=int(parts[2]))
            else:
                print("  [ready] unknown auto spec in", rid, am.group(1))
        if auto and auto["kind"] == "exam" and auto["exam"] not in docs:
            print("  [ready] no such exam for", rid, auto["exam"])
        items.append(dict(id=rid, title=strip_inline(title), group=group, html=decorate(render(desc.strip())),
                          auto=auto, by=by.get(rid), doc=did))
    return items


def main():
    os.makedirs(ASSETS, exist_ok=True)
    os.makedirs(os.path.join(ASSETS, "img"), exist_ok=True)

    glossary_entries, alias_map, finance_map = parse_glossary()
    autolink = build_autolinker(alias_map)
    autolink_finance = build_autolinker(finance_map)

    files = collect_files()
    bank = parse_quiz_bank()
    bank_used = set()
    quizzes = []
    answers_by_exam = {}
    for p, _ in files:
        if p.endswith("_ANSWERS.md"):
            key = os.path.basename(p).replace("_ANSWERS.md", "")
            answers_by_exam[key] = parse_answers(open(os.path.join(ROOT, p)).read())

    docs = {}
    doc_ids_seen = set(doc_id(p) for p, _ in files)
    lesson_docs = {m.group(1): doc_id(p) for p, _ in files for m in [LESSON_FILE.search(p)] if m}
    modules = module_titles()
    order_by_track = {t["id"]: [] for t in TRACKS}
    exams = []
    cards = []
    total_words = 0

    for rel, track in files:
        src = open(os.path.join(ROOT, rel)).read()
        did = doc_id(rel)
        src, qitems, text_src = extract_quizzes(src, did)
        quizzes += qitems
        if rel in bank:
            quizzes += quiz_items(bank[rel], did, "bank-", False)
            bank_used.add(rel)
        raw_text = strip_md(text_src)
        words = len(raw_text.split())
        total_words += words
        h = decorate(render(src), fence_langs(src))
        # in-page anchors ("#3-memory-architecture") must stay inside the SPA route
        h = re.sub(r'href="#(?!/)([^"]+)"', lambda m: 'href="#/doc/%s#%s"' % (did, m.group(1)), h)
        # links to other study files -> route to that document
        def relink(m):
            tgt = m.group(1).lstrip("./")
            for cand in (tgt, os.path.join(os.path.dirname(rel), tgt)):
                cid = doc_id(os.path.normpath(cand))
                if cid in doc_ids_seen or os.path.exists(os.path.join(ROOT, cand)):
                    return 'href="#/doc/%s"' % cid
            return m.group(0)
        h = re.sub(r'href="([^"#:]+\.md)"', relink, h)
        heads = [dict(id=m.group(2), level=int(m.group(1)),
                      text=re.sub(r"<[^>]+>", "", m.group(3)))
                 for m in re.finditer(r'<h([234]) id="([^"]+)">(.*?)</h\1>', h, flags=re.S)]
        if rel.startswith("finance/"):
            h = link_lessons(h, lesson_docs, did)
        elif rel.startswith("exams/EXAM_finance"):   # there, "B1" is a question: only the reading hints are ids
            h = re.sub(r"<(p|li)>\s*<strong>Read again.*?</\1>",
                       lambda m: link_lessons(m.group(0), lesson_docs, did), h, flags=re.S)
        # glossary auto-linking: first mention of each term per section (not in the glossary itself)
        if did != "glossary":
            h = autolink_finance(h) if rel.startswith(FINANCE_DOCS) else autolink(h)
        # search sections
        secs = []
        chunks = re.split(r"^##\s+(.+)$", text_src, flags=re.M)
        lead = strip_md(chunks[0])
        if lead:
            secs.append(dict(t="", x=lead[:4000], a=""))
        for k in range(1, len(chunks), 2):
            secs.append(dict(t=chunks[k].strip(), a=slug_head(chunks[k].strip()),
                             x=(strip_md(chunks[k + 1]) + " " + code_text(chunks[k + 1]))[:4000]))
        d = dict(
            id=did, path=rel, track=track,
            title=title_of(src, os.path.basename(rel)),
            subtitle=subtitle_of(src),
            words=words, minutes=max(1, round(words / 190)),
            html=h, headings=heads, sections=secs,
            codeBlocks=len(re.findall(r"^```", src, flags=re.M)) // 2,
            tables=len(re.findall(r"^\|.*\|$", src, flags=re.M)),
            bytes=len(src.encode()),
        )
        lesson = LESSON_FILE.search(rel)
        if lesson and "." in lesson.group(1):
            mod = lesson.group(1).split(".")[0]
            d["group"] = "%s · %s" % (mod, modules.get(mod, ""))
        docs[did] = d
        order_by_track[track].append(did)
        cards += extract_cards(src, d)

        if re.match(r"exams/EXAM_.*\.md$", rel) and not rel.endswith("_ANSWERS.md"):
            key = os.path.basename(rel).replace(".md", "")
            e = parse_exam(src, answers_by_exam.get(key, {}))
            nq = sum(len(s["questions"]) for s in e["sections"])
            pts = sum(q["points"] for s in e["sections"] if not s["bonus"] for q in s["questions"])
            bonus = sum(q["points"] for s in e["sections"] if s["bonus"] for q in s["questions"])
            exams.append(dict(id=did, docId=did, title=d["title"], path=rel,
                              head=e["head"], sections=e["sections"],
                              questionCount=nq, points=pts, bonusPoints=bonus,
                              hasKey=key in answers_by_exam))

    for rel in sorted(set(bank) - bank_used):
        print("  [quiz bank] no such document ->", rel)

    # ---- source code of the refactoring project -------------------------
    codefiles = []
    base = os.path.join(ROOT, "week5_architecture/refactoring_project")
    if os.path.isdir(base):
        for dp, dn, fn in os.walk(base):
            dn[:] = [x for x in dn if x not in SKIP_DIRS]
            for f in sorted(fn):
                if f.endswith((".py", ".toml", ".cfg", ".txt", ".md")) or f == ".gitignore":
                    full = os.path.join(dp, f)
                    rel = os.path.relpath(full, ROOT)
                    body = open(full, errors="replace").read()
                    lang = "python" if f.endswith(".py") else ("toml" if f.endswith(".toml") else "text")
                    codefiles.append(dict(
                        id=doc_id(rel), path=rel, name=f, lang=lang,
                        lines=body.count("\n") + 1,
                        html=decorate(render("```%s\n%s\n```" % (lang, body)), [lang]),
                        text=body,
                    ))

    # ---- images ---------------------------------------------------------
    imgs = []
    seen_hash = set()
    for f in sorted(os.listdir(ROOT)):
        if f.lower().endswith((".png", ".jpg", ".jpeg")):
            blob = open(os.path.join(ROOT, f), "rb").read()
            hh = hashlib.md5(blob).hexdigest()
            if hh in seen_hash:
                continue
            seen_hash.add(hh)
            name = re.sub(r"[^a-z0-9.]+", "_", f.lower())
            open(os.path.join(ASSETS, "img", name), "wb").write(blob)
            imgs.append(dict(src="assets/img/" + name, name=f))
    if os.path.exists(os.path.join(ROOT, "CV.pdf")):
        shutil.copy(os.path.join(ROOT, "CV.pdf"), os.path.join(ASSETS, "CV.pdf"))

    tracks = []
    for t in TRACKS:
        ids = order_by_track[t["id"]]
        if t["id"] == "code":
            tracks.append(dict(id=t["id"], title=t["title"], subtitle=t["subtitle"],
                               color=t["color"], icon=t["icon"], docs=[], code=True))
            continue
        if not ids:
            continue
        tracks.append(dict(id=t["id"], title=t["title"], subtitle=t["subtitle"],
                           color=t["color"], icon=t["icon"], docs=ids,
                           words=sum(docs[i]["words"] for i in ids)))

    data = dict(
        meta=dict(generated=datetime.date.today().isoformat(),
                  docs=len(docs), words=total_words,
                  cards=len(cards), exams=len(exams), quizzes=len(quizzes),
                  codeFiles=len(codefiles),
                  sections=sum(len(d["sections"]) for d in docs.values()),
                  sourceBytes=sum(d["bytes"] for d in docs.values())),
        tracks=tracks, docs=docs, exams=exams, cards=cards, quizzes=quizzes,
        code=codefiles, images=imgs, glossary=glossary_entries,
        calendar=parse_calendar(), scorecard=parse_scorecard(),
        practice=parse_practice(docs),
        ready=parse_ready(docs),
    )

    # The page text is loaded when a document is opened, the search text on the first search:
    # content.js carries only what every page needs.
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    pages = os.path.join(ASSETS, "docs")
    os.makedirs(pages, exist_ok=True)
    wanted = {d["id"] + ".js" for d in docs.values()}
    for old in os.listdir(pages):
        if old.endswith(".js") and old not in wanted:
            try:
                os.remove(os.path.join(pages, old))
            except OSError:
                pass                                # some mounted folders don't allow deleting
    for d in docs.values():
        with open(os.path.join(pages, d["id"] + ".js"), "w") as f:
            f.write("window.DOC_LOADED(%s);\n" % dump(dict(id=d["id"], html=d["html"], sections=d["sections"])))
    with open(os.path.join(ASSETS, "search.js"), "w") as f:
        f.write("window.SEARCH_LOADED(%s);\n" % dump({d["id"]: d["sections"] for d in docs.values()}))
    data["docs"] = {k: {a: b for a, b in d.items() if a not in ("html", "sections")} for k, d in docs.items()}

    with open(os.path.join(ASSETS, "content.js"), "w") as f:
        f.write("window.CONTENT = ")
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    # pygments stylesheet, both themes
    fm = HtmlFormatter(style="monokai")
    lm = HtmlFormatter(style="friendly")
    with open(os.path.join(ASSETS, "hl.css"), "w") as f:
        f.write(":root, .theme-dark{}\n")
        f.write(fm.get_style_defs(".theme-dark .hl"))
        f.write("\n")
        f.write(lm.get_style_defs(".theme-light .hl"))

    print("docs        : %d" % len(docs))
    print("words       : %d" % total_words)
    print("flashcards  : %d" % len(cards))
    print("exams       : %d (%d questions)" % (len(exams), sum(e["questionCount"] for e in exams)))
    print("quizzes     : %d questions" % len(quizzes))
    print("code files  : %d" % len(codefiles))
    print("images      : %d" % len(imgs))
    print("content.js  : %.1f MB (search %.1f MB, pages %.1f MB)" % (
        os.path.getsize(os.path.join(ASSETS, "content.js")) / 1e6, os.path.getsize(os.path.join(ASSETS, "search.js")) / 1e6,
        sum(os.path.getsize(os.path.join(pages, x)) for x in wanted) / 1e6))
    print("scorecard   : %d rows" % len(data["scorecard"]))
    print("calendar    : %s" % [c["title"] for c in data["calendar"]])
    print("ready bar   : %d items (%d automatic)" % (len(data["ready"]), sum(1 for r in data["ready"] if r["auto"])))
    print("practice    : %d units, %d drills, %d projects" % (len(data["practice"]),
          sum(len(u["drills"]) for u in data["practice"]), sum(len(u["projects"]) for u in data["practice"])))


if __name__ == "__main__":
    main()
