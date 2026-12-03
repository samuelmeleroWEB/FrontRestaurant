import { LayoutGrid, Search } from 'lucide-react';
import styles from './CatalogFilters.module.css';

export default function CatalogFilters({ categories, category, onCategory, search, onSearch, inputRef,
  disabled, loading, children }) {
  return (
    <div className={styles.filters}>
      <div className={styles.tools}>
        <label className={styles.search}>
          <Search size={19} aria-hidden="true" />
          <input ref={inputRef} type="search" aria-label="Buscar plato o bebida" placeholder="Buscar plato o bebida…"
            value={search} onChange={(event) => onSearch(event.target.value)} />
        </label>
        {children}
      </div>
      <nav className={styles.categories} aria-label="Categorías de la carta">
        <button type="button" aria-pressed={!category} disabled={disabled} onClick={() => onCategory('')}>
          <LayoutGrid size={16} aria-hidden="true" /> Todos
        </button>
        {loading && [0, 1].map((slot) => <span className={styles.placeholder} key={slot} aria-hidden="true" />)}
        {[...categories].map(([id, name]) => (
          <button type="button" key={id} disabled={disabled} aria-pressed={category === id}
            onClick={() => onCategory(id)}>{name}</button>
        ))}
      </nav>
    </div>
  );
}
