# Day 17 — Infrastructure as Code

> **The most explicit gap in your entire scorecard:** *"The candidate has experience with CI tools but we haven't covered the IaC tools/frameworks knowledge. The last part is missing... It seems closer to the novice level."*
>
> The interviewer added: *"I don't see any gap for filling that one from the interviewee"* — meaning they believe you can learn it. **They are expecting you to have closed this.** This is the one topic where "I don't know" was already recorded, so a strong answer next time is a visible, measurable improvement.
>
> **Today has more hands-on time than any other day in the program.** IaC is not learnable by reading.

**How to use this chapter.** Read §1 and §2.1 to §2.4, then do Labs 1 and 2 in §5. Read the rest of §2, then do Labs 3 to 5. All five run on your laptop, without an AWS account and without cost. The AWS words used here (queue, VPC, role) are explained in `week3_infra/02_aws.md`.

---

## 1. What IaC is and why it exists

### 1.1 The problem: a console click nobody remembers

It is Friday evening and a webhook can't reach your API. Someone opens the AWS console, adds a rule to a security group, and it works. Three months later you build a second environment. Webhooks fail there, and nobody knows why. Staging and production differ by one rule that exists in no document.

**Infrastructure as Code (IaC):** define infrastructure in version-controlled declarative files, apply them through automation, never click in a console.

**The problems it solves — lead with these, not with tool names:**

| Problem | How IaC fixes it |
|---|---|
| **Configuration drift** — prod and staging diverge through manual changes | State is declared; drift is detectable and correctable |
| **No audit trail** — who changed the security group, and why? | Git history, with a PR and a reviewer |
| **Unrepeatable environments** | `terraform apply` in a new region/account |
| **Tribal knowledge** — infra exists only in one person's head | The code *is* the documentation |
| **No review** — infrastructure changes bypass the rigour applied to app code | Plan output in the PR; peer review before apply |
| **Slow disaster recovery** | Rebuild from code instead of from memory |

⚠️ One limit: code rebuilds the *infrastructure*, not the *data*. A recreated database is empty. Backups are a separate job.

> 🎯 **The framing sentence:** "IaC is about applying software engineering discipline to infrastructure — version control, code review, testing, and CI/CD. The tool matters less than the practice. When every infrastructure change goes through a pull request with a visible plan diff, a whole class of production incidents becomes much less likely."

### 1.2 Declarative vs imperative

You want one queue called `payments`. In the **imperative** style you write the steps:

```bash
aws sqs create-queue --queue-name payments --attributes VisibilityTimeout=60
```

Next month you want a timeout of 120. The same command with a new value fails, because a queue with that name and other attributes exists. So your script must check whether the queue exists, compare, and call a different command to change it. You also need code for removing things.

In the **declarative** style you write the end state: "a queue named `payments` exists, with a timeout of 120". The tool compares it with reality and works out the steps: create, update, or nothing.

**Declarative** (Terraform, CloudFormation) — you describe the *desired end state*; the tool computes the diff and the actions. Running it twice changes nothing the second time: it is **idempotent**.
**Imperative** (bash, `aws` CLI, Ansible in parts) — you describe the *steps*. You must handle "already exists" yourself.

### 1.3 Mutable vs immutable infrastructure

**Mutable** means updating servers in place: log in, upgrade a package, edit a file. After a year, ten servers that started equal are ten different servers. **Immutable** means never changing a running server. You build a new image, start new instances from it and remove the old ones. Rollback is starting the previous image.

**Immutable is the modern default** — it's why containers exist, and why teams "bake" an **AMI** (Amazon Machine Image, the disk template of a virtual machine) instead of configuring machines after start. Databases are the exception. Their data must survive, so you change them in place, with care.

---

## 2. Terraform — learn this one properly

Terraform is the interview default: cloud-agnostic, largest ecosystem, and what most teams use. **OpenTofu** is its open-source fork, created after HashiCorp moved Terraform to the BSL (Business Source License) in 2023. That licence allows normal use but not building a competing product. OpenTofu's command is `tofu`; the language and workflow are the same, so everything below applies to both. The two add different new features over time. One example is that OpenTofu can encrypt the state file itself.

### 2.1 The four parts

```text
 your .tf files          state file                 cloud API
 "what I want"           "what I created last time" "what exists"
        \                     |                      /
         +--------->  terraform (core)  <-----------+
                              |
                         provider plugin
                  (knows how to call one API: aws, docker, ...)
```

- **Terraform core** reads files, builds a dependency graph and computes differences. It knows nothing about AWS.
- A **provider** is a plugin that translates resources into API calls. Providers are downloaded from a **registry**, an online catalogue.
- A **resource** is one thing to manage, such as a queue or a bucket.
- The **state** is Terraform's record of what it created.

### 2.2 A small complete configuration

Terraform reads all files ending in `.tf` in the current folder and treats them as one. The language is **HCL** (HashiCorp Configuration Language). This file creates a payment queue with a dead-letter queue:

```hcl
terraform {
  required_version = ">= 1.11"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region = "eu-central-2"
}

resource "aws_sqs_queue" "payments_dlq" {
  name                      = "payments-dlq"
  message_retention_seconds = 1209600
}

resource "aws_sqs_queue" "payments" {
  name                       = "payments"
  visibility_timeout_seconds = 60

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.payments_dlq.arn
    maxReceiveCount     = 5
  })
}

output "queue_url" {
  value = aws_sqs_queue.payments.url
}
```

Everything is a **block**: a type, optional labels in quotes, and a body with `name = value` arguments.

- `terraform { … }` configures Terraform itself. `required_version` refuses older versions. `required_providers` names the plugin and its version. `~> 6.0` means "6.0 or any later 6.x, but not 7".
- `provider "aws"` configures the plugin. There are no credentials here: it uses the same search order as boto3 (environment, configuration files, role).
- `resource "aws_sqs_queue" "payments_dlq"` has two labels. The first is the **type**, which the provider defines. The second is **your name** for it inside the code. Together they form the **address** `aws_sqs_queue.payments_dlq`. The real name in AWS is the `name` argument. Renaming the address and renaming the queue are different operations (§2.7).
- `1209600` is 14 days in seconds.
- `jsonencode({…})` turns an HCL object into a JSON string, because the SQS API expects this setting as JSON.
- `aws_sqs_queue.payments_dlq.arn` is a **reference**: "the ARN of that other resource". The ARN doesn't exist until the DLQ is created. So Terraform now knows that the DLQ comes first. You never write the order.
- `output` prints a value after the apply and makes it available to other tools.

### 2.3 The core loop

```bash
terraform init       # download providers and configure the backend
terraform fmt        # canonical formatting
terraform validate   # syntax and internal consistency
terraform plan       # ← the diff. THE MOST IMPORTANT COMMAND.
terraform apply      # make it so
terraform destroy    # tear it down
```

