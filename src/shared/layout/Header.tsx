import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../auth/context/useAuth'
import { roleLabels, type AppRole, type ThemeMode } from './menuConfig'
import { usePolling } from '../hooks/usePolling'
import { getDemoUser } from '../services/userProfileService'
import type { Notification, UserRole } from '../types'
import {
  getDemoUserUnreadNotificationCount,
  getLatestNotificationsForDemoUser,
  markAllNotificationsReadForDemoUser,
  markNotificationRead,
} from '../services/notificationService'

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
  const { logout } = useAuth()
  const { t, i18n } = useTranslation()
  const [profileName, setProfileName] = useState('')
  const [unreadCount, setUnreadCount] = useState<number | null>(null)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [notificationsLoading, setNotificationsLoading] = useState(false)
  const [notificationsError, setNotificationsError] = useState('')
  const [notificationUserId, setNotificationUserId] = useState<string | null>(null)
  const [markingNotificationId, setMarkingNotificationId] = useState<string | null>(null)
  const [markingAll, setMarkingAll] = useState(false)
  const notificationMenuRef = useRef<HTMLDivElement>(null)
  const userRole: UserRole =
    role === 'end-user'
      ? 'customer'
      : role === 'zone'
        ? 'zoneAdmin'
        : 'enterprise'

  useEffect(() => {
    let active = true
    let profileChanged = false

    void getDemoUser(userRole)
      .then((user) => {
        if (active && !profileChanged) setProfileName(user.name)
      })
      .catch(() => {
        if (active) setProfileName('Account unavailable')
      })

    const refreshUnreadCount = () => {
      void getDemoUserUnreadNotificationCount(userRole)
        .then((count) => {
          if (active) setUnreadCount(count)
        })
        .catch((error: unknown) => {
          if (active) {
            setUnreadCount(null)
            console.error('Unable to load unread notification count.', error)
          }
        })
    }

    refreshUnreadCount()
    window.addEventListener('mdms:notifications-changed', refreshUnreadCount)

    const handleProfileNameUpdate = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === 'string') {
        profileChanged = true
        setProfileName(event.detail)
      }
    }

    window.addEventListener('mdms:profile-name-updated', handleProfileNameUpdate)

    return () => {
      active = false
      window.removeEventListener(
        'mdms:profile-name-updated',
        handleProfileNameUpdate,
      )
      window.removeEventListener(
        'mdms:notifications-changed',
        refreshUnreadCount,
      )
    }
  }, [role, userRole])

  useEffect(() => {
    if (!notificationsOpen) return

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !notificationMenuRef.current?.contains(event.target)
      ) {
        setNotificationsOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotificationsOpen(false)
    }

    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [notificationsOpen])

  useEffect(() => {
    document.documentElement.lang = i18n.language
  }, [i18n.language])

  const handleLanguageChange = (value: string) => {
    void i18n.changeLanguage(value)
    try {
      localStorage.setItem('lang', value)
    } catch {
      // Storage may be unavailable; language still applies to the page.
    }
  }

  const loadNotifications = async () => {
    setNotificationsLoading(true)
    setNotificationsError('')
    try {
      const [user, latest] = await Promise.all([
        getDemoUser(userRole),
        getLatestNotificationsForDemoUser(userRole, 8),
      ])
      setNotificationUserId(user.id)
      setNotifications(latest)
    } catch (error: unknown) {
      setNotificationsError(
        error instanceof Error ? error.message : 'Unable to load notifications.',
      )
    } finally {
      setNotificationsLoading(false)
    }
  }

  const pollNotifications = useCallback(async () => {
    const count = await getDemoUserUnreadNotificationCount(userRole)
    setUnreadCount(count)
    if (notificationsOpen) {
      const latest = await getLatestNotificationsForDemoUser(userRole, 8)
      setNotifications(latest)
    }
  }, [notificationsOpen, userRole])

  usePolling(pollNotifications, 10_000)

  const toggleNotifications = () => {
    if (notificationsOpen) {
      setNotificationsOpen(false)
      return
    }

    setNotificationsOpen(true)
    void loadNotifications()
  }

  const handleMarkNotificationRead = async (notification: Notification) => {
    if (!notificationUserId || markingNotificationId) return
    setMarkingNotificationId(notification.id)
    setNotificationsError('')
    try {
      const updated = await markNotificationRead(notification.id, notificationUserId)
      setNotifications((current) =>
        current.map((item) => item.id === updated.id ? updated : item),
      )
    } catch (error: unknown) {
      setNotificationsError(
        error instanceof Error ? error.message : 'Unable to update notification.',
      )
    } finally {
      setMarkingNotificationId(null)
    }
  }

  const handleMarkAllRead = async () => {
    if (markingAll || !unreadCount) return
    setMarkingAll(true)
    setNotificationsError('')
    try {
      await markAllNotificationsReadForDemoUser(userRole)
      const now = new Date().toISOString()
      setNotifications((current) =>
        current.map((item) => (item.readAt ? item : { ...item, readAt: now })),
      )
      setUnreadCount(0)
    } catch (error: unknown) {
      setNotificationsError(
        error instanceof Error ? error.message : 'Unable to mark all as read.',
      )
    } finally {
      setMarkingAll(false)
    }
  }

  const formatNotificationDate = (value: string) => {
    const date = new Date(value)
    return Number.isNaN(date.getTime())
      ? 'Date unavailable'
      : new Intl.DateTimeFormat(undefined, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(date)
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
        <Link to={`/${role === 'end-user' ? 'user' : role}/dashboard`} className="app-brand">
          MDMS
        </Link>
        <span className="app-product-name">Meter Data Management System</span>
      </div>

      <div className="header-actions">
        <div className="header-notification-menu" ref={notificationMenuRef}>
          <button
            type="button"
            className="header-icon-button notification-button"
            aria-label={
              unreadCount === null
                ? 'Notifications, unread count unavailable'
                : `Notifications, ${unreadCount} unread`
            }
            aria-expanded={notificationsOpen}
            aria-controls="header-notifications-panel"
            onClick={toggleNotifications}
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
            {unreadCount !== null && unreadCount > 0 && (
              <span className="unread-count" aria-hidden="true">
                {unreadCount}
              </span>
            )}
          </button>
          {notificationsOpen && (
            <section
              id="header-notifications-panel"
              className="header-notifications-panel"
              aria-label="Notifications"
              aria-busy={notificationsLoading}
            >
              <div className="header-notifications-heading">
                <div>
                  <strong>{t('header.notifications')}</strong>
                  <span>
                    {unreadCount === null
                      ? 'Recent updates'
                      : `${unreadCount} unread`}
                  </span>
                </div>
                <div>
                  <button
                    type="button"
                    disabled={markingAll || !unreadCount}
                    onClick={() => void handleMarkAllRead()}
                  >
                    {markingAll ? 'Saving...' : 'Mark all read'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotificationsOpen(false)}
                    aria-label="Close notifications"
                  >
                    Close
                  </button>
                </div>
              </div>
              {notificationsLoading ? (
                <p className="header-notifications-empty" role="status">
                  Loading notifications...
                </p>
              ) : notificationsError ? (
                <div>
                  <p className="header-notifications-error" role="alert">
                    {notificationsError}
                  </p>
                  <button
                    className="header-notifications-retry"
                    type="button"
                    onClick={() => void loadNotifications()}
                  >
                    Try again
                  </button>
                </div>
              ) : notifications.length === 0 ? (
                <p className="header-notifications-empty">
                  No notifications yet.
                </p>
              ) : (
                <ul className="header-notifications-list">
                  {notifications.map((notification) => (
                    <li
                      className={notification.readAt ? undefined : 'is-unread'}
                      key={notification.id}
                    >
                      <div>
                        <strong>{notification.title}</strong>
                        <p>{notification.message}</p>
                        <time dateTime={notification.createdAt}>
                          {formatNotificationDate(notification.createdAt)}
                        </time>
                      </div>
                      {!notification.readAt && (
                        <button
                          type="button"
                          disabled={markingNotificationId !== null}
                          onClick={() => void handleMarkNotificationRead(notification)}
                        >
                          {markingNotificationId === notification.id
                            ? 'Saving...'
                            : 'Mark read'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        <button
          type="button"
          className="theme-toggle"
          aria-label={t('header.switchTheme')}
          aria-pressed={theme === 'dark'}
          onClick={() => onThemeChange(theme === 'light' ? 'dark' : 'light')}
        >
          <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span>
          <span className="theme-toggle-label">
            {theme === 'light' ? t('header.themeDark') : t('header.themeLight')}
          </span>
        </button>

        <label className="language-control">
          <span className="visually-hidden">Language</span>
          <select
            aria-label="Language"
            value={i18n.language}
            onChange={(event) => handleLanguageChange(event.target.value)}
          >
            <option value="en">{t('languageSelector.english')}</option>
            <option value="hi">{t('languageSelector.hindi')}</option>
            <option value="kn">{t('languageSelector.kannada')}</option>
          </select>
        </label>

        <details className="profile-menu">
          <summary aria-label="Open profile menu">
            <span className="profile-avatar" aria-hidden="true">
              {profileName.charAt(0).toUpperCase() || 'U'}
            </span>
            <span className="profile-name">{profileName || 'Loading profile...'}</span>
            <span aria-hidden="true">⌄</span>
          </summary>
          <div className="profile-menu-panel">
            <p className="profile-menu-role">{roleLabels[role]}</p>
            <Link to="/profile">{t('header.profile')}</Link>
            <Link to={`/${role === 'end-user' ? 'user' : role}/settings`}>
              {t('header.settings')}
            </Link>
            <Link to="/login" onClick={logout}>{t('header.logout')}</Link>
          </div>
        </details>
      </div>
    </header>
  )
}
