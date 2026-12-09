"use client"

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
    Bell,
    Check,
    Trash2,
    ExternalLink,
    Mail,
    Info,
    AlertTriangle,
    CheckCircle,
    Clock,
    CheckCheck,
    MessageSquare,
    AlertCircle,
    User
} from 'lucide-react'
import apiClient from '@/lib/api/client'
import { useEventStream } from '@/hooks/useEventStream'

interface Notification {
    id: string
    type: string
    title: string
    message: string
    task_id?: string
    task_title?: string
    is_read: boolean
    created_at: string
}

export default function NotificationBell() {
    const router = useRouter()
    const [notifications, setNotifications] = useState<Notification[]>([])
    const [unreadCount, setUnreadCount] = useState(0)
    const [isOpen, setIsOpen] = useState(false)
    const [isLoading, setIsLoading] = useState(false)
    const dropdownRef = useRef<HTMLDivElement>(null)

    // Live notifications: reconnects automatically if the stream drops, and
    // re-fetches on reconnect so nothing sent while offline is missed.
    useEventStream('notifications', {
        notification: (notif: Notification) => {
            setNotifications((prev) => prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev])
            setUnreadCount((prev) => prev + 1)
        },
    }, () => fetchNotifications())

    useEffect(() => {
        fetchNotifications()
        // Re-sync when the user returns to the tab (covers sleep / long idle)
        const onFocus = () => fetchNotifications()
        window.addEventListener('focus', onFocus)
        return () => window.removeEventListener('focus', onFocus)
    }, [])

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                closePanel()
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    const fetchNotifications = useCallback(async () => {
        try {
            const response = await apiClient.get('/notifications')
            if (response.data) {
                setNotifications(response.data.notifications || [])
                setUnreadCount(response.data.unreadCount || 0)
            }
        } catch (error) {
            console.error('Error fetching notifications:', error)
        }
    }, [])

    // Both mark-as-read actions update the screen first (badge and highlight
    // change instantly), then tell the server; if that fails we re-load the
    // real state instead of leaving the screen wrong.
    const markAsRead = async (id: string) => {
        const target = notifications.find(n => n.id === id)
        if (!target || target.is_read) return
        setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n))
        setUnreadCount(prev => Math.max(0, prev - 1))
        try {
            // Backend route is PATCH /notifications/:id/read
            await apiClient.patch(`/notifications/${id}/read`)
        } catch (error) {
            console.error('Error marking notification as read:', error)
            fetchNotifications()
        }
    }

    const markAllAsRead = async () => {
        setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
        setUnreadCount(0)
        try {
            await apiClient.post('/notifications/read-all')
        } catch (error) {
            console.error('Error marking all as read:', error)
            fetchNotifications()
        }
    }

    // Opening the dropdown does not mark anything read: unread items stay
    // highlighted until the user clicks them or "Mark all as read".
    const openPanel = () => setIsOpen(true)
    const closePanel = () => setIsOpen(false)

    const getIcon = (type: string) => {
        switch (type) {
            case 'assigned': return <User className="w-4 h-4 text-blue-500" />
            case 'commented': return <MessageSquare className="w-4 h-4 text-green-500" />
            case 'deadline': return <AlertCircle className="w-4 h-4 text-red-500" />
            default: return <Bell className="w-4 h-4 text-gray-500" />
        }
    }

    const formatTime = (dateStr: string) => {
        const date = new Date(dateStr)
        const now = new Date()
        const diff = now.getTime() - date.getTime()
        const minutes = Math.floor(diff / 60000)
        const hours = Math.floor(diff / 3600000)
        const days = Math.floor(diff / 86400000)

        if (minutes < 1) return 'Just now'
        if (minutes < 60) return `${minutes}m ago`
        if (hours < 24) return `${hours}h ago`
        if (days < 7) return `${days}d ago`
        return date.toLocaleDateString()
    }

    return (
        <div className="relative" ref={dropdownRef}>
            {/* Bell Button */}
            <button
                onClick={() => (isOpen ? closePanel() : openPanel())}
                aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
                className="relative p-2.5 rounded-xl transition-colors"
                style={{
                    color: 'var(--color-text)',
                    backgroundColor: 'transparent'
                }}
                onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = 'var(--color-hover)';
                }}
                onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = 'transparent';
                }}
            >
                <Bell className="w-6 h-6" />
                {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[1.5rem] h-6 px-1.5 bg-red-600 text-white text-[13px] leading-none font-bold rounded-full flex items-center justify-center ring-2 ring-white shadow">
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                )}
            </button>

            {/* Dropdown */}
            {isOpen && (
                <div className="absolute right-0 top-12 w-80 bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden z-50">
                    {/* Header */}
                    <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-blue-500 to-cyan-500">
                        <h3 className="text-white font-semibold">Notifications</h3>
                        {unreadCount > 0 && (
                            <span className="text-white/90 text-xs font-medium">{unreadCount} unread</span>
                        )}
                    </div>

                    {/* Mark all as read — clearly visible at the top of the list */}
                    {notifications.some(n => !n.is_read) && (
                        <button
                            onClick={markAllAsRead}
                            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border-b border-blue-100 transition-colors"
                        >
                            <CheckCheck className="w-4 h-4" />
                            Mark all as read
                        </button>
                    )}

                    {/* Notification List */}
                    <div className="max-h-80 overflow-y-auto">
                        {notifications.length === 0 ? (
                            <div className="py-8 text-center text-gray-400">
                                <Bell className="w-8 h-8 mx-auto mb-2 opacity-50" />
                                <p className="text-sm">No notifications yet</p>
                            </div>
                        ) : (
                            notifications.map((notification) => (
                                <div
                                    key={notification.id}
                                    className={`flex items-start gap-3 px-4 py-3 hover:bg-gray-50 border-b border-gray-100 cursor-pointer ${!notification.is_read ? 'bg-blue-50/50' : ''
                                        }`}
                                    onClick={() => {
                                        // Marks read instantly (optimistic); no need to wait for the server
                                        if (!notification.is_read) void markAsRead(notification.id)
                                        if (notification.task_id) {
                                            closePanel()
                                            // The Tasks page shows the task in the user's own role view.
                                            // (The standalone /tasks/:id page is not part of the app's
                                            // navigation and has no app layout.)
                                            router.push('/tasks')
                                        }
                                    }}
                                >
                                    <div className="mt-0.5">
                                        {getIcon(notification.type)}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className={`text-sm ${!notification.is_read ? 'font-semibold text-gray-800' : 'text-gray-600'}`}>
                                            {notification.title}
                                        </p>
                                        <p className="text-xs text-gray-500 truncate">{notification.message}</p>
                                        <p className="text-xs text-gray-400 mt-1 flex items-center gap-1">
                                            <Clock className="w-3 h-3" />
                                            {formatTime(notification.created_at)}
                                        </p>
                                    </div>
                                    {!notification.is_read && (
                                        <div className="w-2 h-2 bg-blue-500 rounded-full mt-2" />
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
