import Recovery from './pages/auth/Recovery'
import React, { useEffect } from 'react'
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'

import Messages from './pages/Messages'
import Login from './pages/auth/Login'
import Signup from './pages/auth/Signup'
import Verification from './pages/auth/Verification'
import Layout from './layout'
import ProfilePage from './pages/ProfilePage'
import { setAuthToken, getMe, updatePublicKey } from './utils/api'
import { connectSocket } from './utils/socket'
import { updateUser, LogoutUser } from './redux/slices/auth'
import { ensureUserKeyPair } from './utils/e2ee'

export default function App() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  useEffect(() => {
    const logout = () => dispatch(LogoutUser(navigate));
    window.addEventListener('chati-signout', logout);
    return () => window.removeEventListener('chati-signout', logout);
  }, [dispatch, navigate]);
  const { token, isLoggedIn } = useSelector((state) => state.auth);

  useEffect(() => {
    const colorMode = JSON.parse(window.localStorage.getItem('color-theme'));
    const bodyClass = window.document.body.classList;
    colorMode === 'dark' ? bodyClass.add('dark') : bodyClass.remove('dark');
  }, []);

  // On refresh: restore token, socket, and fetch fresh user info
  useEffect(() => {
    if (isLoggedIn && token) {
      setAuthToken(token);
      connectSocket(token);
      // Fetch fresh user data and sync E2EE public key
      getMe()
        .then(async (data) => {
          const freshUser = data.data.user;
          dispatch(updateUser(freshUser));

          try {
            if (freshUser.publicKey) return;
            const keys = await ensureUserKeyPair(freshUser._id);
            if (keys?.publicKeyJwk && freshUser.publicKey !== keys.publicKeyJwk) {
              await updatePublicKey(keys.publicKeyJwk);
              dispatch(updateUser({ ...freshUser, publicKey: keys.publicKeyJwk }));
            }
          } catch (e2eeErr) {
            console.error('E2EE key setup failed:', e2eeErr);
          }
        })
        .catch((err) => {
          if (err?.httpStatus === 401) window.dispatchEvent(new Event('chati-signout'));
          else console.error('Failed to fetch user info:', err);
        });
    }
  }, [isLoggedIn, token]);

  return (
    <Routes>
      <Route path='/' element={<Navigate to='/auth/login' />} />
      <Route path='/auth/login' element={<Login />} />
      <Route path='/auth/forgot-password' element={<Recovery key="request" />} />
      <Route path='/auth/reset-password' element={<Recovery key="reset" reset />} />
      <Route path='/auth/signup' element={<Signup />} />
      <Route path='/auth/verify' element={<Verification />} />

      <Route path='/dashboard' element={isLoggedIn ? <Layout /> : <Navigate to='/auth/login' />}>
        <Route index element={<Messages />} />
        <Route path='profile' element={<ProfilePage />} />
      </Route>
    </Routes>
  );
}
