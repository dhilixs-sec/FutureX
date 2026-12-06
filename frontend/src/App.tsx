import { useEffect, useState, type FormEvent } from 'react'
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Activity, AlertTriangle, Bot, Boxes, CircleHelp, Cpu, FileBarChart, GitBranch, History, LayoutDashboard, LogOut, Network, Settings2, ShieldCheck, Siren, UserRound } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { http, apiError } from './api'
import { Button } from './components/ui/button'
import { WorkspacePage } from './WorkspacePage'

type User = { id: string; email: string; full_name: string }
type AuthResponse = { access_token: string; user: User }

const navigation: { label: string; path: string; icon: LucideIcon; group: string }[] = [
  { label: 'Dashboard', path: '/', icon: LayoutDashboard, group: 'Overview' },
  { label: 'Infrastructure', path: '/monitoring', icon: Activity, group: 'Observe' },
  { label: 'Services', path: '/services', icon: Boxes, group: 'Observe' },
  { label: 'Anomalies', path: '/anomalies', icon: AlertTriangle, group: 'Observe' },
  { label: 'AI insights', path: '/ai-insights', icon: Bot, group: 'Analyze' },
  { label: 'Root cause', path: '/root-cause', icon: GitBranch, group: 'Analyze' },
  { label: 'Incidents', path: '/incidents', icon: Siren, group: 'Respond' },
  { label: 'Recovery center', path: '/recovery', icon: ShieldCheck, group: 'Respond' },
  { label: 'Recovery verification', path: '/recovery-verification', icon: CircleHelp, group: 'Respond' },
  { label: 'Incident history', path: '/incident-history', icon: History, group: 'Review' },
  { label: 'Reports', path: '/reports', icon: FileBarChart, group: 'Review' },
  { label: 'Settings', path: '/settings', icon: Settings2, group: 'System' },
]

