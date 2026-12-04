# Renders terminal transcripts and browser shots into screenshots/, then builds the Word doc.
# usage: python3 scripts/build_doc.py <work-dir with tx/ and shots/>
import os, re, sys
from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.shared import Inches, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

W = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
SHOTS = os.path.join(ROOT, 'screenshots')
STEPS = [
 ('Setup', [
  ('01-tools', 'Tool versions and the three-node Docker Desktop cluster.'),
  ('02-project', 'Project layout: app, Helm chart, Jenkins, monitoring, manifests.'),
  ('03-tests', 'Lint and unit tests pass locally.'),
  ('05-helm-lint', 'Helm chart passes lint; rendered object kinds listed.')]),
 ('Monitoring stack', [
  ('06-monitoring-install', 'kube-prometheus-stack installed with Helm in the monitoring namespace.'),
  ('07-monitoring-pods', 'Prometheus, Alertmanager, Grafana, operator and exporters running.')]),
 ('Cluster access for Jenkins', [
  ('08-namespace-secret', 'Namespace and app Secret created outside Git.'),
  ('09-rbac', 'Jenkins ServiceAccount limited to festpass plus Prometheus queries.')]),
 ('Jenkins CI/CD pipeline', [
  ('11-jenkins-run', 'Jenkins image with kubectl, Helm, Docker CLI and Node.'),
  ('@jenkins-creds', 'Deployer kubeconfig stored as a Jenkins file credential.'),
  ('12-jenkinsfile', 'Jenkinsfile stages, SCM polling and rollback-on-failure deploy.'),
  ('13-git-push', 'Repository created on GitHub and code pushed.')]),
 ('First deployment (build 1)', [
  ('@jenkins-b1', 'Build 1 passes all stages and deploys 1.0.0.'),
  ('19-console-b9', 'Jenkins console: Helm deploy, smoke test, Prometheus check.'),
  ('16-get-all', 'Deployment, StatefulSet, LoadBalancer, HPA, PDB, CronJob, PVC created.'),
  ('17-helm', 'Helm release festpass installed at revision 1.')]),
 ('Application', [
  ('@app-v1', 'FestPass events page served from Kubernetes on port 8096.'),
  ('@app-register', 'A student registers for Hack/24.'),
  ('@app-pass', 'Signed e-pass issued, showing the pod that served it.'),
  ('@app-dup', 'Duplicate registration is rejected.'),
  ('@ops-v1', 'Ops console, unlocked with the admin token from the Secret.')]),
 ('Monitoring the app', [
  ('@prom-targets', 'Prometheus scrapes every FestPass pod via the ServiceMonitor.'),
  ('@prom-rules', 'Six FestPass alert rules loaded from the PrometheusRule.'),
  ('24-am-route', 'AlertmanagerConfig routes festpass alerts to the app webhook.'),
  ('@grafana-full', 'Grafana dashboard loaded automatically from the Helm chart.')]),
 ('Continuous delivery: rolling update to 1.1.0', [
  ('25-v11-push', 'Version 1.1.0 pushed while the traffic watcher runs.'),
  ('@jenkins-b2-trigger', 'Build 2 started automatically by the SCM poll.'),
  ('26-rollout', 'Rolling update: new pods surge in, old pods terminate.'),
  ('27-watcher', 'Every request returned 200 during the update.'),
  ('@grafana-v11', 'Grafana shows pods switching version on each release.'),
  ('@app-v11-find', 'New Find-my-pass feature verifies the pass signature.')]),
 ('Quality gate: failing unit test', [
  ('30-bad-test-push', 'A refactor removes the zero floor on seats left.'),
  ('@jenkins-b4', 'Build 4 fails at Unit Test; nothing after it runs.'),
  ('@jenkins-b4-console', 'Test output: seats left returned -15 instead of 0.'),
  ('@jenkins-b4-tests', 'Jenkins test report flags the regression.'),
  ('33-still-v11', 'Cluster still runs 1.1.0; nothing was deployed.'),
  ('34-revert', 'Change reverted and pushed; build 5 is green.')]),
 ('Automatic rollback: bad release 1.2.0', [
  ('35-v12-push', '1.2.0 needs GATE_API_URL, but the chart lacks it.'),
  ('37-crashloop', 'New pod crash-loops; old pods keep serving 1.1.0.'),
  ('@jenkins-b6-console', 'Helm times out and rolls back automatically.'),
  ('38-rollback', 'History shows failed revision and rollback; zero failed requests.'),
  ('@prom-restart', 'FestPassPodRestarting alert fires for the crashing pod.'),
  ('@ops-restart', 'Alertmanager delivered the restart alert to the ops console.'),
  ('40-fix-push', 'Fix 1.2.1 adds GATE_API_URL to the chart ConfigMap.'),
  ('41-fixed', 'Build 7 deploys 1.2.1 successfully.')]),
 ('Autoscaling under a registration rush', [
  ('42-rush-start', 'Rush Job started: 60 clients for four minutes.'),
  ('43-hpa-watch', 'HPA scales from 2 to 6 pods within a minute.'),
  ('44a-rush-pinned', 'First rush: keep-alive pinned traffic to two pods.'),
  ('44-top', 'After the fix, CPU is spread over all six pods.'),
  ('@grafana-cpu-rush', 'CPU per pod: two busy pods, then six.'),
  ('@grafana-pods-rush', 'Requests per pod before and after the connection fix.'),
  ('@grafana-replicas-rush', 'Autoscaler replicas rise to six in each rush.'),
  ('45-rush-result', 'Second rush: 1,117 req/s, p95 122 ms, six pods.'),
  ('@prom-scaled', 'FestPassScaledToMax fires at the replica limit.'),
  ('@ops-rush', 'Ops console shows scaling and almost-full alerts.'),
  ('@app-soldout', 'Pro Show is sold out after the rush.')]),
 ('Alerting: injected errors', [
  ('@ops-chaos-set', '20% error rate injected from the ops console.'),
  ('@prom-err-pending', 'FestPassHighErrorRate goes pending.'),
  ('@prom-err-firing', 'FestPassHighErrorRate fires after one minute.'),
  ('@am-alerts', 'Alertmanager groups festpass alerts to the festpass-ops receiver.'),
  ('@ops-chaos-alert', 'The critical alert reaches the ops console.'),
  ('@grafana-errors', 'Error rate crosses the 5% line in Grafana.'),
  ('@ops-resolved', 'After reset, the resolved notification arrives.')]),
 ('CronJob and final state', [
  ('46-cronjob', 'Summary CronJob runs every two minutes; seed hook completed.'),
  ('50-final', 'Final state: two pods, autoscaler idle, CronJob scheduling.'),
  ('@jenkins-final', 'Jenkins history: green releases and two blocked bad changes.'),
  ('@github-repo', 'Source code on GitHub.')]),
]
URL = {'app': 'localhost:8096/', 'ops': 'localhost:8096/ops', 'jenkins': 'localhost:8095/job/festpass/',
       'prom': 'localhost:9095/alerts', 'grafana': 'localhost:3005/d/festpass', 'am': 'localhost:9097/#/alerts',
       'github': 'github.com/samuelshine/devops-cia-3-b'}
