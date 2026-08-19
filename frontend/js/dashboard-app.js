/**
 * SkillPilot dashboard — data from /api/* dynamic routes + /api/v1/* tasks & dashboard state.
 */
(function () {
  let tasks = [];
  let activeExpandedTaskId = null;
  let currentCloneElement = null;
  let dashProfile = null;
  let dashState = {
    streak_days: 0,
    consistency_score: 0,
    focus_time_minutes: 0,
  };

  const cfg = window.SkillPilotConfig;
  const api = window.SkillPilotApi;
  const TASKS_STORAGE_KEY = 'skillPilotDashboardTasks';

  function apiUrl(path) {
    if (!api || typeof api.url !== 'function') return path;
    return api.url(path);
  }

  async function fetchJson(path, options = {}) {
    const headers = getAuthHeaders();
    if (!headers) return null;
    try {
      const response = await fetch(apiUrl(path), {
        ...options,
        headers: {
          ...headers,
          ...(options.headers || {}),
        },
      });
      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem('authToken');
        localStorage.removeItem('access_token');
        window.location.href = 'login.html';
        return null;
      }
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Request failed with ${response.status}`);
      }
      return response.headers.get('content-type')?.includes('application/json') ? response.json() : response.text();
    } catch (err) {
      console.warn('Dashboard request failed:', err);
      return null;
    }
  }

  function escapeHtml(s) {
    if (s == null) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function greetingPhrase() {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  function getAuthHeaders() {
    const token = localStorage.getItem('authToken');
    if (!token) {
      window.location.href = 'login.html';
      return null;
    }
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  }

  function normalizeTask(row) {
    if (!row || typeof row !== 'object') return row;
    const completed =
      row.completed === true ||
      String(row.status || '').toLowerCase() === 'completed';
    return {
      ...row,
      completed,
      progress_spent: row.progress_spent || 0,
      time_estimate: row.time_estimate || 30,
    };
  }

  function isTaskCompleted(task) {
    return (
      task &&
      (task.completed === true ||
        String(task.status || '').toLowerCase() === 'completed')
    );
  }

  function getTasksStorageKey() {
    const uid =
      (dashProfile && dashProfile.id) ||
      localStorage.getItem((cfg && cfg.storageUserId) || 'skillPilotUserId') ||
      'anonymous';
    return `${TASKS_STORAGE_KEY}:${uid}`;
  }

  function persistTasks(taskList) {
    try {
      localStorage.setItem(getTasksStorageKey(), JSON.stringify(taskList || []));
    } catch (_) {}
  }

  function loadPersistedTasks() {
    try {
      const raw = localStorage.getItem(getTasksStorageKey());
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(normalizeTask) : [];
    } catch (_) {
      return [];
    }
  }

  function updatePlanTitle() {
    const titleEl = document.getElementById('todayPlanTitle');
    if (!titleEl) return;
    if (tasks.length > 0) {
      titleEl.innerHTML = `<i class="fas fa-list-check"></i> Today's plan · ${escapeHtml(tasks[0].topic || '')}`;
    } else {
      titleEl.innerHTML =
        '<i class="fas fa-list-check"></i> Today\'s plan · nothing scheduled';
    }
  }

  function setTasks(nextTasks, options) {
    const opts = options || {};
    tasks = (Array.isArray(nextTasks) ? nextTasks : []).map(normalizeTask);
    renderHumanRoadmap();
    updatePlanTitle();
    updateDashboardUI();
    renderTaskList();
    if (opts.persist !== false) persistTasks(tasks);
  }

  function computeMetrics() {
    const totalTasks = tasks.length;
    const completedTasks = tasks.filter(
      (t) => String(t.status || '').toLowerCase() === 'completed',
    ).length;
    const completionPercent =
      totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);
    const totalStudyMinutes = tasks
      .filter((t) => String(t.status || '').toLowerCase() === 'completed')
      .reduce((sum, t) => sum + (t.time_estimate || 30), 0);
    const studyHours = Math.floor(totalStudyMinutes / 60);
    const studyMins = totalStudyMinutes % 60;
    const studyStr = `${studyHours}h ${studyMins}m`;
    const weeklyConsistency = Math.min(
      98,
      Math.floor(completionPercent * 0.9 + 8),
    );
    const pendingTasks = tasks.filter(
      (t) => String(t.status || '').toLowerCase() === 'pending',
    ).length;
    let burnoutScore = Math.min(
      100,
      pendingTasks * 18 + (completionPercent < 30 ? 12 : 0),
    );
    let burnoutMsg =
      burnoutScore <= 30
        ? '✨ Energized & clear'
        : burnoutScore <= 60
          ? '🌙 Moderate — take mindful pauses'
          : '⚠️ High load — rest & recharge';
    return {
      completedTasks,
      totalTasks,
      completionPercent,
      studyStr,
      weeklyConsistency,
      burnoutScore,
      burnoutMsg,
    };
  }

  function updateDashboardUI() {
    const m = computeMetrics();
    const greetEl = document.getElementById('greetingLead');
    if (greetEl) greetEl.innerText = greetingPhrase();

    document.getElementById('todayCompletionPercent').innerText =
      m.completionPercent;
    document.getElementById('tasksCompletedNum').innerText = m.completedTasks;
    document.getElementById('totalTasksNum').innerText = m.totalTasks;
    document.getElementById('studyTimeSpan').innerHTML = m.studyStr;

    const consistency =
      typeof dashState.consistency_score === 'number'
        ? dashState.consistency_score
        : m.weeklyConsistency;
    document.getElementById('weeklyConsistencySpan').innerText = consistency;

    document.getElementById('primaryProgressFill').style.width = `${m.completionPercent}%`;

    const streak =
      typeof dashState.streak_days === 'number'
        ? dashState.streak_days
        : Math.max(0, Math.floor(m.completionPercent / 9));
    document.getElementById('streakCount').innerText = streak;

    document.getElementById('burnoutScoreValue').innerText = m.burnoutScore;
    const fillElem = document.getElementById('burnoutScoreFill');
    if (fillElem) fillElem.style.width = `${m.burnoutScore}%`;
    document.getElementById('burnoutScoreMsg').innerText = m.burnoutMsg;
    const suggestion =
      m.burnoutScore > 70
        ? 'Consider a short walk 🧘'
        : m.burnoutScore > 40
          ? 'Hydrate & stretch!'
          : 'Perfect flow state 💪';
    document.getElementById('burnoutAiSuggestion').innerHTML =
      `<i class="fas fa-robot"></i> 💡 ${suggestion}`;
  }

  function renderHumanRoadmap() {
    const container = document.getElementById('humanRoadmapContainer');
    const nextEl = document.getElementById('nextMilestoneHuman');
    if (!container) return;

    if (!tasks.length) {
      container.innerHTML =
        '<p style="text-align:center; color:#8FABB8;">No roadmap steps yet. Your task list will appear here automatically.</p>';
      if (nextEl) nextEl.innerText = '—';
      return;
    }

    const activeIndex = tasks.findIndex((t) => !isTaskCompleted(t));
    const nodesHtml = tasks
      .map((task, idx) => {
        let state = 'upcoming';
        if (isTaskCompleted(task)) state = 'completed';
        else if (idx === activeIndex || (activeIndex === -1 && idx === tasks.length - 1)) {
          state = 'current';
        }
        const icon = isTaskCompleted(task) ? 'fa-check' : 'fa-layer-group';
        return `<div class="roadmap-node-wrap"><div class="roadmap-node ${state}"><i class="fas ${icon}"></i></div><div class="roadmap-node-label" style="text-align:center; margin-top:0.5rem;"><strong style="font-size:0.7rem;">${escapeHtml(task.title || `Step ${idx + 1}`)}</strong></div></div>`;
      })
      .join('');
    container.innerHTML = `<div class="roadmap-track">${nodesHtml}</div><div class="roadmap-progress-row"><div class="roadmap-progress-bar"><div class="roadmap-progress-fill"></div></div></div>`;
    if (nextEl) {
      const pending = tasks.find((t) => !isTaskCompleted(t));
      nextEl.innerText = pending ? pending.title : 'All tasks completed';
    }
  }

  function updateSingleTaskProgressUI(taskId) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const maxSec = (task.time_estimate || 30) * 60;
    let percent = Math.min(100, ((task.progress_spent || 0) / maxSec) * 100);
    if (String(task.status || '').toLowerCase() === 'completed') percent = 100;
    const cardElem = document.querySelector(`.task-card[data-task-id="${taskId}"]`);
    if (cardElem) {
      const fillDiv = cardElem.querySelector('.task-progress-fill');
      const percentSpan = cardElem.querySelector('.task-progress-percent');
      if (fillDiv) fillDiv.style.width = `${percent}%`;
      if (percentSpan) percentSpan.innerText = `${Math.floor(percent)}%`;
    }
  }

  async function syncProgressToBackend(taskId, progressSpent) {
    const headers = getAuthHeaders();
    if (!headers) return;
    try {
      await fetch(apiUrl(`/api/v1/tasks/${taskId}`), {
        method: 'PUT',
        headers,
        body: JSON.stringify({ progress_spent: Math.floor(progressSpent) }),
      });
    } catch (_) {}
  }

  function renderTaskList() {
    const container = document.getElementById('tasksListRender');
    if (!container) return;

    if (tasks.length === 0) {
      container.innerHTML =
        '<p style="color:#8FABB8; line-height:1.5;">No tasks assigned for today. Check your domain guides or complete onboarding.</p>';
      return;
    }

    const pending = tasks.filter(
      (t) => String(t.status || '').toLowerCase() === 'pending',
    );
    const completed = tasks.filter(
      (t) => String(t.status || '').toLowerCase() === 'completed',
    );
    let html =
      '<div style="margin-bottom:0.5rem;"><i class="fas fa-bullseye"></i> <strong>Current focus</strong></div>';
    if (pending.length) {
      const current = pending[0];
      const pClass = `priority-${current.priority || 'medium'}`;
      let percent = Math.min(
        100,
        ((current.progress_spent || 0) /
          ((current.time_estimate || 30) * 60)) *
          100,
      );
      const lvl = current.level ? ` · ${escapeHtml(current.level)}` : '';
      html += `<div class="task-card current-highlight ${pClass}" data-task-id="${current.id}">
                <div><strong>${escapeHtml(current.title)}</strong> <span class="badge-glow">${escapeHtml(current.priority || 'medium')}</span></div>
                <div class="task-meta"><i class="fas fa-book"></i> ${escapeHtml(current.topic)}${lvl} · <i class="fas fa-clock"></i> ${current.time_estimate || 30} min</div>
                <div class="task-progress-wrap"><div class="task-progress-bar-bg"><div class="task-progress-fill" style="width:${percent}%"></div></div><span class="task-progress-percent">${Math.floor(percent)}%</span></div>
            </div>`;
      html +=
        '<div style="margin:0.8rem 0 0.5rem;"><i class="fas fa-list-ul"></i> <strong>Upcoming tasks</strong></div>';
      for (let i = 1; i < pending.length; i++) {
        const t = pending[i];
        const pClass2 = `priority-${t.priority || 'medium'}`;
        let pct = Math.min(
          100,
          ((t.progress_spent || 0) / ((t.time_estimate || 30) * 60)) * 100,
        );
        const lv = t.level ? ` · ${escapeHtml(t.level)}` : '';
        html += `<div class="task-card ${pClass2}" data-task-id="${t.id}">
                    <div><strong>${escapeHtml(t.title)}</strong> <span class="badge-glow">${escapeHtml(t.priority || 'medium')}</span></div>
                    <div class="task-meta">${escapeHtml(t.topic)}${lv} · ${t.time_estimate || 30} min</div>
                    <div class="task-progress-wrap"><div class="task-progress-bar-bg"><div class="task-progress-fill" style="width:${pct}%"></div></div><span class="task-progress-percent">${Math.floor(pct)}%</span></div>
                </div>`;
      }
    } else {
      html +=
        '<div class="task-card">🎉 All tasks completed for today!</div>';
    }
    if (completed.length) {
      html +=
        '<div style="margin:1rem 0 0.5rem;"><i class="fas fa-check-circle"></i> <strong>Completed</strong></div>';
      completed.forEach((t) => {
        html += `<div class="task-card completed-task" style="opacity:0.6;"><div><strong>${escapeHtml(t.title)}</strong></div><div class="task-meta">${escapeHtml(t.topic)}</div><div class="task-progress-wrap"><div class="task-progress-bar-bg"><div class="task-progress-fill" style="width:100%"></div></div><span>100%</span></div></div>`;
      });
    }
    container.innerHTML = html;
    document.querySelectorAll('.task-card[data-task-id]').forEach((card) => {
      const id = parseInt(card.dataset.taskId, 10);
      const task = tasks.find((t) => t.id === id);
      if (
        task &&
        String(task.status || '').toLowerCase() === 'pending'
      ) {
        card.removeEventListener('click', card._listener);
        const handler = (e) => {
          e.stopPropagation();
          expandTaskToLeft(task, card);
        };
        card.addEventListener('click', handler);
        card._listener = handler;
      }
    });
  }

  function launchFocusMode(task) {
    if (document.querySelector('.focus-overlay')) return;
    let intervalId = null;
    let running = false;
    let secondsSpent = task.progress_spent || 0;
    const maxSeconds = (task.time_estimate || 30) * 60;
    const overlay = document.createElement('div');
    overlay.className = 'focus-overlay';
    overlay.innerHTML = `
            <div class="focus-card">
                <div class="focus-title" style="font-size:1.8rem; font-weight:800;">${escapeHtml(task.title)}</div>
                <div class="focus-timer" id="focusTimerDisplay">00:00</div>
                <div class="focus-controls" style="display:flex; gap:1rem; justify-content:center; margin:1rem 0;">
                    <button class="focus-btn focus-btn-primary" id="focusStartBtn">▶ Start</button>
                    <button class="focus-btn" id="focusPauseBtn">⏸ Pause</button>
                </div>
                <button class="focus-btn-exit focus-btn" id="focusExitBtn">⟳ Exit Focus</button>
            </div>
        `;
    document.body.appendChild(overlay);
    document.body.classList.add('focus-active');
    const timerDisplay = overlay.querySelector('#focusTimerDisplay');
    function updateDisplay() {
      const mins = Math.floor(secondsSpent / 60);
      const secs = secondsSpent % 60;
      timerDisplay.innerText = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
      const idx = tasks.findIndex((t) => t.id === task.id);
      if (
        idx !== -1 &&
        String(tasks[idx].status || '').toLowerCase() !== 'completed'
      ) {
        const updated = { ...tasks[idx], progress_spent: Math.min(maxSeconds, secondsSpent) };
        const next = [...tasks];
        next[idx] = normalizeTask(updated);
        setTasks(next);
      }
    }
    function tick() {
      if (running && secondsSpent < maxSeconds) {
        secondsSpent++;
        updateDisplay();
      } else if (secondsSpent >= maxSeconds && running) {
        running = false;
        if (intervalId) clearInterval(intervalId);
      }
    }
    overlay.querySelector('#focusStartBtn').onclick = () => {
      if (!running && secondsSpent < maxSeconds) {
        running = true;
        intervalId = setInterval(tick, 1000);
      }
    };
    overlay.querySelector('#focusPauseBtn').onclick = () => {
      running = false;
      if (intervalId) clearInterval(intervalId);
      syncProgressToBackend(task.id, secondsSpent);
    };
    overlay.querySelector('#focusExitBtn').onclick = () => {
      running = false;
      if (intervalId) clearInterval(intervalId);
      syncProgressToBackend(task.id, secondsSpent);
      overlay.remove();
      document.body.classList.remove('focus-active');
      renderTaskList();
      updateDashboardUI();
    };
    updateDisplay();
  }

  function renderResourceChips(resources) {
    if (!resources || !resources.length) {
      return '<span style="color:#8FABB8; font-size:0.85rem;">No resources for this topic yet.</span>';
    }
    return resources
      .map((r) => {
        const icon =
          r.type === 'video'
            ? 'fa-play-circle'
            : r.type === 'article'
              ? 'fa-newspaper'
              : r.type === 'pdf'
                ? 'fa-file-pdf'
                : 'fa-link';
        const label = escapeHtml(r.title || r.type || 'Resource');
        if (r.url) {
          return `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener" class="resource-chip" style="background:#E8EEF2; color:#1F3B4C; border-radius:2rem; padding:0.4rem 1rem; display:inline-block; margin-right:0.5rem; margin-bottom:0.5rem; text-decoration:none; font-weight:600; font-size:0.85rem;"><i class="fas ${icon}"></i> ${label}</a>`;
        }
        return `<span class="resource-chip" style="background:#EFF3F6; color:#5B7C99; border-radius:2rem; padding:0.4rem 1rem; display:inline-block; margin-right:0.5rem; margin-bottom:0.5rem; font-weight:600; font-size:0.85rem;"><i class="fas ${icon}"></i> ${label}</span>`;
      })
      .join('');
  }

  async function fetchResourcesForTask(task, resourcesMountEl, headers) {
    if (!resourcesMountEl) return;
    const inlineResources = Array.isArray(task.resources) ? task.resources : [];
    if (inlineResources.length > 0) {
      resourcesMountEl.innerHTML = renderResourceChips(inlineResources);
      return;
    }

    resourcesMountEl.innerHTML =
      '<span style="color:#8FABB8;">Loading resources…</span>';
    const domain =
      task.domain ||
      (dashProfile && dashProfile.domain) ||
      localStorage.getItem((cfg && cfg.storageDomain) || 'skillPilotDomain') ||
      '';
    const level = task.level || 'Basics';
    const topic = task.title || task.topic || '';
    const q = `domain=${encodeURIComponent(domain)}&level=${encodeURIComponent(level)}&topic=${encodeURIComponent(topic)}`;
    try {
      const res = await fetch(apiUrl(`/api/resources?${q}`), { headers });
      const data = res.ok ? await res.json() : [];
      resourcesMountEl.innerHTML = renderResourceChips(Array.isArray(data) ? data : []);
    } catch (_) {
      resourcesMountEl.innerHTML =
        '<span style="color:#c0392b;">Could not load resources.</span>';
    }
  }

  function buildExpandedTaskCard(task, container, headers) {
    const tips =
      task.tips ||
      'Break this into two focused sessions if energy dips — consistency beats intensity.';
    const desc = task.description || '';
    container.innerHTML = `
            <div class="expanded-detail-card">
                <button class="close-expanded" id="closeExpandedBtn"><i class="fas fa-arrow-left"></i> Back to Dashboard</button>
                <div class="modal-split">
                    <div class="modal-info">
                        <div class="modal-title">${escapeHtml(task.title)}</div>
                        <div style="margin:10px 0;"><span class="badge-glow">${escapeHtml(task.topic)}</span><span class="badge-glow"><i class="fas fa-clock"></i> ${task.time_estimate || 30} min</span></div>
                        <div style="background:#F9FCFE; border-radius:1.5rem; padding:1rem;"><strong>Description</strong><p style="margin-top:0.5rem;">${escapeHtml(desc)}</p></div>
                        <div style="margin-top:1rem;"><strong>Resources</strong><div id="resourcesMount" style="margin-top:0.5rem;"></div></div>
                        <div class="ai-tip" style="background:rgba(108,141,170,0.08); border-left:4px solid #6C8DAA; padding:0.8rem; margin-top:1rem;"><strong><i class="fas fa-lightbulb"></i> Tip</strong><br>${escapeHtml(tips)}</div>
                    </div>
                    <div class="modal-action">
                        <div class="big-timer"><div class="timer-number" style="font-family:monospace; font-size:2.5rem; font-weight:800; background:#1F3B4C; color:#FFFDFA; display:inline-block; padding:0.3rem 1rem; border-radius:2rem;">00:00</div>
                        <div class="timer-controls" style="display:flex; gap:0.6rem; margin:1rem 0;"><button class="btn-action" id="expTimerStart">Start</button><button class="btn-action" id="expTimerPause">Pause</button></div></div>
                        <hr><div style="margin-top:1rem;"><button class="btn-action btn-primary" id="expCompleteBtn">✓ Complete Task</button><button class="btn-action btn-outline" id="expFocusBtn" style="margin-top:0.8rem; width:100%;">🔘 Focus Mode</button></div>
                        <button class="btn-action btn-primary" id="expAttendQuizBtn" style="margin-top: 0.5rem; width: 100%; background: #4A6A8A;"><i class="fas fa-pen-fancy"></i> ✦ Attend Quiz </button>
                    </div>
                </div>
            </div>
        `;
    const resourcesMount = container.querySelector('#resourcesMount');
    fetchResourcesForTask(task, resourcesMount, headers);

    let seconds = task.progress_spent || 0;
    const maxSec = (task.time_estimate || 30) * 60;
    let running = false;
    let interval = null;
    const timerSpan = container.querySelector('.timer-number');
    function updateTimerUI() {
      const mins = Math.floor(seconds / 60);
      const secs = seconds % 60;
      timerSpan.innerText = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    updateTimerUI();
    const saveProgress = () => {
      const idx = tasks.findIndex((t) => t.id === task.id);
      if (
        idx !== -1 &&
        String(tasks[idx].status || '').toLowerCase() !== 'completed'
      ) {
        const updated = { ...tasks[idx], progress_spent: Math.min(maxSec, seconds) };
        const next = [...tasks];
        next[idx] = normalizeTask(updated);
        setTasks(next);
      }
    };
    container.querySelector('#expTimerStart').onclick = () => {
      if (!running && seconds < maxSec) {
        running = true;
        interval = setInterval(() => {
          if (running && seconds < maxSec) {
            seconds++;
            updateTimerUI();
            saveProgress();
          } else if (seconds >= maxSec) {
            running = false;
            clearInterval(interval);
          }
        }, 1000);
      }
    };
    container.querySelector('#expTimerPause').onclick = () => {
      running = false;
      if (interval) clearInterval(interval);
      saveProgress();
      syncProgressToBackend(task.id, seconds);
    };
    container.querySelector('#expCompleteBtn').onclick = async () => {
      const idx = tasks.findIndex((t) => t.id === task.id);
      if (idx === -1) return;
      if (String(tasks[idx].status || '').toLowerCase() !== 'pending') return;
      running = false;
      if (interval) clearInterval(interval);
      const headers = getAuthHeaders();
      if (!headers) return;
      try {
        const res = await fetch(apiUrl(`/api/v1/tasks/${task.id}`), {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            status: 'completed',
            progress_spent: maxSec,
          }),
        });
        if (!res.ok) {
          alert('Could not mark task complete on the server.');
          return;
        }
        const updated = normalizeTask(await res.json());
        const next = [...tasks];
        next[idx] = updated;
        setTasks(next);
        collapseExpandedView();
      } catch (e) {
        console.error(e);
        alert('Network error while completing the task.');
      }
    };
    container.querySelector('#expFocusBtn').onclick = () => {
      launchFocusMode(task);
    };
    container.querySelector('#closeExpandedBtn').onclick = () =>
      collapseExpandedView();
  }

  function collapseExpandedView() {
    if (currentCloneElement) {
      currentCloneElement.remove();
      currentCloneElement = null;
    }
    const defaultDiv = document.getElementById('leftPanelDefaultContent');
    const expandedContainer = document.getElementById('expandedTaskContainer');
    if (expandedContainer && expandedContainer.style.display === 'block') {
      expandedContainer.style.display = 'none';
      defaultDiv.style.display = 'flex';
      activeExpandedTaskId = null;
      updateDashboardUI();
      renderTaskList();
    }
  }

  function expandTaskToLeft(task, sourceElement) {
    const headers = getAuthHeaders();
    if (!headers) return;
    if (activeExpandedTaskId !== null) collapseExpandedView();
    const defaultDiv = document.getElementById('leftPanelDefaultContent');
    const expandedContainer = document.getElementById('expandedTaskContainer');
    const sourceRect = sourceElement.getBoundingClientRect();
    const leftPanel = document.getElementById('leftPanel');
    const leftRect = leftPanel.getBoundingClientRect();
    const clone = document.createElement('div');
    clone.className = 'task-clone';
    clone.style.width = `${sourceRect.width}px`;
    clone.style.height = `${sourceRect.height}px`;
    clone.style.left = `${sourceRect.left}px`;
    clone.style.top = `${sourceRect.top}px`;
    clone.style.backgroundColor = '#FFFDFA';
    clone.style.borderLeft = '5px solid #6C8DAA';
    clone.style.borderRadius = '1.4rem';
    clone.style.opacity = '0.95';
    document.body.appendChild(clone);
    currentCloneElement = clone;
    buildExpandedTaskCard(task, expandedContainer, headers);
    requestAnimationFrame(() => {
      clone.style.transform = `translate(${leftRect.left - sourceRect.left}px, ${leftRect.top - sourceRect.top}px)`;
      clone.style.width = `${leftRect.width}px`;
      clone.style.height = `${leftRect.height}px`;
      clone.style.borderRadius = '1.8rem';
      clone.style.opacity = '0.7';
    });
    const finishTransition = () => {
      if (clone && clone.parentNode) clone.remove();
      if (currentCloneElement === clone) currentCloneElement = null;
      defaultDiv.style.display = 'none';
      expandedContainer.style.display = 'block';
      activeExpandedTaskId = task.id;
    };
    clone.addEventListener('transitionend', finishTransition, { once: true });
    setTimeout(() => {
      if (clone && clone.parentNode) finishTransition();
    }, 450);
  }

  function generateDoodles() {
    const container = document.getElementById('doodlesContainer');
    if (!container) return;
    const doodleShapes = [
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M12 3L2 9l10 6 10-6-10-6z"/><path d="M5 12v5c0 1.5 3 3 7 3s7-1.5 7-3v-5"/><path d="M5 12v3c0 1.5 3 3 7 3s7-1.5 7-3v-3"/></svg>`,
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M4 6h16v12H4z"/><path d="M8 6v12"/><path d="M12 6v12"/><path d="M16 6v12"/></svg>`,
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="12" cy="12" r="2"/><path d="M12 6c-2.5 0-4.5 1-6 2.5S4 12 4 12c0 0 1 3 3 4.5s3.5 2.5 6 2.5 4.5-1 6-2.5 3-4.5 3-4.5-1-3-3-4.5S14.5 6 12 6z"/></svg>`,
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>`,
    ];
    const doodleColors = ['#1F3B4C', '#5B7C99', '#6C8DAA', '#C2D5E6'];
    for (let i = 0; i < 42; i++) {
      const div = document.createElement('div');
      div.className = `doodle ${Math.random() > 0.65 ? 'float' : ''}`;
      const size = 24 + Math.random() * 64;
      div.style.cssText = `left:${Math.random() * 100}%; top:${Math.random() * 100}%; width:${size}px; height:${size}px; color:${doodleColors[Math.floor(Math.random() * doodleColors.length)]}; opacity:0.1; transform:rotate(${(Math.random() - 0.5) * 35}deg); animation-delay:${Math.random() * 12}s;`;
      div.innerHTML =
        doodleShapes[Math.floor(Math.random() * doodleShapes.length)];
      container.appendChild(div);
    }
  }

  async function init() {
    if (!cfg || !api) {
      console.error('Missing SkillPilotConfig / SkillPilotApi');
      return;
    }
    generateDoodles();
    const headers = getAuthHeaders();
    if (!headers) return;

    const greetLead = document.getElementById('greetingLead');
    if (greetLead) greetLead.innerText = greetingPhrase();
    document.getElementById('greetingName').innerText = '…';

    try {
      const userRes = await fetch(apiUrl(cfg.paths.userMe), { headers });
      if (userRes.status === 401 || userRes.status === 403) {
        localStorage.removeItem('authToken');
        window.location.href = 'login.html';
        return;
      }
      if (!userRes.ok) throw new Error('Failed to load user profile');
      dashProfile = await userRes.json();
      localStorage.setItem(
        cfg.storageUserId || 'skillPilotUserId',
        String(dashProfile.id),
      );
      if (dashProfile.domain) {
        localStorage.setItem(
          cfg.storageDomain || 'skillPilotDomain',
          dashProfile.domain,
        );
      }
      document.getElementById('greetingName').innerText =
        dashProfile.name || dashProfile.username || 'there';
      const persisted = loadPersistedTasks();
      if (persisted.length) setTasks(persisted, { persist: false });
    } catch (e) {
      console.error(e);
      document.getElementById('greetingName').innerText = 'there';
      return;
    }

    try {
      const stRes = await fetch(apiUrl(cfg.paths.dashboardMe), { headers });
      if (stRes.ok) {
        const s = await stRes.json();
        dashState.streak_days = s.streak_days;
        dashState.consistency_score = s.consistency_score;
        dashState.focus_time_minutes = s.focus_time_minutes;
      }
    } catch (_) {}

    const domainParam =
      dashProfile.domain ||
      localStorage.getItem(cfg.storageDomain || 'skillPilotDomain') ||
      'Web Development';

    try {
      const rmRes = await fetch(
        apiUrl(
          `/api/roadmap/${encodeURIComponent(domainParam)}`,
        ),
        { headers },
      );
      if (rmRes.ok) await rmRes.json();
    } catch (e) {
      console.error(e);
    }

    try {
      const uid = dashProfile.id;
      let tasksRes = await fetch(apiUrl(`/api/tasks/today/${uid}`), {
        headers,
      });
      let taskList = tasksRes.ok ? await tasksRes.json() : [];
      taskList = Array.isArray(taskList)
        ? taskList.map(normalizeTask)
        : [];

      if (taskList.length === 0) {
        const genRes = await fetch(
          apiUrl(
            `/api/tasks/generate/${encodeURIComponent(domainParam)}`,
          ),
          { headers },
        );
        if (genRes.ok) {
          const created = await genRes.json();
          taskList = Array.isArray(created)
            ? created.map(normalizeTask)
            : [];
        }
      }
      setTasks(taskList);
    } catch (e) {
      console.error(e);
      setTasks([]);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

