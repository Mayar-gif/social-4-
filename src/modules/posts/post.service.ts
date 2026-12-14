import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../common/utils/globalErrorHandling.js';
import { successResponse } from '../../common/utils/response.js';
import { toPostResponse } from '../../common/utils/post.mapper.js';
import { s3Service } from '../../common/services/s3.service.js';
import { PostRepository } from '../../DB/repositories/post.repository.js';
import { CommentRepository } from '../../DB/repositories/comment.repository.js';
import { NotificationRepository } from '../../DB/repositories/notification.repository.js';
import { findOwnedPost, findViewablePost, postFolder } from './post.access.js';
import { paginationQuerySchema, type CreatePostDTO, type UpdatePostDTO } from './post.validation.js';

class PostService {
  private readonly _postRepo = new PostRepository();
  private readonly _commentRepo = new CommentRepository();
  private readonly _notificationRepo = new NotificationRepository();

  constructor() {}

  createPost = async (req: Request, res: Response, _next: NextFunction) => {
    const { content } = req.body as CreatePostDTO;
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];

    if (!content && !files.length) {
      await s3Service.discard(files);
      throw new AppError('Post must have content or at least one attachment', 400);
    }

    const me = req.user!;
    const assetFolderId = randomUUID();
    const folder = `users/${me._id}/posts/${assetFolderId}`;

    try {
      const attachments = await s3Service.uploadMany(files, folder);
      const post = await this._postRepo.create({ content, attachments, assetFolderId, createdBy: me._id });
      return successResponse({ res, status: 201, message: 'Post created', data: await toPostResponse(post, me) });
    } catch (error) {
      if (files.length) await s3Service.deleteFolder(folder).catch(() => undefined);
      throw error;
    }
  };

  getMyPosts = async (req: Request, res: Response, _next: NextFunction) => {
    const { page, limit } = paginationQuerySchema.parse(req.query);
    const me = req.user!;
    const filter = { createdBy: me._id };

    const [posts, total] = await Promise.all([
      this._postRepo.find({ filter, options: { sort: { createdAt: -1 }, skip: (page - 1) * limit, limit } }),
      this._postRepo.countDocuments(filter),
    ]);

    const data = await Promise.all(posts.map((post) => toPostResponse(post, me)));
    return successResponse({ res, data: { page, limit, total, posts: data } });
  };

  getPost = async (req: Request, res: Response, _next: NextFunction) => {
    const { post, author } = await findViewablePost(req.params.id as string, req.user!);
    return successResponse({ res, data: await toPostResponse(post, author) });
  };

  updatePost = async (req: Request, res: Response, _next: NextFunction) => {
    const { content } = req.body as UpdatePostDTO;
    const me = req.user!;

    const post = await findOwnedPost(req.params.id as string, me);
    post.content = content;
    await post.save();

    return successResponse({ res, message: 'Post updated', data: await toPostResponse(post, me) });
  };

  deletePost = async (req: Request, res: Response, _next: NextFunction) => {
    const post = await findOwnedPost(req.params.id as string, req.user!);
    const postId = String(post._id);

    await Promise.all([
      this._postRepo.deleteById(postId),
      this._commentRepo.deleteByPost(postId),
      this._notificationRepo.deleteByPost(postId),
      post.attachments.length ? s3Service.deleteFolder(postFolder(post)) : Promise.resolve(),
    ]);

    return successResponse({ res, message: 'Post deleted' });
  };
}

export default new PostService();
