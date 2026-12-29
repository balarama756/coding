import React, { useEffect, useState } from 'react';
import { LockKey, LockOpen } from '@phosphor-icons/react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { hashPin } from '../utils/e2ee';
import { LogoutUser } from '../redux/slices/auth';

const getPinKey = (userId) => `chitti_pin_hash_${userId}`;
const getUnlockedKey = (userId) => `chitti_unlocked_${userId}`;

export const hasAppLockPin = (userId) =>
    Boolean(userId && localStorage.getItem(getPinKey(userId)));

export const triggerAppLock = (userId) => {
    if (!userId) return;
    if (hasAppLockPin(userId)) {
        sessionStorage.removeItem(getUnlockedKey(userId));
        window.dispatchEvent(new CustomEvent('chitti-lock-change', { detail: { mode: 'locked' } }));
    } else {
        window.dispatchEvent(new CustomEvent('chitti-lock-change', { detail: { mode: 'setup' } }));
    }
};

export default function AppLock() {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { user, isLoggedIn } = useSelector((state) => state.auth);
    const userId = user?._id;

    const [mode, setMode] = useState(null); // null | 'locked' | 'setup'
    const [pin, setPin] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        if (!isLoggedIn && userId) {
            sessionStorage.removeItem(getUnlockedKey(userId));
        }
    }, [isLoggedIn, userId]);

    useEffect(() => {
        if (!userId || !isLoggedIn) return;

        // Every new login or new tab session asks for the PIN if one is configured
        if (hasAppLockPin(userId) && sessionStorage.getItem(getUnlockedKey(userId)) !== '1') {
            setMode('locked');
        }

        const handler = (e) => {
            setPin('');
            setError('');
            setMode(e.detail?.mode || null);
        };
        window.addEventListener('chitti-lock-change', handler);
        return () => window.removeEventListener('chitti-lock-change', handler);
    }, [userId, isLoggedIn]);

    if (!mode || !userId) return null;

    const handleUnlock = async (e) => {
        e.preventDefault();
        const storedHash = localStorage.getItem(getPinKey(userId));
        const inputHash = await hashPin(pin);
        if (inputHash === storedHash) {
            sessionStorage.setItem(getUnlockedKey(userId), '1');
            setPin('');
            setError('');
            setMode(null);
        } else {
            setError('Incorrect PIN. Please try again.');
        }
    };

    const handleSetup = async (e) => {
        e.preventDefault();
        if (!/^\d{4,6}$/.test(pin)) {
            setError('Enter a 4 to 6 digit numeric PIN.');
            return;
        }
        const hashed = await hashPin(pin);
        localStorage.setItem(getPinKey(userId), hashed);
        sessionStorage.removeItem(getUnlockedKey(userId));
        setPin('');
        setError('');
        setMode('locked');
    };

    return (
        <div className='fixed inset-0 z-999999 flex items-center justify-center bg-black/80 backdrop-blur-sm px-4'>
            <div className='w-full max-w-sm rounded-xl bg-white dark:bg-boxdark p-6 shadow-xl border border-stroke dark:border-strokedark'>
                <div className='flex flex-col items-center text-center mb-5'>
                    <div className='mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary'>
                        {mode === 'locked' ? <LockKey size={26} weight='bold' /> : <LockOpen size={26} weight='bold' />}
                    </div>
                    <h3 className='text-lg font-semibold text-black dark:text-white'>
                        {mode === 'locked' ? 'Chitti is Locked' : 'Set App Lock PIN'}
                    </h3>
                    <p className='text-xs text-gray-500 mt-1'>
                        {mode === 'locked'
                            ? 'Enter your PIN to unlock your chats.'
                            : 'Choose a 4–6 digit PIN stored securely as a SHA-256 hash in your browser.'}
                    </p>
                </div>

                <form onSubmit={mode === 'locked' ? handleUnlock : handleSetup} className='space-y-4'>
                    <input
                        type='password'
                        inputMode='numeric'
                        maxLength={6}
                        autoFocus
                        placeholder='Enter PIN'
                        value={pin}
                        onChange={(e) => {
                            setPin(e.target.value.replace(/\D/g, ''));
                            setError('');
                        }}
                        className='w-full text-center tracking-widest text-lg rounded-lg border border-stroke dark:border-strokedark bg-transparent py-2.5 px-4 outline-none focus:border-primary dark:text-white'
                    />
                    {error && <p className='text-xs text-danger text-center'>{error}</p>}

                    <button
                        type='submit'
                        className='w-full rounded-lg bg-primary py-2.5 text-sm font-medium text-white hover:bg-opacity-90'
                    >
                        {mode === 'locked' ? 'Unlock' : 'Save PIN & Lock'}
                    </button>

                    {mode === 'setup' ? (
                        <button
                            type='button'
                            onClick={() => setMode(null)}
                            className='w-full rounded-lg border border-stroke dark:border-strokedark py-2 text-xs text-gray-500 hover:text-black dark:hover:text-white'
                        >
                            Cancel
                        </button>
                    ) : (
                        <button
                            type='button'
                            onClick={() => {
                                sessionStorage.removeItem(getUnlockedKey(userId));
                                setMode(null);
                                dispatch(LogoutUser(navigate));
                            }}
                            className='w-full text-xs text-gray-500 hover:text-danger'
                        >
                            Log out instead
                        </button>
                    )}
                </form>
            </div>
        </div>
    );
}
