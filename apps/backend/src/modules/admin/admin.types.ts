import { AdminAuditLogEntry, AdminDashboardSummary } from '@vyonex/shared-types';
import { AdminAuditLogDocument } from './adminAuditLog.model';

export type AdminDashboardSummaryDTO = AdminDashboardSummary;

export function toAuditLogDTO(doc: AdminAuditLogDocument): AdminAuditLogEntry {
  return {
    id: doc._id.toString(),
    actorId: doc.actorId.toString(),
    actorEmail: doc.actorEmail,
    action: doc.action,
    targetType: doc.targetType,
    targetId: doc.targetId,
    metadata: doc.metadata,
    ipAddress: doc.ipAddress,
    createdAt: doc.createdAt.toISOString(),
  };
}