- `init` creates the folder `.terraform/` with the plugins (don't commit it) and the file `.terraform.lock.hcl` with the exact versions and checksums (do commit it, like `uv.lock`). Run it again after changing providers, modules or the backend.
- `validate` works without credentials. It finds a misspelled argument, not a wrong region.
- `plan` changes nothing. `plan -out=tfplan` saves the plan to a file.
- `apply` makes a new plan, shows it and asks for `yes`. `apply tfplan` executes exactly the saved plan without asking. If the state has changed since then, Terraform refuses with "Saved plan is stale".
- `destroy` removes everything in this state. It also shows a plan first.

> **Everything in Terraform revolves around `plan`.** It compares desired state (your `.tf` files) against recorded state (the state file) against real state (the provider API), and shows you the delta before anything changes. **`plan` output in a pull request is the core of the workflow** — a reviewer sees exactly what will change in production.

### 2.4 Plan output, read line by line

The first plan for the queue (illustrative; some attributes are left out):

```text
Terraform used the selected providers to generate the following execution plan.
Resource actions are indicated with the following symbols:
  + create

Terraform will perform the following actions:

  # aws_sqs_queue.payments will be created
  + resource "aws_sqs_queue" "payments" {
      + arn                        = (known after apply)
      + name                       = "payments"
      + redrive_policy             = (known after apply)
      + visibility_timeout_seconds = 60
    }

  # aws_sqs_queue.payments_dlq will be created
  + resource "aws_sqs_queue" "payments_dlq" {
      + arn                       = (known after apply)
      + message_retention_seconds = 1209600
      + name                      = "payments-dlq"
    }

Plan: 2 to add, 0 to change, 0 to destroy.

Changes to Outputs:
  + queue_url = (known after apply)
```

- The `#` line gives the address and the action in words.
- `(known after apply)` means that AWS decides the value. `redrive_policy` is unknown because it contains the DLQ's ARN.
- The last line is the summary. Read it first, then the details.

Now two changes to an existing queue. The first sets the timeout to 120:

```text
  # aws_sqs_queue.payments will be updated in-place
  ~ resource "aws_sqs_queue" "payments" {
        id                         = "https://sqs.eu-central-2.amazonaws.com/111122223333/payments"
        name                       = "payments"
      ~ visibility_timeout_seconds = 60 -> 120
    }

Plan: 0 to add, 1 to change, 0 to destroy.
```

The second changes the queue's real name:

```text
  # aws_sqs_queue.payments must be replaced
-/+ resource "aws_sqs_queue" "payments" {
      ~ name = "payments" -> "payments-v2" # forces replacement
    }

Plan: 1 to add, 0 to change, 1 to destroy.
```

AWS can't rename a queue. The provider knows that, so the plan is destroy and create. **All messages in the old queue would be lost.** The diff in the `.tf` file looked harmless; only the plan shows the danger.

| Symbol | Meaning | Reviewer's reaction |
|---|---|---|
| `+` | Create | Is it what the PR says? Cost? |
| `~` | Update in place | Usually safe; check for a restart |
| `-` | Destroy | Stop. Is it intended? Does it hold data? |
| `-/+` or `+/-` | Replace (destroy first, or create first) | Stop. Find the line `# forces replacement` |
| `<=` | Read a data source during apply | Fine |

**A review routine:** read the summary; search for "destroy" and "must be replaced"; for each, ask whether the resource holds data or serves traffic; compare the list of addresses with the PR description. Anything unexpected may be drift (§2.6).

### 2.5 State — the concept that gets asked most

**The state file maps your resources to real cloud resource IDs.** Terraform needs it to know that `aws_instance.web` corresponds to `i-0abc123`. It is a JSON file, here shortened:

```json
{
  "version": 4,
  "serial": 7,
  "lineage": "5f0c1c2e-…",
  "resources": [
    {
      "type": "aws_sqs_queue",
      "name": "payments",
      "instances": [
        { "attributes": { "name": "payments", "visibility_timeout_seconds": 60 } }
      ]
    }
  ]
}
```

`serial` increases with each change, and `lineage` identifies this state's history.

**Why isn't the cloud itself enough?** Three cases need memory:

| Your code | State | Cloud | Terraform's conclusion |
|---|---|---|---|
| Queue | – | – | New: create it |
| – | Queue | Queue | You deleted it from the code: destroy it |
| – | – | Queue | Not mine: ignore it |

Rows two and three look the same if you compare only code and cloud. Only the state separates "I created this and it should go" from "somebody else owns this". State also stores dependencies, for the right deletion order.

**Why it must be remote and locked.** By default, the state is a file `terraform.tfstate` in your folder. Your colleague doesn't have it, so their plan wants to create everything again. A **backend** is the place where the state lives. The usual one on AWS is an S3 bucket:

```hcl
terraform {
  backend "s3" {
    bucket       = "acme-tf-state"
    key          = "prod/network/terraform.tfstate"
    region       = "eu-central-2"
    encrypt      = true
    use_lockfile = true # ← state locking (S3-native: added in Terraform 1.10, GA in 1.11). Prevents concurrent applies.
  }
}
```

- `bucket` and `key` say where the file is. Each separate state has its own key.
- `encrypt` asks S3 for encryption at rest.
- `use_lockfile` turns on locking. **It is off by default.**

What goes wrong without a lock? The classic lost update:

```text
      Ana                                  Ben
t1    reads state, serial 7
t2                                         reads state, serial 7
t3    creates queue "refunds"
t4    writes serial 8 (with refunds)
t5                                         creates bucket "exports"
t6                                         writes serial 8 (with exports, without refunds)
```

The queue `refunds` exists in AWS, but the state has forgotten it. Ana's next plan wants to create it again and fails with "already exists", or creates a second one.

With `use_lockfile`, Terraform first creates an object `prod/network/terraform.tfstate.tflock`. It uses a **conditional write**: "create this only if it doesn't exist". S3 lets exactly one writer win. The other gets an error immediately:

```text
Error: Error acquiring the state lock

Lock Info:
  ID:        1f3c…
  Path:      acme-tf-state/prod/network/terraform.tfstate
  Operation: OperationTypeApply
  Who:       ana@laptop
  Created:   2026-12-22 09:14:03 UTC
```

After the operation, Terraform deletes the lock object. `-lock-timeout=60s` waits instead of failing at once, which is useful in CI. If a laptop dies during an apply, the lock stays. Check with the person under `Who`, then run `terraform force-unlock <ID>`. Never use it to get past a running apply.

**The four things to say about state:**

1. **Never commit it to Git.** It contains resource IDs and often **plaintext secrets** — database passwords land in state even if you never wrote them in a `.tf` file (§2.9).
2. **Remote backend** so the team shares one state and CI can use it.
3. **Locking** so two simultaneous applies can't lose each other's changes — S3-native lock files (`use_lockfile`) on current Terraform. Older setups used a DynamoDB table (`dynamodb_table`, now deprecated, to be removed in a future minor version). HCP Terraform (HashiCorp's hosted service, formerly Terraform Cloud) and the `pg` backend lock too.
4. **Split state by blast radius.** The **blast radius** is what one mistake can break. One monolithic state means every change plans the entire estate and one mistake can destroy everything. Separate networking / data / application.

How does the application state learn the VPC ID from the network state? Three ways:

- A **data source** asks AWS: `data "aws_vpc" "main" { tags = { Name = "prod" } }`, then `data.aws_vpc.main.id`. A `data` block reads something and never manages it.
- `terraform_remote_state` reads the *outputs* of another state. The reader needs access to that whole state file, including its secrets.
- The network code writes the ID to Parameter Store and the application reads it there. This is the loosest coupling.

**Who creates the state bucket?** Terraform can't store state in a bucket that doesn't exist. Create it once by hand and write the commands in the README. Turn on versioning, so that you can restore an earlier state after an accident:

```bash
aws s3api create-bucket --bucket acme-tf-state --region eu-central-2 \
  --create-bucket-configuration LocationConstraint=eu-central-2
aws s3api put-bucket-versioning --bucket acme-tf-state \
  --versioning-configuration Status=Enabled
```

When you add a backend to a project that has local state, run `terraform init -migrate-state`. It copies the local file to the new place.

### 2.6 Drift: reality changed without the code

**Drift** is a difference between the state and the real resource that Terraform didn't cause. Someone raises the queue's timeout to 300 in the console during an incident. At the next `plan`, Terraform first **refreshes**: it reads the real attributes of every resource in the state. Then:

```text
  ~ visibility_timeout_seconds = 300 -> 60
```

Read the arrow with care: 300 is *reality*, 60 is *your code*. Applying would undo the incident fix. Decide:

- The manual change was wrong: apply, and Terraform restores the code's value.
- The manual change was right: put 300 in the code, and the plan becomes empty.
- Something else legitimately owns the value (for example, autoscaling changes a task count): tell Terraform with `ignore_changes` (§2.8).

To see drift without mixing it with code changes, use `terraform plan -refresh-only`. To find drift before it surprises you, run a scheduled plan in CI with `-detailed-exitcode`: exit code 0 means no changes, 1 an error, 2 changes present. Alert on 2.

Drift detection has a limit. Terraform sees only what is in its state. A bucket created by hand is invisible to it. The real prevention is access: people get read-only rights in production, and only the pipeline may write.

### 2.7 Refactoring and recovery

You rename `aws_sqs_queue.payments` to `aws_sqs_queue.card_payments` in the code, only to make it clearer. For Terraform, the old address disappeared and a new one appeared. The plan says: destroy the queue, create a queue. For a database, that is a disaster.

A **`moved`** block tells it that both addresses are the same object:

```hcl
moved {
  from = aws_sqs_queue.payments
  to   = aws_sqs_queue.card_payments
}
```

```text
  # aws_sqs_queue.payments has moved to aws_sqs_queue.card_payments

Plan: 0 to add, 0 to change, 0 to destroy.
```

**Prefer the declarative blocks** (they're reviewed in the PR and planned like any other change):

| Need | Modern way (in code) | Old way (CLI, edits state directly) |
|---|---|---|
| Rename / move a resource into a module without destroying it | `moved` with `from` and `to` (1.1+) | `terraform state mv` |
| Adopt a resource someone created by hand | `import` with `to` and `id` (1.5+), then `plan` | `terraform import` |
| Stop managing a resource without destroying it | `removed` with `lifecycle { destroy = false }` (1.7+) | `terraform state rm` |
| See drift without changing anything | `terraform plan -refresh-only` | `terraform refresh` (deprecated) |

Adopting a bucket that someone made in the console:

```hcl
import {
  to = aws_s3_bucket.logs
  id = "my-logs-bucket"
}

resource "aws_s3_bucket" "logs" {
  bucket = "my-logs-bucket"
}
```

The `id` format is different for each resource type, and the provider's page for that type shows it. After writing this, run `plan`. If it shows changes, your code doesn't describe the real bucket yet. Adjust the code until the plan says `1 to import, 0 to add, 0 to change, 0 to destroy`, then apply. For many resources, `terraform plan -generate-config-out=generated.tf` writes a first version of the resource block for you. The `import` block can be deleted afterwards.

**State file lost?** Restore an older version from the versioned bucket. Without a backup, you must import every resource. Nothing in AWS is deleted when the state is lost. Terraform has only forgotten what it owns.

### 2.8 A realistic module

A **module** is a folder of `.tf` files with inputs (variables) and outputs, like a function with parameters and return values. The folder where you run Terraform is the **root module**. This one creates a bucket and some servers:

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
  required_version = ">= 1.11"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" } # ← pin providers (and commit .terraform.lock.hcl)
  }
}

data "aws_caller_identity" "current" {}

data "aws_ami" "al2023" {
  most_recent = true
  owners      = ["amazon"]
  filter {
    name   = "name"
    values = ["al2023-ami-2023.*-x86_64"]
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
  bucket = "${var.environment}-payments-artifacts-${data.aws_caller_identity.current.account_id}"
  tags   = local.common_tags
}

resource "aws_s3_bucket_versioning" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id # ← implicit dependency via reference
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_instance" "app" {
  count         = var.instance_count
  ami           = data.aws_ami.al2023.id
  instance_type = var.environment == "prod" ? "t3.large" : "t3.micro"
  tags          = merge(local.common_tags, { Name = "app-${count.index}" })

  lifecycle {
    create_before_destroy = true  # start the new one before removing the old one
    ignore_changes        = [ami] # don't replace servers on every new AMI release
  }
}

# ---- outputs.tf ----
output "bucket_arn" {
  value = aws_s3_bucket.artifacts.arn
}
```

The pieces that are new:

- A **variable** is an input. Give it with `-var environment=dev`, a file `dev.tfvars` and `-var-file=dev.tfvars`, or the environment variable `TF_VAR_environment`. Without a default and without a value, Terraform asks. `validation` stops a wrong value before anything happens.
- A **local** is a named expression, used here so that every resource gets the same tags.
- `"${…}"` inserts a value into a string. The account ID is in the bucket name because bucket names are unique across all AWS customers. `dev-payments-artifacts` alone may already be taken by someone.
- `condition ? a : b` is the if-expression. `merge` combines two maps.
- `data "aws_ami"` finds the newest Amazon Linux 2023 image.

**Concepts every line demonstrates:**

- **Implicit dependencies** — referencing `aws_s3_bucket.artifacts.id` builds the dependency graph automatically. Terraform creates in graph order, runs independent resources in parallel (10 at a time by default) and destroys in reverse order. `depends_on` is only for hidden dependencies, where one resource needs another but uses none of its values. Example: a server that reads from S3 at start-up needs its role's *policy* to be attached first, yet it refers only to the role. **This is a favourite question.**
- **`lifecycle`** — `create_before_destroy` changes the order of a replacement. It is necessary for zero downtime, but not sufficient, because the new server must also be healthy and in the load balancer first. `prevent_destroy = true` makes any plan that would destroy the resource fail; use it on databases. It doesn't help if you delete the whole block, because the setting disappears with it. So also turn on the database's own deletion protection. `ignore_changes` leaves an attribute alone.
- **Provider pinning** — unpinned providers make builds non-reproducible.

**`count` vs `for_each`.** `count = 3` creates `queue[0]`, `queue[1]`, `queue[2]`. The address contains a *position*. Take a list and remove the middle element:

```text
count over a list                       for_each over a set
before          after                   before                       after
[0] cards       [0] cards               ["cards"]                    ["cards"]
[1] refunds     [1] payouts  changed!   ["refunds"]                  (destroyed)
[2] payouts     (destroyed)             ["payouts"]                  ["payouts"]
```

With `count`, everything after the removed element moves up by one. Position 1 was `refunds` and is now `payouts`, so Terraform replaces it, and it destroys position 2. The `payouts` queue, which nobody wanted to touch, is destroyed and created again. With `for_each`, the address contains the *key*, and only `refunds` goes away:

```hcl
resource "aws_sqs_queue" "worker" {
  for_each = toset(["cards", "refunds", "payouts"])
  name     = "worker-${each.key}"
}
```

`toset` converts the list into a set, because `for_each` accepts a set of strings or a map. `each.key` is the current key. **Prefer `for_each`** for named things. `count` is fine for identical copies and for the on/off switch `count = var.enabled ? 1 : 0`. This is the single most valuable Terraform gotcha to know.

**Using modules.** Call your own folder, or a public one from the registry:

```hcl
module "storage" {
  source      = "./modules/storage"
  environment = "dev"
}

output "artifacts_arn" {
  value = module.storage.bucket_arn
}
```

Use the public registry for standard things (`terraform-aws-modules/vpc/aws`) rather than writing your own VPC, and pin its version. Write a module when the same group of resources appears a second or third time. A module that only wraps one resource adds work and no value.

**Workspaces vs directories.** Dev and prod need separate states. A **workspace** is a second state for the *same* folder (`terraform workspace select prod`). The danger is that nothing in the folder shows which one is active, so an apply for dev can hit prod. **Most teams prefer separate directories per environment**, each with its own backend key and usually its own AWS account, and both calling the same modules:

```text
infra/
  modules/payments/       main.tf variables.tf outputs.tf
  envs/dev/main.tf        module "payments" { source = "../../modules/payments" … }
  envs/prod/main.tf       same module, larger sizes, other backend key
```

### 2.9 Secrets: what lands in the state

You never want `password = "hunter2"` in a `.tf` file. But moving it elsewhere is only half of the answer, because **Terraform stores every attribute it handles in the state, in plaintext**.

| Approach | In Git? | In state? |
|---|---|---|
| Written in the `.tf` file | Yes ❌ | Yes ❌ |
| `variable` with `sensitive = true` | No | Yes ❌ (only hidden in the terminal output) |
| Read with a data source from Secrets Manager | No | Yes ❌ (data source results are stored too) |
| Generated with the `random_password` resource | No | Yes ❌ |
| **Ephemeral** value passed to a **write-only** argument (Terraform 1.11+) | No | No ✅ |
| AWS creates and rotates it; Terraform knows only the ARN | No | No ✅ |

The last row is the best where it exists. For RDS it is one argument:

```hcl
resource "aws_db_instance" "main" {
  identifier                  = "payments"
  engine                      = "postgres"
  instance_class              = "db.t4g.micro"
  allocated_storage           = 20
  username                    = "app_admin"
  manage_master_user_password = true
  deletion_protection         = true
}
```

RDS generates the password and stores it in Secrets Manager. The application gets the secret's ARN as configuration and reads the value at run time with its role.

An **ephemeral** value exists only during one run. A **write-only** argument (its name ends in `_wo`, such as `password_wo`) is sent to the API and never saved. Together they cover resources that have no "managed" option.

Even so, protect the state as if it held secrets: encryption, access only for the pipeline and a few people, and versioning.

### 2.10 Testing, policy and CI

From cheap to expensive:

| Tool | What it finds | Needs an account? |
|---|---|---|
| `terraform fmt -check`, `terraform validate` | Format, wrong argument names and types | No |
| **`tflint`** | Provider mistakes, such as an instance type that doesn't exist; unused variables | No |
| **`trivy config`** or **`checkov`** | Security problems: public buckets, unencrypted volumes, open port 22. (`trivy` replaces the older `tfsec`, which no longer gets new checks) | No |
| **OPA** or **Sentinel** | Your organisation's rules on the plan, called policy-as-code: "no resource without a CostCenter tag" | Uses the plan |
| `terraform test` | Assertions on a module, on a plan or on really created resources | Depends |
| **Terratest** | Go code that creates real infrastructure, checks it and destroys it | Yes |

**`terraform plan` in CI, `apply` gated on approval.** A workflow for GitHub Actions:

```yaml
name: infra
on:
  pull_request:
    paths: ["infra/**"]

permissions:
  contents: read
  id-token: write        # allows OIDC login to AWS
  pull-requests: write   # allows the comment

jobs:
  plan:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: infra/envs/prod
    steps:
      - uses: actions/checkout@v7
      - uses: hashicorp/setup-terraform@v4
      - uses: aws-actions/configure-aws-credentials@v6
        with:
          role-to-assume: arn:aws:iam::111122223333:role/infra-plan
          aws-region: eu-central-2
      - run: terraform fmt -check -recursive
      - run: terraform init -input=false
      - run: terraform validate
      - run: terraform plan -input=false -lock-timeout=60s -out=tfplan
      - run: terraform show -no-color tfplan > plan.txt
      - run: gh pr comment "$PR" --body-file plan.txt
        env:
          GH_TOKEN: ${{ github.token }}
          PR: ${{ github.event.pull_request.number }}
```

- `id-token: write` lets the job ask GitHub for a signed token. AWS exchanges it for temporary credentials of the role `infra-plan`. So no AWS key is stored in GitHub. The role's trust policy must name your repository.
- `infra-plan` should be read-only, plus write access to the lock object. Code in a pull request can run anything during `plan`, so this role must not be able to change production.
- `-input=false` makes Terraform fail instead of waiting for an answer nobody can type.
- The last step posts the plan as a comment. Check first that your plans contain no secrets.
- For real use, pin each action to a full commit hash, because a tag can be moved to other code (`tooling/12_git_github_actions.md` §3).

The apply is a second workflow. It runs after the merge to `main`, uses a stronger role, and waits for a human through a GitHub **environment** with required reviewers. It makes a new plan first, because the world may have changed since the PR was opened. If the apply fails halfway, there is **no automatic rollback**: resources already created stay, and the state records them. Fix the cause and apply again, or revert the commit and apply.

### 2.11 The section in one minute

You declare the end state in HCL; providers translate it to API calls; `plan` compares code, state and reality; `apply` executes. State maps addresses to real IDs. Keep it remote, versioned, encrypted, locked (`use_lockfile` on S3) and split by blast radius. In a plan, look for "destroy" and "forces replacement". Drift appears as a change you didn't write; fix the code or let the apply fix reality. `moved` prevents destroy on rename; `import` adopts. `for_each` instead of `count` for named things. References create the order; `depends_on` is for hidden dependencies. Data sources and `sensitive` don't keep secrets out of state; managed secrets and write-only arguments do. Plan in the PR, apply after approval.

---

## 3. The alternatives — one paragraph each

### 3.1 CloudFormation and SAM

**CloudFormation** — AWS-native. You upload a YAML or JSON **template**, and AWS creates a **stack**: the resources that belong together. There is no state file to manage, because AWS holds it. On failure it rolls back automatically to the previous version. A **change set** is the equivalent of a plan. **StackSets** deploy one template to many accounts. The downsides: it is AWS-only, verbose, and a rollback can itself get stuck (`UPDATE_ROLLBACK_FAILED`) and need manual repair.

**SAM** (Serverless Application Model) is a shorter syntax for serverless resources that expands to CloudFormation. **Check how the Lambda functions at Bold are deployed.** If there is a `template.yaml` with `Transform: AWS::Serverless-…`, it is SAM, and you've already used IaC. *Say so*, because it converts "novice" into "I've used the AWS-native one."

```yaml
AWSTemplateFormatVersion: "2010-09-09"
Transform: AWS::Serverless-2016-10-31
Resources:
  PaymentsQueue:
    Type: AWS::SQS::Queue
    Properties:
      VisibilityTimeout: 180
  RecordPayment:
    Type: AWS::Serverless::Function
    Properties:
      Runtime: python3.13
      Handler: handler.handler
      CodeUri: src/
      Timeout: 30
      Events:
        FromQueue:
          Type: SQS
          Properties:
            Queue: !GetAtt PaymentsQueue.Arn
            FunctionResponseTypes: [ReportBatchItemFailures]
```

`Transform` tells CloudFormation to expand the SAM syntax. `!GetAtt PaymentsQueue.Arn` is a reference, like `aws_sqs_queue.payments.arn` in Terraform. From this one function, SAM also creates an execution role and the **event source mapping**, the link by which Lambda polls the queue. `sam build` packages the code, and `sam deploy` creates a change set and executes it.

### 3.2 AWS CDK

**AWS CDK** (Cloud Development Kit) — write infrastructure in TypeScript/Python; it **synthesises CloudFormation**. That means your program runs, produces a template, and CloudFormation deploys it.

```python
from aws_cdk import App, Duration, Stack
from aws_cdk import aws_sqs as sqs
from constructs import Construct


class PaymentsStack(Stack):
    def __init__(self, scope: Construct, construct_id: str) -> None:
        super().__init__(scope, construct_id)
        dlq = sqs.Queue(self, "PaymentsDlq", retention_period=Duration.days(14))
        sqs.Queue(
            self,
            "Payments",
            visibility_timeout=Duration.seconds(60),
            dead_letter_queue=sqs.DeadLetterQueue(queue=dlq, max_receive_count=5),
        )


app = App(outdir="cdk.out")
PaymentsStack(app, "payments-dev")
app.synth()
```

A **construct** is a reusable class for one or more resources. You get real loops, conditionals, classes, and unit tests. It is great for developers, but the abstraction can hide what is generated: one line can create a dozen resources. So review the synthesised template or `cdk diff`, not only the Python. **Given you're a Python engineer, CDK is your most credible entry point** and a good thing to have built something in.

### 3.3 The others

**Pulumi** — like CDK in that you use a programming language, but multi-cloud and with its own engine and state model.

**Ansible** — configuration management rather than provisioning. It connects over SSH without an agent on the server and runs a list of tasks in order; most tasks are idempotent. Different job: Terraform *creates* the server, Ansible *configures* it. Being able to draw that distinction is worth points.

**Helm / Kustomize** — Kubernetes manifests. Helm fills templates and installs them as versioned packages. Kustomize patches plain YAML per environment.

**Packer** — bakes machine images. The immutable-infrastructure companion to Terraform: Packer builds the AMI, Terraform starts instances from it.

### 3.4 How to choose

| Situation | Choice | Reason |
|---|---|---|
| Several clouds, or also GitHub, Cloudflare, Datadog as code | Terraform / OpenTofu | One tool, providers for all of them |
| AWS only, mostly Lambda | SAM or CDK | Short syntax, no state to operate, automatic rollback |
| AWS only, developers own the infrastructure | CDK | Same language as the application |
| Licence or state encryption matters | OpenTofu | Open source; built-in state encryption |
| The company already uses one | That one | Consistency is worth more than features |

---

## 4. 🎯 The interview answers

**Q: "What's your experience with Infrastructure as Code?"**

**Be honest — they already know.** Then show the trajectory:

> "It's the area I've had least hands-on ownership of, and I've deliberately worked on it recently. Where I have real experience is the AWS-native side — the serverless deployments at Bold go out through ____ *(SAM, which is CloudFormation underneath?)*, so I've worked with template definitions for ____ *(Lambda functions, IAM roles, event source mappings)*, and dealt with ____ *(a failed deployment or rollback, if you had one)*.
>
> What I've been building up is Terraform. I've worked through labs with remote state, locking, drift, and import, and I've planned a VPC with an RDS instance. I've hit the practical issues — the `count` versus `for_each` re-indexing trap, a rename that wanted to destroy a password — and I know why teams split state by blast radius and run `plan` in CI, so the diff is visible in the pull request before anyone approves.
>
> What I care about conceptually is the practice more than the tool: infrastructure changes should go through the same review as application code, and the `plan` output is what makes that review meaningful."

⚠️ **Say only the parts that are true on the day.** Fill the blanks from your own work, or leave the sentence out. The second paragraph becomes true by doing Labs 1 to 6 in §5. If you also did the optional part of Lab 6 on a real account, upgrade it: "I've provisioned a VPC, an ECS service and RDS, with state in S3 and S3-native locking." If you mention a rollback, the next question will be "tell me about it".

**Why this answer works:** it admits the gap without apologising, converts adjacent experience into evidence, names specific real problems (which you only hit by doing), and lands on principle. That's a 3/4 answer from a standing start.

**Follow-ups:**

| Question | Answer |
|---|---|
| **Why is state necessary?** | It maps your declared resources to real cloud IDs. Without it Terraform can't tell "create new" from "update existing", or "I should delete this" from "this isn't mine". |
| **Why is state sensitive?** | It stores resource attributes in plaintext — including secrets like RDS passwords. Encrypt at rest, restrict access, never commit it. |
| **Two people apply at once?** | A lost update: the last writer overwrites the state and the other person's resources are forgotten. State locking prevents that — the second apply fails fast ("Error acquiring the state lock") instead of interleaving. |
| **`count` vs `for_each`?** | `count` is index-keyed; removing a middle item re-indexes and replaces everything after it. `for_each` is string-keyed and stable. Default to `for_each`. |
| **How do you test infrastructure?** | `validate` and `tflint` for correctness, `trivy config` or `checkov` for security, `plan` reviewed in the PR, `terraform test` or Terratest for integration, and policy-as-code with OPA for organisational rules. |
| **Terraform vs CloudFormation?** | Terraform is multi-cloud with a better module ecosystem, at the cost of managing state yourself and no automatic rollback. CloudFormation is AWS-managed state with automatic rollback and native integration, but is AWS-only and more verbose. If I'm all-in on AWS and want CDK's programming model, CloudFormation underneath is fine; otherwise Terraform. |
| **Terraform vs Ansible?** | Different layers. Terraform provisions infrastructure declaratively; Ansible configures machines. With immutable infrastructure you increasingly bake images with Packer instead of configuring at runtime, which shrinks Ansible's role. |
| **How do you handle secrets in IaC?** | Never in the code, and I remember that data sources and `sensitive` variables still end up in state. So I let AWS manage the password (`manage_master_user_password`) or use write-only arguments, pass only the ARN to the application, and still treat the state as secret. |
| **An apply failed halfway. Now what?** | There is no rollback. What was created is in the state. I read the error, fix the cause and plan again; the plan shows only what is missing. |

---

## 5. Today's lab — **do this, don't read it**

**This is the day where hands-on is non-negotiable.** Budget 3 of your 4 hours here.

The day's goals, and the lab that covers each:

1. **Hello world**: run `init`/`plan`/`apply`/`destroy` and **read the plan output line by line** — Lab 1.
2. **Variables and outputs**, a validation block — Lab 1.
3. **`for_each` vs `count`** — Lab 2. *This is the exercise that will stick.*
4. **State, secrets in state, and the lock** — Lab 3.
5. **`moved`** — Lab 3. **Drift** and a security scan — Lab 4.
6. **Remote state and `import`** — Lab 5 (needs Docker).
7. **A real stack**: VPC, security groups that reference each other, RDS — Lab 6 (plan only, free).
8. **CI** — take the workflow from §2.10 into your repository.
9. **Bonus, and highly recommended for you:** the queue in **AWS CDK with Python** — Lab 7.

> **No AWS account, or worried about cost?** None of these labs needs one. Practice project P3.3 (`practice/U03_infrastructure.md`) continues with the Docker provider. LocalStack, a well-known AWS imitation, needs a registered account and an access token since March 2026, so Lab 4 uses `moto` instead.

**Setup on macOS.** Choose one of the two:

```bash
brew install opentofu tflint trivy                                   # command: tofu
brew tap hashicorp/tap && brew install hashicorp/tap/terraform       # command: terraform
```

The commands below say `terraform`. With OpenTofu, run `alias terraform=tofu` once per terminal; messages then say "OpenTofu". Check with `terraform version`; you need 1.11 or later. Use a new empty folder for each lab. The outputs below are the expected ones, with IDs and some lines left out.

### Lab 1. The loop, on a file instead of a cloud

The `local` provider manages files on your disk. The mechanics are the same as for AWS, and every result is visible. Save as `main.tf`:

```hcl
terraform {
  required_providers {
    local = {
      source  = "hashicorp/local"
      version = "~> 2.5"
    }
  }
}

variable "environment" {
  type    = string
  default = "dev"
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "environment must be dev, staging, or prod."
  }
}

