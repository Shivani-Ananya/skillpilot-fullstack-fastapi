/**
 * SkillPilot Dashboard API Client
 * Manages all backend communication for the dashboard, tasks, and today plans.
 */
window.SkillPilotDashboard = {
    // Utility to get auth headers
    getAuthHeaders() {
        const token = localStorage.getItem('authToken');
        if (!token) {
            window.location.href = 'login.html';
            return null;
        }
        return {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        };
    },

    // 1. User Profile
    async loadUserProfile() {
        const headers = this.getAuthHeaders();
        if (!headers) return null;
        try {
            const res = await fetch('/api/v1/users/me', { headers });
            if (res.status === 401 || res.status === 403) {
                localStorage.removeItem('authToken');
                window.location.href = 'login.html';
                return null;
            }
            if (!res.ok) throw new Error("Failed to load user profile");
            return await res.json();
        } catch (err) {
            console.error("Error loading user profile:", err);
            return null;
        }
    },

    // 2. Onboarding Data (Roadmap)
    async loadOnboarding() {
        const headers = this.getAuthHeaders();
        if (!headers) return null;
        try {
            const res = await fetch('/api/v1/onboarding/me', { headers });
            if (!res.ok) {
                console.warn("No onboarding data found, returning null");
                return null;
            }
            return await res.json();
        } catch (err) {
            console.error("Error loading onboarding data:", err);
            return null;
        }
    },

    // 3. Dashboard State (Stats)
    async loadDashboardState() {
        const headers = this.getAuthHeaders();
        if (!headers) return null;
        try {
            const res = await fetch('/api/v1/dashboard/state', { headers });
            if (!res.ok) return null;
            return await res.json();
        } catch (err) {
            console.error("Error loading dashboard state:", err);
            return null;
        }
    },

    async updateDashboardState(updates) {
        const headers = this.getAuthHeaders();
        if (!headers) return null;
        try {
            const res = await fetch('/api/v1/dashboard/state', {
                method: 'PATCH',
                headers,
                body: JSON.stringify(updates)
            });
            if (!res.ok) throw new Error("Failed to update dashboard state");
            return await res.json();
        } catch (err) {
            console.error("Error updating dashboard state:", err);
            return null;
        }
    },

    // 4. Tasks (Legacy/Fallback)
    async loadTasks() {
        const headers = this.getAuthHeaders();
        if (!headers) return [];
        try {
            const res = await fetch('/api/v1/tasks', { headers });
            if (!res.ok) return [];
            return await res.json();
        } catch (err) {
            console.error("Error loading tasks:", err);
            return [];
        }
    },

    async syncTaskToBackend(taskId, updates) {
        const headers = this.getAuthHeaders();
        if (!headers) return null;
        try {
            const res = await fetch(`/api/v1/tasks/${taskId}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify(updates)
            });
            return await res.json();
        } catch (err) {
            console.error("Error syncing task:", err);
            return null;
        }
    },

    async completeTaskOnBackend(taskId, progressSpent) {
        const headers = this.getAuthHeaders();
        if (!headers) return null;
        try {
            const res = await fetch(`/api/v1/tasks/${taskId}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify({ status: 'completed', progress_spent: progressSpent })
            });
            return await res.json();
        } catch (err) {
            console.error("Error completing task:", err);
            return null;
        }
    },

    // 5. New Plan Sync APIs
    async loadTodayPlan() {
        const headers = this.getAuthHeaders();
        if (!headers) return null;
        try {
            const res = await fetch('/api/v1/today-plan', { headers });
            if (res.status === 404) return null;
            if (!res.ok) return null;
            return await res.json();
        } catch (err) {
            console.error("Error loading today's plan:", err);
            return null;
        }
    },

    async createPlan(topicId, topicName) {
        const headers = this.getAuthHeaders();
        if (!headers) return null;
        try {
            const res = await fetch('/api/v1/create-plan', {
                method: 'POST',
                headers,
                body: JSON.stringify({ topic_id: topicId, topic_name: topicName })
            });
            if (!res.ok) throw new Error("Failed to create plan");
            return await res.json();
        } catch (err) {
            console.error("Error creating plan:", err);
            return null;
        }
    },

    async createSyncedTask(taskData) {
        const headers = this.getAuthHeaders();
        if (!headers) return null;
        try {
            const res = await fetch('/api/v1/create-task', {
                method: 'POST',
                headers,
                body: JSON.stringify(taskData)
            });
            if (!res.ok) throw new Error("Failed to create task");
            return await res.json();
        } catch (err) {
            console.error("Error creating synced task:", err);
            return null;
        }
    },

    async completeTaskSync(taskId) {
        const headers = this.getAuthHeaders();
        if (!headers) return null;
        try {
            const res = await fetch(`/api/v1/complete-task/${taskId}`, {
                method: 'PATCH',
                headers
            });
            if (!res.ok) throw new Error("Failed to complete task sync");
            return await res.json();
        } catch (err) {
            console.error("Error completing task sync:", err);
            return null;
        }
    },

    async completePlanSync(planId) {
        const headers = this.getAuthHeaders();
        if (!headers) return null;
        try {
            const res = await fetch(`/api/v1/complete-plan/${planId}`, {
                method: 'PATCH',
                headers
            });
            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.detail || "Failed to complete plan");
            }
            return await res.json();
        } catch (err) {
            console.error("Error completing plan:", err);
            alert("Could not complete plan: " + err.message);
            return null;
        }
    },
    
    logout() {
        localStorage.removeItem('authToken');
        window.location.href = 'login.html';
    }
};
