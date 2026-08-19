// Onboarding — opens after signup (session from register) or when login finds pending onboarding
document.addEventListener('DOMContentLoaded', function() {
  const cfg = window.SkillPilotConfig;
  const api = window.SkillPilotApi;
  const authToken = localStorage.getItem('authToken');
  if (!cfg || !api || !authToken) {
    window.location.replace('login.html');
    return;
  }

  // ------------------------------ Toast Message (consistent with login/signup)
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

  // Helper: update slider fill percentage (dusty blue accent: #6C8DAA)
  function updateSliderFill(sliderElem) {
    if (!sliderElem) return;
    const min = parseFloat(sliderElem.min) || 0;
    const max = parseFloat(sliderElem.max) || 100;
    const val = parseFloat(sliderElem.value);
    const percent = ((val - min) / (max - min)) * 100;
    sliderElem.style.setProperty('--fill-percent', `${percent}%`);
    if (sliderElem.classList.contains('timeline-slider')) {
      sliderElem.style.setProperty('--track-fill', '#6C8DAA');
    }
    if (sliderElem.classList.contains('rhythm-slider')) {
      sliderElem.style.setProperty('--rhythm-fill', '#6C8DAA');
    }
  }

  function applyAllSlidersFill() {
    document.querySelectorAll('.timeline-slider, .rhythm-slider').forEach(slider => {
      updateSliderFill(slider);
      slider.removeEventListener('input', slider._inputHandler);
      const handler = function() { updateSliderFill(this); };
      slider._inputHandler = handler;
      slider.addEventListener('input', handler);
    });
  }

  // ------------------------------
  // 1. DOODLES BACKGROUND (identical to login.js)
  // ------------------------------
  const doodleContainer = document.getElementById('doodlesContainer');
  if (doodleContainer) {
    doodleContainer.innerHTML = '';

    const doodleShapes = [
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3L2 9l10 6 10-6-10-6z"/><path d="M5 12v5c0 1.5 3 3 7 3s7-1.5 7-3v-5"/><path d="M5 12v3c0 1.5 3 3 7 3s7-1.5 7-3v-3"/></svg>`,
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M4 6h16v12H4z"/><path d="M8 6v12"/><path d="M12 6v12"/><path d="M16 6v12"/></svg>`,
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>`,
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="12" cy="12" r="2"/><path d="M12 6c-2.5 0-4.5 1-6 2.5S4 12 4 12c0 0 1 3 3 4.5s3.5 2.5 6 2.5 4.5-1 6-2.5 3-4.5 3-4.5-1-3-3-4.5S14.5 6 12 6z"/><path d="M12 18c2.5 0 4.5-1 6-2.5s3-4.5 3-4.5-1-3-3-4.5-3.5-2.5-6-2.5-4.5 1-6 2.5S3 9 3 12s1 3 3 4.5 3.5 2.5 6 2.5z"/></svg>`,
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>`,
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M3 9l3-3 3 3 3-3 3 3 3-3 3 3-3 3-3-3-3 3-3-3-3 3-3-3z"/><path d="M3 12v6h18v-6"/></svg>`
    ];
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
        doodleDiv.style.cssText = `
          position: absolute;
          left: ${left}%;
          top: ${top}%;
          width: ${size}px;
          height: ${size}px;
          color: ${color};
          opacity: ${opacity};
          transform: rotate(${rotation}deg);
          animation-delay: ${delay}s;
          pointer-events: none;
          user-select: none;
        `;
        doodleDiv.innerHTML = doodleShapes[shapeIndex];
        doodleContainer.appendChild(doodleDiv);
      }
    }
    generateDoodles();
  }

  // ------------------------------
  // 2. Onboarding State (16 domains)
  // ------------------------------
  let onboardingData = {
    domain: null,
    skillLevel: null,
    durationMonths: 6,
    goal: 'Placement',
    preferredStudyMethod: 'mixed',
    hoursPerDay: 2.0,
    daysPerWeek: 5,
    constraint: null,
  };
  let currentStep = 0;
  const stepsMeta = [
    { title: "Domain", subtitle: "Choose specialization" },
    { title: "Skill Level", subtitle: "Assess experience" },
    { title: "Time & Goal", subtitle: "Set duration & ambition" },
    { title: "Daily Rhythm", subtitle: "Your weekly commitment" }
  ];
  
  const stepContentDiv = document.getElementById('stepContent');
  const stepMainTitle = document.getElementById('stepMainTitle');
  const stepSubText = document.getElementById('stepSubText');
  const backBtn = document.getElementById('backBtn');
  const nextBtn = document.getElementById('nextBtn');
  const topStepsContainer = document.getElementById('topStepsContainer');

  const welcomeEl = document.getElementById('onboardingWelcome');
  if (welcomeEl) {
    try {
      const raw = localStorage.getItem('user');
      const u = raw ? JSON.parse(raw) : {};
      if (u.full_name) {
        welcomeEl.textContent = `Hi, ${u.full_name} — you’re signed in. A few quick steps to shape your path.`;
      } else if (u.email) {
        welcomeEl.textContent = `You’re signed in. Let’s personalize SkillPilot for you.`;
      }
    } catch (_) {}
  }

  function renderTopSteps() {
    if (!topStepsContainer) return;
    let html = '';
    for (let i = 0; i < stepsMeta.length; i++) {
      const isActive = (i === currentStep);
      const isCompleted = (i < currentStep);
      const stepNum = i+1;
      html += `
        <div class="step-tab ${isActive ? 'active' : ''}" data-stepidx="${i}">
          <div class="step-number" style="${isCompleted ? 'background: #4A6E87; color: #FFFDFA; border-color: #6C8DAA;' : ''}">${stepNum}</div>
          <div class="step-info">
            <small>STEP ${stepNum}</small>
            <div>${stepsMeta[i].title}</div>
          </div>
        </div>
      `;
      if (i < stepsMeta.length-1) {
        const connectorActive = (i < currentStep) ? 'active-connector' : '';
        html += `<div class="step-connector ${connectorActive}"></div>`;
      }
    }
    topStepsContainer.innerHTML = html;
    document.querySelectorAll('.step-tab').forEach((tab) => {
      tab.addEventListener('click', (e) => {
        const idx = parseInt(tab.getAttribute('data-stepidx'));
        if (!isNaN(idx) && idx <= currentStep && idx !== currentStep) {
          currentStep = idx;
          renderStep();
          triggerGlow(document.querySelector('.main-card'));
        }
      });
    });
  }
  
  function triggerGlow(element) {
    if (!element) return;
    element.classList.add('glow-pulse');
    setTimeout(() => element.classList.remove('glow-pulse'), 400);
  }
  
  function computeTotalHours() {
    let weekly = (onboardingData.hoursPerDay || 2) * (onboardingData.daysPerWeek || 5);
    if (weekly === 0) weekly = 10;
    const weeks = onboardingData.durationMonths * 4.33;
    return Math.floor(weeks * weekly);
  }
  
  let domainsList = [];
  
  function renderDomain() {
    if (!stepContentDiv) return;
    if (!domainsList || domainsList.length === 0) {
       stepContentDiv.innerHTML = `<div style="text-align: center; color: #5B7C99; margin-top: 2rem;">Loading courses...</div>`;
       return;
    }
    let html = `<div class="card-grid">`;
    domainsList.forEach(domain => {
      // Use domain.id as the underlying value
      const selected = (onboardingData.domain === domain.id);
      const iconClass = domain.iconSvg ? 'domain-icon domain-icon--svg' : 'domain-icon';
      const iconInner = domain.iconSvg ? domain.iconSvg : (domain.icon || "📚");
      
      let styleAttr = domain.color ? `style="--card-accent: ${domain.color};"` : '';
      
      html += `
        <div class="option-card ${selected ? 'selected' : ''}" data-domain="${domain.id.replace(/"/g, '&quot;')}" ${styleAttr}>
          <div class="${iconClass}">${iconInner}</div>
          <div class="domain-name">${domain.name}</div>
          <div class="domain-desc">${domain.desc}</div>
        </div>
      `;
    });
    html += `</div>`;
    stepContentDiv.innerHTML = html;
    document.querySelectorAll('.option-card[data-domain]').forEach(card => {
      card.addEventListener('click', () => {
        onboardingData.domain = card.getAttribute('data-domain');
        renderDomain();
        triggerGlow(stepContentDiv);
      });
    });
  }
  
  function renderSkillLevel() {
    if (!stepContentDiv) return;
    const levels = [
      { label: 'Beginner', desc: 'Just getting started', fill: 25 },
      { label: 'Intermediate', desc: 'Some experience', fill: 58 },
      { label: 'Advanced', desc: 'Confident & building projects', fill: 85 }
    ];
    let html = `<div class="card-grid">`;
    levels.forEach(lvl => {
      const selected = (onboardingData.skillLevel === lvl.label);
      html += `
        <div class="option-card skill-card ${selected ? 'selected' : ''}" data-skill="${lvl.label}">
          <div class="skill-label">${lvl.label}</div>
          <div class="skill-desc">${lvl.desc}</div>
          <div class="progress-bar-skill"><div class="progress-fill-skill" style="width:${lvl.fill}%;"></div></div>
        </div>
      `;
    });
    html += `</div>`;
    stepContentDiv.innerHTML = html;
    document.querySelectorAll('.option-card[data-skill]').forEach(card => {
      card.addEventListener('click', () => {
        onboardingData.skillLevel = card.getAttribute('data-skill');
        renderSkillLevel();
        triggerGlow(stepContentDiv);
      });
    });
  }
  
  // UPDATED: precise slider marks for months (1-12 linear)
