# Self-contained pass — December 2026

**Goal:** every chapter, exercise and exam answer can be studied without another source. The foundations rewrite set the level; this pass brought the rest of the program to it.

**How it was done:** each document was rewritten by one author, then read in full by a second reviewer who corrected facts, gaps and contradictions. All `##` headings, practice ids, exam codes, points and calendars were kept, so earlier progress and links stay valid.

## What each kind of document has now

| Documents | What was added |
|---|---|
| Chapters (weeks 1–7, tooling, domain, deep dives) | The problem first, the mechanism step by step, examples with output, trade-offs, a *section in one minute* summary per main section, and an answer to every self-check question |
| Practice units | Background, exact setup, numbered steps, results table, hint ladder, expected results (collapsed), troubleshooting. No finished solutions: the code stays yours to write |
| Workshop and lab | Data models, interfaces, acceptance tests, hints and common failures per milestone. The debugging gym has complete broken programs with hidden fixes |
| Exam keys and mock | Model answer, reasoning, marking points, usual wrong answers, where to re-read |
| Quiz bank | 244 questions (was 92); explanations cover the wrong options |
| Glossary | 597 terms (was 209) |

## Not run yet

The work was done without Docker, PostgreSQL, a cloud account or third-party Python packages. Standard-library examples were run on Python 3.10, with small substitutes for newer syntax. Output that was not produced by a real run is labelled *expected* or *illustrative* in the text. **Treat the first run of these as a test of the document, and fix the document if it is wrong:**

| Area | Try first |
|---|---|
| PostgreSQL labs | `week1_databases/01` to `06`, `practice/U01_databases.md` |
| Docker and Kubernetes | `week3_infra/01_docker.md` and `07_kubernetes.md` labs, `practice/U03_infrastructure.md` D3.1, D3.4, P3.1, P3.3 |
| Terraform and AWS | `week3_infra/03_iac.md` labs 1–7 (4–6 are the riskiest), `week3_infra/02_aws.md` lab 2 |
| Frameworks | `week4_architecture/03_testing.md`, `tooling/07_mvc_django.md`, `tooling/08_fastapi_api_design.md`, `week1_databases/07_nosql_and_orm.md` §4 |
| Messaging and protocols | `week4_architecture/02_pubsub_messaging.md`, `tooling/04_websockets.md` to `06_rpc_grpc.md`, `practice/U08_protocols.md` D8.6, P8.3 |
| Observability and load | `tooling/10_observability.md`, `tooling/11_scalability.md`, `practice/U09_operations.md` D9.4, D9.5, P9.2, P9.3 |
| The lab | `make up`, `make seed` and `make prove` of `lab/01_PROOFS.md` |
| Architecture tooling | `lint-imports` in `week5_architecture/refactoring_project/` |

## Checks to repeat after an edit

```bash
python3 site/rebuild.py
python3 maintenance/check_refs.py
python3 maintenance/run_blocks.py
for t in extras practice ready; do node site/tests/test_$t.js; done
```

`check_refs.py` lists about 50 "§ references not found". They are false positives: a second § after "and", or a § that belongs to a file named earlier in the same sentence.
