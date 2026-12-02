export function inDesktop() {
  return typeof location !== "undefined" && location.origin === "wails://localhost";
}

// WKWebView omits Origin for same-origin writes on the private app scheme.
export function editorWrite(path: string, options: RequestInit) {
  if (!inDesktop()) return fetch(path, options);
  const headers = new Headers(options.headers);
  headers.set("X-Cartquilt-Desktop", "1");
  return fetch(path, { ...options, headers, mode: "same-origin" });
}
