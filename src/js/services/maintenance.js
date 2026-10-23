export const pendingReportStatuses = ['Open', 'Reviewed'];
const activeServiceStatuses = ['Scheduled', 'In Progress'];

// Count on the server so totals are independent of table filters and pagination.
export async function maintenanceSummary(client) {
  const reports = () => client.from('maintenance_reports')
    .select('*', { count: 'exact', head: true }).in('status', pendingReportStatuses);
  const services = () => client.from('maintenance_schedules')
    .select('*', { count: 'exact', head: true }).in('status', activeServiceStatuses);
  const results = await Promise.all([
    client.from('maintenance_schedules').select('*', { count: 'exact', head: true })
      .eq('status', 'Scheduled'),
    reports(),
    services(),
    reports().eq('priority', 'Urgent'),
    services().eq('priority', 'Urgent'),
  ]);
  for (const { error } of results) if (error) throw error;
  // Scheduling changes the linked report to Scheduled; completion to Resolved.
  // Only pending reports are added, preventing a linked service being counted twice.
  const [scheduled, pending, active, urgentPending, urgentActive] = results.map(r => r.count);
  return {
    scheduled_services: scheduled,
    open_repairs: pending + active,
    urgent_maintenance: urgentPending + urgentActive,
  };
}
