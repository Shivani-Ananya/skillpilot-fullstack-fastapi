
    let tasks = [];
    let userDashboardState = null;
    let activeExpandedTaskId = null;
    let currentCloneElement = null;

    function computeMetrics() {
        const totalTasks = tasks.length;
        const completedTasks = tasks.filter(t => t.status === "completed").length;
        const completionPercent = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);
        
        let studyStr = "0h 0m";
        let weeklyConsistency = 0;
        let burnoutScore = 0;
        let burnoutMsg = "✨ Energized & clear";

        if (userDashboardState) {
            const focusMinutes = userDashboardState.focus_time_minutes || 0;
            const studyHours = Math.floor(focusMinutes / 60);
            const studyMins = focusMinutes % 60;
            studyStr = `${studyHours}h ${studyMins}m`;

            weeklyConsistency = userDashboardState.consistency_score || 0;
            burnoutScore = userDashboardState.burnout_score || 0;
        } else {
            const totalStudyMinutes = tasks.filter(t => t.status === "completed").reduce((sum, t) => sum + t.time_estimate, 0);
            const studyHours = Math.floor(totalStudyMinutes / 60), studyMins = totalStudyMinutes % 60;
            studyStr = `${studyHours}h ${studyMins}m`;
            weeklyConsistency = Math.min(98, Math.floor(completionPercent * 0.9 + 8));
            const pendingTasks = tasks.filter(t => t.status === "pending").length;
            burnoutScore = Math.min(100, pendingTasks * 18 + (completionPercent < 30 ? 12 : 0));
        }

        burnoutMsg = burnoutScore <= 30 ? "✨ Energized & clear" : burnoutScore <= 60 ? "🌙 Moderate — take mindful pauses" : "⚠️ High load — rest & recharge";

        return { completedTasks, totalTasks, completionPercent, studyStr, weeklyConsistency, burnoutScore, burnoutMsg };
    }

    function updateDashboardUI() {
        const m = computeMetrics();
        document.getElementById("todayCompletionPercent").innerText = m.completionPercent;
        document.getElementById("tasksCompletedNum").innerText = m.completedTasks;
        document.getElementById("totalTasksNum").innerText = m.totalTasks;
        document.getElementById("studyTimeSpan").innerHTML = m.studyStr;
        document.getElementById("weeklyConsistencySpan").innerText = m.weeklyConsistency;
        document.getElementById("primaryProgressFill").style.width = `${m.completionPercent}%`;
        document.getElementById("streakCount").innerText = userDashboardState ? userDashboardState.streak_days : Math.max(5, Math.floor(m.completionPercent / 9) + 7);
        document.getElementById("burnoutScoreValue").innerText = m.burnoutScore;
        const fillElem = document.getElementById("burnoutScoreFill");
        if (fillElem) fillElem.style.width = `${m.burnoutScore}%`;
        document.getElementById("burnoutScoreMsg").innerText = m.burnoutMsg;
        let suggestion = m.burnoutScore > 70 ? "Consider a short walk 🧘" : m.burnoutScore > 40 ? "Hydrate & stretch!" : "Perfect flow state 💪";
        document.getElementById("burnoutAiSuggestion").innerHTML = `<i class="fas fa-robot"></i> 💡 ${suggestion}`;
    }

    function updateSingleTaskProgressUI(taskId) {
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;
        const maxSec = task.time_estimate * 60;
        let percent = Math.min(100, (task.progress_spent / maxSec) * 100);
        if (task.status === "completed") percent = 100;
        const cardElem = document.querySelector(`.task-card[data-task-id="${taskId}"]`);
        if (cardElem) {
            const fillDiv = cardElem.querySelector('.task-progress-fill');
            const percentSpan = cardElem.querySelector('.task-progress-percent');
            if (fillDiv) fillDiv.style.width = `${percent}%`;
            if (percentSpan) percentSpan.innerText = `${Math.floor(percent)}%`;
        }
    }

    function renderTaskList() {
        const container = document.getElementById("tasksListRender");
        const pending = tasks.filter(t => t.status === "pending");
        const completed = tasks.filter(t => t.status === "completed");
        let html = `<div style="margin-bottom:0.5rem;"><i class="fas fa-bullseye"></i> <strong>Current focus</strong></div>`;
        if (pending.length) {
            const current = pending[0];
            const priorityClass = `priority-${current.priority}`;
            let percent = Math.min(100, (current.progress_spent / (current.time_estimate * 60)) * 100);
            html += `<div class="task-card current-highlight ${priorityClass}" data-task-id="${current.id}"><div><strong>${current.title}</strong> <span class="badge-glow">${current.priority}</span></div><div class="task-meta"><i class="fas fa-book"></i> ${current.topic} · <i class="fas fa-clock"></i> ${current.time_estimate} min</div><div class="task-progress-wrap"><div class="task-progress-bar-bg"><div class="task-progress-fill" style="width:${percent}%"></div></div><span class="task-progress-percent">${Math.floor(percent)}%</span></div></div>`;
            html += `<div style="margin:0.8rem 0 0.5rem;"><i class="fas fa-list-ul"></i> <strong>Upcoming tasks</strong></div>`;
            for (let i = 1; i < pending.length; i++) {
                const t = pending[i];
                const pClass = `priority-${t.priority}`;
                let pct = Math.min(100, (t.progress_spent / (t.time_estimate * 60)) * 100);
                html += `<div class="task-card ${pClass}" data-task-id="${t.id}"><div><strong>${t.title}</strong> <span class="badge-glow">${t.priority}</span></div><div class="task-meta">${t.topic} · ${t.time_estimate} min</div><div class="task-progress-wrap"><div class="task-progress-bar-bg"><div class="task-progress-fill" style="width:${pct}%"></div></div><span class="task-progress-percent">${Math.floor(pct)}%</span></div></div>`;
            }
        } else html += `<div class="task-card">🎉 All tasks completed!</div>`;
        if (completed.length) {
            html += `<div style="margin:1rem 0 0.5rem;"><i class="fas fa-check-circle"></i> <strong>Completed</strong></div>`;
            completed.forEach(t => { html += `<div class="task-card completed-task" style="opacity:0.6;"><div><strong>${t.title}</strong></div><div class="task-meta">${t.topic}</div><div class="task-progress-wrap"><div class="task-progress-bar-bg"><div class="task-progress-fill" style="width:100%"></div></div><span>100%</span></div></div>`; });
        }
        container.innerHTML = html;
        document.querySelectorAll('.task-card[data-task-id]').forEach(card => {
            const id = parseInt(card.dataset.taskId);
            const task = tasks.find(t => t.id === id);
            if (task && task.status === "pending") {
                card.removeEventListener('click', card._listener);
                const handler = (e) => { e.stopPropagation(); expandTaskToLeft(task, card); };
                card.addEventListener('click', handler);
                card._listener = handler;
            }
        });
    }

    async function incrementFocusTimeBackend(minutes) {
        if (!userDashboardState) return;
        userDashboardState.focus_time_minutes += minutes;
        window.SkillPilotDashboard.updateDashboardState({ focus_time_minutes: userDashboardState.focus_time_minutes });
        updateDashboardUI();
    }

    function launchFocusMode(task) {
        if (document.querySelector('.focus-overlay')) return;
        let intervalId = null;
        let running = false;
        let secondsSpent = task.progress_spent || 0;
        let localAccumulated = 0; // tracking new seconds this session
        const maxSeconds = task.time_estimate * 60;
        const overlay = document.createElement('div');
        overlay.className = 'focus-overlay';
        overlay.innerHTML = `
            <div class="focus-card">
                <div class="focus-title" style="font-size:1.8rem; font-weight:800;">${task.title}</div>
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
            let mins = Math.floor(secondsSpent / 60);
            let secs = secondsSpent % 60;
            timerDisplay.innerText = `${mins.toString().padStart(2,'0')}:${secs.toString().padStart(2,'0')}`;
            const idx = tasks.findIndex(t => t.id === task.id);
            if (idx !== -1 && tasks[idx].status !== "completed") {
                tasks[idx].progress_spent = Math.min(maxSeconds, secondsSpent);
                updateSingleTaskProgressUI(task.id);
                updateDashboardUI();
                renderTaskList();
                window.SkillPilotDashboard.syncTaskToBackend(task.id, { progress_spent: tasks[idx].progress_spent });
            }
        }
        function tick() { 
            if (running && secondsSpent < maxSeconds) { 
                secondsSpent++; 
                localAccumulated++;
                if (localAccumulated >= 60) {
                    incrementFocusTimeBackend(1);
                    localAccumulated = 0;
                }
                updateDisplay(); 
            } else if (secondsSpent >= maxSeconds && running) { 
                running = false; 
                if(intervalId) clearInterval(intervalId); 
            } 
        }
        overlay.querySelector('#focusStartBtn').onclick = () => { if (!running && secondsSpent < maxSeconds) { running = true; intervalId = setInterval(tick, 1000); } };
        overlay.querySelector('#focusPauseBtn').onclick = () => { running = false; if (intervalId) clearInterval(intervalId); };
        overlay.querySelector('#focusExitBtn').onclick = () => { 
            running = false; 
            if (intervalId) clearInterval(intervalId); 
            if (localAccumulated > 30) incrementFocusTimeBackend(1); // credit for partial minute if > 0.5m
            overlay.remove(); 
            document.body.classList.remove('focus-active'); 
            renderTaskList(); 
            updateDashboardUI(); 
        };
        updateDisplay();
    }

    function buildExpandedTaskCard(task, container) {
        const resourcesHtml = (task.resources || []).map(r => `<span class="resource-chip" style="background:#EFF3F6; border-radius:2rem; padding:0.2rem 0.8rem; display:inline-block; margin-right:0.5rem;"><i class="fas fa-link"></i> ${r.type || 'Resource'}</span>`).join('');
        container.innerHTML = `
            <div class="expanded-detail-card">
                <button class="close-expanded" id="closeExpandedBtn"><i class="fas fa-arrow-left"></i> Back to Dashboard</button>
                <div class="modal-split">
                    <div class="modal-info">
                        <div class="modal-title">${task.title}</div>
                        <div style="margin:10px 0;"><span class="badge-glow">${task.topic}</span><span class="badge-glow"><i class="fas fa-clock"></i> ${task.time_estimate} min</span></div>
                        <div style="background:#F9FCFE; border-radius:1.5rem; padding:1rem;"><strong>Description</strong><p style="margin-top:0.5rem;">${task.description}</p></div>
                        <div style="margin-top:1rem;"><strong>Resources</strong><div style="margin-top:0.5rem;">${resourcesHtml || '—'}</div></div>
                        <div class="ai-tip" style="background:rgba(108,141,170,0.08); border-left:4px solid #6C8DAA; padding:0.8rem; margin-top:1rem;"><strong><i class="fas fa-lightbulb"></i> AI tip</strong><br>${task.tips || 'Dive in and do your best!'}</div>
                    </div>
                    <div class="modal-action">
                        <div class="big-timer"><div class="timer-number" style="font-family:monospace; font-size:2.5rem; font-weight:800; background:#1F3B4C; color:#FFFDFA; display:inline-block; padding:0.3rem 1rem; border-radius:2rem;">00:00</div>
                        <div class="timer-controls" style="display:flex; gap:0.6rem; margin:1rem 0;"><button class="btn-action" id="expTimerStart">Start</button><button class="btn-action" id="expTimerPause">Pause</button></div></div>
                        <hr><div style="margin-top:1rem;"><button class="btn-action btn-primary" id="expCompleteBtn">✓ Complete Task</button><button class="btn-action btn-outline" id="expFocusBtn" style="margin-top:0.8rem; width:100%;">🔘 Focus Mode</button></div>
                    </div>
                </div>
            </div>
        `;
        let seconds = task.progress_spent || 0;
        let localAccumulated = 0;
        const maxSec = task.time_estimate * 60;
        let running = false, interval = null;
        const timerSpan = container.querySelector(".timer-number");
        function updateTimerUI() { let mins = Math.floor(seconds/60), secs = seconds%60; timerSpan.innerText = `${mins.toString().padStart(2,'0')}:${secs.toString().padStart(2,'0')}`; }
        updateTimerUI();
        const saveProgress = () => {
            const idx = tasks.findIndex(t => t.id === task.id);
            if (idx !== -1 && tasks[idx].status !== "completed") {
                tasks[idx].progress_spent = Math.min(maxSec, seconds);
                updateSingleTaskProgressUI(task.id);
                updateDashboardUI();
                renderTaskList();
                window.SkillPilotDashboard.syncTaskToBackend(task.id, { progress_spent: tasks[idx].progress_spent });
            }
        };
        container.querySelector("#expTimerStart").onclick = () => { 
            if(!running && seconds < maxSec){ 
                running=true; 
                interval = setInterval(()=>{ 
                    if(running && seconds < maxSec){ 
                        seconds++; 
                        localAccumulated++;
                        if (localAccumulated >= 60) {
                            incrementFocusTimeBackend(1);
                            localAccumulated = 0;
                        }
                        updateTimerUI(); 
                        saveProgress(); 
                    } else if(seconds>=maxSec){ 
                        running=false; 
                        clearInterval(interval); 
                    } 
                },1000); 
            } 
        };
        container.querySelector("#expTimerPause").onclick = () => { 
            running=false; 
            if(interval) clearInterval(interval); 
            if (localAccumulated > 30) {
                incrementFocusTimeBackend(1);
                localAccumulated = 0;
            }
            saveProgress(); 
        };
        container.querySelector("#expCompleteBtn").onclick = () => {
            const idx = tasks.findIndex(t => t.id === task.id);
            if(idx!==-1 && tasks[idx].status==="pending"){ 
                tasks[idx].status="completed"; 
                tasks[idx].progress_spent = maxSec; 
                if(interval) clearInterval(interval); 
                if (localAccumulated > 30) incrementFocusTimeBackend(1);
                updateDashboardUI(); 
                renderTaskList(); 
                window.SkillPilotDashboard.completeTaskOnBackend(task.id, maxSec);
                collapseExpandedView(); 
            }
        };
        container.querySelector("#expFocusBtn").onclick = () => { launchFocusMode(task); };
        container.querySelector("#closeExpandedBtn").onclick = () => collapseExpandedView();
    }

    function collapseExpandedView() {
        if(currentCloneElement) { currentCloneElement.remove(); currentCloneElement = null; }
        const defaultDiv = document.getElementById("leftPanelDefaultContent");
        const expandedContainer = document.getElementById("expandedTaskContainer");
        if(expandedContainer && expandedContainer.style.display === "block") {
            expandedContainer.style.display = "none";
            defaultDiv.style.display = "flex";
            activeExpandedTaskId = null;
            updateDashboardUI();
            renderTaskList();
        }
    }

    function expandTaskToLeft(task, sourceElement) {
        if(activeExpandedTaskId !== null) collapseExpandedView();
        const defaultDiv = document.getElementById("leftPanelDefaultContent");
        const expandedContainer = document.getElementById("expandedTaskContainer");
        const sourceRect = sourceElement.getBoundingClientRect();
        const leftPanel = document.getElementById("leftPanel");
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
        buildExpandedTaskCard(task, expandedContainer);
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
            defaultDiv.style.display = "none";
            expandedContainer.style.display = "block";
            activeExpandedTaskId = task.id;
        };
        clone.addEventListener('transitionend', finishTransition, { once: true });
        setTimeout(() => { if (clone && clone.parentNode) finishTransition(); }, 450);
    }

    function generateDoodles() {
        const container = document.getElementById('doodlesContainer');
        const doodleShapes = [
            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M12 3L2 9l10 6 10-6-10-6z"/><path d="M5 12v5c0 1.5 3 3 7 3s7-1.5 7-3v-5"/><path d="M5 12v3c0 1.5 3 3 7 3s7-1.5 7-3v-3"/></svg>`,
            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M4 6h16v12H4z"/><path d="M8 6v12"/><path d="M12 6v12"/><path d="M16 6v12"/></svg>`,
            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="12" cy="12" r="2"/><path d="M12 6c-2.5 0-4.5 1-6 2.5S4 12 4 12c0 0 1 3 3 4.5s3.5 2.5 6 2.5 4.5-1 6-2.5 3-4.5 3-4.5-1-3-3-4.5S14.5 6 12 6z"/></svg>`,
            `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>`
        ];
        const doodleColors = ['#1F3B4C', '#5B7C99', '#6C8DAA', '#C2D5E6'];
        for(let i=0;i<42;i++){ 
            const div=document.createElement('div'); 
            div.className=`doodle ${Math.random()>0.65?'float':''}`; 
            const size = 24 + Math.random() * 64;
            div.style.cssText=`left:${Math.random()*100}%; top:${Math.random()*100}%; width:${size}px; height:${size}px; color:${doodleColors[Math.floor(Math.random()*doodleColors.length)]}; opacity:0.1; transform:rotate(${(Math.random()-0.5)*35}deg); animation-delay:${Math.random()*12}s;`; 
            div.innerHTML=doodleShapes[Math.floor(Math.random()*doodleShapes.length)]; 
            container.appendChild(div); 
        }
    }

    async function init() { 
        generateDoodles(); 
        
        // Ensure user is loaded first to establish security scope
        const user = await window.SkillPilotDashboard.loadUserProfile();
        if (!user) return; // auth failure redirects automatically

        // Load independent dashboard elements concurrently to eliminate sequential waiting
        const [roadmapResult, dashboardStateResult, tasksResult] = await Promise.all([
            window.SkillPilotDashboard.loadOnboarding(),
            window.SkillPilotDashboard.loadDashboardState(),
            window.SkillPilotDashboard.loadTasks()
        ]);

        userDashboardState = dashboardStateResult;
        tasks = tasksResult || [];

        updateDashboardUI(); 
        renderTaskList(); 
    }
    init();
