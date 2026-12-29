import { Check, Checks } from '@phosphor-icons/react'
import React from 'react'
import Waveform from '../Waveform'

export default function Voice({
    incoming,
    author,
    audioUrl,
    timestamp,
    seenBy = [],
    currentUserId,
}) {
    const isSeen = seenBy.some(id => id !== currentUserId);

    return incoming ? (
        <div className='max-w-125'>
            {author && <p className='mb-1.5 text-sm font-medium'>{author}</p>}
            <div className='mb-2.5 rounded-2xl rounded-tl-none px-5 py-3 bg-gray dark:bg-boxdark-2'>
                <Waveform incoming={incoming} audioUrl={audioUrl} />
            </div>
            <p className='text-xs'>{timestamp}</p>
        </div>
    ) : (
        <div className='ml-auto max-w-125'>
            <div className='mb-2.5 rounded-2xl rounded-br-none px-5 py-3 bg-gray-2 dark:bg-boxdark-2'>
                <Waveform incoming={incoming} audioUrl={audioUrl} />
            </div>

            <div className='flex flex-row items-center justify-end space-x-2'>
                <div className={isSeen ? 'text-primary' : 'text-body dark:text-white'}>
                    {isSeen ? (
                        <Checks weight='bold' size={18} />
                    ) : (
                        <Check weight='bold' size={18} />
                    )}
                </div>
                <p className='text-xs text-right'>{timestamp}</p>
            </div>
        </div>
    )
}
