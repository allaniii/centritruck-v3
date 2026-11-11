export function weeklyCodingRules(data) {
  const windows = [[data.start_time, data.end_time]];
  if (data.second_start || data.second_end) {
    if (!data.second_start || !data.second_end) throw new Error('Complete both times for the second window.');
    windows.push([data.second_start, data.second_end]);
  }
  const rules = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    const digits = String(data[`digits_${weekday}`] || '').replace(/[, ]/g, '');
    if (!digits) continue;
    if (!/^\d+$/.test(digits)) throw new Error('Plate endings must contain digits only.');
    for (const [start_time, end_time] of windows) {
      if (!start_time || !end_time || start_time === end_time) throw new Error('Choose different start and end times for each window.');
      rules.push({ weekday, digits: [...new Set(digits)].join(''), start_time, end_time });
    }
  }
  if (!rules.length) throw new Error('Enter plate endings for at least one weekday.');
  return rules;
}
