
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { roleLabels, type AppRole, type ThemeMode } from './menuConfig'
import { useAuth } from '../../auth/context/useAuth'
import type { Notification } from '../types'
import {
  getNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from '../../services/notificationService'

interface HeaderProps {
  theme: ThemeMode
  onThemeChange: (theme: ThemeMode) => void
  onMenuToggle: () => void
  isSidebarOpen: boolean
  role: AppRole
}

export function Header({
  theme,
  onThemeChange,
  onMenuToggle,
  isSidebarOpen,
  role,
}: HeaderProps) {
  const [language, setLanguage] = useState('en')
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [notificationIssue, setNotificationIssue] = useState<{ userId: string; message: string } | null>(null)
  const [loadedNotificationsFor, setLoadedNotificationsFor] = useState<string | null>(null)
  const [savingNotification, setSavingNotification] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const userName = user?.name ?? 'User'
  const userInitial = userName.charAt(0).toUpperCase()
  const userNotifications = notifications.filter((notification) => notification.userId === user?.id)
  const unreadCount = userNotifications.filter((notification) => notification.readAt === null).length
  const latestNotifications = userNotifications.slice(0, 5)
  const loadingNotifications = Boolean(user?.id && loadedNotificationsFor !== user.id)
  const notificationError = notificationIssue && notificationIssue.userId === user?.id
    ? notificationIssue.message
    : null

  useEffect(() => {
    if (!user?.id) return
    let active = true
    getNotifications(user.id)
      .then((result) => {
        if (active) {
          setNotifications(result)
          setLoadedNotificationsFor(user.id)
          setNotificationIssue(null)
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setNotificationIssue({ userId: user.id, message: error instanceof Error ? error.message : 'Unable to load notifications.' })
          setLoadedNotificationsFor(user.id)
        }
      })
    return () => { active = false }
  }, [user?.id])

  async function handleMarkRead(notification: Notification) {
    if (!user || notification.userId !== user.id || notification.readAt || savingNotification) return
    setSavingNotification(true)
    setNotificationIssue(null)
    try {
      const updated = await markNotificationAsRead(user.id, notification.id)
      setNotifications((current) => current.map((item) => item.id === updated.id ? updated : item))
    } catch (error) {
      setNotificationIssue({ userId: user.id, message: error instanceof Error ? error.message : 'Unable to mark notification as read.' })
    } finally {
      setSavingNotification(false)
    }
  }

  async function handleMarkAllRead() {
    if (!user || unreadCount === 0 || savingNotification) return
    setSavingNotification(true)
    setNotificationIssue(null)
    try {
      const updated = await markAllNotificationsAsRead(user.id)
      setNotifications(updated)
    } catch (error) {
      setNotificationIssue({ userId: user.id, message: error instanceof Error ? error.message : 'Unable to mark notifications as read.' })
      // Reflect successful server writes even if a later write failed.
      try {
        setNotifications(await getNotifications(user.id))
      } catch {
        // Keep the current list if refresh also fails.
      }
    } finally {
      setSavingNotification(false)
    }
  }

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <header className="app-header">
      <div className="header-brand-group">
        <button
          type="button"
          className="mobile-menu-button"
          aria-label={isSidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={isSidebarOpen}
          onClick={onMenuToggle}
        >
          <span aria-hidden="true">{isSidebarOpen ? '×' : '☰'}</span>
        </button>

        <Link
          to={`/${role === 'end-user' ? 'user' : role}/dashboard`}
          className="app-brand"
        >
          MDMS
        </Link>

        <span className="app-product-name">
          Meter Data Management System
        </span>
      </div>

      <div className="header-actions">
        <div className="header-notification-menu">
        <button
          type="button"
          className="header-icon-button notification-button"
          aria-label={`Notifications, ${unreadCount} unread`}
          aria-expanded={notificationsOpen}
          aria-controls="header-notifications-panel"
          onClick={() => setNotificationsOpen((open) => !open)}
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
            <path d="M10 21h4" />
          </svg>
          {unreadCount > 0 && <span className="unread-count" aria-hidden="true">{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </button>
        {notificationsOpen && (
          <section className="header-notifications-panel" id="header-notifications-panel" aria-label="Recent notifications">
            <div className="header-notifications-heading">
              <div><strong>Notifications</strong><span>{unreadCount} unread</span></div>
              <button type="button" onClick={() => void handleMarkAllRead()} disabled={unreadCount === 0 || savingNotification}>
                Mark all as read
              </button>
            </div>
            {notificationError && <p className="header-notifications-error" role="alert">{notificationError}</p>}
            {loadingNotifications ? <p className="header-notifications-empty">Loading notifications…</p> : latestNotifications.length ? (
              <ul className="header-notifications-list">
                {latestNotifications.map((notification) => (
                  <li key={notification.id} className={notification.readAt === null ? 'is-unread' : ''}>
                    <div><strong>{notification.title}</strong><p>{notification.message}</p><time dateTime={notification.createdAt}>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(notification.createdAt))}</time></div>
                    {notification.readAt === null && <button type="button" onClick={() => void handleMarkRead(notification)} disabled={savingNotification}>Mark read</button>}
                  </li>
                ))}
              </ul>
            ) : <p className="header-notifications-empty">You have no notifications.</p>}
          </section>
        )}
        </div>

        <button
          type="button"
          className="theme-toggle"
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          aria-pressed={theme === 'dark'}
          onClick={() => onThemeChange(theme === 'light' ? 'dark' : 'light')}
        >
          <span aria-hidden="true">
            {theme === 'light' ? '☾' : '☀'}
          </span>
          <span className="theme-toggle-label">
            {theme === 'light' ? 'Dark' : 'Light'}
          </span>
        </button>

        <label className="language-control">
          <span className="visually-hidden">Language</span>
          <select
            aria-label="Language"
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
          >
            <option value="en">EN</option>
            <option value="hi">हिन्दी</option>
            <option value="kn">ಕನ್ನಡ</option>
          </select>
        </label>

        <details className="profile-menu">
          <summary aria-label="Open profile menu">
            <span className="profile-avatar" aria-hidden="true">
              {userInitial}
            </span>
            <span className="profile-name">{userName}</span>
            <span aria-hidden="true">⌄</span>
          </summary>

          <div className="profile-menu-panel">
            <p className="profile-menu-role">
              {roleLabels[role]}
            </p>

            <Link to="/profile">Profile</Link>

            <Link to={`/${role === 'end-user' ? 'user' : role}/settings`}>
              Settings
            </Link>

            <button type="button" onClick={handleLogout}>
              Logout
            </button>
          </div>
        </details>
      </div>
    </header>
  )
}
