import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Background, Controls, ReactFlow, type Edge, type Node } from '@xyflow/react'
import { Download, Plus, RefreshCw, Search, Sparkles, Trash2, Check, ArrowUpRight, CircleAlert } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { apiError, http } from './api'
import { Button } from './components/ui/button'

type PageKey = 'dashboard' | 'monitoring' | 'services' | 'anomalies' | 'ai-insights' | 'root-cause' | 'incidents' | 'recovery' | 'recovery-verification' | 'incident-history' | 'reports' | 'settings'
type Row = Record<string, unknown>
type Summary = { services: number; open_incidents: number; open_anomalies: number; metric_records: number; metrics: { metric: string; value: number; unit: string; source: string; recorded_at: string }[]; monitoring_mode: string }

const pageMeta: Record<PageKey, { title: string; description: string }> = {
  dashboard: { title: 'Operations overview', description: 'Current service posture and investigation workload.' },
  monitoring: { title: 'Infrastructure monitoring', description: 'Recorded metrics, operational logs, and system events.' },
  services: { title: 'Services', description: 'Your private service inventory and ownership context.' },
  anomalies: { title: 'Anomaly detection', description: 'Investigate signals recorded for your services.' },
  'ai-insights': { title: 'AI insights', description: 'Evidence-aware operational summaries and recommendations.' },
  'root-cause': { title: 'Root cause analysis', description: 'Review evidence and generate unconfirmed hypotheses.' },
  incidents: { title: 'Incident management', description: 'Track active investigations, status, and timeline.' },
  recovery: { title: 'Recovery center', description: 'Review recovery actions and run simulations only.' },
  'recovery-verification': { title: 'Recovery verification', description: 'See recorded verification outcomes and measurement limits.' },
  'incident-history': { title: 'Incident history', description: 'Search previous and resolved incidents.' },
  reports: { title: 'Reports', description: 'User-scoped operational summaries and export.' },
  settings: { title: 'Settings', description: 'Manage your personal workspace preferences.' },
}

function rowsOf(value: unknown): Row[] {
  return Array.isArray(value) ? value as Row[] : []
}

