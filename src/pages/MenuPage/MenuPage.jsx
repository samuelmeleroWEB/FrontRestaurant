import { useState, useEffect, useRef } from "react";
import Sidebar from "../../components/Sidebar/Sidebar";
import axios from "../../api/axios";
import { Pencil, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import styles from "./MenuPage.module.css";
import ProductEditor from "./ProductEditor";
import CatalogFilters from "./CatalogFilters";
import ProductMedia from "./ProductMedia";
import { catalogCategories, matchesProduct, productImageUrl } from "./catalog";
import { useAuth } from "../../context/useAuth";
import { can, views } from "../../access";

const allCategories = "";

const MenuPage = () => {
  const { user } = useAuth();
  const administer = can(user, views.categories.permission);
  const [editor, setEditor] = useState(null);
  const [notice, setNotice] = useState("");
  const newButton = useRef(null);
  const opener = useRef(null);
  const searchInput = useRef(null);
  const [products, setProducts] = useState([]);
  const [currency, setCurrency] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState(allCategories);
  const [availability, setAvailability] = useState('');
  const [searchTerm, setSearchTerm] = useState("");
  const [attempt, setAttempt] = useState(0);

  function retry() {
    searchInput.current.focus();
    setError("");
    setLoading(true);
    setAttempt((current) => current + 1);
  }

  function openEditor(product, button) {
    opener.current = button;
    setNotice("");
    setEditor({ product });
  }

  function closeEditor() {
    setEditor(null);
    requestAnimationFrame(() => {
      (opener.current?.isConnected ? opener.current : newButton.current)?.focus();
    });
  }

  function saved(product) {
    setProducts((current) => editor.product
      ? current.map((item) => item._id === product._id ? product : item)
      : [...current, product]);
    setFilter(allCategories);
    setAvailability('');
    setSearchTerm("");
    setNotice(editor.product ? "Plato actualizado" : "Plato creado");
    closeEditor();
  }

  function removed(product, result) {
    setProducts((current) => result.archived
      ? current.map((item) => item._id === product._id ? { ...item, isAvailable: false } : item)
      : current.filter((item) => item._id !== product._id));
    setFilter(allCategories);
    setNotice(result.message);
    closeEditor();
  }

  useEffect(() => {
    const request = new AbortController();
    const fetchProducts = async () => {
      try {
        const options = { signal: request.signal };
        const [res, operation] = await Promise.all([
          axios.get("/products", options), axios.get("/restaurant-settings/operation", options),
        ]);
        if (request.signal.aborted) return;
        if (!Array.isArray(res.data)) throw new Error("Respuesta de carta inválida");
        setProducts(res.data);
        setCurrency(operation.data.currency);
      } catch (error) {
        if (request.signal.aborted) return;
        setError(error.response?.data?.message || "No se pudo cargar el menú");
      } finally {
        if (!request.signal.aborted) setLoading(false);
      }
    };
    fetchProducts();
    return () => request.abort();
  }, [attempt]);

  const categories = catalogCategories(products);
  const filteredProducts = products.filter((product) =>
    matchesProduct(product, filter, searchTerm) &&
    (!availability || (product.isAvailable !== false) === (availability === 'available')));

  return (
    <div className={styles.container}>
      <Sidebar />
      <main className={styles.mainContent}>
        <header className={styles.header}>
          <div className={styles.heading}>
            <h1 className={styles.title}>Menú del Restaurante</h1>
            {administer && (
              <div className={styles.actions}>
                <Link to={views.categories.path}>Gestionar categorías</Link>
                <button ref={newButton} type="button" disabled={loading || Boolean(error)}
                  onClick={(event) => openEditor(null, event.currentTarget)}><Plus size={18} aria-hidden="true" /> Nuevo plato</button>
              </div>
            )}
          </div>
          <CatalogFilters categories={categories} category={filter} onCategory={setFilter} search={searchTerm}
            onSearch={setSearchTerm} inputRef={searchInput} loading={loading} disabled={loading || Boolean(error)}>
            <select aria-label="Disponibilidad" value={availability}
              onChange={(event) => setAvailability(event.target.value)}>
              <option value="">Toda disponibilidad</option>
              <option value="available">Disponibles</option>
              <option value="sold-out">Agotados</option>
            </select>
          </CatalogFilters>
        </header>

        {notice && <p role="status">{notice}</p>}
        {loading ? (
          <div className={styles.menuGrid} role="status" aria-label="Cargando carta">
            {[0, 1, 2].map((slot) => (
              <div key={slot} className={`${styles.productCard} ${styles.skeleton}`} aria-hidden="true">
                <ProductMedia skeleton />
                <div className={styles.productInfo}>
                  <span /><span /><span />
                  <div className={styles.footer}><span /><span /></div>
                  {administer && <span />}
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className={styles.statusText}>
            <p role="alert">{error}</p>
            <button type="button" onClick={retry}>Reintentar</button>
          </div>
        ) : (
          <div className={styles.menuGrid}>
            {filteredProducts.length > 0 ? (
              filteredProducts.map((product, index) => (
                <article key={product._id} className={styles.productCard} data-available={product.isAvailable !== false}>
                  <ProductMedia src={productImageUrl(product)} eager={index === 0} />
                  <div className={styles.productInfo}>
                    <h2 className={styles.productName}>{product.name}</h2>
                    <p className={styles.description}>{product.description}</p>
                    <p className={styles.allergens}>{product.allergens?.length ? `Alérgenos: ${product.allergens.join(", ")}` : ""}</p>
                    <div className={styles.footer}>
                      <span className={styles.price}>{product.price?.toFixed(2)} {currency}</span>
                      <span className={styles.statusBadge} data-available={product.isAvailable !== false}>
                        {product.isAvailable === false ? "Agotado" : "Disponible"}
                      </span>
                    </div>
                    {administer && (
                      <button type="button" aria-label={`Editar ${product.name}`} onClick={(event) => openEditor(product, event.currentTarget)}>
                        <Pencil size={15} aria-hidden="true" /> Editar
                      </button>
                    )}
                  </div>
                </article>
              ))
            ) : (
              <p className={`${styles.statusText} empty-state`} role="status">{products.length ? "No hay platos que coincidan con los filtros" : "Todavía no hay platos en la carta"}</p>
            )}
          </div>
        )}
      </main>
      {editor && <ProductEditor product={editor.product} currency={currency} onClose={closeEditor} onSaved={saved} onRemoved={removed} />}
    </div>
  );
};

export default MenuPage;
