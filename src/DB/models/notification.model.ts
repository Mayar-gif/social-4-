import { Schema, model, models, type Model, type Types } from 'mongoose';
import { NotificationTypeEnum } from '../../common/enums/notification.enums.js';

export interface INotification {
  recipient: Types.ObjectId;
  sender: Types.ObjectId;
  type: NotificationTypeEnum;
  post: Types.ObjectId;
  comment: Types.ObjectId;
  isSeen: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: Object.values(NotificationTypeEnum), required: true },
    post: { type: Schema.Types.ObjectId, ref: 'Post', required: true },
    comment: { type: Schema.Types.ObjectId, ref: 'Comment', required: true },
    isSeen: { type: Boolean, default: false },
  },
  { timestamps: true },
);

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, isSeen: 1 });

export const NotificationModel =
  (models.Notification as Model<INotification>) || model<INotification>('Notification', notificationSchema);
