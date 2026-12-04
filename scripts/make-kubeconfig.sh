#!/bin/sh
# Writes jenkins/secrets/kubeconfig for the jenkins-deployer ServiceAccount.
# The Jenkins container reaches the Docker Desktop API server through host.docker.internal;
# tls-server-name keeps certificate checks on (the cert is issued for "localhost").
set -e
OUT=jenkins/secrets/kubeconfig
mkdir -p jenkins/secrets
SERVER=$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')
PORT=${SERVER##*:}
CA=$(kubectl -n festpass get secret jenkins-deployer-token -o jsonpath='{.data.ca\.crt}')
TOKEN=$(kubectl -n festpass get secret jenkins-deployer-token -o jsonpath='{.data.token}' | base64 -d)
cat > $OUT <<YAML
apiVersion: v1
kind: Config
clusters:
- name: docker-desktop
  cluster:
    server: https://host.docker.internal:$PORT
    tls-server-name: localhost
    certificate-authority-data: $CA
users:
- name: jenkins-deployer
  user:
    token: $TOKEN
contexts:
- name: jenkins-deployer@docker-desktop
  context: { cluster: docker-desktop, user: jenkins-deployer, namespace: festpass }
current-context: jenkins-deployer@docker-desktop
YAML
chmod 600 $OUT
echo "wrote $OUT (server https://host.docker.internal:$PORT, user jenkins-deployer)"
