#!/bin/sh
# Shows what the jenkins-deployer ServiceAccount may and may not do.
SA=system:serviceaccount:festpass:jenkins-deployer
check() { label=$1; shift; printf '  %-44s %s\n' "$label" "$(kubectl auth can-i "$@" --as=$SA 2>/dev/null)"; }
echo "jenkins-deployer can:"
check "create deployments in festpass"           create deployments -n festpass
check "create secrets in festpass"               create secrets -n festpass
check "create prometheusrules in festpass"       create prometheusrules.monitoring.coreos.com -n festpass
check "query prometheus (services/proxy)"        get services/http:monitoring-kube-prometheus-prometheus:9090 --subresource=proxy -n monitoring
check "delete pods in monitoring"                delete pods -n monitoring
check "create deployments in default"            create deployments -n default
check "list nodes"                               get nodes
