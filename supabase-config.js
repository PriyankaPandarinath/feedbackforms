// Supabase Cloud Configuration
// UMD module shared cleanly across browser and server fallback

(function (root) {
  const SUPABASE_CONFIG = {
    url: 'https://kqszrzdhcxdatmaxnamv.supabase.co',
    anonKey: 'sb_publishable_vi7weYdZxPxegASPEdDsTQ_xusztZNl'
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SUPABASE_CONFIG;
  }
  if (root) {
    root.SUPABASE_CONFIG = SUPABASE_CONFIG;
  }
})(typeof window !== 'undefined' ? window : globalThis);