function renderTimeGoal() {
  if (!stepContentDiv) return;
  const goals = ['Placement', 'Internship', 'Skill Development'];
  const studyMethods = [
    { id: 'articles', label: 'Articles' },
    { id: 'videos', label: 'Videos' },
    { id: 'hands_on_practice', label: 'Hands-on practice' },
    { id: 'mixed', label: 'Mixed' },
  ];
  
  // Helper: get position for month marks (1-12 linear)
  const getMonthMarkPosition = (month) => ((month - 1) / 11) * 100;
  const monthMarks = [
    { value: 1, label: '1 mo' },
    { value: 3, label: '3 mo' },
    { value: 6, label: '6 mo' },
    { value: 9, label: '9 mo' },
    { value: 12, label: '12 mo' }
  ];
  
  const totalHours = computeTotalHours();
  
  let html = `
    <div class="timeline-container">
      <div class="timeline-label">
        <span>Study timeline</span>
        <span class="timeline-value" id="timelineValueDisplay">${onboardingData.durationMonths} month${onboardingData.durationMonths !== 1 ? 's' : ''}</span>
      </div>
      <div class="slider-wrapper" style="position: relative; margin: 1rem 0 0.5rem;">
        <input type="range" id="durationSlider" class="timeline-slider" min="1" max="12" step="1" value="${onboardingData.durationMonths}">
        <div class="slider-marks-custom" style="position: relative; width: 100%; height: 20px; margin-top: 8px;">
          ${monthMarks.map(mark => `
            <span style="position: absolute; left: ${getMonthMarkPosition(mark.value)}%; transform: translateX(-50%); font-size: 0.7rem; color: #5B7C99; white-space: nowrap;">
              ${mark.label}
            </span>
          `).join('')}
        </div>
      </div>
    </div>
    
    <div style="margin-top: 0.5rem;">
      <div style="font-weight:600; margin-bottom: 0.8rem; color:#1F3B4C;">Select your primary goal</div>
      <div class="goal-buttons-grid" id="goalButtonsGrid">
        ${goals.map(g => `<div class="goal-btn ${onboardingData.goal === g ? 'active-goal' : ''}" data-goal="${g}">${g}</div>`).join('')}
      </div>
    </div>

    <div class="study-method-section">
      <div class="section-label">Preferred study method</div>
      <div class="goal-buttons-grid study-method-grid" id="studyMethodGrid">
        ${studyMethods.map(sm => `<div class="goal-btn study-method-btn ${onboardingData.preferredStudyMethod === sm.id ? 'active-goal' : ''}" data-study-method="${sm.id}">${sm.label}</div>`).join('')}
      </div>
    </div>
    
    <div class="info-card" id="totalHoursInfo">
      Estimated total study time: <strong>${totalHours}</strong> hours
      <span style="display: block; font-size:0.75rem; margin-top:6px; opacity:0.8;">Based on your future daily commitment</span>
    </div>
  `;
  stepContentDiv.innerHTML = html;
  
  // Get slider element
  const slider = document.getElementById('durationSlider');
  const timelineValueSpan = document.getElementById('timelineValueDisplay');
  const totalHoursInfo = document.getElementById('totalHoursInfo');
  
  // Function to update UI dynamically (smooth, no re-render)
  function updateTimelineUI(value) {
    onboardingData.durationMonths = value;
    if (timelineValueSpan) {
      timelineValueSpan.innerText = `${value} month${value !== 1 ? 's' : ''}`;
    }
    // Update slider fill (visual)
    if (slider) updateSliderFill(slider);
    // Update total hours info
    const newTotal = computeTotalHours();
    if (totalHoursInfo) {
      totalHoursInfo.innerHTML = `
        Estimated total study time: <strong>${newTotal}</strong> hours
        <span style="display: block; font-size:0.75rem; margin-top:6px; opacity:0.8;">Based on your future daily commitment</span>
      `;
    }
    triggerGlow(stepContentDiv);
  }
  
  if (slider) {
    // Remove any existing listeners to avoid duplicates
    const newSlider = slider.cloneNode(true);
    slider.parentNode.replaceChild(newSlider, slider);
    const finalSlider = document.getElementById('durationSlider');
    
    finalSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value);
      updateTimelineUI(val);
    });
  }
  
  // Goals buttons (re-attach events)
  document.querySelectorAll('#goalButtonsGrid .goal-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      onboardingData.goal = btn.getAttribute('data-goal');
      document.querySelectorAll('#goalButtonsGrid .goal-btn').forEach(b => b.classList.remove('active-goal'));
      btn.classList.add('active-goal');
      triggerGlow(stepContentDiv);
    });
  });

  document.querySelectorAll('#studyMethodGrid .study-method-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-study-method');
      onboardingData.preferredStudyMethod = id;
      document.querySelectorAll('#studyMethodGrid .study-method-btn').forEach(b => b.classList.remove('active-goal'));
      btn.classList.add('active-goal');
      triggerGlow(stepContentDiv);
    });
  });
  
  // Initial fill update
  if (slider) updateSliderFill(slider);
}
  
  // UPDATED: precise slider marks for hours (0.5-8 step 0.5) and days (1-7)
  function renderDaily() {
    if (!stepContentDiv) return;
    const constraintsList = ['Exam soon', 'Free sem']; // Updated constraints
    
    // Calculate precise positions for hours marks (0.5, 2, 4, 6, 8)
    const hoursMin = 0.5;
    const hoursMax = 8;
    const hoursRange = hoursMax - hoursMin;
    
    const getHoursMarkPosition = (value) => {
      return ((value - hoursMin) / hoursRange) * 100;
    };
    
    const hoursMarks = [0.5, 2, 4, 6, 8];
    
    // Days marks (1-7 linear)
    const daysMin = 1;
    const daysMax = 7;
    const daysRange = daysMax - daysMin;
    
    const getDaysMarkPosition = (value) => {
      return ((value - daysMin) / daysRange) * 100;
    };
    
    const daysMarks = [1, 2, 3, 4, 5, 6, 7];
    
    let html = `
      <div class="rhythm-timeline-card">
        <div class="rhythm-header">
          <span>📅 Hours per day</span>
          <span class="rhythm-value" id="hoursValueDisplay">${onboardingData.hoursPerDay.toFixed(1)} hrs</span>
        </div>
        <div class="slider-wrapper" style="position: relative; margin: 0.5rem 0 0.3rem;">
          <input type="range" id="hoursSlider" class="rhythm-slider" min="0.5" max="8" step="0.5" value="${onboardingData.hoursPerDay}">
          <div class="slider-marks-custom" style="position: relative; width: 100%; height: 20px; margin-top: 8px;">
            ${hoursMarks.map(mark => `
              <span style="position: absolute; left: ${getHoursMarkPosition(mark)}%; transform: translateX(-50%); font-size: 0.7rem; color: #5B7C99; white-space: nowrap;">
                ${mark}
              </span>
            `).join('')}
          </div>
        </div>
      </div>
      
      <div class="rhythm-timeline-card">
        <div class="rhythm-header">
          <span>🗓️ Days per week</span>
          <span class="rhythm-value" id="daysValueDisplay">${onboardingData.daysPerWeek} days</span>
        </div>
        <div class="slider-wrapper" style="position: relative; margin: 0.5rem 0 0.3rem;">
          <input type="range" id="daysSlider" class="rhythm-slider" min="1" max="7" step="1" value="${onboardingData.daysPerWeek}">
          <div class="slider-marks-custom" style="position: relative; width: 100%; height: 20px; margin-top: 8px;">
            ${daysMarks.map(mark => `
              <span style="position: absolute; left: ${getDaysMarkPosition(mark)}%; transform: translateX(-50%); font-size: 0.7rem; color: #5B7C99; white-space: nowrap;">
                ${mark}
              </span>
            `).join('')}
          </div>
        </div>
      </div>
      
      <div style="margin-top:0.5rem; font-weight:600; color:#1F3B4C;">Constraints (optional — pick one)</div>
      <div class="chip-group chip-group-single" id="constraintsChips" role="radiogroup" aria-label="Schedule constraints">
        ${constraintsList.map(c => `<div class="chip ${onboardingData.constraint === c ? 'active-chip' : ''}" data-const="${c}" role="radio" aria-checked="${onboardingData.constraint === c}">${c}</div>`).join('')}
      </div>
      <div class="info-card" style="margin-top:0.8rem;" id="weeklyInfoCard">
        Your weekly load: <strong>${(onboardingData.hoursPerDay * onboardingData.daysPerWeek).toFixed(1)} hours/week</strong>
      </div>
    `;
    stepContentDiv.innerHTML = html;
    
    const hoursSlider = document.getElementById('hoursSlider');
    const daysSlider = document.getElementById('daysSlider');
    const hoursDisplay = document.getElementById('hoursValueDisplay');
    const daysDisplay = document.getElementById('daysValueDisplay');
    const weeklyCard = document.getElementById('weeklyInfoCard');
    
    function updateWeeklyDisplay() {
      const weeklyTotal = (onboardingData.hoursPerDay * onboardingData.daysPerWeek).toFixed(1);
      if (weeklyCard) weeklyCard.innerHTML = `Your weekly load: <strong>${weeklyTotal} hours/week</strong>`;
      if (hoursDisplay) hoursDisplay.innerText = `${onboardingData.hoursPerDay.toFixed(1)} hrs`;
      if (daysDisplay) daysDisplay.innerText = `${onboardingData.daysPerWeek} days`;
    }
    
    function syncFromSliders() {
      if (hoursSlider) onboardingData.hoursPerDay = parseFloat(hoursSlider.value);
      if (daysSlider) onboardingData.daysPerWeek = parseInt(daysSlider.value);
      updateWeeklyDisplay();
      if (hoursSlider) updateSliderFill(hoursSlider);
      if (daysSlider) updateSliderFill(daysSlider);
    }
    
    if (hoursSlider) {
      hoursSlider.addEventListener('input', () => { syncFromSliders(); triggerGlow(stepContentDiv); });
    }
    if (daysSlider) {
      daysSlider.addEventListener('input', () => { syncFromSliders(); triggerGlow(stepContentDiv); });
    }
    
    document.querySelectorAll('#constraintsChips .chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const constr = chip.getAttribute('data-const');
        onboardingData.constraint = onboardingData.constraint === constr ? null : constr;
        renderDaily();
        triggerGlow(stepContentDiv);
      });
    });
    
    if (hoursSlider) updateSliderFill(hoursSlider);
    if (daysSlider) updateSliderFill(daysSlider);
  }
  
  function renderStep() {
    if (!stepMainTitle || !stepSubText) return;
    stepMainTitle.innerText = stepsMeta[currentStep].title;
    stepSubText.innerText = stepsMeta[currentStep].subtitle;
    if (stepContentDiv) {
      stepContentDiv.classList.remove('fade-in');
      void stepContentDiv.offsetWidth;
      stepContentDiv.classList.add('fade-in');
    }
    
    if (currentStep === 0) renderDomain();
    else if (currentStep === 1) renderSkillLevel();
    else if (currentStep === 2) renderTimeGoal();
    else if (currentStep === 3) renderDaily();
    
    setTimeout(() => { applyAllSlidersFill(); }, 10);
    renderTopSteps();
    if (nextBtn) {
      nextBtn.innerText = currentStep === stepsMeta.length - 1 ? 'Finish setup →' : 'Continue →';
    }
  }
  
  function validateCurrentStep() {
    if (currentStep === 0 && !onboardingData.domain) return false;
    if (currentStep === 1 && !onboardingData.skillLevel) return false;
    return true;
  }
  
  // Flag to prevent double submission
  let isSubmitting = false;

  async function submitOnboardingData() {
    if (isSubmitting) return;
    isSubmitting = true;

    const originalBtnText = nextBtn ? nextBtn.innerText : 'Finish setup →';
    if (nextBtn) {
      nextBtn.disabled = true;
      nextBtn.innerText = 'Saving…';
    }

    const payload = {
      domain: onboardingData.domain,
      skill_level: onboardingData.skillLevel,
      duration_months: onboardingData.durationMonths,
      goal: onboardingData.goal,
      preferred_study_method: onboardingData.preferredStudyMethod || 'mixed',
      hours_per_day: onboardingData.hoursPerDay,
      days_per_week: onboardingData.daysPerWeek,
      constraints: onboardingData.constraint ? [onboardingData.constraint] : [],
    };

    try {
      const response = await fetch(api.url(cfg.paths.onboardingMe), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });
      let responseData;
      const contentType = response.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        responseData = await response.json();
      } else {
        responseData = { message: await response.text() };
      }

      if (!response.ok) {
        showMessage(`❌ ${api.errorMessage(responseData)}`, true);
        isSubmitting = false;
        if (nextBtn) {
          nextBtn.disabled = false;
          nextBtn.innerText = originalBtnText;
        }
        return;
      }

      try {
        localStorage.setItem(cfg.storageOnboardingPrefs, JSON.stringify(onboardingData));
        if (onboardingData.domain) {
          localStorage.setItem(cfg.storageDomain || 'skillPilotDomain', onboardingData.domain);
        }
        localStorage.removeItem(cfg.storagePendingOnboarding);
        localStorage.removeItem(cfg.storagePendingOnboardingEmail);
        localStorage.setItem(cfg.storageOnboardingComplete, '1');
      } catch (_) {}

      showMessage(`✨ You’re all set. Opening your dashboard…`, false);
      setTimeout(() => {
        window.location.href = cfg.postOnboardingRedirect;
      }, 1200);
    } catch (err) {
      console.error('Onboarding save error:', err);
      showMessage('Could not reach the server. Check your connection and try again.', true);
      isSubmitting = false;
      if (nextBtn) {
        nextBtn.disabled = false;
        nextBtn.innerText = originalBtnText;
      }
    }
  }
  
  function nextStep() {
    if (!validateCurrentStep()) {
      if (currentStep === 0 || currentStep === 1) {
        const cards = document.querySelectorAll('.option-card');
        if (cards.length) cards[0].style.animation = 'glowFlash 0.4s';
        setTimeout(() => { if(cards[0]) cards[0].style.animation = ''; }, 400);
      }
      return;
    }
    if (currentStep < stepsMeta.length - 1) {
      currentStep++;
      renderStep();
      triggerGlow(document.querySelector('.main-card'));
    } else {
      // Final step: submit data to backend instead of alert
      submitOnboardingData();
    }
  }
  
  function prevStep() {
    if (currentStep > 0) {
      currentStep--;
      renderStep();
      triggerGlow(document.querySelector('.main-card'));
    }
  }
  
  if (backBtn) backBtn.addEventListener('click', prevStep);
  if (nextBtn) nextBtn.addEventListener('click', nextStep);

  (async function hydrateFromServer() {
    try {
      // Fetch dynamic domains from the backend
      const d_res = await fetch(api.url(cfg.paths.domains), {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (d_res.ok) {
        domainsList = await d_res.json();
      }
    } catch (_) {}

    try {
      const r = await fetch(api.url(cfg.paths.onboardingMe), {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (r.ok) {
        const data = await r.json();
        if (data && typeof data === 'object') {
          if (data.domain != null) {
            const legacyDomainMap = {
              'Artificial Intelligence': 'AI & ML',
              'Machine Learning': 'AI & ML',
            };
            onboardingData.domain = legacyDomainMap[data.domain] || data.domain;
          }
          if (data.skill_level != null) onboardingData.skillLevel = data.skill_level;
          if (typeof data.duration_months === 'number') onboardingData.durationMonths = data.duration_months;
          if (data.goal != null) onboardingData.goal = data.goal;
          if (data.preferred_study_method != null) {
            onboardingData.preferredStudyMethod = data.preferred_study_method;
          }
          if (typeof data.hours_per_day === 'number') onboardingData.hoursPerDay = data.hours_per_day;
          if (typeof data.days_per_week === 'number') onboardingData.daysPerWeek = data.days_per_week;
          if (Array.isArray(data.constraints) && data.constraints.length) {
            onboardingData.constraint = data.constraints[0];
          } else if (Array.isArray(data.constraints)) {
            onboardingData.constraint = null;
          }
        }
      }
    } catch (_) {}
    renderStep();
  })();
});