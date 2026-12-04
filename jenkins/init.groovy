// Runs at every Jenkins start: admin user, kubeconfig credential and the festpass pipeline job.
import jenkins.model.Jenkins
import hudson.security.*
import hudson.plugins.git.*
import hudson.triggers.SCMTrigger
import org.jenkinsci.plugins.workflow.job.WorkflowJob
import org.jenkinsci.plugins.workflow.cps.CpsScmFlowDefinition
import com.cloudbees.plugins.credentials.*
import com.cloudbees.plugins.credentials.domains.Domain
import org.jenkinsci.plugins.plaincredentials.impl.FileCredentialsImpl

def j = Jenkins.get()

// local admin account; the password comes from the container environment
def realm = new HudsonPrivateSecurityRealm(false)
realm.createAccount('admin', System.getenv('JENKINS_ADMIN_PASSWORD') ?: 'change-me')
j.setSecurityRealm(realm)
def strategy = new FullControlOnceLoggedInAuthorizationStrategy()
strategy.setAllowAnonymousRead(false)
j.setAuthorizationStrategy(strategy)
j.setNumExecutors(2)

// kubeconfig of the jenkins-deployer ServiceAccount, mounted read-only into the container
def kc = new File('/run/secrets/festpass-kubeconfig')
if (kc.exists()) {
  def store = SystemCredentialsProvider.getInstance().getStore()
  def old = CredentialsProvider.lookupCredentials(FileCredentialsImpl, j).find { it.id == 'festpass-kubeconfig' }
  if (old) store.removeCredentials(Domain.global(), old)
  store.addCredentials(Domain.global(), new FileCredentialsImpl(CredentialsScope.GLOBAL, 'festpass-kubeconfig',
      'kubeconfig for ServiceAccount festpass/jenkins-deployer', 'kubeconfig',
      SecretBytes.fromBytes(kc.bytes)))
}

if (j.getItem('festpass') == null) {
  def scm = new GitSCM(GitSCM.createRepoList('https://github.com/samuelshine/devops-cia-3-b.git', null),
                       [new BranchSpec('*/main')], null, null, [])
  def job = j.createProject(WorkflowJob, 'festpass')
  job.setDefinition(new CpsScmFlowDefinition(scm, 'Jenkinsfile'))
  job.setDescription('FestPass: lint, test, build, push, deploy to Kubernetes with Helm, verify monitoring')
}
j.save()
