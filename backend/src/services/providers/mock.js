/** Founisè fo pou devlopman ak tès. `mock.pay(orderId)` similye yon peman. */
const paid = new Map();
export const mock = {
  async create({ orderId, amount }) {
    mock.orders.set(orderId, amount);
    return { redirectUrl: `/peman/mock?orderId=${orderId}` };
  },
  async lookup(orderId) {
    return paid.get(orderId) ?? { paid: false };
  },
  orders: new Map(),
  pay(orderId, overrides = {}) {
    paid.set(orderId, {
      paid: true, amount: mock.orders.get(orderId), transactionId: `MOCK-${orderId}`, ...overrides,
    });
  },
};
