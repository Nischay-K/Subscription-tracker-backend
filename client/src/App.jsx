import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from './api.js';

const CURRENCIES = ['USD', 'EUR', 'GBP'];
const FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly'];
const CATEGORIES = [
  'entertainment',
  'technology',
  'lifestyle',
  'finance',
  'news',
  'sports',
  'politics',
  'others',
];
const PAYMENT_METHODS = ['CreditCard', 'PayPal', 'Stripe', 'Others'];

const todayInputValue = () => new Date().toISOString().slice(0, 10);

const emptySubForm = {
  name: '',
  price: '',
  currency: 'USD',
  frequency: 'monthly',
  category: 'entertainment',
  paymentsMethod: 'CreditCard',
  startDate: todayInputValue(),
  renewalDate: '',
};

const formatDate = (iso) => {
  if (!iso) return '-';
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const daysUntil = (iso) => {
  if (!iso) return null;
  const diff = new Date(iso).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
};

const monthlyFactor = {
  daily: 30,
  weekly: 4.33,
  monthly: 1,
  yearly: 1 / 12,
};

export default function App() {
  const [token, setToken] = useState(getStoredToken);
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState('signin');
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [subscriptions, setSubscriptions] = useState([]);
  const [upcoming, setUpcoming] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(Boolean(getStoredToken()));
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingSub, setEditingSub] = useState(null);
  const [subForm, setSubForm] = useState(emptySubForm);
  const [showSubModal, setShowSubModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileForm, setProfileForm] = useState({ name: '', email: '', password: '' });
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  const [scrollY, setScrollY] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const railRef = useRef(null);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY || 0;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        setScrollY(y);
        setScrollProgress(max > 0 ? Math.min(100, (y / max) * 100) : 0);
        ticking = false;
      });
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!showSubModal && !showProfileModal) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowSubModal(false);
        setShowProfileModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSubModal, showProfileModal]);

  useEffect(() => {
    const nodes = document.querySelectorAll('[data-reveal]');
    if (!nodes.length) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 },
    );

    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [token, subscriptions.length, upcoming.length]);

  const loadDashboard = useCallback(async (activeToken) => {
    setLoading(true);
    setError('');
    try {
      const [meRes, subsRes, upcomingRes] = await Promise.all([
        apiRequest('/api/v1/users/me', { token: activeToken }),
        apiRequest('/api/v1/subscriptions?limit=100', { token: activeToken }),
        apiRequest('/api/v1/subscriptions/upcoming-renewals?limit=100', { token: activeToken }),
      ]);
      setUser(meRes.data);
      setSubscriptions(subsRes.data || []);
      setUpcoming(upcomingRes.data || []);
    } catch (err) {
      setStoredToken('');
      setToken('');
      setUser(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      loadDashboard(token);
    }
  }, [token, loadDashboard]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusyId('auth');
    try {
      const endpoint = authMode === 'signup' ? '/api/v1/auth/sign-up' : '/api/v1/auth/sign-in';
      const body =
        authMode === 'signup'
          ? authForm
          : { email: authForm.email, password: authForm.password };
      const res = await apiRequest(endpoint, { method: 'POST', body, token: '' });
      setStoredToken(res.data.token);
      setToken(res.data.token);
      setUser(res.data.user);
      setAuthForm({ name: '', email: '', password: '' });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  };

  const handleSignOut = async () => {
    setBusyId('signout');
    try {
      await apiRequest('/api/v1/auth/sign-out', { method: 'POST', token });
    } catch {
      // Clear local session even if token already expired.
    } finally {
      setStoredToken('');
      setToken('');
      setUser(null);
      setSubscriptions([]);
      setUpcoming([]);
      setBusyId('');
    }
  };

  const openCreateModal = () => {
    setEditingSub(null);
    setSubForm(emptySubForm);
    setShowSubModal(true);
  };

  const openEditModal = (sub) => {
    setEditingSub(sub);
    setSubForm({
      name: sub.name,
      price: String(sub.price),
      currency: sub.currency,
      frequency: sub.frequency,
      category: sub.category,
      paymentsMethod: sub.paymentsMethod,
      startDate: sub.startDate ? sub.startDate.slice(0, 10) : todayInputValue(),
      renewalDate: sub.renewalDate ? sub.renewalDate.slice(0, 10) : '',
    });
    setShowSubModal(true);
  };

  const openProfileModal = () => {
    setProfileForm({
      name: user?.name || '',
      email: user?.email || '',
      password: '',
    });
    setShowProfileModal(true);
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    if (!user?._id) return;
    setError('');
    setNotice('');
    setBusyId('save-profile');
    try {
      const payload = {};
      if (profileForm.name.trim() && profileForm.name.trim() !== user.name) {
        payload.name = profileForm.name.trim();
      }
      if (profileForm.email.trim() && profileForm.email.trim().toLowerCase() !== user.email) {
        payload.email = profileForm.email.trim().toLowerCase();
      }
      if (profileForm.password) {
        payload.password = profileForm.password;
      }

      if (Object.keys(payload).length === 0) {
        setShowProfileModal(false);
        return;
      }

      const res = await apiRequest(`/api/v1/users/${user._id}`, {
        method: 'PUT',
        body: payload,
        token,
      });

      setShowProfileModal(false);
      if (payload.password) {
        // Password change increments tokenVersion on the server, revoking current JWT.
        setStoredToken('');
        setToken('');
        setUser(null);
        setSubscriptions([]);
        setUpcoming([]);
        setNotice('Password updated. Please sign in with your new password.');
      } else {
        setUser(res.data);
        setNotice('Profile updated.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  };

  const handleSubSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusyId('save-sub');
    try {
      const payload = {
        name: subForm.name.trim(),
        price: Number(subForm.price),
        currency: subForm.currency,
        frequency: subForm.frequency,
        category: subForm.category,
        paymentsMethod: subForm.paymentsMethod,
        startDate: new Date(subForm.startDate).toISOString(),
      };
      if (subForm.renewalDate) {
        payload.renewalDate = new Date(subForm.renewalDate).toISOString();
      }

      const res = editingSub
        ? await apiRequest(`/api/v1/subscriptions/${editingSub._id}`, {
            method: 'PUT',
            body: payload,
            token,
          })
        : await apiRequest('/api/v1/subscriptions', {
            method: 'POST',
            body: payload,
            token,
          });

      setShowSubModal(false);
      setNotice(
        res.warning ||
          (editingSub ? 'Subscription updated.' : 'Subscription created and reminders scheduled.'),
      );
      await loadDashboard(token);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  };

  const runAction = async (id, path, method, successMessage) => {
    setError('');
    setNotice('');
    setBusyId(id);
    try {
      const res = await apiRequest(path, { method, token });
      setConfirmDeleteId('');
      setNotice(res.warning || successMessage);
      await loadDashboard(token);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  };

  const scrollRail = (direction) => {
    if (!railRef.current) return;
    railRef.current.scrollBy({ left: direction * 300, behavior: 'smooth' });
  };

  const filteredSubs = useMemo(() => {
    return subscriptions.filter((sub) => {
      const matchesStatus = statusFilter === 'all' || sub.status === statusFilter;
      const matchesSearch = sub.name.toLowerCase().includes(searchQuery.trim().toLowerCase());
      return matchesStatus && matchesSearch;
    });
  }, [subscriptions, statusFilter, searchQuery]);

  const stats = useMemo(() => {
    const active = subscriptions.filter((s) => s.status === 'active');
    const currencies = [...new Set(active.map((s) => s.currency))];
    const monthlySpend = active.reduce(
      (sum, sub) => sum + sub.price * (monthlyFactor[sub.frequency] || 1),
      0,
    );
    const currencyLabel =
      currencies.length === 1 ? `${currencies[0]} ` : currencies.length > 1 ? '~' : '';
    const currencyNote = currencies.length > 1 ? 'Mixed currencies' : '';
    return {
      activeCount: active.length,
      monthlySpend: `${currencyLabel}${monthlySpend.toFixed(2)}`,
      currencyNote,
      upcomingCount: upcoming.length,
    };
  }, [subscriptions, upcoming]);

  if (!token) {
    return (
      <main className="auth-shell">
        <div className="auth-backdrop" aria-hidden="true" />
        <div className="auth-vignette" aria-hidden="true" />

        <section className="auth-card fade-in-up">
          <div className="brand-row">
            <span className="brand-mark">S</span>
            <div>
              <h1 className="brand-title">SUBDUB</h1>
              <p className="muted">Every streaming &amp; SaaS renewal in one place</p>
            </div>
          </div>

          <div className="tab-row">
            <button
              type="button"
              className={authMode === 'signin' ? 'tab active' : 'tab'}
              onClick={() => {
                setAuthMode('signin');
                setError('');
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={authMode === 'signup' ? 'tab active' : 'tab'}
              onClick={() => {
                setAuthMode('signup');
                setError('');
              }}
            >
              Create Account
            </button>
          </div>

          {error && <div className="alert error">{error}</div>}
          {notice && <div className="alert info">{notice}</div>}

          <form onSubmit={handleAuthSubmit} className="stack">
            {authMode === 'signup' && (
              <label>
                Full name
                <input
                  type="text"
                  required
                  minLength={2}
                  value={authForm.name}
                  onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                  placeholder="Alex Rivera"
                />
              </label>
            )}
            <label>
              Email
              <input
                type="email"
                required
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                placeholder="alex@example.com"
              />
            </label>
            <label>
              Password
              <input
                type="password"
                required
                minLength={6}
                value={authForm.password}
                onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                placeholder="At least 6 characters"
              />
            </label>
            <button type="submit" className="btn primary shimmer" disabled={busyId === 'auth'}>
              {busyId === 'auth'
                ? 'Connecting...'
                : authMode === 'signup'
                  ? 'Get Started'
                  : 'Sign In'}
            </button>
          </form>
        </section>
      </main>
    );
  }

  const parallaxOffset = Math.min(scrollY * 0.28, 120);
  const parallaxScale = 1.04 + Math.min(scrollY * 0.00025, 0.08);

  return (
    <div className="page-root">
      <div className="scroll-progress" style={{ width: `${scrollProgress}%` }} />

      <header className={scrollY > 24 ? 'topbar scrolled' : 'topbar'}>
        <div className="topbar-inner">
          <div className="brand-row">
            <span className="brand-mark">S</span>
            <div>
              <span className="brand-title">SUBDUB</span>
              <p className="muted small">
                {user ? `${user.name} · ${user.email}` : 'Loading profile...'}
              </p>
            </div>
          </div>
          <div className="topbar-actions">
            <button type="button" className="btn primary" onClick={openCreateModal}>
              + Add Subscription
            </button>
            {user && (
              <button type="button" className="btn ghost" onClick={openProfileModal}>
                Profile
              </button>
            )}
            <button
              type="button"
              className="btn ghost"
              onClick={handleSignOut}
              disabled={busyId === 'signout'}
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <section className="hero-banner">
        <div
          className="hero-backdrop"
          aria-hidden="true"
          style={{
            transform: `translate3d(0, ${parallaxOffset}px, 0) scale(${parallaxScale})`,
          }}
        />
        <div className="hero-scrim" aria-hidden="true" />
        <div className="hero-content">
          <span className="hero-eyebrow">LIVE RENEWAL RADAR</span>
          <h1>Control every recurring charge before it hits.</h1>
          <p className="hero-subtitle">
            Automated QStash reminders fire 7, 5, 2, and 1 days ahead of renewal—so nothing slips
            past quietly.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn primary shimmer" onClick={openCreateModal}>
              + Track New Subscription
            </button>
            <a href="#subscriptions-table" className="btn ghost">
              Browse All Plans
            </a>
          </div>
        </div>
      </section>

      <main className="app-shell">
        {error && <div className="alert error">{error}</div>}
        {notice && <div className="alert info">{notice}</div>}

        <section className="stats-grid reveal-block" data-reveal>
          <article className="stat-card glow-hover">
            <span className="muted">Active Subscriptions</span>
            <strong>{stats.activeCount}</strong>
          </article>
          <article className="stat-card glow-hover">
            <span className="muted">Est. Monthly Burn</span>
            <strong>{stats.monthlySpend}</strong>
            {stats.currencyNote && <span className="muted small">{stats.currencyNote}</span>}
          </article>
          <article className="stat-card glow-hover highlight">
            <span className="muted">Renewing Within 7 Days</span>
            <strong>{stats.upcomingCount}</strong>
          </article>
        </section>

        {subscriptions.length > 0 && (
          <section className="panel reveal-block" data-reveal>
            <div className="rail-header">
              <div>
                <h2>
                  {upcoming.length > 0 ? 'Up Next · Renewing Within 7 Days' : 'Your Active Lineup'}
                </h2>
                <p className="muted small">Hover cards to inspect · scroll horizontally</p>
              </div>
              <div className="rail-controls">
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => scrollRail(-1)}
                  aria-label="Scroll left"
                >
                  ←
                </button>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => scrollRail(1)}
                  aria-label="Scroll right"
                >
                  →
                </button>
              </div>
            </div>

            <div className="poster-rail" ref={railRef}>
              {(upcoming.length > 0 ? upcoming : subscriptions).map((item) => {
                const days = daysUntil(item.renewalDate);
                return (
                  <article key={item._id} className="poster-card">
                    <div className="poster-top">
                      <span className="category-tag">{item.category}</span>
                      <span className={`badge ${item.status}`}>{item.status}</span>
                    </div>
                    <h3>{item.name}</h3>
                    <div className="poster-price">
                      {item.currency} {item.price}
                      <span> / {item.frequency}</span>
                    </div>
                    <p className="muted small">
                      {days !== null && days >= 0
                        ? `Renews in ${days} day${days === 1 ? '' : 's'} (${formatDate(item.renewalDate)})`
                        : `Renewal ${formatDate(item.renewalDate)}`}
                    </p>
                    <div className="poster-actions">
                      <button
                        type="button"
                        className="btn small ghost"
                        onClick={() => openEditModal(item)}
                      >
                        Edit
                      </button>
                      {item.status !== 'cancelled' && (
                        <button
                          type="button"
                          className="btn small primary"
                          disabled={busyId === item._id}
                          onClick={() =>
                            runAction(
                              item._id,
                              `/api/v1/subscriptions/${item._id}/renew`,
                              'PUT',
                              `${item.name} rolled over to next billing cycle.`,
                            )
                          }
                        >
                          Renew
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <section id="subscriptions-table" className="panel reveal-block" data-reveal>
          <div className="toolbar">
            <div className="filter-pills">
              {['all', 'active', 'expired', 'cancelled'].map((status) => (
                <button
                  key={status}
                  type="button"
                  className={statusFilter === status ? 'pill active' : 'pill'}
                  onClick={() => setStatusFilter(status)}
                >
                  {status[0].toUpperCase() + status.slice(1)}
                </button>
              ))}
            </div>
            <input
              type="search"
              className="search-input"
              placeholder="Filter by name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {loading ? (
            <p className="empty-state">Loading subscriptions...</p>
          ) : filteredSubs.length === 0 ? (
            <div className="empty-state">
              <p>
                {subscriptions.length === 0
                  ? 'No subscriptions tracked yet.'
                  : 'No subscriptions match your filter.'}
              </p>
              {subscriptions.length === 0 && (
                <button type="button" className="btn primary" onClick={openCreateModal}>
                  + Add Your First Subscription
                </button>
              )}
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Cost</th>
                    <th>Category</th>
                    <th>Method</th>
                    <th>Next Renewal</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSubs.map((sub) => (
                    <tr key={sub._id}>
                      <td>
                        <strong>{sub.name}</strong>
                        <div className="muted small">Started {formatDate(sub.startDate)}</div>
                      </td>
                      <td>
                        {sub.currency} {sub.price} <span className="muted">/ {sub.frequency}</span>
                      </td>
                      <td className="capitalize">{sub.category}</td>
                      <td>{sub.paymentsMethod}</td>
                      <td>{formatDate(sub.renewalDate)}</td>
                      <td>
                        <span className={`badge ${sub.status}`}>{sub.status}</span>
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn small ghost"
                            onClick={() => openEditModal(sub)}
                          >
                            Edit
                          </button>
                          {sub.status !== 'cancelled' && (
                            <button
                              type="button"
                              className="btn small ghost"
                              disabled={busyId === sub._id}
                              onClick={() =>
                                runAction(
                                  sub._id,
                                  `/api/v1/subscriptions/${sub._id}/renew`,
                                  'PUT',
                                  `${sub.name} rolled over to next billing cycle.`,
                                )
                              }
                            >
                              Renew
                            </button>
                          )}
                          {sub.status !== 'cancelled' && (
                            <button
                              type="button"
                              className="btn small warn"
                              disabled={busyId === sub._id}
                              onClick={() =>
                                runAction(
                                  sub._id,
                                  `/api/v1/subscriptions/${sub._id}/cancel`,
                                  'PUT',
                                  `${sub.name} cancelled.`,
                                )
                              }
                            >
                              Cancel
                            </button>
                          )}
                          {confirmDeleteId === sub._id ? (
                            <>
                              <button
                                type="button"
                                className="btn small danger"
                                disabled={busyId === sub._id}
                                onClick={() =>
                                  runAction(
                                    sub._id,
                                    `/api/v1/subscriptions/${sub._id}`,
                                    'DELETE',
                                    `${sub.name} deleted.`,
                                  )
                                }
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                className="btn small ghost"
                                onClick={() => setConfirmDeleteId('')}
                              >
                                Keep
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="btn small danger"
                              disabled={busyId === sub._id}
                              onClick={() => setConfirmDeleteId(sub._id)}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {showSubModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowSubModal(false)}
        >
          <div className="modal-card fade-in-up" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>{editingSub ? 'Edit Subscription' : 'New Subscription'}</h2>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setShowSubModal(false)}
              >
                Close
              </button>
            </div>
            <form onSubmit={handleSubSubmit} className="stack">
              <label>
                Service Name
                <input
                  type="text"
                  required
                  minLength={2}
                  value={subForm.name}
                  onChange={(e) => setSubForm({ ...subForm, name: e.target.value })}
                  placeholder="Netflix"
                />
              </label>

              <div className="two-col">
                <label>
                  Price
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={subForm.price}
                    onChange={(e) => setSubForm({ ...subForm, price: e.target.value })}
                  />
                </label>
                <label>
                  Currency
                  <select
                    value={subForm.currency}
                    onChange={(e) => setSubForm({ ...subForm, currency: e.target.value })}
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="two-col">
                <label>
                  Frequency
                  <select
                    value={subForm.frequency}
                    onChange={(e) => setSubForm({ ...subForm, frequency: e.target.value })}
                  >
                    {FREQUENCIES.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Category
                  <select
                    value={subForm.category}
                    onChange={(e) => setSubForm({ ...subForm, category: e.target.value })}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label>
                Payment Method
                <select
                  value={subForm.paymentsMethod}
                  onChange={(e) => setSubForm({ ...subForm, paymentsMethod: e.target.value })}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>

              <div className="two-col">
                <label>
                  Start Date
                  <input
                    type="date"
                    required
                    max={todayInputValue()}
                    value={subForm.startDate}
                    onChange={(e) => setSubForm({ ...subForm, startDate: e.target.value })}
                  />
                </label>
                <label>
                  Renewal Date (optional)
                  <input
                    type="date"
                    value={subForm.renewalDate}
                    onChange={(e) => setSubForm({ ...subForm, renewalDate: e.target.value })}
                  />
                </label>
              </div>

              <button type="submit" className="btn primary shimmer" disabled={busyId === 'save-sub'}>
                {busyId === 'save-sub'
                  ? 'Saving...'
                  : editingSub
                    ? 'Save Changes'
                    : 'Create Subscription'}
              </button>
            </form>
          </div>
        </div>
      )}
      {showProfileModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowProfileModal(false)}
        >
          <div className="modal-card fade-in-up" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>Account Settings</h2>
              <button
                type="button"
                className="btn ghost small"
                onClick={() => setShowProfileModal(false)}
              >
                Close
              </button>
            </div>
            <form onSubmit={handleProfileSubmit} className="stack">
              <label>
                Full Name
                <input
                  type="text"
                  required
                  minLength={2}
                  value={profileForm.name}
                  onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  required
                  value={profileForm.email}
                  onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                />
              </label>
              <label>
                New Password (optional)
                <input
                  type="password"
                  minLength={6}
                  value={profileForm.password}
                  onChange={(e) => setProfileForm({ ...profileForm, password: e.target.value })}
                  placeholder="Leave blank to keep current password"
                />
              </label>
              <button
                type="submit"
                className="btn primary shimmer"
                disabled={busyId === 'save-profile'}
              >
                {busyId === 'save-profile' ? 'Saving...' : 'Update Profile'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
