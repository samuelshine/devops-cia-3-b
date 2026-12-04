# Generates chart/festpass/dashboards/festpass.json (the JSON is committed and shipped by the chart).
import json, os
DS = {'type': 'prometheus', 'uid': 'prometheus'}
pid = 0
def panel(kind, title, x, y, w, h, targets, unit=None, thresholds=None, extra=None, mappings=None, axis=None, novalue=None, stack=False):
    global pid; pid += 1
    p = {'id': pid, 'type': kind, 'title': title, 'datasource': DS, 'gridPos': {'x': x, 'y': y, 'w': w, 'h': h},
         'targets': [{'datasource': DS, 'expr': e, 'legendFormat': l, 'refId': chr(65 + i),
                      **({'instant': True, 'format': 'table'} if kind == 'table' else {}),
                      **({'instant': True} if kind in ('bargauge', 'stat') else {})}
                     for i, (e, l) in enumerate(targets)],
         'fieldConfig': {'defaults': {}, 'overrides': []}, 'options': {}}
    d = p['fieldConfig']['defaults']
    if unit: d['unit'] = unit
    if thresholds:
        d['thresholds'] = {'mode': 'absolute', 'steps': [{'color': c, 'value': v} for v, c in thresholds]}
        d['color'] = {'mode': 'thresholds'}
    if mappings: d['mappings'] = mappings
    if axis: d.update(axis)
    if novalue: d['noValue'] = novalue
    if kind == 'stat':
        p['options'] = {'colorMode': 'background', 'graphMode': 'none', 'textMode': 'value_and_name' if extra and extra.pop('names', False) else 'auto',
                        'reduceOptions': {'calcs': ['lastNotNull']}}
    if kind == 'timeseries':
        d['custom'] = {'lineWidth': 2, 'fillOpacity': 25 if stack else 10, 'showPoints': 'never',
                       **({'stacking': {'mode': 'normal'}} if stack else {})}
        if thresholds: d['custom']['thresholdsStyle'] = {'mode': 'dashed'}; d['color'] = {'mode': 'palette-classic'}
        p['options'] = {'legend': {'displayMode': 'list', 'placement': 'bottom'}, 'tooltip': {'mode': 'multi'}}
    if kind == 'bargauge':
        p['options'] = {'orientation': 'horizontal', 'displayMode': 'basic', 'showUnfilled': True, 'reduceOptions': {'calcs': ['lastNotNull']}}
    if extra: p.update(extra)
    return p

