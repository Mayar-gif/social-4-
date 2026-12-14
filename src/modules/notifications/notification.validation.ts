import { z } from 'zod';
import { paginationQuerySchema } from '../posts/post.validation.js';

export const notificationQuerySchema = paginationQuerySchema.extend({
  unseen: z.enum(['true', 'false']).optional(),
});
