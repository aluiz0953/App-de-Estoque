import apiService from '../api';
import { enqueue, getQueue } from '../offlineQueue';
import { flushQueue } from '../syncManager';

jest.mock('@react-native-community/netinfo', () => ({ addEventListener: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => {
  const store = {};
  return { getItem: async (key) => store[key] ?? null, setItem: async (key, value) => void (store[key] = value) };
});

const reply = (body) => ({ ok: true, status: 200, json: async () => body });

test('a queued action resent after a timeout carries the same Idempotency-Key', async () => {
  const saida = await enqueue({ type: 'SAIDA', payload: { produtoId: 1, quantidade: 2, motivo: 'VENDA' } });
  const entrada = await enqueue({ type: 'ENTRADA', payload: { produtoId: 1, quantidade: 3 } });
  const abort = Object.assign(new Error('Aborted'), { name: 'AbortError' });
  global.fetch = jest.fn().mockRejectedValueOnce(abort).mockResolvedValueOnce(reply({ sucesso: true })).mockResolvedValueOnce({ ok: true, status: 204 });

  await flushQueue(); // the server may have applied it, but the reply never arrived
  expect(await getQueue()).toHaveLength(2);
  await flushQueue();

  expect(await getQueue()).toEqual([]);
  expect(global.fetch.mock.calls.map(([, options]) => options.headers['Idempotency-Key'])).toEqual([saida.id, saida.id, entrada.id]);
});

test('a direct withdrawal sends no key', async () => {
  global.fetch = jest.fn().mockResolvedValue(reply({ sucesso: true }));
  await apiService.withdrawStockFIFO({ produtoId: 1, quantidade: 1, motivo: 'VENDA' });
  expect(global.fetch.mock.calls[0][1].headers).not.toHaveProperty('Idempotency-Key');
});
