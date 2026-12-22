# Day 8 — MVC, MVT, and Django Internals

> MVC is asked constantly, often as a warm-up. Many candidates fumble it because they have used it for years and never named it. Django questions then go to the places where Django applications break in production: queries, transactions, signals and migrations.

**What you should already know:** `foundations/04_database_internals.md` (transactions, indexes) and `week4_architecture/06_web_frameworks.md` §4, which follows one request through Django at a slower pace. This chapter repeats only what it needs from there.

**The running example** is a small web shop with customers, orders and order items. All amounts are integers in *rappen* (1 CHF = 100 rappen), so no float is involved. Versions: Django 6.1 (released August 2026, Python 3.12 to 3.15) and Django REST Framework 3.17 or newer.

---

## 1. MVC and its relatives

### 1.1 The problem: one function that knows everything

Imagine the first version of a "cancel order" page. One function reads the form, checks that the order is not shipped yet, updates the table and builds the HTML. It works. Then three requests arrive:

- The mobile team wants the same operation, but with JSON instead of HTML.
- Support wants a script that cancels 200 orders after a warehouse fire.
- The rule changes: orders that are already packed can't be cancelled either.

If the rule lives between HTML strings, you copy it for JSON and again for the script, and the third request must find all copies.

**Model-View-Controller** (MVC) is the classic answer. Trygve Reenskaug described it at the end of the 1970s for graphical programs in the language Smalltalk. The point is **separating what the data *is* from how it's *shown* from how *input* is handled**, so each can change independently.

### 1.2 The three roles

| | Responsibility | In the example |
|---|---|---|
| **Model** | Data + business rules. **Knows nothing about the UI.** | An order, and the rule "shipped orders can't be cancelled" |
| **View** | Presentation. Reads from the model. | The HTML page, or the JSON document |
| **Controller** | Handles input, invokes model operations, chooses the view. | Reads the order number, calls `cancel()`, picks HTML or JSON |

The whole pattern fits in one file without any framework:

```python
import json
from dataclasses import dataclass


@dataclass
class Order:                                              # MODEL: data and rules
    number: str
    total_rappen: int
    status: str = "pending"

    def cancel(self) -> None:
        if self.status == "shipped":
            raise ValueError("a shipped order cannot be cancelled")
        self.status = "cancelled"


def html_view(order: Order) -> str:                       # VIEW 1: for a browser
    return f"<h1>{order.number}</h1><p>CHF {order.total_rappen / 100:.2f}, {order.status}</p>"


def json_view(order: Order) -> str:                       # VIEW 2: for a program
    return json.dumps({"number": order.number, "total_rappen": order.total_rappen, "status": order.status})


def cancel_controller(orders: dict[str, Order], number: str, accept: str) -> tuple[int, str]:
    order = orders.get(number)                            # CONTROLLER: read the input
    if order is None:
        return 404, "no such order"
    try:
        order.cancel()                                    # ask the model to act
    except ValueError as error:
        return 409, str(error)
    view = html_view if accept == "text/html" else json_view
    return 200, view(order)                               # choose the view


orders = {"A-1": Order("A-1", 12_950), "A-2": Order("A-2", 4_000, status="shipped")}
print(cancel_controller(orders, "A-1", "text/html"))
print(cancel_controller(orders, "A-1", "application/json"))
print(cancel_controller(orders, "A-2", "application/json"))
```

Output:

```text
(200, '<h1>A-1</h1><p>CHF 129.50, cancelled</p>')
(200, '{"number": "A-1", "total_rappen": 12950, "status": "cancelled"}')
(409, 'a shipped order cannot be cancelled')
```

Go back to the three requests. JSON is one more view. The support script calls `order.cancel()` without any controller. The new rule is one line in `Order.cancel`, and every caller gets it. You can also test the rule without HTTP.

### 1.3 Desktop MVC and web MVC are not the same

In the original pattern the program runs in one process and the screen stays open. The view *observes* the model: when the data changes, the model notifies the view, and the view redraws itself.

```text
   User input ──▶ CONTROLLER ──updates──▶ MODEL
                      │                     │
                   selects              notifies   (desktop MVC only)
                      │                     │
                      ▼                     ▼
                    VIEW ◀────reads────────┘
```

On the web, the server renders the view once, sends it, and forgets it. There is no open view to notify. So in web frameworks the controller fetches the model, passes it to the view and returns the result. The arrow "notifies" disappears. Rails, Spring MVC and ASP.NET MVC all work this way. Knowing this difference is a good sign in an interview, because most descriptions mix the two.

### 1.4 The variants: know the differences

| Pattern | Where | Distinction |
|---|---|---|
| **MVC**, original | Smalltalk, desktop programs | The view observes the model directly |
| **MVC**, web | Rails, Spring MVC, ASP.NET MVC | One controller call per request; the view is rendered once |
| **MVT** | **Django** | "Template" = View; Django's "View" = Controller. **See §2.** |
| **MVP** (Model-View-Presenter) | WinForms, older Android | The *presenter* stands between model and view; the view has no logic and only displays what it is told |
| **MVVM** (Model-View-ViewModel) | WPF, SwiftUI, Vue | The *view model* holds the state of the screen, and the framework connects it to the widgets |
| **MVU** (Model-View-Update) | Elm; Redux with React is close to it | Data flows in one direction; an update function takes the old state and a message and returns a new state |

Two terms in the table need a sentence each.

**Data binding** (MVVM) means that the framework keeps a variable and a widget in sync. With *two-way* binding, typing in a text field changes the variable, and changing the variable changes the text field. You write no event code.

**Unidirectional data flow** (MVU) is the opposite choice. A click creates a message such as `OrderCancelled`. One function computes the new state from the old one. The screen is then drawn from the new state. Because every change passes one function, it's easy to log and replay changes.

For a backend role, MVC, MVT and one sentence about the others are enough.

### 1.5 The limit of MVC: where does the business logic go?

MVC says how to organise the *edge* of an application: input, output, and the data in the middle. It says little about the middle itself. In most web projects "model" slowly comes to mean "the ORM class" (ORM: object-relational mapper, the library that maps classes to tables). Rules that involve several tables, a payment provider and an email have no obvious home, so they land in the controller.

The result is the **fat controller**: a function of several hundred lines that parses, decides, saves, calls other systems and renders. You notice it by these signs:

- To test one business rule you need a complete HTTP request.
- The same operation in a queue worker is a copy of the view's code.
- Nobody can say what "cancel an order" does without reading a view.

Domain-Driven Design (DDD) knows the same illness from the other side, as the **anemic domain model**: classes that only carry data, while all rules live elsewhere (`week5_architecture/02_ddd_tactical.md` §2).

The cure is one more layer. The controller becomes thin: it parses input, calls **one** application service, and renders the result.

```text
HTTP view ───────────┐
management command ──┼──▶ cancel_order(order_id)  ──▶ model, database, outbox
queue worker ────────┘        application service
```

