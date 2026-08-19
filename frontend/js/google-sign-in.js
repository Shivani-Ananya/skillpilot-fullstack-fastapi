/**
 * Google Sign-In: loads GIS when `SkillPilotConfig.googleClientId` is set.
 * Uses authorization code flow with the custom button.
 */
(function () {
  async function handleCredentialResponse(response, cfg, api, showMessage) {
    const code = response && response.code;
    if (!code) {
      showMessage('Could not read Google authorization code.', true);
      return;
    }
    try {
      const res = await fetch(api.url(cfg.paths.authGoogle), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code }),
        credentials: 'omit',
      });
      let data = {};
      const ct = res.headers.get('content-type');
      if (ct && ct.includes('application/json')) {
        data = await res.json();
      } else {
        data = { detail: await res.text() };
      }
      if (!res.ok) {
        showMessage(`❌ ${api.errorMessage(data)}`, true);
        return;
      }
      api.storeSession(data);
      const email = (data.user && data.user.email) || '';

      const pending = localStorage.getItem(cfg.storagePendingOnboarding) === '1';
      const pendingFor = localStorage.getItem(cfg.storagePendingOnboardingEmail);
      let nextUrl = cfg.postAuthRedirect;
      if (pending && (!pendingFor || pendingFor === email)) {
        nextUrl = 'onboarding.html';
      } else if (data.access_token) {
        const om = await fetch(api.url(cfg.paths.onboardingMe), {
          headers: { Authorization: `Bearer ${data.access_token}` },
          credentials: 'omit',
        });
        if (om.ok) {
          const ob = await om.json();
          if (ob == null) {
            try {
              localStorage.setItem(cfg.storagePendingOnboarding, '1');
              if (email) localStorage.setItem(cfg.storagePendingOnboardingEmail, email);
            } catch (_) {}
            nextUrl = 'onboarding.html';
          }
        }
      }

      showMessage('Signed in with Google. Redirecting…', false);
      setTimeout(function () {
        window.location.href = nextUrl;
      }, 900);
    } catch (err) {
      console.error('Google auth error:', err);
      showMessage('Network error during Google Sign-In.', true);
    }
  }

  window.SkillPilotGoogleAuth = {
    /**
     * @param {(msg: string, isError?: boolean) => void} showMessage — same toast helper as login/signup
     */
    setup: function (showMessage) {
      const cfg = window.SkillPilotConfig;
      const api = window.SkillPilotApi;
      const btn = document.getElementById('googleSignIn');
      const hint = document.getElementById('googleSignInHint');
      if (!btn || !cfg || !api || typeof showMessage !== 'function') return;

      var clientId = (cfg.googleClientId || '').trim();
      if (!clientId) {
        btn.classList.add('google-sign-in-pending');
        btn.addEventListener('click', function () {
          showMessage('Google Sign-In will connect here once OAuth is configured.', false);
        });
        return;
      }

      if (hint) hint.style.display = 'none';

      var s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = function () {
        if (!window.google || !google.accounts || !google.accounts.oauth2) {
          showMessage('Google Sign-In script failed to load.', true);
          return;
        }
        
        const client = google.accounts.oauth2.initCodeClient({
          client_id: clientId,
          scope: 'email profile',
          ux_mode: 'popup',
          callback: function (resp) {
            handleCredentialResponse(resp, cfg, api, showMessage);
          }
        });
        
        btn.addEventListener('click', function() {
          client.requestCode();
        });
      };
      document.head.appendChild(s);
    },
  };
})();