function text(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function displayDate(value: unknown): string {
  if (!value) return '—'
  const date = new Date(String(value))
  return Number.isNaN(date.valueOf()) ? text(value) : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

function StateMessage({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={`state-message${error ? ' state-error' : ''}`}>{error ? <CircleAlert size={16} /> : null}<span>{children}</span></div>
}

function Table({ columns, rows, onRow, actions }: { columns: string[]; rows: Row[]; onRow?: (row: Row) => void; actions?: (row: Row) => ReactNode }) {
  if (!rows.length) return <div className="empty-state"><span className="empty-icon"><Search size={19} /></span><strong>Nothing to show yet</strong><span>Records added to this workspace will appear here.</span></div>
  return <div className="table-scroll"><table><thead><tr>{columns.map((column) => <th key={column}>{column.replaceAll('_', ' ')}</th>)}{actions && <th className="action-heading">Actions</th>}</tr></thead><tbody>
    {rows.map((row, index) => <tr key={text(row.id) === '—' ? index : text(row.id)} onClick={() => onRow?.(row)} className={onRow ? 'selectable-row' : ''}>
      {columns.map((column) => <td key={column}>{column === 'created_at' || column === 'updated_at' || column === 'recorded_at' ? displayDate(row[column]) : column === 'severity' || column === 'status' || column === 'source' ? <span className={`tag tag-${text(row[column]).toLowerCase().replaceAll('_', '-')}`}>{text(row[column])}</span> : <span className={column === 'id' ? 'mono-cell' : ''}>{text(row[column])}</span>}</td>)}
      {actions && <td className="row-actions" onClick={(event) => event.stopPropagation()}>{actions(row)}</td>}
    </tr>)}
  </tbody></table></div>
}

export function WorkspacePage({ page }: { page: PageKey }) {
  const [data, setData] = useState<unknown>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [searchText, setSearchText] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [severityFilter, setSeverityFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [form, setForm] = useState<Record<string, string>>({})
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        const statusOptions = page === 'anomalies' ? ['open', 'investigating', 'resolved', 'dismissed'] : ['open', 'investigating', 'mitigated', 'resolved']
        const activeStatus = ['anomalies', 'incidents'].includes(page) && statusOptions.includes(statusFilter) ? statusFilter : ''
        const activeSeverity = ['critical', 'high', 'medium', 'low'].includes(severityFilter) ? severityFilter : ''
        const searchConfig = { params: { ...(appliedSearch ? { search: appliedSearch } : {}), ...(activeSeverity ? { severity: activeSeverity } : {}), ...(activeStatus ? { status: activeStatus } : {}) } }
        let result: unknown
        switch (page) {
          case 'dashboard': result = await http.get<Summary>('/dashboard/summary'); break
          case 'monitoring': {
            const [metrics, logs, events] = await Promise.all([
              http.get<{ data: Row[]; source_note: string }>('/monitoring/metrics'),
              http.get<Row[]>('/monitoring/logs'),
              http.get<Row[]>('/monitoring/events'),
            ])
            result = { metrics: metrics.data, source_note: metrics.source_note, logs, events }
            break
          }
          case 'services': result = await http.get<Row[]>('/services', searchConfig); break
          case 'anomalies': result = await http.get<Row[]>('/anomalies', searchConfig); break
          case 'ai-insights': result = await http.get<Row[]>('/ai-insights'); break
          case 'root-cause': result = await http.get<Row[]>('/incidents'); break
          case 'incidents': result = await http.get<Row[]>('/incidents', searchConfig); break
          case 'incident-history': result = await http.get<Row[]>('/incidents', { params: { ...searchConfig.params, status: 'resolved' } }); break
          case 'recovery': {
            const [actions, history] = await Promise.all([http.get<Row[]>('/recovery/actions'), http.get<Row[]>('/recovery/history')])
            result = { actions, history }
            break
          }
          case 'recovery-verification': result = await http.get<Row[]>('/recovery/verification'); break
          case 'reports': result = await http.get<Row>('/reports'); break
          case 'settings': result = await http.get<Row>('/settings'); break
        }
        if (active) setData(result)
      } catch (reason) {
        if (active) setError(apiError(reason))
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [page, appliedSearch, severityFilter, statusFilter, refreshKey])

  useEffect(() => {
    if (page !== 'incidents' || !selectedId) { setDetail(null); return }
    let active = true
    http.get<Row>(`/incidents/${selectedId}`).then((result) => { if (active) setDetail(result) }).catch((reason) => { if (active) setError(apiError(reason)) })
    return () => { active = false }
  }, [page, selectedId, refreshKey])

  function refresh() { setRefreshKey((current) => current + 1) }
  function updateField(key: string, value: string) { setForm((current) => ({ ...current, [key]: value })) }
  function field(key: string, fallback = '') { return form[key] ?? fallback }
  async function submit(event: FormEvent<HTMLFormElement>, path: string, payload: unknown, success: string) {
    event.preventDefault()
    setBusy(true); setError(''); setNotice('')
    try {
      await http.post(path, payload)
      setForm({}); setNotice(success); refresh()
    } catch (reason) { setError(apiError(reason)) } finally { setBusy(false) }
  }
  async function mutate(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setNotice('')
    try { await action(); setNotice(success); refresh() } catch (reason) { setError(apiError(reason)) } finally { setBusy(false) }
  }

  const title = pageMeta[page]
  const searchForm = ['services', 'anomalies', 'incidents', 'incident-history'].includes(page)
  const report = data as Row | null
  const reportSummary = report && typeof report.summary === 'object' ? report.summary as Row : {}
  const dashboard = data as Summary | null
  const monitor = data && typeof data === 'object' ? data as Row : {}
  const serviceRows = rowsOf(data)
  const incidentRows = rowsOf(data)
  const detailTimeline = detail && Array.isArray(detail.timeline) ? detail.timeline as Row[] : []

  return <motion.section className="workspace-page" initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
    <div className="page-heading"><div><span className="eyebrow">PROJECT SENTINEL / {page.replaceAll('-', ' ').toUpperCase()}</span><h1>{title.title}</h1><p>{title.description}</p></div><div className="heading-actions"><Button variant="outline" size="icon" title="Refresh data" aria-label="Refresh data" onClick={refresh}><RefreshCw size={16} /></Button>{page === 'reports' && <Button variant="outline" onClick={() => void mutate(() => http.download('/reports/incidents.csv', 'sentinel-incidents.csv'), 'CSV export downloaded.')}><Download size={15} /> Export CSV</Button>}</div></div>
    {page === 'monitoring' && <div className="data-notice"><ActivityLabel /> <span>{text(monitor.source_note || 'Monitoring source will be reported with each record.')}</span></div>}
    {notice && <StateMessage>{notice}</StateMessage>}
    {error && <StateMessage error>{error}</StateMessage>}
    {searchForm && <form className="toolbar-search" onSubmit={(event) => { event.preventDefault(); setAppliedSearch(searchText.trim()) }}><div className="search-field"><Search size={16} /><input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder={`Search ${page.replace('-', ' ')}…`} /></div>{(page === 'anomalies' || page === 'incidents' || page === 'incident-history') && <select aria-label="Filter by severity" value={severityFilter} onChange={(event) => setSeverityFilter(event.target.value)}><option value="">All severities</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>}{page === 'anomalies' && <select aria-label="Filter by anomaly status" value={['open', 'investigating', 'resolved', 'dismissed'].includes(statusFilter) ? statusFilter : ''} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option><option value="open">Open</option><option value="investigating">Investigating</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option></select>}{page === 'incidents' && <select aria-label="Filter by incident status" value={['open', 'investigating', 'mitigated', 'resolved'].includes(statusFilter) ? statusFilter : ''} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option><option value="open">Open</option><option value="investigating">Investigating</option><option value="mitigated">Mitigated</option><option value="resolved">Resolved</option></select>}<Button variant="outline" type="submit">Search</Button>{(appliedSearch || severityFilter || statusFilter) && <Button variant="ghost" type="button" onClick={() => { setSearchText(''); setAppliedSearch(''); setSeverityFilter(''); setStatusFilter('') }}>Clear</Button>}</form>}
    {loading ? <div className="loading-state"><span className="loader" /> Loading workspace data…</div> : <>
      {page === 'dashboard' && dashboard && <Dashboard summary={dashboard} />}
      {page === 'services' && <>
        <section className="section-block"><SectionTitle eyebrow="INVENTORY" title="Registered services" count={serviceRows.length} /><Table columns={['name', 'environment', 'status', 'endpoint', 'created_at']} rows={serviceRows} actions={(row) => <Button variant="ghost" size="icon" title="Delete service" aria-label="Delete service" onClick={() => void mutate(() => http.delete(`/services/${text(row.id)}`), 'Service removed.')}><Trash2 size={15} /></Button>} /></section>
        <form className="inline-form" onSubmit={(event) => void submit(event, '/services', { name: field('name'), environment: field('environment', 'Development'), endpoint: field('endpoint') }, 'Service registered.') }><div className="form-heading"><Plus size={16} /><strong>Add service</strong></div><label>Name<input required value={field('name')} onChange={(event) => updateField('name', event.target.value)} placeholder="payments-api" /></label><label>Environment<input value={field('environment', 'Development')} onChange={(event) => updateField('environment', event.target.value)} /></label><label>Endpoint<input value={field('endpoint')} onChange={(event) => updateField('endpoint', event.target.value)} placeholder="Optional URL" /></label><Button disabled={busy}>Add service</Button></form>
      </>}
      {page === 'monitoring' && <Monitoring data={monitor} form={form} updateField={updateField} onSubmit={(event) => void submit(event, '/monitoring/metrics', { metric_name: field('metric_name'), value: Number(field('value')), unit: field('unit'), service_id: field('service_id') || null }, 'Metric record saved as manual data.')} />}
      {page === 'anomalies' && <>
        <div className="section-block"><SectionTitle eyebrow="SIGNALS" title="Anomaly records" /><Table columns={['title', 'severity', 'status', 'description', 'source', 'created_at']} rows={rowsOf(data)} actions={(row) => <Button variant="outline" size="sm" disabled={text(row.status) === 'resolved' || busy} onClick={() => void mutate(() => http.patch(`/anomalies/${text(row.id)}/status?status=resolved`), 'Anomaly marked resolved.')}>Resolve</Button>} /></div>
        <form className="inline-form" onSubmit={(event) => void submit(event, '/anomalies', { title: field('title'), severity: field('severity', 'medium'), description: field('description') }, 'Anomaly recorded.') }><div className="form-heading"><Plus size={16} /><strong>Record anomaly</strong></div><label>Title<input required value={field('title')} onChange={(event) => updateField('title', event.target.value)} /></label><label>Severity<select value={field('severity', 'medium')} onChange={(event) => updateField('severity', event.target.value)}><option>low</option><option>medium</option><option>high</option><option>critical</option></select></label><label>Description<input value={field('description')} onChange={(event) => updateField('description', event.target.value)} /></label><Button disabled={busy}>Save anomaly</Button></form>
      </>}
      {page === 'ai-insights' && <><div className="module-toolbar"><div className="data-notice"><Sparkles size={16} /><span>Provider status is shown on every generated insight. Unconfigured AI responses are labeled demonstration.</span></div><Button disabled={busy} onClick={() => void mutate(() => http.post('/ai-insights/generate', { kind: 'operational_summary' }), 'Insight generated and stored.') }><Sparkles size={15} /> Generate summary</Button></div><InsightList rows={rowsOf(data)} /></>}
      {page === 'root-cause' && <RootCause key={refreshKey} rows={incidentRows} busy={busy} onAnalyze={(incidentId) => void mutate(() => http.post(`/root-cause/${incidentId}/analyze`), 'Hypothesis saved. It remains unconfirmed.')} />}
      {page === 'incidents' && <>
        <div className="section-block"><SectionTitle eyebrow="ACTIVE WORK" title="Incident queue" /><Table columns={['title', 'severity', 'status', 'service_id', 'created_at']} rows={incidentRows} onRow={(row) => setSelectedId(text(row.id))} actions={(row) => <select aria-label="Update incident status" value={text(row.status)} onChange={(event) => void mutate(() => http.patch(`/incidents/${text(row.id)}`, { status: event.target.value }), 'Incident status updated.')}><option>open</option><option>investigating</option><option>mitigated</option><option>resolved</option></select>} /></div>
        {detail && <IncidentDetail detail={detail} timeline={detailTimeline} busy={busy} form={form} updateField={updateField} onAdd={(event) => void submit(event, `/incidents/${selectedId}/timeline`, { message: field('timeline_message') }, 'Timeline entry added.')} />}
        <form className="inline-form" onSubmit={(event) => void submit(event, '/incidents', { title: field('title'), description: field('description'), severity: field('severity', 'medium'), service_id: field('service_id') || null }, 'Incident created.') }><div className="form-heading"><Plus size={16} /><strong>Create incident</strong></div><label>Title<input required value={field('title')} onChange={(event) => updateField('title', event.target.value)} /></label><label>Severity<select value={field('severity', 'medium')} onChange={(event) => updateField('severity', event.target.value)}><option>low</option><option>medium</option><option>high</option><option>critical</option></select></label><label>Description<input value={field('description')} onChange={(event) => updateField('description', event.target.value)} /></label><Button disabled={busy}>Create incident</Button></form>
      </>}
      {page === 'incident-history' && <div className="section-block"><SectionTitle eyebrow="RESOLVED" title="Historical incidents" /><Table columns={['title', 'severity', 'status', 'service_id', 'created_at', 'updated_at']} rows={rowsOf(data)} /></div>}
      {page === 'recovery' && <Recovery data={monitor} form={form} updateField={updateField} busy={busy} onCreate={(event) => void submit(event, '/recovery/actions', { title: field('action_title'), description: field('action_description'), requires_approval: true }, 'Recovery action added.')} onRun={(id) => void mutate(() => http.post(`/recovery/actions/${id}/execute`, { approved: true }), 'Simulated run recorded. No infrastructure was changed.')} />}
      {page === 'recovery-verification' && <Verification rows={rowsOf(data)} />}
      {page === 'reports' && <Reports summary={reportSummary} incidents={rowsOf(report?.incidents)} />}
      {page === 'settings' && <Settings data={monitor} form={form} updateField={updateField} busy={busy} onSave={(event) => { event.preventDefault(); void mutate(() => http.patch('/settings', { display_name: field('display_name') }), 'Settings updated.') }} />}
    </>}
  </motion.section>
}

function ActivityLabel() { return <span className="source-indicator"><span className="status-dot" /> RECORDED DATA</span> }

function SectionTitle({ eyebrow, title, count }: { eyebrow: string; title: string; count?: number }) {
  return <div className="section-title"><div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>{count !== undefined && <span className="count-label">{count} records</span>}</div>
}

function Dashboard({ summary }: { summary: Summary }) {
  const metrics = summary.metrics || []
  return <>
    <div className="dashboard-status"><div><span className="status-dot" /><strong>{summary.monitoring_mode === 'connected' ? 'Monitoring data connected' : 'No live monitoring collector configured'}</strong></div><span>Values below are only the records stored in your workspace.</span></div>
    <div className="metric-strip"><div className="metric-cell"><span>REGISTERED SERVICES</span><strong>{summary.services}</strong><small>Private inventory</small></div><div className="metric-cell"><span>OPEN INCIDENTS</span><strong>{summary.open_incidents}</strong><small>Requires investigation</small></div><div className="metric-cell"><span>OPEN ANOMALIES</span><strong>{summary.open_anomalies}</strong><small>Recorded signals</small></div><div className="metric-cell"><span>RECORDED METRICS</span><strong>{summary.metric_records}</strong><small>Latest readings</small></div></div>
    <div className="dashboard-grid"><section className="data-panel"><SectionTitle eyebrow="SIGNAL HISTORY" title="Latest recorded metrics" /><div className="chart-wrap">{metrics.length ? <ResponsiveContainer width="100%" height="100%"><LineChart data={[...metrics].reverse()} margin={{ top: 8, right: 12, left: -22, bottom: 0 }}><CartesianGrid stroke="#e8e8e5" vertical={false} /><XAxis dataKey="metric" tick={{ fill: '#777', fontSize: 11 }} axisLine={false} tickLine={false} /><YAxis tick={{ fill: '#777', fontSize: 11 }} axisLine={false} tickLine={false} /><Tooltip contentStyle={{ border: '1px solid #d6d6d1', borderRadius: 3, fontSize: 12 }} /><Line type="monotone" dataKey="value" stroke="#171717" strokeWidth={2} dot={{ r: 3, fill: '#fff', strokeWidth: 2 }} /></LineChart></ResponsiveContainer> : <div className="chart-empty">No metric records yet</div>}</div></section><section className="data-panel"><SectionTitle eyebrow="LATEST VALUES" title="Metric ledger" /><Table columns={['metric', 'value', 'unit', 'source', 'recorded_at']} rows={metrics as unknown as Row[]} /></section></div>
  </>
}

function Monitoring({ data, form, updateField, onSubmit }: { data: Row; form: Record<string, string>; updateField: (key: string, value: string) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <>
    <form className="inline-form compact-form" onSubmit={onSubmit}><div className="form-heading"><Plus size={16} /><strong>Record a metric</strong><span className="form-note">Saved as manual data</span></div><label>Metric<input required value={form.metric_name || ''} onChange={(event) => updateField('metric_name', event.target.value)} placeholder="cpu_utilization" /></label><label>Value<input required type="number" step="any" value={form.value || ''} onChange={(event) => updateField('value', event.target.value)} /></label><label>Unit<input value={form.unit || ''} onChange={(event) => updateField('unit', event.target.value)} placeholder="%" /></label><Button>Record</Button></form>
    <div className="section-block"><SectionTitle eyebrow="INFRASTRUCTURE" title="Metric records" /><Table columns={['metric_name', 'value', 'unit', 'source', 'recorded_at']} rows={rowsOf(data.metrics)} /></div>
    <div className="dashboard-grid"><section className="data-panel"><SectionTitle eyebrow="OPERATIONS" title="Logs" /><Table columns={['level', 'message', 'source', 'created_at']} rows={rowsOf(data.logs)} /></section><section className="data-panel"><SectionTitle eyebrow="EVENT STREAM" title="System events" /><Table columns={['event_type', 'details', 'source', 'created_at']} rows={rowsOf(data.events)} /></section></div>
  </>
}

function InsightList({ rows }: { rows: Row[] }) {
  if (!rows.length) return <StateMessage>No AI insights stored. Generate a summary to start an evidence-linked analysis record.</StateMessage>
  return <div className="insight-list">{rows.map((row) => <article className="insight-row" key={text(row.id)}><div className="insight-heading"><div><span className="eyebrow">{text(row.kind).toUpperCase()} / {text(row.provider).toUpperCase()}</span><h3>{displayDate(row.created_at)}</h3></div><span className={`tag ${row.is_demo ? 'tag-demo' : 'tag-connected'}`}>{row.is_demo ? 'DEMONSTRATION' : 'PROVIDER RESPONSE'}</span></div><p>{text(row.content)}</p></article>)}</div>
}

function RootCause({ rows, busy, onAnalyze }: { rows: Row[]; busy: boolean; onAnalyze: (id: string) => void }) {
  const [incidentId, setIncidentId] = useState('')
  const [analyses, setAnalyses] = useState<Row[]>([])
  useEffect(() => {
    if (!incidentId) { setAnalyses([]); return }
    let active = true
    http.get<Row[]>(`/root-cause/${incidentId}`).then((result) => { if (active) setAnalyses(result) }).catch(() => { if (active) setAnalyses([]) })
    return () => { active = false }
  }, [incidentId])
  const activeIncident = rows.find((row) => text(row.id) === incidentId)
  const activeAnalysis = analyses[0]
  const evidence = activeAnalysis && activeAnalysis.evidence && typeof activeAnalysis.evidence === 'object' ? activeAnalysis.evidence as Row : {}
  const metricEvidence = rowsOf(evidence.metrics)
  const graphNodes: Node[] = [
    { id: 'incident', position: { x: 0, y: 80 }, data: { label: `Incident\n${text(activeIncident?.title)}` }, style: { background: '#fff', border: '1px solid #aaa', borderRadius: 2, color: '#222', fontSize: 11, padding: 10, width: 170 } },
    ...metricEvidence.map((metric, index) => ({ id: `metric-${index}`, position: { x: 255, y: index * 75 }, data: { label: `Recorded metric\n${text(metric.metric)}: ${text(metric.value)} ${text(metric.unit)} · ${text(metric.source)}` }, style: { background: '#f1f1ef', border: '1px solid #c8c8c2', borderRadius: 2, color: '#333', fontSize: 10, padding: 9, width: 200 } })),
    { id: 'hypothesis', position: { x: 560, y: 80 }, data: { label: `Unconfirmed hypothesis\n${activeAnalysis ? 'Review analysis below' : 'Not generated'}` }, style: { background: '#e5e5e1', border: '1px solid #999', borderRadius: 2, color: '#222', fontSize: 11, padding: 10, width: 180 } },
  ]
  const graphEdges: Edge[] = metricEvidence.length ? metricEvidence.flatMap((_, index) => [
    { id: `incident-metric-${index}`, source: 'incident', target: `metric-${index}`, label: 'context', animated: false },
    { id: `metric-hypothesis-${index}`, source: `metric-${index}`, target: 'hypothesis', label: 'assess', animated: false },
  ]) : [{ id: 'incident-hypothesis', source: 'incident', target: 'hypothesis', label: 'investigate', animated: false }]
  return <>
    <div className="analysis-control"><label>Incident<select value={incidentId} onChange={(event) => setIncidentId(event.target.value)}><option value="">Select an incident</option>{rows.map((row) => <option value={text(row.id)} key={text(row.id)}>{text(row.title)} · {text(row.severity)}</option>)}</select></label><Button disabled={!incidentId || busy} onClick={() => onAnalyze(incidentId)}><Sparkles size={15} /> Analyze evidence</Button><span>Hypotheses are never marked confirmed automatically.</span></div>
    {!incidentId ? <StateMessage>Select an incident to view or generate its root-cause hypotheses.</StateMessage> : <><section className="flow-panel"><div className="flow-heading"><span className="eyebrow">EVIDENCE MAP</span><span>Context links are not proof of causality.</span></div><div className="sentinel-flow"><ReactFlow nodes={graphNodes} edges={graphEdges} fitView fitViewOptions={{ padding: 0.2 }} nodesDraggable={false} nodesConnectable={false} elementsSelectable={false}><Background /><Controls showInteractive={false} /></ReactFlow></div></section>{analyses.length ? <div className="insight-list">{analyses.map((item) => <article className="insight-row" key={text(item.id)}><div className="insight-heading"><div><span className="eyebrow">HYPOTHESIS · CONFIDENCE {Math.round(Number(item.confidence || 0) * 100)}%</span><h3>{displayDate(item.created_at)}</h3></div><span className="tag tag-open">UNCONFIRMED</span></div><p>{text(item.hypothesis)}</p><p className="muted">Evidence: {text(item.evidence)}</p></article>)}</div> : <StateMessage>No analysis stored for this incident yet.</StateMessage>}</>}
  </>
}

function IncidentDetail({ detail, timeline, busy, form, updateField, onAdd }: { detail: Row; timeline: Row[]; busy: boolean; form: Record<string, string>; updateField: (key: string, value: string) => void; onAdd: (event: FormEvent<HTMLFormElement>) => void }) {
  const incident = detail.incident as Row | undefined
  const service = detail.service as Row | null
  return <section className="detail-panel"><div className="detail-header"><div><span className="eyebrow">INVESTIGATION TIMELINE</span><h2>{text(incident?.title)}</h2></div><span className="tag tag-neutral">{text(service?.name || 'No linked service')}</span></div><ol className="timeline">{timeline.map((item) => <li key={text(item.id)}><span className="timeline-dot" /><div><p>{text(item.message)}</p><small>{text(item.actor)} · {displayDate(item.created_at)}</small></div></li>)}</ol><form className="timeline-form" onSubmit={onAdd}><input required value={form.timeline_message || ''} onChange={(event) => updateField('timeline_message', event.target.value)} placeholder="Add an investigation update" /><Button disabled={busy}>Add note</Button></form></section>
}

function Recovery({ data, form, updateField, busy, onCreate, onRun }: { data: Row; form: Record<string, string>; updateField: (key: string, value: string) => void; busy: boolean; onCreate: (event: FormEvent<HTMLFormElement>) => void; onRun: (id: string) => void }) {
  const actions = rowsOf(data.actions)
  return <>
    <div className="simulation-banner"><ShieldCheck size={17} /><div><strong>SIMULATION ONLY</strong><span>No infrastructure operation is executed by this workflow.</span></div></div>
    <div className="section-block"><SectionTitle eyebrow="AVAILABLE ACTIONS" title="Recovery playbook" /><Table columns={['title', 'description', 'requires_approval', 'created_at']} rows={actions} actions={(row) => <Button variant="outline" size="sm" disabled={busy} onClick={() => onRun(text(row.id))}><Check size={14} /> Simulate</Button>} /></div>
    <form className="inline-form" onSubmit={onCreate}><div className="form-heading"><Plus size={16} /><strong>Add recovery recommendation</strong></div><label>Action title<input required value={form.action_title || ''} onChange={(event) => updateField('action_title', event.target.value)} /></label><label>Description<input value={form.action_description || ''} onChange={(event) => updateField('action_description', event.target.value)} /></label><Button disabled={busy}>Save action</Button></form>
    <div className="section-block"><SectionTitle eyebrow="AUDIT TRAIL" title="Simulated execution history" /><Table columns={['action_id', 'status', 'simulated', 'created_at']} rows={rowsOf(data.history)} /></div>
  </>
}

function Verification({ rows }: { rows: Row[] }) {
  return <><div className="simulation-banner"><CircleAlert size={17} /><div><strong>Verification reflects stored evidence only</strong><span>Demonstration or manual metrics do not establish that infrastructure recovered.</span></div></div><div className="section-block"><SectionTitle eyebrow="OUTCOMES" title="Recovery verification records" /><Table columns={['history_id', 'result', 'details', 'created_at']} rows={rows} /></div></>
}

function Reports({ summary, incidents }: { summary: Row; incidents: Row[] }) {
  const counts = Object.entries(summary)
  return <><div className="report-stats">{counts.length ? counts.map(([key, value]) => <div className="metric-cell" key={key}><span>{key.replaceAll('_', ' ').toUpperCase()}</span><strong>{text(value)}</strong><small>Current account scope</small></div>) : <StateMessage>No report data available.</StateMessage>}</div><div className="section-block"><SectionTitle eyebrow="INCIDENT REGISTER" title="Report details" /><Table columns={['title', 'severity', 'status', 'service_id', 'created_at']} rows={incidents} /></div><div className="report-footnote"><ArrowUpRight size={14} /> CSV export contains this account's incidents only.</div></>
}

function Settings({ data, form, updateField, busy, onSave }: { data: Row; form: Record<string, string>; updateField: (key: string, value: string) => void; busy: boolean; onSave: (event: FormEvent<HTMLFormElement>) => void }) {
  return <div className="settings-layout"><form className="settings-form" onSubmit={onSave}><div className="section-title"><div><span className="eyebrow">PROFILE</span><h2>Account details</h2></div></div><label>Display name<input value={form.display_name ?? text(data.display_name === '—' ? '' : data.display_name)} onChange={(event) => updateField('display_name', event.target.value)} /></label><label>Email address<input disabled value={text(data.email)} /></label><Button disabled={busy}>Save changes</Button></form><section className="settings-form"><div className="section-title"><div><span className="eyebrow">INTEGRATIONS</span><h2>AI provider</h2></div></div><div className="setting-row"><span>Credential status</span><span className={`tag ${data.ai_provider_configured ? 'tag-connected' : 'tag-demo'}`}>{data.ai_provider_configured ? 'CONFIGURED' : 'DEMONSTRATION MODE'}</span></div><p className="muted">Provider credentials are configured on the backend and are never returned to the browser.</p></section></div>
}
