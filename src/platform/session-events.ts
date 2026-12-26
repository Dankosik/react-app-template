import { useEffect, useEffectEvent, useState } from 'react';

// Messages only invalidate local authority. Never transfer a session between tabs.
export function announceSessionChange(channel: string, change: 'login' | 'logout') {
  const sender = new BroadcastChannel(channel);
  sender.postMessage(change);
  sender.close();
}

export function useSessionEvents(channel: string, recheck: (reason: 'login' | 'logout' | 'resume') => void) {
  const [hidden, setHidden] = useState(document.hidden);
  const check = useEffectEvent(recheck);
  useEffect(() => {
    const listener = new BroadcastChannel(channel);
    listener.onmessage = ({ data }) => {
      if (data === 'login' || data === 'logout') check(data);
    };
    function visibility() {
      if (!document.hidden) check('resume');
      setHidden(document.hidden);
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) visibility();
    }
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pageshow', restore);
    return () => {
      listener.close();
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pageshow', restore);
    };
  }, [channel]);
  return { hidden };
}
