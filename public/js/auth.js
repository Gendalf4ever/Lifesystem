// Проверяем доступность Firebase Auth перед созданием модуля
if (typeof firebase === 'undefined' || typeof firebase.auth === 'undefined') {
    console.error('Firebase Auth не доступен');
    
    // Создаем заглушку для модуля аутентификации
    window.authModule = {
        currentUser: null,
        init: function() {
            console.warn('AuthModule работает в offline-режиме');
        },
        login: async function() {
            return { success: false, error: 'Сервис аутентификации недоступен' };
        },
        register: async function() {
            return { success: false, error: 'Сервис аутентификации недоступен' };
        },
        logout: async function() {
            return { success: false, error: 'Сервис аутентификации недоступен' };
        },
        resetPassword: async function() {
            return { success: false, error: 'Сервис аутентификации недоступен' };
        },
        getFriendlyError: function() {
            return 'Сервис аутентификации недоступен';
        }
    };
} else {
    // Простой модуль аутентификации
    window.authModule = {
        currentUser: null,
        
        executeCallback: function(callbackName, userData = null) {
            if (typeof this[callbackName] === 'function') {
                try {
                    this[callbackName](userData);
                } catch (error) {
                    console.error(`Ошибка в callback ${callbackName}:`, error);
                }
            }
        },
        
        login: async function(email, password) {
            // Проверяем доступность Firebase Auth
            if (!window.auth) {
                return { success: false, error: 'Firebase Auth недоступен' };
            }
            
            try {
                console.log('🔐 Попытка входа для:', email);
                
                // Стандартная аутентификация через Firebase
                const userCredential = await window.auth.signInWithEmailAndPassword(email, password);
                const user = userCredential.user;
                
                console.log('✅ Успешный вход через Firebase:', user.email);
                
                // Пытаемся синхронизировать с WebSocket (если доступен)
                try {
                    if (window.FirebaseWS && window.FirebaseWS.getConnectionStatus()) {
                        const idToken = await user.getIdToken();
                        await window.FirebaseWS.signInWithIdToken(idToken);
                        console.log('🔥 Синхронизация с WebSocket успешна');
                    } else {
                        console.log('⚠️ WebSocket недоступен, работаем без него');
                    }
                } catch (wsError) {
                    console.warn('⚠️ Ошибка синхронизации с WebSocket:', wsError);
                    // Продолжаем работу без WebSocket
                }
                
                // Обновляем локальное состояние
                this.currentUser = user;
                
                // Сохраняем сессию
                if (window.SessionManager) {
                    window.SessionManager.saveSession(user);
                }
                
                return { success: true, user: user };
                
            } catch (error) {
                console.error("❌ Ошибка входа:", error);
                return { 
                    success: false, 
                    error: this.getFriendlyError(error.code) 
                };
            }
        },
        
        register: async function(email, password) {
            if (!window.auth) return this.authNotAvailableResponse();
            
            try {
                const userCredential = await window.auth.createUserWithEmailAndPassword(email, password);
                console.log('✅ Успешная регистрация:', userCredential.user.email);
                return { success: true, user: userCredential.user };
            } catch (error) {
                console.error("❌ Ошибка регистрации:", error);
                return { 
                    success: false, 
                    error: this.getFriendlyError(error.code) 
                };
            }
        },
        
        logout: async function() {
            if (!window.auth) return this.authNotAvailableResponse();
            
            try {
                // Выход через WebSocket (если доступен)
                try {
                    if (window.FirebaseWS && window.FirebaseWS.getConnectionStatus()) {
                        await window.FirebaseWS.signOut();
                        console.log('🔥 Выход через WebSocket успешен');
                    }
                } catch (wsError) {
                    console.warn('⚠️ Ошибка выхода через WebSocket:', wsError);
                }
                
                // Стандартный выход через Firebase
                await window.auth.signOut();
                
                // Очищаем локальное состояние
                this.currentUser = null;
                
                // Очищаем сессию
                if (window.SessionManager) {
                    window.SessionManager.clearSession();
                }
                
                console.log('✅ Успешный выход');
                return { success: true };
                
            } catch (error) {
                console.error("❌ Ошибка выхода:", error);
                return { success: false, error: error.message };
            }
        },
        
        resetPassword: async function(email) {
            if (!window.auth) return this.authNotAvailableResponse();
            
            try {
                await window.auth.sendPasswordResetEmail(email);
                console.log('✅ Письмо для сброса пароля отправлено');
                return { success: true };
            } catch (error) {
                console.error("❌ Ошибка сброса пароля:", error);
                return { 
                    success: false, 
                    error: this.getFriendlyError(error.code) 
                };
            }
        },
        
        getFriendlyError: function(errorCode) {
            const errors = {
                'auth/invalid-email': 'Некорректный email',
                'auth/user-disabled': 'Аккаунт отключен',
                'auth/user-not-found': 'Пользователь не найден',
                'auth/wrong-password': 'Неверный пароль',
                'auth/email-already-in-use': 'Email уже используется',
                'auth/weak-password': 'Пароль слишком простой',
                'auth/operation-not-allowed': 'Операция не разрешена',
                'auth/too-many-requests': 'Слишком много запросов. Попробуйте позже'
            };
            return errors[errorCode] || 'Произошла неизвестная ошибка';
        },
        
        authNotAvailableResponse: function() {
            console.error('Попытка использовать auth когда он недоступен');
            return { success: false, error: 'Сервис аутентификации недоступен' };
        },
        
        onLoginCallback: null,
        onLogoutCallback: null
    };

    console.log('✅ AuthModule готов к работе');
}