In hexagonal architecture this has a name: the controller is a **driving adapter**. It translates from one outside world (HTTP) into a call to the application. The command and the worker are two more driving adapters for the same operation (`week5_architecture/03_hexagonal_clean_onion.md` §2).

When not to add the layer: for pages that only create, read, update and delete rows (CRUD) without rules, a service that forwards to `save()` adds a file and no value.

### 1.6 The section in one minute

> 🎯 **The answer that goes beyond definitions:**
>
> "MVC separates data, presentation and input handling, so each can change independently. The classic reason was several views of the same model without duplicating logic.
>
> **What I'd add is that MVC is a *presentation-layer* pattern, and the common failure is treating it as an application architecture.** 'Model' usually degrades into 'the ORM class', and then business logic has nowhere to go. So it collects in controllers, which become thousand-line files that can't be tested without an HTTP request. **That's the 'fat controller' anti-pattern, and it's the same anemic-domain-model problem as in DDD.**
>
> So I use MVC to organise the *edge*: routing, request parsing, response rendering. The domain sits behind it as its own layer. **In hexagonal terms, the controller is a driving adapter and nothing more.** It parses input, calls one application service, and renders the result."

**That connection, MVC's controller = a driving adapter, ties this directly to Week 5. It is the kind of cross-link that sounds senior.**

---

## 2. Django's MVT — and why the naming confuses everyone

### 2.1 The mapping

**Django calls it Model-View-Template, and its "View" is MVC's Controller.**

| MVC term | Django term | Django reality |
|---|---|---|
| Model | **Model** | `models.py`: ORM class + business methods |
| Controller | **View** | `views.py`: the function or class that handles the request |
| View | **Template** | `templates/`: the HTML |
| — | **URLconf** | `urls.py`: the table that maps paths to views |

Why did Django choose these names? In its own documentation the argument is this: a "view" describes *which* data the user sees, and the template describes *how* it looks. The controller, they say, is the framework itself, because the URL dispatcher decides which code runs. You may accept the argument or not; the pattern is the same.

### 2.2 One page, all the files

A Django **project** is the configuration of a site: settings, the root URLconf and the server entry points. An **app** is a Python package with one area of functionality, such as `orders`. A project lists its apps in the setting `INSTALLED_APPS`.

Here is a complete page, "orders of one customer". First the models:

```python
# orders/models.py
from django.db import models


class Customer(models.Model):
    name = models.CharField(max_length=100)
    email = models.EmailField(unique=True)

    def __str__(self) -> str:
        return self.name


class Order(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending"
        PAID = "paid"
        CANCELLED = "cancelled"

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="orders")
    status = models.CharField(max_length=20, choices=Status, default=Status.PENDING)
    total_rappen = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=["customer", "-created_at"])]


class Item(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    sku = models.CharField(max_length=40)
    quantity = models.PositiveIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["order", "sku"], name="one_line_per_sku"),
            models.CheckConstraint(condition=models.Q(quantity__gt=0), name="quantity_positive"),
        ]
```

Reading it:

- Each class is a table, each attribute a column. Django adds the primary key `id`. The table name is app plus class: `orders_order`.
- `ForeignKey` creates the column `customer_id`. `related_name="orders"` is the way back: `customer.orders.all()`. Without it, the name would be `customer.order_set`.
- `on_delete` says what happens to orders when their customer is deleted. `PROTECT` refuses the delete, `CASCADE` deletes the children too.
- `TextChoices` is an enumeration that Django stores as text.
- `constraints` become real database constraints. They hold even when a script bypasses your Python code. A *SKU* (stock keeping unit) is the shop's product code.

Then the URLconf, the view and the template:

```python
# orders/urls.py  (config/urls.py contains: path("", include("orders.urls")))
from django.urls import path

from . import views

urlpatterns = [
    path("customers/<int:customer_id>/orders/", views.customer_orders, name="customer-orders"),
]
```

```python
# orders/views.py
from django.http import HttpRequest, HttpResponse
from django.shortcuts import get_object_or_404, render

from .models import Customer


def customer_orders(request: HttpRequest, customer_id: int) -> HttpResponse:
    customer = get_object_or_404(Customer, pk=customer_id)
    orders = customer.orders.order_by("-created_at")[:20]
    return render(request, "orders/list.html", {"customer": customer, "orders": orders})
```

```html
<!-- orders/templates/orders/list.html -->
<h1>Orders of {{ customer.name }}</h1>
<ul>
  {% for order in orders %}
    <li>#{{ order.pk }}: {{ order.get_status_display }}</li>
  {% empty %}
    <li>No orders yet.</li>
  {% endfor %}
</ul>
```

What happens for `GET /customers/7/orders/`:

1. `<int:customer_id>` matches `7`, converts it to an integer and passes it as an argument. The path `/customers/abc/orders/` doesn't match, so the answer is 404 and the view never runs.
2. `get_object_or_404` runs a query by primary key (`pk`). If there is no row, it raises `Http404`.
3. `order_by(...)[:20]` only *describes* a query. Nothing is sent yet (§3.3).
4. `render` fills the template. The `for` loop needs the rows, so the second query runs **here, inside the template**.
5. `{{ customer.name }}` is escaped: a name like `<script>` appears as text and is not executed. This is Django's protection against cross-site scripting (XSS).

`name="customer-orders"` lets other code build the link with `reverse("customer-orders", args=[7])` or `{% url %}` in a template. If the path changes, the links follow.

### 2.3 The section in one minute

> "Django's naming is confusing, and it's worth just saying so. Their argument is that the framework itself is the controller, because the URL dispatcher decides what runs. What the developer writes is a 'view' in the sense of 'which data is presented'. **In practice, when someone says Django View, they mean what everyone else calls a Controller.** It's the same pattern with different vocabulary."

---

## 3. Django internals — the parts worth knowing

### 3.1 The request/response cycle

```text
WSGI/ASGI server (gunicorn/uvicorn)
   ↓
Django handler: builds the HttpRequest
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

*WSGI* and *ASGI* are the two standard interfaces between a Python web server and an application. WSGI is one synchronous function call per request; ASGI is asynchronous and also covers WebSockets. `week4_architecture/06_web_frameworks.md` §2 explains both. Django supports either: `startproject` creates `wsgi.py` and `asgi.py`.

The handler turns unhandled exceptions into responses: `Http404` → 404, `PermissionDenied` → 403, everything else → 500.

### 3.2 Middleware: an onion whose order matters

A middleware is a layer around everything further inside. It sees the request on the way in and the response on the way out. **Request order is top to bottom, response order is bottom to top.**

```python
# config/settings.py — the default list of a new project
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",             # HTTPS redirect, security headers
    "django.contrib.sessions.middleware.SessionMiddleware",      # cookie → request.session
    "django.middleware.common.CommonMiddleware",                 # trailing slashes, Content-Length
    "django.middleware.csrf.CsrfViewMiddleware",                 # rejects forged form posts
    "django.contrib.auth.middleware.AuthenticationMiddleware",   # session → request.user
    "django.contrib.messages.middleware.MessageMiddleware",      # one-time notices such as "Saved"
    "django.middleware.clickjacking.XFrameOptionsMiddleware",    # forbids showing the site in a frame
]
```

Three order rules, each with its reason:

- **`SecurityMiddleware` near the top.** It may answer with a redirect to HTTPS. Then no session is loaded and no query runs for a request that is thrown away.
- **`SessionMiddleware` before `AuthenticationMiddleware`.** The user's id is stored in the session, so the session must exist first. In the wrong order Django raises `ImproperlyConfigured`.
- **`GZipMiddleware` above anything that changes the response body.** Responses travel upwards, so the layer above runs later. Compression must see the final body. If a layer above it wanted to insert text into the HTML, it would receive compressed bytes.

A layer can also answer itself and not call the next one. Then the inner layers and the view never run, and the response passes only the layers above.

Here is a middleware that measures time and queries. It is also the one you use in the lab:

```python
# config/middleware.py
import logging
import time
from collections.abc import Callable

