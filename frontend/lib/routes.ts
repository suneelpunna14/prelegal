/** App routes. They end in "/" because the static export uses trailing slashes. */
export const HOME_PATH = "/";
export const LOGIN_PATH = "/login/";
export const SIGNUP_PATH = "/signup/";
export const DRAFT_PATH = "/draft/";
export const DOCUMENTS_PATH = "/documents/";

/** Where a saved document is reopened (a query parameter: the static export has no dynamic routes). */
export function savedDraftPath(id: number): string {
  return `${DRAFT_PATH}?id=${id}`;
}
