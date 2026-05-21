(function () {
  "use strict";

  const BACKEND_PROVIDER = "supabase";
  const BACKEND_MODE_STORAGE_KEY = "ichessOnlineBackend";

  function getSupabaseOnlineConfig() {
    return window.IChessSupabaseConfig || window.ICHESS_SUPABASE_CONFIG || null;
  }

  function isPlaceholderValue(value) {
    return typeof value === "string" && value.indexOf("YOUR_") === 0;
  }

  function hasUsableSupabaseConfig(config) {
    return Boolean(config &&
      config.url &&
      config.anonKey &&
      !isPlaceholderValue(config.url) &&
      !isPlaceholderValue(config.anonKey));
  }

  function getOnlineBackendMode() {
    if (window.IChessOnlineBackendMode || window.ICHESS_ONLINE_BACKEND) {
      return window.IChessOnlineBackendMode || window.ICHESS_ONLINE_BACKEND;
    }

    try {
      return localStorage.getItem(BACKEND_MODE_STORAGE_KEY) || "mock";
    } catch (error) {
      return "mock";
    }
  }

  function shouldUseSupabaseOnlineBackend() {
    return getOnlineBackendMode() === BACKEND_PROVIDER && hasUsableSupabaseConfig(getSupabaseOnlineConfig());
  }

  function getSupabaseGlobal() {
    return window.supabase || window.Supabase || null;
  }

  function isSupabaseOnlineAvailable() {
    const supabaseGlobal = getSupabaseGlobal();

    return shouldUseSupabaseOnlineBackend() &&
      Boolean(supabaseGlobal && typeof supabaseGlobal.createClient === "function");
  }

  function getOnlineSupabaseClient() {
    if (!isSupabaseOnlineAvailable()) {
      return null;
    }

    try {
      const config = getSupabaseOnlineConfig();
      return getSupabaseGlobal().createClient(config.url, config.anonKey);
    } catch (error) {
      console.warn("Supabase online backend unavailable:", error);
      return null;
    }
  }

  function createSupabaseOnlineRoomAdapter() {
    const client = getOnlineSupabaseClient();

    if (!client) {
      return null;
    }

    // Placeholder only. Implement room operations in ONLINE-SUPABASE-CREATE-JOIN-1.
    return null;
  }

  window.IChessSupabaseOnline = {
    createSupabaseOnlineRoomAdapter: createSupabaseOnlineRoomAdapter,
    getOnlineBackendMode: getOnlineBackendMode,
    getOnlineSupabaseClient: getOnlineSupabaseClient,
    getSupabaseOnlineConfig: getSupabaseOnlineConfig,
    isSupabaseOnlineAvailable: isSupabaseOnlineAvailable,
    shouldUseSupabaseOnlineBackend: shouldUseSupabaseOnlineBackend
  };
})();