from django.db import connection
from django.http import HttpRequest, HttpResponse

logger = logging.getLogger("requests")


class RequestStatsMiddleware:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response              # runs once, at server start

    def __call__(self, request: HttpRequest) -> HttpResponse:
        count = 0

        def counter(execute, sql, params, many, context):
            nonlocal count
            count += 1
            return execute(sql, params, many, context)

        start = time.perf_counter()
        with connection.execute_wrapper(counter):     # calls counter around every query
            response = self.get_response(request)
        elapsed_ms = (time.perf_counter() - start) * 1000
        logger.warning("%s %s: %d queries, %.1f ms", request.method, request.path, count, elapsed_ms)
        return response
```

`execute_wrapper` is Django's hook around each SQL statement. The wrapper must call `execute` and return its result, otherwise the query doesn't run. If you move this middleware from the top of the list to the bottom, the numbers become smaller. For example, the query that saves a changed session runs in `SessionMiddleware` on the way out, and that is now outside the measured part.

### 3.3 QuerySets are lazy: which line sends which SQL?

A **QuerySet** is a description of a query, not a result. Each method returns a new QuerySet with one more condition. The SQL is sent when the data is needed.

```python
qs = Order.objects.filter(status="pending")   # no query yet
qs = qs.exclude(total_rappen=0)               # still nothing
qs = qs.order_by("-created_at")[:20]          # still nothing: slicing adds LIMIT 20
for order in qs:                              # ← NOW it executes
    print(order.pk)
```

The one query is:

```sql
SELECT id, customer_id, status, total_rappen, created_at
FROM orders_order
WHERE status = 'pending' AND NOT (total_rappen = 0)
ORDER BY created_at DESC
LIMIT 20;
```

(Django writes every name with its table and in quotes; it's shortened here.) To see the real text, use `print(qs.query)`. It is for reading only: the parameters are not quoted, so don't copy it into a database client without checking.

What evaluates a QuerySet, and what doesn't:

| Code | Query? |
|---|---|
| `filter`, `exclude`, `order_by`, `annotate`, `select_related` | No, they build |
| `qs[:20]`, `qs[20:40]` | No, they add `LIMIT` and `OFFSET` |
| `for x in qs`, `list(qs)`, `len(qs)`, `bool(qs)`, `if qs:` | Yes, all rows |
| `repr(qs)`, for example in the shell | Yes, but only the first 21 rows (it shows 20) |
| `qs[0]` | Yes, one row with `LIMIT 1` |
| `qs[::2]` (slice with a step) | Yes, it returns a list |
| `qs.get(pk=1)`, `.first()`, `.count()`, `.exists()`, `.aggregate()` | Yes, immediately |

A QuerySet that was fully evaluated keeps its rows in a **result cache**. The second loop over the same variable costs nothing. But every new QuerySet starts empty:

```python
orders = Order.objects.filter(status="pending")
if orders:                              # query 1: loads all rows into the cache
    for order in orders:                # no query, uses the cache
        ...
    newest = orders.order_by("-pk")[0]  # query 2: a new QuerySet
```

This gives three practical rules:

- Need the rows and their number? `len(qs)`, because the rows are loaded anyway.
- Need only the number? `qs.count()` sends `SELECT COUNT(*)`.
- Need only "is there one"? `qs.exists()` sends a query with `LIMIT 1`. `if qs:` would load every row.

### 3.4 The N+1 problem and its two fixes

```python
# ❌ 1 query for the orders + N queries, one per order, for the customers
for order in Order.objects.all():
    print(order.customer.name)
```

`order.customer` looks like an attribute, but the order row contains only `customer_id`. On first access, Django loads the customer with its own query. With 50 orders that is 51 queries. If each needs 1 ms, the page spends 51 ms waiting for something that one query can answer. With three rows of test data you see nothing.

```python
# ✅ select_related: a SQL JOIN. For ForeignKey and OneToOne (single-valued)
Order.objects.select_related("customer")

# ✅ prefetch_related: a SECOND query with WHERE … IN (…), joined in Python.
#    For ManyToMany and reverse FK (multi-valued)
Order.objects.prefetch_related("items")
```

The SQL they send, again shortened:

```sql
-- select_related("customer"): 1 query
SELECT o.*, c.* FROM orders_order o JOIN orders_customer c ON c.id = o.customer_id;

-- prefetch_related("items"): 2 queries
SELECT * FROM orders_order;
SELECT * FROM orders_item WHERE order_id IN (1, 2, 3, …);
```

> **The rule:** `select_related` for single-valued relations (a foreign key, or a one-to-one from either side), because the JOIN can't multiply rows: each order has one customer. `prefetch_related` for multi-valued relations, because a JOIN *would* repeat the order in every item row, so a second query is better. **Getting this distinction right is a solid Django signal.**

Three order rows with ten items each show the difference. A JOIN returns 30 rows, and each order's columns are sent ten times. With a second such relation, for example 5 payments per order, the JOIN returns 3 × 10 × 5 = 150 rows. Two extra queries return 30 + 15.

**The trap in prefetch.** The prefetched rows answer only `order.items.all()`. A new filter is a new QuerySet and a new query per order:

```python
from django.db.models import Prefetch

for order in Order.objects.prefetch_related("items"):
    big = order.items.filter(quantity__gte=10)            # ❌ evaluating it is N+1 again
    big = [i for i in order.items.all() if i.quantity >= 10]    # ✅ filters the prefetched rows

# ✅ or let the database filter, and store the result under its own name
orders = Order.objects.select_related("customer").prefetch_related(
    Prefetch("items", queryset=Item.objects.filter(quantity__gte=10), to_attr="big_items")
)
for order in orders:
    print(order.customer.name, len(order.big_items))      # big_items is a list