function AuthPage({ onAuthenticated }: { onAuthenticated: (token: string, user: User) => void }) {
  const [registering, setRegistering] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const response = await http.post<AuthResponse>(registering ? '/auth/register' : '/auth/login', {
        email,
        password,
        ...(registering ? { full_name: fullName } : {}),
      })
      localStorage.setItem('sentinel_token', response.access_token)
      onAuthenticated(response.access_token, response.user)
      navigate('/', { replace: true })
    } catch (reason) {
      setError(apiError(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-screen">
      <section className="auth-aside">
        <div className="brand-lockup"><span className="brand-mark"><Network size={20} /></span><span>SENTINEL<span className="brand-dot">/</span></span></div>
        <div className="auth-aside-copy">
          <span className="eyebrow">OPERATIONS INTELLIGENCE</span>
          <h1>Clarity when systems get complicated.</h1>
          <p>One workspace for service health, incident investigation, and controlled recovery.</p>
        </div>
        <div className="auth-aside-foot"><span className="status-dot" /> API-backed workspace <span className="mono">v1.0</span></div>
      </section>
      <section className="auth-panel">
        <div className="auth-form-wrap">
          <span className="eyebrow">PROJECT SENTINEL</span>
          <h2>{registering ? 'Create your account' : 'Welcome back'}</h2>
          <p className="muted">{registering ? 'Set up your private operations workspace.' : 'Sign in to your operations workspace.'}</p>
          <form className="form-stack auth-form" onSubmit={submit}>
            {registering && <label>Full name<input autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Name" /></label>}
            <label>Email address<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" /></label>
            <label>Password<input required minLength={registering ? 10 : 1} type="password" autoComplete={registering ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={registering ? 'At least 10 characters' : 'Your password'} /></label>
            {error && <div className="inline-error" role="alert">{error}</div>}
            <Button type="submit" disabled={busy}>{busy ? 'Connecting…' : registering ? 'Create account' : 'Sign in'}</Button>
          </form>
          <p className="auth-switch">{registering ? 'Already have an account?' : 'New to Sentinel?'} <button type="button" onClick={() => { setRegistering(!registering); setError('') }}>{registering ? 'Sign in' : 'Create account'}</button></p>
          <div className="auth-note"><ShieldCheck size={15} /> Your services and incidents are private to your account.</div>
        </div>
      </section>
    </main>
  )
}

function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const location = useLocation()
  const page = navigation.find((item) => item.path === location.pathname)
  const groups = [...new Set(navigation.map((item) => item.group))]

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink to="/" className="brand-lockup"><span className="brand-mark"><Network size={19} /></span><span>SENTINEL<span className="brand-dot">/</span></span></NavLink>
        <div className="workspace-chip"><span className="workspace-icon"><Cpu size={15} /></span><span><b>Operations</b><small>Private workspace</small></span><span className="workspace-caret">⌄</span></div>
        <nav className="side-nav" aria-label="Main navigation">
          {groups.map((group) => <div className="nav-group" key={group}>
            <span className="nav-group-label">{group}</span>
            {navigation.filter((item) => item.group === group).map(({ label, path, icon: Icon }) => <NavLink end={path === '/'} to={path} key={path} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              <Icon size={16} strokeWidth={1.8} /><span>{label}</span>{label === 'Incidents' && <span className="nav-indicator" />}
            </NavLink>)}
          </div>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="connection-state"><span className="status-dot" /><span>API connection</span><span className="connection-label">LOCAL</span></div>
          <div className="user-card"><span className="avatar"><UserRound size={17} /></span><span className="user-meta"><b>{user.full_name || user.email.split('@')[0]}</b><small>{user.email}</small></span><button aria-label="Sign out" title="Sign out" className="icon-button" onClick={onLogout}><LogOut size={16} /></button></div>
        </div>
      </aside>
      <main className="main-shell">
        <header className="topbar"><div className="breadcrumb"><span>Workspace</span><span className="breadcrumb-slash">/</span><strong>{page?.label || 'Dashboard'}</strong></div><div className="topbar-right"><span className="environment-pill"><span className="status-dot" /> Development</span><button className="icon-button help-button" aria-label="Account" title={user.email}><UserRound size={17} /></button></div></header>
        <div className="mobile-nav"><div className="brand-lockup"><span className="brand-mark"><Network size={17} /></span><span>SENTINEL<span className="brand-dot">/</span></span></div><nav>{navigation.map(({ label, path, icon: Icon }) => <NavLink end={path === '/'} to={path} key={path} aria-label={label} title={label} className={({ isActive }) => `mobile-nav-link${isActive ? ' active' : ''}`}><Icon size={17} /></NavLink>)}</nav></div>
        <div className="page-container"><Outlet /></div>
      </main>
    </div>
  )
}

export function App() {
  const [token, setToken] = useState(() => localStorage.getItem('sentinel_token'))
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(Boolean(token))

  useEffect(() => {
    if (!token) return
    let active = true
    http.get<User>('/auth/me').then((currentUser) => {
      if (active) setUser(currentUser)
    }).catch(() => {
      localStorage.removeItem('sentinel_token')
      if (active) { setToken(null); setUser(null) }
    }).finally(() => { if (active) setChecking(false) })
    return () => { active = false }
  }, [token])

  useEffect(() => {
    const clearSession = () => { setToken(null); setUser(null) }
    window.addEventListener('sentinel:unauthorized', clearSession)
    return () => window.removeEventListener('sentinel:unauthorized', clearSession)
  }, [])

  async function logout() {
    try { await http.post('/auth/logout') } catch { /* Local session is still cleared when the API is unreachable. */ }
    localStorage.removeItem('sentinel_token')
    setToken(null)
    setUser(null)
  }

  if (checking) return <div className="boot-screen"><span className="brand-mark"><Network size={20} /></span><span>Checking session…</span></div>

  return <BrowserRouter><Routes>
    <Route path="/login" element={token ? <Navigate to="/" replace /> : <AuthPage onAuthenticated={(newToken, currentUser) => { setToken(newToken); setUser(currentUser) }} />} />
    <Route path="/*" element={token && user ? <Shell user={user} onLogout={logout} /> : <Navigate to="/login" replace />}>
      <Route index element={<WorkspacePage page="dashboard" />} />
      <Route path="monitoring" element={<WorkspacePage page="monitoring" />} />
      <Route path="services" element={<WorkspacePage page="services" />} />
      <Route path="anomalies" element={<WorkspacePage page="anomalies" />} />
      <Route path="ai-insights" element={<WorkspacePage page="ai-insights" />} />
      <Route path="root-cause" element={<WorkspacePage page="root-cause" />} />
      <Route path="incidents" element={<WorkspacePage page="incidents" />} />
      <Route path="recovery" element={<WorkspacePage page="recovery" />} />
      <Route path="recovery-verification" element={<WorkspacePage page="recovery-verification" />} />
      <Route path="incident-history" element={<WorkspacePage page="incident-history" />} />
      <Route path="reports" element={<WorkspacePage page="reports" />} />
      <Route path="settings" element={<WorkspacePage page="settings" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Route>
  </Routes></BrowserRouter>
}
