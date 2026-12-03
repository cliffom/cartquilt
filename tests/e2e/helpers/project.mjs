export function projectURL(page) {
  const url = new URL(page.url());
  return new URL(url.pathname.match(/^\/projects\/[^/]+\//)?.[0] ?? "/", url);
}

export async function reopenWorld(page) {
  const url = projectURL(page);
  const alreadyOnMap = new URL(page.url()).pathname === url.pathname;
  if (page.url() !== url.href) await page.goto(url.href);
  if (alreadyOnMap) await page.reload();
}

export function snapshot(page) {
  return page.request.get(new URL("./api/project", projectURL(page)).href).then((r) => r.json());
}