resource "local_file" "config" {
  filename = "${path.module}/out/${var.environment}.json"
  content  = jsonencode({ environment = var.environment, queue = "payments" })
}

output "config_path" {
  value = local_file.config.filename
}
```

`path.module` is the folder of this file.

**Step 1.** `terraform init` downloads the provider. It ends with "Terraform has been successfully initialized!".

**Step 2.** `terraform plan` shows `# local_file.config will be created` and `Plan: 1 to add, 0 to change, 0 to destroy.` Find one attribute that is `(known after apply)`.

**Step 3.** `terraform apply`, then type `yes`:

```text
Apply complete! Resources: 1 added, 0 changed, 0 destroyed.

Outputs:

config_path = "./out/dev.json"
```

**Step 4.** `cat out/dev.json` prints `{"environment":"dev","queue":"payments"}`.

**Step 5.** `terraform plan` again prints "No changes." This is idempotence.

**Step 6.** `terraform plan -var environment=test` fails with "Invalid value for variable" and your message.

**Step 7.** `terraform plan -var environment=staging`. Predict first. The result:

```text
  # local_file.config must be replaced
Plan: 1 to add, 0 to change, 1 to destroy.
```

**Step 8.** Clean up with `terraform destroy`.

**What to conclude.** Step 7 is the important one. You wanted a second environment and Terraform wants to destroy the first, because one state holds one version of `local_file.config`. That is why each environment needs its own state.

