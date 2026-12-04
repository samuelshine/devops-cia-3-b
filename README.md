# DevOps Mini Project (CIA 3 B): FestPass

Samuel Shine, 2547149, MCA, Christ University. Documentation: `DevOps_Mini_Project_CIA3B_Samuel_Shine.pdf`.

FestPass is a registration and e-pass platform for a university fest. Every push to `main` goes through
Jenkins (lint, test, build, push, Helm deploy with rollback-on-failure, helm test, Prometheus check)
onto Docker Desktop Kubernetes, monitored by kube-prometheus-stack.

| Folder | Contents |
|---|---|
| `app/` | Express API + frontend, Prometheus metrics, tests, Dockerfile, seed/summary/rush scripts |
| `chart/festpass/` | Helm chart: Deployment, Service, HPA, PDB, Postgres StatefulSet, hook Job, CronJob, ServiceMonitor, PrometheusRule, AlertmanagerConfig, Grafana dashboard, helm test |
| `Jenkinsfile`, `jenkins/` | Pipeline and Jenkins image |
| `k8s/` | Namespace, Jenkins RBAC, traffic watcher, rush Job |
| `monitoring/` | kube-prometheus-stack values |
| `scripts/` | kubeconfig/RBAC helpers, dashboard generator, screenshot + doc builder |

## Run

```sh
helm upgrade --install monitoring prometheus-community/kube-prometheus-stack -n monitoring \
  --create-namespace -f monitoring/kube-prometheus-stack.yaml --set grafana.adminPassword=$GRAFANA_PASSWORD
kubectl apply -f k8s/00-namespace.yaml -f k8s/01-jenkins-rbac.yaml
kubectl -n festpass create secret generic festpass-secrets --from-literal=db-password=... \
  --from-literal=signing-key=... --from-literal=admin-token=...
./scripts/make-kubeconfig.sh
docker build -t cia3b-jenkins jenkins
docker run -d --name cia3b-jenkins -u root -p 8095:8080 -e JENKINS_ADMIN_PASSWORD \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v "$PWD/jenkins/secrets/kubeconfig:/run/secrets/festpass-kubeconfig:ro" \
  -v cia3b_jenkins_home:/var/jenkins_home cia3b-jenkins
```

App: http://localhost:8096 (ops console at `/ops`), Jenkins: http://localhost:8095.
