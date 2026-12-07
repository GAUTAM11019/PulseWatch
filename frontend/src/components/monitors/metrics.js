export function uptime(checks) {
  return checks?.length
    ? (
        (100 * checks.filter((c) => c.status === "up").length) /
        checks.length
      ).toFixed(2) + "%"
    : "—";
}

export function serviceHistory(checks, now = Date.now()) {
  const groups = new Map();
  for (const check of checks) {
    const date = new Date(check.createdAt).toISOString().slice(0, 10);
    const group = groups.get(date) || { checks: 0, up: 0 };
    group.checks++;
    if (check.status === "up") group.up++;
    groups.set(date, group);
  }
  let total = 0,
    success = 0;
  const days = Array.from({ length: 90 }, (_, i) => {
    const date = new Date(now - (89 - i) * 86400000).toISOString().slice(0, 10);
    const group = groups.get(date);
    if (!group) return { date, checks: 0, uptime: null };
    total += group.checks;
    success += group.up;
    return {
      date,
      checks: group.checks,
      uptime: Math.round((10000 * group.up) / group.checks) / 100,
    };
  });
  return { days, uptime90d: total ? (100 * success) / total : null };
}