### Lab 2. `count` vs `for_each`

```hcl
terraform {
  required_providers {
    local = {
      source  = "hashicorp/local"
      version = "~> 2.5"
    }
  }
}

variable "queues" {
  type    = list(string)
  default = ["cards", "refunds", "payouts"]
}

resource "local_file" "queue" {
  count    = length(var.queues)
  filename = "${path.module}/out/${var.queues[count.index]}.txt"
  content  = "queue ${var.queues[count.index]}"
}
```

**Step 1.** `terraform init && terraform apply -auto-approve`. The option skips the question; use it only in labs.

**Step 2.** Plan without the middle element. Only plan, don't apply:

```bash
terraform plan -var 'queues=["cards","payouts"]'
```

```text
  # local_file.queue[1] must be replaced
  # local_file.queue[2] will be destroyed
  # (because index [2] is out of range for count)
Plan: 1 to add, 0 to change, 2 to destroy.
```

**Step 3.** `terraform destroy -auto-approve`. Then change the resource:

```hcl
resource "local_file" "queue" {
  for_each = toset(var.queues)
  filename = "${path.module}/out/${each.key}.txt"
  content  = "queue ${each.key}"
}
```

**Step 4.** Apply, and run the same plan as in step 2:

```text
  # local_file.queue["refunds"] will be destroyed
  # (because key ["refunds"] is not in for_each map)
Plan: 0 to add, 0 to change, 1 to destroy.
```

