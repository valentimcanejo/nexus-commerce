export interface Customer {
  id: string;
  name: string;
}

const customersByToken = new Map<string, Customer>([
  ['tok_ana', { id: 'customer-001', name: 'Ana Souza' }],
  ['tok_bruno', { id: 'customer-002', name: 'Bruno Lima' }],
]);

export function findCustomerByToken(token: string): Customer | undefined {
  return customersByToken.get(token);
}