```

**Since Django 6.1** there is a third tool, the *fetch mode* of a QuerySet. It decides what happens when a missing relation or column is accessed:

| Mode | Behaviour |
|---|---|
| `models.FETCH_ONE` (default) | Load it for this one object: the classic N+1 |
| `models.FETCH_PEERS` | Load it for all objects of the same QuerySet at once: one extra query per relation |
| `models.FETCH_RAISE` | Raise `FieldFetchBlocked`: useful in code where a hidden query must not happen |

You write `Order.objects.fetch_mode(models.FETCH_PEERS)`. It's a good safety net. An explicit `select_related` still saves one round trip.

**How to find N+1.** In development, `django-debug-toolbar` shows the queries of a page. In tests, `assertNumQueries` fails when the number changes (lab, §5). In production, the PostgreSQL extension `pg_stat_statements` counts how often each query shape runs: a cheap query with a million calls is the typical trace of an N+1.

### 3.5 Other ORM essentials

**Load fewer columns: `only()` and `defer()`.** `only("status")` selects the primary key and `status`; `defer("notes")` selects everything except `notes`. Careful: touching a column that was left out sends another query for each object, so you can create an N+1 on columns. If you don't need model objects, `values("id", "status")` returns dictionaries and `values_list(...)` returns tuples.

**Compute in the database: `aggregate()` and `annotate()`.** `aggregate` returns one dictionary for the whole QuerySet. `annotate` adds a computed value to each row, usually with a `GROUP BY`:

```python
from django.db.models import Count, Sum

Order.objects.filter(status="paid").aggregate(revenue=Sum("total_rappen"))
# {'revenue': 1849500}

for customer in Customer.objects.annotate(order_count=Count("orders")).order_by("-order_count")[:3]:
    print(customer.name, customer.order_count)
```

⚠️ Don't combine two multi-valued relations in one `annotate`. `Count("orders")` together with `Count("orders__items")` joins both tables, and the first count is multiplied. For counts, `Count("orders", distinct=True)` repairs it. For sums, use a subquery.

**`F()` expressions avoid read-modify-write races.** `F("total_rappen")` means "the column's current value in the database", not a value in Python:

```python
from django.db.models import F

# ❌ lost update: read in Python, calculate, write back
order = Order.objects.get(pk=pk)
order.total_rappen += 1000
order.save()

# ✅ atomic in SQL: UPDATE … SET total_rappen = total_rappen + 1000 WHERE id = …
Order.objects.filter(pk=pk).update(total_rappen=F("total_rappen") + 1000)
```

In the first version, two requests can both read 5000, both calculate 6000 and both write 6000. One addition is lost. In the second, the database locks the row for each `UPDATE`, so the second one sees the result of the first. **That's exactly the lost-update problem from `week1_databases/01_acid_and_isolation.md` §3, solved at the ORM layer.**

⚠️ A related trap: `order.save()` writes **all** columns. If request A changes the status and request B, with an older copy, changes the total, B also writes back the old status. `order.save(update_fields=["total_rappen"])` writes only what you changed.

**Many rows at once: `bulk_create` and `bulk_update`.** `bulk_create(list_of_objects)` inserts them with one statement (or a few, with `batch_size`). ⚠️ **It doesn't call your `save()` method and doesn't send `pre_save` or `post_save`.** `QuerySet.update()` has the same property.

**Large exports: `.iterator()`.** A normal loop loads the complete result into the cache. `for order in qs.iterator(chunk_size=2000)` reads in chunks and keeps nothing, so memory stays flat. On PostgreSQL it uses a server-side cursor, which conflicts with a connection pooler in transaction mode; then set `DISABLE_SERVER_SIDE_CURSORS`.

**Plans: `.explain()`.** `print(qs.explain(analyze=True))` returns the query plan of the database, the same text as in `week1_databases/04_explain_analyze.md`. With `analyze=True`, PostgreSQL really runs the query. The method exists since Django 2.1.

### 3.6 Transactions: `atomic`, savepoints and locks

By default, Django runs in **autocommit** mode: each query is its own transaction. If you create an order and then its items, and the process dies in between, an order without items stays in the table.

**`transaction.atomic()`** groups statements. It commits when the block ends normally and rolls back when an exception leaves it:

```python
from django.db import transaction


def place_order(customer: Customer, lines: dict[str, int]) -> Order:
    with transaction.atomic():                                      # BEGIN
        order = Order.objects.create(customer=customer)
        Item.objects.bulk_create(
            [Item(order=order, sku=sku, quantity=n) for sku, n in lines.items()]
        )
    return order                                                    # COMMIT happened above
```

**Nested blocks create savepoints.** A *savepoint* is a mark inside a transaction to which the database can go back without losing the work before it. You need this to survive an expected error:

```python
from django.db import IntegrityError, transaction

with transaction.atomic():
    order = Order.objects.select_for_update().get(pk=pk)
    try:
        with transaction.atomic():                                  # SAVEPOINT
            Item.objects.create(order=order, sku="MUG-1", quantity=1)
    except IntegrityError:                                          # back to the savepoint
        Item.objects.filter(order=order, sku="MUG-1").update(quantity=F("quantity") + 1)
```

Without the inner block, PostgreSQL marks the whole transaction as failed after the constraint error. The `update` would then raise `TransactionManagementError`. The rule: **never catch a database error inside `atomic()` unless an inner `atomic()` surrounds the failing statement.**

**`select_for_update()`** adds `FOR UPDATE` to the `SELECT`: the row stays locked until the transaction ends, and other writers wait. Outside a transaction it raises an error, because the lock would have no end. Options: `nowait=True` fails at once instead of waiting; `skip_locked=True` ignores locked rows, which is how you build a job queue on a table.

**`ATOMIC_REQUESTS = True`** (inside the `DATABASES` setting) wraps every view in one transaction. It's convenient, but the transaction and its locks last for the whole view, including slow external calls. The decorator `@transaction.non_atomic_requests` excludes a view. In busy systems, short explicit blocks are the better choice.

### 3.7 Transactions and the outside world

`transaction.atomic()` makes *database* operations atomic. Nothing else joins that transaction.

```python
# ❌ the row lock is held for as long as the provider takes to answer — or to time out
with transaction.atomic():
    invoice = Invoice.objects.select_for_update().get(pk=invoice_id)
    provider.charge(invoice)
    invoice.status = "paid"
    invoice.save()
```

Two different things go wrong here:

- **Duration.** The provider needs 3 seconds, or 30 with a timeout. Every other request that needs this invoice waits, each with an open database connection. When the connection pool is empty, unrelated pages fail too.
- **Disagreement.** If the charge succeeds and the commit fails, the customer has paid and your table says "unpaid".

Record the intent, commit, and make the remote call outside:

```python
# ✅ state change and intent in one short transaction; a worker makes the remote call
with transaction.atomic():
    invoice = Invoice.objects.select_for_update().get(pk=invoice_id)
    if invoice.status != Invoice.Status.OPEN:
        raise InvoiceNotPayable(invoice_id)                 # a double click ends here
    invoice.status = Invoice.Status.PAYMENT_PENDING
    invoice.save(update_fields=["status"])
    OutboxEvent.objects.create(event_type="PaymentRequested", aggregate_id=str(invoice.pk),
                               payload={"invoice_id": str(invoice.pk)})
