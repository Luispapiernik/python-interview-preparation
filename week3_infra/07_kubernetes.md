# Day 20b — Kubernetes for Backend Engineers

> **Why this session was added:** the original program mentioned Kubernetes only in passing, yet most Swiss product companies run on it, and banks and insurers in particular run **OpenShift** (Red Hat's Kubernetes distribution). You won't be asked to administer a cluster as a backend engineer, but you *will* be asked how your service behaves on one: how it's deployed, how it scales, how it shuts down without dropping requests, why it was `OOMKilled`, and why the database ran out of connections after autoscaling. That's this session.

---

## 1. What Kubernetes does, in one paragraph

You describe the **desired state** — "3 copies of this container image, each with 512 MiB of memory, reachable at the name `payments-api`" — as YAML objects stored in the cluster's API server. **Controllers** run continuous reconciliation loops that compare desired with actual state and act: start a missing pod, reschedule pods from a dead node, replace pods during a rollout. The **scheduler** decides which node runs each pod; the **kubelet** on every node starts the containers and reports back. It's the same declarative idea as Terraform (Day 17), applied continuously to running workloads instead of once to infrastructure.

---

## 2. The objects you must know

| Object | What it is | You use it for |
|---|---|---|
| **Pod** | One or more containers sharing a network namespace (same IP, `localhost`) and volumes. The unit of scheduling. **Ephemeral** — never create them by hand | — (created by the objects below) |
| **Deployment** | Keeps N identical, stateless pods running from a template; manages rolling updates through ReplicaSets | Your API and workers |
| **StatefulSet** | Pods with stable names (`db-0`, `db-1`) and their own persistent volumes, started in order | Databases, brokers — usually you use a managed service instead |
| **Job / CronJob** | Run to completion, once or on a schedule | Migrations, nightly reconciliation |
| **Service** | A stable virtual IP and DNS name in front of a changing set of pods (selected by labels); load-balances across the *ready* ones | `http://payments-api:8000` from other pods |
| **Ingress / Gateway API** | HTTP routing from outside the cluster to Services (hosts, paths, TLS) | The public entry point |
| **ConfigMap / Secret** | Configuration and credentials injected as environment variables or files | Settings, DB passwords |
| **HorizontalPodAutoscaler** | Changes a Deployment's replica count from metrics (CPU, custom) | Scaling with load |
| **PodDisruptionBudget** | "Never take more than 1 of my pods down voluntarily at a time" | Surviving node drains and cluster upgrades |
| **Namespace** | A scope for names, permissions and quotas | Separating teams or environments |

**Service DNS:** inside the cluster, a Service `payments-api` in namespace `prod` is reachable as `payments-api` (same namespace) or `payments-api.prod.svc.cluster.local`. **Service types:** `ClusterIP` (default, internal only), `NodePort`, `LoadBalancer` (asks the cloud for an external load balancer).

**Ingress vs Gateway API:** Ingress is the original, now frozen API; the **Gateway API** is its successor (richer routing, roles for platform vs app teams). The widely used community `ingress-nginx` controller was retired in March 2026, which pushed many teams to Gateway API implementations.

---

## 3. A Deployment that behaves well

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: payments-api }
spec:
  replicas: 3
  selector: { matchLabels: { app: payments-api } }
  strategy:
    rollingUpdate: { maxSurge: 1, maxUnavailable: 0 }    # add one new pod before removing an old one
  template:
    metadata: { labels: { app: payments-api } }
    spec:
      terminationGracePeriodSeconds: 30
      containers:
        - name: api
          image: ghcr.io/acme/payments-api:3f9c2e1           # immutable tag (commit SHA)
          ports: [{ containerPort: 8000 }]
          env:
            - name: DATABASE_URL
              valueFrom: { secretKeyRef: { name: db, key: url } }
            - name: WEB_CONCURRENCY                          # workers set explicitly, not from cpu_count
              value: "2"
          resources:
            requests: { cpu: "500m", memory: "384Mi" }       # what the scheduler reserves
            limits:   { memory: "512Mi" }                    # above this → OOMKilled
          startupProbe:
            httpGet: { path: /health/live, port: 8000 }
            failureThreshold: 30
            periodSeconds: 2
          readinessProbe:
            httpGet: { path: /health/ready, port: 8000 }     # checks DB pool etc. — failing removes the pod from the Service
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /health/live, port: 8000 }      # "is the process stuck?" — failing RESTARTS the container
            periodSeconds: 10
          lifecycle:
            preStop:
              exec: { command: ["sleep", "5"] }              # let endpoint removal propagate (§4)
