import type { HydratedDocument } from 'mongoose';
import { NotificationTypeEnum } from '../../common/enums/notification.enums.js';
import { NotificationRepository } from '../../DB/repositories/notification.repository.js';
import type { IComment } from '../../DB/models/comment.model.js';
import type { IPost } from '../../DB/models/post.model.js';
import type { IUser } from '../../DB/models/user.model.js';

const notificationRepo = new NotificationRepository();

export const notifyCommentCreated = async ({
  comment,
  post,
  parent,
  sender,
}: {
  comment: HydratedDocument<IComment>;
  post: HydratedDocument<IPost>;
  parent: HydratedDocument<IComment> | null;
  sender: HydratedDocument<IUser>;
}) => {
  const recipient = parent ? parent.createdBy : post.createdBy;
  if (recipient.equals(sender._id)) return;

  await notificationRepo.create({
    recipient,
    sender: sender._id,
    type: parent ? NotificationTypeEnum.reply : NotificationTypeEnum.comment,
    post: post._id,
    comment: comment._id,
  });
};
