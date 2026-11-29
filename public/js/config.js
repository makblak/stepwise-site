// Public settings. These two values are safe to publish (Supabase: Project settings, API).
// Never put the service role key, or any Stripe secret key, in this file.
window.STEPWISE_CONFIG = {
  supabaseUrl: "https://dtixdyqysblhhxofzfag.supabase.co",
  supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR0aXhkeXF5c2JsaGh4b2Z6ZmFnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5MjA4MDIsImV4cCI6MjExMTQ5NjgwMn0.AfHiyB-mPMqyALgdbvCoWGAWtXqJgl4D2RfdXYPSpIo",
  // Leave false until you're ready to sell Pro (for example, after UAC replies).
  // Also set PRO_OPEN=true in Netlify's environment variables at the same time.
  proOpen: false,
};
