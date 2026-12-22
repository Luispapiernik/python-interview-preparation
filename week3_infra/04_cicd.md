# Day 18 — CI/CD, Release Strategies, Git

> Their SDLC checklist was: Software Development Methodology · Code Review · **Release Strategy** · Code Standards · **Continuous Integration**. You scored 2/4 on SDLC and 2/4 on Git despite the interviewer noting professional experience with both. Same pattern as AWS: real experience, thin articulation.

---

## 1. CI vs CD vs CD — get the three terms right

| Term | Definition | The test |
|---|---|---|
| **Continuous Integration** | Every developer merges to trunk frequently; every merge is automatically built and tested | Do you find integration problems in minutes or in weeks? |
| **Continuous Delivery** | Every change that passes the pipeline is **deployable**; release is a business decision | Could you deploy right now, with one click? |
| **Continuous Deployment** | Every change that passes automatically **goes to production** | No human in the loop at all |

> **The distinction people fumble:** Delivery means *ready* to deploy; Deployment means *actually* deployed. Getting this right in one sentence is free credit.

**CI is a practice, not a tool.** You can have Jenkins and no CI — if branches live for three weeks, you're not continuously integrating anything, you're just running tests on stale code.

---

## 2. A real pipeline

```yaml
# .github/workflows/ci.yml
name: CI
on:
  pull_request:
  push: { branches: [main] }

concurrency:                                   # a new push cancels the still-running pipeline of the old one
  group: ci-${{ github.ref }}
  cancel-in-progress: true

env:
  IMAGE: ghcr.io/${{ github.repository }}/api

jobs:
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: "3.13", cache: pip }
      - run: pip install -r requirements-dev.txt
      - run: ruff check .                      # lint
      - run: ruff format --check .             # formatting
      - run: mypy src/                         # type checking
      - run: bandit -r src/                    # security lint
      - run: pip-audit                         # dependency CVEs

  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        python-version: ["3.12", "3.13"]       # the same job once per version, in parallel
    services:
      postgres:
        image: postgres:17
        env: { POSTGRES_PASSWORD: test }
        ports: ["5432:5432"]
        options: >-
          --health-cmd pg_isready --health-interval 5s --health-retries 5
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: "${{ matrix.python-version }}", cache: pip }
      - run: pip install -r requirements-dev.txt
      - run: pytest --cov=src --cov-fail-under=80 -n auto
        env: { DATABASE_URL: "postgresql://postgres:test@localhost:5432/postgres" }

  build:
    needs: [quality, test]
    runs-on: ubuntu-latest
    permissions: { contents: read, packages: write }
    steps:
      - uses: actions/checkout@v4
      - uses: docker/login-action@v3
        with: { registry: ghcr.io, username: "${{ github.actor }}", password: "${{ secrets.GITHUB_TOKEN }}" }
      - uses: docker/setup-buildx-action@v3
      - uses: docker/build-push-action@v6
        with:
          push: true
          tags: ${{ env.IMAGE }}:${{ github.sha }}    # ← immutable tag, never :latest
          cache-from: type=gha
          cache-to: type=gha,mode=max
      - uses: aquasecurity/trivy-action@master        # pin to a release tag in real use
        with: { image-ref: "${{ env.IMAGE }}:${{ github.sha }}", exit-code: "1", severity: "HIGH,CRITICAL" }

  deploy-staging:
    needs: build
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    environment: staging
    permissions: { id-token: write, contents: read }   # ← allows OIDC (see below)
    steps:
      - uses: aws-actions/configure-aws-credentials@v4
        with: { role-to-assume: "arn:aws:iam::111111111111:role/deploy-staging", aws-region: eu-central-2 }
      - run: ./deploy.sh staging ${{ github.sha }}      # deploys the SAME image that was tested

  deploy-prod:
    needs: deploy-staging
    runs-on: ubuntu-latest
    environment: production        # ← GitHub environment with required reviewers = manual approval gate
    permissions: { id-token: write, contents: read }
    steps:
      - uses: aws-actions/configure-aws-credentials@v4
        with: { role-to-assume: "arn:aws:iam::222222222222:role/deploy-prod", aws-region: eu-central-2 }
      - run: ./deploy.sh production ${{ github.sha }}
```

**Talking points:**

- **Fail fast, cheapest first.** Lint (seconds) before tests (minutes) before integration (tens of minutes).
- **Tag images by commit SHA, never `latest`.** `latest` makes deployments non-reproducible and rollback ambiguous.
- **The same artifact promotes through environments.** Never rebuild between staging and prod — you'd be deploying something you didn't test.
- **Security in the pipeline** — SAST (bandit), dependency scanning (pip-audit), container scanning (Trivy). "Shift left."
- **Cache aggressively** but key on lockfile hashes so caches invalidate correctly.
- **Ephemeral test dependencies as services**, not shared staging databases.
- **No long-lived cloud keys in CI — OIDC instead.** With `id-token: write`, GitHub issues the job a short-lived signed token saying "repo X, branch main, environment production". AWS (or GCP/Azure) is configured to trust GitHub's identity provider and lets *only that* repo/branch/environment assume the deploy role, for that run only. Nothing to leak, nothing to rotate. (`eu-central-2` is AWS Zurich — data residency in Switzerland.)
- **`concurrency`** cancels superseded runs; **`matrix`** runs the same job over several versions in parallel; **environments** add approval gates and environment-scoped secrets.

---

## 3. Release strategies — explicitly on their checklist

