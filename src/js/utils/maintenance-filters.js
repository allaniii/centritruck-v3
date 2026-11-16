import { localDay } from './format.js';

const resources = {
  alerts: { truck: 'id', date: 'next_maintenance', columns: ['code', 'plate', 'make', 'model'] },
  reports: { truck: 'truck_id', date: 'created_at', columns: ['code', 'truck_code', 'plate', 'category', 'description', 'driver_name'] },
  services: { truck: 'truck_id', date: 'starts_at', columns: ['code', 'truck_code', 'plate', 'service_type', 'mechanic', 'notes'] },
};

export function maintenanceQuery(values, resource) {
  const config = resources[resource];
  const filters = [];
  if (values.from && values.to && values.from > values.to) throw new Error('From date must be on or before To date.');
  if (values.truck_id) filters.push(['eq', config.truck, values.truck_id]);
  if (values.from) filters.push(['gte', config.date, resource === 'alerts' ? values.from : `${values.from}T00:00:00+08:00`]);
  if (values.to) {
    const next = new Date(`${values.to}T00:00:00+08:00`);
    next.setTime(next.getTime() + 86400000);
    filters.push(['lt', config.date, resource === 'alerts' ? localDay(next) : next.toISOString()]);
  }
  return { search: values.search || '', searchColumns: config.columns, filters };
}

// Fleet Attention retains all context for trucks with a matching maintenance record.
export function matchingMaintenanceTrucks(values, trucks, reports, services) {
  const matches = (row, resource) => {
    const config = resources[resource];
    if (values.truck_id && row[config.truck] !== values.truck_id) return false;
    const term = (values.search || '').trim().toLowerCase();
    if (term && !config.columns.some(key => String(row[key] || '').toLowerCase().includes(term))) return false;
    if (values.from || values.to) {
      const value = row[config.date];
      if (!value) return false;
      const day = resource === 'alerts' ? String(value).slice(0, 10) : localDay(value);
      if (values.from && day < values.from || values.to && day > values.to) return false;
    }
    return true;
  };
  const ids = new Set([
    ...trucks.filter(row => matches(row, 'alerts')).map(row => row.id),
    ...reports.filter(row => matches(row, 'reports')).map(row => row.truck_id),
    ...services.filter(row => matches(row, 'services')).map(row => row.truck_id),
  ]);
  return trucks.filter(row => ids.has(row.id));
}

export function fleetAttentionTrucks(trucks, reports, services = []) {
  return trucks.filter(truck => truck.base_status === 'Out of Service'
    || truck.status === 'Under Maintenance'
    || ['Due Soon', 'Overdue'].includes(truck.maintenance_status)
    || reports.some(report => report.truck_id === truck.id)
    || services.some(service => service.truck_id === truck.id));
}

export function filterFleetAttention(values, trucks, reports, services) {
  maintenanceQuery(values, 'alerts'); // Validate the date range before filtering cached fleet context.
  const candidates = fleetAttentionTrucks(trucks, reports, services);
  const matching = matchingMaintenanceTrucks({ ...values, from: '', to: '' }, candidates, reports, services);
  return matching.filter(truck => {
    const nextService = truck.next_maintenance?.slice(0, 10);
    if ((values.from || values.to) && !nextService) return false;
    if (values.from && nextService < values.from || values.to && nextService > values.to) return false;
    const pending = reports.filter(row => row.truck_id === truck.id && ['Open', 'Reviewed'].includes(row.status));
    const active = services.filter(row => row.truck_id === truck.id);
    if (values.scope === 'repairs') return pending.length > 0 || active.length > 0;
    if (values.scope === 'urgent') return [...pending, ...active].some(row => row.priority === 'Urgent');
    return true;
  });
}
