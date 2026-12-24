import "server-only";
import { Composio } from "@composio/core";

/**
 * Shared Composio client — lets server code call any of the 500+ apps
 * connected under this project's Composio account (GitHub, Gmail, Slack,
 * etc.) without each feature re-authenticating. COMPOSIO_API_KEY lives in
 * the deploy env (see DEPLOY.md), same as every other third-party key here.
 */
export const composio = new Composio({ apiKey: process.env.COMPOSIO_API_KEY });
