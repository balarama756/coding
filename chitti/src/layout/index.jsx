import React from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import AppLock from '../components/AppLock'

export default function index() {
    const frame = React.useRef(null)
    React.useLayoutEffect(() => {
        // iOS can pan the visual viewport when the keyboard opens.
        const view = window.visualViewport
        if (!view) return
        const resize = () => {
            if (view.scale !== 1) return
            frame.current.style.height = view.height + 'px'
            frame.current.style.top = view.offsetTop + 'px'
        }
        resize()
        view.addEventListener('resize', resize)
        view.addEventListener('scroll', resize)
        return () => {
            view.removeEventListener('resize', resize)
            view.removeEventListener('scroll', resize)
        }
    }, [])
    return (
        <div ref={frame} className='dashboard-frame fixed inset-x-0 top-0 overflow-hidden'>
            <div className='h-full rounded-sm border-stroke bg-white shadow-default dark:border-strokedark dark:bg-boxdark flex flex-col sm:flex-row'>
                <Sidebar />
                <Outlet />
            </div>
            <AppLock />
        </div>
    )
}
