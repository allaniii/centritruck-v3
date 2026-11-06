import { startPage } from '../../app.js';
import {
  $,
  el,
  button,
  badge,
  fillForm,
  handleForm,
  options,
  tabs,
  confirmAction,
} from '../../components/ui.js';
import { renderTable, dataTable, filterEvents } from '../../components/table.js';
import { list, one, command, exportRows } from '../../services/api.js';
import { dateTime } from '../../utils/format.js';
import { setupDriverAccounts } from './drivers.js';
import { weeklyCodingRules } from '../../utils/coding-schedule.js';
const context = await startPage();
if (context) {
  const account = $('#account-form'),
    company = $('#company-form'),
    area = $('#area-form'),
    rule = $('#rule-form'),
    codingDefault = $('#coding-default-form');
  const auditFilters = $('#audit-filters');
  const auditUsers = new Map();
  let auditUsersLoaded = false;
  const auditTable = dataTable($('#audit-table'), {
    table: 'audit_logs',
    options: () => {
      const f = auditFilters.elements;
      const through = f.through.value
        ? new Date(new Date(f.through.value + 'T00:00:00+08:00').getTime() + 86400000).toISOString()
        : null;
      return {
        order: 'created_at',
        search: f.search.value.trim(), searchColumn: 'action',
        filters: [
          ...(f.actor.value ? [['eq', 'actor_id', f.actor.value]] : []),
          ...(f.from.value ? [['gte', 'created_at', f.from.value + 'T00:00:00+08:00']] : []),
          ...(through ? [['lt', 'created_at', through]] : []),
        ],
      };
    },
    columns: [
      { label: 'Date & Time (Manila)', render: (r) => dateTime(r.created_at) },
      { label: 'User', render: (r) => auditUsers.get(r.actor_id) || r.actor_id || 'System' },
      { label: 'Action', render: (r) => el('code', '', r.action) },
      { label: 'Record ID', render: (r) => el('code', '', r.record_id || '—') },
    ],
  });
  async function loadAudit(reset = false) {
    if (!auditUsersLoaded) {
      try {
        const users = await exportRows('profiles', { order: 'full_name', ascending: true });
        users.forEach((user) => auditUsers.set(user.id, user.full_name || user.email || user.id));
        options(auditFilters.elements.actor, users, (r) => auditUsers.get(r.id), 'All users');
        auditUsersLoaded = true;
      } catch {
        // The log remains readable using actor IDs if profile lookup is unavailable.
      }
    }
    await auditTable.load(reset);
  }
  tabs((value) => {
    history.replaceState(null, '', `#${value}`);
    window.dispatchEvent(new Event('hashchange'));
    if (value === 'audit') void loadAudit().catch(() => {});
  });
  filterEvents(auditFilters, () => loadAudit(true));
  function selectHashTab() {
    const value = location.hash.slice(1);
    const tab = [...document.querySelectorAll('[data-tab]')].find((node) => node.dataset.tab === value);
    if (tab && tab.getAttribute('aria-selected') !== 'true') tab.click();
  }
  selectHashTab();
  window.addEventListener('hashchange', selectHashTab);
  $('#audit-refresh').onclick = () => loadAudit(true).catch(() => {});
  $('#new-rule').onclick = () => {
    fillForm(rule, { active: true });
    rule.elements.area.focus();
  };
  const prefs = await one('notification_preferences', 'profile_id', context.profile.id);
  fillForm(account, { ...context.profile, ...prefs });
  fillForm(company, context.company);
  handleForm(account, (data, id) => command('profile', data, id));
  async function reloadCompany() {
    context.company = await one('company_settings', 'id', true);
    fillForm(company, context.company);
    await refresh();
  }
  handleForm(company, (data, id) => command('settings', data, id), reloadCompany);
  handleForm(codingDefault, async (data, id) => {
    const current = await one('company_settings', 'id', true);
    const { name, phone, email, address, due_soon_days } = current;
    await command('settings', { name, phone, email, address, due_soon_days, default_area: data.default_area }, id);
  }, reloadCompany);
  handleForm(area, (data, id) => command('area_save', data, id), refresh);
  const preset = $('#coding-preset-form');
  handleForm(preset, async (data, id) => {
    const rules = weeklyCodingRules(data);
    if (!await confirmAction('Replace weekly coding schedule?', `Replace the existing rules for ${data.area} with ${rules.length} reviewed rules? Existing trips are checked before saving.`)) throw new Error('Weekly schedule was not changed.');
    await command('coding_schedule_save', { area: data.area, rules }, id);
  }, refresh);
  handleForm(
    rule,
    (data, id) => command('rule_save', data, id),
    async () => {
      fillForm(rule, { active: true });
      await refresh();
    },
  );
  async function refresh() {
    const [areas, rules] = await Promise.all([
      list('coding_areas', { order: 'name', ascending: true, pageSize: 100 }),
      list('coding_rules', { order: 'weekday', ascending: true, pageSize: 200 }),
    ]);
    options(rule.elements.area, areas.rows, 'name', 'Select area', 'name');
    options(preset.elements.area, areas.rows.filter(row => row.active), 'name', 'Choose an area', 'name');
    options(codingDefault.elements.default_area, areas.rows.filter((area) => area.active), 'name', 'Choose an area', 'name');
    codingDefault.elements.default_area.value = context.company.default_area || '';
    options(company.elements.default_area, areas.rows, 'name', 'Not configured', 'name');
    if (!company.elements.default_area.value)
      company.elements.default_area.value = context.company.default_area || '';
    renderTable(
      $('#areas-table'),
      [
        { label: 'Area', key: 'name' },
        { label: 'Policy', key: 'policy' },
        { label: 'Status', sortKey: 'active', render: (r) => badge(r.active ? 'Active' : 'Inactive') },
        {
          label: 'Actions',
          render: (r) =>
            button('Edit', () => {
              fillForm(area, r);
              area.scrollIntoView({ block: 'center' });
            }),
        },
      ],
      areas.rows,
    );
    renderTable(
      $('#rules-table'),
      [
        {
          label: 'Plate Digits',
          render: (r) => el('span', 'plate', r.digits.split('').join(', ')),
        },
        {
          label: 'Restricted Day',
          render: (r) =>
            ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][
              r.weekday
            ],
        },
        {
          label: 'Window (Manila)',
          render: (r) =>
            `${r.start_time.slice(0, 5)} – ${r.end_time.slice(0, 5)}${r.end_time < r.start_time ? ' (+1 day)' : ''}`,
        },
        { label: 'Area', key: 'area' },
        { label: 'Status', sortKey: 'active', render: (r) => badge(r.active ? 'Active' : 'Inactive') },
        {
          label: 'Actions',
          render: (r) => {
            const actions = el('div', 'actions');
            actions.append(
              button('Edit', () => {
                fillForm(rule, r);
                rule.scrollIntoView({ block: 'center' });
              }),
              button(
                'Delete',
                async () => {
                  if (
                    await confirmAction(
                      'Delete coding rule?',
                      'Active dispatches will be checked before this change is accepted.',
                      'Delete',
                    )
                  ) {
                    await command('rule_delete', { id: r.id });
                    await refresh();
                  }
                },
                'danger',
              ),
            );
            return actions;
          },
        },
      ],
      rules.rows,
    );
  }
  await refresh();
  await setupDriverAccounts();
}
