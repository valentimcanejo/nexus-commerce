import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CurrentCustomer } from '../auth/current-customer.decorator.js';
import type { Customer } from '../auth/customers.js';
import { type Order, orderIdSchema } from './order.js';
import { OrderNotFoundError, OrdersUnavailableError } from './orders.errors.js';
import { OrdersService } from './orders.service.js';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get(':id')
  async findOne(@CurrentCustomer() customer: Customer, @Param('id') id: string): Promise<Order> {
    const parsed = orderIdSchema.safeParse(id);
    if (!parsed.success) throw new BadRequestException('Invalid order id');

    try {
      return await this.ordersService.findForCustomer(customer.id, parsed.data);
    } catch (error) {
      if (error instanceof OrderNotFoundError) throw new NotFoundException('Order not found');
      if (error instanceof OrdersUnavailableError) {
        throw new ServiceUnavailableException('Orders service is unavailable');
      }
      throw error;
    }
  }
}
