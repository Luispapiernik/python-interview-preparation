# Python Interview Preparation

A self-contained study program for senior Python backend interviews — databases, Python internals, infrastructure, architecture (DDD, hexagonal), algorithms, security, system design, protocols, payments domain, and a practice system with a measurement harness.

It also contains a complete **finance and payments curriculum** (`finance/`): 380 lessons from "what is money?" to the architecture of payment companies, in general, in Colombia and in Switzerland, with fourteen building projects, a reference shelf and seven exams.

**Read it as a site:** https://learn.luispapiernik.com

- Start with `00_START_HERE.md` and `career/00_BERN_SPRINT.md`. For finance, start with `finance/00_ARCHITECTURE.md`.
- The site is generated from the Markdown by `site/rebuild.py`. Every push to `main` rebuilds and republishes it (`.github/workflows/pages.yml`).
- To preview locally: `pip install markdown pygments && python site/rebuild.py`, then open `site/index.html`.