**Step 5.** `terraform destroy -auto-approve`.

**What to conclude.** You removed `refunds`. With `count`, `payouts` would have been destroyed and created again. Imagine three databases.

**Why not apply step 2?** `queue[1]` creates `payouts.txt` while `queue[2]` deletes `payouts.txt`, and nothing orders the two. The file may be missing at the end. The same collision happens with real queues that have fixed names.

### Lab 3. Inside the state: secrets, the lock, a lost file, a rename

```hcl
terraform {
  required_providers {
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

variable "release" {
  type    = string
  default = "1"
}

resource "random_password" "db" {
  length = 20
}

resource "terraform_data" "deploy" {
  triggers_replace = var.release

  provisioner "local-exec" {
    command = "sleep 30"
  }
}

output "db_password" {
  value     = random_password.db.result
  sensitive = true
}
```

`terraform_data` is a built-in resource without a real object behind it. It is replaced whenever `triggers_replace` changes. A **provisioner** runs a command at creation. Here it only makes the apply slow. In real projects provisioners are a last resort, because Terraform can't plan what a script does.

**Step 1. Secret.** `terraform init && terraform apply -auto-approve` takes 30 seconds and prints `db_password = <sensitive>`. Now look into the file: `grep '"result"' terraform.tfstate`. The password is there in plaintext.

