/**
 * SkillPilot frontend — API settings for the FastAPI + PostgreSQL backend.
 * The frontend is pinned to the backend at http://127.0.0.1:8000.
 */
(function () {
  const base = '';

  const googleMeta = document.querySelector('meta[name="google-client-id"]');
  const googleFromMeta = (googleMeta && googleMeta.getAttribute('content')) || '';
  const googleClientId =
    (typeof window.__GOOGLE_CLIENT_ID__ === 'string' && window.__GOOGLE_CLIENT_ID__.trim()) ||
    googleFromMeta.trim();

  const defaultPaths = {
        login: '/api/v1/auth/login',
        register: '/api/v1/auth/register',
        authGoogle: '/api/v1/auth/google',
        onboardingMe: '/api/v1/onboarding/me',
        userMe: '/api/v1/user/me',

        domains: '/api/domains',
        dynamicUser: '/api/user',
        todayTasks: '/api/tasks/today',
        roadmapDynamic: '/api/roadmap',
        generateTasks: '/api/tasks/generate',
        resources: '/api/resources',
        quiz: '/api/quiz',

        roadmapMe: '/api/v1/roadmap/me',
        dashboardMe: '/api/v1/dashboard/me',
        dashboardUpdate: '/api/v1/dashboard/update',
        tasks: '/api/v1/tasks',
        tasksSeed: '/api/v1/tasks/seed',
      };

  const existingConfig =
    window.SkillPilotConfig && typeof window.SkillPilotConfig === 'object'
      ? window.SkillPilotConfig
      : {};

  window.SkillPilotConfig = {
    /** No trailing slash */
    apiBaseUrl: base.replace(/\/$/, ''),
    /** FastAPI routers under /api/v1/auth */
    paths: {
      ...defaultPaths,
      ...(existingConfig.paths && typeof existingConfig.paths === 'object'
        ? existingConfig.paths
        : {}),
    },
    /** Empty until you set meta google-client-id or window.__GOOGLE_CLIENT_ID__ */
    googleClientId,
    /** After successful login (returning users) */
    postAuthRedirect: 'dashboard.html',
    /** After successful signup — session is created; skip login page */
    postSignupRedirect: 'onboarding.html',
    /** After onboarding wizard */
    postOnboardingRedirect: 'dashboard.html',
    /** Logged-in numeric user id (synced from auth profile) */
    storageUserId: 'skillPilotUserId',
    /** Selected onboarding domain label */
    storageDomain: 'skillPilotDomain',
    /** localStorage: set during signup until onboarding completes */
    storagePendingOnboarding: 'skillPilotPendingOnboarding',
    storagePendingOnboardingEmail: 'skillPilotPendingOnboardingEmail',
    storageOnboardingComplete: 'skillPilotOnboardingComplete',
    storageOnboardingPrefs: 'skillPilotOnboardingPrefs',
  };

  window.SkillPilotApi = {
    url(path) {
      const baseUrl =
        window.SkillPilotConfig && typeof window.SkillPilotConfig.apiBaseUrl === 'string'
          ? window.SkillPilotConfig.apiBaseUrl
          : '';
      const rawPath = typeof path === 'string' ? path.trim() : '';
      if (!rawPath) {
        console.warn('SkillPilotApi.url called with invalid path:', path);
        return baseUrl;
      }
      const p = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
      return `${baseUrl}${p}`;
    },
    /** Normalize FastAPI HTTPException / validation error payloads */
    errorMessage(data) {
      if (data == null) return 'Request failed';
      if (typeof data.detail === 'string') return data.detail;
      if (Array.isArray(data.detail)) {
        const first = data.detail[0];
        if (first && typeof first.msg === 'string') return first.msg;
        if (first && typeof first === 'object' && first.msg) return String(first.msg);
      }
      if (data.message) return String(data.message);
      if (data.error) return String(data.error);
      return 'Request failed';
    },
    /** Persist token from common FastAPI / OAuth2-style responses */
    storeSession(responseData) {
      const token =
        responseData.access_token ||
        responseData.token ||
        responseData.accessToken;
      if (token) {
        localStorage.setItem('authToken', token);
        localStorage.setItem('access_token', token);
      }
      if (responseData.user) {
        localStorage.setItem('user', JSON.stringify(responseData.user));
        if (responseData.user.id != null) {
          localStorage.setItem(
            window.SkillPilotConfig.storageUserId || 'skillPilotUserId',
            String(responseData.user.id),
          );
        }
      }
    },
  };
})();
