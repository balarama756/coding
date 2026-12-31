import { Smiley } from '@phosphor-icons/react';
import React, { useEffect, useRef, useState } from 'react'

import data from '@emoji-mart/data'
import Picker from '@emoji-mart/react'

export default function EmojiPicker({ onSelect }) {
    
    const colorMode = JSON.parse(window.localStorage.getItem('color-theme'));
    
    const [pickerOpen, setPickerOpen] = useState(false);


    const pickerRef = useRef(null);
    const buttonRef = useRef(null);
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (pickerRef.current &&
                !pickerRef.current.contains(event.target) &&
                buttonRef.current &&
                !buttonRef.current.contains(event.target)) {
                setPickerOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        }
    }, []);

    const handleTrigger = (e) => {
        e.preventDefault();

        setPickerOpen((prev) => !prev);
    }
    return (

        <div className='flex'>
            <button type='button' aria-label='Emoji' ref={buttonRef}
                className='text-[#98A6AD] hover:text-body' onClick={handleTrigger}>
                <Smiley size={20} className='text-body' />
            </button>

            {pickerOpen && (
                <div ref={pickerRef} className='composer-popup'>
                    <Picker dynamicWidth theme={colorMode} data={data} onEmojiSelect={(emoji) => {
                        if (onSelect) onSelect(emoji.native);
                    }} />
                </div>
            )}

        </div>
    )
}
