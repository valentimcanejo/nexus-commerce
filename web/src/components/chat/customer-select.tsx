import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CUSTOMERS, type Customer } from '@/lib/customers';

interface CustomerSelectProps {
  customer: Customer;
  onChange: (customer: Customer) => void;
}

export function CustomerSelect({ customer, onChange }: CustomerSelectProps) {
  return (
    <Select
      value={customer.id}
      onValueChange={(id) => {
        const next = CUSTOMERS.find((candidate) => candidate.id === id);
        if (next) onChange(next);
      }}
    >
      <SelectTrigger aria-label="Cliente simulado" className="min-w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="end">
        {CUSTOMERS.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            <span>{option.name}</span>
            <span className="text-xs text-muted-foreground">{option.orders}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
