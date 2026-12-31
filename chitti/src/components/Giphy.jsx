import { useEffect, useState } from 'react'
import { GiphyFetch } from '@giphy/js-fetch-api'
import { useDispatch } from 'react-redux'
import { ToggleGifModal } from '../redux/slices/app'

const gf = new GiphyFetch("Efe7JBKJbbAlRjiNvPEmPsuzmpemCee6");

export default function Giphy({ onSelect }) {
  const [value,setValue] = useState('')
  const [gifs,setGifs] = useState([])
  const [status,setStatus] = useState('Loading GIFs...')
  const dispatch = useDispatch()
  useEffect(()=>{
    let active = true
    const timer = setTimeout(async ()=>{
      try {
        const query = value.trim()
        const result = query ? await gf.search(query,{limit:24}) : await gf.trending({limit:24})
        if (!active) return
        setGifs(result.data)
        setStatus(result.data.length ? '' : 'No GIFs found. Try another search.')
      } catch {
        if (active) setStatus('Cannot load GIFs. Try another search later.')
      }
    },300)
    return ()=>{active=false;clearTimeout(timer)}
  },[value])
  return <div className="w-full p-2">
    <input type="search" aria-label="Search GIFs" placeholder="Search GIFs" value={value}
      onChange={e=>{setValue(e.target.value);setStatus('Searching...');setGifs([])}}
      className="mb-2 w-full rounded-md border border-stroke bg-transparent p-2 text-base" />
    {status && <p role="status">{status}</p>}
    <div className="grid max-h-52 grid-cols-3 gap-1 overflow-y-auto">
      {gifs.map(gif=><button key={gif.id} type="button" onClick={()=>{
        dispatch(ToggleGifModal({value:true,url:gif.images.original.url}))
        onSelect?.()
      }}>
        <img src={gif.images.fixed_width?.url || gif.images.original.url} alt={gif.title || 'Choose GIF'}
          loading="lazy" className="h-20 w-full rounded object-cover"/>
      </button>)}
    </div>
    <p className="pt-1 text-xs">Powered by GIPHY</p>
  </div>
}