```

### Probes — three different questions

| Probe | Question | On failure |
|---|---|---|
| **startup** | "Has it finished starting?" — holds off the other probes for slow starters | keeps waiting, then restarts |
| **readiness** | "Can it take traffic *right now*?" | **removed from the Service** (no restart) |
| **liveness** | "Is the process alive or wedged?" | **container restarted** |

**The classic mistake:** checking the database in the *liveness* probe. When the database has a hiccup, every pod fails liveness, Kubernetes restarts all of them at once, they all reconnect at once — you've turned a 10-second database blip into a full outage. Dependencies belong in **readiness**; liveness should only fail if the process itself is broken.

### Requests, limits, OOMKilled and throttling

- **Requests** are what the scheduler reserves on a node; **limits** are hard caps enforced by the kernel (cgroups).
- **Exceed the memory limit → the container is killed** (`OOMKilled`, exit code 137) and restarted. No traceback. A leak shows up as a restart counter that keeps climbing.
- **Exceed the CPU limit → the container is throttled**, not killed: it's paused for the rest of each 100 ms period. Latency spikes with low average CPU are often throttling — many teams set CPU *requests* but no CPU *limit* for latency-sensitive services.
- **QoS:** requests = limits for every container → `Guaranteed` (last to be evicted under node pressure); requests < limits → `Burstable`; nothing set → `BestEffort` (first to go).
- **Python inside a pod still sees the node's CPU count** (`os.cpu_count()`), so set worker counts explicitly (Day 15, §7).

---

## 4. Shutting down without dropping requests

What happens when a pod is deleted (rollout, scale-down, node drain):

1. The pod is marked *Terminating*. **In parallel:** it's removed from the Service's endpoints (so load balancers stop sending new requests) **and** the kubelet starts shutting it down.
2. The kubelet runs the **`preStop` hook**, then sends **SIGTERM** to the containers.
3. After `terminationGracePeriodSeconds` (default 30 s) counted from the start of termination, anything still running gets **SIGKILL**.

The race in step 1 is the subtle part: endpoint removal takes a moment to reach every node and load balancer, so a pod can receive new requests for a few seconds *after* it was told to stop. If it exits immediately on SIGTERM, those requests fail. Hence the `preStop` sleep of a few seconds (an `exec` of `sleep` needs a `sleep` binary in the image — distroless images don't have one — so recent Kubernetes versions also offer a built-in `sleep` action) — the pod keeps serving while the world forgets about it, then gets SIGTERM, then drains in-flight requests and exits (Day 15 for the SIGTERM handler, P3.1 for the measured version).

> 🎯 **Say this:** "On SIGTERM the pod is removed from the Service at the same time as it's told to stop, and that removal isn't instant, so I add a short preStop delay, then handle SIGTERM by failing readiness, finishing in-flight requests and closing the pool — all inside the grace period. A rollout with `maxUnavailable: 0` plus that shutdown sequence gives zero failed requests."

---

## 5. Scaling — and what it does to your database

The **HorizontalPodAutoscaler** adjusts replicas so that average CPU (as a percentage of *requests*) or a custom metric (queue depth, requests per second) stays at a target:

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: { name: payments-api }
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: payments-api }
  minReplicas: 3
  maxReplicas: 12
  metrics:
    - type: Resource
      resource: { name: cpu, target: { type: Utilization, averageUtilization: 70 } }
```

The backend engineer's job is to make sure scaling out doesn't break what's behind the service:

- **Database connections:** 12 replicas × 2 workers × a pool of 10 = 240 connections, against a Postgres `max_connections` of 200 (Day 6). Cap `maxReplicas` with that arithmetic in mind, shrink per-pod pools, or put PgBouncer in front.
- **Workers scale on queue depth, not CPU.** A consumer waiting on I/O shows low CPU while the backlog grows — use a custom metric (or KEDA, which scales on queue length).
- **PodDisruptionBudget** (`minAvailable: 2`) keeps node drains during cluster upgrades from taking all replicas down at once.

---

## 6. Configuration, secrets and the rest

