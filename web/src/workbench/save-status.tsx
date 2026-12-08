export function SaveStatus({
  scope,
  state,
  detail,
  title,
  name,
}: {
  scope: "World" | "Scene";
  state: "Saved" | "Unsaved changes" | "Saving…" | "Save failed" | "External changes";
  detail?: string;
  title?: string;
  name?: string;
}) {
  return (
    <span
      className="project-save-status"
      role="status"
      aria-atomic="true"
      aria-label={`${scope} save state`}
      title={title}
    >
      <span className="project-save-scope">{name ?? scope}</span>
      <span aria-hidden="true">·</span>
      <span className="project-save-value" data-state={state}>
        {detail ?? state}
      </span>
    </span>
  );
}
