// Firebase WebSocket клиент - проксирует все Firebase операции через WebSocket
class FirebaseWebSocketClient {
    constructor() {
        this.socket = null;
        this.isConnected = false;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 1000;
        this.requestId = 0;
        this.pendingRequests = new Map();
        this.listeners = new Map();
        this.currentUser = null;
        
        this.init();
    }
    
    init() {
        this.connectWebSocket();
    }
    
    connectWebSocket() {
        try {
            const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            const host = window.location.host || 'localhost:8080';
            const wsUrl = `${protocol}//${host}/ws`;
            
            console.log(`🔌 Подключаемся к Firebase WebSocket: ${wsUrl}`);
            this.socket = new WebSocket(wsUrl);
            
            this.socket.onopen = () => {
                this.isConnected = true;
                this.reconnectAttempts = 0;
                this.showConnectionStatus(true);
            };
            
            this.socket.onmessage = (event) => {
                this.handleMessage(JSON.parse(event.data));
            };
            
            this.socket.onclose = () => {
                this.isConnected = false;
                this.showConnectionStatus(false);
                this.scheduleReconnect();
            };
            
            this.socket.onerror = (error) => {
                this.isConnected = false;
            };
            
        } catch (error) {
            console.log('⚠️ Firebase WebSocket недоступен, используем fallback режим');
            this.fallbackMode();
        }
    }
    
