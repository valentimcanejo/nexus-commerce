import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { CANCELLATION_STORE, InMemoryCancellationStore } from './cancellation-store.js';
import { CancellationsController } from './cancellations.controller.js';
import { CancellationsService } from './cancellations.service.js';

@Module({
  imports: [OrdersModule],
  controllers: [CancellationsController],
  providers: [
    CancellationsService,
    { provide: CANCELLATION_STORE, useClass: InMemoryCancellationStore },
  ],
  exports: [CancellationsService],
})
export class CancellationsModule {}
