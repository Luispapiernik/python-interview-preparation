# Day 13 — Git Internals and GitHub Actions

> Week 3 Day 18 covered merge vs rebase and branching models. **You scored 2/4 on Git despite professional experience — so today is the depth that explains *why* the commands behave as they do**, plus GitHub Actions properly.

---

## 1. Git's object model — this is what makes everything else obvious

**Git is a content-addressable filesystem with a DAG on top.** Four object types, all stored by the SHA-1/SHA-256 hash of their content:

| Object | Contains |
|---|---|
| **blob** | File contents (no name, no metadata) |
| **tree** | A directory: names → blobs/trees, with modes |
| **commit** | A tree + parent(s) + author + committer + message |
| **tag** | An annotated pointer to an object |

```
commit abc123
  tree ─────▶ tree def456
                ├── blob (README.md)
                └── tree src/
                      └── blob (main.py)
  parent ───▶ commit 999888
```

> 🎯 **"Once you know Git stores snapshots rather than diffs, most of its behaviour stops being surprising.
>
> **A branch is just a 41-byte file containing a commit hash.** That's why branching is instant and why creating a hundred branches costs nothing. **HEAD is a pointer to a branch** (or directly to a commit, which is detached HEAD).
>
> **Commits are immutable and identified by the hash of their content** — including the parent hash. So changing anything about a commit produces a *new* commit with a different hash, and every descendant's hash changes too. **That's why rebase 'rewrites history' — it doesn't modify commits, it creates new ones and moves the branch pointer.** And it's why rebasing shared branches is dangerous: everyone else still has the old commits, so their next pull produces duplicates.
>
> Diffs are computed on demand, not stored. Packfiles do use delta compression, but that's a storage optimisation, not the model."

**The three areas:** working directory → **staging area / index** → repository. *"The index is the thing people find confusing, and it's just a proposed next commit that you build up incrementally. `git add -p` for partial staging is the feature that makes it worth understanding — you can commit one logical change out of a messy working tree."*

---

## 2. The commands that matter

### Undoing things — know which is safe

| Command | Effect | Safe on shared branches? |
|---|---|---|
| `git revert <sha>` | **New commit** that undoes it | ✅ **Yes — the only safe option** |
| `git reset --soft <sha>` | Move branch; keep index + working tree | Local only |
| `git reset --mixed <sha>` | Move branch; reset index; keep working tree (**default**) | Local only |
| `git reset --hard <sha>` | Move branch; **discard everything** | ⚠️ Local only, destructive |
| `git restore <file>` | Discard working-tree changes to a file | Local |
| `git restore --staged <f>` | Unstage | Local |

**`git reflog` — the safety net nobody knows about:**
```bash
git reflog                    # every position HEAD has held, ~90 days
git reset --hard HEAD@{3}     # go back to before you broke it
```
> **"`reflog` is the answer to almost every 'I destroyed my work' situation. Git rarely deletes anything immediately — commits become unreachable, not gone, and stay until garbage collection. So a bad `reset --hard`, a botched rebase, a deleted branch — all recoverable from reflog. **It's the single most useful Git command most people don't know**, and I'd say it's what makes Git safe to experiment in."**

### Investigation

```bash
git bisect start; git bisect bad; git bisect good v1.2   # binary search for a regression
git bisect run pytest tests/test_x.py                     # AUTOMATED — log₂(n) runs
git log -S "function_name"          # commits that added/removed this STRING (pickaxe)
git log -L 10,20:file.py            # history of specific LINES
git blame -w -C file.py             # ignore whitespace, detect moved code
git log --graph --oneline --all
```
> **"`git bisect run` is the one to mention — you give it a test command and it automatically finds the commit that introduced a failure in log₂(n) steps. A thousand-commit range is ten test runs. **It turns 'when did this break?' from an afternoon into a coffee break**, and most people bisect manually or not at all."**

