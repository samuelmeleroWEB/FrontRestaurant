import { useEffect, useState } from 'react';

export function useScrolled() {
  const [scrolled, setScrolled] = useState(() => window.scrollY > 0);

  useEffect(() => {
    function update() {
      setScrolled(window.scrollY > 0);
    }

    window.addEventListener('scroll', update, { passive: true });
    update();
    return () => window.removeEventListener('scroll', update);
  }, []);

  return scrolled;
}