**Step 2. Lock.** In terminal 1 run `terraform apply -auto-approve -var release=2`. Within 30 seconds, run `terraform plan` in terminal 2, in the same folder:

```text
Error: Error acquiring the state lock

Lock Info:
  Operation: OperationTypeApply
  Who:       you@your-laptop
```

Even local state is locked, but only on this machine. After terminal 1 finishes, the plan works.

**Step 3. Lost state.** Run `mv terraform.tfstate lost.json` and `terraform plan -var release=2`. The result is `Plan: 2 to add`. Terraform has forgotten everything. Undo with `mv lost.json terraform.tfstate`.

**Step 4. Rename.** In the code, change `random_password.db` to `random_password.database`, both in the resource and in the output. `terraform plan -var release=2` says `1 to add, 0 to change, 1 to destroy`. In production, your database password would change because of a cosmetic rename. Add this and plan again:

```hcl
moved {
  from = random_password.db
  to   = random_password.database
}
```

The result is `Plan: 0 to add, 0 to change, 0 to destroy.`

**Step 5.** `terraform destroy -auto-approve`, then delete the folder, because old state files contain the password.

**If step 2 shows no error,** terminal 1 had already finished. Increase the sleep to 60.

### Lab 4. The AWS provider and drift, without AWS

`moto` can run as a local web server that imitates AWS APIs in memory. Start it in terminal 1 and leave it running:

