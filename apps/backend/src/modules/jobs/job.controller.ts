import { Request, Response } from 'express';
import { sendSuccess } from '../../common/utils/apiResponse';
import { asyncHandler } from '../../common/utils/asyncHandler';
import { jobService } from './job.service';

export const jobController = {
  createJob: asyncHandler(async (req: Request, res: Response) => {
    const data = await jobService.createJob(req.auth!.userId, req.body);
    return sendSuccess(res, data, 'Job posting created', 201);
  }),

  listJobs: asyncHandler(async (req: Request, res: Response) => {
    const data = await jobService.listJobs(
      req.query as never,
      req.auth?.userId,
    );
    return sendSuccess(res, data, 'Jobs retrieved');
  }),

  getJobById: asyncHandler(async (req: Request, res: Response) => {
    const data = await jobService.getJobById(String(req.params.id), req.auth?.userId);
    return sendSuccess(res, data, 'Job posting retrieved');
  }),

  updateJob: asyncHandler(async (req: Request, res: Response) => {
    const data = await jobService.updateJob(
      String(req.params.id),
      req.auth!.userId,
      req.body,
    );
    return sendSuccess(res, data, 'Job posting updated');
  }),

  listMinePosted: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page ?? 1) || 1;
    const limit = Number(req.query.limit ?? 20) || 20;
    const data = await jobService.listMyPostedJobs(req.auth!.userId, page, limit);
    return sendSuccess(res, data, 'Posted jobs retrieved');
  }),

  listMineApplied: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page ?? 1) || 1;
    const limit = Number(req.query.limit ?? 20) || 20;
    const data = await jobService.listMyAppliedJobs(
      req.auth!.userId,
      page,
      limit,
      req.auth?.sessionFamily,
    );
    return sendSuccess(res, data, 'Applied jobs retrieved');
  }),

  uploadResume: asyncHandler(async (req: Request, res: Response) => {
    const data = await jobService.uploadResume(req.file);
    return sendSuccess(res, data, 'Resume uploaded securely', 201);
  }),

  applyForJob: asyncHandler(async (req: Request, res: Response) => {
    const data = await jobService.applyForJob(
      String(req.params.id),
      req.auth!.userId,
      req.body,
      req.auth?.sessionFamily,
    );
    return sendSuccess(res, data, 'Job application submitted', 201);
  }),

  listApplications: asyncHandler(async (req: Request, res: Response) => {
    const page = Number(req.query.page ?? 1) || 1;
    const limit = Number(req.query.limit ?? 20) || 20;
    const data = await jobService.listApplicationsForJob(
      String(req.params.id),
      req.auth!.userId,
      page,
      limit,
      req.auth?.sessionFamily,
    );
    return sendSuccess(res, data, 'Job applications retrieved');
  }),

  updateApplicationStatus: asyncHandler(async (req: Request, res: Response) => {
    const data = await jobService.updateApplicationStatus(
      String(req.params.applicationId),
      req.auth!.userId,
      req.body.status,
      req.body.posterNotes,
      req.auth?.sessionFamily,
    );
    return sendSuccess(res, data, 'Application status updated');
  }),
};
