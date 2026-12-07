const reserved = new Set(["api", "admin", "login", "register", "dashboard", "status", "www", "app", "settings", "pulsewatch"]);
function validSlug(slug) {
  return typeof slug === "string" && slug.length >= 3 && slug.length <= 30 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && !reserved.has(slug);
}
function visibilityError(body) {
  if (body.showOnStatusPage !== undefined && typeof body.showOnStatusPage !== "boolean")
    return "Show on status page must be true or false";
  if (body.publicName !== undefined && (typeof body.publicName !== "string" || body.publicName.trim().length > 60))
    return "Public name must be text of at most 60 characters";
}
module.exports = { validSlug, visibilityError };