```bash
uvx --from 'moto[server]' moto_server -p 5555
```

`uvx` runs a Python tool without installing it permanently. The server prints "Running on http://127.0.0.1:5555".

In a new folder, save the configuration of §2.2 as `main.tf`, but replace the `provider` block with this one:

```hcl
provider "aws" {
  region                      = "eu-central-2"
  access_key                  = "testing"
  secret_key                  = "testing"
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = true

  endpoints {
    sqs = "http://localhost:5555"
  }
}
```

The three `skip_` options turn off checks that need the real AWS. `endpoints` sends SQS calls to your server. The keys are fake on purpose.

**Step 1.** `terraform init`, `terraform validate`, `terraform plan`. Compare the plan with §2.4. The real one has more attributes.

**Step 2.** `terraform apply`. The queues are created in order, the DLQ first. Each can take about half a minute, because the provider waits until SQS reports stable settings.

**Step 3. Create drift.** Save as `drift.py` and run it with `uv run --with boto3 python drift.py`:

```python
import boto3

sqs = boto3.client(
    "sqs",
    region_name="eu-central-2",
    endpoint_url="http://localhost:5555",
    aws_access_key_id="testing",
    aws_secret_access_key="testing",
)
url = sqs.get_queue_url(QueueName="payments")["QueueUrl"]
sqs.set_queue_attributes(QueueUrl=url, Attributes={"VisibilityTimeout": "300"})
print("changed by hand")
```

**Step 4.** `terraform plan` now shows `~ visibility_timeout_seconds = 300 -> 60` and `1 to change`. You wrote no code; reality changed. Run `terraform apply` to restore the declared value.

**Step 5. Forced replacement.** Change the queue's `name` to `payments-v2` and plan. Find `# forces replacement`. Don't apply; change it back.

**Step 6. Scan.** Run `trivy config .` and `tflint`. Trivy reports findings with a severity and an explanation; queue encryption is a likely one. SQS already encrypts with its own key by default, so decide whether you need a customer-managed key. The skill is to fix a finding or to write down why you accept it.

**Step 7.** `terraform destroy`, then stop the server with Ctrl-C.

**If it doesn't work:** "connection refused" means the server isn't running or the port differs. An error about credentials means a `skip_` line is missing. If a call returns "not implemented", moto doesn't imitate it; it covers much of AWS, not all. If you restart the server, its memory is empty, so delete `terraform.tfstate` as well.

### Lab 5. Remote state in PostgreSQL, and adopting a resource

This lab uses Docker. The `pg` backend stores state in PostgreSQL and locks with advisory locks (locks on a number that the application chooses).

**Step 1.** Start a database for the state, and create a volume "by hand" that Terraform doesn't know:

```bash
docker run -d --name tf-state -e POSTGRES_PASSWORD=lab -e POSTGRES_DB=tfstate -p 5433:5432 postgres:18
docker volume create legacy-data
export PG_CONN_STR='postgres://postgres:lab@localhost:5433/tfstate?sslmode=disable'
export DOCKER_HOST="$(docker context inspect --format '{{.Endpoints.docker.Host}}')"
```

The backend reads `PG_CONN_STR`, so the password isn't in the code. `DOCKER_HOST` tells the provider where Docker listens; the command asks Docker itself.

**Step 2.** Save as `main.tf`:

```hcl
terraform {
  required_providers {
    docker = {
      source  = "registry.opentofu.org/kreuzwerker/docker"
      version = "~> 4.5"
    }
  }
  backend "pg" {}
}

provider "docker" {}

import {
  to = docker_volume.data
  id = "legacy-data"
}

resource "docker_volume" "data" {
  name = "legacy-data"
}

resource "docker_image" "web" {
  name = "nginx:alpine"
}

resource "docker_container" "web" {
  name  = "tf-web"
  image = docker_image.web.image_id
  ports {
    internal = 80
    external = 8081
  }
}
```

The provider's address starts with `registry.opentofu.org` because versions from 3.7 on are signed with a new key that HashiCorp's registry doesn't have, so an installation from there fails the signature check.

**Step 3.** `terraform init && terraform plan`. Expect `docker_volume.data will be imported` and `Plan: 1 to import, 2 to add, 0 to change, 0 to destroy.`

**Step 4.** `terraform apply`, then `curl -s localhost:8081 | head -4` prints the start of the nginx page. There is no `terraform.tfstate` file in the folder. The state is in the database:

```bash
docker exec tf-state psql -U postgres -d tfstate -c 'SELECT name FROM terraform_remote_state.states;'
```

It prints one row, `default`, the name of the default workspace.

**Step 5. Drift.** `docker rm -f tf-web`, then `terraform plan`: `1 to add`. Apply brings the container back.

**Step 6.** Clean up: `terraform destroy` (this now deletes `legacy-data` too, because Terraform owns it), then `docker rm -f tf-state`.

**If it doesn't work:** "connection refused" in `init` usually means PostgreSQL is still starting; wait five seconds. "Cannot connect to the Docker daemon" means `DOCKER_HOST` is empty in this terminal.

### Lab 6. Read the plan of a real stack

Plan only. A plan for new resources needs no real account, so this is free. In a new folder, use the `terraform` block from §2.2 and the `provider` block from Lab 4 without its `endpoints` part. Then add:

