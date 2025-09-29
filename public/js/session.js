// Менеджер сессий для Firebase с JWT и cookies
window.SessionManager = {
    SESSION_KEY: 'lifesystem_session',
    JWT_COOKIE_NAME: 'firebase_jwt_token',
    
    // Сохранение сессии с JWT токеном
    async saveSession(user) {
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
            
            // Сохраняем JWT токен в cookies если есть Firebase Auth
            if (window.auth && user.getIdToken) {
                try {
                    const idToken = await user.getIdToken();
                    this.setCookie(this.JWT_COOKIE_NAME, idToken, 24); // 24 часа
                } catch (tokenError) {
                    console.warn('Не удалось получить ID токен:', tokenError);
                }
            }
            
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
    
    // Очистка сессии и cookies
    clearSession() {
        try {
            localStorage.removeItem(this.SESSION_KEY);
            sessionStorage.removeItem('userLoggedIn');
            
            // Удаляем JWT токен из cookies
            this.deleteCookie(this.JWT_COOKIE_NAME);
            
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
    },
    
    // Методы для работы с cookies
    setCookie(name, value, hours) {
        const date = new Date();
        date.setTime(date.getTime() + (hours * 60 * 60 * 1000));
        const expires = "expires=" + date.toUTCString();
        document.cookie = `${name}=${value}; ${expires}; path=/; SameSite=Lax`;
    },
    
    getCookie(name) {
        const nameEQ = name + "=";
        const ca = document.cookie.split(';');
        for (let i = 0; i < ca.length; i++) {
            let c = ca[i];
            while (c.charAt(0) === ' ') c = c.substring(1, c.length);
            if (c.indexOf(nameEQ) === 0) return c.substring(nameEQ.length, c.length);
        }
        return null;
    },
    
    deleteCookie(name) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
    },
    
    // Получение JWT токена из cookies
    getJWTToken() {
        return this.getCookie(this.JWT_COOKIE_NAME);
    }
};

// Автоматическое обновление сессии каждые 10 минут
setInterval(() => {
    if (window.SessionManager.hasActiveSession()) {
        window.SessionManager.refreshSession();
    }
}, 10 * 60 * 1000);

console.log('SessionManager загружен');
