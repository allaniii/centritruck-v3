export function chartAppearance(mode) {
  return mode === 'light'
    ? { text: '#626b79', grid: '#dfe2e8', surface: '#ffffff', accent: '#a87916', green: '#527b0d', red: '#b42332', blue: '#2779bd', amber: '#936300', gray: '#626b79' }
    : { text: '#9ca3af', grid: '#272932', surface: '#191a21', accent: '#dfac43', green: '#a3e635', red: '#f87171', blue: '#60a5fa', amber: '#fbbf24', gray: '#9ca3af' };
}

// Only presentation changes: preserve data, filter range and legend visibility.
export function applyChartAppearance(instance, series, mode) {
  const colors = chartAppearance(mode);
  const palette = [colors.accent, colors.green, colors.blue, colors.amber];
  const aliases = { '#dfac43': colors.accent, '#a87916': colors.accent, '#a3e635': colors.green, '#f87171': colors.red, '#60a5fa': colors.blue, '#fbbf24': colors.amber, '#9ca3af': colors.gray };
  const resolve = color => aliases[color] || color;
  const circular = ['doughnut', 'pie'].includes(instance.config.type);
  instance.options.color = colors.text;
  if (!circular) {
    for (const axis of Object.values(instance.options.scales || {})) {
      axis.ticks.color = colors.text;
      if (axis.grid) axis.grid.color = colors.grid;
    }
  }
  instance.data.datasets.forEach((dataset, index) => {
    const item = series[index];
    const color = resolve(item.color) || palette[index % palette.length];
    dataset.borderColor = circular ? colors.surface : color;
    dataset.backgroundColor = circular ? (item.colors || palette).map(resolve)
      : instance.config.type === 'line' ? item.fillColor || `${color}26` : color;
    dataset.pointBackgroundColor = color;
    dataset.pointHoverBorderColor = `${colors.accent}80`;
  });
}
