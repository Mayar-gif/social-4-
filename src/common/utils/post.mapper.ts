import type { HydratedDocument } from 'mongoose';
import type { IPost } from '../../DB/models/post.model.js';
import type { IComment } from '../../DB/models/comment.model.js';
import type { INotification } from '../../DB/models/notification.model.js';
import { NotificationTypeEnum } from '../enums/notification.enums.js';
import { s3Service } from '../services/s3.service.js';

export type AuthorLike = { _id: unknown; firstName: string; lastName: string; profilePicture?: string };

export const toAuthor = (u: AuthorLike | null) =>
  u ? { id: u._id, firstName: u.firstName, lastName: u.lastName, profilePicture: u.profilePicture } : null;

export const toPostResponse = async (post: HydratedDocument<IPost>, author: AuthorLike) => ({
  id: post._id,
  content: post.content,
  attachments: await Promise.all(post.attachments.map((key) => s3Service.presignedUrl(key))),
  createdBy: toAuthor(author),
  createdAt: post.createdAt,
  updatedAt: post.updatedAt,
});

export const toCommentResponse = (comment: HydratedDocument<IComment>, author: AuthorLike | null, replies?: unknown[]) => ({
  id: comment._id,
  content: comment.content,
  post: comment.post,
  parent: comment.parent ?? null,
  createdBy: toAuthor(author),
  ...(replies && { replies }),
  createdAt: comment.createdAt,
  updatedAt: comment.updatedAt,
});

export const toNotificationResponse = (notification: HydratedDocument<INotification>, sender: AuthorLike | null) => {
  const name = sender ? `${sender.firstName} ${sender.lastName}` : 'Someone';
  return {
    id: notification._id,
    type: notification.type,
    message:
      notification.type === NotificationTypeEnum.reply ? `${name} replied to your comment` : `${name} commented on your post`,
    sender: toAuthor(sender),
    post: notification.post,
    comment: notification.comment,
    isSeen: notification.isSeen,
    createdAt: notification.createdAt,
  };
};