| Strategy | Mechanism | Rollback | Cost |
|---|---|---|---|
| **Recreate** | Stop old, start new | Redeploy old | Downtime |
| **Rolling** | Replace instances in batches | Roll back batches | **Two versions run simultaneously** |
| **Blue/Green** | Two full environments; flip the load balancer | **Instant — flip back** | 2× infrastructure |
| **Canary** | Route 1% → 5% → 25% → 100%, watching metrics | Shift traffic back | Needs good observability |
| **Feature flags** | Deploy dark, enable per-user/segment | Toggle off | Flag debt if not cleaned up |
| **Shadow/mirror** | Duplicate real traffic to the new version, discard responses | N/A — never serves users | Complex; validates under real load |

> 🎯 **The answer:** "The choice depends on what a failure costs and how fast you can detect it.
>
> **Blue/green** gives instant rollback, which is what you want when a bad deploy is expensive — payments, checkout. The cost is double infrastructure during the cutover, and the hard part is the database, because both versions have to work against the same schema.
>
> **Canary** is my preference where the system is well-instrumented, because it limits blast radius to a small percentage of users and you catch problems with real traffic rather than synthetic tests. It only works if you have metrics good enough to make the go/no-go call automatically.
>
> **Feature flags** are what I'd combine with either, because they decouple *deploy* from *release*. You ship the code dark, then turn it on for internal users, then 1%, then everyone — and turning it off doesn't require a deployment. The discipline you need is removing flags once they're permanent, or you accumulate untested code paths.
>
> The constraint underneath all of them is **backward compatibility.** Rolling and canary mean two versions run at once, so the new code must work with the old schema and the old code must tolerate the new one. That's the **expand–contract** pattern: add the new column, dual-write, backfill, switch reads, stop writing the old, drop it. Six deploys instead of one, but no downtime and every step is independently reversible."

**That last paragraph connects directly to Day 6's zero-downtime migrations.** Making that connection unprompted is a senior signal.

---

## 4. Git — the 2/4 that shouldn't be

Your checklist item was **Merge VS Rebase**, and the interviewer noted you have professional experience with merge/rebase/squash trade-offs and feature branches. So the score is likely about depth. Have these ready:

| | Merge | Rebase |
|---|---|---|
| **History** | Preserves the true topology, adds a merge commit | Linear, rewritten |
| **Commit hashes** | Unchanged | **Rewritten** |
| **Conflicts** | Resolved once | Potentially once per replayed commit |
| **Safe on shared branches?** | ✅ | ❌ **Never rebase a branch others have pulled** |

**Squash merge** — collapses a PR into one commit. Clean trunk history, one revert per feature; loses intermediate detail. **Most teams' default for PRs into main.**

> **The policy answer:** "Rebase locally to keep my feature branch current and tidy before opening a PR. Merge or squash into main. The rule is the golden rule of rebasing — never rewrite history that someone else has based work on, because their next pull creates duplicate commits and a mess."

**Commands worth knowing cold** (Git's internals — objects, refs, how rebase rewrites — are in `tooling/12_git_github_actions.md`):
`git rebase -i` (squash, reword, drop) · `git cherry-pick` · **`git bisect`** (binary search for the commit that introduced a bug — a genuinely impressive one to mention) · `git reflog` (**recovers "lost" commits** — the answer to "I destroyed my branch") · `git revert` (safe on shared branches; `reset` is not) · `git stash` · `git worktree`.

**Branching models:**

- **Trunk-based** — short-lived branches, merge to main daily, feature flags for incomplete work. **Best CI/CD fit; increasingly the industry default.**
- **GitHub Flow** — main + feature branches + PR. Simple, good for continuous deployment.
- **GitFlow** — develop/release/hotfix/feature branches. Heavy; suits versioned releases with long support windows. **Widely considered overkill for web services now** — saying so shows judgement.

---

## 5. Code review and standards

**What you look for, in priority order:** correctness → security → **is it tested?** → design and maintainability → performance where it matters → style (which should be automated away entirely).

> "Style should never be a review comment. If `ruff format` and `ruff check` run in CI, no human wastes attention on formatting, and the review is about design and correctness. I want reviews to be small — a 400-line PR gets a rubber stamp, a 50-line PR gets real scrutiny. And I try to distinguish blocking comments from suggestions explicitly, because ambiguity there is what makes reviews feel adversarial."

**Standards tooling for Python:** `ruff` (lint + format, replaces black/isort/flake8) · `mypy` or `pyright` · `pre-commit` hooks · Conventional Commits → automated changelog and semantic versioning.

---

## 6. Self-check

1. CI vs Continuous Delivery vs Continuous Deployment.
2. Why is CI a practice rather than a tool?
3. Why tag images by SHA rather than `latest`?
4. Why must the same artifact promote across environments?
5. Blue/green vs canary — when each, and what does each cost?
6. What do feature flags decouple, and what's their downside?
7. Why does rolling deployment require backward compatibility, and what pattern delivers it?
8. Merge vs rebase vs squash — and the golden rule of rebasing.
9. What is `git bisect` for? What is `git reflog` for?
10. Trunk-based vs GitFlow — when is GitFlow justified?
11. What should never appear in a code review comment, and why?
12. How does a GitHub Actions job deploy to AWS without any stored access key?
13. What do `concurrency`, `matrix` and `environment` do in a workflow?

**Tomorrow: Unix — never tested, L2 checklist 0 of 2. Likely to appear next round.**