```

`OutboxEvent` is an ordinary table. Because the event row and the status change commit together, neither can exist without the other. This is the **outbox pattern** (`week4_architecture/02_pubsub_messaging.md` §3). A worker reads the table, calls the provider with an idempotency key (a unique id that lets the provider recognise a repeated request), and then opens a second short transaction to write `paid` or `failed`.

**`transaction.on_commit(fn)`** is the light version. Django runs `fn` only after the outermost transaction commits, and never if it rolls back:

```python
from functools import partial

with transaction.atomic():
    order = place_order(customer, lines)
    transaction.on_commit(partial(send_confirmation.delay, order.pk))   # a Celery task
```

*Celery* is the most used job queue for Python; `.delay()` sends a job to its workers. Anything that leaves the database belongs in `on_commit`: emails, webhooks, jobs. Otherwise a rolled-back payment still sends "payment confirmed", or a worker looks for a row that isn't committed yet and doesn't find it.

`on_commit` has one gap. If the process dies between commit and callback, the job is lost. If that's not acceptable, use the outbox.

One surprise in tests: `TestCase` wraps each test in a transaction that is rolled back, so callbacks never run. Use `with self.captureOnCommitCallbacks(execute=True):` around the code under test.

**Optimistic concurrency** is the alternative to holding a lock while a *person* edits. You can't keep a row locked while a dispatcher goes to lunch with the form open. Keep a `version` column and make the update conditional on it:

```python
updated = WorkOrder.objects.filter(pk=pk, version=expected).update(status="completed", version=F("version") + 1)
if updated == 0:
    raise Conflict("Someone changed this work order first")     # reload, retry or return 409
```

`expected` is the version that the form was loaded with. `update()` returns the number of changed rows. If somebody saved in between, the version is higher, no row matches, and the result is 0. It's compare-and-swap in SQL: no lock is held between reading and writing, and the loser finds out. Use it when conflicts are rare. Use `select_for_update()` when they are common and the critical section is short.

### 3.8 Migrations: changing a table that is in use

A **migration** is a Python file that describes one step of the schema's history, for example "add the column `priority`". Three commands matter:

| Command | What it does |
|---|---|
| `python manage.py makemigrations` | Compares your models with the state described by the existing migration files (not with the database) and writes a new file |
| `python manage.py sqlmigrate orders 0002` | Prints the SQL of one migration without running it. Read it before every production change |
| `python manage.py migrate` | Runs the migrations that are missing in the table `django_migrations` |

On PostgreSQL each migration runs in a transaction, so a failed one leaves nothing half-done. MySQL can't roll back schema changes.

Autogenerated doesn't mean safe. Three typical problems:

**1. The lock.** `ALTER TABLE` needs an exclusive lock on the table. Adding a column with a constant default takes milliseconds since PostgreSQL 11, because existing rows aren't rewritten. The danger is *waiting* for the lock. If a report has been reading the table for ten minutes, the `ALTER` waits behind it, and **every new query waits behind the `ALTER`**. The site stops. Set `lock_timeout` (for example `SET lock_timeout = '2s'`) for the migration connection: the migration then fails quickly and you try again.

Creating an index normally blocks writes until it is finished. PostgreSQL has a slower variant that doesn't:

```python
# orders/migrations/0003_order_status_idx.py
from django.contrib.postgres.operations import AddIndexConcurrently
from django.db import migrations, models


class Migration(migrations.Migration):
    atomic = False                                      # CREATE INDEX CONCURRENTLY can't run in a transaction
    dependencies = [("orders", "0002_order_priority")]
    operations = [
        AddIndexConcurrently("order", models.Index(fields=["status"], name="order_status_idx")),
    ]
```

**2. Old code and new schema run together.** During a rolling deployment, version 1 and version 2 of the application serve requests at the same time. Suppose version 2 adds `priority = IntegerField(default=0)`. The SQL is:

```sql
ALTER TABLE orders_order ADD COLUMN priority integer DEFAULT 0 NOT NULL;
ALTER TABLE orders_order ALTER COLUMN priority DROP DEFAULT;
```

Django drops the database default, because it fills defaults in Python. But version 1 doesn't know the column. Its `INSERT` has no value for it, and the database answers with a `NOT NULL` error. The fix is `db_default=0` (since Django 5.0), which keeps the default in the database.

(A `PositiveIntegerField` would also add `CHECK (priority >= 0)`. PostgreSQL verifies a new check by scanning the whole table while it holds the lock, so on a big table add such a check separately: first as `NOT VALID`, then `VALIDATE CONSTRAINT`, which doesn't block writes.)

Removing a column has the mirror problem: version 1 still selects it. So a change that isn't purely additive takes several deployments. First *expand* (add the new, nullable or with `db_default`), then write both and backfill, then *contract* (remove the old). `week5_architecture/06_architecture_practices.md` §4 shows the five steps.

**3. Data migrations.** `RunPython` runs a function, for example to fill a new column:

```python
# orders/migrations/0004_fill_priority.py
from django.db import migrations


def fill(apps, schema_editor) -> None:
    Order = apps.get_model("orders", "Order")           # the model as it was at this point in history
    batch = Order.objects.filter(priority=0, total_rappen__gte=100_000)
    while ids := list(batch.values_list("pk", flat=True)[:1000]):
        Order.objects.filter(pk__in=ids).update(priority=1)


class Migration(migrations.Migration):
    atomic = False                                      # each batch commits on its own
    dependencies = [("orders", "0003_order_status_idx")]
    operations = [migrations.RunPython(fill, reverse_code=migrations.RunPython.noop)]
```

- Use `apps.get_model`, not an import. The imported class is today's version, and next year it will have columns that don't exist at this point of the history.
- **Without `reverse_code` the migration is irreversible**: `migrate orders 0003` fails with `IrreversibleError`. `noop` says "nothing to undo".
- Work in batches. One `UPDATE` over ten million rows keeps all of them locked until it ends.

### 3.9 Signals — and why to be wary

A **signal** is Django's version of the observer pattern: code registers a function, and Django calls it when something happens. The most used ones are `pre_save`, `post_save`, `pre_delete` and `post_delete`.

```python
# orders/signals.py
from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import Order


@receiver(post_save, sender=Order)
def on_order_saved(sender: type[Order], instance: Order, created: bool, **kwargs: object) -> None:
    print("order saved", instance.pk, "new" if created else "changed")
