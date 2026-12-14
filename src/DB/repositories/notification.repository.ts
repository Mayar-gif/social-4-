import { DBRepository } from './db.repository.js';
import { NotificationModel, type INotification } from '../models/notification.model.js';

export class NotificationRepository extends DBRepository<INotification> {
  constructor() {
    super(NotificationModel);
  }

  deleteOneByRecipient(id: string, recipient: unknown) {
    return this.model.deleteOne({ _id: id, recipient });
  }

  deleteByComments(commentIds: string[]) {
    return this.model.deleteMany({ comment: { $in: commentIds } });
  }

  deleteByPost(postId: string) {
    return this.model.deleteMany({ post: postId });
  }
}