    scheduleReconnect() {
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectAttempts++;
            console.log(`🔄 Попытка переподключения ${this.reconnectAttempts}/${this.maxReconnectAttempts}`);
            
            setTimeout(() => {
                this.connectWebSocket();
            }, this.reconnectDelay * this.reconnectAttempts);
        } else {
            console.log('❌ Максимум попыток переподключения достигнут');
            this.fallbackMode();
        }
    }
    
    fallbackMode() {
        console.log('🔄 Переход в fallback режим - прямое подключение к Firebase');
        this.isConnected = false;
        this.showConnectionStatus(false);
        
        // В fallback режиме просто работаем без WebSocket
        if (window.firebase) {
            console.log('📱 Используем прямое подключение к Firebase (без WebSocket)');
        } else {
            console.warn('⚠️ Firebase недоступен, работаем в offline режиме');
        }
    }
    
    handleMessage(data) {
        switch (data.type) {
            case 'connection_established':
                break;
                
            case 'auth_success':
                this.handleAuthSuccess(data);
                break;
                
            case 'auth_redirect':
                this.handleAuthRedirect(data);
                break;
                
            case 'auth_custom_token':
                this.handleCustomToken(data);
                break;
                
            case 'auth_verified':
                this.handleAuthVerified(data);
                break;
                
            case 'firestore_result':
                this.handleFirestoreResult(data);
                break;
                
            case 'firestore_listen':
                this.handleFirestoreListen(data);
                break;
                
            case 'firestore_update':
                this.handleFirestoreUpdate(data);
                break;
                
            case 'firestore_delete':
                this.handleFirestoreDelete(data);
                break;
                
            case 'firestore_redirect':
                this.handleFirestoreRedirect(data);
                break;
                
            case 'error':
                this.handleError(data);
                break;
                
            default:
                // Неизвестный тип сообщения
                break;
        }
    }
    
    // Генерация уникального ID запроса
    generateRequestId() {
        return `req_${++this.requestId}_${Date.now()}`;
    }
    
    // Отправка сообщения с обещанием
    sendMessage(type, data = {}) {
        return new Promise((resolve, reject) => {
            if (!this.isConnected) {
                console.warn(`⚠️ WebSocket не подключен для запроса ${type}`);
                reject(new Error('WebSocket не подключен'));
                return;
            }
            
            const requestId = this.generateRequestId();
            
            this.pendingRequests.set(requestId, { resolve, reject, timestamp: Date.now() });
            
            const message = {
                type,
                data: { ...data, requestId }
            };
            
            console.log(`📤 Отправляем WebSocket запрос:`, { type, requestId });
            
            try {
                this.socket.send(JSON.stringify(message));
            } catch (error) {
                this.pendingRequests.delete(requestId);
                console.error(`❌ Ошибка отправки WebSocket сообщения:`, error);
                reject(error);
                return;
            }
            
            // Таймаут для запроса (30 секунд)
            setTimeout(() => {
                if (this.pendingRequests.has(requestId)) {
                    this.pendingRequests.delete(requestId);
                    console.warn(`⏰ Таймаут запроса ${type} (${requestId})`);
                    reject(new Error(`Таймаут запроса ${type}`));
                }
            }, 30000);
        });
    }
    
    // Firebase Auth методы через WebSocket
    async signInWithEmailAndPassword(email, password) {
        try {
            const result = await this.sendMessage('auth_login', { email, password });
            
            if (result && result.user) {
                this.currentUser = result.user;
                return result;
            } else {
                throw new Error('Неверный ответ от сервера');
            }
        } catch (error) {
            throw error;
        }
    }
    
    async createUserWithEmailAndPassword(email, password) {
        try {
            const result = await this.sendMessage('auth_register', { email, password });
            
            if (result && result.user) {
                this.currentUser = result.user;
                return result;
            } else {
                throw new Error('Неверный ответ от сервера');
            }
        } catch (error) {
            throw error;
        }
    }
    
    async signInWithIdToken(idToken, userData) {
        try {
            // Отправляем токен вместе с данными пользователя от Firebase Client
            if (!idToken) {
                throw new Error('ID токен не предоставлен');
            }
            
            console.log('📤 Отправляем аутентификацию с данными пользователя:', userData?.email);
            
            const result = await this.sendMessage('auth_token_login', { 
                idToken, 
                userData: userData || null 
            });
            
            return result;
        } catch (error) {
            throw error;
        }
    }
    
    async signOut() {
        try {
            // Сначала пытаемся через WebSocket
            if (this.isConnected) {
                try {
                    await this.sendMessage('auth_logout');
                } catch (wsError) {
                    // Игнорируем ошибки WebSocket при выходе
                }
            }
            
            // Всегда очищаем локальное состояние
            this.currentUser = null;
            
            // Очищаем сессию
            if (window.SessionManager) {
                window.SessionManager.clearSession();
            }
            
            // Выходим из Firebase Auth
            if (window.auth && window.auth.currentUser) {
                await window.auth.signOut();
            }
            
            return { success: true };
        } catch (error) {
            console.error('Ошибка выхода:', error);
            throw error;
        }
    }
    
    async verifyIdToken(idToken) {
        try {
            const result = await this.sendMessage('auth_verify_token', { idToken });
            return result;
        } catch (error) {
            console.error('Ошибка верификации токена:', error);
            throw error;
        }
    }
    
    // Firestore методы через WebSocket
    async firestoreGet(collection, document = null) {
        try {
            // Проверяем аутентификацию - если пользователь не залогинен, сразу возвращаем ошибку
            if (!window.authModule || !window.authModule.currentUser) {
                throw new Error('Пользователь не аутентифицирован - используем прямое подключение');
            }
            
            const result = await this.sendMessage('firestore_get', { 
                collection, 
                document,
                // Передаем данные аутентификации
                userId: window.authModule.currentUser.uid
            });
            return result.data;
        } catch (error) {
            if (error.message === 'USE_CLIENT_FIRESTORE') {
                // Это нормальный редирект, не ошибка
                throw error;
            } else {
                console.error('Ошибка получения данных:', error);
                throw error;
            }
        }
    }
    
    async firestoreSet(collection, data, document = null) {
        try {
            // Проверяем аутентификацию
            if (!window.authModule || !window.authModule.currentUser) {
                throw new Error('Пользователь не аутентифицирован - используем прямое подключение');
            }
            
            const result = await this.sendMessage('firestore_set', { 
                collection, 
                document, 
                data,
                userId: window.authModule.currentUser.uid
            });
            return result.data;
        } catch (error) {
            if (error.message === 'USE_CLIENT_FIRESTORE') {
                // Это нормальный редирект, не ошибка
                throw error;
            } else {
                console.error('Ошибка сохранения данных:', error);
                throw error;
            }
        }
    }
    
    async firestoreDelete(collection, document) {
        try {
            // Проверяем аутентификацию
            if (!window.authModule || !window.authModule.currentUser) {
                throw new Error('Пользователь не аутентифицирован - используем прямое подключение');
            }
            
            const result = await this.sendMessage('firestore_delete', { 
                collection, 
                document,
                userId: window.authModule.currentUser.uid
            });
            return result.data;
        } catch (error) {
            if (error.message === 'USE_CLIENT_FIRESTORE') {
                // Это нормальный редирект, не ошибка
                throw error;
            } else {
                console.error('Ошибка удаления данных:', error);
                throw error;
            }
        }
    }
    
    // Подписка на изменения Firestore
    firestoreListen(collection, callback) {
        return new Promise((resolve, reject) => {
            const requestId = this.generateRequestId();
            
            // Временно сохраняем resolve/reject для обработки редиректа
            const originalCallback = callback;
            this.pendingRequests.set(requestId, { resolve, reject });
            this.listeners.set(requestId, originalCallback);
            
            this.socket.send(JSON.stringify({
                type: 'firestore_listen',
                data: { collection, requestId }
            }));
            
            // Если получили успешный ответ, возвращаем функцию отписки
            setTimeout(() => {
                if (this.pendingRequests.has(requestId)) {
                    this.pendingRequests.delete(requestId);
                    resolve(() => {
                        this.listeners.delete(requestId);
                    });
                }
            }, 100); // Даем время на получение редиректа
        });
    }
    
    // Обработчики ответов
    handleAuthSuccess(data) {
        this.currentUser = data.user;
        
        // Обрабатываем ожидающие запросы
        if (data.requestId && this.pendingRequests.has(data.requestId)) {
            const request = this.pendingRequests.get(data.requestId);
            this.pendingRequests.delete(data.requestId);
            request.resolve(data);
        }
        
        if (window.authModule) {
            window.authModule.currentUser = data.user;
            if (data.action === 'login') {
                window.authModule.executeCallback('onLoginCallback', data.user);
            } else if (data.action === 'logout') {
                window.authModule.executeCallback('onLogoutCallback');
            }
        }
        
        // Сохраняем сессию
        if (data.action === 'login' && window.SessionManager) {
            window.SessionManager.saveSession(data.user);
        }
        
        this.resolveRequest(data.requestId, data);
    }
    
    handleAuthRedirect(data) {
        // Обрабатываем перенаправление на клиентскую аутентификацию
        if (data.requestId && this.pendingRequests.has(data.requestId)) {
            const request = this.pendingRequests.get(data.requestId);
            this.pendingRequests.delete(data.requestId);
            request.reject(new Error('USE_CLIENT_AUTH'));
        }
    }
    
    async handleCustomToken(data) {
        // Обрабатываем custom token от сервера
        if (data.customToken && window.auth) {
            try {
                // Аутентифицируемся с custom token
                const userCredential = await window.auth.signInWithCustomToken(data.customToken);
                const user = userCredential.user;
                
                // Создаем объект пользователя
                const userData = {
                    uid: user.uid,
                    email: user.email,
                    displayName: user.displayName,
                    emailVerified: user.emailVerified
                };
                
                this.currentUser = userData;
                
                // Возвращаем успешный результат
                if (data.requestId && this.pendingRequests.has(data.requestId)) {
                    const request = this.pendingRequests.get(data.requestId);
                    this.pendingRequests.delete(data.requestId);
                    request.resolve({ 
                        type: 'auth_success', 
                        user: userData,
                        action: 'login'
                    });
                }
                
                // Сохраняем сессию
                if (window.SessionManager) {
                    window.SessionManager.saveSession(userData);
                }
                
            } catch (error) {
                console.error('❌ Ошибка аутентификации с custom token:', error);
                
                if (data.requestId && this.pendingRequests.has(data.requestId)) {
                    const request = this.pendingRequests.get(data.requestId);
                    this.pendingRequests.delete(data.requestId);
                    request.reject(error);
                }
            }
        }
    }
    
    handleAuthVerified(data) {
        if (data.valid) {
            this.currentUser = data.user;
        }
        this.resolveRequest(data.requestId, data);
    }
    
    handleFirestoreResult(data) {
        console.log(`📥 Получен результат Firestore:`, data);
        this.resolveRequest(data.requestId, data);
    }
    
    handleFirestoreListen(data) {
        const callback = this.listeners.get(data.requestId);
        if (callback) {
            callback(data.changes);
        }
    }
    
    handleFirestoreUpdate(data) {
        // Уведомляем все слушатели об обновлении
        console.log('🔄 Firestore обновление:', data);
        
        // Можно добавить дополнительную логику обновления UI
        const event = new CustomEvent('firestoreUpdate', { detail: data });
        document.dispatchEvent(event);
    }
    
    handleFirestoreDelete(data) {
        console.log('🗑️ Firestore удаление:', data);
        
        const event = new CustomEvent('firestoreDelete', { detail: data });
        document.dispatchEvent(event);
    }
    
    handleFirestoreRedirect(data) {
        // Обработка редиректа на прямое Firebase подключение
        const { requestId } = data;
        const pendingRequest = this.pendingRequests.get(requestId);
        
        if (pendingRequest) {
            this.pendingRequests.delete(requestId);
            // Отклоняем запрос с специальной ошибкой, чтобы клиент переключился на прямое подключение
            pendingRequest.reject(new Error('USE_CLIENT_FIRESTORE'));
        }
    }
    
    handleError(data) {
        console.error('❌ Ошибка Firebase WebSocket:', data.message);
        
        if (data.requestId) {
            this.rejectRequest(data.requestId, new Error(data.message));
        }
    }
    
    resolveRequest(requestId, result) {
        const request = this.pendingRequests.get(requestId);
        if (request) {
            this.pendingRequests.delete(requestId);
            request.resolve(result);
        }
    }
    
    rejectRequest(requestId, error) {
        const request = this.pendingRequests.get(requestId);
        if (request) {
            this.pendingRequests.delete(requestId);
            request.reject(error);
        }
    }
    
    // Показ статуса подключения
    showConnectionStatus(connected) {
        let statusEl = document.querySelector('.firebase-connection-status');
        
        if (!statusEl) {
            statusEl = document.createElement('div');
            statusEl.className = 'firebase-connection-status';
            statusEl.style.cssText = `
                position: fixed;
                top: 10px;
                right: 10px;
                padding: 8px 12px;
                border-radius: 20px;
                font-size: 12px;
                font-weight: 500;
                z-index: 10000;
                transition: all 0.3s ease;
                backdrop-filter: blur(10px);
                border: 1px solid rgba(255,255,255,0.2);
            `;
            document.body.appendChild(statusEl);
        }
        
        if (connected) {
            statusEl.textContent = '🔥 Firebase Online';
            statusEl.style.background = 'rgba(76, 175, 80, 0.9)';
            statusEl.style.color = 'white';
        } else {
            statusEl.textContent = '🔴 Firebase Offline';
            statusEl.style.background = 'rgba(244, 67, 54, 0.9)';
            statusEl.style.color = 'white';
        }
        
        // Скрываем через 3 секунды
        setTimeout(() => {
            if (statusEl) {
                statusEl.style.opacity = '0';
                setTimeout(() => {
                    if (statusEl.parentNode) {
                        statusEl.parentNode.removeChild(statusEl);
                    }
                }, 300);
            }
        }, 3000);
    }
    
    // Публичные методы для совместимости
    getCurrentUser() {
        return this.currentUser;
    }
    
    isAuthenticated() {
        return !!this.currentUser;
    }
    
    getConnectionStatus() {
        return this.isConnected;
    }
}

// Создаем глобальный экземпляр
window.FirebaseWS = new FirebaseWebSocketClient();

// Интеграция с существующим authModule (без перехвата методов)
document.addEventListener('DOMContentLoaded', () => {
    // Просто инициализируем WebSocket клиент
    // Не перехватываем методы authModule, пусть они работают напрямую с Firebase
    console.log('🔥 Firebase WebSocket клиент готов (режим совместимости)');
    
    // Добавляем слушатель для синхронизации данных
    document.addEventListener('firestoreUpdate', (event) => {
        console.log('📄 Обновление Firestore данных:', event.detail);
        // Здесь можно добавить логику обновления UI
    });
    
    document.addEventListener('firestoreDelete', (event) => {
        console.log('🗑️ Удаление Firestore данных:', event.detail);
        // Здесь можно добавить логику обновления UI
    });
});

// Экспорт для совместимости
window.FirebaseWebSocketClient = FirebaseWebSocketClient;
