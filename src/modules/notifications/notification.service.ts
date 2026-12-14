import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../common/utils/globalErrorHandling.js';
import { successResponse } from '../../common/utils/response.js';
import { toNotificationResponse } from '../../common/utils/post.mapper.js';
import type { AuthorLike } from '../../common/utils/post.mapper.js';
import { NotificationRepository } from '../../DB/repositories/notification.repository.js';
import { notificationQuerySchema } from './notification.validation.js';

const POPULATE_SENDER = { path: 'sender', select: 'firstName lastName profilePicture' };

class NotificationService {
  private readonly _notificationRepo = new NotificationRepository();

  constructor() {}

  getMyNotifications = async (req: Request, res: Response, _next: NextFunction) => {
    const { page, limit, unseen } = notificationQuerySchema.parse(req.query);
    const me = req.user!;
    const filter = { recipient: me._id, ...(unseen === 'true' && { isSeen: false }) };

    const [notifications, total, unseenCount] = await Promise.all([
      this._notificationRepo.find({
        filter,
        options: { sort: { createdAt: -1 }, skip: (page - 1) * limit, limit, populate: POPULATE_SENDER },
      }),
      this._notificationRepo.countDocuments(filter),
      this._notificationRepo.countDocuments({ recipient: me._id, isSeen: false }),
    ]);

    const data = notifications.map((notification) =>
      toNotificationResponse(notification, notification.sender as unknown as AuthorLike | null),
    );
    return successResponse({ res, data: { unseenCount, page, limit, total, notifications: data } });
  };

  markAsSeen = async (req: Request, res: Response, _next: NextFunction) => {
    const result = await this._notificationRepo.updateOne({
      filter: { _id: req.params.id, recipient: req.user!._id },
      update: { isSeen: true },
    });
    if (!result.matchedCount) throw new AppError('Notification not found', 404);

    return successResponse({ res, message: 'Notification marked as seen' });
  };

  markAllAsSeen = async (req: Request, res: Response, _next: NextFunction) => {
    const result = await this._notificationRepo.updateMany({
      filter: { recipient: req.user!._id, isSeen: false },
      update: { isSeen: true },
    });

    return successResponse({
      res,
      message: 'All notifications marked as seen',
      data: { modifiedCount: result.modifiedCount },
    });
  };

  deleteNotification = async (req: Request, res: Response, _next: NextFunction) => {
    const result = await this._notificationRepo.deleteOneByRecipient(req.params.id as string, req.user!._id);
    if (!result.deletedCount) throw new AppError('Notification not found', 404);

    return successResponse({ res, message: 'Notification deleted' });
  };
}

export default new NotificationService();
