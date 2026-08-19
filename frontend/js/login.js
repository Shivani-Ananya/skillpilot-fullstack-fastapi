// ------------------------------------------------------------------
// 1. DOODLES GENERATION (dusty blue theme)
// ------------------------------------------------------------------
const doodleContainer = document.getElementById('doodlesContainer');
const doodleShapes = [
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3L2 9l10 6 10-6-10-6z"/><path d="M5 12v5c0 1.5 3 3 7 3s7-1.5 7-3v-5"/><path d="M5 12v3c0 1.5 3 3 7 3s7-1.5 7-3v-3"/></svg>`,
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M4 6h16v12H4z"/><path d="M8 6v12"/><path d="M12 6v12"/><path d="M16 6v12"/></svg>`,
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>`,
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="12" cy="12" r="2"/><path d="M12 6c-2.5 0-4.5 1-6 2.5S4 12 4 12c0 0 1 3 3 4.5s3.5 2.5 6 2.5 4.5-1 6-2.5 3-4.5 3-4.5-1-3-3-4.5S14.5 6 12 6z"/><path d="M12 18c2.5 0 4.5-1 6-2.5s3-4.5 3-4.5-1-3-3-4.5-3.5-2.5-6-2.5-4.5 1-6 2.5S3 9 3 12s1 3 3 4.5 3.5 2.5 6 2.5z"/></svg>`,
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>`,
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M3 9l3-3 3 3 3-3 3 3 3-3 3 3-3 3-3-3-3 3-3-3-3 3-3-3z"/><path d="M3 12v6h18v-6"/></svg>`
];
// Updated dusty blue doodle palette
const doodleColors = ['#1F3B4C', '#5B7C99', '#6C8DAA', '#C2D5E6'];
function generateDoodles() {
    for (let i = 0; i < 48; i++) {
        const shapeIndex = Math.floor(Math.random() * doodleShapes.length);
        const color = doodleColors[Math.floor(Math.random() * doodleColors.length)];
        const opacity = 0.1 + Math.random() * 0.2;
        const size = 24 + Math.random() * 64;
        const left = Math.random() * 100;
        const top = Math.random() * 100;
        const rotation = (Math.random() - 0.5) * 30;
        const floatClass = Math.random() > 0.65 ? 'float' : '';
        const delay = Math.random() * 12;
        const doodleDiv = document.createElement('div');
        doodleDiv.className = `doodle ${floatClass}`;
        doodleDiv.style.position = 'absolute';
        doodleDiv.style.left = `${left}%`;
        doodleDiv.style.top = `${top}%`;
        doodleDiv.style.width = `${size}px`;
        doodleDiv.style.height = `${size}px`;
        doodleDiv.style.color = color;
        doodleDiv.style.opacity = opacity;
        doodleDiv.style.transform = `rotate(${rotation}deg)`;
        doodleDiv.style.animationDelay = `${delay}s`;
        doodleDiv.innerHTML = doodleShapes[shapeIndex];
        doodleContainer.appendChild(doodleDiv);
    }
}
generateDoodles();

// ------------------------------------------------------------------
// 2. SLIDESHOW LOGIC (curated array)
// ------------------------------------------------------------------
const slides = [
    { url: "https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&q=80&w=800", caption: "📖 Deep work corner · morning notes" },
    { url: "https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&q=80&w=800", caption: "☕ Intentional study session · analog focus" },
    { url: "https://images.unsplash.com/photo-1516387938699-a93567ec168e?auto=format&fit=crop&q=80&w=800", caption: "🌿 Laptop & natural light · code & calm" },
    { url: "https://images.unsplash.com/photo-1488190211105-8b0e65b80b4e?auto=format&fit=crop&q=80&w=800", caption: "📚 Layered learning · desk ecosystem" },
    { url: "https://images.unsplash.com/photo-1501504905252-473c47e087f8?auto=format&fit=crop&q=80&w=800", caption: "✍️ Handwritten notes · slow productivity" }
];

