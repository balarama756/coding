import { readTicket } from '../../utils/qrLink'
import { LogoutUser } from '../../redux/slices/auth'
import React from 'react'
import Logo from '../../components/Logo'
import { Link, useNavigate } from 'react-router-dom'
import LoginIllustration from "../../images/auth/chat-login.svg"
import { EnvelopeSimple, Lock } from '@phosphor-icons/react'
import * as yup from 'yup'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import { useDispatch, useSelector } from 'react-redux'
import { LoginUser } from '../../redux/slices/auth'

const ScanDevice = React.lazy(() => import('../../components/ScanDevice'))

// Validation Schema
const schema = yup.object().shape({
    email: yup.string().email('Please enter a valid email').required('Email is requried'),
    password: yup.string().min(6, 'Password must be atleast 6 charcaters').required('Password is requried'),
})

export default function Login() {
    const navigate = useNavigate();
    const [ticket,setTicket] = React.useState(() => readTicket(window.location.href,window.location.origin));
    const [scan,setScan] = React.useState(false);
    React.useEffect(() => {
        if (ticket) window.history.replaceState(window.history.state, '', '/auth/login');
    }, [ticket]);
    const dispatch = useDispatch();

    const { isLoading, isLoggedIn } = useSelector((state) => state.auth);

    const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: {
            email: '',
            password: ''

        }
    })

    const onSubmit = async (data) => {


        await dispatch(LoginUser(data, navigate));
    };

    if (ticket && !scan) return <main className="mx-auto max-w-md space-y-5 p-6">
        <h1 className="text-2xl font-bold text-black dark:text-white">Link this phone to Chati</h1>
        <p>Continue only if you opened Linked devices on your own computer. Check the numbers on both screens before approving.</p>
        {isLoggedIn && <p>This browser will sign out of its current session before linking.</p>}
        <button className="block w-full rounded-lg bg-primary p-3 text-white" onClick={async () => {
            if (isLoggedIn) await dispatch(LogoutUser(() => {}));
            setScan(true);
        }}>{isLoggedIn ? 'Sign out and link this phone' : 'Continue linking'}</button>
        <button className="text-primary" onClick={() => {setTicket(null); if (isLoggedIn) navigate('/dashboard')}}>Cancel</button>
    </main>
    if (scan) return <React.Suspense fallback={<p>Opening camera...</p>}><ScanDevice ticket={ticket} close={() => {setTicket(null);setScan(false)}} /></React.Suspense>
    return (
        <div className='border border-stroke bg-white shadow-default dark:border-strokedark dark:bg-boxdark h-screen'>
            <div className='flex flex-wrap items-center h-full '>
                <div className='hidden w-full xl:block xl:w-1/2'>
                    <div className='py-17.5 px-26 text-center'>
                        <Link to='/' className='mb-5.5 inline-block'>
                            <Logo />
                        </Link>

                        <p className='2xl:px-20'>
                            Hey there 👋, Welcome Back. Login to chat with your friends
                        </p>
                        <span className='mt-15 inline-block'>
                            <img src={LoginIllustration} alt='login' className='h-115 w-auto object-cover object-center ' />
                        </span>

                    </div>
                </div>

                <div className='w-full border-stroke dark:border-strokedark xl:w-1/2 xl:border-l-2 xl:px-44'>
                    <div className='w-full p-4 sm:p-12.5 xl:p-17.5'>
                        <span className='mb-1.5 block font-medium'>Start for free

                        </span>

                        <h2 className='mb-9 text-2xl font-bold text-black dark:text-white sm:text-title-xl4'>
                            Sign In to Chati
                        </h2>

                        <form onSubmit={handleSubmit(onSubmit)} action=''>

                            <div className='mb-4' >
                                <label htmlFor='' className='mb-2.5 block font-medium text-black dark:text-white'>Email

                                </label>
                                <div className='relative'>

                                    <input
                                        type='email'
                                        {...register('email')}
                                        placeholder='Enter your email'
                                        className={`w-full rounded-lg border bg-transparent py-4 pl-6 pr-10 text-black outline-none
                                        focus:border-primary dark:border-form-strokedark
                                        dark:bg-form-input dark:text-white ${errors.email ? 'border-red focus:border-red' : 'border-stroke'
                                            }`} />

                                    <span className='absolute right-4 top-4'>
                                        <EnvelopeSimple size={24} />
                                    </span>
                                </div>
                                {errors.email && (
                                    <p className='text-red text-sm'>{errors.email.message}</p>
                                )}
                            </div>
                            <div className='mb-6' >
                                <label htmlFor='' className='mb-2.5 block font-medium text-black dark:text-white'>Password

                                </label>
                                <div className='relative'>

                                    <input
                                        type='password'
                                        {...register('password')}
                                        placeholder='Enter your password'
                                        className={`w-full rounded-lg border bg-transparent py-4 pl-6 pr-10 text-black outline-none
                                        focus:border-primary 
                                        dark:border-form-strokedark
                                        dark:bg-form-input dark:text-white ${errors.password ? 'border-red focus:border-red' : 'border-stroke'
                                            }`} />

                                    <span className='absolute right-4 top-4'>
                                        <Lock size={24} />
                                    </span>
                                </div>
                                {errors.password && (
                                    <p className='text-red text-sm'>{errors.password.message}</p>
                                )}
                            </div>

                            <Link className="mb-5 block text-right text-primary hover:underline" to="/auth/forgot-password">Forgot password?</Link>
                            <div className='mb-5'>
                                <button
                                    type='Submit'
                                    disabled={isSubmitting || isLoading}
                                    className='w-full cursor-pointer border border-primary bg-primary p-4 rounded-lg text-white transition hover:bg-opacity-90'
                                >
                                    {isSubmitting || isLoading ? 'Submitting...' : 'Sign In'}
                                </button>
                            </div>



                            <button type="button" onClick={()=>setScan(true)} className="w-full rounded-lg border border-primary p-3 text-primary">Scan QR code</button>
                            <div className='mt-6 text-center'>
                                <p>
                                    Don't have any account? {''}
                                    <Link to='/auth/signup' className='text-primary'>
                                        Sign up
                                    </Link>
                                </p>
                            </div>


                        </form>

                    </div>
                </div>

            </div >

        </div >
    );
}
