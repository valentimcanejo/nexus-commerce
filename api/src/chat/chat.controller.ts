import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentCustomer } from '../auth/current-customer.decorator.js';
import type { Customer } from '../auth/customers.js';
import type { Citation } from '../knowledge/knowledge.service.js';
import { LlmUnavailableError } from '../llm/llm.errors.js';
import { ChatService } from './chat.service.js';

export const LLM_UNAVAILABLE_MESSAGE =
  'O assistente está temporariamente indisponível. Tente novamente em alguns instantes.';

// No customer id here on purpose: identity comes only from the token, and unknown fields are dropped.
const chatRequestSchema = z.object({
  sessionId: z.string().trim().min(1).max(100),
  message: z.string().trim().min(1).max(2000),
});

interface ChatResponse {
  sessionId: string;
  answer: string;
  citations: Citation[];
}

@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async chat(@CurrentCustomer() customer: Customer, @Body() body: unknown): Promise<ChatResponse> {
    const parsed = chatRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('Body must have a non-empty sessionId and message');
    }
    const { sessionId, message } = parsed.data;

    try {
      const reply = await this.chatService.reply({ customerId: customer.id, sessionId, message });
      return { sessionId, ...reply };
    } catch (error) {
      if (error instanceof LlmUnavailableError) {
        throw new ServiceUnavailableException(LLM_UNAVAILABLE_MESSAGE);
      }
      throw error;
    }
  }
}