let currentIndex = 0;
let autoInterval = null;
const slideshowImage = document.getElementById('slideshowImage');
const slideCaption = document.getElementById('slideCaption');
const dotsContainer = document.getElementById('dotsContainer');
const prevBtn = document.getElementById('prevSlideBtn');
const nextBtn = document.getElementById('nextSlideBtn');

function updateSlideshowUI() {
    if (!slideshowImage) return;
    slideshowImage.style.opacity = '0';
    setTimeout(() => {
        slideshowImage.src = slides[currentIndex].url;
        slideCaption.innerText = slides[currentIndex].caption;
        slideshowImage.style.opacity = '1';
    }, 150);
    const allDots = document.querySelectorAll('.dot');
    allDots.forEach((dot, idx) => {
        if (idx === currentIndex) dot.classList.add('active');
        else dot.classList.remove('active');
    });
}

function createDots() {
    dotsContainer.innerHTML = '';
    slides.forEach((_, idx) => {
        const dot = document.createElement('div');
        dot.classList.add('dot');
        if (idx === currentIndex) dot.classList.add('active');
        dot.addEventListener('click', () => {
            if (autoInterval) clearInterval(autoInterval);
            currentIndex = idx;
            updateSlideshowUI();
            startAutoSlide();
        });
        dotsContainer.appendChild(dot);
    });
}

function nextSlide() {
    if (autoInterval) clearInterval(autoInterval);
    currentIndex = (currentIndex + 1) % slides.length;
    updateSlideshowUI();
    startAutoSlide();
}

function prevSlide() {
    if (autoInterval) clearInterval(autoInterval);
    currentIndex = (currentIndex - 1 + slides.length) % slides.length;
    updateSlideshowUI();
    startAutoSlide();
}

function startAutoSlide() {
    if (autoInterval) clearInterval(autoInterval);
    autoInterval = setInterval(() => {
        currentIndex = (currentIndex + 1) % slides.length;
        updateSlideshowUI();
    }, 4800);
}

slideshowImage.style.transition = 'opacity 0.3s ease';
slideshowImage.style.opacity = '1';
slideshowImage.src = slides[0].url;
slideCaption.innerText = slides[0].caption;
createDots();
startAutoSlide();

if (prevBtn) prevBtn.addEventListener('click', prevSlide);
if (nextBtn) nextBtn.addEventListener('click', nextSlide);
const slideshowContainerElem = document.getElementById('slideshowContainer');
if (slideshowContainerElem) {
    slideshowContainerElem.addEventListener('mouseenter', () => {
        if (autoInterval) clearInterval(autoInterval);
    });
    slideshowContainerElem.addEventListener('mouseleave', () => {
        startAutoSlide();
    });
}

// ------------------------------------------------------------------
// 3. PASSWORD VISIBILITY TOGGLE
// ------------------------------------------------------------------
const passwordInput = document.getElementById('passwordInput');
const togglePasswordBtn = document.getElementById('togglePasswordBtn');

if (togglePasswordBtn && passwordInput) {
    togglePasswordBtn.addEventListener('click', function (e) {
        e.preventDefault();
        const type = passwordInput.getAttribute('type') === 'password' ? 'text' : 'password';
        passwordInput.setAttribute('type', type);
        this.textContent = type === 'password' ? '👁️' : '🙈';
        this.setAttribute('aria-label', type === 'password' ? 'Show password' : 'Hide password');
    });
}

// ------------------------------------------------------------------
// 4. TOAST MESSAGES with dusty blue tones
// ------------------------------------------------------------------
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

const loginForm = document.getElementById('loginForm');
const emailInput = document.getElementById('emailInput');
const forgotLink = document.getElementById('forgotPasswordTrigger');
const signupLink = document.getElementById('signupMockLink');
// ------------------------------------------------------------------
// 5. BACKEND: FastAPI (JSON) — expects PostgreSQL-backed auth on the server
// ------------------------------------------------------------------
const cfg = window.SkillPilotConfig;
const api = window.SkillPilotApi;
const LOGIN_API_URL = api.url(cfg.paths.login);

loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    // --- Client-side validation (preserved from original) ---
    if (!email) {
        showMessage('✨ Please enter your email address', true);
        return;
    }
    if (!email.includes('@') || !email.includes('.')) {
        showMessage('📧 Valid email required', true);
        return;
    }
    if (!password || password.length < 3) {
        showMessage('🔐 Password must be at least 3 characters', true);
        return;
    }

    // Get the submit button and show loading state
    const submitButton = loginForm.querySelector('button[type="submit"]');
    const originalButtonText = submitButton ? submitButton.innerText : 'Sign In';
    if (submitButton) {
        submitButton.disabled = true;
        submitButton.innerText = 'Logging in...';
    }

    try {
        // --- Backend authentication request ---
        const response = await fetch(LOGIN_API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email, password }),
            credentials: 'omit',
        });

        // Parse response data (assuming JSON; fallback to text if needed)
        let responseData;
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
            responseData = await response.json();
        } else {
            responseData = { message: await response.text() };
        }

        if (response.ok) {
            api.storeSession(responseData);
            showMessage(`🎉 Welcome back, ${email.split('@')[0]}! Checking your profile...`, false);

            // Check onboarding from server to decide redirect
            let nextUrl = cfg.postAuthRedirect;
            try {
                const token = responseData.access_token || responseData.token || localStorage.getItem('authToken');
                const onbRes = await fetch(api.url(cfg.paths.onboardingMe), {
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (onbRes.ok) {
                    const onbData = await onbRes.json();
                    if (!onbData || !onbData.domain) {
                        nextUrl = 'onboarding.html';
                    }
                } else {
                    nextUrl = 'onboarding.html';
                }
            } catch (_) { }

            setTimeout(() => {
                window.location.href = nextUrl;
            }, 1200);
        } else {
            const errorMsg = api.errorMessage(responseData);
            showMessage(`❌ ${errorMsg}`, true);

            // Re-enable the submit button on error
            if (submitButton) {
                submitButton.disabled = false;
                submitButton.innerText = originalButtonText;
            }
        }
    } catch (networkError) {
        // --- Network or unexpected error (CORS, offline, etc.) ---
        console.error('Login fetch error:', networkError);
        showMessage('🌐 Network error. Please check your connection and try again.', true);

        // Re-enable the submit button on network error
        if (submitButton) {
            submitButton.disabled = false;
            submitButton.innerText = originalButtonText;
        }
    }
});

// --- Forgot password & signup links (unchanged but functional) ---
forgotLink.addEventListener('click', async (e) => {
    e.preventDefault();
    const email = emailInput.value.trim();
    let errorSpan = document.getElementById('emailErrorMsg');
    
    if (!email) {
        if (errorSpan) {
            errorSpan.style.display = 'block';
        }
        return;
    }
    
    if (errorSpan) {
        errorSpan.style.display = 'none';
    }

    try {
        const response = await fetch(api.url('/auth/forgot-password/send-otp'), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email }),
        });

        let responseData;
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
            responseData = await response.json();
        } else {
            responseData = { message: await response.text() };
        }

        if (response.ok) {
            showMessage('✉️ OTP sent to your email');
            setTimeout(() => {
                window.location.href = `reset_pass.html?email=${encodeURIComponent(email)}`;
            }, 1000);
        } else {
            const errorMsg = api.errorMessage(responseData);
            if (response.status === 404) {
                showMessage('❌ Account not found. Please sign up.', true);
            } else {
                showMessage(`❌ ${errorMsg}`, true);
            }
        }
    } catch (networkError) {
        console.error('Forgot password fetch error:', networkError);
        showMessage('🌐 Network error. Please check your connection and try again.', true);
    }
});

signupLink.addEventListener('click', (e) => {
    e.preventDefault();
    const card = document.querySelector('.login-card');
    if (card) {
        card.style.boxShadow = '0 0 0 2px #6C8DAA, 0 20px 30px -12px rgba(0,0,0,0.1)';
        setTimeout(() => { card.style.boxShadow = ''; }, 400);
    }
    window.location.href = 'signup.html';
});

if (window.SkillPilotGoogleAuth && typeof window.SkillPilotGoogleAuth.setup === 'function') {
    window.SkillPilotGoogleAuth.setup(showMessage);
}