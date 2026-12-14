import type { NextFunction, Request, Response } from 'express';
import { Types, type HydratedDocument } from 'mongoose';
import { AppError } from '../../common/utils/globalErrorHandling.js';
import { successResponse } from '../../common/utils/response.js';
import { toCommentResponse, type AuthorLike } from '../../common/utils/post.mapper.js';
import { CommentRepository } from '../../DB/repositories/comment.repository.js';
import { NotificationRepository } from '../../DB/repositories/notification.repository.js';
import { PostRepository } from '../../DB/repositories/post.repository.js';
import type { IComment } from '../../DB/models/comment.model.js';
import { findViewablePost } from '../posts/post.access.js';
import { paginationQuerySchema } from '../posts/post.validation.js';
import { notifyCommentCreated } from '../notifications/notification.trigger.js';
import type { CreateCommentDTO, UpdateCommentDTO } from './comment.validation.js';

const POPULATE_AUTHOR = { path: 'createdBy', select: 'firstName lastName profilePicture' };

const authorOf = (comment: HydratedDocument<IComment>) => comment.createdBy as unknown as AuthorLike;

class CommentService {
  private readonly _commentRepo = new CommentRepository();
  private readonly _postRepo = new PostRepository();
  private readonly _notificationRepo = new NotificationRepository();

  constructor() {}

  private findPostComment = async (postId: string, id: string) => {
    const comment = await this._commentRepo.findOne({ filter: { _id: id, post: postId } });
    if (!comment) throw new AppError('Comment not found', 404);
    return comment;
  };

  private findReplies = (parentIds: Types.ObjectId[]) =>
    this._commentRepo.find({
      filter: { parent: { $in: parentIds } },
      options: { sort: { createdAt: 1 }, populate: POPULATE_AUTHOR },
    });

  createComment = async (req: Request, res: Response, _next: NextFunction) => {
    const { content, parentId } = req.body as CreateCommentDTO;
    const me = req.user!;
    const postId = req.params.postId as string;

    const { post } = await findViewablePost(postId, me);

    let parent: HydratedDocument<IComment> | null = null;
    if (parentId) {
      parent = await this._commentRepo.findOne({ filter: { _id: parentId, post: postId } });
      if (!parent) throw new AppError('Parent comment not found', 404);
      if (parent.parent) throw new AppError('You cannot reply to a reply', 400);
    }

    const comment = await this._commentRepo.create({
      content,
      post: new Types.ObjectId(postId),
      parent: parent?._id,
      createdBy: me._id,
    });

    await notifyCommentCreated({ comment, post, parent, sender: me }).catch((error) =>
      console.error('Notification failed', error),
    );

    return successResponse({
      res,
      status: 201,
      message: parent ? 'Reply created' : 'Comment created',
      data: toCommentResponse(comment, me),
    });
  };

  getPostComments = async (req: Request, res: Response, _next: NextFunction) => {
    const { page, limit } = paginationQuerySchema.parse(req.query);
    const postId = req.params.postId as string;

    await findViewablePost(postId, req.user!);

    const filter = { post: new Types.ObjectId(postId), parent: null };
    const [comments, total] = await Promise.all([
      this._commentRepo.find({
        filter,
        options: { sort: { createdAt: -1 }, skip: (page - 1) * limit, limit, populate: POPULATE_AUTHOR },
      }),
      this._commentRepo.countDocuments(filter),
    ]);

    const replies = comments.length ? await this.findReplies(comments.map((comment) => comment._id)) : [];

    const repliesByParent = new Map<string, ReturnType<typeof toCommentResponse>[]>();
    for (const reply of replies) {
      const key = String(reply.parent);
      repliesByParent.set(key, [...(repliesByParent.get(key) ?? []), toCommentResponse(reply, authorOf(reply))]);
    }

    const data = comments.map((comment) =>
      toCommentResponse(comment, authorOf(comment), repliesByParent.get(String(comment._id)) ?? []),
    );
    return successResponse({ res, data: { page, limit, total, comments: data } });
  };

  getComment = async (req: Request, res: Response, _next: NextFunction) => {
    const postId = req.params.postId as string;
    await findViewablePost(postId, req.user!);

    const comment = await this._commentRepo.findOne({
      filter: { _id: req.params.id, post: postId },
      options: { populate: POPULATE_AUTHOR },
    });
    if (!comment) throw new AppError('Comment not found', 404);

    const replies = comment.parent ? [] : await this.findReplies([comment._id]);
    return successResponse({
      res,
      data: toCommentResponse(
        comment,
        authorOf(comment),
        replies.map((reply) => toCommentResponse(reply, authorOf(reply))),
      ),
    });
  };

  updateComment = async (req: Request, res: Response, _next: NextFunction) => {
    const { content } = req.body as UpdateCommentDTO;
    const me = req.user!;

    const comment = await this.findPostComment(req.params.postId as string, req.params.id as string);
    if (!comment.createdBy.equals(me._id)) throw new AppError('Only the comment owner can update it', 403);

    comment.content = content;
    await comment.save();

    return successResponse({ res, message: 'Comment updated', data: toCommentResponse(comment, me) });
  };

  deleteComment = async (req: Request, res: Response, _next: NextFunction) => {
    const me = req.user!;
    const postId = req.params.postId as string;

    const comment = await this.findPostComment(postId, req.params.id as string);
    const post = await this._postRepo.findById({ id: postId });

    const isCommentOwner = comment.createdBy.equals(me._id);
    const isPostOwner = !!post && post.createdBy.equals(me._id);
    if (!isCommentOwner && !isPostOwner) {
      throw new AppError('Only the comment owner or the post owner can delete it', 403);
    }

    const replies = await this._commentRepo.find({ filter: { parent: comment._id }, projection: '_id' });
    const ids = [String(comment._id), ...replies.map((reply) => String(reply._id))];

    await Promise.all([this._commentRepo.deleteByIds(ids), this._notificationRepo.deleteByComments(ids)]);

    return successResponse({ res, message: 'Comment deleted' });
  };
}

export default new CommentService();