```

The decorator runs only if the module is imported. The usual place is the method `ready()` of the configuration class in the app's `apps.py`. It contains one line: `from . import signals`.

> "Signals are Django's observer implementation, and they're the feature I'm most cautious about. They create **invisible control flow**: a developer reading `order.save()` has no indication that five things happen afterwards. They run **synchronously, inside whatever transaction is open**, so they extend its duration and the time locks are held. And they're easy to make circular: a `post_save` handler that saves the same object calls itself.
>
> **They're the same trade-off as database triggers**: right when the behaviour must happen regardless of the call path, wrong for business logic that belongs in an explicit service call. If I'm sending an email or calling an API directly from a signal, that's wrong. **And `bulk_create` and `QuerySet.update()` don't fire them at all, so any rule that depends on a signal is silently skipped in bulk paths.**"

Good uses: reacting to a model you don't own (a third-party app), or clearing a cache entry after `post_save`. For your own code, a function `place_order()` that does its five steps in five visible lines is better. Triggers are covered in `week1_databases/05_schema_triggers_sp.md` §4; unlike signals, they also run for bulk statements and for changes made outside Django.

### 3.10 The admin: a back office for one page of code

The admin is the reason many teams choose Django. From your models it generates a website for staff to list, search, filter, edit and delete rows, with login, permissions and a history of changes.

```python
# orders/admin.py
from django.contrib import admin

from .models import Customer, Item, Order


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    search_fields = ["name", "email"]


class ItemInline(admin.TabularInline):
    model = Item                                        # edit the items on the order's page
    extra = 0                                           # no empty extra rows


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ["id", "customer_email", "status", "total_rappen", "created_at"]
    list_filter = ["status", "created_at"]
    search_fields = ["customer__name", "customer__email"]
    list_select_related = ["customer"]                  # JOIN, otherwise N+1 in customer_email
    autocomplete_fields = ["customer"]                  # search box instead of a list of 50,000 customers
    readonly_fields = ["total_rappen", "created_at"]
    inlines = [ItemInline]

    @admin.display(ordering="customer__email")
    def customer_email(self, order: Order) -> str:
        return order.customer.email
```

Create a login with `python manage.py createsuperuser` and open `/admin/`.

The admin can have an N+1 too. If `list_display` contains a foreign key field, Django adds the JOIN itself. If it contains a *method* that follows a relation, like `customer_email`, Django can't know that, and you need `list_select_related`.

Where the admin ends: it edits **rows**, not business operations. Changing `status` to "cancelled" in the form doesn't refund anything. Make such fields read-only and offer an *admin action* that calls your service function. And it's for trusted staff only. Don't build the customer area with it.

### 3.11 Forms, auth, cache, background tasks

- **Forms and `ModelForm`** validate posted data and render the HTML inputs. `form.is_valid()` runs the checks, `form.cleaned_data` has the converted values. One surprise: **`Model.save()` alone doesn't validate.** Only `full_clean()` does, and a `ModelForm` calls it for you. Rules that must always hold belong in database constraints.
- **Auth** gives you users, groups, permissions, password hashing and sessions. `@login_required` protects a function view, `LoginRequiredMixin` a class-based one. `user.has_perm("orders.change_order")` checks a permission. Decide on a custom user model (`AUTH_USER_MODEL`) *before* the first migration, because changing it later is painful.
- **Cache framework:** `cache.set("key", value, timeout=60)` and `cache.get("key")` on top of Redis, Memcached or memory. `@cache_page(60)` stores the response of a whole view. The default backend is local memory, separate in each process, so with four workers you have four caches.
- **Tasks framework** (`django.tasks`, since Django 6.0, December 2025). `@task` marks a function and `.enqueue()` starts it in the background. It gives Django a standard *API*, but it ships only two backends for development and tests: one runs the task immediately, the other only records it. In production you still need workers: a third-party backend that uses the database, or Celery when you need retries, schedules and chains of jobs.

### 3.12 Django REST Framework: JSON APIs

Django itself returns HTML easily and JSON only by hand. **Django REST Framework** (DRF) adds what an API needs. The central piece is the **serializer**: it validates incoming JSON and converts model objects to JSON.

For this example, `Customer` also has the field `user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)`.

```python
# orders/api.py
from rest_framework import mixins, permissions, routers, serializers, viewsets

from .models import Item, Order
from .services import place_order                       # the function of §3.6


class ItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = Item
        fields = ["sku", "quantity"]
        extra_kwargs = {"quantity": {"min_value": 1}}


class OrderSerializer(serializers.ModelSerializer):
    items = ItemSerializer(many=True, allow_empty=False)

    class Meta:
        model = Order
        fields = ["id", "status", "total_rappen", "created_at", "items"]
        read_only_fields = ["status", "total_rappen", "created_at"]

    def validate_items(self, items: list[dict]) -> list[dict]:
        if len({item["sku"] for item in items}) != len(items):
            raise serializers.ValidationError("each sku may appear only once")
        return items


