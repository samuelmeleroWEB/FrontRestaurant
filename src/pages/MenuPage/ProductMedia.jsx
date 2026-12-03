import { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import styles from './ProductMedia.module.css';

export default function ProductMedia({ src, skeleton, eager }) {
  const [failedSource, setFailedSource] = useState(null);
  return (
    <span className={styles.media} data-skeleton={skeleton || undefined} aria-hidden="true">
      {!skeleton && <>
        <span className={styles.plate}><UtensilsCrossed size="34%" /></span>
        {src && failedSource !== src && (
          <img src={src} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async"
            crossOrigin={src.startsWith('data:') ? undefined : 'use-credentials'} onError={() => setFailedSource(src)} />
        )}
      </>}
    </span>
  );
}
