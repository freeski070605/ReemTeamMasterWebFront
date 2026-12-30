import client from './client';
import { createCheckout, getDepositQuote, isValidUsdDeposit, QUICK_DEPOSIT_AMOUNTS } from './wallet';

jest.mock('./client', () => ({ __esModule: true, default: { post: jest.fn() } }));

const post = client.post as jest.Mock;

beforeEach(() => post.mockReset());

it('rejects deposits below $20 and invalid cent amounts before calling the API', async () => {
  for (const amount of [0, 5, 10, 19.99, 19.999, 20.001, NaN, Infinity]) {
    expect(isValidUsdDeposit(amount)).toBe(false);
    await expect(getDepositQuote(amount)).rejects.toThrow('at least $20');
    await expect(createCheckout(amount)).rejects.toThrow('at least $20');
  }
  expect(post).not.toHaveBeenCalled();
});

it('accepts the exact minimum, custom cents and the approved quick amounts', async () => {
  expect(QUICK_DEPOSIT_AMOUNTS).toEqual([20, 50, 100, 200, 400]);
  for (const amount of [...QUICK_DEPOSIT_AMOUNTS, 20.01, 42.75]) {
    expect(isValidUsdDeposit(amount)).toBe(true);
  }
  const quote = { principalCents: 2000, feeCents: 0, totalCents: 2000 };
  post.mockResolvedValueOnce({ data: quote });
  await expect(getDepositQuote(20)).resolves.toEqual(quote);
  expect(post).toHaveBeenCalledWith('/payment/deposit-quote', { amount: 20 });
  post.mockResolvedValueOnce({ data: { checkoutUrl: 'https://fixture.invalid/checkout' } });
  await expect(createCheckout(20, quote)).resolves.toBe('https://fixture.invalid/checkout');
  expect(post).toHaveBeenCalledWith('/payment/create-checkout', { amount: 20, ...quote });
});
