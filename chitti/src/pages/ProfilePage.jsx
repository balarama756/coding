import LinkedDevices from '../components/LinkedDevices'
import ChatRecovery from '../components/ChatRecovery'
import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { ProfileForm, UpdatePasswordForm } from '../section/Profile';

export default function ProfilePage() {
  const [openTab, setOpenTab] = useState(1);

  const activeClasses = 'text-primary border-primary';
  const inactiveClasses = 'border-transparent';
  return (
    <div className='profile-scroll min-w-0 min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-sm border border-stroke bg-white py-7.5 px-5 sm:px-12 shadow-default dark:border-strokedark dark:bg-boxdark'>

      {/* Buttons for tabs */}
      <div className='mb-6 flex flex-wrap gap-x-5 border-b border-stroke dark:border-strokedark sm:gap-10'>
        <Link to='#' className={`border-b-2 py-4 text-sm font-medium hover:text-primary md:text-base ${openTab === 1 ? activeClasses : inactiveClasses}`}
          onClick={() => {
            setOpenTab(1)
          }} >
          Profile

        </Link>

        <Link to='#' className={`border-b-2 py-4 text-sm font-medium hover:text-primary md:text-base ${openTab === 2 ? activeClasses : inactiveClasses}`}
          onClick={() => {
            setOpenTab(2)
          }} >
          Update password

        </Link>
        <button className={openTab === 3 ? activeClasses : inactiveClasses} onClick={() => setOpenTab(3)}>Chat recovery</button>
        <button className={openTab === 4 ? activeClasses : inactiveClasses} onClick={() => setOpenTab(4)}>Linked devices</button>
      </div>
      {openTab === 4 && <LinkedDevices manual={() => setOpenTab(3)} />}
      {openTab === 3 && <ChatRecovery />}

      {/* Content for tabs */}
      <div>
        <div className={`${openTab === 1 ? 'block' : 'hidden'}`}>
          {/* Profile form */}
          <ProfileForm />
        </div>
        <div className={`${openTab === 2 ? 'block' : 'hidden'}`}>
          {/* Update Password form */}
         <UpdatePasswordForm />
        </div>
      </div>

    </div>
  )
}