```hcl
module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 6.0"

  name             = "payments-dev"
  cidr             = "10.0.0.0/16"
  azs              = ["eu-central-2a", "eu-central-2b"]
  public_subnets   = ["10.0.0.0/24", "10.0.1.0/24"]
  private_subnets  = ["10.0.10.0/24", "10.0.11.0/24"]
  database_subnets = ["10.0.20.0/24", "10.0.21.0/24"]

  enable_nat_gateway = true
  single_nat_gateway = true
}

resource "aws_security_group" "api" {
  name   = "api"
  vpc_id = module.vpc.vpc_id
}

resource "aws_security_group" "db" {
  name   = "db"
  vpc_id = module.vpc.vpc_id
}

resource "aws_vpc_security_group_ingress_rule" "db_from_api" {
  security_group_id            = aws_security_group.db.id
  referenced_security_group_id = aws_security_group.api.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}

resource "aws_db_instance" "main" {
  identifier                  = "payments-dev"
  engine                      = "postgres"
  instance_class              = "db.t4g.micro"
  allocated_storage           = 20
  username                    = "app_admin"
  manage_master_user_password = true
  db_subnet_group_name        = module.vpc.database_subnet_group_name
  vpc_security_group_ids      = [aws_security_group.db.id]
  skip_final_snapshot         = true
}
```

Run `terraform init && terraform plan`, and answer from the output:

1. Which resources did the module create that you didn't name?
2. Which route goes to the NAT gateway, and which to the internet gateway?
3. Which lines cost money when nobody uses the system?
4. What must exist before the database, and how does Terraform know?

<details markdown="1">
<summary><strong>Model answers</strong></summary>

**1.** Subnets, route tables and their associations, an internet gateway, an Elastic IP (a fixed public address), a NAT gateway and a database subnet group. All have addresses that start with `module.vpc.`.

**2.** The `aws_route` with "private" and "nat" in its address, for the private route table, points to the NAT gateway. The one with "public" and "internet_gateway" points to the internet gateway. The database subnets have no route to the internet gateway.

**3.** The NAT gateway, its public address and the database instance. VPC, subnets, route tables and security groups are free. `single_nat_gateway = true` saves the second NAT gateway. That is acceptable in dev; in prod, losing its AZ would cut the outgoing traffic of both.

**4.** The subnet group (and so the subnets and the VPC) and the security group. The references `module.vpc.database_subnet_group_name` and `aws_security_group.db.id` create those dependencies.

</details>

**Optional, on a real account:** remove the fake keys and the `skip_` lines, set a budget alert first, apply, look around, and run `terraform destroy` the same day. A NAT gateway costs roughly one dollar per day plus traffic, even when idle. To run the API you would add an ECS cluster, a task definition, a service, a load balancer, two roles (one for pulling the image and writing logs, one for the application) and a log group. Only claim ECS in an interview if you did this part.

### Lab 7. Bonus: the same queue in CDK

CDK's Python library uses Node.js internally, so install it first (`brew install node`). Save the program from §3.2 as `app.py` and run:

```bash
uv run --with aws-cdk-lib python app.py
cat cdk.out/payments-dev.template.json
```

No AWS account is needed, because this only generates the template. Find two resources of type `AWS::SQS::Queue`, `"VisibilityTimeout": 60`, and a `RedrivePolicy` whose `deadLetterTargetArn` is a `Fn::GetAtt`, which is CloudFormation's reference. Compare it with your Terraform file: same graph, other syntax. Having done both makes the comparison answer genuinely yours. Clean up by deleting the folder.

**Deliverable for today:** a small public GitHub repo with your Terraform: one folder per lab, a README with what you learned, a `.gitignore` containing `.terraform/`, `*.tfstate*` and `*.tfvars`, and the workflow from §2.10. If they ask about IaC next time, "I've been building this — here's the repo" is a very strong response.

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
14. A plan shows a change that nobody made in the code. What is it, and what are your options?
15. How does S3-native locking work, and what did teams use before?
16. An apply fails halfway. What is the state of the world, and what do you do?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Drift between environments, no audit trail, environments that can't be repeated, knowledge in one person's head, changes without review, slow recovery after a disaster.

**2.** Declarative: you describe the end state, and the tool computes the steps. Imperative: you write the steps and handle "already exists" yourself. Mutable: servers are changed in place and slowly become different. Immutable: servers are replaced by new ones from a new image.

**3.** The mapping from addresses in the code to real resource IDs, with the last known attributes and dependencies. Without it, Terraform can't tell a resource that it created and should now delete from one that belongs to somebody else.

**4.** Remote: everybody and CI work with the same record. Locked: concurrent applies can't overwrite each other's records. Encrypted, with restricted access: it contains attributes in plaintext, including passwords.

**5.** Both read the same version, both create resources, and the last write wins. The first person's resources exist but are missing from the state. The next plan wants to create them again.

**6.** With `count`, the address is a position. Removing an element from the middle moves all later elements up by one, so Terraform replaces or changes each of them and destroys the last position. With `for_each`, the address is a key, and only the removed key is destroyed.

**7.** From references: if A uses an attribute of B, B comes first. `depends_on` is for a dependency without a reference, such as a server that needs its role's policy to be attached before it starts.

**8.** To limit the blast radius and the plan time, and to give different teams different permissions. A change to the application can't destroy the network.

**9.** Write an `import` block with the target address and the real ID, and a matching resource block (or generate one with `-generate-config-out`). Plan and adjust the code until it shows 1 import and no changes. Then apply.

**10.** Terraform: declarative, multi-cloud, you operate the state. CloudFormation: declarative, AWS-only, AWS keeps the state and rolls back. CDK: Python or TypeScript that generates CloudFormation. Ansible: configures existing machines over SSH.

**11.** `fmt` and `validate`, `tflint`, a scanner such as `trivy config` or `checkov`, a reviewed plan, policy-as-code on the plan, and tests that create real resources for important modules. In CI: a read-only OIDC role for plans and a stronger role behind an approval for applies.

**12.** Avoid Terraform handling the value: let AWS generate it (`manage_master_user_password`), or use ephemeral values with write-only arguments. Give the application the secret's ARN. `sensitive` hides only terminal output, and data sources are stored in state. Protect the state in any case.

**13.** A `moved` block with `from` (old address) and `to` (new address). Then the plan shows a move and nothing to destroy. Also protect the database with `prevent_destroy` and its own deletion protection.

**14.** Drift: someone or something changed the real resource. Apply to restore the declared value, change the code to accept the new value, or use `ignore_changes` if another system owns that attribute. Then find out who has write access.

**15.** Terraform creates a `.tflock` object next to the state with a conditional write, which succeeds only if the object doesn't exist. The second client fails and shows who holds the lock. You enable it with `use_lockfile = true`. Before, teams used a DynamoDB table, which is now deprecated.

**16.** The resources created so far exist and are recorded in the state. There is no rollback. Fix the cause and plan again; the plan contains only what is missing. If the process was killed, check for a lock that stayed behind before using `force-unlock`.

</details>

**Tomorrow: CI/CD and release strategies.**
