// Public settings. These two values are safe to publish (Supabase: Project settings, API).
// Never put the service role key, or any Stripe secret key, in this file.
window.STEPWISE_CONFIG = {
  supabaseUrl: "PASTE_SUPABASE_PROJECT_URL",
  supabaseAnonKey: "PASTE_SUPABASE_ANON_KEY",
  // Leave false until you're ready to sell Pro (for example, after UAC replies).
  // Also set PRO_OPEN=true in Netlify's environment variables at the same time.
  proOpen: false,
};