NS = 'namespace="festpass"'
ERR = 'max(festpass:error_ratio:rate1m)'
G, R, O, B = 'green', 'red', 'orange', 'blue'
panels = [
  panel('stat', 'Pods up', 0, 0, 3, 4, [(f'sum(up{{job="festpass",{NS}}}) or vector(0)', '')], thresholds=[(None, R), (1, O), (2, G)]),
  panel('stat', 'Version live', 3, 0, 4, 4, [(f'count by (version) (festpass_build_info{{{NS}}})', '{{version}}')], thresholds=[(None, B)],
        extra={'names': True}),
  panel('stat', 'Req / sec', 7, 0, 3, 4, [(f'sum(rate(festpass_http_requests_total{{{NS}}}[1m]))', '')], unit='reqps', thresholds=[(None, B)]),
  panel('stat', 'Error rate', 10, 0, 3, 4, [(f'({ERR}) or vector(0)', '')], unit='percentunit', thresholds=[(None, G), (0.05, R)]),
  panel('stat', 'p95', 13, 0, 3, 4, [('max(festpass:latency_p95:rate1m) or vector(0)', '')], unit='s', thresholds=[(None, G), (0.5, O)]),
  panel('stat', 'Passes issued', 16, 0, 4, 4, [(f'sum(max by (event) (festpass_event_capacity{{{NS}}}) - max by (event) (festpass_seats_remaining{{{NS}}}))', '')], thresholds=[(None, '#ff5a36')]),
  panel('stat', 'Firing alerts', 20, 0, 4, 4, [(f'count(ALERTS{{alertstate="firing",{NS}}}) or vector(0)', '')], thresholds=[(None, G), (1, R)]),

  panel('timeseries', 'Requests / sec by status', 0, 4, 12, 8, [(f'sum by (status) (rate(festpass_http_requests_total{{{NS}}}[1m]))', '{{status}}')], unit='reqps', stack=True),
  panel('timeseries', 'Error rate (alert at 5%)', 12, 4, 12, 8, [(f'({ERR}) or vector(0)', 'error rate')], unit='percentunit', thresholds=[(None, G), (0.05, R)], axis={'min': 0, 'max': 0.5}),

  panel('timeseries', 'Latency percentiles (alert at 500 ms)', 0, 12, 12, 8,
        [(f'histogram_quantile({q}, sum by (le) (rate(festpass_http_request_duration_seconds_bucket{{{NS}}}[1m])))', f'p{int(q*100)}') for q in (0.5, 0.95, 0.99)],
        unit='s', thresholds=[(None, G), (0.5, O)], axis={'min': 0, 'softMax': 0.6}),
  panel('timeseries', 'Replicas: autoscaler vs ready pods', 0 + 12, 12, 12, 8,
        [(f'kube_horizontalpodautoscaler_status_desired_replicas{{{NS}}}', 'HPA desired'),
         (f'kube_deployment_status_replicas_available{{{NS},deployment="festpass"}}', 'ready pods'),
         (f'kube_horizontalpodautoscaler_spec_max_replicas{{{NS}}}', 'HPA max')], axis={'min': 0, 'decimals': 0}),

  panel('timeseries', 'CPU per pod (request 100m, HPA target 60%)', 0, 20, 12, 8,
        [(f'sum by (pod) (rate(container_cpu_usage_seconds_total{{{NS},container="festpass"}}[1m]))', '{{pod}}')], unit='cores', axis={'min': 0}),
  panel('timeseries', 'Pods by version (rolling updates)', 12, 20, 12, 8,
        [(f'count by (version) (festpass_build_info{{{NS}}})', 'v{{version}}')], axis={'min': 0, 'decimals': 0}, stack=True),

  panel('timeseries', 'Passes issued / min by event', 0, 28, 12, 8,
        [(f'sum by (event) (rate(festpass_registrations_total{{{NS}}}[1m])) * 60', '{{event}}')], axis={'min': 0}),
  panel('timeseries', 'Requests / sec by pod (load balancing)', 12, 28, 12, 8,
        [(f'sum by (pod) (rate(festpass_http_requests_total{{{NS}}}[1m]))', '{{pod}}')], unit='reqps', axis={'min': 0}),

  panel('bargauge', 'Seats left by event', 0, 36, 10, 9,
        [(f'max by (event) (festpass_seats_remaining{{{NS}}}) / max by (event) (festpass_event_capacity{{{NS}}})', '{{event}}')],
        unit='percentunit', thresholds=[(None, R), (0.1, O), (0.3, G)], axis={'min': 0, 'max': 1}),
  panel('table', 'FestPass alerts (pending and firing)', 10, 36, 14, 9, [(f'ALERTS{{{NS}}}', '')], novalue='No FestPass alerts pending or firing',
        extra={'transformations': [{'id': 'organize', 'options': {
            'excludeByName': {'Time': True, 'Value': True, '__name__': True, 'namespace': True, 'container': True, 'endpoint': True, 'instance': True, 'job': True, 'service': True, 'prometheus': True, 'horizontalpodautoscaler': True},
            'indexByName': {'alertname': 0, 'alertstate': 1, 'severity': 2}}}]}),
]
dash = {'uid': 'festpass', 'title': 'FestPass – Service Overview', 'tags': ['festpass', 'cia-3-b'], 'timezone': 'browser',
        'refresh': '10s', 'time': {'from': 'now-30m', 'to': 'now'}, 'schemaVersion': 41, 'version': 1, 'panels': panels}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'chart', 'festpass', 'dashboards', 'festpass.json')
json.dump(dash, open(out, 'w'), indent=1); print(os.path.normpath(out))
