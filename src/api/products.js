import client from './client';
import { API_BASE_URL } from '../config/config';

/** Largest image the API accepts (keep in sync with MAX_PRODUCT_IMAGE_BYTES on the server). */
export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * URL of a product's image, or null when it has none (show the default image).
 * imageUpdatedAt is added as ?v= so a changed image is never served from cache.
 */
export const productImageUri = product => {
  if (!product?.id || !product?.imageUpdatedAt) return null;
  const version = new Date(product.imageUpdatedAt).getTime();
  return `${API_BASE_URL}/products/${product.id}/image?v=${version}`;
};

export const productImageApi = {
  /** asset: an image-picker asset ({ uri, type, fileName }). Returns the updated product. */
  upload: async (productId, asset) => {
    const form = new FormData();
    form.append('image', {
      uri: asset.uri,
      type: asset.type || 'image/jpeg',
      name: asset.fileName || `product-${productId}.jpg`,
    });
    const { data } = await client.put(`/products/${productId}/image`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
      transformRequest: body => body, // let React Native send the FormData as-is
    });
    return data;
  },

  remove: async productId => {
    const { data } = await client.delete(`/products/${productId}/image`);
    return data;
  },
};

export const productTaxesApi = {
  /**
   * Taxes for an order line: the product's HSN taxes in effect on `date`
   * (YYYY-MM-DD), else the product's own taxes.
   * With partnerId only the taxes for that supply come back (Odoo): CGST + SGST
   * in the company's state, IGST outside; no purchase GST for a vendor without GSTIN.
   * Returns { hsnCode, interState, saleTaxes, purchaseTaxes, saleTaxIds, purchaseTaxIds, purchaseNote }.
   */
  get: async (productId, date, partnerId) => {
    const params = {};
    if (date) params.date = String(date).slice(0, 10);
    if (partnerId) params.partnerId = partnerId;
    const { data } = await client.get(`/products/${productId}/taxes`, { params });
    return data;
  },
};
