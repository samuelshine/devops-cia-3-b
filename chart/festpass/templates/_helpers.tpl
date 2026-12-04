{{- define "festpass.labels" -}}
app.kubernetes.io/name: festpass
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Values.image.tag | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
{{- end }}

{{- define "festpass.selector" -}}
app.kubernetes.io/name: festpass
app.kubernetes.io/component: web
{{- end }}

{{/* DATABASE_URL built from the Secret, shared by the app, the hook Job and the CronJob */}}
{{- define "festpass.dbEnv" -}}
- name: DB_PASSWORD
  valueFrom: { secretKeyRef: { name: {{ .Values.existingSecret }}, key: db-password } }
- name: DATABASE_URL
  value: postgres://{{ .Values.postgres.user }}:$(DB_PASSWORD)@festpass-db:5432/{{ .Values.postgres.database }}
{{- end }}
