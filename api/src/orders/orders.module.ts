import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import {
  InMemoryOrdersApi,
  ORDERS_API,
  type OrdersApi,
  UnavailableOrdersApi,
} from './orders-api.js';
import { OrdersController } from './orders.controller.js';
import { seedOrders } from './orders.seed.js';
import { OrdersService } from './orders.service.js';

@Module({
  controllers: [OrdersController],
  providers: [
    OrdersService,
    {
      provide: ORDERS_API,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): OrdersApi =>
        config.get('ORDERS_API_DOWN', { infer: true })
          ? new UnavailableOrdersApi()
          : new InMemoryOrdersApi(seedOrders),
    },
  ],
  exports: [OrdersService],
})
export class OrdersModule {}