### Rewriting
`git rebase -i` (squash, reword, drop, edit) · `git commit --amend` · `git cherry-pick` · `git rebase --onto` · **`git rerere`** (*"reuse recorded resolution — remembers how you resolved a conflict and reapplies it automatically on the next rebase. Invaluable on long-lived branches"*).

### Other worth knowing
`git worktree add` (**multiple branches checked out simultaneously — better than stashing to review a PR**) · `git stash` · `git submodule` vs `subtree` · `git sparse-checkout` for monorepos · `git maintenance` · `.gitattributes` for line endings and merge strategies.

**Merge strategies:** ort (current default), recursive (old), ours/theirs, octopus. **Fast-forward vs `--no-ff`** — the latter always makes a merge commit, preserving the fact that a branch existed.

---

## 3. GitHub Actions

### Structure and vocabulary

```
Workflow (.github/workflows/*.yml)
 └── Job (runs on a runner; jobs are parallel by default)
      └── Step (a shell command or an action)
```

### A production-grade workflow

```yaml
name: CI
on:
  pull_request:
  push: { branches: [main] }

concurrency:                                    # ← cancel superseded runs, saves money
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

permissions:                                    # ← least privilege; default is too broad
  contents: read

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false                          # ← see all failures, not just the first
      matrix:
        python: ["3.11", "3.12", "3.13"]
    services:
      postgres:
        image: postgres:16
        env: { POSTGRES_PASSWORD: test }
        options: >-
          --health-cmd pg_isready --health-interval 5s --health-retries 5
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: "${{ matrix.python }}", cache: pip }
      - run: pip install -r requirements-dev.txt
      - run: ruff check . && mypy src/
      - run: pytest --cov=src --cov-fail-under=80 -n auto

  deploy:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    environment: production                     # ← required reviewers = manual gate
    permissions:
      id-token: write                           # ← OIDC
      contents: read
    steps:
      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: arn:aws:iam::123456789012:role/gha-deploy
          aws-region: us-east-1                 # ← NO long-lived AWS keys anywhere
```

### 🎯 The features worth calling out

**OIDC — the security answer.**
> "The most important thing here is **OIDC federation instead of stored AWS keys**. GitHub issues a short-lived signed token, AWS trusts GitHub as an identity provider and exchanges it for temporary credentials scoped to a role. **So there is no long-lived `AWS_SECRET_ACCESS_KEY` in repository secrets to leak or rotate.** Given that leaked static credentials are the root cause of most cloud breaches, that's the single highest-value change you can make to a pipeline. And the trust policy can be scoped to a specific repo *and* branch, so a fork or a feature branch can't assume the production role."

**`permissions:` — least privilege.**
> "The default `GITHUB_TOKEN` permissions are broader than most workflows need. Setting `permissions: contents: read` at the top and elevating per-job is a meaningful hardening step — it limits what a compromised action can do."

**⚠️ `pull_request_target` — the footgun.**
> "`pull_request` runs in the fork's context without secrets, which is safe. **`pull_request_target` runs in the *base* repo's context with secrets and write access, while checking out the PR's code.** So if you use it and check out untrusted code, you've given an attacker your secrets. It exists for legitimate reasons — labelling PRs from forks — but it should never check out and execute PR code."

**Pin third-party actions to a SHA.**
> "`uses: some/action@v1` is a mutable tag — the maintainer can move it, and a compromised action runs with your secrets. Pinning to a full commit SHA makes it immutable. That's supply-chain hygiene, and Dependabot can still bump the SHAs for you."

**Caching, concurrency, reusable workflows.**

- `actions/cache` keyed on a **lockfile hash** so it invalidates correctly
- `concurrency` with `cancel-in-progress` cancels superseded runs — real money on a busy repo
- **Reusable workflows** (`workflow_call`) and **composite actions** to avoid copy-pasting the same 40 lines into twelve repos
- **Self-hosted runners** for private-network access or specialised hardware. ⚠️ **Never use self-hosted runners on public repos** — an attacker's PR executes on your infrastructure.

