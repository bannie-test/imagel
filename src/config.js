// Public client configuration (never secrets). Set in .env.local, see docs/KET-NOI.md.
const env = import.meta.env || {};
export const config = {
  googleClientId: env.VITE_GOOGLE_CLIENT_ID || '',
  googleApiKey: env.VITE_GOOGLE_API_KEY || '',
  facebookAppId: env.VITE_FACEBOOK_APP_ID || '',
  graphVersion: env.VITE_FACEBOOK_GRAPH_VERSION || 'v23.0',
};
// Max photos pulled from one online source per connection. Raise later if needed.
export const ONLINE_LIMIT = 20;
