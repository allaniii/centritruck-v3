import { exportRows, list } from './api.js';
import { date } from '../utils/format.js';

export const pendingReportStatuses = ['Open', 'Reviewed'];
const activeServiceStatuses = ['Scheduled', 'In Progress'];

export async function loadMaintenanceReportPage(table, options) {
  const result = await list(table, options);
  if (!result.rows.length) return result;

  let services;
  try {
    services = await exportRows('maintenance_schedules', {
      select: 'id,report_id,status,starts_at,completed_at',
      filters: [['in', 'report_id', result.rows.map(report => report.id)]],
    });
  } catch {
    return { ...result, rows: result.rows.map(report => ({ ...report, serviceLookupFailed: true })) };
  }

  const byReport = Map.groupBy(services, service => service.report_id);
  return {
    ...result,
    rows: result.rows.map(report => ({ ...report, services: byReport.get(report.id) || [] })),
  };
}

export function reportProgress(report) {
  const services = report.services || [];
  if (report.status === 'Resolved') {
    const completed = services.find(service => service.status === 'Completed')?.completed_at;
    return ['Resolved', completed ? `Service completed ${date(completed)}` : ''];
  }

  const active = services.find(service => activeServiceStatuses.includes(service.status));
  if (active) {
    return [active.status, `Scheduled for ${date(active.starts_at)}`];
  }
  if (report.status === 'Scheduled') {
    return ['Scheduled', 'Current service details are unavailable'];
  }
  if (services[0]?.status === 'Cancelled') {
    return ['Report reopened', 'Service was cancelled. The issue is still open.'];
  }
  return report.priority_reviewed_at || report.status === 'Reviewed'
    ? ['Awaiting scheduling', 'Assessment recorded']
    : ['Awaiting review', 'An administrator will assess this report'];
}

// Count on the server so totals are independent of table filters and pagination.
export async function maintenanceSummary(client) {
  const reports = () => client.from('maintenance_reports')
    .select('*', { count: 'exact', head: true }).in('status', pendingReportStatuses);
  const services = () => client.from('maintenance_schedules')
    .select('*', { count: 'exact', head: true }).in('status', activeServiceStatuses);
  const results = await Promise.all([
    client.from('maintenance_schedules').select('*', { count: 'exact', head: true })
      .eq('status', 'Scheduled'),
    client.from('maintenance_schedules').select('*', { count: 'exact', head: true })
      .eq('status', 'In Progress'),
    reports().eq('priority', 'Urgent'),
    services().eq('priority', 'Urgent'),
  ]);
  for (const { error } of results) if (error) throw error;
  // Scheduling changes the linked report to Scheduled; completion to Resolved.
  // Only pending reports are added, preventing a linked service being counted twice.
  const [scheduled, inProgress, urgentPending, urgentActive] = results.map(r => r.count);
  return {
    scheduled_services: scheduled,
    in_progress_services: inProgress,
    urgent_maintenance: urgentPending + urgentActive,
  };
}