URL_FIX = {'prom-targets': 'localhost:9095/targets', 'jenkins-creds': 'localhost:8095/manage/credentials/'}

reg = ImageFont.truetype('/System/Library/Fonts/Menlo.ttc', 26, index=0)
bold = ImageFont.truetype('/System/Library/Fonts/Menlo.ttc', 26, index=1)
tf = ImageFont.truetype('/System/Library/Fonts/SFNS.ttf', 24)
CW = reg.getlength('M'); LH = 36; PAD = 28; BAR = 56; MAXC = 124
BG = (30, 31, 36); FG = (220, 223, 228); GREEN = (126, 211, 135); BLUE = (122, 176, 255); RED = (255, 123, 114)
PROMPT = 'samuel@macbook cia-3-b % '

def frame(w, h, title, bg=BG, dark=True):
    img = Image.new('RGB', (w, h), (236, 236, 236)); d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, w - 1, h - 1], 18, fill=bg)
    d.rounded_rectangle([0, 0, w - 1, BAR + 18], 18, fill=(52, 54, 60) if dark else (232, 232, 232))
    d.rectangle([0, BAR, w - 1, BAR + 18], fill=bg)
    for i, c in enumerate([(255, 95, 87), (254, 188, 46), (40, 200, 64)]):
        d.ellipse([24 + i * 34, BAR // 2 - 10, 44 + i * 34, BAR // 2 + 10], fill=c)
    tw = d.textlength(title, font=tf); d.text(((w - tw) / 2, BAR // 2 - 14), title, font=tf, fill=(200, 200, 205) if dark else (70, 70, 70))
    return img, d

def terminal(name, out):
    raw = open(os.path.join(W, 'tx', name + '.txt')).read().rstrip('\n').split('\n')
    lines = []
    for l in raw:
        l = l.rstrip().replace('\t', '    ').replace('ℹ', 'i')
        while len(l) > MAXC: lines.append(l[:MAXC]); l = '  ' + l[MAXC:]
        lines.append(l)
    cols = max(60, max(len(l) for l in lines))
    img, d = frame(int(PAD * 2 + cols * CW), BAR + PAD * 2 + LH * len(lines), 'samuel — cia-3-b — zsh')
    y = BAR + PAD
    for l in lines:
        if l.startswith(PROMPT):
            d.text((PAD, y), 'samuel@macbook', font=bold, fill=GREEN)
            d.text((PAD + CW * 14, y), ' cia-3-b %', font=bold, fill=BLUE)
            d.text((PAD + CW * 24, y), l[len(PROMPT) - 1:], font=bold, fill=FG)
        else:
            col = FG
            if re.search(r'(✔|successfully|Succeeded|SUCCESS|deployed|Running|Complete| yes$|metrics: ok|200 )', l): col = GREEN
            if re.search(r'(✖|FATAL|Error|ERROR|FAILED|failed|CrashLoopBackOff|rejected|Terminating| no$|not ok)', l): col = RED
            d.text((PAD, y), l, font=reg, fill=col)
        y += LH
    img.save(out)

def browser(name, out):
    shot = Image.open(os.path.join(W, 'shots', name + '.png')).convert('RGB')
    url = URL_FIX.get(name, URL[name.split('-')[0]])
    w, h = shot.size; top = BAR + 44
    img, d = frame(w, h + top, '', bg=(255, 255, 255), dark=False)
    d.rectangle([0, BAR, w, top], fill=(242, 242, 242))
    d.rounded_rectangle([140, BAR + 4, w - 140, top - 8], 10, fill=(255, 255, 255), outline=(210, 210, 210))
    d.text((160, BAR + 8), ('https://' if url.startswith('github') else 'http://') + url, font=tf, fill=(60, 60, 60))
    img.paste(shot, (0, top)); img.save(out)

os.makedirs(SHOTS, exist_ok=True)
for f in os.listdir(SHOTS): os.remove(os.path.join(SHOTS, f))
files = []
n = 0
for _, items in STEPS:
    for key, cap in items:
        n += 1; name = key.lstrip('@'); out = os.path.join(SHOTS, f'{n:02d}-{re.sub(r"^[0-9a]+-", "", name)}.png')
        (browser if key.startswith('@') else terminal)(name, out); files.append(out)
assert all(len(c.split()) <= 12 for _, it in STEPS for _, c in it)

# ---------- document ----------
doc = Document(os.path.join(ROOT, '..', 'lab-5', 'DevOps-Lab-5-Documentation.docx'))
body = doc.element.body
for el in list(body):
    if not el.tag.endswith('sectPr'): body.remove(el)
for sec in doc.sections:
    for part in (sec.footer, sec.header, sec.first_page_footer):
        for el in part._element.iter(qn('w:t')):
            if el.text and 'Lab 5' in el.text: el.text = el.text.replace('Lab 5', 'CIA 3 (B)')

def p(text, style=None, bold=False, size=None, after=6):
    para = doc.add_paragraph(style=style) if style else doc.add_paragraph()
    r = para.add_run(text); r.bold = bold
    if size: r.font.size = Pt(size)
    para.paragraph_format.space_after = Pt(after); return para

def table(rows, widths):
    t = doc.add_table(rows=len(rows), cols=len(rows[0]))
    b = OxmlElement('w:tblBorders')
    for s in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        e = OxmlElement(f'w:{s}'); e.set(qn('w:val'), 'single'); e.set(qn('w:sz'), '4'); e.set(qn('w:color'), 'BFBFBF'); b.append(e)
    t._tbl.tblPr.append(b)
    for i, row in enumerate(rows):
        for j, v in enumerate(row):
            c = t.cell(i, j); c.text = ''; r = c.paragraphs[0].add_run(v); r.bold = i == 0; r.font.size = Pt(10); c.width = Inches(widths[j])
            if i == 0:
                s = OxmlElement('w:shd'); s.set(qn('w:val'), 'clear'); s.set(qn('w:fill'), 'DEEAF6'); c._tc.get_or_add_tcPr().append(s)
    doc.add_paragraph()

p('DevOps Mini Project (CIA 3 B)', style='Title')
p('FestPass: CI/CD, Kubernetes and monitoring, end to end', size=13)
table([['Field', 'Details'], ['Name', 'Samuel Shine'], ['Roll Number', '2547149'], ['Subject', 'DevOps'],
       ['Programme', 'MCA, Christ University'], ['Date', '5 December 2026'],
       ['GitHub', 'https://github.com/samuelshine/devops-cia-3-b']], [1.6, 4.6])

p('Use case', style='Heading1')
p('FestPass handles registration and e-passes for a university fest. Sign-ups open in a rush, '
  'so releases must not drop requests, pods must scale with load, and failures must raise alerts.')

p('Tools used', style='Heading1')
table([['Area', 'Tool', 'Concept from'],
       ['App', 'Node 22, Express, Postgres 16, prom-client', 'Lab 8'],
       ['Build', 'ESLint, node:test, multi-stage Dockerfile, local registry', 'Labs 2, 3'],
       ['CI/CD', 'Jenkins (in Docker), Jenkinsfile, SCM polling', 'Lab 7'],
       ['Deploy', 'Kubernetes v1.34, Helm 4 chart, RBAC ServiceAccount', 'Labs 5, 6'],
       ['Kubernetes objects', 'Deployment, StatefulSet, Service, HPA, PDB, ConfigMap, Secret, Job, CronJob', 'Lab 6, CIA 3'],
       ['Monitoring', 'kube-prometheus-stack: Prometheus, Alertmanager, Grafana', 'Lab 8']], [1.3, 3.5, 1.4])

p('Pipeline flow', style='Heading1')
p('git push → Jenkins (lint, test, build, push, helm upgrade --rollback-on-failure, helm test, Prometheus check) '
  '→ Kubernetes → Prometheus scrapes pods → Alertmanager → app ops console and Grafana.')

p('Steps', style='Heading1')
i = 0
for head, items in STEPS:
    p(head, style='Heading2')
    for _, cap in items:
        path = files[i]; i += 1
        p(f'{i}. {cap}', after=4).paragraph_format.keep_with_next = True
        w, h = Image.open(path).size; width = 6.2
        if h / w * width > 8.0: width = 8.0 * w / h
        para = doc.add_paragraph(); para.alignment = WD_ALIGN_PARAGRAPH.CENTER
        para.add_run().add_picture(path, width=Inches(width)); para.paragraph_format.space_after = Pt(12)

p('Result', style='Heading1')
for t in ['9 Jenkins builds: 7 releases, 1 failing test blocked, 1 bad release rolled back.',
          'No failed requests during rolling updates or the bad release.',
          'HPA scaled 2 to 6 pods; alerts reached the app and resolved.',
          'Lesson: keep-alive connections pinned load to two pods until fixed.']:
    p(t)
out = os.path.join(ROOT, 'DevOps_Mini_Project_CIA3B_Samuel_Shine.docx'); doc.save(out); print(out, len(files), 'screenshots')
