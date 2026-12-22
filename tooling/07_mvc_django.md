# Day 8 — MVC, MVT, and Django Internals

> MVC appears **nowhere** in the program so far, and it's asked constantly — often as a warm-up that candidates fumble because they've only ever used it, never named it.

---

## 1. MVC and its relatives

**Model-View-Controller** (Trygve Reenskaug, Smalltalk-76). The point is **separating what the data *is* from how it's *shown* from how *input* is handled**, so each varies independently.

```
   User input ──▶ CONTROLLER ──updates──▶ MODEL
                      │                     │
                   selects              notifies
                      │                     │
                      ▼                     ▼
                    VIEW ◀────reads────────┘
```

| | Responsibility |
|---|---|
| **Model** | Data + business rules. **Knows nothing about the UI.** |
| **View** | Presentation. Reads from the model. |
| **Controller** | Handles input, invokes model operations, chooses the view. |

### The variants — know the differences

| Pattern | Where | Distinction |
|---|---|---|
| **MVC** (classic) | Smalltalk, Rails, Spring, ASP.NET | View observes the Model directly |
| **MVT** | **Django** | "Template" = View; Django's "View" = Controller. **See §2.** |
| **MVP** | Android (older), WinForms | Presenter mediates completely; View is passive and dumb |
| **MVVM** | WPF, Angular, Vue, SwiftUI | ViewModel exposes bindable state; **two-way data binding** |
| **MVA / MVU** | Elm, Redux | Unidirectional data flow; state is immutable, updates produce new state |

> 🎯 **The answer that goes beyond definitions:**
>
> "MVC separates data, presentation, and input handling so each can change independently — the classic driver was supporting multiple views of the same model without duplicating logic.
>
> **What I'd add is that MVC is a *presentation-layer* pattern, and the common failure is treating it as an application architecture.** 'Model' in MVC usually degrades into 'the ORM class,' and then business logic has nowhere to go — so it accumulates in controllers, which become thousand-line files that are impossible to test without an HTTP request. **That's the 'fat controller' anti-pattern, and it's the same anemic-domain-model problem from the DDD work**, just wearing web-framework clothes.
>
> So the way I use it is: MVC organises the *edge* — routing, request parsing, response rendering — and the actual domain sits behind it as its own layer that MVC's 'model' delegates to. **In hexagonal terms, the controller is a driving adapter and nothing more.** It should parse input, call one application service, and render the result."

**That connection — MVC's controller = a driving adapter — ties this directly to Week 5 and is exactly the kind of cross-linking that reads senior.**

---

## 2. Django's MVT — and why the naming confuses everyone

**Django calls it Model-View-Template, and its "View" is MVC's Controller.**

| MVC term | Django term | Django reality |
|---|---|---|
| Model | **Model** | `models.py` — ORM class + business methods |
| Controller | **View** | `views.py` — the function/class handling the request |
| View | **Template** | `templates/` — the HTML |
| — | **URLconf** | `urls.py` — Django's answer to "the framework is the controller" |

> "Django's naming is genuinely confusing and it's worth just saying so. Their argument is that the framework itself is the controller — the URL dispatcher decides what runs — so what the developer writes is a 'view' in the sense of 'the thing that produces the view.' **In practice, when someone says Django View, they mean what everyone else calls a Controller.** It's the same pattern with different vocabulary."

---

## 3. Django internals — the parts worth knowing

### The request/response cycle

```
WSGI/ASGI server (gunicorn/uvicorn)
   ↓
Django handler
   ↓
MIDDLEWARE (request phase, top → bottom)
   ↓
URL resolver (urls.py) → view function
   ↓
View: ORM queries, business logic, render
   ↓
MIDDLEWARE (response phase, bottom → top)
   ↓
Response
```

**Middleware is an onion** — request order is top-to-bottom, response order is bottom-to-top. **This ordering matters:** `SecurityMiddleware` must be first; `SessionMiddleware` must precede `AuthenticationMiddleware` because auth reads the session; `GZipMiddleware` placement affects what gets compressed.

### The ORM — the parts that cause production incidents

**QuerySets are lazy.** No SQL runs until you iterate, slice, `len()`, `bool()`, or call `list()`.

```python
qs = Order.objects.filter(status="pending")   # no query yet
qs = qs.exclude(total=0)                      # still nothing
for o in qs: ...                              # ← NOW it executes
```

