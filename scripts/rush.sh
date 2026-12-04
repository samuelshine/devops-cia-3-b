#!/bin/sh
# Starts the rush Job with the image that is live right now.
set -e
IMAGE=$(kubectl -n festpass get deploy festpass -o jsonpath='{.spec.template.spec.containers[0].image}')
kubectl -n festpass delete job rush --ignore-not-found --wait
sed "s|image: IMAGE|image: $IMAGE|" k8s/rush-job.yaml | kubectl apply -f -
echo "rush started with $IMAGE"
