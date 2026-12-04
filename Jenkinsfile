// FestPass delivery pipeline: every push to main is linted, tested, packaged and rolled out
// to Kubernetes with Helm. A failed rollout is rolled back automatically, and the build only
// goes green once Prometheus is scraping the new version.
pipeline {
  agent any
  options {
    timestamps()
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '30'))
  }
  triggers {
    pollSCM('* * * * *')   // check GitHub every minute
  }
  environment {
    REGISTRY  = 'localhost:5001'
    IMAGE     = "${REGISTRY}/festpass"
    NAMESPACE = 'festpass'
    RELEASE   = 'festpass'
    PROM      = '/api/v1/namespaces/monitoring/services/http:monitoring-kube-prometheus-prometheus:9090/proxy/api/v1/query'
  }
  stages {
    stage('Checkout') {
      steps {
        checkout scm
        script {
          env.APP_VERSION = sh(script: "node -p \"require('./app/package.json').version\"", returnStdout: true).trim()
          env.TAG = "${env.APP_VERSION}-b${env.BUILD_NUMBER}"
          currentBuild.displayName = "#${env.BUILD_NUMBER} ${env.TAG}"
        }
        sh 'git log -1 --format="commit %h by %an: %s"'
      }
    }
    stage('Install') {
      steps {
        dir('app') { sh 'node --version && npm ci --no-audit --no-fund' }
      }
    }
    stage('Lint') {
      steps {
        dir('app') { sh 'npm run lint' }
        sh 'helm lint chart/festpass'
      }
    }
    stage('Unit Test') {
      steps {
        dir('app') {
          sh 'node --test --test-reporter=spec --test-reporter-destination=stdout --test-reporter=junit --test-reporter-destination=test-results.xml test/'
        }
      }
      post {
        always { junit 'app/test-results.xml' }
      }
    }
    stage('Build Image') {
      steps {
        sh '''
          docker build -t $IMAGE:$TAG \
            --build-arg APP_VERSION=$TAG --build-arg GIT_SHA=$GIT_COMMIT app
          docker image ls $IMAGE:$TAG --format "built {{.Repository}}:{{.Tag}} ({{.Size}})"
        '''
      }
    }
    stage('Push Image') {
      steps {
        sh 'docker push --quiet $IMAGE:$TAG'
      }
    }
    stage('Deploy to Kubernetes') {
      steps {
        withCredentials([file(credentialsId: 'festpass-kubeconfig', variable: 'KUBECONFIG')]) {
          sh '''
            helm upgrade --install $RELEASE chart/festpass -n $NAMESPACE \
              --set image.tag=$TAG --rollback-on-failure --wait --timeout 150s
            kubectl -n $NAMESPACE rollout status deploy/festpass --timeout 60s
            kubectl -n $NAMESPACE get pods -l app.kubernetes.io/component=web -o wide
          '''
        }
      }
    }
    stage('Smoke Test') {
      steps {
        withCredentials([file(credentialsId: 'festpass-kubeconfig', variable: 'KUBECONFIG')]) {
          sh 'helm test $RELEASE -n $NAMESPACE --logs'
        }
      }
    }
    stage('Verify Monitoring') {
      steps {
        withCredentials([file(credentialsId: 'festpass-kubeconfig', variable: 'KUBECONFIG')]) {
          sh '''
            set +x
            # ask Prometheus (through the API server proxy) how many pods report the new version
            q() { kubectl get --raw "$PROM?query=$(node -p 'encodeURIComponent(process.argv[1])' "$1")" \
                  | node -e 'const r=JSON.parse(require("fs").readFileSync(0)).data.result; console.log(r.length ? r[0].value[1] : 0)'; }
            for i in $(seq 1 12); do
              n=$(q "count(festpass_build_info{namespace=\\"festpass\\",version=\\"$TAG\\"})")
              echo "prometheus sees $n pod(s) on $TAG"
              [ "$n" -ge 2 ] && break
              sleep 10
            done
            [ "$n" -ge 2 ] || { echo "new version is not being scraped"; exit 1; }
            echo "firing FestPass alerts: $(q 'count(ALERTS{alertstate="firing",namespace="festpass"})')"
          '''
        }
      }
    }
  }
  post {
    success {
      echo "Released ${env.TAG}: http://localhost:8096"
    }
    failure {
      withCredentials([file(credentialsId: 'festpass-kubeconfig', variable: 'KUBECONFIG')]) {
        sh 'helm history $RELEASE -n $NAMESPACE --max 5 || true'
      }
      echo 'Pipeline failed: the release that is live was not changed (or was rolled back).'
    }
  }
}