**The N+1 problem and its two fixes — know which is which:**

```python
# ❌ 1 query + N queries
for order in Order.objects.all():
    print(order.customer.name)

# ✅ select_related — SQL JOIN. For ForeignKey / OneToOne (forward, single-valued)
Order.objects.select_related("customer")

# ✅ prefetch_related — SECOND query with WHERE id IN (...), joined in Python.
#    For ManyToMany and reverse FK (multi-valued)
Order.objects.prefetch_related("items")

# Combined, with control over the prefetch query
Order.objects.select_related("customer").prefetch_related(
    Prefetch("items", queryset=Item.objects.select_related("product"))
)
```

> **The rule:** `select_related` for single-valued forward relations (a JOIN can't multiply rows). `prefetch_related` for multi-valued (a JOIN *would* multiply parent rows, so a second query is better). **Getting this distinction right is a solid Django signal.**

**Other ORM essentials:**

- **`only()` / `defer()`** — column-level control. Careful: touching a deferred field triggers another query.
- **`annotate()` / `aggregate()`** — window and aggregate functions pushed into SQL.
- **`F()` expressions — avoid read-modify-write races:**

```python
# ❌ lost update (read in Python, write back)
o.total += 10; o.save()
# ✅ atomic in SQL: UPDATE ... SET total = total + 10
Order.objects.filter(pk=pk).update(total=F("total") + 10)
```

**That's exactly the lost-update problem from Week 1 Day 1, solved at the ORM layer.**

- **`select_for_update()`** — pessimistic row lock, must be inside a transaction.
- **`bulk_create` / `bulk_update`** — one statement instead of N. ⚠️ **`bulk_create` doesn't call `save()` or fire signals.**
- **`transaction.atomic()`** — as a decorator or context manager; nested blocks create savepoints. `ATOMIC_REQUESTS = True` wraps every view in one transaction — convenient, but it holds the transaction (and its locks) for the whole request, including slow external calls.
- **Django 6.0's Tasks framework** (`django.tasks`, December 2025) — `@task` + `.enqueue()` gives Django a standard API for background work, but it ships only development backends: in production you still run workers (a third-party database backend, or Celery for retries, chaining and schedules).
- **`transaction.on_commit(fn)`** — run `fn` only **after** the surrounding transaction commits (and never if it rolls back). Anything that leaves the database — emails, webhooks, enqueuing a Celery task — belongs here; otherwise a rolled-back payment still sends "payment confirmed", or a worker picks up a task for a row it can't see yet. For guaranteed delivery even if the process dies right after commit, use an outbox table instead (Week 4, Day 23).
- **`.iterator()`** — streams results without caching the whole QuerySet in memory. **Essential for large exports.**
- **`.explain()`** — Django 2.0+ gives you `EXPLAIN` directly. Ties straight to Week 1 Day 4.

**Migrations:** autogenerated, but review them. **`RunPython` needs a reverse function or the migration is irreversible.** Adding a non-nullable column to a big table locks it — use the expand/contract pattern from Week 1 Day 6.

### Transactions and the outside world

`transaction.atomic()` makes *database* operations atomic. Nothing else joins that transaction, and that has consequences:

```python
# ❌ the row lock is held for as long as the provider takes to answer — or to time out
with transaction.atomic():
    invoice = Invoice.objects.select_for_update().get(pk=invoice_id)
    provider.charge(invoice)
    invoice.status = "paid"
    invoice.save()
```

Every other request that needs this invoice waits, connections pile up, and if the charge succeeds but the commit fails, the two systems disagree. Record the intent, commit, and make the remote call outside:

```python
# ✅ state change and intent in one short transaction; a worker makes the remote call
with transaction.atomic():
    invoice = Invoice.objects.select_for_update().get(pk=invoice_id)
    invoice.status = Invoice.Status.PAYMENT_PENDING
    invoice.save(update_fields=["status"])
    OutboxEvent.objects.create(event_type="PaymentRequested", aggregate_id=str(invoice.pk),
                               payload={"invoice_id": str(invoice.pk)})
```

**Optimistic concurrency** is the alternative to holding a lock while a *person* edits. Keep a `version` column and make the update conditional on it:

```python
updated = WorkOrder.objects.filter(pk=pk, version=expected).update(status="completed", version=F("version") + 1)
if updated == 0:
    raise Conflict("Someone changed this work order first")     # reload, retry or return 409
```

It's compare-and-swap in SQL: no lock is held between reading and writing, and the loser finds out. Use it when conflicts are rare; use `select_for_update()` when they are common and the critical section is short.

### Signals — and why to be wary

```python
@receiver(post_save, sender=Order)
def on_order_saved(sender, instance, created, **kwargs): ...
```

> "Signals are Django's observer implementation, and they're the feature I'm most cautious about. They create **invisible control flow** — a developer reading `order.save()` has no indication that five things happen afterwards. They run **synchronously inside the same transaction**, so they extend transaction duration and lock hold time. And they're easy to make circular.
>
> **They're the same trade-off as database triggers** (Week 1 Day 5): right when the behaviour must happen regardless of the call path, wrong for business logic that belongs in an explicit service call. My rule is the same — if I'm sending an email or calling an API from a signal, that's wrong. **And note `bulk_create` doesn't fire them at all, so any invariant you depend on a signal for is silently skipped in bulk paths.**"

### The rest of Django worth naming
**Admin** (the genuine killer feature — a working CRUD backoffice for free) · **Forms/ModelForms** (validation + rendering) · **DRF** for APIs (serializers, viewsets, permissions, throttling) · **Auth** (users, groups, permissions, `@login_required`) · **`select_related` on the admin's `list_display`** to avoid admin N+1 · **caching framework** (per-view, template fragment, low-level) · **`django-debug-toolbar`** for seeing the query count per page.

---

## 4. 🎯 Interview answers

**Q: "Explain MVC."** → §1, including the "presentation pattern, not an architecture" critique and the fat-controller failure.

**Q: "How does Django's MVT differ?"** → §2. Naming, not substance.

**Q: "What's the N+1 problem in Django and how do you fix it?"**
> "It's when you fetch N parents and then trigger a query per parent by touching a related object. Fixes are `select_related` for forward single-valued relations, which does a SQL JOIN, and `prefetch_related` for multi-valued ones, which runs a second query with an `IN` clause and joins in Python — you use the second because a JOIN would multiply the parent rows.
>
> **How I'd catch it matters more than the fix:** `django-debug-toolbar` in development shows query counts per page, and in tests I'd use `assertNumQueries` so an N+1 regression fails CI rather than being discovered in production. And `pg_stat_statements` to catch what slipped through."

**Q: "When would you choose Django over FastAPI?"**
> "Django when there's a real data model and internal users — the admin alone saves weeks, and auth, permissions, and migrations are solved problems I shouldn't rebuild. FastAPI for an API-first service, especially high-concurrency I/O, where Pydantic validation from type hints and generated OpenAPI are the win. **The thing I'd flag is that Django's async support is real but partial** — the ORM is async-capable now but a lot of the ecosystem isn't, so 'Django is async' is more nuanced than it sounds."

---

## 5. Lab

```bash
django-admin startproject shop && cd shop && python manage.py startapp orders
pip install django-debug-toolbar
```

1. Model `Customer`, `Order`, `Item`. Migrate.
2. **Reproduce N+1**: loop over orders touching `order.customer`. Count queries with the toolbar.
3. Fix with `select_related`. Count again. **Record both numbers.**
4. Reproduce a multi-valued N+1 with `order.items.all()`. Fix with `prefetch_related`.
5. Write `assertNumQueries` tests so both stay fixed.
6. Demonstrate the lost update: two shells doing `o.total += 10; o.save()`. Then fix with `F()`.
7. Add a `post_save` signal that logs. Then use `bulk_create` and **observe it doesn't fire.**
8. Write middleware that logs request duration. Move it in `MIDDLEWARE` and observe what changes.
9. Run `.explain()` on your worst query — connect to Week 1 Day 4.

---

## 6. Self-check

1. What does MVC separate, and why?
2. What's the fat-controller anti-pattern, and what's it equivalent to in DDD terms?
3. In hexagonal terms, what is a controller?
4. Map MVC's three parts onto Django's names.
5. Why is Django middleware order significant? Give two examples.
6. When are QuerySets evaluated?
7. `select_related` vs `prefetch_related` — the rule and the reason.
8. How do you catch N+1 in development and in CI?
9. What does `F()` prevent, and what's the underlying database concept?
10. Name three things `bulk_create` skips.
11. Why are signals risky? What database feature are they analogous to?
12. When Django over FastAPI, and what's the async caveat?

**Tomorrow: FastAPI internals and API design.**
