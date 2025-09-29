// Менеджер сессий для Firebase
window.SessionManager = {
    SESSION_KEY: 'lifesystem_session',
    
    // Сохранение сессии
    saveSession(user) {
        if (!user) return;
        
        const sessionData = {
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            timestamp: Date.now(),
            expiresAt: Date.now() + (24 * 60 * 60 * 1000) // 24 часа
        };
        
        try {
            localStorage.setItem(this.SESSION_KEY, JSON.stringify(sessionData));
            sessionStorage.setItem('userLoggedIn', 'true');
            console.log('Сессия сохранена:', user.email);
        } catch (error) {
            console.error('Ошибка сохранения сессии:', error);
        }
    },
    
    // Загрузка сессии
    loadSession() {
        try {
            const sessionData = localStorage.getItem(this.SESSION_KEY);
            if (!sessionData) return null;
            
            const session = JSON.parse(sessionData);
            
            // Проверяем срок действия сессии
            if (session.expiresAt < Date.now()) {
                this.clearSession();
                console.log('Сессия истекла');
                return null;
            }
            
            return session;
        } catch (error) {
            console.error('Ошибка загрузки сессии:', error);
            this.clearSession();
            return null;
        }
    },
    
    // Очистка сессии
    clearSession() {
        try {
            localStorage.removeItem(this.SESSION_KEY);
            sessionStorage.removeItem('userLoggedIn');
            console.log('Сессия очищена');
        } catch (error) {
            console.error('Ошибка очистки сессии:', error);
        }
    },
    
    // Проверка активной сессии
    hasActiveSession() {
        const session = this.loadSession();
        return session !== null;
    },
    
    // Обновление времени сессии
    refreshSession() {
        const session = this.loadSession();
        if (session) {
            session.timestamp = Date.now();
            session.expiresAt = Date.now() + (24 * 60 * 60 * 1000);
            try {
                localStorage.setItem(this.SESSION_KEY, JSON.stringify(session));
            } catch (error) {
                console.error('Ошибка обновления сессии:', error);
            }
        }
    },
    
    // Получение информации о пользователе из сессии
    getCurrentUser() {
        const session = this.loadSession();
        return session ? {
            uid: session.uid,
            email: session.email,
            displayName: session.displayName
        } : null;
    }
};

// Автоматическое обновление сессии каждые 10 минут
setInterval(() => {
    if (window.SessionManager.hasActiveSession()) {
        window.SessionManager.refreshSession();
    }
}, 10 * 60 * 1000);

console.log('SessionManager загружен');