class OrderViewSet(mixins.CreateModelMixin, mixins.RetrieveModelMixin,
                   mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return (Order.objects.filter(customer__user=self.request.user)     # only your own orders
                .prefetch_related("items").order_by("-created_at"))        # no N+1 in the serializer

    def perform_create(self, serializer: OrderSerializer) -> None:
        lines = {item["sku"]: item["quantity"] for item in serializer.validated_data["items"]}
        serializer.instance = place_order(self.request.user.customer, lines)


router = routers.DefaultRouter()
router.register("orders", OrderViewSet, basename="order")                  # urls.py: include(router.urls)
```

A **viewset** groups the actions of one resource. The three mixins provide `create`, `retrieve` and `list`; without the update and delete mixins, `PUT` and `DELETE` get 405. The **router** creates the paths `/orders/` and `/orders/{pk}/`.

The path of `POST /orders/` through DRF:

1. **Authentication:** who is this? (session, token or JWT)
2. **Permissions:** may they do it at all? If not, 403, or 401 when nobody is logged in and the scheme supports it.
3. **Throttling:** too many calls? Then 429. DRF stores its counters in the cache, so with the default local-memory cache each worker process counts separately. Use Redis.
4. **Validation** by the serializer. Errors give 400 with the messages for each field. `read_only_fields` in the body are ignored, so a client can't set `status` to `paid`.
5. **`perform_create`** calls the service. The view contains no business rule.
6. The serializer turns the order into JSON, status 201.

Two mistakes to name in an interview. First, **`get_queryset` is a security boundary**: with `Order.objects.all()`, user A can read `/orders/17/` of user B by guessing the number. OWASP calls this class of error *broken access control*. Second, **nested serializers hide N+1**: `items` queries per order unless the view prefetches.

### 3.13 Async Django, honestly

Django has async views (`async def`), and the ORM has async methods with the prefix `a`: `await Order.objects.aget(pk=1)`, `async for order in qs`. Under the hood, the ORM still runs the query in a thread, and `transaction.atomic()` doesn't work in async code. Put the transactional block in a normal function and call it with `await sync_to_async(function)(...)` from `asgiref.sync`.

So async views pay off when a view waits for several external HTTP calls at the same time. They don't make database-heavy pages faster. One synchronous middleware in the list also costs an extra thread per request.

### 3.14 The section in one minute

- Request: server → middleware down → URLconf → view → ORM → template or serializer → middleware up. Order matters: session before auth.
- QuerySets are lazy. Slicing builds; iteration, `len`, `bool`, `list` execute. `exists()` and `count()` when you don't need rows.
- N+1: `select_related` = JOIN for single-valued relations; `prefetch_related` = second query with `IN` for multi-valued ones. Pin the number with `assertNumQueries`.
- `F()` for atomic updates, `update_fields` to write only what changed, `bulk_create` skips `save()` and signals.
- `atomic()` protects only the database. No remote calls inside; use `on_commit` or an outbox. Catch database errors only around an inner `atomic()`.
- Migrations: read `sqlmigrate`, set a lock timeout, build indexes concurrently, and expand and contract across deployments.
- Signals: invisible and skipped by bulk operations. Prefer an explicit service function.
- Admin for staff, DRF for APIs, and `get_queryset` limits what a user can see.

---

## 4. 🎯 Interview answers

**Q: "Explain MVC."** → §1.6, including the "presentation pattern, not an architecture" critique and the fat-controller failure.

**Q: "How does Django's MVT differ?"** → §2.3. Naming, not substance.

**Q: "What's the N+1 problem in Django and how do you fix it?"**
> "It's when you fetch N parents and then trigger a query per parent by touching a related object. Fixes are `select_related` for forward single-valued relations, which does a SQL JOIN, and `prefetch_related` for multi-valued ones, which runs a second query with an `IN` clause and joins in Python. You use the second because a JOIN would multiply the parent rows.
>
> **How I'd catch it matters more than the fix:** `django-debug-toolbar` in development shows query counts per page, and in tests I'd use `assertNumQueries`, so an N+1 regression fails CI instead of being discovered in production. And `pg_stat_statements` to catch what slipped through. Since 6.1 there's also `FETCH_RAISE`, which turns a hidden query into an exception."

**Q: "When would you choose Django over FastAPI?"**
> "Django when there's a real data model and internal users. The admin alone saves weeks, and auth, permissions and migrations are solved problems I shouldn't rebuild. FastAPI for an API-first service, especially with a lot of concurrent I/O, where Pydantic validation from type hints and generated OpenAPI are the win. **The thing I'd flag is that Django's async support is real but partial.** The ORM has async methods, but they run in threads, transactions don't work in async code, and much of the ecosystem is synchronous. So 'Django is async' is more nuanced than it sounds."

**Q: "You charge a card and save the order. Where does the transaction go?"**
> "Not around the charge. A transaction can't roll back a payment provider, and it would hold the row lock for as long as the provider takes. I'd commit the state 'payment pending' together with an outbox row in one short transaction. A worker makes the call with an idempotency key and records the result in a second transaction. If a lost message is acceptable, `transaction.on_commit` is the lighter version."

**Q: "How do you add a required column to a table with 50 million rows?"**
> "In steps that work with old and new code at the same time. First the column with a database default (`db_default` in Django), or nullable. That's a metadata change in PostgreSQL, so it's fast, but it needs an exclusive lock for a moment, so I set a lock timeout. Then code that writes it, then a backfill in batches. If the column was nullable, `NOT NULL` comes last. Setting it directly scans the table under the lock, so I first add `CHECK (col IS NOT NULL) NOT VALID` and validate it in a second step, which doesn't block writes. I read `sqlmigrate` before running anything."

---

## 5. Lab

**Goal:** see the query counts, the lost update, the silent bulk paths and the rollback behaviour with your own eyes. **Time:** about 90 minutes. **You need** `uv` and Python 3.12 or newer. SQLite is enough, and nothing else has to be installed.

### 5.1 Setup

```bash
uv init --python 3.14 shop && cd shop
uv add "django>=6.1"
uv run django-admin startproject config .        # the dot: create it in this folder
uv run python manage.py startapp orders
```

1. Add `"orders"` to the list `INSTALLED_APPS` in `config/settings.py`.
2. Copy the three models of §2.2 into `orders/models.py`.
3. Create `config/middleware.py` with the class of §3.2, and add `"config.middleware.RequestStatsMiddleware"` as the **first** entry of `MIDDLEWARE`.
4. Create the tables:

```bash
uv run python manage.py makemigrations orders
uv run python manage.py sqlmigrate orders 0001      # read the SQL
uv run python manage.py migrate
```

The second command prints the `CREATE TABLE` statements with your unique and check constraints. If `makemigrations` says "No installed app with label 'orders'", step 1 is missing.

### 5.2 Watch N+1 over HTTP

Replace the content of two files:

```python
# orders/views.py
from django.http import HttpRequest, JsonResponse

from .models import Order


def order_list(request: HttpRequest) -> JsonResponse:
    orders = Order.objects.all()
    return JsonResponse({"orders": [{"id": o.pk, "customer": o.customer.name} for o in orders]})
```

```python
# config/urls.py
from django.contrib import admin
from django.urls import path

from orders.views import order_list

urlpatterns = [path("admin/", admin.site.urls), path("orders/", order_list)]
```

Create data. `manage.py shell` starts Python with Django loaded, and `-c` runs one string:

```bash
uv run python manage.py shell -c "
from orders.models import Customer, Order
cs = Customer.objects.bulk_create([Customer(name=f'C{i}', email=f'c{i}@example.com') for i in range(20)])
Order.objects.bulk_create([Order(customer=cs[i % 20]) for i in range(200)])
print(Order.objects.count())
"
uv run python manage.py runserver
```

It prints `200`, and the server starts on port 8000. In a second terminal run `curl -s http://127.0.0.1:8000/orders/ | head -c 80`. The server's terminal shows a line like this (your time will differ):

```text
GET /orders/: 201 queries, 48.3 ms
```

**Fix it:** change `Order.objects.all()` to `Order.objects.select_related("customer")`. The server reloads by itself. Call it again and expect `1 queries`. Write down both numbers and both times.

### 5.3 Pin everything with tests

Put this into `orders/tests.py`. Before you run it, write down the number you expect in each test.

```python
# orders/tests.py
from django.db import transaction
from django.db.models import F
from django.db.models.signals import post_save
from django.test import TestCase

from .models import Customer, Item, Order


class QueryCountTests(TestCase):
    @classmethod
    def setUpTestData(cls) -> None:                     # runs once for the class
        customers = Customer.objects.bulk_create(
            [Customer(name=f"C{n}", email=f"c{n}@example.com") for n in range(10)]
        )
        orders = Order.objects.bulk_create([Order(customer=customers[n % 10]) for n in range(50)])
        Item.objects.bulk_create(
            [Item(order=order, sku=f"SKU-{n}", quantity=1) for order in orders for n in range(3)]
        )

    def test_n_plus_one_single_valued(self) -> None:
        with self.assertNumQueries(51):                 # 1 for the orders + 50 for the customers
            [order.customer.name for order in Order.objects.all()]

    def test_select_related(self) -> None:
        with self.assertNumQueries(1):
            [order.customer.name for order in Order.objects.select_related("customer")]

    def test_n_plus_one_multi_valued(self) -> None:
        with self.assertNumQueries(51):
            [len(order.items.all()) for order in Order.objects.all()]

    def test_prefetch_related(self) -> None:
        with self.assertNumQueries(2):
            [len(order.items.all()) for order in Order.objects.prefetch_related("items")]


class WriteTests(TestCase):
    def setUp(self) -> None:
        self.customer = Customer.objects.create(name="Ana", email="ana@example.com")
        self.order = Order.objects.create(customer=self.customer, total_rappen=0)

    def test_lost_update(self) -> None:
        first = Order.objects.get(pk=self.order.pk)     # two requests read the same row
        second = Order.objects.get(pk=self.order.pk)
        first.total_rappen += 10
        first.save()
        second.total_rappen += 10
        second.save()
        self.order.refresh_from_db()                    # read the row again
        self.assertEqual(self.order.total_rappen, 10)   # one addition is lost

    def test_f_expression(self) -> None:
        for _ in range(2):
            Order.objects.filter(pk=self.order.pk).update(total_rappen=F("total_rappen") + 10)
        self.order.refresh_from_db()
        self.assertEqual(self.order.total_rappen, 20)

    def test_bulk_paths_skip_signals(self) -> None:
        seen: list[int] = []

        def handler(sender: type[Order], instance: Order, **kwargs: object) -> None:
            seen.append(instance.pk)

        post_save.connect(handler, sender=Order)
        self.addCleanup(post_save.disconnect, handler, sender=Order)
        Order.objects.create(customer=self.customer)
        self.assertEqual(len(seen), 1)
        Order.objects.bulk_create([Order(customer=self.customer), Order(customer=self.customer)])
        Order.objects.update(status=Order.Status.PAID)
        self.assertEqual(len(seen), 1)                  # nothing new

    def test_on_commit_after_rollback(self) -> None:
        sent: list[str] = []
        with self.captureOnCommitCallbacks(execute=True):
            try:
                with transaction.atomic():
                    transaction.on_commit(lambda: sent.append("order confirmed"))
                    raise RuntimeError("payment failed")
            except RuntimeError:
                pass
        self.assertEqual(sent, [])                      # rolled back, so nothing was sent
```

```bash
uv run python manage.py test
```

Expected: `Ran 8 tests` and `OK`. If a query count differs, `assertNumQueries` prints the captured queries. Read them: the repeated line shows you which relation is loaded in the loop.

### 5.4 Two experiments

**Order of middleware.** Create a login with `uv run python manage.py createsuperuser`. Then move `RequestStatsMiddleware` to the end of the list, open `/admin/`, log in and compare the numbers with the first position. At the end of the list it no longer measures what the layers above do, for example saving the session on the way out.

**The plan.** Run this in `uv run python manage.py shell`:

```python
from orders.models import Order

print(Order.objects.filter(customer_id=1).order_by("-created_at").explain())
print(Order.objects.filter(status="pending").explain())
```

On SQLite the first plan contains `SEARCH orders_order USING INDEX …`: the index of `Meta.indexes` finds the rows and has them in the right order. The second contains `SCAN orders_order`, which means every row is read. An index on `status` wouldn't help here, because all orders are pending. `week1_databases/03_indexes.md` §5 explains why.

**What to conclude.** A correct page can hide 200 queries, and only a count shows them. A read followed by `save()` loses updates. A rule in a signal doesn't exist for bulk operations. Next: drill D9.1 in `practice/U09_operations.md` repeats the rollback experiment with 100 payments.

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
13. Why must a payment provider not be called inside `transaction.atomic()`? What do you do instead?
14. You catch an `IntegrityError` inside `atomic()` and the next query fails. Why, and what's the fix?
15. Why can adding a column with `default=0` break a rolling deployment?
16. In DRF, why is `get_queryset` a security boundary?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** It separates data and rules (model), presentation (view) and input handling (controller), so that each can change alone. The same model can serve an HTML page, a JSON API and a script without copying the rules.

**2.** Controllers that contain the business logic: long functions that can only be tested through HTTP and whose rules are copied into workers and scripts. In DDD terms it's the anemic domain model: the model classes only hold data and the behaviour is elsewhere.

**3.** A driving adapter. It translates an HTTP request into a call to one application service and translates the result back.

**4.** Model = Model. Controller = Django's View. View = Django's Template. The URLconf decides which view runs, and Django's authors say that the framework itself plays the controller.

**5.** Requests pass the list from top to bottom, responses from bottom to top. `SessionMiddleware` must come before `AuthenticationMiddleware`, because the user's id is in the session. `SecurityMiddleware` stands near the top, so that a redirect to HTTPS happens before other work. A third example: `GZipMiddleware` must be above layers that change the body.

**6.** When the data is needed: iteration, `list()`, `len()`, `bool()` or `if`, `repr()`, an index such as `qs[0]`, or a slice with a step. `get`, `first`, `count`, `exists` and `aggregate` run at once. `filter`, `order_by` and a plain slice `qs[:20]` only build a new QuerySet.

**7.** `select_related` for foreign keys and one-to-one relations: one query with a JOIN, and since each row has at most one partner, no rows are multiplied. `prefetch_related` for reverse foreign keys and many-to-many: a second query with `IN`, joined in Python, because a JOIN would repeat the parent for every child.

**8.** In development with `django-debug-toolbar` or a middleware that counts queries. In CI with `assertNumQueries` around the request or the loop. In production with `pg_stat_statements`, where the query shows up with a very high number of calls.

**9.** It prevents the lost update: two processes read the same value, both add in Python and the second write overwrites the first. With `F()`, the read and the write happen inside one `UPDATE`, and the row lock puts the two updates in order.

**10.** The model's own `save()` method, the `pre_save` signal and the `post_save` signal. So everything you built on them is skipped as well: audit rows, cache clearing, computed fields. (Validation with `full_clean()` doesn't run either, but plain `save()` doesn't call it either.)

**11.** The code that calls `save()` doesn't show that something else happens. Handlers run synchronously in the open transaction, can call each other in circles, and are skipped by `bulk_create` and `update()`. The database analogue is a trigger, which does run for bulk statements.

**12.** Django when there is a relational data model, staff who need an admin, and a need for auth, permissions and migrations. FastAPI for an API-only service with much concurrent I/O. The caveat: Django's ORM has async methods, but they run in threads, and transactions don't work in async code.

**13.** The row lock and the connection are held while the provider answers, so other requests wait. And a rollback can't undo the charge. Commit "payment pending" and an outbox row, let a worker call the provider with an idempotency key, and store the result in a second transaction.

**14.** The error broke the whole transaction, so Django refuses further queries with `TransactionManagementError`. Put an inner `atomic()` around the statement that may fail. It creates a savepoint, and only the work after it is rolled back.

**15.** Django drops the database default after adding the column. The old version, still running, inserts rows without the new column and violates `NOT NULL`. Use `db_default`, or add the column as nullable first and set `NOT NULL` in a later deployment.

**16.** It decides which rows the list, detail, update and delete actions can find. If it returns all rows, a logged-in user can open another customer's order by changing the number in the URL. Filter by the current user or tenant there, and the foreign row is a 404.

</details>

**Tomorrow: FastAPI internals and API design.**
