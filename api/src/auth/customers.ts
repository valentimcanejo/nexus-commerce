export interface Customer {
  id: string;
  name: string;
}

const customersByToken = new Map<string, Customer>([
  ['tok_ana', { id: 'cust_001', name: 'Ana Souza' }],
  ['tok_bruno', { id: 'cust_002', name: 'Bruno Lima' }],
]);

export function findCustomerByToken(token: string): Customer | undefined {
  return customersByToken.get(token);
}
