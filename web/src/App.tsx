import { useState } from 'react';
import { ChatScreen } from '@/components/chat/chat-screen';
import { CUSTOMERS, type Customer } from '@/lib/customers';

export function App() {
  const [customer, setCustomer] = useState<Customer>(() => {
    const [first] = CUSTOMERS;
    if (!first) throw new Error('No simulated customers configured');
    return first;
  });

  // Keyed by customer: switching customers starts a fresh conversation with a new session.
  return <ChatScreen key={customer.id} customer={customer} onCustomerChange={setCustomer} />;
}
