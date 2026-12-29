import { useEffect, useState } from 'react';
import { Bell, BellSlash } from '@phosphor-icons/react';
import { toast } from 'react-toastify';
import { requestNotificationPermission } from '../utils/notifications';

const readPermission = () => typeof window !== 'undefined' && 'Notification' in window
    ? window.Notification.permission : 'unsupported';

export default function NotificationButton() {
    const [permission, setPermission] = useState(readPermission);
    const [requesting, setRequesting] = useState(false);

    useEffect(() => {
        const refresh = () => setPermission(readPermission());
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, []);

    const enableNotifications = async () => {
        if (requesting) return;
        setRequesting(true);
        try {
            const result = await requestNotificationPermission();
            setPermission(result);
            if (result === 'granted') toast.success('Notifications are enabled. To turn them off, use this site’s browser permissions.');
            else if (result === 'denied') toast.info('Notifications are blocked. Open this site’s browser permissions, allow Notifications, then return here.');
            else if (result === 'unsupported') toast.info('Browser notifications are unavailable here. Try a supported browser over HTTPS or localhost.');
            else toast.info('Notifications are not enabled yet. Click the bell whenever you are ready.');
        } catch {
            toast.error('Unable to request notifications. Check this site’s browser permissions.');
        } finally {
            setRequesting(false);
        }
    };

    const labels = {
        default: 'Enable notifications',
        granted: 'Notifications enabled',
        denied: 'Notifications blocked — click for help',
        unsupported: 'Notifications unavailable — click for help',
    };
    const label = requesting ? 'Waiting for notification permission' : labels[permission];
    const Icon = permission === 'denied' || permission === 'unsupported' ? BellSlash : Bell;
    const enabled = permission === 'granted';
    const statusText = {
        default: 'Click to enable desktop alerts',
        granted: 'Desktop alerts are enabled',
        denied: 'Blocked in browser settings',
        unsupported: 'Unavailable in this browser',
    };

    return (
        <div className='group relative flex justify-center'>
            <button type='button' onClick={enableNotifications} disabled={requesting}
                aria-label={label} aria-busy={requesting}
                className={`flex min-h-11 min-w-11 flex-col items-center gap-0.5 rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-boxdark disabled:cursor-wait disabled:opacity-60 sm:gap-1.5 ${enabled ? 'text-primary dark:text-secondary' : 'text-body dark:text-bodydark hover:text-primary dark:hover:text-secondary'}`}>
                <span className={`relative flex h-6 w-6 items-center justify-center sm:h-11 sm:w-11 sm:rounded-xl sm:border transition-colors ${enabled
                    ? 'sm:border-primary/20 sm:bg-primary/10 dark:sm:border-secondary/20 dark:sm:bg-secondary/10'
                    : 'sm:border-stroke sm:bg-white group-hover:sm:border-primary/30 group-hover:sm:bg-gray-2 dark:sm:border-strokedark dark:sm:bg-boxdark dark:group-hover:sm:bg-boxdark-2'}`}>
                    <Icon size={23} weight={enabled ? 'duotone' : 'regular'} />
                    {enabled && <span aria-hidden='true' className='absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-success ring-2 ring-white dark:ring-boxdark sm:right-1.5 sm:top-1.5' />}
                    {requesting && <span aria-hidden='true' className='absolute inset-0 rounded-xl border-2 border-primary/30 border-t-primary motion-safe:animate-spin' />}
                </span>
                <span className='text-xs font-medium leading-4 sm:text-[11px]'>Alerts</span>
            </button>
            <div aria-hidden='true' className='pointer-events-none absolute left-full top-0 z-50 ml-3 hidden w-52 rounded-xl border border-stroke bg-white px-3.5 py-3 text-left shadow-lg group-hover:sm:block group-focus-within:sm:block dark:border-strokedark dark:bg-boxdark'>
                <p className='text-sm font-semibold text-black dark:text-white'>Notifications</p>
                <p className='mt-1 text-xs leading-5 text-body dark:text-bodydark'>{requesting ? 'Waiting for your permission…' : statusText[permission]}</p>
            </div>
        </div>
    );
}
