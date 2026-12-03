import axios from '../../api/axios';
import { demoSession } from '../../demo/session';

export const categoryKey = (category) => category?._id ?? category ?? '';

export function catalogCategories(products) {
  const categories = new Map();
  for (const { category } of products) {
    const name = typeof category === 'string' ? category : category?.name;
    if (name) categories.set(categoryKey(category), name);
  }
  return categories;
}

const searchKey = (value) => value.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function matchesProduct(product, category, query) {
  if (category && categoryKey(product.category) !== category) return false;
  const text = [product.name, product.description, ...(product.allergens ?? [])].join(' ');
  return searchKey(text).includes(searchKey(query.trim()));
}
export function productImageUrl(product) {
  if (demoSession.isolated) {
    const number = product?.demoPhoto;
    return Number.isInteger(number) && number >= 1 && number <= 40
      ? `/maison-granate/${number}.webp` : undefined;
  }
  if (!product?.imageVersion) return undefined;
  return axios.getUri({ url: `/products/${encodeURIComponent(product._id)}/image`, params: { v: product.imageVersion } });
}
