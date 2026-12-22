# Day 17 — Infrastructure as Code

> **The most explicit gap in your entire scorecard:** *"The candidate has experience with CI tools but we haven't covered the IaC tools/frameworks knowledge. The last part is missing... It seems closer to the novice level."*
>
> The interviewer added: *"I don't see any gap for filling that one from the interviewee"* — meaning they believe you can learn it. **They are expecting you to have closed this.** This is the one topic where "I don't know" was already recorded, so a strong answer next time is a visible, measurable improvement.
>
> **Today has more hands-on time than any other day in the program.** IaC is not learnable by reading.

---

## 1. What IaC is and why it exists

**Infrastructure as Code:** define infrastructure in version-controlled declarative files, apply them through automation, never click in a console.

**The problems it solves — lead with these, not with tool names:**

| Problem | How IaC fixes it |
|---|---|
| **Configuration drift** — prod and staging diverge through manual changes | State is declared; drift is detectable and correctable |
| **No audit trail** — who changed the security group, and why? | Git history, with a PR and a reviewer |
| **Unrepeatable environments** | `terraform apply` in a new region/account |
| **Tribal knowledge** — infra exists only in one person's head | The code *is* the documentation |
| **No review** — infrastructure changes bypass the rigour applied to app code | Plan output in the PR; peer review before apply |
| **Slow disaster recovery** | Rebuild from code instead of from memory |

> 🎯 **The framing sentence:** "IaC is about applying software engineering discipline to infrastructure — version control, code review, testing, and CI/CD. The tool matters less than the practice. The moment infrastructure changes go through a pull request with a visible plan diff, you've eliminated an entire class of production incidents."

### Declarative vs imperative

**Declarative** (Terraform, CloudFormation) — you describe the *desired end state*; the tool computes the diff and the actions. Idempotent by construction.
**Imperative** (bash, `aws` CLI, Ansible in parts) — you describe the *steps*. You must handle "already exists" yourself.

**Mutable vs immutable infrastructure:** mutable means updating servers in place (config drift accumulates); immutable means replacing them with new instances built from a new image. **Immutable is the modern default** — it's why containers and AMI-baking exist.

---

## 2. Terraform — learn this one properly

Terraform is the interview default: cloud-agnostic, largest ecosystem, and what most teams use. **OpenTofu** is its open-source fork (created after HashiCorp moved Terraform to the BSL licence in 2023); it uses the same language and workflow, so everything below applies to both.

### The core loop

```bash
terraform init       # download providers and configure the backend
terraform fmt        # canonical formatting
terraform validate   # syntax and internal consistency
terraform plan       # ← the diff. THE MOST IMPORTANT COMMAND.
terraform apply      # make it so
terraform destroy    # tear it down
```

> **Everything in Terraform revolves around `plan`.** It compares desired state (your `.tf` files) against recorded state (the state file) against real state (the provider API), and shows you the delta before anything changes. **`plan` output in a pull request is the core of the workflow** — a reviewer sees exactly what will change in production.

### State — the concept that gets asked most

**The state file maps your resources to real cloud resource IDs.** Terraform needs it to know that `aws_instance.web` corresponds to `i-0abc123`.

**Why it must be remote and locked:**

```hcl
terraform {
  backend "s3" {
    bucket         = "my-tf-state"
    key            = "prod/network/terraform.tfstate"
    region         = "us-east-1"
    encrypt        = true
    use_lockfile   = true           # ← state locking (S3-native: added in Terraform 1.10, GA in 1.11). Prevents concurrent applies.
  }
}
```

**The four things to say about state:**

1. **Never commit it to Git.** It contains resource IDs and often **plaintext secrets** — database passwords land in state even if you never wrote them in a `.tf` file.
2. **Remote backend** so the team shares one state and CI can use it.
3. **Locking** so two simultaneous applies can't corrupt it — S3-native lock files (`use_lockfile`) on current Terraform; older setups used a DynamoDB table (`dynamodb_table`, now deprecated); Terraform Cloud and the `pg` backend lock too.
4. **Split state by blast radius.** One monolithic state means every change plans the entire estate and one mistake can destroy everything. Separate networking / data / application, and reference across them with `terraform_remote_state` or data sources.

