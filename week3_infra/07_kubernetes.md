# Day 20b — Kubernetes for Backend Engineers

> **Why this session was added:** the original program mentioned Kubernetes only in passing, yet many Swiss product companies run on it, and banks and insurers in particular often run **OpenShift** (Red Hat's Kubernetes distribution). You won't be asked to administer a cluster as a backend engineer, but you *will* be asked how your service behaves on one: how it's deployed, how it scales, how it shuts down without dropping requests, why it was `OOMKilled`, and why the database ran out of connections after autoscaling. That's this session.

**What you need before starting.** `week3_infra/01_docker.md`: images, namespaces, cgroups, SIGTERM and PID 1. No Kubernetes knowledge is assumed.

**How to study it.** Two sittings: §1–§3 (how the system thinks, its objects, one good Deployment), then §4–§6 (shutdown, scaling, configuration, debugging). Then do the lab in §8 on your laptop. You can create the lab cluster first (§8.1) and try each command while you read.

**Version.** Kubernetes 1.38 is current (December 2026). There are about three minor releases per year, and each gets patches for about one year. So clusters must be upgraded regularly, and your pods will be moved to other machines regularly too. Everything below works on all supported versions.

---

## 1. What Kubernetes does, in one paragraph

### 1.1 The problem: one machine is not enough

With Docker Compose your payments API runs on one server. Now consider an ordinary month:

- The server fails at 3 a.m. Somebody must start the containers elsewhere.
- Traffic triples on the last working day. Somebody must start more copies, find machines with free memory, and tell the load balancer about them.
- You deploy twice a day. Somebody must replace old containers by new ones without interrupting requests.
- A process hangs. Somebody must notice and restart it.

**Kubernetes** (often written *K8s*) is that somebody. It is a **container orchestrator**: it takes many machines, treats them as one pool of CPU and memory, and keeps your containers running on it.

### 1.2 The central idea: desired state and control loops

You do not tell Kubernetes *what to do* ("start a container on machine 7"). You tell it *what should be true* ("three copies of this image exist"). This is the **desired state**. Programs called **controllers** then repeat one loop forever: read the desired state, look at the actual state, do something to reduce the difference. This is **reconciliation**.

The idea fits into a few lines of Python:

```python
import itertools

desired = {"replicas": 3}                         # what you wrote in the YAML
pods: set[str] = set()                            # what really runs
numbers = itertools.count(1)


def reconcile() -> str:
    """Compare desired and actual state, then make one step in the right direction."""
    if len(pods) < desired["replicas"]:
        name = f"pod-{next(numbers)}"
        pods.add(name)
        return f"created {name}"
    if len(pods) > desired["replicas"]:
        name = max(pods)
        pods.remove(name)
        return f"deleted {name}"
    return "nothing to do"


for tick in range(1, 10):
    if tick == 5:
        pods.discard("pod-2")                     # a node dies and takes pod-2 with it
    if tick == 7:
        desired["replicas"] = 2                   # somebody applies a new YAML
    action = reconcile()
    print(f"tick {tick}: {action:15} running={sorted(pods)}")
```

Output:

```text
tick 1: created pod-1   running=['pod-1']
tick 2: created pod-2   running=['pod-1', 'pod-2']
tick 3: created pod-3   running=['pod-1', 'pod-2', 'pod-3']
tick 4: nothing to do   running=['pod-1', 'pod-2', 'pod-3']
tick 5: created pod-4   running=['pod-1', 'pod-3', 'pod-4']
tick 6: nothing to do   running=['pod-1', 'pod-3', 'pod-4']
tick 7: deleted pod-4   running=['pod-1', 'pod-3']
tick 8: nothing to do   running=['pod-1', 'pod-3']
tick 9: nothing to do   running=['pod-1', 'pod-3']
```

There is no code for "a node died" or "somebody scaled down". The loop only sees a difference and corrects it. It does not matter *why* the difference exists, or whether the controller itself was restarted in between. That is why Kubernetes heals itself.

Two consequences for you:

- **Manual changes do not last.** If you delete a pod, a controller creates another. If you want fewer pods, change the desired state.
- **Commands return before the work is done.** `kubectl apply` stores the wish. Whether it came true is a separate question (§3.5).

### 1.3 The parts of a cluster

A **cluster** is a set of machines called **nodes**. A few run the **control plane**, which decides. The others are **worker nodes**, which run your containers.

```text
  you: kubectl / CI pipeline
        |  HTTPS
        v
 +------------------ control plane -------------------+
 |  API server  <---->  etcd (database of all objects)|
 |     ^   ^                                          |
 |     |   +---- controller manager (control loops)   |
 |     +-------- scheduler (chooses a node per pod)   |
 +-----^----------------------------------------------+
       |  every node watches the API server
 +-----+--------- worker node ------+   +--- worker node ---+
 | kubelet  -> containerd -> pods   |   | kubelet, pods ... |
 | kube-proxy (Service routing)     |   | kube-proxy        |
 +----------------------------------+   +-------------------+
```

| Part | Job |
|---|---|
| **API server** | The only door. Everybody, including the internal parts, reads and writes objects through its HTTP API. It checks identity, permissions and validity |
| **etcd** | A distributed key-value database that stores all objects. Losing it means losing the cluster's memory |
| **Controller manager** | Runs the built-in control loops: for Deployments, Jobs, nodes and so on |
| **Scheduler** | Assigns each new pod to a node with enough free resources |
| **kubelet** | The agent on every node. Starts containers through the container runtime (usually containerd), runs the health probes, reports the status |
| **kube-proxy** | Writes the network rules on each node that make Services work (§2.4). Some network plug-ins replace it |

If the control plane is down, running containers continue and still serve traffic. But nothing is repaired, scheduled or deployed.

With a managed service (EKS on AWS, GKE on Google Cloud, AKS on Azure), the provider runs the control plane.

### 1.4 The section in one minute

You describe the **desired state** — "3 copies of this container image, each with 512 MiB of memory, reachable at the name `payments-api`" — as YAML objects stored in the cluster's API server. **Controllers** run continuous reconciliation loops that compare desired with actual state and act: start a missing pod, replace pods from a dead node, replace pods during a rollout. The **scheduler** decides which node runs each pod; the **kubelet** on every node starts the containers and reports back. It's the same declarative idea as Terraform (Day 17), applied continuously to running workloads instead of at the moment you run a command.

---

## 2. The objects you must know

### 2.1 The shape of every object

Everything in Kubernetes is an **object** with the same four top-level fields. Here is the smallest useful one, a **namespace**: a named area of the cluster that separates teams or environments. Names must be unique only within a namespace, and permissions and quotas can be set per namespace.

```yaml
apiVersion: v1            # which API group and version defines this type
kind: Namespace           # the type
metadata:                 # identity: name, namespace, labels
  name: payments
  labels:
    team: payments
# most objects also have:
# spec:    the desired state, written by you
# status:  the actual state, written by Kubernetes
```

**Labels** are free key-value pairs on an object. A **selector** is a search for labels. This is how objects find each other: a Service does not list its pods; it says "all pods with the label `app: payments-api`". Pods can come and go, and the search is always current. ⚠️ If a selector and the labels do not match, you get no error. You get a Service without pods.

The command-line tool is **kubectl**. `kubectl apply -f file.yaml` sends objects to the API server, which creates or updates them. `-n payments` selects the namespace.

### 2.2 Pod

A **Pod** is one or more containers that run together on one node. They share a network namespace, so they have one IP address and can talk over `localhost`, and they can share volumes. It is the unit that is scheduled.

Usually a pod has one main container. There are two reasons to add others:

- An **init container** runs to its end before the main container starts, for example to download a file.
- A **sidecar** runs next to the main container, for example a proxy or a log shipper. In YAML it is an init container with `restartPolicy: Always`.

A pod is **ephemeral**, which means it is made to be replaced. It is never moved. If its node dies, a *new* pod with a new name and a new IP address is created elsewhere. So you almost never create pods yourself; you let one of the next objects do it.

### 2.3 The workload objects

| Object | What it is | You use it for |
|---|---|---|
| **Deployment** | Keeps N identical, stateless pods running from a template; manages rolling updates | Your API and workers |
| **StatefulSet** | Pods with stable names (`db-0`, `db-1`) and their own persistent volumes, started in order | Databases, brokers — often you use a managed service instead |
| **DaemonSet** | One pod on every node | Log collectors, monitoring agents |
| **Job** | Runs pods until a given number finish successfully | Database migrations |
| **CronJob** | Creates a Job on a schedule | Nightly reconciliation |

**Deployment.** It does not create pods directly. For each version of the pod template it creates a **ReplicaSet**, whose only job is "keep N pods of exactly this template". The chain is Deployment → ReplicaSet → Pods. During an update, two ReplicaSets exist, one growing and one shrinking. You can see it in the names: `payments-api-7d9f8b6c5d-x2k4q` is Deployment, hash of the template, random suffix. The full YAML is in §3.

**Job and CronJob.** A Deployment restarts a container even when it ends successfully, because it is supposed to run forever. For work that ends, use a Job:

```yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: reconcile-settlements
spec:
  schedule: "30 2 * * *"            # minute hour day month weekday: every day at 02:30
  timeZone: "Europe/Zurich"         # otherwise the control plane's time zone, usually UTC
  concurrencyPolicy: Forbid         # skip a run if the previous one is still active
  jobTemplate:                      # from here on, this is the spec of a normal Job
    spec:
      backoffLimit: 3               # retries before the Job counts as failed
      activeDeadlineSeconds: 3600   # stop it after one hour
      template:
        spec:
          restartPolicy: Never      # a failed pod stays for debugging; the Job creates a new one
          containers:
            - name: reconcile
              image: ghcr.io/acme/payments-api:3f9c2e1
              command: ["python", "-m", "app.reconcile"]
```

⚠️ A Job can run more than once: after a failure, or when a node is lost. In rare cases a CronJob creates two Jobs for one time, or none. **The work must be idempotent**, meaning that running it twice has the same effect as once.

**StatefulSet.** Database replicas are not interchangeable: each has its own data and its own role. A StatefulSet gives each pod a fixed name and a fixed volume:

```yaml
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: db
spec:
  serviceName: db                   # a headless Service, which you create too: gives each pod a name, db-0.db
  replicas: 1
  selector:
    matchLabels: { app: db }
  template:
    metadata:
      labels: { app: db }
    spec:
      containers:
        - name: postgres
          image: postgres:18
          env:
            - name: POSTGRES_PASSWORD
              valueFrom: { secretKeyRef: { name: db, key: password } }   # read from a Secret, §6.2
          volumeMounts:
            - { name: data, mountPath: /var/lib/postgresql }
  volumeClaimTemplates:             # one PersistentVolumeClaim per pod, kept when the pod is replaced
    - metadata: { name: data }
      spec:
        accessModes: ["ReadWriteOnce"]     # mounted by one node at a time
        resources: { requests: { storage: 20Gi } }
```

A **headless Service** is a Service (§2.4) with `clusterIP: None`. It has no virtual IP; its DNS names lead directly to the pods, because a client must be able to address one particular replica.

A **PersistentVolumeClaim (PVC)** is a request for storage: "20 GiB, please". The cluster answers with a **PersistentVolume**, in the cloud usually a network disk that can be attached to another node when the pod moves. Note what is missing: replication, failover and backups. A StatefulSet with three PostgreSQL pods is three separate databases. An **operator**, a controller written for one product (for example CloudNativePG for PostgreSQL), adds that knowledge. For most teams a managed database is the better choice.

### 2.4 Service: a stable address

**The problem.** Three pods of `payments-api` have three IP addresses, and all of them change with every deployment. What should the orders service put into its configuration?

A **Service** is a stable name and a stable virtual IP address in front of a changing set of pods:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: payments-api
spec:
  type: ClusterIP                   # reachable only inside the cluster (the default)
  selector:
    app: payments-api               # all pods with this label
  ports:
    - port: 80                      # the port of the Service
      targetPort: 8000              # the port of the container
```

How a request gets there:

1. A controller keeps a list of the matching pods that are **ready**, with their addresses. The list is stored in **EndpointSlice** objects.
2. kube-proxy on every node reads the list and writes rules into the node's kernel: "traffic for the virtual IP 10.96.14.7:80 goes to one of these pod addresses".
3. The orders service calls `http://payments-api`. The cluster's DNS server returns the virtual IP. The kernel picks a pod and rewrites the destination.

No process stands in the middle; the virtual IP exists only in those rules.

**DNS names:** `payments-api` works in the same namespace. From another one use `payments-api.prod`, or the full name `payments-api.prod.svc.cluster.local`.

⚠️ **The pod is chosen per TCP connection, not per request.** A client with keep-alive sends all requests of one connection to the same pod. With gRPC, which puts everything on one long connection, a new pod may get no traffic at all. Solutions are balancing in the client, a proxy that understands HTTP/2, or a maximum age for connections.

**Service types:**

| Type | Reachable from | Mechanism |
|---|---|---|
| `ClusterIP` | Inside the cluster | Virtual IP |
| `NodePort` | Outside, on every node at a port between 30000 and 32767 | ClusterIP plus a port on each node |
| `LoadBalancer` | Outside, through a cloud load balancer | Asks the cloud provider to create one |

### 2.5 Ingress and Gateway API: HTTP from outside

**The problem.** With 20 HTTP services you do not want 20 cloud load balancers. You want one entry point that ends TLS and sends `api.example.com/payments` to one service and `/orders` to another. A Service cannot do that, because it knows addresses and ports, not paths.

**Ingress** is the original object for this:

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: public
spec:
  ingressClassName: example         # which controller implements it
  tls:
    - hosts: ["api.example.com"]
      secretName: api-tls           # certificate and private key
  rules:
    - host: api.example.com
      http:
        paths:
          - path: /payments
            pathType: Prefix
            backend: { service: { name: payments-api, port: { number: 80 } } }
```

The object alone does nothing. An **ingress controller**, a proxy such as Traefik, HAProxy or a cloud load balancer, must be installed; it reads the objects and routes accordingly. Ingress knows only hosts, paths and TLS. Everything else, such as timeouts or traffic weights, became vendor-specific annotations.

The **Gateway API** is the successor. It divides the job by role: the platform team owns the **Gateway** (ports, certificates), and each application team owns its **HTTPRoute**:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: public
  namespace: infra
spec:
  gatewayClassName: example         # which implementation
  listeners:
    - name: https
      protocol: HTTPS
      port: 443
      tls: { mode: Terminate, certificateRefs: [{ name: api-tls }] }
      allowedRoutes: { namespaces: { from: All } }     # who may attach routes
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: payments
  namespace: payments
spec:
  parentRefs: [{ name: public, namespace: infra }]
  hostnames: ["api.example.com"]
  rules:
    - matches: [{ path: { type: PathPrefix, value: /payments } }]
      backendRefs:                  # 90 % / 10 %: a canary release in standard YAML
        - { name: payments-api, port: 80, weight: 90 }
        - { name: payments-api-canary, port: 80, weight: 10 }
```

It also needs an implementation, for example Envoy Gateway, Istio, Cilium or a cloud provider's own.

**What to know for 2026:** the Ingress API still works but is frozen: no new features. The widely used community controller **ingress-nginx was retired in March 2026** and gets no more security fixes, which pushed many teams to the Gateway API. (Other controllers, including the one from the company behind NGINX, continue.)

### 2.6 The section in one minute

| Object | One line |
|---|---|
| **Pod** | One or more containers sharing an IP address and volumes; the unit of scheduling; never create them by hand |
| **Deployment** | N identical stateless pods with rolling updates through ReplicaSets |
| **StatefulSet** | Pods with stable names and their own volumes |
| **Job / CronJob** | Run to completion, once or on a schedule |
| **Service** | A stable name and virtual IP in front of the *ready* pods, selected by labels: `http://payments-api` |
| **Ingress / Gateway API** | HTTP routing from outside to Services (hosts, paths, TLS); Ingress is frozen, Gateway API is its successor |
| **ConfigMap / Secret** | Configuration and credentials as environment variables or files (§6) |
| **HorizontalPodAutoscaler** | Changes the replica count from metrics (§5) |
| **PodDisruptionBudget** | Limits how many pods a voluntary disruption may take down at a time (§5) |
| **Namespace** | A scope for names, permissions and quotas |

---

## 3. A Deployment that behaves well

### 3.1 The complete file

This is a production-style Deployment for the service from `week3_infra/01_docker.md` §3. Every line is there for a reason. Read it once, then the explanations.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: payments-api
spec:
  replicas: 3
  revisionHistoryLimit: 5                  # old ReplicaSets kept for a rollback
  selector:
    matchLabels: { app: payments-api }     # which pods belong to this Deployment
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1                          # at most one extra pod during an update
      maxUnavailable: 0                    # never fewer than 3 ready pods
  template:                                # the pod template: everything below describes one pod
    metadata:
      labels: { app: payments-api }        # must match the selector above
    spec:
      terminationGracePeriodSeconds: 40    # from "please stop" to SIGKILL (§4)
      securityContext:
        runAsNonRoot: true                 # refuse to start an image that runs as root
        seccompProfile: { type: RuntimeDefault }    # block rarely used system calls
      containers:
        - name: api
          image: payments-api:1            # in production: ghcr.io/acme/payments-api:<commit SHA>
          ports:
            - containerPort: 8000          # documentation, like EXPOSE
          env:
            - name: WEB_CONCURRENCY        # uvicorn workers: set explicitly, not from cpu_count
              value: "1"                   # values must be strings, so quote numbers
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: { drop: ["ALL"] }
          resources:
            requests: { cpu: 250m, memory: 128Mi }     # what the scheduler reserves
            limits: { memory: 256Mi }                  # above this: OOMKilled
          startupProbe:                    # "has it started?"  up to 30 × 2 s = 60 s
            httpGet: { path: /health/live, port: 8000 }
            periodSeconds: 2
            failureThreshold: 30
          readinessProbe:                  # "can it take traffic now?"
            httpGet: { path: /health/ready, port: 8000 }
            periodSeconds: 5
            timeoutSeconds: 2
            failureThreshold: 2
          livenessProbe:                   # "is the process stuck?"
            httpGet: { path: /health/live, port: 8000 }
            periodSeconds: 10
            timeoutSeconds: 2
            failureThreshold: 3
          lifecycle:
            preStop:
              sleep: { seconds: 5 }        # keep serving while the endpoints are updated (§4)
          volumeMounts:
            - { name: tmp, mountPath: /tmp }
      volumes:
        - name: tmp
          emptyDir: {}                     # an empty directory that lives as long as the pod
```

Two notes on units. `250m` CPU is 250 millicores, a quarter of one core; `"1"` is one full core. `Mi` is mebibytes (1024 × 1024 bytes); `M` is a million bytes.

The two `securityContext` blocks are the Kubernetes spelling of the Docker options in `week3_infra/01_docker.md` §7.1. One is for the whole pod, one for the container. **seccomp** is a kernel filter for system calls.

### 3.2 What happens after `kubectl apply`

```bash
kubectl apply -f deployment.yaml
# deployment.apps/payments-api created
```

That line only means "stored". Then a chain of independent loops begins:

```text
 1  kubectl          sends the object to the API server
 2  API server       authenticates you, checks permission, validates the YAML, stores it in etcd
 3  Deployment       sees a new Deployment without ReplicaSet    -> creates a ReplicaSet
    controller
 4  ReplicaSet       sees "wanted 3, found 0"                    -> creates 3 Pod objects
    controller                                                     (status Pending, no node)
 5  Scheduler        sees pods without a node; filters nodes that cannot fit the requests,
                     ranks the rest                              -> writes a node name into each pod
 6  kubelet          on that node sees a pod for itself          -> pulls the image, creates network
                                                                    and volumes, starts containers
 7  kubelet          runs the startup probe, then readiness      -> reports Ready to the API server
 8  EndpointSlice    sees a ready pod with matching labels       -> adds its IP address to the Service
    controller
 9  kube-proxy       on all nodes sees the new address           -> updates the kernel rules
                                                                    traffic arrives
```

No part calls the next one. Each watches the API server for changes and does its own piece. **This is also a map for debugging:** find the last step that worked, and look at the part responsible for the next one. A pod that stays `Pending` is stuck at step 5. `ImagePullBackOff` is step 6. `Running` but not ready is step 7. Ready but no traffic is step 8, usually a label problem.

### 3.3 Probes — three different questions

**The problem.** The kubelet knows whether your process *exists*. It cannot know whether it still *works*: a deadlocked server is a running process. And it cannot know that your app needs 20 s to load before it can answer. So you give it a question to ask. This is a **probe**: an HTTP request (`httpGet`), a TCP connection (`tcpSocket`), a gRPC health call (`grpc`) or a command (`exec`) that the kubelet repeats.

| Probe | Question | On failure |
|---|---|---|
| **startup** | "Has it finished starting?" The other probes wait until it succeeds once | After `failureThreshold` failures: container restarted |
| **readiness** | "Can it take traffic *right now*?" | **Removed from the Service** (no restart); added again when it succeeds |
| **liveness** | "Is the process alive or wedged?" | **Container restarted** |

The timing fields: `periodSeconds` (how often, default 10), `timeoutSeconds` (how long to wait for the answer, default 1), `failureThreshold` (how many failures in a row, default 3). For an HTTP probe, any status from 200 to 399 is a success.

Do the arithmetic for your values. The readiness probe above runs every 5 s and needs 2 failures. So a broken pod receives traffic for up to about 10 s plus the 2 s timeout. The liveness probe needs three failures at 10 s intervals: about 30 s until the restart.

**The classic mistake is to check the database in the liveness probe:**

```text
t=0 s     the database is overloaded for 40 s
t=30 s    liveness fails for the third time, on ALL pods at the same moment
          -> every pod is restarted; requests that did not need the database fail as well
t=40 s    the database recovers, and all pods start and open their connection pools at once
          -> overloaded again
```

A 40-second problem became a full outage, and restarting could never have repaired the database. **Dependencies belong in readiness; liveness should only fail if the process itself is broken.** Our `/health/live` does nothing but answer. That is enough: if the event loop is blocked, the answer does not come.

Even in readiness, be selective. If *all* pods become not ready, the Service has no endpoints, and clients get a connection error instead of a clean 503 from your code. Check only a dependency without which the pod can do nothing useful, and check it cheaply.

### 3.4 Requests, limits, OOMKilled and throttling

**Requests** are for the scheduler. A node with 4 CPUs is full when the requests of its pods add up to 4 CPUs (minus a reserve for the system), even if all of them are idle. **Limits** are for the kernel, enforced through cgroups.

| | Memory | CPU |
|---|---|---|
| **Request** | Reserved for scheduling | Reserved, and the share you get when the node is busy |
| **Above the request** | Allowed if the node has some free; first to be evicted if not | Allowed if the node has some free |
| **Above the limit** | **Killed**: `OOMKilled`, exit code 137, no traceback | **Throttled**: paused, not killed |

**Memory.** Python does not know about the limit and gets no warning. The kernel kills the container, the kubelet restarts it, and a leak shows as a restart counter that climbs at regular intervals. To choose a value, measure under realistic load, set the *request* near normal use, and the *limit* above the highest normal peak.

**CPU.** The kernel counts in periods of 100 ms. A limit of `500m` means 50 ms of CPU time per period. Consider a request that needs 120 ms of computation:

```text
period      1 (0–100 ms)   2 (100–200 ms)   3 (200–300 ms)
CPU used    50 ms, pause    50 ms, pause     20 ms, done

without limit: 120 ms            with a limit of 500m: 220 ms
```

The average CPU use of the pod may be 10 %, and still this request took almost twice as long. **Latency spikes with low average CPU are often throttling.** The metric that proves it is `container_cpu_cfs_throttled_periods_total`, compared with `container_cpu_cfs_periods_total`.

So many teams set a CPU *request* but no CPU *limit* for latency-sensitive services: the request guarantees their share, and free CPU can be used. The other opinion is that limits make behaviour predictable and protect neighbours on shared clusters. Know both. For memory there is no debate: always set a limit.

**Who dies first when a node runs out of memory?** The kubelet **evicts** pods, that is, stops them to save the node. Pods that use more memory than they requested go first. Kubernetes also gives each pod a **quality-of-service class**, which the kernel's OOM killer takes into account: `Guaranteed` (CPU and memory requests equal the limits for every container; safest), `Burstable` (something is set), `BestEffort` (nothing is set; first victim).

**Python inside a pod still sees the node's CPU count** (`os.cpu_count()`), so set worker counts explicitly (`week3_infra/01_docker.md` §7.3).

### 3.5 Rollout and rollback

You change `image:` to a new tag and apply. The pod template changed, so the Deployment creates a second ReplicaSet and shifts pods step by step. With 3 replicas, `maxSurge: 1` and `maxUnavailable: 0`:

```text
step                                       old RS   new RS   ready
start                                         3        0       3
surge: create one new pod                     3        1       3     new pod is starting
new pod becomes ready                         3        1       4
now one old pod may stop                      2        1       3
create the next new pod ... and so on         2        2       3
end                                           0        3       3
```

With `maxUnavailable: 0`, an old pod stops only after a new one is **ready**. So the readiness probe is the gate of the deployment. If the new version cannot start, the update stops at the first new pod, and three old pods continue to serve. Without a readiness probe, a container counts as ready as soon as it runs, and Kubernetes replaces all good pods by broken ones.

During the update, old and new versions run **at the same time**. Your database schema and your messages must work for both. That is the reason for the expand/contract pattern for migrations (first add the new column, deploy, and remove the old one in a later release). Run the migration as a Job before the rollout, not in the start code of every pod.

```bash
kubectl set image deploy/payments-api api=payments-api:2     # or, better: change the file and apply
kubectl rollout status deploy/payments-api --timeout=120s    # waits; exit code 1 if it does not finish
kubectl rollout history deploy/payments-api                  # the stored revisions
kubectl rollout undo deploy/payments-api                     # back to the previous ReplicaSet
kubectl rollout restart deploy/payments-api                  # same version, new pods
```

⚠️ **Kubernetes does not roll back by itself.** After `progressDeadlineSeconds` (default 600) without progress it marks the rollout as failed, and leaves it there. Your pipeline must watch `rollout status` and react. Also, `undo` restores the pod template only, not the database schema and not the contents of a ConfigMap. If you use GitOps (§6.4), revert the commit instead, otherwise the tool applies the bad version again.

### 3.6 The section in one minute

- `kubectl apply` stores a wish. Deployment → ReplicaSet → Pods → scheduler → kubelet → probes → Service endpoints.
- **Startup** holds off the others. **Readiness** failure: no traffic. **Liveness** failure: restart. Never check the database in liveness.
- **Requests** are reservations for the scheduler. Over the memory **limit**: killed, 137. Over the CPU limit: throttled, slow but alive.
- `maxUnavailable: 0` plus a good readiness probe makes a bad release stop at the first pod.
- No automatic rollback: watch `rollout status`, then `rollout undo`.

---

## 4. Shutting down without dropping requests

### 4.1 The problem

Pods are stopped all the time: at every deployment, when the autoscaler scales down, when a node is upgraded. In a service with 200 requests per second, a careless stop produces a small burst of errors several times a day. They are hard to explain because each lasts two seconds.

### 4.2 Two things happen in parallel

When a pod is deleted, it is marked *Terminating*. Two independent chains start at that moment:

```text
            pod marked Terminating (t = 0)
              |
     +--------+-----------------------------+
     |                                      |
  CHAIN A: routing                      CHAIN B: the kubelet on the pod's node
  EndpointSlice: pod not ready          1. runs the preStop hook and waits for it
  -> kube-proxy on EVERY node           2. sends SIGTERM to PID 1 of each container
     updates its rules                  3. at terminationGracePeriodSeconds after t = 0:
  -> load balancers outside                SIGKILL for whatever still runs
     the cluster learn it
```

**Nothing synchronises them.** Chain A must reach every node, and often an external load balancer, which takes from a moment to several seconds. Chain B is local and fast. Without a `preStop` hook:

```text
t = 0.0 s   SIGTERM. The server closes its listening socket, as a good server should.
t = 0.3 s   a node with old rules sends a new connection to this pod  -> connection refused
t = 1.5 s   the last node has the new rules
```

The application did everything right and requests still failed.

### 4.3 The solution: wait, then drain

Let the pod serve normally for a few seconds, until everybody has forgotten it. Only then tell it to stop:

```text
t = 0 s    Terminating. preStop sleep begins. The app knows nothing and serves normally.
t ≈ 1–3 s  routing rules are updated everywhere; no new connections arrive
t = 5 s    preStop ends -> SIGTERM -> uvicorn stops accepting, finishes requests in progress
t = 5–25 s requests finish; pools are closed; the process exits with code 0
t = 40 s   SIGKILL would come here. It is never needed.
```

The grace period includes the `preStop` time. So the arithmetic must work: preStop 5 s + drain at most 20 s (`--timeout-graceful-shutdown 20` in the Dockerfile) = 25 s < 40 s. If your slowest request takes 60 s, raise all numbers.

Details you may be asked about:

- `preStop: sleep:` is built in and enabled by default since Kubernetes 1.30. Older examples use `exec: { command: ["sleep", "5"] }`, which needs a `sleep` program in the image. Distroless images have none.
- **Keep-alive connections** survive chain A, because the rules apply to new connections only. The server must close them while draining, and clients must be able to retry a safe request on a new connection.
- If the external load balancer sends traffic directly to pod addresses, it has its own deregistration delay, which can be longer. Then use a longer `preStop`.
- **Queue workers** have no Service in front of them, so they do not need the sleep. They need the SIGTERM handler from `week3_infra/01_docker.md` §3.6: finish the current message, take no new one.

### 4.4 The section in one minute

1. The pod is marked *Terminating*. **In parallel:** it is removed from the Service's endpoints **and** the kubelet starts shutting it down.
2. The kubelet runs the **`preStop` hook**, then sends **SIGTERM** to the containers.
3. After `terminationGracePeriodSeconds` (default 30 s), counted from the start of termination, anything still running gets **SIGKILL**.

The race in step 1 is the subtle part: endpoint removal takes a moment to reach every node and load balancer, so a pod can receive new requests for a few seconds *after* it was told to stop. Drill P3.1 in `practice/U03_infrastructure.md` measures it.

> 🎯 **Say this:** "When a pod is terminated, it is removed from the Service at the same time as it's told to stop, and that removal isn't instant. So I add a short preStop delay, during which the pod keeps serving, and then handle SIGTERM by finishing in-flight requests and closing the pool — all inside the grace period. A rollout with `maxUnavailable: 0`, a readiness probe and that shutdown sequence is how I'd get to zero failed requests, and I'd prove it with a load test during a rollout."

---

## 5. Scaling — and what it does to your database

### 5.1 The HorizontalPodAutoscaler

**The problem.** Three pods are enough at night and too few at noon. Changing `replicas` by hand is slow, and always running twelve is expensive.

The **HorizontalPodAutoscaler (HPA)** is one more control loop. It reads a metric, computes how many replicas are needed, and writes that number into the Deployment:

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: payments-api
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: payments-api }
  minReplicas: 3
  maxReplicas: 12
  metrics:
    - type: Resource
      resource:
        name: cpu
        target: { type: Utilization, averageUtilization: 70 }
```

By default it runs every 15 seconds, with this formula:

```text
wanted = ceil( current replicas × current metric / target metric )

3 pods request 250m each and use 350m on average  ->  utilisation 350 / 250 = 140 %
wanted = ceil(3 × 140 / 70) = 6 pods
```

**Utilisation is a percentage of the *request*, not of the limit or the node.** A wrong request gives wrong scaling, and without a CPU request this HPA cannot work at all. The numbers come from an add-on called **metrics-server**, which collects CPU and memory use from the kubelets.

Scaling is not instant: the metric must rise, the pod must be scheduled, start and become ready. If there is no room on the nodes, a *node* autoscaler must first add a machine, which takes minutes. So leave headroom (70 %, not 95 %). Scaling down is slow on purpose: the HPA uses the highest recommendation of the last five minutes, to avoid going up and down constantly.

When you use an HPA, leave `replicas:` out of the Deployment file. Otherwise each `kubectl apply` resets the number. ⚠️ If you remove the line from a Deployment that already runs, the next `apply` sets the field to its default, 1, until the HPA corrects it. First remove the field from the stored copy with `kubectl apply edit-last-applied deploy/payments-api`, then from the file.

### 5.2 Scaling out can take the database down

New pods open new database connections. PostgreSQL has a fixed maximum, `max_connections`:

```text
12 replicas × 2 worker processes × a pool of 10  =  240 connections
max_connections                                  =  200
```

At noon, the HPA adds pods to help. Ten pods already use all 200. For the next ones, new connections fail with `FATAL: sorry, too many clients already`. Pods that cannot connect are not ready, requests pile up on the others, their CPU rises, and the HPA adds *more* pods.

What to do:

1. Derive `maxReplicas` from the connection limit, and leave room for the extra pods of a rolling update, for migrations and for your own `psql`.
2. Use smaller pools per pod.
3. Put **PgBouncer** in front, a proxy that shares few database connections among many clients (`week1_databases/06_scaling.md` §2).

The same question applies to every dependency: can the partner API take four times as many callers?

### 5.3 Workers scale on queue depth

A worker that consumes messages and calls a slow API mostly waits. Its CPU is at 5 % while 50,000 messages are waiting. A CPU-based HPA sees no reason to act. The right metric is the backlog: messages waiting, or the age of the oldest message. The HPA can use such external metrics, and **KEDA**, a widely used add-on, makes it easy: it knows many queue systems and can also scale to zero.

### 5.4 PodDisruptionBudget: surviving maintenance

**The problem.** The platform team upgrades the cluster. Each node is **drained**: its pods are evicted, and the machine is replaced. If two of your three pods are on the drained nodes, you lose them at the same time.

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: payments-api
spec:
  minAvailable: 2                   # or: maxUnavailable: 1
  selector:
    matchLabels: { app: payments-api }
```

An eviction that would leave fewer than two ready pods is refused, and the drain waits and tries again. This covers **voluntary** disruptions only. A node that loses power asks nobody. Against that, spread the pods over nodes and zones (`topologySpreadConstraints` in the pod template).

⚠️ `minAvailable` equal to the number of replicas blocks every drain. The platform team will call you.

### 5.5 The section in one minute

- HPA: `ceil(replicas × metric / target)`; CPU utilisation is relative to the *request*.
- **Database connections:** replicas × workers × pool size must stay under `max_connections`. Cap `maxReplicas`, shrink pools, or use PgBouncer.
- **Workers scale on queue depth, not CPU** (custom metric or KEDA).
- **PodDisruptionBudget** keeps node drains during cluster upgrades from taking too many replicas down at once.

---

## 6. Configuration, secrets and the rest

### 6.1 ConfigMap

The same image must run in test and in production (`week3_infra/04_cicd.md` §2). So everything that differs between them must come from outside the image. A **ConfigMap** holds non-secret settings:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: payments-config
data:
  LOG_LEVEL: "info"
  SETTLEMENT_CUTOFF: "17:00"
```

There are two ways to use it in a container:

```yaml
envFrom:                                   # every key becomes an environment variable
  - configMapRef: { name: payments-config }
volumeMounts:                              # or: every key becomes a file in this directory
  - { name: config, mountPath: /etc/payments, readOnly: true }
```

(The second way also needs an entry in the pod's `volumes:` list: `{ name: config, configMap: { name: payments-config } }`.)

⚠️ Environment variables are read once, when the container starts. **Changing a ConfigMap does not restart your pods.** Mounted files are updated after a short delay, but your app must read them again. The usual solution is to put a hash of the configuration into the ConfigMap's name, so that a change also changes the pod template and starts a normal rollout. Kustomize (§6.3) does this automatically.

### 6.2 Secret

A **Secret** looks the same and is meant for credentials:

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: db
stringData:                                # plain text here; the API server stores it base64-encoded
  url: postgresql://app:change-me@db:5432/app
  password: change-me
```

```yaml
env:
  - name: DATABASE_URL
    valueFrom: { secretKeyRef: { name: db, key: url } }
```

**Base64 is an encoding, not encryption.** Everybody can reverse it: `kubectl get secret db -o jsonpath='{.data.password}' | base64 -d` prints the password. What really protects a Secret:

- **RBAC** (role-based access control): rules in the cluster that say who may read which objects. Whoever may create pods in a namespace can also read its Secrets, by mounting them.
- **Encryption at rest** in etcd, which the cluster administrator or cloud provider must enable.
- **Not writing them into Git.** Usually the real value lives in an external store such as HashiCorp Vault or AWS Secrets Manager. The **External Secrets Operator** copies it into the cluster; Git contains only a reference.

### 6.3 Helm and Kustomize

You have about eight YAML files per service and three environments, and they differ in five values. Copying the files leads to drift.

- **Helm** is a package manager. A **chart** is a set of YAML templates with placeholders like `{{ .Values.replicas }}`; each environment has a values file. It is the normal way to install third-party software. Templates of indented YAML can become hard to read.
- **Kustomize** uses no templates. A *base* contains valid YAML, and an *overlay* per environment contains patches. It is built into kubectl: `kubectl apply -k overlays/prod`.

### 6.4 GitOps

If pipelines run `kubectl apply`, they need powerful cluster credentials, and nobody notices when somebody changes the cluster by hand. With **GitOps**, a controller in the cluster (**Argo CD** or **Flux**) watches a Git repository and applies what it finds, continuously. It is the reconciliation loop of §1.2 with Git as the desired state. You deploy with a merge, roll back with a revert, and manual changes are reported or undone.

### 6.5 OpenShift, and when not to use Kubernetes

**OpenShift** is Red Hat's distribution, common where companies run their own data centres, as banks often do. For a developer the differences are:

- **Stricter security by default.** Containers run with a **random, non-root user ID**, whatever `USER` says in the image. So the image must not depend on a specific UID. Directories that the app writes to must be writable by *group* 0, because the random user belongs to that group: `RUN chgrp -R 0 /app/data && chmod -R g=u /app/data`. Images that need root fail.
- **Routes** are its own, older object for HTTP entry, next to Ingress.
- `oc` is its command-line tool; it understands all `kubectl` commands.

**When not to use Kubernetes.** It needs people who understand it, regular upgrades and many add-ons. A handful of services on AWS run more simply on ECS with Fargate (containers without managing machines) or Lambda. Kubernetes pays off with many services, many teams, or portability requirements.

### 6.6 `kubectl` you should be able to type

```bash
kubectl get pods -n prod -o wide                        # status, restarts, IP address, node
kubectl get pods -w                                     # -w: watch changes live
kubectl describe pod payments-api-7d9f8b6c5d-x2k4q      # state, last exit reason, and events at the end
kubectl logs payments-api-7d9f8b6c5d-x2k4q --previous   # logs of the container that crashed
kubectl logs deploy/payments-api -f                     # follow one pod of the Deployment
kubectl get events --sort-by=.lastTimestamp             # what happened in this namespace
kubectl rollout status deploy/payments-api              # watch a rollout
kubectl rollout undo deploy/payments-api                # back to the previous ReplicaSet
kubectl top pods                                        # CPU and memory use (needs metrics-server)
kubectl exec -it payments-api-7d9f8b6c5d-x2k4q -- sh    # a shell inside (if the image has one)
kubectl port-forward svc/payments-api 8000:80           # your laptop's port 8000 -> one pod behind the Service
kubectl config current-context                          # which cluster am I talking to? Check before you change things
```

**Events** are short messages that the components write about an object. They are kept for only one hour by default.

### 6.7 Debugging: `CrashLoopBackOff`

All outputs in the next sections are illustrative; names and times will differ.

```text
$ kubectl get pods
NAME                            READY   STATUS             RESTARTS      AGE
payments-api-6c8d9f7b54-9xkqp   0/1     CrashLoopBackOff   5 (42s ago)   4m
```

**Meaning.** The container starts, ends, is restarted, ends again. To avoid a hot loop, the kubelet waits longer each time: 10 s, 20 s, 40 s, up to 5 minutes. "BackOff" is this waiting. It is not the error itself.

```text
$ kubectl describe pod payments-api-6c8d9f7b54-9xkqp
    State:          Waiting
      Reason:       CrashLoopBackOff
    Last State:     Terminated
      Reason:       Error
      Exit Code:    1
```

`Last State` is the important part. Continue by its reason:

| Reason / exit code | Next step |
|---|---|
| `Error`, 1 | `kubectl logs … --previous`. Usually configuration: a missing variable, a wrong database URL, an import error |
| `OOMKilled`, 137 | Limit too low, or a leak. Compare memory over time with the limit |
| `Error`, 137 or 143, with `Liveness probe failed` in the events | The probe is too strict, checks a dependency, or the app starts too slowly (add a startup probe) |
| `Completed`, 0 | The command ended normally. A Deployment needs a process that stays |

`--previous` matters: without it you see the logs of the newest container, which may have written nothing yet. If the container ends too fast to look inside, `kubectl debug` creates a copy of the pod with another command: `kubectl debug payments-api-6c8d9f7b54-9xkqp -it --copy-to=dbg --container=api -- sh`.

### 6.8 Debugging: `ImagePullBackOff`

```text
Events:
  Warning  Failed   12s  kubelet  Failed to pull image "ghcr.io/acme/payments-api:3f9c2e":
                                  ... not found
  Warning  Failed   12s  kubelet  Error: ErrImagePull
  Normal   BackOff  1s   kubelet  Back-off pulling image "ghcr.io/acme/payments-api:3f9c2e"
```

The kubelet cannot download the image. The event contains the registry's answer:

- `not found`: wrong name or tag, or the pipeline has not pushed it.
- `unauthorized` or `denied`: a private registry without credentials. The pod needs an `imagePullSecrets` entry, or the node needs permission. Some registries also say this when the image does not exist.
- `no match for platform`: the image was built for another CPU architecture.
- A timeout: the node cannot reach the registry (network, proxy, firewall).

### 6.9 Debugging: `Pending`

The pod has no node. The scheduler explains why:

```text
Events:
  Warning  FailedScheduling  30s  default-scheduler  0/3 nodes are available:
           1 node(s) had untolerated taint {node-role.kubernetes.io/control-plane: }, 2 Insufficient cpu.
```

Read it as a list of nodes and reasons. One node refuses normal pods: a **taint** is a mark that keeps pods away unless they explicitly tolerate it, and control-plane nodes have one. Two nodes do not have enough *unreserved* CPU. Remember that requests count, not real use: `kubectl top nodes` may show idle machines. `kubectl describe node <name>` lists the reservations under `Allocated resources`. Lower the request, remove something, or add a node.

Other reasons are an unbound PersistentVolumeClaim (no storage matches) and node selectors that match nothing.

### 6.10 Debugging: running, but no traffic

```bash
kubectl get pods -l app=payments-api                                       # READY 1/1?  0/1 = readiness fails
kubectl get endpointslices -l kubernetes.io/service-name=payments-api      # are there addresses?
kubectl run tmp --rm -it --image=busybox --restart=Never -- wget -qO- http://payments-api/health/live
```

- `0/1`: `describe` shows `Readiness probe failed: HTTP probe failed with statuscode: 503`. Look at what your readiness endpoint checks.
- Pods are ready but there are no addresses: the Service's selector does not match the pod labels.
- There are addresses, but the connection is refused: wrong `targetPort`, or the app listens on `127.0.0.1`.
- It works from the temporary pod but not from outside: the problem is in the Ingress or Gateway.
- A timeout instead of a refusal: perhaps a **NetworkPolicy**, a firewall rule for pods. Without any policy, all pods in the cluster may talk to each other.

### 6.11 The section in one minute

- **ConfigMaps and Secrets** become environment variables or files. A change does not restart pods. A `Secret` is only **base64-encoded**: protect it with RBAC, encryption at rest, and usually an external store.
- **Helm** = templates with values; **Kustomize** = patches; **GitOps** (Argo CD, Flux) = Git is the desired state, applied continuously.
- **OpenShift**: random non-root UID, group 0, Routes.
- Debugging order: `get pods` → `describe pod` (last state, events) → `logs --previous` → Service endpoints.

---

## 7. 🎯 Interview answers

**Q: "How would you deploy this service on Kubernetes?"**

> "A Deployment with at least three replicas behind a ClusterIP Service, exposed through the cluster's gateway. The image is tagged by commit SHA and promoted unchanged between environments. Each pod has memory requests and limits, a startup probe for slow boots, a readiness probe that checks it can serve — including its database pool — and a liveness probe that only checks the process itself, so a database blip doesn't restart everything. Rollouts use `maxUnavailable: 0`, and shutdown is graceful: a short preStop delay, then SIGTERM handling that drains in-flight requests. An HPA scales on CPU between bounds I've derived from the database's connection limit, and a PodDisruptionBudget keeps node drains from taking us down."

**Q: "A pod keeps restarting. How do you debug it?"**

> "`kubectl describe pod` first — the events and the last state tell me whether it was `OOMKilled`, a failed liveness probe, or the process exiting with an error. Then `kubectl logs --previous` for the crashed container's output. OOMKilled means a memory leak or a limit set too low; liveness failures under load often mean the probe is too strict or is checking a dependency; an immediate exit is usually configuration — a missing secret or a wrong database URL."

**Q: "What happens when you run `kubectl apply`?"**

> "The API server validates the object and stores it as desired state; that's all the command waits for. Then independent control loops do the rest: the Deployment controller creates a ReplicaSet, that creates the pods, the scheduler assigns each to a node by its resource requests, and the kubelet there pulls the image and starts it. When the readiness probe passes, the pod's address is added to the Service's endpoints and it gets traffic. If something is stuck, I look for the last step that worked."

**Q: "Do you have production experience with Kubernetes?"** Answer truthfully. If the experience is this lab, say so and show the depth you have:

> "I haven't operated a cluster in production. I've deployed a service to a local cluster and broken it on purpose: an out-of-memory kill, a liveness probe that checked a dependency, and rollouts under load with and without a preStop delay. So I know how my service has to behave on one, and what I'd ask the platform team."

(Say this only after you have done §8.)

---

## 8. Lab (local, free)

**Goal:** deploy the service, then break it in the ways an interviewer asks about. **Time:** about 2 hours. **You need:** Docker running, the image `payments-api:1` from the Docker lab (`week3_infra/01_docker.md` §8.1), and two tools. **kind** ("Kubernetes in Docker") runs each cluster node as a Docker container. On a Mac: `brew install kind kubectl`. Outputs are expected outputs; names and numbers will differ.

### 8.1 Create the cluster

`kind.yaml`:

```yaml
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
nodes:
  - role: control-plane
    extraPortMappings:
      - { containerPort: 30080, hostPort: 8080 }   # your laptop's 8080 -> port 30080 of this node
  - role: worker
  - role: worker
```

```bash
kind create cluster --name lab --config kind.yaml --wait 2m
kubectl get nodes                                    # three nodes, STATUS Ready
kind load docker-image payments-api:1 --name lab     # copy the image into the nodes
```

The last step is necessary because the nodes do not see the images of your Docker. Without it the kubelet tries to download `payments-api:1` from Docker Hub and you get `ImagePullBackOff`. If the load fails with a message about a missing content digest, build the image again with `docker build --provenance=false -t payments-api:1 .` and repeat.

### 8.2 Deploy

Save the YAML of §3.1 as `deployment.yaml`, and this as `service.yaml`:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: payments-api
spec:
  type: NodePort
  selector: { app: payments-api }
  ports:
    - { port: 80, targetPort: 8000, nodePort: 30080 }
```

```bash
kubectl apply -f deployment.yaml -f service.yaml
kubectl rollout status deploy/payments-api           # deployment "payments-api" successfully rolled out
kubectl get deploy,rs,pods -o wide                   # find the chain Deployment -> ReplicaSet -> Pods
for i in 1 2 3 4 5 6; do curl -s 'localhost:8080/work?ms=10'; echo; done
```

**Conclude:** the `served_by` values change between requests, because each `curl` opens a new connection and the Service picks a pod for it.

If pods are not ready, use §6.7 to §6.10. If `curl` cannot connect, the cluster was created without the port mapping; delete it (§8.7) and create it again.

### 8.3 Self-healing

In one terminal run `kubectl get pods -w`. In another, delete a pod: `kubectl delete pod <name>`. A new one with another name appears within a second, while the old one is still `Terminating`.

### 8.4 A rollout under load

You need this repo's load generator, which uses only the standard library. Run it from the repo root. `--new-conn` opens a new connection per request, so that each request is routed again.

First remove the `preStop` hook, to see the problem:

```bash
kubectl patch deploy payments-api --type=json \
  -p '[{"op":"remove","path":"/spec/template/spec/containers/0/lifecycle"}]'
kubectl rollout status deploy/payments-api

python3 practice/harness/hammer.py 'http://localhost:8080/work?ms=100' -c 40 --rps 200 -t 60 --timeline --new-conn &
sleep 15; kubectl rollout restart deploy/payments-api; wait
```

(`kubectl patch` changes one part of an object; here it deletes the field `lifecycle` of the first container.)

Look at the column `5xx+errors` of the timeline. In the seconds in which pods are replaced, there are some errors, typically refused or reset connections. Now restore the hook and repeat:

```bash
kubectl apply -f deployment.yaml && kubectl rollout status deploy/payments-api
# run the same hammer + rollout restart again
```

**Conclude:** the column should now contain zeros. Write down both numbers; they are your evidence for §4. If the first run shows no errors either, the routing update was faster than your requests. On a small local cluster it often takes only milliseconds. Raise `--rps`, or repeat the restart several times.

⚠️ Do not measure this through `kubectl port-forward`. It connects to **one** pod, chosen at the start, and breaks when that pod is replaced. You would measure the tunnel, not the Service.

### 8.5 `OOMKilled`

```bash
kubectl set resources deploy/payments-api --requests=memory=64Mi --limits=memory=128Mi
kubectl rollout status deploy/payments-api
curl -s -X POST 'localhost:8080/lab/leak?mb=200'     # no answer: the process is killed
kubectl get pods                                     # one pod shows RESTARTS 1
kubectl describe pod <that pod>
```

Expected in the output of `describe`:

```text
    Last State:     Terminated
      Reason:       OOMKilled
      Exit Code:    137
```

`kubectl logs <pod> --previous` ends without a traceback. **Conclude:** the reason is in the pod's status, never in the logs. Restore with `kubectl apply -f deployment.yaml`.

### 8.6 The liveness mistake

Create a second service as the dependency, and check it in the **liveness** probe:

```bash
kubectl create deployment ledger --image=nginx
kubectl expose deployment ledger --port=80           # creates a Service for it
kubectl rollout status deploy/ledger                 # wait until it runs, otherwise the probes fail too early
kubectl set env deploy/payments-api DEPENDENCY=ledger:80
kubectl patch deploy payments-api --type=json -p '[{"op":"replace",
  "path":"/spec/template/spec/containers/0/livenessProbe/httpGet/path","value":"/health/ready"}]'
kubectl rollout status deploy/payments-api

kubectl scale deploy/ledger --replicas=0             # the "database" is down
kubectl get pods -l app=payments-api -w
```

After about 10 seconds all pods are `0/1`. After about 30 seconds all of them restart, again and again. Bring the dependency back, move the check to where it belongs, and repeat:

```bash
kubectl scale deploy/ledger --replicas=1 && kubectl rollout status deploy/ledger
kubectl patch deploy payments-api --type=json -p '[{"op":"replace",
  "path":"/spec/template/spec/containers/0/livenessProbe/httpGet/path","value":"/health/live"}]'
kubectl rollout status deploy/payments-api
kubectl scale deploy/ledger --replicas=0             # pods become 0/1, but RESTARTS stays 0
kubectl scale deploy/ledger --replicas=1             # ready again after a few seconds
```

### 8.7 Three broken deployments, then clean up

Create each one, and find the cause with `get`, `describe` and `logs --previous` before you open the solution.

```bash
kubectl create deployment x1 --image=payments-api:9
kubectl create deployment x2 --image=payments-api:1 -- uvicorn app.mian:app --host 0.0.0.0
kubectl create deployment x3 --image=payments-api:1 && kubectl set resources deploy/x3 --requests=cpu=64
```

<details markdown="1">
<summary><strong>Solution</strong></summary>

- **x1**: `ErrImagePull`, then `ImagePullBackOff`. Tag 9 was never built or loaded, so the kubelet asks Docker Hub, which answers that the repository does not exist or needs authorisation.
- **x2**: `CrashLoopBackOff`, exit code 1. `kubectl logs deploy/x2 --previous` shows `Could not import module "app.mian"`.
- **x3**: the new pod is `Pending`; `describe` says `Insufficient cpu`, because no node has 64 free CPUs. The first pod, created before the change, still runs: the rolling update does not remove it until the new one is ready.

</details>

```bash
kind delete cluster --name lab                       # removes everything
```

Drill D3.8 in `practice/U03_infrastructure.md` asks for these results as written evidence.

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
10. What happens, step by step, after `kubectl apply` of a new Deployment?
11. A pod stays `Pending` although `kubectl top nodes` shows idle nodes. How is that possible?
12. You deploy a version that crashes at start, with 3 replicas and `maxUnavailable: 0`. What do your users notice, and what do you do?
13. All pods are ready, but the Service answers nothing. What do you check first?
14. Ingress vs Gateway API: what is the difference, and what changed in 2026?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** A controller repeats a loop: read the desired state, compare it with the actual state, act to reduce the difference. It is declarative because you describe the result ("3 replicas"), not the steps. The same loop handles a new deployment, a dead node and a manual deletion.

**2.** A Pod is one or more containers that share an IP address and are scheduled together. A Deployment keeps a number of identical pods running and replaces them gradually during an update. A Service is a stable name and virtual IP that distributes connections over the ready pods with matching labels.

**3.** Startup: the other probes wait; if it never succeeds within its threshold, the container is restarted. Readiness: the pod gets no traffic from the Service until it succeeds again. Liveness: the container is restarted. A database check in liveness restarts all pods during a database problem. That repairs nothing, and it adds a wave of new connections when the database recovers.

**4.** Requests are what the scheduler reserves on a node. Limits are enforced by the kernel. Above the memory limit the container is killed (`OOMKilled`, 137). Above the CPU limit it is throttled: paused until the next 100 ms period, so it becomes slower.

**5.** The pod is marked Terminating. In parallel, its address is removed from the Service's endpoints, and the kubelet runs `preStop`, then sends SIGTERM, and SIGKILL at the end of the grace period. The removal needs time to reach all nodes and load balancers. Without a delay, the server closes its socket while new connections still arrive. The preStop sleep keeps it serving during that time.

**6.** Each new pod opens its own pool: replicas × workers × pool size can exceed `max_connections`. Derive `maxReplicas` from that limit, use smaller pools, or put PgBouncer in front.

**7.** Not by itself. The value is base64-encoded, which everybody can reverse. Protection comes from RBAC, encryption at rest in etcd and an external secret store.

**8.** `kubectl get pods` for status and restart count, `kubectl describe pod` for the last state, exit code and events, `kubectl logs --previous` for the output of the crashed container. Then `kubectl top pods` if it was memory.

**9.** It runs containers with a random non-root UID. The image must not need root or a fixed UID, and directories that the app writes to must be writable by group 0.

**10.** The API server validates and stores it. The Deployment controller creates a ReplicaSet, which creates pods. The scheduler assigns a node to each. The kubelet pulls the image, starts the container and runs the probes. When the pod is ready, its address enters the EndpointSlice, and kube-proxy routes traffic to it.

**11.** The scheduler counts requests, not use. If the requests of the existing pods add up to the node's capacity, nothing more fits, even if they are idle. `kubectl describe node` shows the reservations. A taint or an unbound volume claim are other possible reasons.

**12.** They notice nothing. The first new pod never becomes ready, so no old pod is removed, and three old ones continue to serve. Kubernetes does not roll back by itself: `kubectl rollout status` fails after its timeout, and you run `kubectl rollout undo` or revert the commit. Then look at `logs --previous`.

**13.** The endpoints: `kubectl get endpointslices -l kubernetes.io/service-name=<name>`. If the list is empty, the selector does not match the pod labels. If it has addresses, check `targetPort` and whether the app listens on `0.0.0.0`.

**14.** Both route HTTP from outside to Services, and both need an installed implementation. Ingress has one object with hosts, paths and TLS; the rest is vendor annotations. Gateway API separates the platform's Gateway from the teams' HTTPRoutes and supports weights and more in standard fields. Ingress is frozen, and the popular ingress-nginx controller was retired in March 2026.

</details>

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
