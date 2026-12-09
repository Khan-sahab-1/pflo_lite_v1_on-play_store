import { getEntity } from '../src/config/entities';
import { buildPayload, isFieldVisible, validateRequired } from '../src/utils/formTransforms';
import { productImageUri } from '../src/api/products';

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  multiRemove: jest.fn(),
}));

const products = getEntity('products');
const field = name => products.fields.find(f => f.name === name);
const base = {
  name: 'Mouse',
  type: 'goods',
  tracking: 'none',
  uomId: { id: 'u1', label: 'Units' },
  salesTaxIds: [],
  purchaseTaxIds: [],
};

describe('product form', () => {
  it('shows tracking only for storable goods and lot only when tracked', () => {
    expect(isFieldVisible(field('tracking'), { type: 'goods' })).toBe(true);
    expect(isFieldVisible(field('tracking'), { type: 'service' })).toBe(false);
    expect(isFieldVisible(field('lotNumber'), { tracking: 'none' })).toBe(false);
    expect(isFieldVisible(field('lotNumber'), { tracking: 'lot' })).toBe(true);
  });

  it('filters tax pickers by tax type', () => {
    expect(field('salesTaxIds').params.typeTaxUse).toBe('sale');
    expect(field('purchaseTaxIds').params.typeTaxUse).toBe('purchase');
  });

  it('omits empty optional fields on create', () => {
    const p = buildPayload(products, { ...base, sku: '', categoryId: null });
    expect(p).not.toHaveProperty('sku');
    expect(p).not.toHaveProperty('categoryId');
    expect(p.uomId).toBe('u1');
  });

  it('sends null for cleared optional fields on edit so the server clears them', () => {
    const p = buildPayload(products, { ...base, __isEdit: true, sku: '', barcode: null, categoryId: null, weight: null });
    expect(p.sku).toBeNull();
    expect(p.barcode).toBeNull();
    expect(p.categoryId).toBeNull();
    expect(p.weight).toBeNull();
    expect(p.uomId).toBe('u1');
  });

  it('a cleared price falls back to its default of 0', () => {
    const p = buildPayload(products, { ...base, __isEdit: true, salesPrice: null });
    expect(p.salesPrice).toBe(0);
  });

  it('does not require hidden fields', () => {
    const missing = validateRequired(products, { ...base, uomId: null });
    expect(missing).toEqual(['Unit of Measure']);
  });
});

describe('productImageUri', () => {
  it('is null without an uploaded image (default image is shown)', () => {
    expect(productImageUri({ id: 'p1', imageUpdatedAt: null })).toBeNull();
    expect(productImageUri(null)).toBeNull();
  });
  it('is versioned by imageUpdatedAt', () => {
    expect(productImageUri({ id: 'p1', imageUpdatedAt: '2026-11-14T10:00:00.000Z' })).toBe(
      'http://localhost:3000/api/v1/products/p1/image?v=1794650400000',
    );
  });
});
