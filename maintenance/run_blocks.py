"""Extract every ```python block, syntax-check it, and run the self-contained ones with a timeout.

Run from anywhere:  python3 maintenance/run_blocks.py   (details land in <tmp>/code_blocks.json)
Expect: a few syntax errors from 3.11+/3.12+ syntax if your Python is older, and many NameErrors from
fragments that rely on earlier context — the useful signal is anything else.
"""
import os, re, glob, json, ast, subprocess, tempfile, sys, hashlib
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # the program folder
SKIP = ("site/", "practice/harness/data", "maintenance/")
THIRD = {"fastapi", "sqlalchemy", "psycopg", "psycopg2", "asyncpg", "httpx", "pydantic", "django", "celery", "redis",
         "boto3", "botocore", "aiohttp", "flask", "starlette", "uvicorn", "hypothesis", "pytest", "tenacity",
         "structlog", "opentelemetry", "prometheus_client", "kafka", "confluent_kafka", "pika", "paho", "grpc",
         "google", "jwt", "argon2", "bcrypt", "memray", "pyspy", "pyinstrument", "line_profiler", "numba", "cython",
         "orjson", "msgspec", "attrs", "aio_pika", "aioboto3", "kombu", "sqlmodel", "alembic", "app", "src",
         "pypay", "payments", "domain", "infrastructure", "application", "legacy", "ddtrace", "sentry_sdk",
         "requests", "websockets", "websocket", "paho_mqtt", "gmqtt", "aiomqtt", "anyio", "trio", "polars",
         "numpy", "pandas", "pyarrow", "freezegun", "respx", "factory", "testcontainers", "moto", "localstack",
         "import_linter", "importlinter", "mypy", "typing_extensions", "pydantic_settings", "jose", "passlib",
         "itsdangerous", "cryptography", "nacl", "pymongo", "motor", "elasticsearch", "sklearn", "torch",
         "openai", "anthropic", "pgvector", "harness", "tests", "conftest", "myapp", "project", "service",
         "models", "views", "serializers", "rest_framework", "channels", "graphene", "strawberry", "pyramid",
         "zmq", "msgpack", "simplejson", "ujson", "lxml", "defusedxml", "xmlschema", "dateutil", "pytz",
         "tzdata", "babel", "rich", "click", "typer", "fire", "loguru", "gunicorn", "hypercorn", "granian",
         "dramatiq", "rq", "huey", "arq", "faust", "aiokafka", "nats", "zeep", "suds", "stripe", "adyen"}
out = []
for f in sorted(glob.glob("**/*.md", recursive=True, root_dir=ROOT)):
    if f.startswith(SKIP): continue
    s = open(os.path.join(ROOT, f)).read()
    for m in re.finditer(r"^```python[^\n]*\n(.*?)^```", s, re.M | re.S):
        code = m.group(1)
        line = s[:m.start()].count("\n") + 1
        rec = {"file": f, "line": line, "code": code}
        try:
            tree = ast.parse(code)
            rec["syntax"] = "ok"
        except SyntaxError as e:
            rec["syntax"] = f"{e.msg} (line {e.lineno})"
            out.append(rec); continue
        mods = set()
        for n in ast.walk(tree):
            if isinstance(n, ast.Import): mods |= {a.name.split(".")[0] for a in n.names}
            if isinstance(n, ast.ImportFrom) and n.module and n.level == 0: mods.add(n.module.split(".")[0])
            if isinstance(n, ast.ImportFrom) and n.level > 0: mods.add("<relative>")
        rec["third"] = sorted(mods & THIRD) + (["<relative>"] if "<relative>" in mods else [])
        risky = re.search(r"\binput\(|serve_forever|while True|run_forever|uvicorn\.run|app\.run\(|\.listen\(|socket\.socket|urlopen|requests\.|time\.sleep\((?:[3-9]|\d\d)|subprocess|os\.system|shutil\.rmtree|open\([\"'][^\"']+[\"'],\s*[\"']w|multiprocessing|ProcessPool|fork\(", code)
        rec["risky"] = bool(risky)
        if not rec["third"] and not risky:
            with tempfile.TemporaryDirectory() as td:
                p = os.path.join(td, "block.py")
                open(p, "w").write(code)
                try:
                    r = subprocess.run([sys.executable, "-I", p], capture_output=True, text=True, timeout=8, cwd=td)
                    rec["rc"] = r.returncode
                    rec["stdout"] = r.stdout[-1500:]
                    rec["stderr"] = r.stderr[-1500:]
                except subprocess.TimeoutExpired:
                    rec["rc"] = "timeout"
        out.append(rec)
json.dump(out, open(os.path.join(tempfile.gettempdir(), "code_blocks.json"), "w"), indent=1)
tot = len(out)
syn = [r for r in out if r["syntax"] != "ok"]
ran = [r for r in out if "rc" in r]
ok = [r for r in ran if r["rc"] == 0]
err = [r for r in ran if r["rc"] not in (0,)]
print(f"{tot} python blocks · syntax errors {len(syn)} · ran {len(ran)} · ok {len(ok)} · non-zero/timeout {len(err)} · skipped (3rd-party/risky) {tot - len(syn) - len(ran)}")