**Also:** `environment` with required reviewers gives you the manual approval gate · **artifacts** between jobs (jobs don't share a filesystem) · `GITHUB_TOKEN` is auto-provisioned and scoped to the repo · matrix `include`/`exclude` for special cases · `workflow_dispatch` for manual triggers with inputs.

### Alternatives — one line each
**GitLab CI** (YAML in-repo, strong built-in registry/environments) · **Jenkins** (maximum flexibility, maximum maintenance) · **CircleCI** (fast, good caching) · **Argo CD** (**GitOps** — the cluster reconciles to what's in Git, rather than CI pushing to the cluster). *"The GitOps distinction is worth knowing: push-based CD means your pipeline holds cluster credentials; pull-based means the cluster pulls from Git and nothing outside needs write access to it."*

---

## 4. Lab

```bash
# Git internals — make it concrete
echo "hello" | git hash-object -w --stdin        # create a blob, get its SHA
git cat-file -p <sha>                            # read it back
git cat-file -t <sha>                            # object type
git cat-file -p HEAD                             # a commit: tree + parent + author
git cat-file -p HEAD^{tree}                      # the tree it points at
git rev-parse HEAD; cat .git/refs/heads/main     # a branch IS a file with a hash

# Recovery drills — do these on a scratch repo until they're reflexive
git reset --hard HEAD~3 && git reflog && git reset --hard HEAD@{1}
git branch -D feature && git reflog && git branch feature <sha>

# Bisect, automated
git bisect start HEAD v1.0
git bisect run pytest tests/test_regression.py

# Investigation
git log -S "process_payment" --oneline
git log -L 40,60:src/service.py
```

**Then build a workflow** with: matrix across three Python versions, a Postgres service, pip caching keyed on the lockfile, `concurrency` cancellation, `permissions: contents: read`, OIDC to AWS with no stored keys, and a production environment gated on approval. **Then deliberately break the cache key and observe it never hits.**

---

## 5. 🎯 Interview answers

**Q: "How does Git store data?"** → §1. Snapshots not diffs; four object types; a branch is a file with a hash; hashes chain so rewriting produces new commits.

**Q: "Merge vs rebase?"** → Week 3 Day 18 + "rebase creates new commits because the parent hash is part of the identity, which is exactly why the golden rule exists."

**Q: "I committed a secret. What now?"**
> "First: **rotate the secret immediately** — that's the only step that actually matters, because you must assume it's compromised the moment it's pushed. Removing it from history is cleanup, not remediation. Then rewrite history with `git filter-repo` or BFG, force-push, and have everyone re-clone. **And note that GitHub keeps unreachable objects accessible by SHA**, so on a public repo you should contact support to purge, and still treat the secret as burned. Then add `gitleaks` or GitHub secret scanning as a pre-commit hook and in CI so it can't happen again."

**Q: "How do you find which commit broke something?"** → `git bisect run` with a test command. log₂(n).

**Q: "How do you avoid storing cloud credentials in CI?"** → OIDC federation. §3.

**Q: "What's the risk with third-party actions?"** → Mutable tags; pin to SHA; and the `pull_request_target` footgun.

---

## 6. Self-check

1. Name Git's four object types and what each holds.
2. Does Git store diffs or snapshots? What follows from that?
3. What *is* a branch, physically?
4. Why does rebase change commit hashes? What's the golden rule that follows?
5. `reset --soft` vs `--mixed` vs `--hard`. Which is safe on a shared branch — and what should you use instead?
6. What is `reflog` and what can it recover?
7. What does `git bisect run` do and how many runs for 1000 commits?
8. What does `git log -S` search for?
9. What is `git rerere` for?
10. Workflow vs job vs step. Are jobs parallel by default?
11. What is OIDC federation in Actions and what problem does it eliminate?
12. Why is `pull_request_target` dangerous?
13. Why pin actions to a SHA?
14. Why never use self-hosted runners on a public repo?
15. You committed a secret — what's the first step, and why isn't rewriting history enough?

**Tomorrow: the Python toolchain, then the exam.**
