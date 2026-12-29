import { displayMessageText } from '../utils/messageDisplay';

// React escapes message text and link attributes. No HTML injection or preview requests.
export default function MessageContent({ content }) {
    return displayMessageText(content).split(/(https?:\/\/[^\s<>"']+)/g).map((part, index) => {
        if (/^https?:\/\//.test(part)) {
            try {
                const url = new URL(part);
                return <a key={index} href={url.href} target='_blank' rel='noopener noreferrer' className='underline break-all'>{part}</a>;
            } catch { /* Render malformed URLs as plain text. */ }
        }
        return part;
    });
}
