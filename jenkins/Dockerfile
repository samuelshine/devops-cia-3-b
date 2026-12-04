# Jenkins controller with the CLIs the FestPass pipeline needs.
FROM jenkins/jenkins:lts-jdk21
USER root
ARG KUBECTL_VERSION=v1.34.2
ARG HELM_VERSION=v4.3.2
ARG TARGETARCH
# docker-cli talks to the host daemon through the mounted socket; node runs lint and tests
RUN apt-get update && apt-get install -y --no-install-recommends docker-cli nodejs npm curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL -o /usr/local/bin/kubectl https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${TARGETARCH}/kubectl \
    && chmod +x /usr/local/bin/kubectl \
    && curl -fsSL https://get.helm.sh/helm-${HELM_VERSION}-linux-${TARGETARCH}.tar.gz | tar -xz -C /tmp \
    && mv /tmp/linux-${TARGETARCH}/helm /usr/local/bin/helm && rm -rf /tmp/linux-*
ENV JAVA_OPTS="-Djenkins.install.runSetupWizard=false"
RUN jenkins-plugin-cli --plugins workflow-aggregator git pipeline-stage-view junit timestamper \
    credentials plain-credentials credentials-binding
COPY init.groovy /usr/share/jenkins/ref/init.groovy.d/init.groovy
