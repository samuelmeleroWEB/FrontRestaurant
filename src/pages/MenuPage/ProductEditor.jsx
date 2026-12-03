import { useEffect, useRef, useState } from 'react';
import axios from '../../api/axios';
import styles from './MenuPage.module.css';
import ProductMedia from './ProductMedia';
import { productImageUrl } from './catalog';
import { prepareProductImage } from './prepareProductImage';
import { useAuth } from '../../context/useAuth';

export default function ProductEditor({ product, currency, onClose, onSaved, onRemoved }) {
  const { demo } = useAuth();
  const dialog = useRef(null);
  const mutation = useRef(false);
  const [categories, setCategories] = useState(null);
  const [categoryError, setCategoryError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [image, setImage] = useState(undefined);
  const [imageError, setImageError] = useState('');
  const [preparingImage, setPreparingImage] = useState(false);
  const categoryId = product?.category?._id ?? product?.category ?? '';
  const [selectedCategory, setSelectedCategory] = useState(categoryId);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    const request = new AbortController();
    axios.get('/categories', { signal: request.signal })
      .then(({ data }) => setCategories(data))
      .catch((failure) => {
        if (!request.signal.aborted) {
          setCategoryError(failure.response?.data?.message || 'No se pudieron cargar las categorías');
        }
      });
    return () => {
      request.abort();
      element.close();
    };
  }, []);

  async function save(event) {
    event.preventDefault();
    if (mutation.current || preparingImage || !categories) return;
    const fields = new FormData(event.currentTarget);
    const category = categories.find(({ _id }) => _id === fields.get('category'));
    const data = {
      name: fields.get('name').trim(),
      price: Number(fields.get('price')),
      description: fields.get('description').trim(),
      allergens: fields.get('allergens').split(',').map((value) => value.trim()).filter(Boolean),
      isAvailable: fields.has('isAvailable'),
      requiresKitchen: fields.has('requiresKitchen'),
    };
    if (category) data.category = category._id;
    if (image !== undefined) data.image = image?.split(',')[1] ?? null;
    mutation.current = true;
    setBusy(true);
    setError('');
    try {
      const { data: saved } = product
        ? await axios.put(`/products/${product._id}`, data)
        : await axios.post('/products', data);
      onSaved({ ...saved, category: category ?? product?.category ?? null });
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo guardar el plato');
      setBusy(false);
    } finally {
      mutation.current = false;
    }
  }

  async function remove() {
    if (mutation.current) return;
    mutation.current = true;
    setBusy(true);
    setError('');
    try {
      const { data } = await axios.delete(`/products/${product._id}`);
      onRemoved(product, data);
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo retirar el plato');
      setBusy(false);
    } finally {
      mutation.current = false;
    }
  }

  async function changeImage(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setImageError('');
    setPreparingImage(true);
    try {
      setImage(await prepareProductImage(file));
    } catch (failure) {
      setImageError(failure.message);
    } finally {
      setPreparingImage(false);
    }
  }

  const preview = image === undefined ? productImageUrl(product) : image;

  return (
    <dialog
      ref={dialog}
      className={styles.editor}
      aria-labelledby="product-editor-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy && !preparingImage) onClose();
      }}
    >
      <h2 id="product-editor-title">{product ? 'Editar plato' : 'Nuevo plato'}</h2>
      <form onSubmit={save} aria-busy={busy || preparingImage}>
        <fieldset disabled={busy || removing || preparingImage}>
          <label>Nombre<input name="name" required defaultValue={product?.name} autoFocus /></label>
          <label>Precio ({currency})<input name="price" type="number" step="any" min="0" required defaultValue={product?.price} /></label>
          <label>
            Categoría
            <select name="category" value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)} required={!product} disabled={!categories}>
              <option value="">{product ? 'Sin categoría asignada' : 'Selecciona una categoría'}</option>
              {categoryId && !categories?.some(({ _id }) => _id === categoryId) && (
                <option value={categoryId}>{product.category?.name || 'Categoría anterior'}</option>
              )}
              {categories?.map(({ _id, name }) => <option key={_id} value={_id}>{name}</option>)}
            </select>
          </label>
          {!categories && !categoryError && <p role="status">Cargando categorías…</p>}
          {categoryError && <p role="alert">{categoryError}</p>}
          {categories?.length === 0 && !product && <p>Crea una categoría antes de añadir platos.</p>}
          <label>Descripción<textarea name="description" rows="2" defaultValue={product?.description} /></label>
          <label>Alérgenos separados por comas<input name="allergens" defaultValue={product?.allergens?.join(', ')} /></label>
          <label className={styles.checkbox}><input type="checkbox" name="isAvailable" defaultChecked={product?.isAvailable ?? true} />Disponible</label>
          <label className={styles.checkbox}><input type="checkbox" name="requiresKitchen"
            defaultChecked={product?.requiresKitchen ?? true} aria-describedby="kitchen-routing-help" />Requiere preparación en cocina</label>
          <p id="kitchen-routing-help">Si se desmarca, sala puede servir el producto directamente.</p>
        </fieldset>
        {!demo && <fieldset className={styles.photo} disabled={busy || removing || preparingImage}>
          <legend>Fotografía del plato</legend>
          <ProductMedia src={preview} eager />
          <div>
            <label>{preview ? 'Cambiar fotografía' : 'Asignar fotografía'}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={changeImage}
                aria-describedby="product-photo-help" />
            </label>
            <p id="product-photo-help">JPG, PNG o WebP · hasta 12 MB. Usa una fotografía del plato que sirves.</p>
            {preview && <button type="button" onClick={() => { setImage(null); setImageError(''); }}>Quitar fotografía</button>}
          </div>
        </fieldset>}
        {preparingImage && <p role="status">Optimizando fotografía…</p>}
        {imageError && <p role="alert">{imageError}</p>}
        {error && <p role="alert">{error}</p>}
        {removing && <p>¿Retirar este plato de la carta disponible?</p>}
        <div className={styles.actions}>
          {removing ? (
            <button type="button" disabled={busy} onClick={remove} autoFocus>Confirmar retirada</button>
          ) : (
            <>
              <button type="submit" className={styles.primary} disabled={busy || preparingImage || !categories || (!product && !categories.length)}>Guardar</button>
              {product && <button type="button" disabled={busy || preparingImage} onClick={() => setRemoving(true)}>Retirar plato</button>}
            </>
          )}
          <button type="button" disabled={busy || preparingImage} onClick={removing ? () => setRemoving(false) : onClose}>Cancelar</button>
        </div>
      </form>
    </dialog>
  );
}
