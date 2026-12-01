export interface Customer {
  id: string;
  name: string;
  token: string;
  orders: string;
  suggestions: string[];
}

// Mirrors the simulated tokens of the API. There is no real login: picking a customer picks a token.
export const CUSTOMERS: Customer[] = [
  {
    id: 'customer-001',
    name: 'Ana Souza',
    token: 'tok_ana',
    orders: 'Pedidos 12345 a 12348',
    suggestions: [
      'Qual é a política de devolução de eletrônicos?',
      'Qual o status do pedido 12345?',
      'Meu pedido está atrasado. O que posso fazer?',
      'Quero cancelar o pedido 12345.',
    ],
  },
  {
    id: 'customer-002',
    name: 'Bruno Lima',
    token: 'tok_bruno',
    orders: 'Pedido 54321',
    suggestions: [
      'Qual o status do pedido 54321?',
      'Qual o status do pedido 12345?',
      'Como funciona a troca de produtos?',
    ],
  },
];
