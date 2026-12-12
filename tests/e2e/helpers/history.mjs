// The accessible name changes after every history step. A bare name is
// only valid when the command is unavailable.
export function historyButton(scope, action) {
  const toolbar = scope.getByRole("group", { name: "History and save", exact: true });
  return toolbar
    .getByRole("button", {
      name: new RegExp(`^${action} .+ · (Artwork( · .+| [+] Blockout)?|Blockout|Sprites|Scene)$`),
    })
    .or(toolbar.getByRole("button", { name: action, exact: true, disabled: true }));
}