- **ConfigMaps and Secrets** become environment variables or mounted files. A Kubernetes `Secret` is only **base64-encoded**, not encrypted — protect it with RBAC, encryption at rest in etcd, and usually an external store (Vault, AWS Secrets Manager via the External Secrets Operator).
- **Helm** packages manifests as templated charts with values per environment; **Kustomize** patches plain YAML per environment. GitOps tools (**Argo CD**, Flux) continuously apply what's in Git — the Kubernetes version of "plan in the PR".
- **Managed Kubernetes:** EKS, GKE, AKS — and **OpenShift** on-premises or in the cloud, common in Swiss banking. OpenShift adds its own conventions (Routes, stricter default security: containers run as a random non-root UID, so images must not assume root or a fixed UID).
- **When not to use it:** a handful of services on AWS run more simply on ECS/Fargate or Lambda. Kubernetes pays off with many services, many teams, or portability requirements.

### `kubectl` you should be able to type

```bash
kubectl get pods -n prod -o wide                        # what's running, where, restarts
kubectl describe pod payments-api-7d9f…                 # events: OOMKilled, probe failures, scheduling problems
kubectl logs payments-api-7d9f… --previous              # logs of the container that crashed
kubectl rollout status deploy/payments-api              # watch a rollout
kubectl rollout undo deploy/payments-api                # roll back to the previous ReplicaSet
kubectl top pods                                        # CPU/memory use (metrics-server)
kubectl exec -it payments-api-7d9f… -- sh               # a shell inside (if the image has one)
kubectl port-forward svc/payments-api 8000:8000         # reach a ClusterIP service from your laptop
```

---

## 7. 🎯 Interview answers

**Q: "How would you deploy this service on Kubernetes?"**

> "A Deployment with at least three replicas behind a ClusterIP Service, exposed through the cluster's gateway. The image is tagged by commit SHA and promoted unchanged between environments. Each pod has memory requests and limits, a startup probe for slow boots, a readiness probe that checks it can serve — including its database pool — and a liveness probe that only checks the process itself, so a database blip doesn't restart everything. Rollouts use `maxUnavailable: 0`, and shutdown is graceful: a short preStop delay, then SIGTERM handling that drains in-flight requests. An HPA scales on CPU between bounds I've derived from the database's connection limit, and a PodDisruptionBudget keeps node drains from taking us down."

**Q: "A pod keeps restarting. How do you debug it?"**

> "`kubectl describe pod` first — the events and the last state tell me whether it was `OOMKilled`, a failed liveness probe, or the process exiting with an error. Then `kubectl logs --previous` for the crashed container's output. OOMKilled means a memory leak or a limit set too low; liveness failures under load often mean the probe is too strict or is checking a dependency; an immediate exit is usually configuration — a missing secret or a wrong database URL."

---

## 8. Lab (local, free)

1. Install **kind** or **minikube**; `kubectl apply` the Deployment and Service above with any small FastAPI image of yours (or `practice/harness/flaky_server.py` in a `python:3.13-slim` image).
2. `kubectl port-forward`, run `practice/harness/hammer.py … --timeline`, and do `kubectl rollout restart deploy/payments-api` mid-run. Count errors with and without the preStop sleep and a SIGTERM handler.
3. Set the memory limit to 64Mi and load the service until it's `OOMKilled`; find it in `describe`.
4. Put the database check into the liveness probe, stop the database, and watch every pod restart. Move it to readiness and repeat.

---

## 9. Self-check

1. What do controllers do, and how is that "declarative"?
2. Pod vs Deployment vs Service — one sentence each.
3. Readiness vs liveness vs startup probes — what happens on failure of each, and why must the database check not be in liveness?
4. Requests vs limits; what happens when a container exceeds its memory limit, and its CPU limit?
5. Walk through pod termination, including the race that the preStop sleep solves.
6. Why can autoscaling take the database down, and how do you prevent it?
7. Is a Kubernetes Secret encrypted?
8. Which `kubectl` commands do you use when a pod keeps restarting?
9. What's different about OpenShift that affects your container image?

```quiz
Q: During a database outage, every pod of your API restarts in a loop. Which configuration most likely causes this?
- [ ] The readiness probe checks the database
- [x] The liveness probe checks the database
- [ ] `maxUnavailable` is 0
> A failing liveness probe restarts the container. If liveness depends on the database, a database problem restarts every pod, and they all reconnect at once when it recovers. Dependencies belong in readiness, which only removes the pod from load balancing.
```

```quiz
Q: A container is killed with exit code 137 and `kubectl describe` shows `OOMKilled`. What happened?
- [ ] It exceeded its CPU limit
- [x] It exceeded its memory limit and the kernel killed it with SIGKILL
- [ ] The liveness probe failed
> Exit code 137 = 128 + 9 (SIGKILL). Exceeding a memory limit kills the container; exceeding a CPU limit only throttles it.
```