**Refactoring and recovery — prefer the declarative blocks** (they're reviewed in the PR and planned like any other change):

| Need | Modern way (in code) | Old way (CLI, edits state directly) |
|---|---|---|
| Rename / move a resource into a module without destroying it | `moved { from = aws_instance.app  to = module.app.aws_instance.this }` (1.1+) | `terraform state mv` |
| Adopt a resource someone created by hand | `import { to = aws_s3_bucket.logs  id = "my-logs-bucket" }` (1.5+), then `plan` | `terraform import` |
| Stop managing a resource without destroying it | `removed { from = aws_instance.old  lifecycle { destroy = false } }` (1.7+) | `terraform state rm` |
| See drift without changing anything | `terraform plan -refresh-only` | `terraform refresh` (deprecated) |

### A realistic module

```hcl
# ---- variables.tf ----
variable "environment" {
  type = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "environment must be dev, staging, or prod."
  }
}

variable "instance_count" {
  type    = number
  default = 2
}

# ---- main.tf ----
terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }   # ← pin providers (and commit .terraform.lock.hcl)
  }
}

locals {
  common_tags = {
    Environment = var.environment
    ManagedBy   = "terraform"
    Project     = "payments"
  }
}

resource "aws_s3_bucket" "artifacts" {
  bucket = "${var.environment}-payments-artifacts"
  tags   = local.common_tags
}

resource "aws_s3_bucket_versioning" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id       # ← implicit dependency via reference
  versioning_configuration { status = "Enabled" }
}

resource "aws_instance" "app" {
  count         = var.instance_count
  ami           = data.aws_ami.al2023.id
  instance_type = var.environment == "prod" ? "t3.large" : "t3.micro"
  tags          = merge(local.common_tags, { Name = "app-${count.index}" })

  lifecycle {
    create_before_destroy = true          # zero-downtime replacement
    ignore_changes        = [ami]         # don't churn on new AMI releases
  }
}

# ---- outputs.tf ----
output "bucket_arn" { value = aws_s3_bucket.artifacts.arn }
```

**Concepts every line demonstrates:**

- **Implicit dependencies** — referencing `aws_s3_bucket.artifacts.id` builds the dependency graph automatically. `depends_on` is only for hidden dependencies. **This is a favourite question.**
- **`count` vs `for_each`** — `count` uses a numeric index, so **removing the middle element re-indexes and destroys/recreates everything after it.** `for_each` keys by a stable string, so removal only affects that one. **Prefer `for_each`.** This is the single most valuable Terraform gotcha to know.
- **`lifecycle`** — `create_before_destroy`, `prevent_destroy`, `ignore_changes`.
- **Provider pinning** — unpinned providers make builds non-reproducible.
- **Modules** — reusable units. Use the public registry for standard things (`terraform-aws-modules/vpc/aws`) rather than writing your own VPC.
- **Workspaces vs directories** — workspaces share configuration with separate state. **Most teams prefer separate directories/repos per environment**, because workspaces make it too easy to apply dev config to prod.

### Testing and policy

`terraform validate` · **`tflint`** (linting) · **`tfsec` / `checkov`** (security scanning — catches public S3 buckets, unencrypted volumes) · **`terratest`** (Go, spins up real infra) · **OPA / Sentinel** (policy-as-code: "no resource may be created without a CostCenter tag"). **`terraform plan` in CI, `apply` gated on approval.**

---

## 3. The alternatives — one paragraph each

**CloudFormation** — AWS-native, no state file to manage (AWS holds it), automatic rollback on failure, StackSets for multi-account. Verbose YAML/JSON, AWS-only, and slower to support new services than you'd expect. **You've likely used it already via SAM** for the Lambda deployments at Bold — *say so*, because it converts "novice" into "I've used the AWS-native one."

**AWS CDK** — write infrastructure in TypeScript/Python; it **synthesises CloudFormation**. Real loops, conditionals, classes, and unit tests. Great for developers; the abstraction can obscure what's actually generated. **Given you're a Python engineer, CDK is your most credible entry point** and a good thing to have built something in.

**Pulumi** — like CDK but multi-cloud and with its own engine and state model.

**Ansible** — configuration management rather than provisioning. Agentless, over SSH, procedural-but-idempotent. Different job: Terraform *creates* the server, Ansible *configures* it. Being able to draw that distinction is worth points.

**Helm / Kustomize** — Kubernetes manifest templating and patching.

**Packer** — bakes machine images. The immutable-infrastructure companion to Terraform.

---

## 4. 🎯 The interview answers

**Q: "What's your experience with Infrastructure as Code?"**

**Be honest — they already know.** Then show the trajectory:

> "It's the area I've had least hands-on ownership of, and I've deliberately worked on it recently. Where I have real experience is the AWS-native side — the serverless deployments at Bold go out through SAM, which is CloudFormation underneath, so I've written and debugged template definitions for Lambda functions, IAM roles, and event source mappings, and dealt with failed stack updates and rollbacks.
>
> What I've been building up is Terraform. I've worked through provisioning a VPC, ECS service, and RDS instance with remote S3 state and S3-native state locking, and I've hit the practical issues — the `count` versus `for_each` re-indexing trap, splitting state by blast radius so a change to the application doesn't plan the whole network, and running `plan` in CI so the diff is visible in the pull request before anyone approves.
>
> What I care about conceptually is the practice more than the tool: infrastructure changes should go through the same review as application code, and the `plan` output is what makes that review meaningful."

**Why this answer works:** it admits the gap without apologising, converts adjacent experience into evidence, names specific real problems (which you only hit by doing), and lands on principle. That's a 3/4 answer from a standing start.

**Follow-ups:**

| Question | Answer |
|---|---|
| **Why is state necessary?** | It maps your declared resources to real cloud IDs. Without it Terraform can't tell "create new" from "update existing," and can't detect drift or compute a plan. |
| **Why is state sensitive?** | It stores resource attributes in plaintext — including secrets like RDS passwords. Encrypt at rest, restrict access, never commit it. |
| **Two people apply at once?** | State corruption. That's what state locking prevents — the second apply fails fast ("Error acquiring the state lock") instead of interleaving. |
| **`count` vs `for_each`?** | `count` is index-keyed; removing a middle item re-indexes and recreates everything after it. `for_each` is string-keyed and stable. Default to `for_each`. |
| **How do you test infrastructure?** | `validate` and `tflint` for correctness, `tfsec`/`checkov` for security policy, `plan` reviewed in the PR, terratest for integration, and policy-as-code with OPA for organisational rules. |
| **Terraform vs CloudFormation?** | Terraform is multi-cloud with a better module ecosystem and an explicit plan step, at the cost of managing state yourself. CloudFormation is AWS-managed state with automatic rollback and native integration, but is AWS-only and more verbose. If I'm all-in on AWS and want CDK's programming model, CloudFormation underneath is fine; otherwise Terraform. |
| **Terraform vs Ansible?** | Different layers. Terraform provisions infrastructure declaratively; Ansible configures machines. With immutable infrastructure you increasingly bake images with Packer instead of configuring at runtime, which shrinks Ansible's role. |
| **How do you handle secrets in IaC?** | Never in the code, and remember they land in state anyway. Reference them at runtime from Secrets Manager or Parameter Store via data sources, and encrypt the state backend. |

---

## 5. Today's lab — **do this, don't read it**

**This is the day where hands-on is non-negotiable.** Budget 3 of your 4 hours here.

> **No AWS account, or worried about cost?** Steps 1–4, 6 and 7 work identically with the `kreuzwerker/docker` provider (containers, networks and volumes on your laptop) or against LocalStack, and the `pg` backend gives you remote state with locking on the practice Postgres. Practice project P3.3 is built that way. Do step 5 on a real account only if you can delete it the same day.

```bash
# Setup
brew install terraform tflint tfsec    # or your platform's equivalent
terraform -install-autocomplete
```

**Build, in order:**

1. **Hello world** — an S3 bucket with versioning and encryption. Run `init`/`plan`/`apply`/`destroy`. **Read the plan output line by line.**
2. **Add remote state** — S3 backend with `use_lockfile = true` (or the `pg` backend locally). Then run two applies concurrently in two terminals and watch the lock work.
3. **Variables and outputs** — parameterise by environment, add a validation block, use `locals` for common tags.
4. **`for_each` vs `count`** — create three resources with `count`, remove the middle one, **read the plan and see the destroy/recreate cascade.** Redo with `for_each` and see only one destroy. *This is the exercise that will stick.*
5. **A real stack** — VPC with public/private subnets (use the registry module), an ECS Fargate service, an RDS instance in the private subnet, security groups referencing each other.
6. **Break it deliberately** — change something in the console, then run `plan` and watch Terraform detect the drift. This is the "why IaC" demo.
7. **`import` and `moved`** — create a resource by hand and adopt it with an `import` block until `plan` shows no changes; then rename a resource and use a `moved` block so `plan` shows no destroy.
8. **Scan it** — `tfsec .` and fix what it flags.
9. **CI** — a GitHub Actions workflow running `fmt`, `validate`, `tflint`, `tfsec`, and `plan`, posting the plan as a PR comment.
10. **Bonus, and highly recommended for you:** rebuild step 5 in **AWS CDK with Python**. As a Python engineer this is your most natural entry point, and having done both makes the comparison answer genuinely yours.

**Deliverable for today:** a small public GitHub repo with your Terraform. If they ask about IaC next time, "I've been building this — here's the repo" is an unanswerable response.

---

## 6. Self-check

1. What problems does IaC solve? Name four.
2. Declarative vs imperative; mutable vs immutable infrastructure.
3. What is Terraform state, and why is it required?
4. Why must state be remote, locked, and encrypted?
5. What happens if two engineers apply simultaneously without a lock?
6. `count` vs `for_each` — describe the failure mode precisely.
7. How does Terraform build its dependency graph? When do you need `depends_on`?
8. Why split state into multiple backends?
9. How do you adopt an existing manually-created resource?
10. Terraform vs CloudFormation vs CDK vs Ansible — one line each.
11. How do you test and secure infrastructure code?
12. How do you handle secrets, given they end up in state?
13. You renamed a resource and `plan` wants to destroy and recreate your database. What do you add?

**Tomorrow: CI/CD and release strategies.**
