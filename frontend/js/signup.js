// signup.js
document.addEventListener('DOMContentLoaded', function() {
  // ---------- Doodle Background Generation ----------
  const doodleContainer = document.getElementById('doodlesContainer');
  const doodleShapes = [
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3L2 9l10 6 10-6-10-6z"/><path d="M5 12v5c0 1.5 3 3 7 3s7-1.5 7-3v-5"/><path d="M5 12v3c0 1.5 3 3 7 3s7-1.5 7-3v-3"/></svg>`,
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M4 6h16v12H4z"/><path d="M8 6v12"/><path d="M12 6v12"/><path d="M16 6v12"/></svg>`,
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>`,
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="12" cy="12" r="2"/><path d="M12 6c-2.5 0-4.5 1-6 2.5S4 12 4 12c0 0 1 3 3 4.5s3.5 2.5 6 2.5 4.5-1 6-2.5 3-4.5 3-4.5-1-3-3-4.5S14.5 6 12 6z"/></svg>`,
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>`,
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M3 9l3-3 3 3 3-3 3 3 3-3 3 3-3 3-3-3-3 3-3-3-3 3-3-3z"/><path d="M3 12v6h18v-6"/></svg>`,
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v0A2.5 2.5 0 0 1 14.5 2c.8 0 1.5.4 2 1a2.5 2.5 0 0 1 3.5 3.5c.6.5 1 1.2 1 2a2.5 2.5 0 0 1-2.5 2.5v0c.6 1 .9 2 .9 3 0 3.3-2.7 6-6 6s-6-2.7-6-6c0-1 .3-2 .9-3A2.5 2.5 0 0 1 5 7.5c0-.8.4-1.5 1-2A2.5 2.5 0 0 1 9.5 2z"/></svg>`
  ];
  const doodleColors = ['#1F3B4C', '#6C8DAA', '#5B7C99', '#C2D5E6', '#4A6E87', '#8FABB8'];

  function generateDoodles() {
    if (!doodleContainer) return;
    const doodleCount = 42;
    for (let i = 0; i < doodleCount; i++) {
      const shapeIndex = Math.floor(Math.random() * doodleShapes.length);
      const svgString = doodleShapes[shapeIndex];
      const color = doodleColors[Math.floor(Math.random() * doodleColors.length)];
      const opacity = 0.1 + Math.random() * 0.2;
      const size = 24 + Math.random() * 60;
      const left = Math.random() * 100;
      const top = Math.random() * 100;
      const rotation = (Math.random() - 0.5) * 30;
      const floatClass = Math.random() > 0.65 ? 'float' : '';
      const delay = Math.random() * 12;
      const doodleDiv = document.createElement('div');
      doodleDiv.className = `doodle ${floatClass}`;
      doodleDiv.style.cssText = `position:absolute; left:${left}%; top:${top}%; width:${size}px; height:${size}px; color:${color}; opacity:${opacity}; transform:rotate(${rotation}deg); animation-delay:${delay}s;`;
      doodleDiv.innerHTML = svgString;
      doodleContainer.appendChild(doodleDiv);
    }
  }
  generateDoodles();

  // ---------- Helper: Toast Message (consistent with login page) ----------
  function showMessage(message, isError = false) {
    const existingToast = document.querySelector('.custom-toast-msg');
    if (existingToast) existingToast.remove();
    const toast = document.createElement('div');
    toast.className = 'custom-toast-msg';
    toast.style.position = 'fixed';
    toast.style.bottom = '24px';
    toast.style.left = '50%';
    toast.style.transform = 'translateX(-50%)';
    toast.style.backgroundColor = isError ? '#1F3B4C' : '#6C8DAA';
    toast.style.color = '#FFFDFA';
    toast.style.padding = '10px 22px';
    toast.style.borderRadius = '60px';
    toast.style.fontSize = '0.8rem';
    toast.style.fontWeight = '500';
    toast.style.fontFamily = "'Inter', sans-serif";
    toast.style.backdropFilter = 'blur(12px)';
    toast.style.zIndex = '999';
    toast.style.boxShadow = '0 6px 14px rgba(0,0,0,0.1)';
    toast.innerText = message;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 400);
    }, 2800);
  }

  // ---------- Form Elements ----------
  const fullNameInput = document.getElementById('fullName');
  const emailInput = document.getElementById('email');
  const passwordInput = document.getElementById('password');
  const confirmInput = document.getElementById('confirmPassword');
  const nameError = document.getElementById('nameError');
  const emailError = document.getElementById('emailError');
  const passwordError = document.getElementById('passwordError');
  const confirmError = document.getElementById('confirmError');
  const strengthBars = document.querySelectorAll('.strength-bar');
  const strengthText = document.getElementById('strengthText');
  const profileForm = document.getElementById('profileForm');
  const loginRedirectLink = document.getElementById('loginRedirect');

  // OTP Modal Elements
  const otpModal = document.getElementById('otpModal');
  const otpEmailDisplay = document.getElementById('otpEmailDisplay');
  const otpInput = document.getElementById('otpInput');
  const otpError = document.getElementById('otpError');
  const verifyOtpBtn = document.getElementById('verifyOtpBtn');
  const cancelOtpBtn = document.getElementById('cancelOtpBtn');

  let currentSignupData = null;

  const cfg = window.SkillPilotConfig;
  const api = window.SkillPilotApi;
  const SIGNUP_API_URL = api.url(cfg.paths.register);

  // Helper: clear error message
  function clearError(errorSpan) {
    if (errorSpan) errorSpan.innerText = '';
  }

  // Password strength evaluation (0-3 scale)
  function evaluatePasswordStrength(password) {
    if (!password) return 0;
    let score = 0;
    if (password.length >= 6) score++;
    if (password.length >= 10) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    return Math.min(3, Math.floor(score / 1.5) + (password.length >= 8 ? 1 : 0));
  }

  function updateStrengthUI(password) {
    const strength = evaluatePasswordStrength(password);
    strengthBars.forEach((bar, idx) => {
      if (idx < strength) {
        bar.classList.add('active');
      } else {
        bar.classList.remove('active');
      }
    });
    if (strength === 0 || password === '') {
      strengthText.innerText = 'Weak';
      strengthText.style.color = '#c73a3a';
    } else if (strength === 1) {
      strengthText.innerText = 'Fair';
      strengthText.style.color = '#e67e22';
    } else if (strength === 2) {
      strengthText.innerText = 'Good';
      strengthText.style.color = '#2b7a4b';
    } else {
      strengthText.innerText = 'Strong';
      strengthText.style.color = '#2b7a4b';
    }
  }

  function validateConfirmPassword() {
    const password = passwordInput.value;
    const confirm = confirmInput.value;
    if (confirm && password !== confirm) {
      confirmError.innerText = 'Passwords do not match';
      return false;
    } else {
      confirmError.innerText = '';
      return true;
    }
  }

  function isValidEmail(email) {
    const re = /^[^\s@]+@([^\s@]+\.)+[^\s@]+$/;
    return re.test(email);
  }

  // Event listeners for real-time validation & strength
  if (passwordInput) {
    passwordInput.addEventListener('input', (e) => {
      updateStrengthUI(e.target.value);
      if (passwordError.innerText) clearError(passwordError);
      if (confirmInput.value) validateConfirmPassword();
    });
  }

  if (confirmInput) {
    confirmInput.addEventListener('input', () => {
      validateConfirmPassword();
    });
  }

  if (fullNameInput) {
    fullNameInput.addEventListener('input', () => {
      if (fullNameInput.value.trim().length >= 2) {
        clearError(nameError);
      }
    });
  }

  if (emailInput) {
    emailInput.addEventListener('input', () => {
      if (isValidEmail(emailInput.value)) {
        clearError(emailError);
      }
    });
  }

  // ---------- Form submission with backend integration ----------
  if (profileForm) {
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      let isValid = true;

      const fullName = fullNameInput.value.trim();
      if (!fullName) {
        nameError.innerText = 'Full name is required';
        isValid = false;
      } else if (fullName.length < 2) {
        nameError.innerText = 'Name must be at least 2 characters';
        isValid = false;
      } else {
        clearError(nameError);
      }

      const email = emailInput.value.trim();
      if (!email) {
        emailError.innerText = 'Email address is required';
        isValid = false;
      } else if (!isValidEmail(email)) {
        emailError.innerText = 'Enter a valid email address';
        isValid = false;
      } else {
        clearError(emailError);
      }

      const password = passwordInput.value;
      if (!password) {
        passwordError.innerText = 'Password is required';
        isValid = false;
      } else if (password.length < 6) {
        passwordError.innerText = 'Password must be at least 6 characters';
        isValid = false;
      } else {
        const strength = evaluatePasswordStrength(password);
        if (strength < 1) {
          passwordError.innerText = 'Password is too weak. Use letters, numbers, or symbols.';
          isValid = false;
        } else {
          clearError(passwordError);
        }
      }

      const confirm = confirmInput.value;
      if (!confirm) {
        confirmError.innerText = 'Please confirm your password';
        isValid = false;
      } else if (password !== confirm) {
        confirmError.innerText = 'Passwords do not match';
        isValid = false;
      } else {
        clearError(confirmError);
      }

      if (!isValid) return;

      // Get submit button and show loading state
      const submitButton = profileForm.querySelector('button[type="submit"]');
      const originalButtonText = submitButton ? submitButton.innerText : 'Create Account';
      if (submitButton) {
        submitButton.disabled = true;
        submitButton.innerText = 'Creating account...';
      }

      try {
        // --- Send registration request to backend ---
        const SEND_OTP_URL = SIGNUP_API_URL.replace('/register', '/send-verification-otp');
        const response = await fetch(SEND_OTP_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ email }),
          credentials: 'omit',
        });

        let responseData;
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
          responseData = await response.json();
        } else {
          responseData = { message: await response.text() };
        }

        if (response.ok) {
          currentSignupData = { fullName, email, password };
          if (otpEmailDisplay) otpEmailDisplay.innerText = email;
          if (otpInput) otpInput.value = '';
          if (otpError) otpError.innerText = '';
          if (otpModal) otpModal.style.display = 'flex';
          
          if (submitButton) {
            submitButton.disabled = false;
            submitButton.innerText = originalButtonText;
          }
        } else {
          const errorMsg = api.errorMessage(responseData);
          showMessage(`❌ ${errorMsg}`, true);
          if (submitButton) {
            submitButton.disabled = false;
            submitButton.innerText = originalButtonText;
          }
        }
      } catch (networkError) {
        console.error('Signup fetch error:', networkError);
        showMessage('🌐 Network error. Please check your connection and try again.', true);
        if (submitButton) {
          submitButton.disabled = false;
          submitButton.innerText = originalButtonText;
        }
      }
    });
  }

  if (window.SkillPilotGoogleAuth && typeof window.SkillPilotGoogleAuth.setup === 'function') {
    window.SkillPilotGoogleAuth.setup(showMessage);
  }

  if (loginRedirectLink) {
    loginRedirectLink.addEventListener('click', (e) => {
      e.preventDefault();
      window.location.href = 'login.html';
    });
  }

  // OTP Handlers
  if (cancelOtpBtn) {
    cancelOtpBtn.addEventListener('click', () => {
      if (otpModal) otpModal.style.display = 'none';
      currentSignupData = null;
    });
  }

  if (verifyOtpBtn) {
    verifyOtpBtn.addEventListener('click', async () => {
      const otp = otpInput ? otpInput.value.trim() : '';
      if (!otp || otp.length !== 6) {
        if (otpError) otpError.innerText = 'Please enter a valid 6-digit code';
        return;
      }
      
      verifyOtpBtn.disabled = true;
      verifyOtpBtn.innerText = 'Verifying...';
      if (otpError) otpError.innerText = '';

      try {
        const VERIFY_OTP_URL = SIGNUP_API_URL.replace('/register', '/verify-otp');
        const response = await fetch(VERIFY_OTP_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            full_name: currentSignupData.fullName,
            email: currentSignupData.email,
            password: currentSignupData.password,
            otp: otp
          }),
        });

        let responseData;
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
          responseData = await response.json();
        } else {
          responseData = { message: await response.text() };
        }

        if (response.ok) {
          if (otpModal) otpModal.style.display = 'none';
          api.storeSession(responseData);
          try {
            localStorage.setItem(cfg.storagePendingOnboarding, '1');
            localStorage.setItem(cfg.storagePendingOnboardingEmail, currentSignupData.email);
          } catch (_) {}
          showMessage(`🎉 Welcome! Let's personalize your path.`, false);
          if (profileForm) profileForm.reset();
          updateStrengthUI('');
          document.querySelectorAll('.error-message').forEach(el => el.innerText = '');
          setTimeout(() => {
            window.location.href = cfg.postSignupRedirect;
          }, 1200);
        } else {
          if (otpError) otpError.innerText = api.errorMessage(responseData);
          verifyOtpBtn.disabled = false;
          verifyOtpBtn.innerText = 'Verify Account';
        }
      } catch (err) {
        console.error('Verify error:', err);
        if (otpError) otpError.innerText = 'Network error. Please try again.';
        verifyOtpBtn.disabled = false;
        verifyOtpBtn.innerText = 'Verify Account';
      }
    });
  }

  updateStrengthUI('');
});