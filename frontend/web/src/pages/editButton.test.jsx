import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import InventoryPage from './InventoryPage';
import ProductDetailPage from './ProductDetailPage';

vi.spyOn(console, 'error').mockImplementation(() => {}); // react-router's useLayoutEffect warnings when rendering to a string

const product = { id: 1, nome: 'Perfume', precoCusto: 10, precoVenda: 20, quantidadeTotal: 5, estoqueMinimo: 1, estoqueMaximo: 9 };
vi.mock('../hooks/useFetchProductById', () => ({ useFetchProductById: () => ({ data: product }) }));
vi.mock('../hooks/useFetchProductLotes', () => ({ useFetchProductLotes: () => ({ data: [] }) }));

const render = (Page, role) => {
  const state = { auth: { user: { role } }, inventory: { products: [product], isLoading: false, error: null } };
  const store = { getState: () => state, subscribe: () => () => {}, dispatch: () => {} };
  return renderToStaticMarkup(
    <Provider store={store}>
      <MemoryRouter>
        <Page />
      </MemoryRouter>
    </Provider>
  );
};

describe.each([['InventoryPage', InventoryPage], ['ProductDetailPage', ProductDetailPage]])('%s', (_, Page) => {
  it.each([['ADMIN', true], ['MANAGER', true], ['OPERATOR', false], ['AUDITOR', false]])('%s sees the edit button: %s', (role, visible) => {
    const html = render(Page, role);
    expect(html).toContain('Perfume');
    expect(html.includes('mdi-pencil-outline')).toBe(visible);
  });
});
